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
- Reiniciar datos de prueba: python seed.py (borra y recrea libreria.db).
- Los archivos del frontend están guardados con finales de línea CRLF (Windows). Al editarlos con
  scripts, normalizar a LF para buscar y volver a CRLF al guardar.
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
7. Adaptable a teléfono: el dock se mantiene a la derecha (botones de 44 px) y el contenido reserva
   espacio a su lado (variable --pad-r); cuadrícula de 2 columnas; filtros en 2 columnas; el estante
   se desplaza de lado. En pantallas táctiles el texto de ayuda del estante dice "Toca un lomo...".

## Archivos del frontend

- frontend/index.html: estructura, dock, panel de búsqueda, ficha (dialog), carrito (aside), aviso.
- frontend/css/styles.css: variables de tema en :root[data-theme="light"|"dark"]; colores por género
  (--gn, --gf, --gh, --gp, --gc y sus --*-on); todas las animaciones y la parte responsive.
- frontend/js/app.js: estado, API (API_BASE), tema, búsqueda, estante, filtros, ficha, carrito, efectos.
- frontend/js/auth.js: cuenta de usuario (ventana de registro/inicio de sesión, token en localStorage
  "estante-sur-sesion", envía Authorization: Bearer). Se carga después de app.js y usa sus globals.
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

## Estado actual

- [x] Backend completo para el catálogo (API de libros, géneros, autores, editoriales; filtros; orden)
- [x] Frontend rediseñado (ver arriba)
- [ ] Revisión visual final del rediseño en el Brave de Darío y ajustes que pida
- [x] Registro e inicio de sesión: escrito (backend app/auth.py, frontend js/auth.js); PENDIENTE de probar en el navegador
- [ ] Pedidos reales con descuento de inventario
- [ ] Panel administrativo
- [ ] Ficha de libro como página propia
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
