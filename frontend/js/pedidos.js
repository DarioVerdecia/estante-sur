"use strict";

/* Pedidos: el carrito del navegador se convierte en un pedido guardado en el servidor.
   Se apoya en app.js (state, money, esc, toast, renderCart, saveCart, cartUnits, cartTotal,
   closeSearch, refreshCatalog) y en auth.js (auth, authRequest, authEl, openAuth, setSession).
   El servidor vuelve a calcular precios y stock: aquí solo se muestra y se avisa. */

const PHONE_PATTERN = /^(\+53)?5\d{7}$/;

const checkoutEl = {
  button: $("#checkout"),
  note: $("#checkout-note"),
  dialog: $("#checkout-dialog"),
  panel: $("#checkout-panel"),
};

const STATUS_LABEL = {
  pending: (order) => (order.payment_method === "transfer" ? "Esperando la transferencia" : "Pendiente"),
  paid: () => "Pagado",
  shipped: (order) => (order.delivery_method === "delivery" ? "En camino" : "Listo para recoger"),
  delivered: (order) => (order.delivery_method === "delivery" ? "Entregado" : "Recogido"),
  cancelled: () => "Cancelado",
};

const cartLines = () => Object.values(state.cart);

/* Botón del carrito y texto de ayuda */

function syncCheckoutButton() {
  const units = cartUnits();
  const signed = Boolean(auth.user);
  checkoutEl.button.disabled = units === 0;
  checkoutEl.button.textContent = signed ? "Hacer pedido" : "Iniciar sesión para pedir";

  if (units === 0) {
    checkoutEl.note.textContent = "Añade libros al carrito para hacer un pedido.";
  } else if (signed) {
    checkoutEl.note.textContent = `Pedido a nombre de ${auth.user.full_name}. Elegirás la entrega y el pago en el siguiente paso.`;
  } else {
    checkoutEl.note.textContent = "Necesitas una cuenta para hacer pedidos. Solo pide un nombre, un correo y una contraseña.";
  }
}

/* Ventana de pedido: formulario, validación y confirmación */

function checkoutFormHTML() {
  const lines = cartLines().map((item) => `
    <div class="summary-line">
      <span>${esc(item.title)} <span class="summary-qty">× ${item.qty}</span></span>
      <span>${money(item.qty * item.price)}</span>
    </div>`).join("");

  return `
    <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
    <div class="checkout-body">
      <h2 id="checkout-title">Confirmar pedido</h2>
      <div class="summary" aria-label="Resumen del pedido">
        ${lines}
        <div class="summary-line summary-total"><span>Total</span><strong>${money(cartTotal())}</strong></div>
      </div>
      <form class="checkout-form" novalidate>
        <label class="field">
          <span>Nombre para el pedido</span>
          <input type="text" name="customer_name" autocomplete="name" maxlength="80" value="${esc(auth.user.full_name)}">
        </label>
        <label class="field">
          <span>Celular</span>
          <input type="tel" name="customer_phone" autocomplete="tel" inputmode="tel" maxlength="30" placeholder="5 555 1234">
        </label>
        <fieldset class="choices">
          <legend>Entrega</legend>
          <div class="choice-row">
            <label class="choice"><input type="radio" name="delivery_method" value="pickup" checked><span>Recoger en la tienda</span></label>
            <label class="choice"><input type="radio" name="delivery_method" value="delivery"><span>A domicilio</span></label>
          </div>
        </fieldset>
        <label class="field" data-address hidden>
          <span>Dirección de entrega</span>
          <textarea name="delivery_address" rows="2" maxlength="300" autocomplete="street-address"
                    placeholder="Calle, número, entre calles y municipio"></textarea>
        </label>
        <fieldset class="choices">
          <legend>Pago</legend>
          <div class="choice-row">
            <label class="choice"><input type="radio" name="payment_method" value="cash" checked><span>Efectivo al recibir</span></label>
            <label class="choice"><input type="radio" name="payment_method" value="transfer"><span>Transferencia</span></label>
          </div>
        </fieldset>
        <label class="field">
          <span>Notas (opcional)</span>
          <textarea name="notes" rows="2" maxlength="300"></textarea>
        </label>
        <p class="auth-error" role="alert" hidden></p>
        <button class="btn" type="submit">Confirmar pedido</button>
      </form>
    </div>`;
}

function openCheckout() {
  if (cartUnits() === 0 || !auth.user) return;
  closeSearch(false);
  checkoutEl.panel.innerHTML = checkoutFormHTML();
  checkoutEl.dialog.showModal();
  // Como en la cuenta: en pantallas táctiles no se enfoca el campo solo, para que el teclado no tape la ventana
  if (window.matchMedia("(hover: hover)").matches) {
    checkoutEl.panel.querySelector('input[name="customer_phone"]')?.focus();
  }
}

function toggleAddress(form) {
  const delivery = form.elements.delivery_method.value === "delivery";
  form.querySelector("[data-address]").hidden = !delivery;
}

function validateOrder(data) {
  if (!data.customer_name.trim()) return "Escribe el nombre para el pedido.";
  if (!PHONE_PATTERN.test(data.customer_phone.replace(/[\s\-()]/g, ""))) {
    return "Escribe un celular cubano de 8 dígitos, por ejemplo 5 555 1234.";
  }
  if (data.delivery_method === "delivery" && data.delivery_address.trim().length < 10) {
    return "Escribe la dirección de entrega: calle, número y barrio o municipio.";
  }
  return "";
}

function showFormError(form, message) {
  const box = form.querySelector(".auth-error");
  box.textContent = message;
  box.hidden = false;
}

// Quita del carrito lo que ya no hay y recorta las cantidades al stock real
function syncCartWithCatalog() {
  for (const item of cartLines()) {
    const fresh = state.byId.get(item.id);
    if (!fresh || fresh.stock === 0) {
      delete state.cart[item.id];
    } else {
      item.stock = fresh.stock;
      item.price = fresh.price;
      item.qty = Math.min(item.qty, fresh.stock);
    }
  }
  saveCart();
  renderCart();
}

function nextStepText(order) {
  const delivery = order.delivery_method === "delivery";
  const transfer = order.payment_method === "transfer";
  if (delivery) {
    return transfer
      ? "Cuando recibamos la transferencia, lo preparamos y lo enviamos a la dirección que escribiste."
      : "Lo llevamos a la dirección que escribiste y pagas en efectivo al recibirlo.";
  }
  return transfer
    ? "Cuando recibamos la transferencia, el pedido pasará a pagado y podrás recogerlo en la tienda."
    : "Pasa a recogerlo por la tienda y paga en efectivo al llevártelo.";
}

function confirmationHTML(order) {
  return `
    <button class="icon-btn" type="button" data-close aria-label="Cerrar">&times;</button>
    <div class="checkout-body">
      <h2 id="checkout-title">Pedido recibido</h2>
      <p class="order-number">Pedido nº ${order.id}</p>
      <p>${esc(nextStepText(order))}</p>
      <p class="summary-total-line">Total: <strong>${money(order.total)}</strong></p>
      <div class="checkout-actions">
        <button class="btn" type="button" data-close>Seguir mirando libros</button>
        <button class="link-btn" type="button" data-orders>Ver mis pedidos</button>
      </div>
    </div>`;
}

function placeOrder(order) {
  state.cart = {};
  state.lastAddedId = null;
  saveCart();
  renderCart();
  refreshCatalog();
  checkoutEl.panel.innerHTML = confirmationHTML(order);
}

async function submitOrder(form) {
  form.querySelector(".auth-error").hidden = true;
  const data = Object.fromEntries(new FormData(form));
  const problem = validateOrder(data);
  if (problem) {
    showFormError(form, problem);
    return;
  }

  const delivery = data.delivery_method === "delivery";
  const payload = {
    items: cartLines().map((item) => ({ book_id: item.id, quantity: item.qty })),
    customer_name: data.customer_name,
    customer_phone: data.customer_phone,
    delivery_method: data.delivery_method,
    delivery_address: delivery ? data.delivery_address : "",
    payment_method: data.payment_method,
    notes: data.notes,
  };

  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const order = await authRequest("/api/orders", { method: "POST", body: payload });
    placeOrder(order);
  } catch (failure) {
    if (failure.status === 401) {
      // La sesión caducó: se pide entrar de nuevo y el carrito se queda como está
      checkoutEl.dialog.close();
      setSession(null, null);
      toast("Tu sesión expiró. Inicia sesión de nuevo para hacer el pedido.");
      openAuth();
    } else if (failure.status === 409) {
      // El stock cambió mientras se preparaba el pedido: se actualiza el carrito y se explica
      checkoutEl.dialog.close();
      await refreshCatalog();
      syncCartWithCatalog();
      toast(failure.message);
    } else {
      showFormError(form, failure.message);
    }
  } finally {
    submit.disabled = false;
  }
}

/* Mis pedidos (dentro de la cuenta) */

function orderStatusText(order) {
  const label = STATUS_LABEL[order.status];
  return label ? label(order) : order.status;
}

function orderCardHTML(order) {
  const copies = order.items.reduce((sum, line) => sum + line.quantity, 0);
  const date = new Date(order.created_at.replace(" ", "T") + "Z").toLocaleDateString("es", {
    day: "numeric", month: "long", year: "numeric",
  });
  const method = order.delivery_method === "delivery" ? "Entrega a domicilio" : "Recoger en la tienda";

  return `
    <article class="order">
      <div class="order-head">
        <strong>Pedido nº ${order.id}</strong>
        <span class="order-status" data-status="${esc(order.status)}">${esc(orderStatusText(order))}</span>
      </div>
      <p class="order-meta">${esc(date)} · ${esc(method)} · ${copies} ${copies === 1 ? "ejemplar" : "ejemplares"}</p>
      <p class="order-total">Total ${money(order.total)}</p>
      <details class="order-items">
        <summary>Ver los libros</summary>
        ${order.items.map((line) => `<p>${esc(line.title)} <span class="order-qty">× ${line.quantity}</span></p>`).join("")}
      </details>
    </article>`;
}

async function loadMyOrders() {
  const box = document.querySelector("#my-orders");
  if (!box || !auth.user) return;
  box.innerHTML = `<p class="auth-hint">Cargando tus pedidos…</p>`;
  try {
    const orders = await authRequest("/api/orders");
    box.innerHTML = orders.length === 0
      ? `<p class="auth-hint">Todavía no tienes pedidos.</p>`
      : orders.map(orderCardHTML).join("");
  } catch (failure) {
    box.innerHTML = `<p class="auth-error">${esc(failure.message)}</p>`;
  }
}

/* Eventos */

checkoutEl.button.addEventListener("click", () => {
  if (!auth.user) {
    openAuth();
    return;
  }
  openCheckout();
});

checkoutEl.dialog.addEventListener("click", (event) => {
  if (event.target === checkoutEl.dialog) checkoutEl.dialog.close();
});

checkoutEl.panel.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.hasAttribute("data-close")) {
    checkoutEl.dialog.close();
  } else if (button.hasAttribute("data-orders")) {
    checkoutEl.dialog.close();
    openAuth();
  }
});

checkoutEl.panel.addEventListener("change", (event) => {
  if (event.target.name === "delivery_method") toggleAddress(event.target.form);
});

checkoutEl.panel.addEventListener("submit", (event) => {
  event.preventDefault();
  submitOrder(event.target);
});

document.addEventListener("carrito:cambio", syncCheckoutButton);

document.addEventListener("sesion:cambio", () => {
  syncCheckoutButton();
  if (!auth.user && checkoutEl.dialog.open) checkoutEl.dialog.close();
});

document.addEventListener("cuenta:mostrada", loadMyOrders);

/* Arranque */

syncCheckoutButton();
