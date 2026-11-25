# Registro de cambios: Librería Virtual (Estante Sur)

Proyecto del portafolio de Darío. Independiente del projects.md de la cafetería (opencode).

## Reglas para los agentes

1. Leer este archivo completo antes de tocar el código.
2. Después de cada cambio, añadir una entrada al final de "Historial".
3. No reescribir ni borrar entradas anteriores; si algo se corrige, añadir una entrada nueva.
4. Indicar siempre qué agente hizo el cambio (Claude A o Claude B).
5. Si algo queda roto o pendiente, anotarlo en "Pendiente".
6. No cambiar las "Decisiones técnicas" sin aprobación de Darío.

## Decisiones técnicas

- Backend: Python + FastAPI. Base de datos: SQLite (esquema en SQL estándar).
- Frontend: HTML, CSS y JavaScript sin framework, servido por el mismo servidor en http://127.0.0.1:8000
- Moneda: CUP (pesos cubanos), precios enteros.
- Diseño: color por género, estante de lomos como navegación, fuentes del sistema
  (Palatino Linotype y Bahnschrift) para funcionar sin internet. Paleta clara fija.
- Carrito: en el navegador (localStorage) hasta tener usuarios y pedidos.

## Cómo arrancar

Doble clic en run.bat, o:
    venv\Scripts\activate
    python seed.py            (solo la primera vez o para reiniciar los datos)
    uvicorn app.main:app --reload
Luego abrir http://127.0.0.1:8000

## Estado actual

- [x] Esquema de base de datos y datos de prueba (schema.sql, seed.py)
- [x] API de libros, géneros, autores y editoriales con filtros y orden
- [x] Primer boceto del frontend: estante, pestañas, filtros, ficha, carrito
- [ ] Registro e inicio de sesión
- [ ] Pedidos reales con descuento de inventario
- [ ] Panel administrativo (crear, leer, actualizar y eliminar libros y pedidos)
- [ ] Ficha de libro como página propia (hoy es una ventana emergente)
- [ ] Pruebas, README final, repositorio en GitHub

## Historial

### 2026-11-20 | Claude A | Inicio del proyecto
- Cambios: estructura, schema.sql, db.py (búsqueda sin tildes), main.py, seed.py.
- Pendiente: frontend, usuarios, pedidos, administración.

### 2026-11-20 | Claude A | Primer boceto del frontend
- Cambios: frontend/index.html, css/styles.css, js/app.js. El servidor sirve el frontend en "/".
- Pendiente: probar con el backend real en la laptop.

### 2026-11-21 | Claude A | Revisión y corrección tras la prueba de Darío
- Problema 1: al abrir frontend/index.html como archivo (file:///) o con la vista previa de VS Code,
  la página mostraba "No se pudo cargar el catálogo" porque pedía /api/... al origen equivocado.
  Corrección: app.js usa API_BASE (http://127.0.0.1:8000 cuando no la sirve el propio servidor) y
  main.py permite CORS para localhost, 127.0.0.1 y file:/// (origen "null").
- Problema 2: Brave oscurecía la página por su cuenta (modo oscuro automático). Corrección:
  meta color-scheme "only light" en index.html y color-scheme: only light en styles.css.
- Problema 3: con ventanas de menos de unos 1130 px los lomos obligaban a desplazar el estante.
  Corrección: los lomos se comprimen (flex-shrink, ancho mínimo 26 px); en móvil conservan su ancho y se desplaza.
- Otros: opciones "Todos"/"Todas" más cortas en los filtros; añadidos run.bat, requirements.txt, .gitignore.
- Probado: API real (todos los endpoints), ficha del libro en Brave con el servidor real.
- Pendiente: usuarios, pedidos, administración.

### 2026-11-21 | Claude A | Rediseño del frontend (pedido de Darío)
- Cambios: index.html, css/styles.css y js/app.js reescritos. Tema claro y oscuro con onda circular desde
  el botón; dock fijo a la derecha con lupa, tema y carrito; búsqueda en vivo con etiqueta de filtro;
  vuelo de portada, salto del carrito y "+1" al añadir; animaciones fluidas; responsive para teléfono.
- Detalle completo y estado: ver progreso.md.
- Pendiente: revisión visual final en el Brave de Darío; usuarios, pedidos, administración.

### 2026-11-24 | Claude (chat de Claude Desktop) | El botón − del carrito quita el libro al llegar a 0
- Pedido de Darío: al pulsar − en el carrito, la cantidad baja de uno en uno y, al llegar a 0, el libro se quita solo (sin tener que pulsar "Quitar").
- Cambios (solo frontend/js/app.js): changeQty() llama a removeFromCart() cuando la cantidad resultante es 0 o menos; en renderCart() el botón − ya no se deshabilita con 1 ejemplar y su aria-label pasa a "Quitar del carrito" en ese caso.
- No se tocó: index.html, styles.css, backend, ni el selector de cantidad de la ficha del libro (mínimo 1).
- Probado: lectura del diff. Pendiente de probar en el navegador (recargar con Ctrl+F5).

### 2026-11-25 | Claude (chat de Claude Desktop) | Registro e inicio de sesión
- Backend: nuevo app/auth.py con POST /api/auth/register, POST /api/auth/login, GET /api/auth/me y POST /api/auth/logout.
  Contraseñas con scrypt (biblioteca estándar de Python, sin dependencias nuevas) y sal aleatoria. Sesiones: token
  aleatorio que viaja en la cabecera Authorization: Bearer; en la base solo se guarda su SHA-256; caducan a los 30 días.
  Máximo 5 intentos fallidos de inicio de sesión por correo e IP cada 10 minutos (en memoria). Mismo mensaje y mismo
  tiempo de respuesta si el correo no existe o la contraseña es incorrecta. Las cuentas nuevas son siempre 'customer'.
- app/db.py: SESSIONS_SQL (tabla sessions, CREATE TABLE IF NOT EXISTS) se ejecuta siempre en init_db(), así una
  libreria.db ya existente la recibe sin perder datos. schema.sql NO se modificó.
- app/main.py: se incluye el router de auth; CORS permite GET y POST y las cabeceras Authorization y Content-Type.
- Frontend: botón de cuenta en el dock (punto verde cuando hay sesión), ventana con pestañas Iniciar sesión / Crear
  cuenta, vista de cuenta con Cerrar sesión (index.html, styles.css, nuevo js/auth.js). El texto bajo "Hacer pedido"
  cambia según haya sesión. app.js no se tocó.
- Decisión: token en localStorage y cabecera Authorization (en lugar de cookie) porque el frontend también se abre
  desde file:/// y otros orígenes. Riesgo asumido: un fallo XSS podría leer el token; todo el texto dinámico pasa por esc().
- Pendiente: probar el flujo completo (no hubo acceso a PowerShell); "Hacer pedido" sigue desactivado hasta el paso
  de pedidos; crear un usuario administrador (paso del panel admin).
