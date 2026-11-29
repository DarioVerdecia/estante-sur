"""Administración: resumen, pedidos y libros. Solo para cuentas con rol 'admin'.

- Todas las rutas exigen sesión y rol 'admin'. El servidor lo comprueba en cada petición
  (el rol se lee de la base de datos, no del navegador): esconder botones no protege nada.
- Un pedido sigue un camino de estados que depende del pago:
    transferencia: pending -> paid -> shipped -> delivered
    efectivo:      pending -> shipped -> delivered   (se cobra al entregar)
  Se puede cancelar mientras no esté entregado (con transferencia ya enviada, no).
  Al cancelar, los ejemplares vuelven al stock dentro de la misma transacción.
- Un libro que ya se vendió no se borra: se desactiva, para que los pedidos antiguos
  sigan mostrando qué se compró. Un libro que nunca se pidió sí se borra de verdad.
"""

import re
import sqlite3
from contextlib import closing
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.auth import current_user
from app.db import get_connection


def require_admin(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(403, "Esta cuenta no tiene permisos de administración.")
    return user


router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])

STATUSES = ("pending", "paid", "shipped", "delivered", "cancelled")
STATUS_ES = {
    "pending": "pendiente",
    "paid": "pagado",
    "shipped": "enviado",
    "delivered": "entregado",
    "cancelled": "cancelado",
}
# Orden de las tuplas = orden de los botones en el panel (primero la acción normal, al final cancelar)
TRANSITIONS = {
    "transfer": {
        "pending": ("paid", "cancelled"),
        "paid": ("shipped", "cancelled"),
        "shipped": ("delivered",),
    },
    "cash": {
        "pending": ("shipped", "cancelled"),
        "shipped": ("delivered", "cancelled"),
    },
}
LOW_STOCK = 3
MAX_DELTA = 1000
ISBN_RE = re.compile(r"^[0-9Xx-]{10,20}$")


def _next_statuses(payment_method: str, status: str) -> list[str]:
    return list(TRANSITIONS.get(payment_method, {}).get(status, ()))


# ---------------------------------------------------------------- resumen

@router.get("/stats")
def stats():
    with closing(get_connection()) as conn:
        orders = {status: 0 for status in STATUSES}
        for row in conn.execute("SELECT status, COUNT(*) AS n FROM orders GROUP BY status"):
            orders[row["status"]] = row["n"]
        # Cobrado: lo entregado, más lo que ya se pagó por transferencia y sigue en camino
        collected = conn.execute(
            """
            SELECT COALESCE(SUM(total), 0) FROM orders
            WHERE status = 'delivered'
               OR (payment_method = 'transfer' AND status IN ('paid', 'shipped'))
            """
        ).fetchone()[0]
        low = conn.execute(
            "SELECT COUNT(*) FROM books WHERE active = 1 AND stock <= ?", (LOW_STOCK,)
        ).fetchone()[0]
        out = conn.execute("SELECT COUNT(*) FROM books WHERE active = 1 AND stock = 0").fetchone()[0]
    return {
        "orders": orders,
        "collected": collected,
        "low_stock": low,
        "out_of_stock": out,
        "low_stock_limit": LOW_STOCK,
    }


# ---------------------------------------------------------------- pedidos

def _load_orders(conn, where: str = "", params: tuple = (), limit: int = 100) -> list[dict]:
    # `where` sale siempre de constantes de este archivo; los valores van como parámetros
    heads = conn.execute(
        f"""
        SELECT o.id, o.status, o.total, o.customer_name, o.customer_phone, o.delivery_method,
               o.delivery_address, o.payment_method, o.notes, o.created_at,
               u.email AS user_email, u.full_name AS user_name
        FROM orders o JOIN users u ON u.id = o.user_id
        {where}
        ORDER BY o.id DESC LIMIT ?
        """,
        (*params, limit),
    ).fetchall()
    if not heads:
        return []
    ids = [head["id"] for head in heads]
    marks = ",".join("?" * len(ids))
    lines = conn.execute(
        f"""
        SELECT oi.order_id, oi.book_id, b.title, a.name AS author, oi.quantity, oi.unit_price
        FROM order_items oi
        JOIN books b ON b.id = oi.book_id
        JOIN authors a ON a.id = b.author_id
        WHERE oi.order_id IN ({marks})
        ORDER BY oi.id
        """,
        ids,
    ).fetchall()
    by_order: dict[int, list[dict]] = {}
    for line in lines:
        by_order.setdefault(line["order_id"], []).append(
            {key: line[key] for key in ("book_id", "title", "author", "quantity", "unit_price")}
        )
    result = []
    for head in heads:
        order = dict(head)
        order["items"] = by_order.get(head["id"], [])
        order["next_statuses"] = _next_statuses(head["payment_method"], head["status"])
        result.append(order)
    return result


@router.get("/orders")
def list_orders(status: Optional[str] = None, limit: int = Query(100, ge=1, le=200)):
    if status and status not in STATUSES:
        raise HTTPException(422, "Estado no válido.")
    with closing(get_connection()) as conn:
        if status:
            return _load_orders(conn, "WHERE o.status = ?", (status,), limit)
        return _load_orders(conn, limit=limit)


class StatusIn(BaseModel):
    status: str = ""


@router.patch("/orders/{order_id}")
def change_order_status(order_id: int, data: StatusIn):
    if data.status not in STATUSES:
        raise HTTPException(422, "Estado no válido.")
    conn = get_connection()
    try:
        conn.isolation_level = None          # la transacción la controla este código
        conn.execute("BEGIN IMMEDIATE")      # el pedido y el stock cambian juntos o no cambian
        order = conn.execute(
            "SELECT id, status, payment_method FROM orders WHERE id = ?", (order_id,)
        ).fetchone()
        if order is None:
            raise HTTPException(404, "Ese pedido no existe.")
        if data.status not in _next_statuses(order["payment_method"], order["status"]):
            raise HTTPException(
                409,
                f"Un pedido {STATUS_ES[order['status']]} no puede pasar a {STATUS_ES[data.status]}.",
            )
        if data.status == "cancelled":
            items = conn.execute(
                "SELECT book_id, quantity FROM order_items WHERE order_id = ?", (order_id,)
            ).fetchall()
            for item in items:
                conn.execute(
                    "UPDATE books SET stock = stock + ? WHERE id = ?",
                    (item["quantity"], item["book_id"]),
                )
        conn.execute("UPDATE orders SET status = ? WHERE id = ?", (data.status, order_id))
        conn.execute("COMMIT")
        return _load_orders(conn, "WHERE o.id = ?", (order_id,))[0]
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


# ---------------------------------------------------------------- libros

BOOK_SQL = """
    SELECT b.id, b.title, b.description, b.isbn, b.year, b.price, b.stock, b.active,
           b.author_id, b.genre_id, b.publisher_id,
           a.name AS author, g.name AS genre, p.name AS publisher
    FROM books b
    JOIN authors a ON a.id = b.author_id
    JOIN genres g ON g.id = b.genre_id
    LEFT JOIN publishers p ON p.id = b.publisher_id
"""


def _book_dict(row) -> dict:
    book = dict(row)
    book["active"] = bool(book["active"])
    return book


def _get_book(conn, book_id: int) -> dict:
    row = conn.execute(BOOK_SQL + " WHERE b.id = ?", (book_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Ese libro no existe.")
    return _book_dict(row)


def _require_book(conn, book_id: int) -> None:
    if conn.execute("SELECT 1 FROM books WHERE id = ?", (book_id,)).fetchone() is None:
        raise HTTPException(404, "Ese libro no existe.")


@router.get("/books")
def list_books():
    with closing(get_connection()) as conn:
        rows = conn.execute(BOOK_SQL + " ORDER BY b.title COLLATE NOCASE").fetchall()
        return [_book_dict(row) for row in rows]


class BookIn(BaseModel):
    title: str = ""
    author: str = ""
    publisher: str = ""
    description: str = ""
    isbn: str = ""
    year: Optional[int] = None
    price: Optional[int] = None
    stock: Optional[int] = None
    genre_id: Optional[int] = None
    active: bool = True


def _clean_book(data: BookIn, conn) -> dict:
    title = " ".join(data.title.split())
    if not title:
        raise HTTPException(422, "Escribe el título del libro.")
    if len(title) > 200:
        raise HTTPException(422, "El título puede tener hasta 200 caracteres.")
    author = " ".join(data.author.split())
    if not author:
        raise HTTPException(422, "Escribe el autor.")
    if len(author) > 120:
        raise HTTPException(422, "El nombre del autor puede tener hasta 120 caracteres.")
    publisher = " ".join(data.publisher.split())
    if len(publisher) > 120:
        raise HTTPException(422, "El nombre de la editorial puede tener hasta 120 caracteres.")
    description = data.description.strip()
    if len(description) > 2000:
        raise HTTPException(422, "La descripción puede tener hasta 2000 caracteres.")
    isbn = data.isbn.replace(" ", "")
    if isbn and not ISBN_RE.match(isbn):
        raise HTTPException(422, "El ISBN debe tener entre 10 y 20 caracteres: números, guiones o X.")
    if data.year is None or not 1400 <= data.year <= 2100:
        raise HTTPException(422, "El año debe estar entre 1400 y 2100.")
    if data.price is None or not 0 <= data.price <= 1_000_000:
        raise HTTPException(422, "El precio debe ser un número entero de CUP, de 0 a 1 000 000.")
    if data.stock is None or not 0 <= data.stock <= 100_000:
        raise HTTPException(422, "Los ejemplares deben ser un número entero, de 0 a 100 000.")
    genre_ok = data.genre_id is not None and conn.execute(
        "SELECT 1 FROM genres WHERE id = ?", (data.genre_id,)
    ).fetchone()
    if not genre_ok:
        raise HTTPException(422, "Elige un género de la lista.")
    return {
        "title": title, "author": author, "publisher": publisher, "description": description,
        "isbn": isbn or None, "year": data.year, "price": data.price, "stock": data.stock,
        "genre_id": data.genre_id, "active": 1 if data.active else 0,
    }


def _named_id(conn, table: str, name: str) -> int:
    """Id del autor o la editorial con ese nombre (sin distinguir mayúsculas); si no existe, la crea."""
    row = conn.execute(f"SELECT id FROM {table} WHERE name = ? COLLATE NOCASE", (name,)).fetchone()
    if row:
        return row["id"]
    return conn.execute(f"INSERT INTO {table} (name) VALUES (?)", (name,)).lastrowid


def _book_values(conn, clean: dict) -> tuple:
    author_id = _named_id(conn, "authors", clean["author"])
    publisher_id = _named_id(conn, "publishers", clean["publisher"]) if clean["publisher"] else None
    return (
        clean["title"], clean["description"], clean["isbn"], clean["year"], clean["price"],
        clean["stock"], author_id, publisher_id, clean["genre_id"], clean["active"],
    )


@router.post("/books", status_code=201)
def create_book(data: BookIn):
    with closing(get_connection()) as conn:
        clean = _clean_book(data, conn)
        try:
            cur = conn.execute(
                """
                INSERT INTO books (title, description, isbn, year, price, stock,
                                   author_id, publisher_id, genre_id, active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                _book_values(conn, clean),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            conn.rollback()
            raise HTTPException(409, "Ya hay un libro con ese ISBN.")
        return _get_book(conn, cur.lastrowid)


@router.put("/books/{book_id}")
def update_book(book_id: int, data: BookIn):
    with closing(get_connection()) as conn:
        _require_book(conn, book_id)
        clean = _clean_book(data, conn)
        try:
            conn.execute(
                """
                UPDATE books SET title = ?, description = ?, isbn = ?, year = ?, price = ?, stock = ?,
                                 author_id = ?, publisher_id = ?, genre_id = ?, active = ?
                WHERE id = ?
                """,
                (*_book_values(conn, clean), book_id),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            conn.rollback()
            raise HTTPException(409, "Ya hay otro libro con ese ISBN.")
        return _get_book(conn, book_id)


class BookPatch(BaseModel):
    active: Optional[bool] = None
    stock_delta: Optional[int] = None


@router.patch("/books/{book_id}")
def patch_book(book_id: int, data: BookPatch):
    """Cambios rápidos: sumar o restar ejemplares (llegó mercancía, se dañó uno) o activar y desactivar."""
    if data.active is None and data.stock_delta is None:
        raise HTTPException(422, "No hay nada que cambiar.")
    if data.stock_delta is not None and not -MAX_DELTA <= data.stock_delta <= MAX_DELTA:
        raise HTTPException(422, f"El ajuste de stock puede ser de hasta {MAX_DELTA} ejemplares.")
    with closing(get_connection()) as conn:
        _require_book(conn, book_id)
        if data.stock_delta is not None:
            # Se suma en la propia sentencia: no pisa un pedido que llegue al mismo tiempo
            cur = conn.execute(
                "UPDATE books SET stock = stock + ? WHERE id = ? AND stock + ? >= 0",
                (data.stock_delta, book_id, data.stock_delta),
            )
            if cur.rowcount != 1:
                conn.rollback()
                raise HTTPException(409, "El stock no puede quedar por debajo de 0.")
        if data.active is not None:
            conn.execute("UPDATE books SET active = ? WHERE id = ?", (1 if data.active else 0, book_id))
        conn.commit()
        return _get_book(conn, book_id)


@router.delete("/books/{book_id}")
def delete_book(book_id: int):
    with closing(get_connection()) as conn:
        _require_book(conn, book_id)
        sold = conn.execute(
            "SELECT 1 FROM order_items WHERE book_id = ? LIMIT 1", (book_id,)
        ).fetchone()
        if sold:
            conn.execute("UPDATE books SET active = 0 WHERE id = ?", (book_id,))
            conn.commit()
            return {"deleted": False, "deactivated": True}
        conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
        conn.commit()
        return {"deleted": True, "deactivated": False}
