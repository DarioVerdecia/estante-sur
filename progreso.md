# progreso.md: traspaso entre agentes (Estante Sur, librería virtual)

Si eres un agente que continúa este trabajo: lee este archivo primero, luego PROJECTS-LIBRERIA.md
(historial de cambios) y trabaja. Cada vez que termines un bloque de trabajo, actualiza la sección
"Estado actual" y añade una línea en "Registro". Darío quiere este archivo siempre al día porque
las sesiones pueden cerrarse en cualquier momento.

## Qué es

Proyecto de portafolio de Darío: librería virtual ficticia "Estante Sur". Backend en Python con
FastAPI y SQLite; frontend en HTML, CSS y JavaScript sin framework, servido por el mismo servidor.
Precios en CUP (pesos cubanos). Ruta en la laptop de Darío: C:\Users\Dario\Desktop\libreria-virtual

## Cómo arrancar

- Doble clic en run.bat, o: venv\Scripts\activate, luego uvicorn app.main:app --reload
- Abrir http://127.0.0.1:8000 (si se abre frontend/index.html como archivo, también funciona: usa CORS).
- Reiniciar datos de prueba: python seed.py (borra y recrea libreria.db, también las cuentas).
- Crear un administrador: python crear_admin.py correo@ejemplo.com (ver "Panel administrativo").
- Control de versiones: git local en la rama main (sin remoto). Hacer un commit después de cada cambio
  (git add -A y git commit -m "mensaje"). Para ver el historial: git log --oneline. Para volver a un estado
  anterior de los archivos: git checkout <commit> -- . (o git revert <commit> para deshacer solo un cambio).
- Los archivos están guardados con finales de línea LF (comprobado el 2026-11-27); git en Windows avisa de una
  conversión a CRLF, es normal. Al editar con scripts, usar rutas absolutas.
- Al terminar la sesión del 2026-11-21 puede quedar un servidor uvicorn corriendo en una ventana
  minimizada (puerto 8000). Si run.bat dice que el puerto está ocupado, cerrar ese proceso.

## Rediseño pedido por Darío (2026-11-21): HECHO

1. Botón de modo claro/oscuro con luna y sol. Al pulsarlo, una onda circular parte del botón y cambia
   toda la página a su paso (como el Telegram móvil antiguo). Hecho con la API de transiciones de vista
   (document.startViewTransition) y una animación de clip-path en ::view-transition-new(root).
   Si el navegador no la tiene, o si el sistema pide menos movimiento, el cambio es instantáneo.
2. Tema guardado en localStorage ("estante-sur-tema"); por defecto sigue el tema del sistema.
   Un script en el <head> lo aplica antes de pintar para evitar destellos.
3. Dock fijo (position: fixed) en el borde derecho, centrado en vertical, junto a la barra de scroll,
   con tres botones: lupa, tema y carrito. Ya no hay botón de carrito en la cabecera.
4. Lupa: abre un panel de búsqueda que se despliega hacia la izquierda. Filtra en vivo; sale una
   etiqueta "Búsqueda: ..." sobre el catálogo con botón para quitarla. Esc cierra el panel. La tecla "/"
   abre la búsqueda. Se eliminó el campo "Buscar" del formulario de filtros.
5. Al añadir un libro: una portada diminuta vuela desde el botón hasta el carrito, el carrito salta y
   aparece un "+1" (o "+N") que sube y se desvanece; el contador hace un pequeño rebote. Los efectos y
   el aviso usan popover="manual" (capa superior del navegador) para verse incluso con la ficha abierta.
6. Animaciones fluidas: entrada del estante, de la cabecera y del dock; tarjetas que aparecen con
   deslizamiento al entrar en pantalla (IntersectionObserver); ficha del libro que se abre y se cierra
   con transición; cajón del carrito; pestañas con transición. Todo se desactiva con
   prefers-reduced-motion.
7. Adaptable a teléfono (versión inicial, REEMPLAZADA por la sección "Adaptación a móvil"): el dock se mantenía a la derecha (botones de 44 px) y el contenido reservaba
   espacio a su lado (variable --pad-r); cuadrícula de 2 columnas; filtros en 2 columnas; el estante
   se desplaza de lado. En pantallas táctiles el texto de ayuda del estante dice "Toca un lomo...".

## Adaptación a móvil (2026-11-27): HECHO

Pedido de Darío: que el sitio funcione bien en teléfonos, sobre todo en pantallas pequeñas y alargadas.

- Hasta 640 px el dock pasa a ser una barra inferior (lupa, tema, cuenta, carrito) y el contenido usa todo
  el ancho. Entre 641 y 1279 px el dock sigue vertical a la derecha reservando 88 px; desde 1280 px, igual que antes.
- La búsqueda se abre arriba a todo lo ancho (el teclado no la tapa); Enter cierra el teclado y va a los resultados.
- La ficha del libro es una hoja inferior en teléfono; la zona que se desplaza es .detail-body y el botón de
  cerrar queda fuera de ella, siempre visible. La ventana de cuenta usa lo mismo con .auth-body.
- Zonas táctiles de 44 px o más (con puntero táctil, en cualquier tamaño). Sin hover pegado (@media (hover: none)).
- Zonas seguras (env(safe-area-inset-*)), meta viewport con viewport-fit=cover e interactive-widget=resizes-content,
  theme-color que sigue al tema, fondo que no se desplaza con ficha o carrito abiertos (@media (pointer: coarse)).
- Todo el CSS responsive está agrupado al final de styles.css, bajo el título "Adaptación a pantallas".
- Cómo se probó: Chrome sin interfaz controlado por CDP (script en la carpeta temporal, no forma parte del proyecto)
  en 320, 360, 390, 412, 844x390 horizontal, 768 y 1366 px: sin desbordes ni errores, capturas revisadas.
- Caché del teléfono: index.html carga styles.css, app.js y auth.js con ?v=20261127. Al cambiar el CSS o el JS,
  subir ese número en las tres referencias para que los teléfonos descarguen la versión nueva.
- Falta: verlo en el teléfono real de Darío (por el túnel, con el servidor corriendo en el puerto del túnel).

## Archivos del frontend

- frontend/index.html: estructura, dock, panel de búsqueda, ficha (dialog), carrito (aside), aviso.
- frontend/css/styles.css: variables de tema en :root[data-theme="light"|"dark"]; colores por género
  (--gn, --gf, --gh, --gp, --gc y sus --*-on); todas las animaciones y la parte responsive.
- frontend/js/app.js: estado, API (API_BASE), tema, búsqueda, estante, filtros, ficha, carrito, efectos.
- frontend/js/auth.js: cuenta de usuario (ventana de registro/inicio de sesión, token en localStorage
  "estante-sur-sesion", envía Authorization: Bearer). Se carga después de app.js y usa sus globals.
- frontend/js/pedidos.js: botón Hacer pedido, ventana de pedido, confirmación y Mis pedidos (dentro de la cuenta).
- app/orders.py: POST /api/orders (crear pedido) y GET /api/orders (mis pedidos), con sesión. Los precios y el stock los decide solo el servidor, en una transacción.
- app/admin.py: rutas /api/admin/... (resumen, pedidos y libros) que exigen rol admin en cada petición. crear_admin.py: único modo de crear un administrador.
- frontend/admin.html, css/admin.css, js/admin.js: el panel de administración (página aparte que reutiliza styles.css y el token de la tienda).
- app/auth.py: rutas /api/auth/register, /login, /me, /logout; hash scrypt; sesiones con token aleatorio
  (en la base solo se guarda su SHA-256); límite de 5 intentos fallidos por 10 min. current_user() sirve
  para proteger rutas (pedidos, panel admin). La tabla sessions se crea desde app/db.py (SESSIONS_SQL).

## Cómo se probó

- En un navegador de prueba (Chromium sin pantalla) con datos simulados de la API: dock fijo tras el
  scroll, onda de tema (captura a mitad de la transición), tema persistente tras recargar, búsqueda con
  la lupa, vuelo de portada, +1, salto del carrito, añadir desde la ficha, móvil de 390 px sin
  desborde horizontal, y cero errores en la consola.
- La versión anterior (antes del rediseño) sí se verificó en el Brave real de Darío con el servidor real.
- PENDIENTE de verificar: ver el rediseño final en el Brave real de Darío con el servidor real
  (fuentes Palatino Linotype y Bahnschrift, onda de tema a velocidad real). Al final de la sesión las
  herramientas de PowerShell empezaron a fallar con "Access is denied" y Darío estaba usando la
  pantalla (vídeo), así que no se insistió.

## Pedidos (2026-11-28): HECHO, falta probarlo en tu Brave

Pedido de Darío: pedidos realistas para un proyecto de portafolio en Cuba. Entrega en la tienda o a domicilio; pago en efectivo al recibir o por transferencia. No hay pasarela de pago y no se pide ni se guarda ningún dato de tarjeta o cuenta bancaria.

- Flujo: el carrito se convierte en pedido con la sesión iniciada. Sin sesión, el botón abre la cuenta.
- Ventana de pedido: resumen, nombre (viene de la cuenta), celular cubano de 8 dígitos (se admite +53), entrega (la dirección solo se pide para domicilio), pago y notas opcionales.
- Confirmación con el número de pedido y lo que pasa después según la entrega y el pago.
- Mis pedidos, dentro de la cuenta: estado, fecha, total y libros. Un pedido con transferencia pendiente dice "Esperando la transferencia".
- Si alguien compra el stock mientras preparas el pedido, el servidor lo rechaza, la ventana se cierra, el carrito se ajusta y aparece un aviso.
- Base de datos: schema.sql y app/db.py añaden columnas a orders. Tu libreria.db las recibe sola al arrancar el servidor, sin perder datos.
- Versión de caché: ?v=20261128 en las cuatro referencias. Tras actualizar, recarga con Ctrl+F5.

Cómo se probó:
- API: 31 comprobaciones contra copias del proyecto (base nueva y base antigua migrada). Todas correctas.
- Migración: base creada con el esquema original, con una fila previa que se conserva.
- Navegador: flujo completo con la página real en un navegador simulado (jsdom): 20 comprobaciones, sin errores de JavaScript. No se ha probado en Brave ni en teléfono.

Pendiente:
- Probar el flujo en el Brave de Darío y en el teléfono (carrito, pedido, Mis pedidos).
- Panel administrativo: hecho el mismo día (ver "Panel administrativo").

## Panel administrativo (2026-11-28): HECHO, falta probarlo en tu Brave

Pedido de Darío: seguir con el panel después de los pedidos, realista para un proyecto de portafolio.

- Crear el primer administrador: no hay ninguna ruta pública para serlo. Registrar la cuenta en la tienda y, en PowerShell, dentro de la carpeta del proyecto y con el entorno virtual activo: `python crear_admin.py correo@ejemplo.com`. Promueve esa cuenta; si el correo no existe, pide nombre y contraseña (la contraseña no se ve ni queda en ningún archivo). `--quitar` devuelve la cuenta a cliente y no deja quitar al único administrador. Después de `python seed.py` (que recrea la base y borra las cuentas) hay que repetirlo.
- Entrar: iniciar sesión en la tienda. En la cuenta de un administrador aparece "Panel de administración" (frontend/admin.html). Sin sesión o con una cuenta de cliente la página dice que no hay acceso, y el servidor responde 401 o 403 igualmente: el rol se lee de la base de datos en cada petición.
- Resumen: pendientes, en curso, cobrado y poco stock (3 ejemplares o menos). Las tarjetas de pendientes, en curso y poco stock abren su lista. "Cobrado" suma lo entregado más las transferencias ya pagadas.
- Pedidos: filtro por estado; cliente, celular, correo, entrega, pago, nota y libros. Los botones dependen del pago. Transferencia: pendiente, pagado, enviado, entregado. Efectivo: pendiente, enviado, entregado (se cobra al entregar). Con entrega en la tienda, "enviado" se muestra como "listo para recoger" y "entregado" como "recogido". Cancelar pide confirmación y devuelve los ejemplares al stock en la misma transacción, una sola vez. No se cancela un pedido entregado ni uno de transferencia ya enviado.
- Libros: buscar por título o autor; mostrar todos, a la venta, desactivados o con poco stock; botones + y − de existencias (la suma se hace en la propia sentencia SQL y no puede dejar el stock por debajo de 0); crear y editar (el autor y la editorial nuevos se crean solos, sin distinguir mayúsculas); activar y desactivar; eliminar. Un libro que ya se vendió no se borra, se desactiva, para que los pedidos antiguos sigan mostrándolo; uno que nunca se pidió se borra del todo.
- Archivos: app/admin.py (rutas /api/admin/stats, /orders, /books), crear_admin.py, frontend/admin.html, frontend/css/admin.css, frontend/js/admin.js. Cambios menores en auth.js (enlace al panel), styles.css (a.btn y fuente de los textarea), main.py (router y CORS con PUT, PATCH y DELETE). Versión de caché ?v=20261129.
- Cómo se probó: crear_admin.py 14 comprobaciones; API de administración 72 comprobaciones contra copias del proyecto; panel y acceso desde la tienda 66 comprobaciones en un navegador simulado (jsdom) con las páginas reales; regresión de pedidos (API y tienda) correcta. Además, capturas con un Brave sin ventana y con perfil temporal, en escritorio, móvil (iframe de 390 px) y modo oscuro, y se corrigieron el color del enlace de cabecera, la alineación de columnas, los botones que saltaban de línea y la fuente de los textarea.
- Detalle de datos: el servidor guarda el celular sin espacios (55551234); el panel lo muestra como 5 555 1234.
- Pendiente: probar el panel en el Brave de Darío y en el teléfono; ficha de libro como página propia; pruebas dentro del repositorio (las actuales viven en una carpeta temporal), README y GitHub.

## Publicación para pruebas (2026-12-02): PREPARADA, falta crear la Space y subirla

Pedido de Darío: subir el sitio a un hosting gratuito solo para probarlo (Brave y teléfono real); cuando todo funcione, subir el código a GitHub como demostración. GitHub Pages no sirve: solo aloja archivos estáticos y este proyecto necesita el servidor FastAPI con SQLite.

- Hosting elegido: Hugging Face Spaces con Docker (gratis, sin tarjeta). Se duerme tras unas 48 horas sin visitas y despierta al visitarla. El disco no es persistente: cada reinicio recrea la base con los datos de ejemplo y se pierden pedidos y cuentas de prueba (es lo esperado).
- Archivos nuevos en main: Dockerfile (Python 3.12, usuario 1000, puerto 7860), .dockerignore, arranque_servidor.py (crea la base con seed.py si falta, crea un administrador de demostración si existe el secreto ADMIN_PASSWORD, y arranca uvicorn). run.bat y el uso local no cambian.
- Rama hf-space: es main más un README.md con la cabecera que exige Hugging Face (sdk: docker, app_port: 7860). Así el README de main queda libre para GitHub. Para actualizar la Space: commit en main, luego en hf-space git merge main, y subir hf-space a la rama main del remoto de la Space.
- Secretos de la Space (Settings, Variables and secrets): ADMIN_PASSWORD (secreto, mínimo 8 caracteres) y opcionalmente ADMIN_EMAIL (por defecto admin@estantesur.test). La contraseña no está en ningún archivo.
- Probar siempre desde la dirección directa https://usuario-nombre.hf.space y no desde la página de huggingface.co, que la muestra en un iframe y puede bloquear el localStorage de la sesión.
- Cómo se probó: copia del proyecto en una carpeta temporal, sin base: arranque_servidor.py creó la base con 18 libros y el administrador, /api/books respondió, index.html dio 200, el inicio de sesión del admin devolvió token, /api/admin/stats respondió con el token y dio 401 sin él. No se probó la imagen Docker (no hay Docker en esta laptop); se verá en el primer build de la Space.
## Estado actual

- [x] Backend completo para el catálogo (API de libros, géneros, autores, editoriales; filtros; orden)
- [x] Frontend rediseñado (ver arriba)
- [x] Adaptación a teléfonos y pantallas alargadas (ver "Adaptación a móvil"); falta verla en el teléfono real
- [ ] Revisión visual final del rediseño en el Brave de Darío y ajustes que pida
- [x] Registro e inicio de sesión: escrito (backend app/auth.py, frontend js/auth.js); probado en un navegador simulado, falta el Brave de Darío
- [x] Pedidos reales con descuento de inventario (ver "Pedidos (2026-11-28)"; falta el Brave de Darío)
- [x] Panel administrativo (ver "Panel administrativo (2026-11-28)"; falta el Brave de Darío)
- [x] Ficha de libro como página propia (ruta /libro/id-titulo, hecho el 2026-11-30)
- [ ] Pruebas finales, README y GitHub

## Registro

- 2026-11-21 | Claude A | Corrección de la carga desde file:/// y vista previa de VS Code (API_BASE y CORS);
  se añadieron run.bat, requirements.txt, .gitignore, PROJECTS-LIBRERIA.md.
- 2026-11-21 | Claude A | Creado este archivo. Rediseño completo de index.html, styles.css y app.js
  (tema claro/oscuro con onda, dock fijo, búsqueda con lupa, vuelo de portada, +1, animaciones fluidas,
  responsive). Ajustes finales: se ocultó la X nativa del campo de búsqueda, filtros en 2 columnas en
  móvil, texto de ayuda táctil.
- 2026-11-24 | Claude (chat de Claude Desktop) | Carrito: el botón − baja la cantidad de uno en uno y quita el libro
  al llegar a 0 (app.js: changeQty y renderCart). Detalle en PROJECTS-LIBRERIA.md. Sin probar aún en el navegador.
- 2026-11-24 | Claude (Claude Desktop) | Compartir por Dev Tunnels: el puerto 5353 estaba como Public pero sin ningún proceso
  escuchando. Se levantó el servidor con `python -m uvicorn app.main:app --port 5353` (terminal cmd de VS Code, con el venv
  activo) y el enlace https://rvj8ggk9-5353.use2.devtunnels.ms/ ya responde con el HTML de Estante Sur. Nota: el terminal pwsh
  de VS Code y la herramienta PowerShell de Claude Desktop fallan con "Access is denied"; usar el perfil Command Prompt.
  Para compartir, el servidor debe seguir corriendo en el puerto del túnel (run.bat usa el 8000, no el 5353).
- 2026-11-25 | Claude (chat de Claude Desktop) | Registro e inicio de sesión: backend (app/auth.py, tabla sessions en db.py,
  router en main.py, CORS con POST y cabecera Authorization) y frontend (botón de cuenta en el dock, ventana con
  pestañas, js/auth.js). "Hacer pedido" sigue desactivado hasta el paso de pedidos. No se pudo ejecutar nada
  (PowerShell sin acceso): falta probar el flujo completo. Detalle en PROJECTS-LIBRERIA.md.
- 2026-11-27 | Claude (chat de Claude Desktop) | Adaptación a teléfonos y pantallas alargadas: dock inferior, búsqueda arriba,
  ficha como hoja con botón de cerrar fijo, zonas táctiles de 44 px, sin hover pegado, zonas seguras, API_BASE para
  acceso desde otros equipos. Se creó el repositorio git (la carpeta no lo era) con commit base 3ce649e. Probado en Chrome
  sin interfaz en 7 tamaños; falta el teléfono real. Detalle en PROJECTS-LIBRERIA.md.
- 2026-11-28 | Claude (chat) | Pedidos: backend (ruta /api/orders, stock en transacción, migración de columnas) y frontend (ventana de pedido, confirmación y Mis pedidos). Detalle en la sección Pedidos y en PROJECTS-LIBRERIA.md.
- 2026-11-28 | Claude (chat) | Panel administrativo: rutas /api/admin, crear_admin.py y la página admin.html. Detalle en la sección Panel administrativo y en PROJECTS-LIBRERIA.md.
- 2026-12-02 | Claude (chat) | Publicación para pruebas: Dockerfile, .dockerignore, arranque_servidor.py y rama hf-space con el README de Hugging Face. Detalle en la sección Publicación para pruebas.
