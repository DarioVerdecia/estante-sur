"""Arranque para publicar Estante Sur en un hosting (Hugging Face Spaces, Docker).

En un hosting gratuito el disco se borra cada vez que el servicio se reinicia, así que
aquí se prepara todo desde cero en cada arranque:

  1. Si no existe libreria.db, la crea con los datos de ejemplo (seed.py).
  2. Si se definió ADMIN_PASSWORD (como secreto del hosting), crea o actualiza una cuenta
     de administrador de demostración. El correo sale de ADMIN_EMAIL (por defecto
     admin@estantesur.test). La contraseña NO está escrita en ningún archivo del proyecto.
  3. Levanta el servidor en 0.0.0.0 y el puerto PORT (7860 por defecto, el de Hugging Face).

En tu equipo se sigue usando run.bat; este archivo no cambia nada de eso.
"""

import os
import subprocess
import sys
from contextlib import closing

import uvicorn

from app.auth import EMAIL_RE, MAX_PASSWORD, MIN_PASSWORD, hash_password
from app.db import DB_PATH, get_connection, init_db


def preparar_base() -> None:
    if not DB_PATH.exists():
        print("Creando la base de datos con datos de ejemplo...", flush=True)
        subprocess.run([sys.executable, "seed.py"], check=True)
    init_db()


def preparar_admin() -> None:
    password = os.environ.get("ADMIN_PASSWORD", "")
    if not password:
        print("ADMIN_PASSWORD no está definida: no se crea administrador de demostración.", flush=True)
        return
    email = os.environ.get("ADMIN_EMAIL", "admin@estantesur.test").strip().lower()
    if not EMAIL_RE.match(email):
        print(f"ADMIN_EMAIL no es un correo válido ({email}): no se crea administrador.", flush=True)
        return
    if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
        print(
            f"ADMIN_PASSWORD debe tener entre {MIN_PASSWORD} y {MAX_PASSWORD} caracteres: no se crea administrador.",
            flush=True,
        )
        return

    with closing(get_connection()) as conn:
        user = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if user is None:
            conn.execute(
                "INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, 'admin')",
                (email, hash_password(password), "Administrador de demostración"),
            )
        else:
            conn.execute(
                "UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?",
                (hash_password(password), user["id"]),
            )
        conn.commit()
    print(f"Administrador de demostración listo: {email}", flush=True)


if __name__ == "__main__":
    preparar_base()
    preparar_admin()
    uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "7860")))
