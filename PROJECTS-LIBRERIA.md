# Registro de cambios: Librería Virtual (Estante Sur)

Proyecto del portafolio de Darío. Independiente del projects.md de la cafetería (opencode).

## Reglas para los agentes

1. Leer este archivo completo antes de tocar el código.
2. Después de cada cambio, añadir una entrada al final de "Historial".
3. No reescribir ni borrar entradas anteriores; si algo se corrige, añadir una entrada nueva.
4. Indicar siempre qué agente hizo el cambio (Claude A o Claude B).
5. Si algo queda roto o pendiente, anotarlo en "Pendiente".
6. No cambiar las "Decisiones técnicas" sin aprobación de Darío.
7. Después de cada cambio, hacer un commit local de git (git add -A y git commit -m "mensaje claro"),
   para poder volver a la versión anterior si algo sale mal.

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

Para entrar al panel administrativo: registrar una cuenta en la tienda y ejecutar
    python crear_admin.py correo@ejemplo.com
(desde la carpeta del proyecto, con el entorno virtual activo). Después, en la cuenta aparece "Panel de administración".

## Estado actual

- [x] Esquema de base de datos y datos de prueba (schema.sql, seed.py)
- [x] API de libros, géneros, autores y editoriales con filtros y orden
- [x] Primer boceto del frontend: estante, pestañas, filtros, ficha, carrito
- [x] Adaptación a teléfonos y pantallas alargadas (barra inferior, ficha como hoja)
- [x] Registro e inicio de sesión (probado en un navegador simulado; falta el Brave de Darío)
- [x] Pedidos reales con descuento de inventario (falta probarlo en el Brave de Darío)
- [x] Panel administrativo (libros, pedidos y resumen; falta probarlo en el Brave de Darío)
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

### 2026-11-27 | Claude (chat de Claude Desktop) | Adaptación a teléfonos y pantallas alargadas
- Pedido de Darío: el sitio iba muy bien en el PC pero no tanto en el teléfono; hacerlo más responsive para pantallas
  pequeñas y alargadas, con un commit local por cambio.
- Git: la carpeta NO era un repositorio (no había historial). Se creó (rama main, sin remoto) con un commit base
  (3ce649e, estado anterior a estos cambios) y un commit por bloque de trabajo. Se añadió la regla 7 de arriba.
- Problemas encontrados (medidos en un Chrome sin interfaz): el dock vertical fijo a la derecha reservaba 68 a 88 px de ancho
  (en 320 px el contenido útil era 236 px); la ficha del libro no tenía altura máxima y su botón de cerrar salía de la pantalla
  al hacer scroll; el aviso "añadido" se estrechaba a media pantalla; pestañas, selectores y botones medían 40 a 42 px;
  los efectos de cursor se quedaban pegados tras tocar; nada respetaba las zonas seguras (muescas, barra inferior).
- Cambios en teléfonos (hasta 640 px): el dock pasa a ser una barra inferior horizontal y el contenido usa todo el ancho
  (ancho útil: 288, 328, 358 y 380 px en 320, 360, 390 y 412 px); la búsqueda se abre arriba y a todo lo ancho, para que el
  teclado no la tape, y Enter cierra el teclado y lleva a los resultados; el estante va de borde a borde y su texto de ayuda
  dice que se desliza; la ficha sube como hoja inferior con su propio desplazamiento y el botón de cerrar siempre visible
  (nuevo contenedor .detail-body, y .auth-body en la ventana de cuenta); el carrito respeta las zonas seguras; el "+1" sube
  desde el carrito; el aviso queda sobre la barra. Zonas táctiles de al menos 44 px (también en tabletas y horizontal con
  puntero táctil). Sin efectos de cursor pegados en pantallas táctiles. Con la ficha, la cuenta o el carrito abiertos, la
  página de fondo no se desplaza. En horizontal bajo (teléfono girado) todo es más compacto.
- Otros cambios: meta viewport con interactive-widget=resizes-content y meta theme-color (sigue el tema); la ventana de cuenta
  no enfoca el primer campo en pantallas táctiles; app.js usa el mismo origen como API cuando la página se abre desde otro
  equipo (IP de la red o túnel), y 127.0.0.1:8000 solo si se abre en el propio PC con otro puerto (Live Server).
- No se tocó: backend, esquema, Decisiones técnicas, ni el diseño en pantallas de más de 640 px (escritorio igual que antes).
- Probado: Chrome sin interfaz controlado por CDP contra el servidor real, en 320x568, 360x800, 390x844, 412x915, 844x390
  (horizontal), 768x1024 y 1366x768: sin desbordes horizontales, sin errores en la consola, ficha, carrito, búsqueda y cuenta
  abiertos y revisados en captura. Lógica de API_BASE comprobada con 7 casos.
- No probado: un teléfono físico, el teclado real, Safari de iPhone.
- Pendiente: ver el resultado en el teléfono de Darío (recargar la página con el servidor del túnel en marcha).

### 2026-11-28 | Claude (chat de Claude Desktop) | Pedidos: backend
- Pedido de Darío: seguir con los pedidos, pensado como proyecto de portafolio realista para Cuba. Entrega en la tienda o a domicilio; pago en efectivo al recibir o por transferencia. No hay pasarela de pago ni se pide ningún dato de tarjeta.
- Cambios: app/orders.py nuevo, con POST /api/orders (crear pedido) y GET /api/orders (mis pedidos), ambos con sesión. app/main.py incluye el router. app/db.py añade a una base ya existente las columnas nuevas de orders (migración que no borra datos). schema.sql trae las mismas columnas para bases nuevas.
- Reglas del servidor: los precios salen siempre de la base de datos; el stock se comprueba y se descuenta dentro de una transacción (BEGIN IMMEDIATE), así que si un libro no alcanza no se crea nada y el mensaje dice cuál es; si un libro viene repetido en varias líneas se suman sus ejemplares; máximo 20 ejemplares por libro y 30 libros distintos por pedido; con entrega a domicilio la dirección es obligatoria; el celular debe ser cubano de 8 dígitos (se admite +53).
- Todo pedido nace como 'pending'. El paso de pending a paid, shipped, delivered o cancelled (panel administrativo) queda pendiente.
- Probado: prueba automática con 31 comprobaciones contra copias del proyecto, con una base nueva y con una base antigua migrada; todas correctas. La migración se probó con una base creada con el esquema original de git: la fila previa se conserva y las columnas nuevas quedan con sus valores por defecto. Tu servidor del puerto 8000 se recargó solo (run.bat usa --reload) y ya aplicó la migración a tu libreria.db, que sigue sin pedidos.
- Pendiente: frontend (botón Hacer pedido, ventana de confirmación y Mis pedidos dentro de la cuenta).

### 2026-11-28 | Claude (chat de Claude Desktop) | Pedidos: frontend
- Cambios: frontend/js/pedidos.js (nuevo) con el botón Hacer pedido, la ventana de pedido con validación, la confirmación y "Mis pedidos" dentro de la cuenta. index.html: ventana de pedido, script nuevo y versión de caché 20261128. app.js: evento carrito:cambio y refreshCatalog (recarga el stock tras un pedido). auth.js: eventos sesion:cambio y cuenta:mostrada, sección Mis pedidos; sale el texto "estarán disponibles pronto". styles.css: estilos de pedidos.
- Probado: flujo completo en un navegador simulado (jsdom) con la página real y el servidor real: 20 comprobaciones correctas, incluido el caso de stock agotado mientras se prepara el pedido. Sin errores de JavaScript. Sintaxis de los tres scripts comprobada con Node.
- Pendiente: probarlo en el Brave de Darío y en el teléfono. Después, el panel administrativo.

### 2026-11-28 | Claude (chat de Claude Desktop) | Panel administrativo
- Pedido de Darío: seguir con el panel administrativo, realista para un proyecto de portafolio.
- Backend: app/admin.py con GET /api/admin/stats, GET y PATCH /api/admin/orders y CRUD de /api/admin/books (PUT, PATCH para activar y ajustar existencias, DELETE). Todas exigen rol admin leído de la base en cada petición. crear_admin.py (promover, crear o quitar un administrador; no deja quitar al único). main.py registra el router y permite PUT, PATCH y DELETE en CORS.
- Reglas de negocio: los estados de un pedido siguen un camino según el pago (transferencia: pendiente, pagado, enviado, entregado; efectivo: pendiente, enviado, entregado). Cancelar devuelve el stock en una transacción y solo una vez. Un libro ya vendido se desactiva en vez de borrarse. Las existencias se ajustan con una suma atómica que no baja de 0. Cobrado = entregado más transferencias pagadas.
- Frontend: admin.html, css/admin.css y js/admin.js (resumen, pedidos con acciones y confirmación, libros con búsqueda, filtros, ajuste rápido de existencias, formulario de crear y editar). auth.js muestra el enlace al panel solo a administradores. Versión de caché 20261129.
- Probado: 14 comprobaciones de crear_admin.py, 72 de la API de administración, 66 del panel y del acceso desde la tienda en un navegador simulado; regresión de pedidos correcta. Revisión visual con capturas de un Brave sin ventana (escritorio, móvil en iframe de 390 px, modo oscuro).
- Pendiente: probar en el Brave de Darío y en el teléfono. Después: ficha de libro como página propia; pruebas dentro del repositorio, README y GitHub.
