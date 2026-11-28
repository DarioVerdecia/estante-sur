import sqlite3
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "libreria.db"
SCHEMA_PATH = ROOT / "schema.sql"

# Sesiones de inicio de sesión. Se crea con IF NOT EXISTS y se ejecuta siempre en
# init_db(), así una base de datos ya existente la recibe sin perder sus datos.
SESSIONS_SQL = """
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,   -- SHA-256 del token; el token en claro solo lo tiene el navegador
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL       -- UTC, formato 'YYYY-MM-DD HH:MM:SS'
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
"""


# Columnas de pedidos añadidas después del primer esquema. init_db solo ejecuta schema.sql
# cuando libreria.db todavía no existe, así que una base ya creada las recibe aquí, sin perder datos.
ORDER_COLUMNS = {
    "customer_name": "TEXT NOT NULL DEFAULT ''",
    "customer_phone": "TEXT NOT NULL DEFAULT ''",
    "delivery_method": "TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery_method IN ('pickup', 'delivery'))",
    "delivery_address": "TEXT NOT NULL DEFAULT ''",
    "payment_method": "TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'transfer'))",
    "notes": "TEXT NOT NULL DEFAULT ''",
}


def _migrate_orders(conn: sqlite3.Connection) -> None:
    existing = {row[1] for row in conn.execute("PRAGMA table_info(orders)")}
    for name, definition in ORDER_COLUMNS.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE orders ADD COLUMN {name} {definition}")


def normalize(text: str | None) -> str:
    """Minúsculas y sin tildes, para que 'garcia' encuentre 'García'."""
    if text is None:
        return ""
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in decomposed if unicodedata.category(c) != "Mn")


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.create_function("norm", 1, normalize, deterministic=True)
    return conn


def init_db() -> None:
    is_new = not DB_PATH.exists()
    conn = get_connection()
    try:
        if is_new:
            conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        conn.executescript(SESSIONS_SQL)
        _migrate_orders(conn)
        conn.commit()
    finally:
        conn.close()
