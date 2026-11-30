"use strict";

/* Panel de administración de Estante Sur.
   Página aparte (admin.html) que reutiliza styles.css y habla con /api/admin/... usando la sesión
   que la tienda guardó al iniciar sesión. El servidor comprueba el rol en cada petición:
   lo que aquí se oculta o se desactiva es solo comodidad, no seguridad. */

const SESSION_KEY = "estante-sur-sesion";
const THEME_KEY = "estante-sur-tema";
const LOW_STOCK = 3;

const IS_LOCAL_HOST = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const SERVED_BY_API = (location.protocol === "http:" || location.protocol === "https:")
  && (!IS_LOCAL_HOST || location.port === "8000" || location.port === "");
const API_BASE = SERVED_BY_API ? window.location.origin : "http://127.0.0.1:8000";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const el = {
  lock: $("#admin-lock"),
  lockTitle: $("#lock-title"),
  lockText: $("#lock-text"),
  app: $("#admin-app"),
  logout: $("#logout"),
  theme: $("#theme-toggle"),
  stats: $("#stats"),
  tabs: $("#admin-tabs"),
  panelOrders: $("#panel-pedidos"),
  panelBooks: $("#panel-libros"),
  orderFilter: $("#order-filter"),
  orderCount: $("#order-count"),
  orders: $("#orders"),
  bookQuery: $("#book-query"),
  bookShow: $("#book-show"),
  bookCount: $("#book-count"),
  bookNew: $("#book-new"),
  books: $("#books"),
  formDialog: $("#book-form-dialog"),
  formPanel: $("#book-form-panel"),
  confirm: $("#confirm-dialog"),
  confirmTitle: $("#confirm-title"),
  confirmText: $("#confirm-text"),
  confirmYes: $("#confirm-yes"),
  confirmNo: $("#confirm-no"),
  toast: $("#toast"),
};

const state = {
  token: null,
  user: null,
  stats: null,
  orders: [],
  books: [],
  booksLoaded: false,
  booksStale: false,
  genres: [],
  authors: [],
  publishers: [],
};

/* Utilidades */

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const money = (amount) => `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0")}\u00A0CUP`;
const norm = (text) => String(text ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function formatDate(value) {
  const date = new Date(String(value).replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("es", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// El servidor guarda el celular sin espacios (55551234); aquí se muestra como se lee y se dicta: 5 555 1234
function formatPhone(raw) {
  const match = /^(\+53)?(\d)(\d{3})(\d{4})$/.exec(String(raw ?? ""));
  return match ? `${match[1] ? "+53 " : ""}${match[2]} ${match[3]} ${match[4]}` : String(raw ?? "");
}

function readToken() {
  try { return localStorage.getItem(SESSION_KEY); } catch { return null; }
}

function clearToken() {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* sin almacenamiento: no hay nada que quitar */ }
}

/* Tema claro y oscuro (el mismo ajuste que usa la tienda) */

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function syncThemeButton() {
  const dark = currentTheme() === "dark";
  el.theme.setAttribute("aria-label", dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro");
  el.theme.title = dark ? "Modo claro" : "Modo oscuro";
}

function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = next === "dark" ? "#10171B" : "#E4EAE8";
  try { localStorage.setItem(THEME_KEY, next); } catch { /* sin almacenamiento: el tema dura solo esta visita */ }
  syncThemeButton();
}

/* Avisos */

let toastTimer;
let toastLeave;

function toast(message) {
  clearTimeout(toastTimer);
  clearTimeout(toastLeave);
  el.toast.textContent = message;
  el.toast.classList.remove("leaving");
  if (typeof el.toast.showPopover === "function") {
    if (!el.toast.matches(":popover-open")) el.toast.showPopover();
  } else {
    el.toast.style.display = "block";
  }
  toastTimer = setTimeout(() => {
    el.toast.classList.add("leaving");
    toastLeave = setTimeout(() => {
      if (typeof el.toast.hidePopover === "function") {
        if (el.toast.matches(":popover-open")) el.toast.hidePopover();
      } else {
        el.toast.style.display = "none";
      }
      el.toast.classList.remove("leaving");
    }, 240);
  }, 3600);
}

/* Confirmación (para lo que no se puede deshacer) */

let confirmResolve = null;

function settleConfirm(answer) {
  if (!confirmResolve) return;
  const resolve = confirmResolve;
  confirmResolve = null;
  if (el.confirm.open) el.confirm.close();
  resolve(answer);
}

function askConfirm({ title, text, label, danger = false }) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    el.confirmTitle.textContent = title;
    el.confirmText.textContent = text;
    el.confirmYes.textContent = label;
    el.confirmYes.classList.toggle("danger", danger);
    el.confirm.showModal();
  });
}

/* Conexión con el servidor */

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = "GET", body, params = {} } = {}) {
  const url = new URL(path, API_BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== "" && value != null) url.searchParams.set(key, value);
  }
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  let response;
  try {
    response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "No se pudo conectar con el servidor. Comprueba que esté en marcha.");
  }
  let data = null;
  if (response.status !== 204) {
    try { data = await response.json(); } catch { /* respuesta sin cuerpo */ }
  }
  if (!response.ok) {
    const detail = typeof data?.detail === "string"
      ? data.detail
      : "No se pudo completar la acción. Revisa los datos e inténtalo de nuevo.";
    throw new ApiError(response.status, detail);
  }
  return data;
}

function lock(message, title = "Acceso restringido") {
  el.app.hidden = true;
  el.logout.hidden = true;
  el.lock.hidden = false;
  el.lockTitle.textContent = title;
  el.lockText.textContent = message;
}

function unlock() {
  el.lock.hidden = true;
  el.app.hidden = false;
  el.logout.hidden = false;
}

// Un error de sesión o de permisos cierra el panel; cualquier otro se muestra como aviso
function fail(error) {
  if (error.status === 401) {
    clearToken();
    state.token = null;
    lock("Tu sesión expiró. Vuelve a iniciar sesión en la tienda.");
  } else if (error.status === 403) {
    lock("Esta cuenta no tiene permisos de administración.");
  } else {
    toast(error.message);
  }
}

/* Resumen */

function statHTML({ label, value, note, go = "", alert = false }) {
  const inner = `<span class="stat-label">${esc(label)}</span><strong class="stat-value">${esc(value)}</strong><span class="stat-note">${esc(note)}</span>`;
  return go
    ? `<button class="stat" type="button" data-go="${esc(go)}" data-alert="${alert}">${inner}</button>`
    : `<div class="stat">${inner}</div>`;
}

function renderStats() {
  const s = state.stats;
  if (!s) return;
  const inProgress = s.orders.paid + s.orders.shipped;
  el.stats.innerHTML = [
    statHTML({ label: "Pendientes", value: s.orders.pending, note: "pedidos por atender", go: "pedidos:pending", alert: s.orders.pending > 0 }),
    statHTML({ label: "En curso", value: inProgress, note: "pagados o en camino", go: "pedidos:shipped" }),
    statHTML({ label: "Cobrado", value: money(s.collected), note: "ventas confirmadas" }),
    statHTML({ label: "Poco stock", value: s.low_stock, note: `${plural(s.out_of_stock, "agotado", "agotados")}`, go: "libros:low", alert: s.low_stock > 0 }),
  ].join("");
}

async function loadStats() {
  try {
    state.stats = await api("/api/admin/stats");
    renderStats();
  } catch (error) {
    fail(error);
  }
}

/* Pedidos */

const PAYMENT_LABEL = { cash: "Efectivo al recibir", transfer: "Transferencia" };

function statusText(order) {
  const delivery = order.delivery_method === "delivery";
  switch (order.status) {
    case "pending": return order.payment_method === "transfer" ? "Esperando la transferencia" : "Pendiente";
    case "paid": return "Pagado";
    case "shipped": return delivery ? "En camino" : "Listo para recoger";
    case "delivered": return delivery ? "Entregado" : "Recogido";
    case "cancelled": return "Cancelado";
    default: return order.status;
  }
}

function actionText(status, order) {
  const delivery = order.delivery_method === "delivery";
  switch (status) {
    case "paid": return "Marcar como pagado";
    case "shipped": return delivery ? "Marcar en camino" : "Marcar listo para recoger";
    case "delivered": return delivery ? "Marcar entregado" : "Marcar recogido";
    case "cancelled": return "Cancelar pedido";
    default: return status;
  }
}

function orderHTML(order) {
  const delivery = order.delivery_method === "delivery";
  const copies = order.items.reduce((sum, line) => sum + line.quantity, 0);
  const phone = esc(order.customer_phone.replace(/[^\d+]/g, ""));
  const lines = order.items.map((line) => `
        <p><span>${esc(line.title)} <span class="order-qty">× ${line.quantity}</span></span><span>${money(line.quantity * line.unit_price)}</span></p>`).join("");
  const actions = order.next_statuses.map((status) => `
        <button class="btn${status === "cancelled" ? " danger" : ""}" type="button" data-order-status="${esc(status)}">${esc(actionText(status, order))}</button>`).join("");

  return `
    <article class="a-order" data-id="${order.id}">
      <div class="a-order-head">
        <strong>Pedido nº ${order.id}</strong>
        <span class="a-date">${esc(formatDate(order.created_at))}</span>
        <span class="order-status" data-status="${esc(order.status)}">${esc(statusText(order))}</span>
      </div>
      <div class="a-order-body">
        <div class="a-block">
          <h3>Cliente</h3>
          <p><strong>${esc(order.customer_name)}</strong></p>
          <p><a href="tel:${phone}">${esc(formatPhone(order.customer_phone))}</a></p>
          <p>${esc(order.user_email)}</p>
          <h3>${delivery ? "Entrega a domicilio" : "Recoger en la tienda"}</h3>
          ${delivery ? `<p>${esc(order.delivery_address)}</p>` : ""}
          <p>${esc(PAYMENT_LABEL[order.payment_method] ?? order.payment_method)}</p>
          ${order.notes ? `<p class="a-notes">Nota: ${esc(order.notes)}</p>` : ""}
        </div>
        <div class="a-block a-lines">
          <h3>${plural(copies, "ejemplar", "ejemplares")}</h3>${lines}
        </div>
      </div>
      <div class="a-order-foot">
        <span class="a-total">Total ${money(order.total)}</span>
        <div class="a-actions">${actions}</div>
      </div>
    </article>`;
}

function renderOrders() {
  const total = state.orders.length;
  el.orderCount.textContent = total === 0 ? "" : plural(total, "pedido", "pedidos");
  el.orders.innerHTML = total === 0
    ? `<p class="a-empty">No hay pedidos con ese estado.</p>`
    : state.orders.map(orderHTML).join("");
}

async function loadOrders() {
  try {
    state.orders = await api("/api/admin/orders", { params: { status: el.orderFilter.value } });
    renderOrders();
  } catch (error) {
    fail(error);
  }
}

async function changeOrderStatus(order, status) {
  if (status === "cancelled") {
    const copies = order.items.reduce((sum, line) => sum + line.quantity, 0);
    const refund = order.payment_method === "transfer" && order.status !== "pending"
      ? " Si el cliente ya pagó, la devolución del dinero se hace fuera de este panel."
      : "";
    const ok = await askConfirm({
      title: `Cancelar el pedido nº ${order.id}`,
      text: `${plural(copies, "ejemplar vuelve", "ejemplares vuelven")} al stock y el pedido no se puede reabrir.${refund}`,
      label: "Cancelar pedido",
      danger: true,
    });
    if (!ok) return;
  }
  try {
    const updated = await api(`/api/admin/orders/${order.id}`, { method: "PATCH", body: { status } });
    toast(`Pedido nº ${order.id}: ${statusText(updated).toLowerCase()}.`);
    state.booksStale = true;
    await Promise.all([loadOrders(), loadStats()]);
  } catch (error) {
    fail(error);
    await Promise.all([loadOrders(), loadStats()]); // otro administrador pudo cambiarlo antes
  }
}

el.orders.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-order-status]");
  if (!button) return;
  const id = Number(button.closest(".a-order").dataset.id);
  const order = state.orders.find((item) => item.id === id);
  if (!order) return;
  $$("button", button.closest(".a-actions")).forEach((b) => { b.disabled = true; });
  changeOrderStatus(order, button.dataset.orderStatus).finally(() => {
    $$("button", button.closest(".a-actions") ?? document.createElement("div")).forEach((b) => { b.disabled = false; });
  });
});

el.orderFilter.addEventListener("change", loadOrders);

/* Libros */

function bookRowHTML(book) {
  const low = book.active && book.stock <= LOW_STOCK;
  const note = book.stock === 0 ? "Agotado" : low ? "Poco stock" : "";
  const where = [book.author, book.genre, [book.publisher, book.year].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  return `
    <article class="a-book${book.active ? "" : " is-off"}" data-id="${book.id}">
      <div class="a-book-main">
        <p class="a-book-title">${esc(book.title)}</p>
        <p class="a-book-sub">${esc(where)}</p>
      </div>
      <p class="a-book-price">${money(book.price)}</p>
      <div class="a-book-stock">
        <div class="stepper" role="group" aria-label="Ejemplares de ${esc(book.title)}">
          <button type="button" data-stock="-1" aria-label="Quitar un ejemplar"${book.stock <= 0 ? " disabled" : ""}>&minus;</button>
          <output>${book.stock}</output>
          <button type="button" data-stock="1" aria-label="Añadir un ejemplar">+</button>
        </div>
        ${note ? `<span class="a-stock-note">${note}</span>` : ""}
      </div>
      <span class="order-status" data-status="${book.active ? "paid" : "cancelled"}">${book.active ? "A la venta" : "Desactivado"}</span>
      <div class="a-actions">
        <button class="btn secondary" type="button" data-book-edit>Editar</button>
        <button class="btn secondary" type="button" data-book-toggle>${book.active ? "Desactivar" : "Activar"}</button>
        <button class="btn danger" type="button" data-book-delete>Eliminar</button>
      </div>
    </article>`;
}

function visibleBooks() {
  const query = norm(el.bookQuery.value.trim());
  const show = el.bookShow.value;
  return state.books.filter((book) => {
    if (show === "active" && !book.active) return false;
    if (show === "inactive" && book.active) return false;
    if (show === "low" && !(book.active && book.stock <= LOW_STOCK)) return false;
    return !query || norm(book.title).includes(query) || norm(book.author).includes(query);
  });
}

function renderBooks() {
  const shown = visibleBooks();
  el.bookCount.textContent = `${shown.length} de ${plural(state.books.length, "libro", "libros")}`;
  el.books.innerHTML = shown.length === 0
    ? `<p class="a-empty">Ningún libro coincide con ese filtro.</p>`
    : shown.map(bookRowHTML).join("");
}

async function loadBooks() {
  try {
    state.books = await api("/api/admin/books");
    state.booksLoaded = true;
    state.booksStale = false;
    renderBooks();
  } catch (error) {
    fail(error);
  }
}

async function loadRefs() {
  try {
    const [genres, authors, publishers] = await Promise.all([
      api("/api/genres"), api("/api/authors"), api("/api/publishers"),
    ]);
    state.genres = genres;
    state.authors = authors;
    state.publishers = publishers;
  } catch (error) {
    if (error.status === 401 || error.status === 403) fail(error);
    // Las listas solo sirven para sugerir nombres en el formulario; sin ellas se puede escribir igual
  }
}

function replaceBook(book) {
  const index = state.books.findIndex((item) => item.id === book.id);
  if (index >= 0) state.books[index] = book;
  renderBooks();
}

async function patchBook(book, body, message) {
  try {
    const updated = await api(`/api/admin/books/${book.id}`, { method: "PATCH", body });
    replaceBook(updated);
    if (message) toast(message(updated));
    await loadStats();
  } catch (error) {
    fail(error);
    await loadBooks();
  }
}

async function deleteBook(book) {
  const ok = await askConfirm({
    title: `Eliminar «${book.title}»`,
    text: "Si ya se vendió en algún pedido, se desactiva en vez de borrarse, para que los pedidos antiguos sigan mostrándolo. Si nunca se pidió, se borra del todo.",
    label: "Eliminar libro",
    danger: true,
  });
  if (!ok) return;
  try {
    const result = await api(`/api/admin/books/${book.id}`, { method: "DELETE" });
    toast(result.deleted ? `«${book.title}» se eliminó.` : `«${book.title}» ya se vendió: quedó desactivado.`);
    await Promise.all([loadBooks(), loadStats()]);
  } catch (error) {
    fail(error);
    await loadBooks();
  }
}

el.books.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  const row = event.target.closest(".a-book");
  if (!button || !row) return;
  const book = state.books.find((item) => item.id === Number(row.dataset.id));
  if (!book) return;

  if (button.dataset.stock) {
    $$(".stepper button", row).forEach((b) => { b.disabled = true; });
    patchBook(book, { stock_delta: Number(button.dataset.stock) });
  } else if (button.hasAttribute("data-book-edit")) {
    openBookForm(book);
  } else if (button.hasAttribute("data-book-toggle")) {
    patchBook(book, { active: !book.active }, (updated) => (updated.active ? `«${updated.title}» vuelve a estar a la venta.` : `«${updated.title}» está desactivado y no se ve en la tienda.`));
  } else if (button.hasAttribute("data-book-delete")) {
    deleteBook(book);
  }
});

el.bookQuery.addEventListener("input", renderBooks);
el.bookShow.addEventListener("change", renderBooks);

/* Formulario de libro (crear y editar) */

function optionsHTML(items, selectedId) {
  return items.map((item) => `<option value="${item.id}"${item.id === selectedId ? " selected" : ""}>${esc(item.name)}</option>`).join("");
}

function bookFormHTML(book) {
  const b = book ?? { title: "", author: "", publisher: "", description: "", isbn: "", year: "", price: "", stock: 1, genre_id: state.genres[0]?.id, active: true };
  const datalist = (id, items) => `<datalist id="${id}">${items.map((item) => `<option value="${esc(item.name)}"></option>`).join("")}</datalist>`;
  return `
    <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
    <div class="checkout-body">
      <h2 id="book-form-title">${book ? "Editar libro" : "Nuevo libro"}</h2>
      <form class="checkout-form" novalidate data-id="${book ? book.id : ""}">
        <div class="form-grid">
          <label class="field wide"><span>Título</span>
            <input type="text" name="title" maxlength="200" value="${esc(b.title)}" required></label>
          <label class="field wide"><span>Autor</span>
            <input type="text" name="author" maxlength="120" list="dl-authors" autocomplete="off" value="${esc(b.author)}" required></label>
          <label class="field"><span>Editorial (opcional)</span>
            <input type="text" name="publisher" maxlength="120" list="dl-publishers" autocomplete="off" value="${esc(b.publisher)}"></label>
          <label class="field"><span>Género</span>
            <select name="genre_id">${optionsHTML(state.genres, b.genre_id)}</select></label>
          <label class="field"><span>Año</span>
            <input type="number" name="year" min="1400" max="2100" step="1" inputmode="numeric" value="${esc(b.year)}" required></label>
          <label class="field"><span>Precio (CUP)</span>
            <input type="number" name="price" min="0" step="1" inputmode="numeric" value="${esc(b.price)}" required></label>
          <label class="field"><span>Ejemplares</span>
            <input type="number" name="stock" min="0" step="1" inputmode="numeric" value="${esc(b.stock)}" required></label>
          <label class="field"><span>ISBN (opcional)</span>
            <input type="text" name="isbn" maxlength="20" autocomplete="off" value="${esc(b.isbn)}"></label>
          <label class="field wide"><span>Descripción</span>
            <textarea name="description" rows="4" maxlength="2000">${esc(b.description)}</textarea></label>
          <label class="choice wide"><input type="checkbox" name="active"${b.active ? " checked" : ""}><span>A la venta (se ve en la tienda)</span></label>
        </div>
        ${datalist("dl-authors", state.authors)}${datalist("dl-publishers", state.publishers)}
        <p class="auth-error" role="alert" hidden></p>
        <button class="btn" type="submit">${book ? "Guardar cambios" : "Crear libro"}</button>
      </form>
    </div>`;
}

function openBookForm(book = null) {
  el.formPanel.innerHTML = bookFormHTML(book);
  el.formDialog.showModal();
  // En pantallas táctiles no se enfoca el campo solo, para que el teclado no tape la ventana
  if (window.matchMedia("(hover: hover)").matches) $('input[name="title"]', el.formPanel)?.focus();
}

const numberOrNull = (value) => (value === "" || value == null || Number.isNaN(Number(value)) ? null : Number(value));

function validateBook(book) {
  if (!book.title.trim()) return "Escribe el título del libro.";
  if (!book.author.trim()) return "Escribe el autor.";
  if (book.year === null || book.year < 1400 || book.year > 2100) return "El año debe estar entre 1400 y 2100.";
  if (book.price === null || book.price < 0) return "Escribe el precio en CUP (0 o más).";
  if (book.stock === null || book.stock < 0) return "Escribe cuántos ejemplares hay (0 o más).";
  if (book.genre_id === null) return "Elige un género.";
  return "";
}

async function submitBookForm(form) {
  const error = $(".auth-error", form);
  error.hidden = true;
  const f = form.elements;
  const payload = {
    title: f.title.value,
    author: f.author.value,
    publisher: f.publisher.value,
    description: f.description.value,
    isbn: f.isbn.value,
    year: numberOrNull(f.year.value),
    price: numberOrNull(f.price.value),
    stock: numberOrNull(f.stock.value),
    genre_id: numberOrNull(f.genre_id.value),
    active: f.active.checked,
  };
  const problem = validateBook(payload);
  if (problem) {
    error.textContent = problem;
    error.hidden = false;
    return;
  }

  const id = form.dataset.id;
  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  try {
    await api(id ? `/api/admin/books/${id}` : "/api/admin/books", { method: id ? "PUT" : "POST", body: payload });
    el.formDialog.close();
    toast(id ? "Cambios guardados." : "Libro creado.");
    await Promise.all([loadBooks(), loadStats(), loadRefs()]);
  } catch (failure) {
    if (failure.status === 401 || failure.status === 403) {
      el.formDialog.close();
      fail(failure);
    } else {
      error.textContent = failure.message;
      error.hidden = false;
    }
  } finally {
    submit.disabled = false;
  }
}

el.bookNew.addEventListener("click", () => openBookForm());

el.formPanel.addEventListener("click", (event) => {
  if (event.target.closest("[data-close]")) el.formDialog.close();
});

el.formPanel.addEventListener("submit", (event) => {
  event.preventDefault();
  submitBookForm(event.target);
});

el.formDialog.addEventListener("click", (event) => {
  if (event.target === el.formDialog) el.formDialog.close();
});

/* Confirmación: botones, tecla Esc y clic fuera */

el.confirmYes.addEventListener("click", () => settleConfirm(true));
el.confirmNo.addEventListener("click", () => settleConfirm(false));
el.confirm.addEventListener("close", () => settleConfirm(false));
el.confirm.addEventListener("click", (event) => {
  if (event.target === el.confirm) settleConfirm(false);
});

/* Pestañas y accesos del resumen */

function setTab(tab) {
  $$(".tab", el.tabs).forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.tab === tab)));
  el.panelOrders.hidden = tab !== "pedidos";
  el.panelBooks.hidden = tab !== "libros";
  if (tab === "libros") {
    if (!state.booksLoaded || state.booksStale) loadBooks();
    else renderBooks();
  }
}

el.tabs.addEventListener("click", (event) => {
  const button = event.target.closest(".tab");
  if (button) setTab(button.dataset.tab);
});

el.stats.addEventListener("click", (event) => {
  const card = event.target.closest("[data-go]");
  if (!card) return;
  const [tab, filter = ""] = card.dataset.go.split(":");
  if (tab === "pedidos") {
    el.orderFilter.value = filter;
    setTab("pedidos");
    loadOrders();
  } else {
    el.bookShow.value = filter || "all";
    setTab("libros");
  }
});

/* Sesión y arranque */

el.theme.addEventListener("click", toggleTheme);

el.logout.addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST" }); } catch { /* si ya caducó, da igual */ }
  clearToken();
  state.token = null;
  lock("Cerraste la sesión. Vuelve a la tienda para entrar de nuevo.", "Sesión cerrada");
});

async function start() {
  syncThemeButton();
  state.token = readToken();
  if (!state.token) {
    lock("Para entrar al panel, inicia sesión en la tienda con una cuenta de administrador.");
    return;
  }
  try {
    state.user = await api("/api/auth/me");
  } catch (error) {
    if (error.status === 401) {
      clearToken();
      state.token = null;
      lock("Tu sesión expiró. Vuelve a iniciar sesión en la tienda.");
    } else {
      lock(error.message, "No se pudo abrir el panel");
    }
    return;
  }
  if (state.user.role !== "admin") {
    lock("Esta cuenta no tiene permisos de administración.");
    return;
  }
  unlock();
  await Promise.all([loadStats(), loadOrders(), loadRefs()]);
}

start();
