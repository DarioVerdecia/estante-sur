"""Registro, inicio de sesión y sesiones.

Cómo funciona:
- La contraseña nunca se guarda: se guarda un hash scrypt con sal aleatoria.
- Al entrar se crea un token aleatorio. El navegador lo guarda y lo envía en la
  cabecera "Authorization: Bearer <token>". En la base de datos solo queda el
  SHA-256 del token, así que una copia de la base no sirve para suplantar a nadie.
- Las sesiones caducan a los SESSION_DAYS días.
"""
import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel

from app.db import get_connection

router = APIRouter(prefix="/api/auth", tags=["auth"])

SESSION_DAYS = 30
SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**14, 8, 1
SCRYPT_MAXMEM = 64 * 1024 * 1024

MIN_PASSWORD = 8
MAX_PASSWORD = 128  # tope para que nadie pueda obligar al servidor a hashear textos enormes
MAX_NAME = 80
MAX_EMAIL = 254
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Límite de intentos fallidos de inicio de sesión (en memoria; se reinicia con el servidor).
MAX_FAILED_LOGINS = 5
FAILED_WINDOW_SECONDS = 10 * 60
_failed_logins: dict[str, list[float]] = {}


# ---------- contraseñas ----------

def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt,
        n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, maxmem=SCRYPT_MAXMEM, dklen=32,
    )
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt_hex, hash_hex = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = bytes.fromhex(hash_hex)
        digest = hashlib.scrypt(
            password.encode("utf-8"), salt=bytes.fromhex(salt_hex),
            n=int(n), r=int(r), p=int(p), maxmem=SCRYPT_MAXMEM, dklen=len(expected),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected)


# Se usa cuando el correo no existe, para que responder tarde lo mismo que
# cuando existe y no se pueda averiguar qué correos están registrados.
_DUMMY_HASH = hash_password("contraseña-de-relleno")


# ---------- sesiones ----------

def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    conn.execute("DELETE FROM sessions WHERE expires_at <= datetime('now')")
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        (_token_hash(token), user_id, expires.strftime("%Y-%m-%d %H:%M:%S")),
    )
    return token


def get_token(authorization: Optional[str] = Header(None)) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


def current_user(token: Optional[str] = Depends(get_token)) -> dict:
    """Dependencia para proteger rutas: devuelve el usuario o responde 401."""
    if not token:
        raise HTTPException(401, "Necesitas iniciar sesión.", headers={"WWW-Authenticate": "Bearer"})
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.email, u.full_name, u.role
            FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ? AND s.expires_at > datetime('now')
            """,
            (_token_hash(token),),
        ).fetchone()
    if row is None:
        raise HTTPException(401, "Tu sesión expiró. Inicia sesión de nuevo.", headers={"WWW-Authenticate": "Bearer"})
    return dict(row)


# ---------- ayudas ----------

def _public_user(row) -> dict:
    return {"id": row["id"], "email": row["email"], "full_name": row["full_name"], "role": row["role"]}


def _clean_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if len(email) > MAX_EMAIL or not EMAIL_RE.match(email):
        raise HTTPException(422, "Escribe un correo válido.")
    return email


def _attempt_key(request: Request, email: str) -> str:
    host = request.client.host if request.client else "?"
    return f"{host}|{email}"


def _recent_failures(key: str) -> list[float]:
    cutoff = time.time() - FAILED_WINDOW_SECONDS
    recent = [t for t in _failed_logins.get(key, []) if t > cutoff]
    if recent:
        _failed_logins[key] = recent
    else:
        _failed_logins.pop(key, None)
    return recent


# ---------- rutas ----------

class RegisterIn(BaseModel):
    full_name: str = ""
    email: str = ""
    password: str = ""


class LoginIn(BaseModel):
    email: str = ""
    password: str = ""


@router.post("/register", status_code=201)
def register(data: RegisterIn):
    full_name = " ".join(data.full_name.split())
    if not full_name:
        raise HTTPException(422, "Escribe tu nombre.")
    if len(full_name) > MAX_NAME:
        raise HTTPException(422, f"El nombre admite hasta {MAX_NAME} caracteres.")
    email = _clean_email(data.email)
    if len(data.password) < MIN_PASSWORD:
        raise HTTPException(422, f"La contraseña necesita al menos {MIN_PASSWORD} caracteres.")
    if len(data.password) > MAX_PASSWORD:
        raise HTTPException(422, f"La contraseña admite hasta {MAX_PASSWORD} caracteres.")

    password_hash = hash_password(data.password)
    with get_connection() as conn:
        try:
            cur = conn.execute(
                "INSERT INTO users (email, password_hash, full_name) VALUES (?, ?, ?)",
                (email, password_hash, full_name),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Ya existe una cuenta con ese correo.")
        user_id = cur.lastrowid
        token = create_session(conn, user_id)
        row = conn.execute(
            "SELECT id, email, full_name, role FROM users WHERE id = ?", (user_id,)
        ).fetchone()
    return {"token": token, "user": _public_user(row)}


@router.post("/login")
def login(data: LoginIn, request: Request):
    email = (data.email or "").strip().lower()
    key = _attempt_key(request, email)
    if len(_recent_failures(key)) >= MAX_FAILED_LOGINS:
        raise HTTPException(429, "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.")

    with get_connection() as conn:
        user = conn.execute(
            "SELECT id, email, full_name, role, password_hash FROM users WHERE email = ?",
            (email,),
        ).fetchone()
        stored = user["password_hash"] if user else _DUMMY_HASH
        valid = verify_password(data.password or "", stored)
        if user is None or not valid:
            _failed_logins.setdefault(key, []).append(time.time())
            raise HTTPException(401, "Correo o contraseña incorrectos.")
        _failed_logins.pop(key, None)
        token = create_session(conn, user["id"])
    return {"token": token, "user": _public_user(user)}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return user


@router.post("/logout", status_code=204)
def logout(token: Optional[str] = Depends(get_token)):
    if token:
        with get_connection() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))
    return Response(status_code=204)
