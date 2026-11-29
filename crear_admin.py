"""Crea un administrador, o promueve una cuenta que ya existe.

Uso, desde la carpeta del proyecto y con el entorno virtual activo:

    python crear_admin.py correo@ejemplo.com           promueve esa cuenta; si no existe, la crea
    python crear_admin.py correo@ejemplo.com --quitar  devuelve esa cuenta a cliente

No hay ninguna ruta pública para hacerse administrador: solo se puede desde este equipo.
Si la cuenta no existe, la contraseña se pide aquí (no se ve al escribirla y no queda guardada en ningún archivo).
"""

import getpass
import sys
from contextlib import closing

from app.auth import EMAIL_RE, MAX_NAME, MAX_PASSWORD, MIN_PASSWORD, hash_password
from app.db import get_connection, init_db


def run(email, remove=False, ask=input, ask_secret=getpass.getpass, out=print) -> int:
    """Devuelve 0 si todo quedó como se pidió, 1 si no se pudo y 2 si el correo no es válido."""
    email = (email or "").strip().lower()
    if not EMAIL_RE.match(email):
        out("Escribe un correo válido, por ejemplo: python crear_admin.py yo@ejemplo.com")
        return 2

    init_db()
    with closing(get_connection()) as conn:
        user = conn.execute(
            "SELECT id, full_name, role FROM users WHERE email = ?", (email,)
        ).fetchone()

        if remove:
            if user is None:
                out(f"No existe ninguna cuenta con el correo {email}.")
                return 1
            if user["role"] != "admin":
                out(f"{email} ya es una cuenta de cliente.")
                return 0
            others = conn.execute(
                "SELECT COUNT(*) FROM users WHERE role = 'admin' AND id != ?", (user["id"],)
            ).fetchone()[0]
            if others == 0:
                out("No se puede quitar al único administrador: el panel se quedaría sin acceso.")
                return 1
            conn.execute("UPDATE users SET role = 'customer' WHERE id = ?", (user["id"],))
            conn.commit()
            out(f"{user['full_name']} ({email}) vuelve a ser cliente.")
            return 0

        if user is not None:
            if user["role"] == "admin":
                out(f"{email} ya es administrador.")
                return 0
            conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user["id"],))
            conn.commit()
            out(f"{user['full_name']} ({email}) ahora es administrador. Entra al panel desde su cuenta en la tienda.")
            return 0

        out(f"No existe una cuenta con el correo {email}. Se creará una nueva con rol de administrador.")
        name = " ".join(ask("Nombre completo: ").split())
        if not name or len(name) > MAX_NAME:
            out(f"El nombre es obligatorio y puede tener hasta {MAX_NAME} caracteres.")
            return 1
        password = ask_secret(f"Contraseña (mínimo {MIN_PASSWORD} caracteres): ")
        if not MIN_PASSWORD <= len(password) <= MAX_PASSWORD:
            out(f"La contraseña debe tener entre {MIN_PASSWORD} y {MAX_PASSWORD} caracteres.")
            return 1
        if ask_secret("Repite la contraseña: ") != password:
            out("Las contraseñas no coinciden. No se creó nada.")
            return 1
        conn.execute(
            "INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, 'admin')",
            (email, hash_password(password), name),
        )
        conn.commit()
        out(f"Administrador creado: {name} ({email}).")
        return 0


if __name__ == "__main__":
    args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    if len(args) != 1:
        print(__doc__)
        sys.exit(2)
    sys.exit(run(args[0], remove="--quitar" in sys.argv[1:]))
