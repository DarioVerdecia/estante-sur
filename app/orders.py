"""Pedidos: el carrito del navegador se convierte en un pedido guardado en la base de datos.

Reglas del servidor (el navegador no es de fiar):
- Hace falta sesión iniciada.
- Los precios salen de la base de datos, nunca de lo que envía el navegador.
- El stock se comprueba y se descuenta en la misma transacción: si un libro no alcanza,
  no se crea ningún pedido y el mensaje dice qué libro es.
- No hay pasarela de pago. Efectivo al recibir o transferencia: todo pedido nace como
  'pending' y el administrador lo pasa a 'paid' cuando cobra.
- Ningún dato de tarjeta ni de cuenta bancaria se pide ni se guarda.
"""

import re
from contextlib import contextmanager
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import current_user
from app.db import get_connection

router = APIRouter(prefix="/api/orders", tags=["orders"])

MAX_LINES = 30      # libros distintos en un mismo pedido
MAX_COPIES = 20     # ejemplares de un mismo libro
MAX_NAME = 80
MAX_ADDRESS = 300
MAX_NOTES = 300
MIN_ADDRESS = 10
# Celular cubano: 8 dígitos que empiezan por 5, con o sin +53 delante
PHONE_RE = re.compile(r"^(\+53)?5\d{7}$")


class OrderLine(BaseModel):
    book_id: int = Field(gt=0)
    quantity: int = Field(ge=1, le=MAX_COPIES)


class OrderIn(BaseModel):
    items: list[OrderLine] = Field(min_length=1, max_length=MAX_LINES)
    customer_name: str = Field(default="", max_length=MAX_NAME)
    customer_phone: str = Field(default="", max_length=30)
    delivery_method: Literal["pickup", "delivery"] = "pickup"
    delivery_address: str = Field(default="", max_length=MAX_ADDRESS)
    payment_method: Literal["cash", "transfer"] = "cash"
    notes: str = Field(default="", max_length=MAX_NOTES)


def _clean(text: str) -> str:
    return " ".join((text or "").split())


def _phone(raw: str) -> str:
    compact = re.sub(r"[\s\-()]", "", raw or "")
    if not PHONE_RE.match(compact):
        raise HTTPException(422, "Escribe un celular cubano de 8 dígitos, por ejemplo 5 555 1234.")
    return compact


@contextmanager
def _db():
    conn = get_connection()
    try:
        yield conn
    finally:
        conn.close()


def _order_payload(conn, order_id: int) -> dict:
    head = conn.execute(
        """
        SELECT id, status, total, customer_name, customer_phone, delivery_method,
               delivery_address, payment_method, notes, created_at
        FROM orders WHERE id = ?
        """,
        (order_id,),
    ).fetchone()
    lines = conn.execute(
        """
        SELECT oi.book_id, b.title, a.name AS author, oi.quantity, oi.unit_price
        FROM order_items oi
        JOIN books b ON b.id = oi.book_id
        JOIN authors a ON a.id = b.author_id
        WHERE oi.order_id = ?
        ORDER BY oi.id
        """,
        (order_id,),
    ).fetchall()
    order = dict(head)
    order["items"] = [dict(line) for line in lines]
    return order


@router.post("", status_code=201)
def create_order(data: OrderIn, user: dict = Depends(current_user)):
    name = _clean(data.customer_name) or user["full_name"]
    phone = _phone(data.customer_phone)
    address = _clean(data.delivery_address)
    if data.delivery_method == "delivery":
        if len(address) < MIN_ADDRESS:
            raise HTTPException(422, "Escribe la dirección de entrega: calle, número y barrio o municipio.")
    else:
        address = ""
    notes = (data.notes or "").strip()

    # Un mismo libro puede venir en varias líneas: se suman sus ejemplares
    wanted: dict[int, int] = {}
    for line in data.items:
        wanted[line.book_id] = wanted.get(line.book_id, 0) + line.quantity
    if any(qty > MAX_COPIES for qty in wanted.values()):
        raise HTTPException(422, f"Puedes pedir hasta {MAX_COPIES} ejemplares de cada libro.")

    conn = get_connection()
    try:
        conn.isolation_level = None          # la transacción la controla este código
        conn.execute("BEGIN IMMEDIATE")      # nadie más puede tocar el stock hasta el COMMIT

        priced: list[tuple[int, str, int, int]] = []   # (book_id, título, cantidad, precio)
        problems: list[str] = []
        for book_id, qty in wanted.items():
            book = conn.execute(
                "SELECT title, price, stock, active FROM books WHERE id = ?", (book_id,)
            ).fetchone()
            if book is None or not book["active"]:
                problems.append("Uno de los libros ya no está a la venta.")
            elif book["stock"] == 0:
                problems.append(f"«{book['title']}» se agotó.")
            elif book["stock"] < qty:
                problems.append(f"Solo quedan {book['stock']} ejemplares de «{book['title']}».")
            else:
                priced.append((book_id, book["title"], qty, book["price"]))
        if problems:
            raise HTTPException(409, " ".join(problems) + " Revisa las cantidades de tu carrito.")

        total = 0
        for book_id, title, qty, price in priced:
            cur = conn.execute(
                "UPDATE books SET stock = stock - ? WHERE id = ? AND stock >= ?",
                (qty, book_id, qty),
            )
            if cur.rowcount != 1:
                raise HTTPException(409, f"«{title}» acaba de agotarse. Revisa tu carrito.")
            total += qty * price

        cur = conn.execute(
            """
            INSERT INTO orders (user_id, status, total, customer_name, customer_phone,
                                delivery_method, delivery_address, payment_method, notes)
            VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?)
            """,
            (user["id"], total, name, phone, data.delivery_method, address, data.payment_method, notes),
        )
        order_id = cur.lastrowid
        for book_id, _title, qty, price in priced:
            conn.execute(
                "INSERT INTO order_items (order_id, book_id, quantity, unit_price) VALUES (?, ?, ?, ?)",
                (order_id, book_id, qty, price),
            )
        conn.execute("COMMIT")
        return _order_payload(conn, order_id)
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


@router.get("")
def my_orders(user: dict = Depends(current_user)):
    with _db() as conn:
        ids = conn.execute(
            "SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50",
            (user["id"],),
        ).fetchall()
        return [_order_payload(conn, row["id"]) for row in ids]
