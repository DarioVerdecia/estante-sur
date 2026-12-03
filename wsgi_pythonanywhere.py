"""Puerta de entrada WSGI para publicar Estante Sur en PythonAnywhere (plan gratuito).

El plan gratuito solo ejecuta aplicaciones WSGI y esta aplicación es FastAPI (ASGI), así que
se envuelve con a2wsgi. En tu equipo no se usa: allí sigue funcionando run.bat con uvicorn.

En PythonAnywhere, en la pestaña Web, abre el archivo de configuración WSGI, borra todo su
contenido y deja solo esto (cambia TUUSUARIO por tu usuario de PythonAnywhere):

    import sys
    ruta = "/home/TUUSUARIO/estante-sur"
    if ruta not in sys.path:
        sys.path.insert(0, ruta)

    from wsgi_pythonanywhere import application

La base de datos (libreria.db) vive en el disco de PythonAnywhere, que es persistente. Se crea
una sola vez desde una consola Bash con "python seed.py" y el administrador con
"python crear_admin.py". Este archivo no ejecuta esos pasos a propósito: bajo WSGI no se puede
lanzar otro proceso de Python de forma fiable.
"""

from a2wsgi import ASGIMiddleware

from app.db import init_db
from app.main import app

# a2wsgi no ejecuta el "lifespan" de FastAPI, así que se prepara el esquema aquí.
init_db()

application = ASGIMiddleware(app)
