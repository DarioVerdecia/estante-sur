"use strict";

/* Estante Sur: frontend sin framework.
   Habla con el backend (FastAPI) mediante /api/... y guarda el carrito y el tema en el navegador. */

const CART_KEY = "estante-sur-carrito";
const THEME_KEY = "estante-sur-tema";

// Si la página se abre desde otro lugar (archivo local, Live Server, vista previa de VS Code),
// la API se pide al servidor de FastAPI. Si la sirve el propio servidor, se usa la ruta relativa.
// Si la página se abre desde otro equipo (el teléfono por la IP de la red o por un túnel) la API es el mismo origen;
// solo en el propio PC con otro puerto (Live Server) se usa 127.0.0.1:8000.
const IS_LOCAL_HOST = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const SERVED_BY_API = (location.protocol === "http:" || location.protocol === "https:")
  && (!IS_LOCAL_HOST || location.port === "8000" || location.port === "");
const API_BASE = SERVED_BY_API ? window.location.origin : "http://127.0.0.1:8000";

const $ = (selector, root = document) => root.querySelector(selector);

const el = {
  lede: $("#lede"),
  shelf: $("#shelf"),
  caption: $("#shelf-caption"),
  tabs: $("#tabs"),
  catalog: $("#catalog"),
  author: $("#f-author"),
  publisher: $("#f-publisher"),
  price: $("#f-price"),
  priceLabel: $("#f-price-label"),
  sort: $("#f-sort"),
  filters: $("#filters"),
  count: $("#result-count"),
  chip: $("#search-chip"),
  chipText: $("#search-chip-text"),
  chipClear: $("#search-chip-clear"),
  clear: $("#clear-filters"),
  grid: $("#grid"),
  empty: $("#empty"),
  dialog: $("#book-dialog"),
  detail: $("#detail"),
  scrim: $("#scrim"),
  drawer: $("#drawer"),
  cartOpen: $("#cart-open"),
  cartClose: $("#cart-close"),
  cartCount: $("#cart-count"),
  cartItems: $("#cart-items"),
  cartTotal: $("#cart-total"),
  toast: $("#toast"),
  themeBtn: $("#theme-toggle"),
  searchOpen: $("#search-open"),
  searchPanel: $("#search-panel"),
  searchInput: $("#search-input"),
  searchClear: $("#search-clear"),
  dock: $("#dock"),
};

// En pantallas táctiles no hay cursor: el texto de ayuda cambia
if (window.matchMedia("(hover: none)").matches) {
  el.caption.textContent = "Desliza el estante hacia los lados y toca un lomo para ver su ficha.";
}
const CAPTION_DEFAULT = el.caption.textContent;
const EMPTY_DEFAULT = el.empty.innerHTML;

const state = {
  genres: [],
  all: [],
  byId: new Map(),
  priceCap: 0,
  filters: { q: "", genreId: null, authorId: "", publisherId: "", maxPrice: null, sort: "title" },
  cart: loadCart(),
  lastAddedId: null,
  controller: null,
};

/* Utilidades */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function money(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0") + "\u00A0CUP";
}

function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

async function api(path, params = {}, signal) {
  const url = new URL(path, API_BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") url.searchParams.set(key, value);
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Error ${response.status} al pedir ${path}`);
  return response.json();
}

function stockNote(stock) {
  if (stock === 0) return `<span class="stock-note low">Agotado</span>`;
  if (stock <= 3) return `<span class="stock-note low">Quedan ${stock}</span>`;
  return `<span class="stock-note">Disponible</span>`;
}

function coverHTML(book) {
  return `<span class="cover g-${esc(book.genre_slug)}"><span class="cover-title">${esc(book.title)}</span></span>`;
}

/* Tema claro y oscuro, con onda que parte del botón */

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function syncThemeButton() {
  const dark = currentTheme() === "dark";
  const label = dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  el.themeBtn.setAttribute("aria-label", label);
  el.themeBtn.title = dark ? "Modo claro" : "Modo oscuro";
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === "dark" ? "#10171B" : "#E4EAE8";
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* sin almacenamiento: el tema vale solo para esta visita */
  }
  syncThemeButton();
}

let themeBusy = false;

function toggleTheme() {
  if (themeBusy) return;
  const next = currentTheme() === "dark" ? "light" : "dark";

  if (!document.startViewTransition || reduceMotion()) {
    applyTheme(next);
    return;
  }

  const rect = el.themeBtn.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  themeBusy = true;
  const transition = document.startViewTransition(() => applyTheme(next));
  transition.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 800, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)" },
    );
  }).catch(() => {});
  transition.finished.finally(() => { themeBusy = false; });
}

/* Avisos y efectos (usan la capa superior del navegador para verse incluso sobre la ficha abierta) */

let toastTimer;
let toastLeave;

function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("leaving");
  if (typeof el.toast.showPopover === "function") {
    if (!el.toast.matches(":popover-open")) el.toast.showPopover();
  } else {
    el.toast.style.display = "block";
  }
  clearTimeout(toastTimer);
  clearTimeout(toastLeave);
  toastTimer = setTimeout(() => {
    el.toast.classList.add("leaving");
    toastLeave = setTimeout(() => {
      if (typeof el.toast.hidePopover === "function") {
        if (el.toast.matches(":popover-open")) el.toast.hidePopover();
      } else {
        el.toast.style.display = "none";
      }
      el.toast.classList.remove("leaving");
    }, 230);
  }, 2400);
}

function fxNode(innerHTML) {
  const node = document.createElement("div");
  node.className = "fx";
  node.popover = "manual";
  node.innerHTML = innerHTML;
  document.body.append(node);
  try {
    node.showPopover();
  } catch {
    /* sin API de popover: el efecto se omite */
  }
  return node;
}

function bumpBadge() {
  el.cartCount.classList.remove("bump");
  void el.cartCount.offsetWidth;
  el.cartCount.classList.add("bump");
}

function cartFeedback(source, slug, qty) {
  if (reduceMotion()) return;

  const cart = el.cartOpen.getBoundingClientRect();
  const tx = cart.left + cart.width / 2;
  const ty = cart.top + cart.height / 2;
  const FLY = 620;
  let delay = 0;

  // Una portada diminuta vuela desde el botón pulsado hasta el carrito
  if (source) {
    const from = source.getBoundingClientRect();
    const sx = from.left + from.width / 2;
    const sy = from.top + from.height / 2;
    const flyer = fxNode(`<div class="fly g-${esc(slug)}"></div>`);
    flyer.style.left = `${sx - 12}px`;
    flyer.style.top = `${sy - 17}px`;
    const inner = flyer.firstElementChild;

    const horizontal = flyer.animate(
      [{ transform: "translateX(0)" }, { transform: `translateX(${tx - sx}px)` }],
      { duration: FLY, easing: "cubic-bezier(.45, 0, .55, 1)", fill: "forwards" },
    );
    inner.animate(
      [
        { transform: "translateY(0) scale(1.2) rotate(-8deg)", opacity: 1 },
        { transform: `translateY(${ty - sy}px) scale(.35) rotate(24deg)`, opacity: .9 },
      ],
      { duration: FLY, easing: "cubic-bezier(.35, -.7, .75, .7)", fill: "forwards" },
    );
    horizontal.finished.then(() => flyer.remove()).catch(() => flyer.remove());
    delay = FLY - 70;
  }

  // Al llegar: el carrito salta y aparece un "+1"
  setTimeout(() => {
    el.cartOpen.classList.remove("jump");
    void el.cartOpen.offsetWidth;
    el.cartOpen.classList.add("jump");
    bumpBadge();

    const pill = fxNode(`<div class="plus-one">+${qty}</div>`);
    // Con el dock horizontal (teléfonos) el "+1" sube desde encima del carrito; con el vertical sale a su izquierda
    const dockIsRow = getComputedStyle(el.dock).flexDirection === "row";
    pill.style.left = dockIsRow ? `${tx}px` : `${cart.left - 10}px`;
    pill.style.top = dockIsRow ? `${cart.top - 6}px` : `${ty}px`;
    const base = dockIsRow ? "translate(-50%, -100%)" : "translate(-100%, -50%)";
    const animation = pill.firstElementChild.animate(
      [
        { transform: `${base} translateY(8px) scale(.5)`, opacity: 0 },
        { transform: `${base} translateY(-4px) scale(1.08)`, opacity: 1, offset: .25 },
        { transform: `${base} translateY(-40px) scale(1)`, opacity: 0 },
      ],
      { duration: 950, easing: "cubic-bezier(.2, .7, .2, 1)", fill: "forwards" },
    );
    animation.finished.then(() => pill.remove()).catch(() => pill.remove());
    el.cartOpen.addEventListener("animationend", () => el.cartOpen.classList.remove("jump"), { once: true });
  }, delay);
}

/* Carrito (se guarda en el navegador) */

function loadCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
  } catch {
    /* sin almacenamiento disponible: el carrito vive solo en esta sesión */
  }
}

function cartUnits() {
  return Object.values(state.cart).reduce((sum, item) => sum + item.qty, 0);
}

function cartTotal() {
  return Object.values(state.cart).reduce((sum, item) => sum + item.qty * item.price, 0);
}

function addToCart(book, qty = 1, source = null) {
  const current = state.cart[book.id]?.qty ?? 0;
  const next = Math.min(current + qty, book.stock);
  if (next === current) {
    toast(`Ya tienes en el carrito todos los ejemplares de «${book.title}».`);
    return false;
  }
  state.cart[book.id] = {
    id: book.id,
    title: book.title,
    author: book.author,
    slug: book.genre_slug,
    price: book.price,
    stock: book.stock,
    qty: next,
  };
  state.lastAddedId = current === 0 ? book.id : null;
  saveCart();
  renderCart();
  toast(`«${book.title}» añadido al carrito`);
  cartFeedback(source, book.genre_slug, next - current);
  return true;
}

function changeQty(id, delta) {
  const item = state.cart[id];
  if (!item) return;
  // Si al restar la cantidad llega a 0, el libro sale del carrito
  if (item.qty + delta <= 0) {
    removeFromCart(id);
    return;
  }
  const next = Math.min(item.qty + delta, item.stock);
  if (next === item.qty) return;
  item.qty = next;
  saveCart();
  renderCart();
}

function removeFromCart(id) {
  delete state.cart[id];
  saveCart();
  renderCart();
}

function renderCart() {
  document.dispatchEvent(new Event("carrito:cambio"));
  const items = Object.values(state.cart);
  const units = cartUnits();

  el.cartCount.textContent = units;
  el.cartCount.dataset.empty = String(units === 0);
  el.cartOpen.setAttribute("aria-label", `Abrir carrito, ${units} ${units === 1 ? "artículo" : "artículos"}`);
  el.cartTotal.textContent = money(cartTotal());

  if (items.length === 0) {
    el.cartItems.innerHTML = `<p class="cart-empty">Tu carrito está vacío. Elige un libro del estante para empezar.</p>`;
    return;
  }

  el.cartItems.innerHTML = items.map((item) => `
    <div class="cart-item g-${esc(item.slug)}${item.id === state.lastAddedId ? " is-new" : ""}" data-id="${item.id}">
      <span class="mini-cover" aria-hidden="true"></span>
      <div>
        <p class="cart-item-title">${esc(item.title)}</p>
        <p class="cart-item-author">${esc(item.author)}</p>
      </div>
      <span class="cart-item-total">${money(item.qty * item.price)}</span>
      <div class="cart-item-controls">
        <div class="stepper">
          <button type="button" data-cart="dec" aria-label="${item.qty <= 1 ? "Quitar del carrito" : "Quitar un ejemplar"}">&minus;</button>
          <output>${item.qty}</output>
          <button type="button" data-cart="inc" aria-label="Añadir un ejemplar" ${item.qty >= item.stock ? "disabled" : ""}>+</button>
        </div>
        <button class="link-btn" type="button" data-cart="remove">Quitar</button>
      </div>
    </div>
  `).join("");
  state.lastAddedId = null;
}

function openCart() {
  closeSearch(false);
  el.drawer.classList.add("open");
  el.scrim.classList.add("open");
  el.cartClose.focus();
}

function closeCart() {
  el.drawer.classList.remove("open");
  el.scrim.classList.remove("open");
  el.cartOpen.focus();
}

/* Búsqueda (lupa del dock) */

function searchIsOpen() {
  return el.searchPanel.classList.contains("open");
}

function openSearch() {
  el.searchPanel.classList.add("open");
  el.searchOpen.setAttribute("aria-expanded", "true");
  el.searchInput.tabIndex = 0;
  el.searchClear.tabIndex = 0;
  requestAnimationFrame(() => el.searchInput.focus());
}

function closeSearch(returnFocus = true) {
  if (!searchIsOpen()) return;
  el.searchPanel.classList.remove("open");
  el.searchOpen.setAttribute("aria-expanded", "false");
  el.searchInput.tabIndex = -1;
  el.searchClear.tabIndex = -1;
  if (returnFocus && el.searchPanel.contains(document.activeElement)) el.searchOpen.focus();
}

function renderSearchChip() {
  const q = state.filters.q.trim();
  el.chip.hidden = q === "";
  el.chipText.textContent = q;
}

function scrollToCatalog() {
  const top = el.catalog.getBoundingClientRect().top;
  if (top > window.innerHeight * 0.55 || top < 0) {
    el.catalog.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  }
}

function setSearch(value) {
  const hadQuery = state.filters.q.trim() !== "";
  state.filters.q = value;
  renderSearchChip();
  if (!hadQuery && value.trim() !== "") scrollToCatalog();
  fetchBooksLater();
}

function clearSearch() {
  state.filters.q = "";
  el.searchInput.value = "";
  renderSearchChip();
  fetchBooks();
}

/* Estante */

function renderShelf() {
  const ordered = [...state.all].sort(
    (a, b) => a.genre_id - b.genre_id || a.title.localeCompare(b.title, "es"),
  );
  let previousGenre = null;

  el.shelf.innerHTML = ordered.map((book, i) => {
    const width = 40 + ((book.id * 7) % 5) * 6;
    const height = 150 + ((book.id * 13) % 6) * 14;
    const start = book.genre_id !== previousGenre ? " group-start" : "";
    previousGenre = book.genre_id;
    return `<button class="spine g-${esc(book.genre_slug)}${start}" type="button"
      data-id="${book.id}" style="--i:${i};--w:${width}px;--h:${height}px"
      aria-label="Ver «${esc(book.title)}», de ${esc(book.author)}">
      <span class="spine-title">${esc(book.title)}</span></button>`;
  }).join("");
}

function updateShelf(matchingIds) {
  el.shelf.classList.toggle("filtering", isFiltering());
  el.shelf.querySelectorAll(".spine").forEach((spine) => {
    spine.classList.toggle("is-match", matchingIds.has(Number(spine.dataset.id)));
  });
}

function showCaption(spine) {
  const book = state.byId.get(Number(spine.dataset.id));
  el.caption.textContent = book ? `${book.title}, de ${book.author}` : CAPTION_DEFAULT;
}

/* Filtros y catálogo */

function isFiltering() {
  const f = state.filters;
  return Boolean(f.q.trim() || f.genreId || f.authorId || f.publisherId || f.maxPrice !== null);
}

function renderTabs() {
  const total = state.all.length;
  const countOf = (genreId) => state.all.filter((b) => b.genre_id === genreId).length;
  const active = state.filters.genreId;

  el.tabs.innerHTML = [
    `<button class="tab" type="button" data-genre="" aria-pressed="${active === null}">
       Todos <span class="tab-count">${total}</span></button>`,
    ...state.genres.map((g) => `
      <button class="tab g-${esc(g.slug)}" type="button" data-genre="${g.id}" aria-pressed="${active === g.id}">
        ${esc(g.name)} <span class="tab-count">${countOf(g.id)}</span></button>`),
  ].join("");
}

function fillSelect(select, items) {
  const first = select.firstElementChild.outerHTML;
  select.innerHTML = first + items.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join("");
}

function updatePriceLabel() {
  el.priceLabel.textContent = `Precio máximo: ${money(Number(el.price.value))}`;
}

// Las tarjetas aparecen con un pequeño deslizamiento al entrar en pantalla
const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("in");
        revealObserver.unobserve(entry.target);
      }
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 })
  : null;

function renderGrid(books) {
  el.empty.hidden = books.length !== 0;
  el.count.textContent = books.length === 0 ? "" : `${books.length} ${books.length === 1 ? "libro" : "libros"}`;
  el.clear.hidden = !isFiltering();
  if (books.length === 0) el.empty.innerHTML = EMPTY_DEFAULT;

  el.grid.innerHTML = books.map((book, i) => `
    <article class="card reveal" data-id="${book.id}" style="--d:${i % 5}">
      <button class="cover-btn g-${esc(book.genre_slug)}" type="button" data-action="open"
              aria-label="Ver los detalles de «${esc(book.title)}»">${coverHTML(book)}</button>
      <div>
        <p class="card-author">${esc(book.author)}</p>
        <p class="card-meta">${esc(book.publisher ?? "")}, ${book.year}</p>
      </div>
      <div class="card-buy">
        <span class="price">${money(book.price)}</span>
        ${stockNote(book.stock)}
      </div>
      <button class="btn" type="button" data-action="add" ${book.stock === 0 ? "disabled" : ""}>
        ${book.stock === 0 ? "Agotado" : "Añadir al carrito"}
      </button>
    </article>
  `).join("");

  el.grid.querySelectorAll(".card.reveal").forEach((card) => {
    if (revealObserver) revealObserver.observe(card);
    else card.classList.add("in");
  });
}

async function fetchBooks() {
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  const f = state.filters;

  try {
    const books = await api("/api/books", {
      q: f.q.trim(),
      genre_id: f.genreId,
      author_id: f.authorId,
      publisher_id: f.publisherId,
      max_price: f.maxPrice,
      sort: f.sort,
      limit: 200,
    }, controller.signal);
    renderGrid(books);
    updateShelf(new Set(books.map((b) => b.id)));
  } catch (error) {
    if (error.name === "AbortError") return;
    el.grid.innerHTML = "";
    el.empty.hidden = false;
    el.empty.innerHTML = `<p class="empty-title">No se pudo cargar el catálogo.</p>
      <p>Comprueba que el servidor esté en marcha y recarga la página.</p>`;
  }
}

// Vuelve a pedir el catálogo (tras un pedido) para que el stock que se ve sea el real
async function refreshCatalog() {
  try {
    const books = await api("/api/books", { limit: 200 });
    state.all = books;
    state.byId = new Map(books.map((b) => [b.id, b]));
    fetchBooks();
  } catch {
    /* sin conexión: el catálogo se actualiza al recargar la página */
  }
}

const fetchBooksLater = debounce(fetchBooks, 220);

function setGenre(genreId) {
  state.filters.genreId = genreId;
  renderTabs();
  fetchBooks();
}

function clearFilters() {
  state.filters = { q: "", genreId: null, authorId: "", publisherId: "", maxPrice: null, sort: state.filters.sort };
  el.searchInput.value = "";
  el.author.value = "";
  el.publisher.value = "";
  el.price.value = state.priceCap;
  updatePriceLabel();
  renderSearchChip();
  renderTabs();
  fetchBooks();
}

/* Ficha individual */

async function openBook(id) {
  try {
    const book = await api(`/api/books/${id}`);
    const available = book.stock > 0;
    let qty = 1;

    el.detail.innerHTML = `
      <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
      <div class="detail-body">
      <div class="g-${esc(book.genre_slug)}">${coverHTML(book)}</div>
      <div>
        <h2 id="dlg-title">${esc(book.title)}</h2>
        <p class="detail-author">${esc(book.author)}</p>
        <p class="detail-desc">${esc(book.description ?? "Este libro todavía no tiene descripción.")}</p>
        <dl class="facts">
          <dt>Género</dt><dd>${esc(book.genre)}</dd>
          <dt>Editorial</dt><dd>${esc(book.publisher ?? "Sin datos")}</dd>
          <dt>Año</dt><dd>${book.year}</dd>
          <dt>Disponibilidad</dt><dd>${available ? `${book.stock} en existencia` : "Agotado"}</dd>
        </dl>
        <div class="buy-row">
          <span class="price">${money(book.price)}</span>
          ${available ? `
          <div class="stepper">
            <button type="button" data-qty="-1" aria-label="Menos" disabled>&minus;</button>
            <output id="dlg-qty">1</output>
            <button type="button" data-qty="1" aria-label="Más" ${book.stock <= 1 ? "disabled" : ""}>+</button>
          </div>` : ""}
          <button class="btn" type="button" data-add ${available ? "" : "disabled"}>
            ${available ? "Añadir al carrito" : "Agotado"}
          </button>
        </div>
      </div>
      </div>`;

    const output = $("#dlg-qty", el.detail);
    const minus = $('[data-qty="-1"]', el.detail);
    const plus = $('[data-qty="1"]', el.detail);

    el.detail.onclick = (event) => {
      const target = event.target.closest("button");
      if (!target) return;
      if (target.hasAttribute("data-close")) {
        el.dialog.close();
      } else if (target.dataset.qty) {
        qty = Math.max(1, Math.min(qty + Number(target.dataset.qty), book.stock));
        output.textContent = qty;
        minus.disabled = qty <= 1;
        plus.disabled = qty >= book.stock;
      } else if (target.hasAttribute("data-add")) {
        if (addToCart(book, qty, target)) {
          target.classList.add("done");
          target.textContent = "Añadido";
          setTimeout(() => {
            target.classList.remove("done");
            target.textContent = "Añadir al carrito";
          }, 1400);
        }
      }
    };

    closeSearch(false);
    el.dialog.showModal();
  } catch {
    toast("No se pudo abrir la ficha del libro. Inténtalo de nuevo.");
  }
}

/* Eventos */

function bindEvents() {
  // Estante
  el.shelf.addEventListener("click", (event) => {
    const spine = event.target.closest(".spine");
    if (spine) openBook(Number(spine.dataset.id));
  });
  el.shelf.addEventListener("pointerover", (event) => {
    const spine = event.target.closest(".spine");
    if (spine) showCaption(spine);
  });
  el.shelf.addEventListener("focusin", (event) => {
    const spine = event.target.closest(".spine");
    if (spine) showCaption(spine);
  });
  const resetCaption = () => { el.caption.textContent = CAPTION_DEFAULT; };
  el.shelf.addEventListener("pointerleave", resetCaption);
  el.shelf.addEventListener("focusout", resetCaption);

  // Pestañas de género
  el.tabs.addEventListener("click", (event) => {
    const tab = event.target.closest(".tab");
    if (!tab) return;
    const id = tab.dataset.genre ? Number(tab.dataset.genre) : null;
    setGenre(id === state.filters.genreId ? null : id);
  });

  // Filtros
  el.filters.addEventListener("submit", (event) => event.preventDefault());
  el.author.addEventListener("change", () => { state.filters.authorId = el.author.value; fetchBooks(); });
  el.publisher.addEventListener("change", () => { state.filters.publisherId = el.publisher.value; fetchBooks(); });
  el.sort.addEventListener("change", () => { state.filters.sort = el.sort.value; fetchBooks(); });
  const priceLater = debounce(fetchBooks, 150);
  el.price.addEventListener("input", () => {
    const value = Number(el.price.value);
    state.filters.maxPrice = value >= state.priceCap ? null : value;
    updatePriceLabel();
    priceLater();
  });
  el.clear.addEventListener("click", clearFilters);
  el.chipClear.addEventListener("click", clearSearch);

  // Tarjetas
  el.grid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = Number(button.closest(".card").dataset.id);
    if (button.dataset.action === "open") {
      openBook(id);
    } else if (button.dataset.action === "add") {
      const book = state.byId.get(id);
      if (book) addToCart(book, 1, button);
    }
  });

  el.dialog.addEventListener("click", (event) => {
    if (event.target === el.dialog) el.dialog.close();
  });

  // Dock: tema, búsqueda y carrito
  el.themeBtn.addEventListener("click", toggleTheme);
  el.searchOpen.addEventListener("click", () => (searchIsOpen() ? closeSearch() : openSearch()));
  el.searchInput.addEventListener("input", () => setSearch(el.searchInput.value));
  // Enter (botón "Buscar" del teclado del teléfono): cierra el teclado y lleva a los resultados
  el.searchInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    el.searchInput.blur();
    scrollToCatalog();
    if (window.matchMedia("(max-width: 640px)").matches) closeSearch(false);
  });
  el.searchClear.addEventListener("click", () => { clearSearch(); closeSearch(); });
  document.addEventListener("pointerdown", (event) => {
    if (searchIsOpen() && !event.target.closest(".dock-item")) closeSearch(false);
  });

  el.cartOpen.addEventListener("click", openCart);
  el.cartClose.addEventListener("click", closeCart);
  el.scrim.addEventListener("click", closeCart);
  el.cartItems.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-cart]");
    if (!button) return;
    const id = Number(button.closest(".cart-item").dataset.id);
    if (button.dataset.cart === "inc") changeQty(id, 1);
    if (button.dataset.cart === "dec") changeQty(id, -1);
    if (button.dataset.cart === "remove") removeFromCart(id);
  });

  // Teclado
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (searchIsOpen()) closeSearch();
      else if (el.drawer.classList.contains("open")) closeCart();
      return;
    }
    const typing = event.target.closest?.("input, select, textarea, [contenteditable]");
    if (event.key === "/" && !typing && !el.dialog.open && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      openSearch();
    }
  });
}

/* Arranque */

async function init() {
  syncThemeButton();
  renderCart();
  bindEvents();

  try {
    const [genres, authors, publishers, books] = await Promise.all([
      api("/api/genres"),
      api("/api/authors"),
      api("/api/publishers"),
      api("/api/books", { limit: 200 }),
    ]);

    state.genres = genres;
    state.all = books;
    state.byId = new Map(books.map((b) => [b.id, b]));
    state.priceCap = Math.ceil(Math.max(...books.map((b) => b.price)) / 500) * 500;

    // Si un libro del carrito ya no existe o cambió su stock, se ajusta.
    for (const item of Object.values(state.cart)) {
      const fresh = state.byId.get(item.id);
      if (!fresh || fresh.stock === 0) delete state.cart[item.id];
      else {
        item.stock = fresh.stock;
        item.price = fresh.price;
        item.qty = Math.min(item.qty, fresh.stock);
      }
    }
    saveCart();
    renderCart();

    el.lede.textContent = `${books.length} libros ordenados por género. Cada lomo es un libro: tócalo para ver su ficha.`;
    el.price.max = state.priceCap;
    el.price.value = state.priceCap;
    updatePriceLabel();
    fillSelect(el.author, authors);
    fillSelect(el.publisher, publishers);

    renderShelf();
    renderTabs();
    await fetchBooks();
  } catch {
    el.lede.textContent = "No se pudo cargar el catálogo. Comprueba que el servidor esté en marcha y recarga la página.";
  }
}

init();
