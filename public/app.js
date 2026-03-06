const API = '/api';
let productsCache = [];
let saleCart = [];

const navButtons = document.querySelectorAll('.nav-btn');
navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    navButtons.forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach((tab) => tab.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'reports') loadReports();
    if (btn.dataset.tab === 'stock') loadStockHistory();
  });
});

const money = (n) => `$${Number(n || 0).toFixed(2)}`;
const table = (headers, rows) => `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || '<tr><td colspan="99">No data found</td></tr>'}</tbody></table>`;

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Request failed');
  return data;
}

async function loadDashboard() {
  const d = await api('/dashboard');
  document.getElementById('dashboardCards').innerHTML = [
    ['Total Products', d.totalProducts],
    ['Total Stock Quantity', d.totalStock],
    ['Today Sales', money(d.todaySales)],
    ['Today Profit', money(d.todayProfit)],
    ['Total Profit', money(d.totalProfit)],
  ].map(([k, v]) => `<div class="card"><h4>${k}</h4><p>${v}</p></div>`).join('');

  const rows = d.lowStock.map((p) => `<tr><td>${p.id}</td><td>${p.name}</td><td class="${p.quantity <= 10 ? 'low' : ''}">${p.quantity}</td></tr>`);
  document.getElementById('lowStockList').innerHTML = table(['ID', 'Product', 'Qty'], rows);
}

async function loadProducts() {
  const search = document.getElementById('searchProduct').value || '';
  const category = document.getElementById('filterCategory').value || '';
  productsCache = await api(`/products?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`);
  const rows = productsCache.map((p) => `<tr><td>${p.id}</td><td>${p.name}</td><td>${p.category}</td><td>${money(p.purchase_price)}</td><td>${money(p.sale_price)}</td><td class="${p.quantity <= 10 ? 'low' : ''}">${p.quantity}</td><td>${p.supplier_name || '-'}</td></tr>`);
  document.getElementById('productsTable').innerHTML = table(['ID', 'Name', 'Category', 'Purchase', 'Sale', 'Qty', 'Supplier'], rows);

  const saleSelect = document.getElementById('saleProduct');
  const purchaseSelect = document.getElementById('purchaseProduct');
  saleSelect.innerHTML = '<option value="">Select product</option>' + productsCache.map((p) => `<option value="${p.id}">${p.name} (Stock: ${p.quantity})</option>`).join('');
  purchaseSelect.innerHTML = '<option value="">Select product</option>' + productsCache.map((p) => `<option value="${p.id}">${p.name}</option>`).join('');
}

async function loadSuppliers() {
  const suppliers = await api('/suppliers');
  const supplierSelect = document.getElementById('purchaseSupplier');
  supplierSelect.innerHTML = '<option value="">Select supplier</option>' + suppliers.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
}

async function loadStockHistory() {
  const rowsData = await api('/stock/history');
  const rows = rowsData.map((r) => `<tr><td>${r.created_at.replace('T', ' ').slice(0, 19)}</td><td>${r.product_name}</td><td>${r.change_type}</td><td>${r.quantity_changed}</td><td>${r.reference_type}</td><td>${r.notes || ''}</td></tr>`);
  document.getElementById('stockHistoryTable').innerHTML = table(['Date', 'Product', 'Type', 'Qty', 'Ref', 'Notes'], rows);
}

function renderSaleCart() {
  const rows = saleCart.map((i, idx) => `<tr><td>${i.product_name}</td><td>${i.quantity}</td><td>${money(i.unit_price)}</td><td>${money(i.line_total)}</td><td><button onclick="removeSaleItem(${idx})">Remove</button></td></tr>`);
  document.getElementById('saleItems').innerHTML = table(['Product', 'Qty', 'Unit Price', 'Line Total', 'Action'], rows);
}

window.removeSaleItem = (index) => {
  saleCart.splice(index, 1);
  renderSaleCart();
};

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  const payload = Object.fromEntries(form.entries());
  payload.purchase_price = Number(payload.purchase_price);
  payload.sale_price = Number(payload.sale_price);
  payload.quantity = Number(payload.quantity);
  await api('/products', { method: 'POST', body: JSON.stringify(payload) });
  e.target.reset();
  await Promise.all([loadProducts(), loadDashboard()]);
});

document.getElementById('searchProduct').addEventListener('input', loadProducts);
document.getElementById('filterCategory').addEventListener('change', loadProducts);

document.getElementById('saleForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const productId = Number(document.getElementById('saleProduct').value);
  const qty = Number(document.getElementById('saleQty').value);
  const product = productsCache.find((p) => p.id === productId);
  if (!product) return;

  saleCart.push({
    product_id: product.id,
    product_name: product.name,
    quantity: qty,
    unit_price: Number(product.sale_price),
    line_total: Number(product.sale_price) * qty,
  });

  document.getElementById('saleQty').value = '';
  renderSaleCart();
});

document.getElementById('completeSale').addEventListener('click', async () => {
  if (!saleCart.length) return;
  const payload = { items: saleCart.map(({ product_id, quantity }) => ({ product_id, quantity })) };
  const result = await api('/sales', { method: 'POST', body: JSON.stringify(payload) });
  document.getElementById('saleResult').textContent = JSON.stringify(result, null, 2);
  saleCart = [];
  renderSaleCart();
  await Promise.all([loadProducts(), loadDashboard(), loadStockHistory(), loadReports()]);
});

document.getElementById('printBill').addEventListener('click', () => window.print());

document.getElementById('supplierForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = Object.fromEntries(new FormData(e.target).entries());
  await api('/suppliers', { method: 'POST', body: JSON.stringify(payload) });
  e.target.reset();
  await loadSuppliers();
});

document.getElementById('purchaseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    supplier_id: Number(document.getElementById('purchaseSupplier').value),
    product_id: Number(document.getElementById('purchaseProduct').value),
    quantity: Number(document.getElementById('purchaseQty').value),
    unit_cost: Number(document.getElementById('purchaseCost').value),
  };
  await api('/purchases', { method: 'POST', body: JSON.stringify(payload) });
  e.target.reset();
  await Promise.all([loadProducts(), loadDashboard(), loadStockHistory()]);
});

async function loadReports() {
  const [daily, monthly, topProducts, stock] = await Promise.all([
    api('/reports/daily-sales'),
    api('/reports/monthly-profit'),
    api('/reports/top-products'),
    api('/reports/stock'),
  ]);

  document.getElementById('dailyReport').innerHTML = table(
    ['Date', 'Invoices', 'Sales', 'Profit'],
    daily.map((r) => `<tr><td>${String(r.date).slice(0, 10)}</td><td>${r.total_invoices}</td><td>${money(r.total_sales)}</td><td>${money(r.total_profit)}</td></tr>`)
  );

  document.getElementById('monthlyReport').innerHTML = table(
    ['Month', 'Sales', 'Profit'],
    monthly.map((r) => `<tr><td>${r.month}</td><td>${money(r.total_sales)}</td><td>${money(r.total_profit)}</td></tr>`)
  );

  document.getElementById('topProductsReport').innerHTML = table(
    ['Product', 'Qty Sold', 'Revenue', 'Profit'],
    topProducts.map((r) => `<tr><td>${r.name}</td><td>${r.qty_sold}</td><td>${money(r.revenue)}</td><td>${money(r.profit)}</td></tr>`)
  );

  document.getElementById('stockReport').innerHTML = table(
    ['Product', 'Category', 'Qty', 'Stock Value'],
    stock.map((r) => `<tr><td>${r.name}</td><td>${r.category}</td><td class="${r.quantity <= 10 ? 'low' : ''}">${r.quantity}</td><td>${money(r.stock_value)}</td></tr>`)
  );
}

async function init() {
  await Promise.all([loadDashboard(), loadProducts(), loadSuppliers(), loadStockHistory(), loadReports()]);
}

init().catch((err) => {
  document.body.innerHTML = `<pre style="color:red;padding:20px">${err.message}</pre>`;
});
