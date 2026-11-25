@echo off
rem Arranca Estante Sur: prepara lo que falte y abre el navegador.
cd /d "%~dp0"

if not exist venv (
  echo Creando entorno virtual...
  python -m venv venv
  venv\Scripts\python -m pip install -r requirements.txt
)
if not exist libreria.db (
  echo Creando la base de datos con datos de ejemplo...
  venv\Scripts\python seed.py
)

start "" http://127.0.0.1:8000
venv\Scripts\python -m uvicorn app.main:app --reload
