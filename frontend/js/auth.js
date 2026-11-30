"use strict";

/* Cuenta de usuario: registro, inicio y cierre de sesión.
   Se apoya en lo que define app.js ($, el, esc, toast, API_BASE, closeSearch).
   El token de sesión se guarda en el navegador y se envía en la cabecera Authorization. */

const SESSION_KEY = "estante-sur-sesion";
const MIN_PASSWORD = 8;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const authEl = {
  open: $("#account-open"),
  dialog: $("#auth-dialog"),
  panel: $("#auth-panel"),
};

const auth = { token: null, user: null };

class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/* Token guardado en el navegador */

function readStoredToken() {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token) {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* sin almacenamiento: la sesión vale solo hasta recargar la página */
  }
}

/* Peticiones al servidor */

async function authRequest(path, { method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`;

  let response;
  try {
    response = await fetch(new URL(path, API_BASE), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AuthError(0, "No se pudo conectar con el servidor. Comprueba que esté en marcha.");
  }

  let data = null;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      /* respuesta sin cuerpo JSON */
    }
  }

  if (!response.ok) {
    const detail = typeof data?.detail === "string"
      ? data.detail
      : "No se pudo completar la acción. Revisa los datos e inténtalo de nuevo.";
    throw new AuthError(response.status, detail);
  }
  return data;
}

/* Estado de la sesión y su reflejo en la página */

function firstName(user) {
  return user.full_name.split(" ")[0];
}

function syncAccountUI() {
  const signed = Boolean(auth.user);
  authEl.open.dataset.signed = String(signed);
  authEl.open.setAttribute(
    "aria-label",
    signed ? `Cuenta de ${auth.user.full_name}` : "Iniciar sesión o crear cuenta",
  );
  authEl.open.title = signed ? "Mi cuenta" : "Cuenta";
}

function setSession(token, user) {
  auth.token = token;
  auth.user = user;
  writeStoredToken(token);
  syncAccountUI();
  document.dispatchEvent(new Event("sesion:cambio"));
}

async function restoreSession() {
  const stored = readStoredToken();
  if (!stored) return;
  auth.token = stored;
  try {
    const user = await authRequest("/api/auth/me");
    setSession(stored, user);
  } catch (error) {
    auth.token = null;
    // Solo se borra el token si el servidor dice que ya no vale; si no hay conexión se conserva.
    if (error.status === 401) writeStoredToken(null);
  }
}

/* Ventana de cuenta */

function formHTML(mode, email = "") {
  const register = mode === "register";
  return `
    <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
    <div class="auth-body">
    <h2 id="auth-title">Tu cuenta</h2>
    <div class="auth-tabs" role="group" aria-label="Elegir entre iniciar sesión y crear cuenta">
      <button class="auth-tab" type="button" data-mode="login" aria-pressed="${!register}">Iniciar sesión</button>
      <button class="auth-tab" type="button" data-mode="register" aria-pressed="${register}">Crear cuenta</button>
    </div>
    <form class="auth-form" data-form="${mode}" novalidate>
      ${register ? `
      <label class="field">
        <span>Nombre</span>
        <input type="text" name="full_name" autocomplete="name" maxlength="80" required>
      </label>` : ""}
      <label class="field">
        <span>Correo</span>
        <input type="email" name="email" autocomplete="email" maxlength="254" value="${esc(email)}" required>
      </label>
      <label class="field">
        <span>Contraseña</span>
        <input type="password" name="password" autocomplete="${register ? "new-password" : "current-password"}"
               maxlength="128" required>
      </label>
      ${register ? `<p class="auth-hint">Mínimo ${MIN_PASSWORD} caracteres.</p>` : ""}
      <p class="auth-error" role="alert" hidden></p>
      <button class="btn" type="submit">${register ? "Crear cuenta" : "Iniciar sesión"}</button>
    </form>
    </div>`;
}

function accountHTML(user) {
  return `
    <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
    <div class="auth-body">
    <h2 id="auth-title">Tu cuenta</h2>
    <p class="auth-name">${esc(user.full_name)}</p>
    <p class="auth-email">${esc(user.email)}</p>
    ${user.role === "admin" ? `<a class="btn admin-link" href="admin.html">Panel de administración</a>` : ""}
    <section class="my-orders" aria-labelledby="orders-title">
      <h3 id="orders-title">Mis pedidos</h3>
      <div class="orders-list" id="my-orders"></div>
    </section>
    <button class="btn" type="button" data-logout>Cerrar sesión</button>
    </div>`;
}

function renderAuth(mode, email = "") {
  authEl.panel.innerHTML = mode === "account" ? accountHTML(auth.user) : formHTML(mode, email);
  if (mode === "account") document.dispatchEvent(new Event("cuenta:mostrada"));
}

function openAuth() {
  closeSearch(false);
  renderAuth(auth.user ? "account" : "login");
  authEl.dialog.showModal();
  // En pantallas táctiles no se enfoca el campo solo: el teclado taparía media ventana antes de verla
  if (window.matchMedia("(hover: hover)").matches) $("input", authEl.panel)?.focus();
}

function showError(form, message) {
  const box = $(".auth-error", form);
  box.textContent = message;
  box.hidden = false;
}

function validate(mode, data) {
  if (mode === "register" && !data.full_name.trim()) return "Escribe tu nombre.";
  if (!EMAIL_PATTERN.test(data.email.trim())) return "Escribe un correo válido.";
  if (mode === "register" && data.password.length < MIN_PASSWORD) {
    return `La contraseña necesita al menos ${MIN_PASSWORD} caracteres.`;
  }
  if (mode === "login" && !data.password) return "Escribe tu contraseña.";
  return "";
}

async function submitAuth(form) {
  const mode = form.dataset.form;
  const data = Object.fromEntries(new FormData(form));
  const error = $(".auth-error", form);
  error.hidden = true;

  const problem = validate(mode, data);
  if (problem) {
    showError(form, problem);
    return;
  }

  const submit = $('button[type="submit"]', form);
  submit.disabled = true;
  try {
    const result = await authRequest(`/api/auth/${mode}`, { method: "POST", body: data });
    setSession(result.token, result.user);
    authEl.dialog.close();
    toast(mode === "register"
      ? `Cuenta creada. Te damos la bienvenida, ${firstName(result.user)}.`
      : `Sesión iniciada. Hola, ${firstName(result.user)}.`);
  } catch (failure) {
    showError(form, failure.message);
    if (failure.status === 401) {
      form.elements.password.value = "";
      form.elements.password.focus();
    }
  } finally {
    submit.disabled = false;
  }
}

async function logout() {
  try {
    await authRequest("/api/auth/logout", { method: "POST" });
  } catch {
    /* sin conexión: la sesión se cierra igualmente en este navegador */
  }
  setSession(null, null);
  authEl.dialog.close();
  toast("Sesión cerrada.");
}

/* Eventos */

authEl.open.addEventListener("click", openAuth);

authEl.dialog.addEventListener("click", (event) => {
  if (event.target === authEl.dialog) authEl.dialog.close();
});

authEl.panel.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  if (button.hasAttribute("data-close")) {
    authEl.dialog.close();
  } else if (button.hasAttribute("data-logout")) {
    logout();
  } else if (button.dataset.mode) {
    const form = $(".auth-form", authEl.panel);
    if (form?.dataset.form === button.dataset.mode) return;
    renderAuth(button.dataset.mode, form?.elements.email.value ?? "");
    $(`[data-mode="${button.dataset.mode}"]`, authEl.panel).focus();
  }
});

authEl.panel.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuth(event.target);
});

/* Arranque */

syncAccountUI();
restoreSession();
