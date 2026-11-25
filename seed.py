"""Reinicia libreria.db y la llena con datos de prueba.

Uso:  python seed.py
Los precios están en CUP (peso cubano). Los datos son de ejemplo.
"""
from app.db import DB_PATH, get_connection, init_db

GENRES = [
    ("Novela", "novela"),
    ("Ciencia ficción", "ciencia-ficcion"),
    ("Historia", "historia"),
    ("Poesía", "poesia"),
    ("Ciencia", "ciencia"),
]

# (título, autor, género, editorial, año, precio CUP, stock, descripción)
BOOKS = [
    ("Cien años de soledad", "Gabriel García Márquez", "Novela", "Alfaguara", 1967, 4800, 8,
     "La historia de siete generaciones de la familia Buendía en Macondo, un pueblo donde lo cotidiano y lo extraordinario conviven sin separarse."),
    ("El reino de este mundo", "Alejo Carpentier", "Novela", "Letras Cubanas", 1949, 2600, 12,
     "Haití entre la esclavitud y la revolución, contado por un esclavo que atraviesa décadas de poder, rebelión y desencanto."),
    ("Paradiso", "José Lezama Lima", "Novela", "Letras Cubanas", 1966, 3400, 4,
     "La infancia y formación de José Cemí en La Habana, narradas con una prosa densa que pide lectura lenta."),
    ("Pedro Páramo", "Juan Rulfo", "Novela", "Debolsillo", 1955, 2200, 0,
     "Un hombre viaja a Comala en busca de su padre y encuentra un pueblo habitado por voces de muertos."),
    ("Fundación", "Isaac Asimov", "Ciencia ficción", "Debolsillo", 1951, 3200, 9,
     "Un matemático predice la caída del Imperio Galáctico y propone un plan para acortar los siglos de oscuridad que vendrán."),
    ("Dune", "Frank Herbert", "Ciencia ficción", "Debolsillo", 1965, 4200, 6,
     "En un planeta desértico que produce la sustancia más valiosa del universo, una familia noble se juega el poder y la supervivencia."),
    ("Solaris", "Stanisław Lem", "Ciencia ficción", "Minotauro", 1961, 3600, 3,
     "Los científicos de una estación espacial estudian un océano que parece pensar, y que responde leyendo sus recuerdos."),
    ("Fahrenheit 451", "Ray Bradbury", "Ciencia ficción", "Minotauro", 1953, 2800, 11,
     "En una sociedad que quema libros, un bombero empieza a preguntarse qué hay en las páginas que destruye."),
    ("Las venas abiertas de América Latina", "Eduardo Galeano", "Historia", "Siglo XXI", 1971, 3900, 7,
     "Un recorrido por cinco siglos de relaciones económicas entre América Latina y las potencias que la han explotado."),
    ("Sapiens", "Yuval Noah Harari", "Historia", "Debate", 2011, 5200, 5,
     "Una historia de la humanidad desde los primeros cazadores hasta las sociedades actuales, organizada por ideas y no por fechas."),
    ("Armas, gérmenes y acero", "Jared Diamond", "Historia", "Debate", 1997, 4500, 4,
     "Por qué unas sociedades dominaron a otras: geografía, agricultura, enfermedades y tecnología a lo largo de trece mil años."),
    ("Versos sencillos", "José Martí", "Poesía", "Letras Cubanas", 1891, 1400, 15,
     "Poemas breves, escritos en un tono directo, sobre la amistad, la patria, la sinceridad y la muerte."),
    ("Veinte poemas de amor y una canción desesperada", "Pablo Neruda", "Poesía", "Losada", 1924, 1800, 10,
     "El libro de juventud que hizo famoso a Neruda: amor, deseo y ausencia en imágenes de mar, campo y noche."),
    ("Sóngoro cosongo", "Nicolás Guillén", "Poesía", "Letras Cubanas", 1931, 1600, 6,
     "Poemas que llevan al verso el ritmo del son y la mezcla cultural de Cuba."),
    ("Cosmos", "Carl Sagan", "Ciencia", "Planeta", 1980, 4600, 6,
     "Un viaje por la astronomía, la química y la historia de la ciencia, escrito para quien no es especialista."),
    ("Breve historia del tiempo", "Stephen Hawking", "Ciencia", "Crítica", 1988, 3800, 8,
     "Del Big Bang a los agujeros negros, explicado sin fórmulas para lectores curiosos."),
    ("El gen egoísta", "Richard Dawkins", "Ciencia", "Salvat", 1976, 3900, 5,
     "La evolución vista desde los genes: cómo la selección natural puede explicar la cooperación y el conflicto."),
    ("Una breve historia de casi todo", "Bill Bryson", "Ciencia", "RBA", 2003, 4300, 2,
     "Un recorrido ameno por lo que sabemos del universo, la Tierra y la vida, con las anécdotas de quienes lo descubrieron."),
]


def main() -> None:
    if DB_PATH.exists():
        DB_PATH.unlink()
    init_db()

    conn = get_connection()
    try:
        conn.executemany("INSERT INTO genres(name, slug) VALUES (?, ?)", GENRES)

        for author in sorted({b[1] for b in BOOKS}):
            conn.execute("INSERT INTO authors(name) VALUES (?)", (author,))
        for publisher in sorted({b[3] for b in BOOKS}):
            conn.execute("INSERT INTO publishers(name) VALUES (?)", (publisher,))

        authors = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM authors")}
        publishers = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM publishers")}
        genres = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM genres")}

        for title, author, genre, publisher, year, price, stock, description in BOOKS:
            conn.execute(
                """INSERT INTO books(title, description, year, price, stock,
                                     author_id, publisher_id, genre_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (title, description, year, price, stock,
                 authors[author], publishers[publisher], genres[genre]),
            )
        conn.commit()
    finally:
        conn.close()

    print(f"Base de datos creada con {len(BOOKS)} libros en {DB_PATH}")


if __name__ == "__main__":
    main()
