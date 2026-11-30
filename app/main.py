from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.auth import router as auth_router
from app.db import get_connection, init_db, normalize
from app.admin import router as admin_router
from app.orders import router as orders_router
from app.pages import router as pages_router

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

SORT_OPTIONS = {
    "title": "b.title COLLATE NOCASE ASC",
    "price_asc": "b.price ASC, b.title COLLATE NOCASE ASC",
    "price_desc": "b.price DESC, b.title COLLATE NOCASE ASC",
    "year_desc": "b.year DESC, b.title COLLATE NOCASE ASC",
    "year_asc": "b.year ASC, b.title COLLATE NOCASE ASC",
}


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Librería Virtual", lifespan=lifespan)

# Permite abrir el frontend desde otro origen durante el desarrollo
# (archivo local, Live Server, vista previa de VS Code). "null" es el origen de file:///.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["null"],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


app.include_router(auth_router)
app.include_router(orders_router)
app.include_router(admin_router)
app.include_router(pages_router)


@app.get("/api/genres")
def list_genres():
    with get_connection() as conn:
        rows = conn.execute("SELECT id, name, slug FROM genres ORDER BY id").fetchall()
    return [dict(r) for r in rows]


@app.get("/api/authors")
def list_authors():
    with get_connection() as conn:
        rows = conn.execute("SELECT id, name FROM authors ORDER BY name COLLATE NOCASE").fetchall()
    return [dict(r) for r in rows]


@app.get("/api/publishers")
def list_publishers():
    with get_connection() as conn:
        rows = conn.execute("SELECT id, name FROM publishers ORDER BY name COLLATE NOCASE").fetchall()
    return [dict(r) for r in rows]


@app.get("/api/books")
def list_books(
    q: Optional[str] = None,
    genre_id: Optional[int] = None,
    author_id: Optional[int] = None,
    publisher_id: Optional[int] = None,
    year: Optional[int] = None,
    min_price: Optional[int] = Query(None, ge=0),
    max_price: Optional[int] = Query(None, ge=0),
    sort: str = "title",
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    if sort not in SORT_OPTIONS:
        raise HTTPException(status_code=422, detail="Orden no válido")

    sql = """
        SELECT b.id, b.title, b.price, b.stock, b.year,
               b.author_id, b.genre_id, b.publisher_id,
               a.name AS author, g.name AS genre, g.slug AS genre_slug,
               p.name AS publisher
        FROM books b
        JOIN authors a ON a.id = b.author_id
        JOIN genres g ON g.id = b.genre_id
        LEFT JOIN publishers p ON p.id = b.publisher_id
        WHERE b.active = 1
    """
    params: list = []

    if q:
        needle = f"%{normalize(q.strip())}%"
        sql += " AND (norm(b.title) LIKE ? OR norm(a.name) LIKE ?)"
        params += [needle, needle]
    if genre_id is not None:
        sql += " AND b.genre_id = ?"
        params.append(genre_id)
    if author_id is not None:
        sql += " AND b.author_id = ?"
        params.append(author_id)
    if publisher_id is not None:
        sql += " AND b.publisher_id = ?"
        params.append(publisher_id)
    if year is not None:
        sql += " AND b.year = ?"
        params.append(year)
    if min_price is not None:
        sql += " AND b.price >= ?"
        params.append(min_price)
    if max_price is not None:
        sql += " AND b.price <= ?"
        params.append(max_price)

    sql += f" ORDER BY {SORT_OPTIONS[sort]} LIMIT ? OFFSET ?"
    params += [limit, offset]

    with get_connection() as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/books/{book_id}")
def get_book(book_id: int):
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT b.id, b.title, b.description, b.isbn, b.year, b.price, b.stock,
                   b.author_id, b.genre_id, b.publisher_id,
                   a.name AS author, g.name AS genre, g.slug AS genre_slug,
                   p.name AS publisher
            FROM books b
            JOIN authors a ON a.id = b.author_id
            JOIN genres g ON g.id = b.genre_id
            LEFT JOIN publishers p ON p.id = b.publisher_id
            WHERE b.id = ? AND b.active = 1
            """,
            (book_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Libro no encontrado")
    return dict(row)


# El frontend se sirve desde el mismo servidor: un solo comando levanta todo.
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
