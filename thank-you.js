const statusEl = document.querySelector("#thankYouStatus");
const summaryEl = document.querySelector("#thankYouSummary");

const money = (value) => `$${Number(value || 0).toFixed(2)}`;

const orderLines = (order) => order.items.map((item) => {
  const options = item.options?.length
    ? item.options.map((option) => `<span>${option.label}: ${option.value}</span>`).join("")
    : "<span>No extra options</span>";

  return `
    <article class="thank-you-line">
      ${item.image ? `<img src="${item.image}" alt="${item.product}">` : ""}
      <div>
        <strong>${item.product}</strong>
        ${options}
        <span>${item.quantity} x ${item.price}</span>
      </div>
    </article>
  `;
}).join("");

const renderOrder = (order) => {
  if (!order) {
    summaryEl.innerHTML = "<p>No order details were found in this browser. If payment completed, check your Stripe or PayPal dashboard.</p>";
    return;
  }

  summaryEl.innerHTML = `
    <div class="thank-you-meta">
      <p><strong>Order:</strong> ${order.id}</p>
      <p><strong>Total:</strong> ${money(order.total)}</p>
      <p><strong>Name:</strong> ${order.customer.name}</p>
      <p><strong>Email:</strong> ${order.customer.email}</p>
      <p><strong>Phone:</strong> ${order.customer.phone}</p>
      <p><strong>Fulfillment:</strong> ${order.customer.method}</p>
    </div>
    <div class="thank-you-lines">${orderLines(order)}</div>
  `;
};

const submitOrderNotification = async (order) => {
  const alreadySentKey = `wabekesNotificationSent:${order.id}`;
  if (localStorage.getItem(alreadySentKey)) {
    return;
  }

  const data = new URLSearchParams();
  data.set("form-name", "paid-order");
  data.set("order_id", order.id);
  data.set("payment_method", order.paymentName || order.paymentMethod || "Online payment");
  data.set("customer_name", order.customer.name);
  data.set("customer_email", order.customer.email);
  data.set("customer_phone", order.customer.phone);
  data.set("fulfillment", order.customer.method);
  data.set("address", order.customer.address || "");
  data.set("notes", order.customer.notes || "");
  data.set("total", money(order.total));
  data.set("items", order.items.map((item) => {
    const options = item.options?.length
      ? ` (${item.options.map((option) => `${option.label}: ${option.value}`).join(", ")})`
      : "";
    return `${item.quantity} x ${item.product}${options} - ${item.price}`;
  }).join("\n"));

  await fetch("/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: data.toString()
  });

  localStorage.setItem(alreadySentKey, "true");
};

const saveCompletedOrder = (order, paymentStatus) => {
  const existingOrders = JSON.parse(localStorage.getItem("wabekesOrders") || "[]");
  if (!existingOrders.some((existing) => existing.id === order.id)) {
    existingOrders.push({
      ...order,
      paidAt: new Date().toISOString(),
      paymentStatus
    });
  }

  localStorage.setItem("wabekesOrders", JSON.stringify(existingOrders));
  localStorage.removeItem("wabekesPendingCheckout");
  localStorage.setItem("wabekesCart", "[]");
};

const finalizePayPal = async (token) => {
  const response = await fetch("/.netlify/functions/capture-paypal-order", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderID: token })
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "PayPal payment could not be finalized.");
  }
};

const initThankYou = async () => {
  const params = new URLSearchParams(window.location.search);
  const payment = params.get("payment");
  const order = JSON.parse(localStorage.getItem("wabekesPendingCheckout") || "null");

  renderOrder(order);

  if (!order) {
    statusEl.textContent = "Order details were not found in this browser.";
    return;
  }

  try {
    if (payment === "paypal-success") {
      statusEl.textContent = "Finalizing PayPal payment...";
      await finalizePayPal(params.get("token"));
      order.paymentName = "PayPal";
    }

    if (payment === "stripe-success") {
      order.paymentName = order.paymentName || "Stripe Checkout";
    }

    saveCompletedOrder(order, "paid");
    await submitOrderNotification(order);
    statusEl.textContent = "Payment successful. Your order details have been sent to Wabekes.";
    window.history.replaceState({}, document.title, window.location.pathname);
  } catch (error) {
    statusEl.textContent = error.message;
  }
};

initThankYou();
