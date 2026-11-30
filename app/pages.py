"""Páginas con dirección propia: hoy, la ficha de cada libro (/libro/12-cien-anos-de-soledad).

La tienda es una sola página (frontend/index.html). Aquí el servidor la entrega para esa dirección con:
- título, descripción, etiquetas de vista previa (Open Graph) y datos estructurados (schema.org/Book),
  para que un enlace pegado en un chat o un buscador muestre el libro y no un título genérico;
- las rutas de css/ y js/ en absoluto (/css/...), porque bajo /libro/... las relativas apuntarían a otro sitio.
El navegador (app.js) abre la ficha leyendo la dirección.

- Un libro inexistente o desactivado responde 404 con la tienda y "noindex": la página avisa y vuelve al inicio.
- Si la dirección no es exactamente la canónica (falta el título o está mal escrito) se redirige a ella.
- Las direcciones absolutas (og:url, canonical absoluto) no se generan: dependerían de la cabecera Host,
  que cualquiera puede falsear, y para la vista previa no son necesarias.
- Todo texto que viene de la base de datos se escapa antes de entrar en el HTML o en el JSON.
"""

import html
import json
import re
import unicodedata
from contextlib import closing
from pathlib import Path
from typing import Optional

from fastapi import APIRouter
from fastapi.responses import HTMLResponse, RedirectResponse

from app.db import get_connection

router = APIRouter()

INDEX_PATH = Path(__file__).resolve().parent.parent / "frontend" / "index.html"
REF_RE = re.compile(r"^(\d{1,9})(?:-[a-z0-9-]*)?$", re.IGNORECASE)
MAX_SLUG = 60
SITE_NAME = "Estante Sur"
NO_CACHE = {"Cache-Control": "no-cache"}


def slugify(text: str) -> str:
    """Mismos pasos que slugify() de frontend/js/app.js: si cambias uno, cambia el otro."""
    base = unicodedata.normalize("NFD", text)
    base = re.sub("[\u0300-\u036f]", "", base).lower()
    return re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:MAX_SLUG].strip("-")


def _find_book(book_id: int) -> Optional[dict]:
    with closing(get_connection()) as conn:
        row = conn.execute(
            """
            SELECT b.id, b.title, b.description, b.isbn, b.year, b.price, b.stock,
                   a.name AS author, g.name AS genre, p.name AS publisher
            FROM books b
            JOIN authors a ON a.id = b.author_id
            JOIN genres g ON g.id = b.genre_id
            LEFT JOIN publishers p ON p.id = b.publisher_id
            WHERE b.id = ? AND b.active = 1
            """,
            (book_id,),
        ).fetchone()
    return dict(row) if row else None


def _json_ld(data: dict) -> str:
    """JSON seguro dentro de <script>: sin '<', '>' ni '&' sueltos, así un título no puede cerrar la etiqueta."""
    text = json.dumps(data, ensure_ascii=False)
    return text.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")


def _base_page() -> str:
    text = INDEX_PATH.read_text(encoding="utf-8")
    return re.sub(r'(href|src)="(css|js)/', r'\1="/\2/', text)


def _book_page(book: dict, canonical: str) -> str:
    text = _base_page()
    full_description = " ".join((book["description"] or "").split())
    summary = full_description or f"{book['title']}, de {book['author']}."
    if len(summary) > 190:
        summary = summary[:187].rstrip() + "…"
    price = f"{book['price']:,}".replace(",", " ")
    available = book["stock"] > 0
    title = f"{book['title']} · {book['author']} | {SITE_NAME}"
    preview = f"{summary} {price} CUP{'' if available else ' (agotado)'}."

    data = {
        "@context": "https://schema.org",
        "@type": "Book",
        "name": book["title"],
        "author": {"@type": "Person", "name": book["author"]},
        "genre": book["genre"],
        "inLanguage": "es",
        "datePublished": str(book["year"]),
        "offers": {
            "@type": "Offer",
            "price": book["price"],
            "priceCurrency": "CUP",
            "itemCondition": "https://schema.org/NewCondition",
            "availability": "https://schema.org/InStock" if available else "https://schema.org/OutOfStock",
        },
    }
    if full_description:
        data["description"] = full_description
    if book["publisher"]:
        data["publisher"] = {"@type": "Organization", "name": book["publisher"]}
    if book["isbn"]:
        data["isbn"] = book["isbn"]

    esc = lambda value: html.escape(value, quote=True)  # noqa: E731
    text = re.sub(r"<title>.*?</title>", lambda _: f"<title>{esc(title)}</title>", text, count=1, flags=re.S)
    text = re.sub(
        r'<meta name="description" content="[^"]*">',
        lambda _: f'<meta name="description" content="{esc(preview)}">',
        text,
        count=1,
    )
    extra = (
        f'  <link rel="canonical" href="{esc(canonical)}">\n'
        f'  <meta property="og:type" content="book">\n'
        f'  <meta property="og:site_name" content="{SITE_NAME}">\n'
        f'  <meta property="og:title" content="{esc(title)}">\n'
        f'  <meta property="og:description" content="{esc(preview)}">\n'
        f'  <meta name="twitter:card" content="summary">\n'
        f'  <script type="application/ld+json">{_json_ld(data)}</script>\n'
    )
    return text.replace("</head>", extra + "</head>", 1)


def _not_found_page() -> str:
    return _base_page().replace("<head>", '<head>\n  <meta name="robots" content="noindex">', 1)


@router.get("/libro/{ref:path}", include_in_schema=False)
def book_page(ref: str):
    match = REF_RE.match(ref.rstrip("/"))   # una barra final no es un error: se redirige a la canónica
    book = _find_book(int(match.group(1))) if match else None
    if book is None:
        return HTMLResponse(_not_found_page(), status_code=404, headers=NO_CACHE)
    slug = slugify(book["title"])
    canonical = f"/libro/{book['id']}" + (f"-{slug}" if slug else "")
    if f"/libro/{ref}" != canonical:
        return RedirectResponse(canonical, status_code=301, headers=NO_CACHE)
    return HTMLResponse(_book_page(book, canonical), headers=NO_CACHE)
