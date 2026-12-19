// Мастерская: вкладка «Заказы». Вход, запросы к серверу и сама вкладка.
// Адрес сервера: пусто, если сайт отдаёт сам сервер (папка web), иначе например 'http://127.0.0.1:8080'.
const API = '';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const options = (rows, label, selected) => rows.map(x =>
  `<option value="${x.id}" ${x.id === selected ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
const money = k => (k / 100).toFixed(2) + ' руб.';
const kop = v => Math.round(parseFloat(String(v).replace(',', '.')) * 100);
let token = sessionStorage.getItem('token');

async function api(path, body, method = body ? 'POST' : 'GET') {
  const headers = token ? {Authorization: 'Bearer ' + token} : {};
  const r = await fetch(API + path, {method, headers, body: body && JSON.stringify(body)});
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && token) logout();
    throw new Error(data.error);
  }
  return data;
}
// Выполняет действие и показывает ошибку сервера.
async function run(fn) {
  $('msg').textContent = '';
  try { await fn(); } catch (e) { $('msg').textContent = e.message; }
}
function onSubmit(id, fn) {
  $(id)?.addEventListener('submit', e => {
    e.preventDefault();
    const button = e.submitter;
    button.disabled = true;
    run(() => fn(Object.fromEntries(new FormData(e.target)), button)).finally(() => button.disabled = false);
  });
}
function logout() {
  token = null;
  sessionStorage.removeItem('token');
  start();
}
function start() {
  $('logout').hidden = !token;
  if (!token) return showLogin();
  run(showOrders);
}
function showLogin() {
  $('main').innerHTML = `<h2>Вход</h2><form id="login">
    <input name="email" type="email" placeholder="Почта" required>
    <input name="password" type="password" placeholder="Пароль (от 10 символов)" minlength="10" required>
    <button value="login">Войти</button><button value="register">Создать владельца</button></form>`;
  onSubmit('login', async (data, button) => {
    if (button.value === 'register') await api('/register', data);
    token = (await api('/login', data)).token;
    sessionStorage.setItem('token', token);
    start();
  });
}
$('logout').onclick = () => run(async () => { await api('/logout', {}); logout(); });

// ---------- Заказы ----------
const STATUS = {new: 'Новый', repair: 'В ремонте', ready: 'Готов', issued: 'Выдан', cancelled: 'Отменён'};
const NEXT = {new: ['repair', 'cancelled'], repair: ['ready', 'cancelled'], ready: ['issued', 'repair', 'cancelled']};
let filter = '';

async function showOrders() {
  const [orders, clients, staff] = await Promise.all([api('/orders'), api('/clients'), api('/staff')]);
  const client = id => clients.find(c => c.id === id) || {};
  $('main').innerHTML = `<h2>Новый заказ</h2>
  <form id="add">
    <select name="client"><option value="">+ новый клиент</option>${options(clients, c => c.name + ', ' + c.phone)}</select>
    <input name="name" placeholder="Имя клиента"><input name="phone" placeholder="Телефон">
    <input name="device" placeholder="Устройство" required><input name="problem" placeholder="Неисправность" required>
    <select name="assignee"><option value="">Без мастера</option>${options(staff, s => s.email)}</select>
    <button>Создать</button></form>
  <h2>Заказы</h2>
  <select id="filter"><option value="">Все статусы</option>${Object.entries(STATUS).map(([k, v]) =>
    `<option value="${k}" ${k === filter ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <div class="scroll"><table><tr><th>№</th><th>Клиент</th><th>Устройство</th><th>Статус</th><th>Сумма</th><th></th></tr>
  ${orders.filter(o => !filter || o.status === filter).map(o => `<tr><td>${o.id}</td><td>${esc(client(o.client).name)}</td>
    <td>${esc(o.device)}</td><td>${STATUS[o.status]}</td><td>${money(o.total)}</td>
    <td><button data-open="${o.id}">Открыть</button></td></tr>`).join('')}</table></div>`;
  $('filter').onchange = e => { filter = e.target.value; run(showOrders); };
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => run(() => showOrder(+b.dataset.open)));
  onSubmit('add', async d => {
    // Если заказ не создастся, клиент останется в списке и его можно выбрать.
    const id = +d.client || await api('/clients', {name: d.name, phone: d.phone});
    const order = await api('/orders', {client: id, device: d.device, problem: d.problem, assignee: +d.assignee || null});
    await showOrder(order);
  });
}

async function showOrder(id) {
  const [card, clients, staff, products] = await Promise.all(
    [api('/orders/' + id), api('/clients'), api('/staff'), api('/products')]);
  const o = card.ticket[0], c = clients.find(x => x.id === o.client) || {};
  const editable = o.status === 'new' || o.status === 'repair';
  const open = o.status in NEXT;
  const product = pid => products.find(p => p.id === pid)?.name;
  $('main').innerHTML = `<button id="back">← К списку</button>
  <h2>Заказ №${o.id}: ${STATUS[o.status]}</h2>
  <p>${esc(c.name)}, ${esc(c.phone)}<br>${esc(o.device)}: ${esc(o.problem)}</p>
  <p>${(NEXT[o.status] || []).map(s => `<button data-status="${s}">${STATUS[s]}</button>`).join(' ')}
    ${['new', 'cancelled'].includes(o.status) && !card.items.length ? '<button id="del">Удалить заказ</button>' : ''}</p>
  ${open ? `<label>Мастер <select id="assign"><option value="" disabled selected>не назначен</option>${options(staff, s => s.email, o.assignee)}</select></label>` : ''}
  <h3>Работы</h3><table>${card.jobs.map(j => `<tr><td>${esc(j.name)}</td><td>${money(j.price)}</td>
    <td>${editable ? `<button data-job="${j.id}">Удалить</button>` : ''}</td></tr>`).join('')}</table>
  ${editable ? `<form id="job"><input name="name" placeholder="Работа" required>
    <input name="price" type="number" min="0" step="0.01" placeholder="Цена, руб." required><button>Добавить</button></form>` : ''}
  <h3>Запчасти</h3><table>${card.items.map(i => `<tr><td>${esc(product(i.product))}</td><td>${i.quantity} шт.</td><td>${money(i.price)}</td></tr>`).join('')}</table>
  ${editable ? `<form id="part"><select name="product" required>${options(products, p => `${p.name} (остаток ${p.stock})`)}</select>
    <input name="quantity" type="number" min="1" value="1" required><button>Списать</button></form>` : ''}
  <h3>Итого: ${money(o.total)}</h3>`;

  const url = '/orders/' + id, reload = () => showOrder(id);
  const click = (el, question, fn) => el.onclick = () => {
    if (!question || confirm(question)) run(fn);
  };
  click($('back'), '', showOrders);
  document.querySelectorAll('[data-status]').forEach(b => click(b,
    ['issued', 'cancelled'].includes(b.dataset.status) ? 'Закрыть заказ? Изменить его будет нельзя.' : '',
    async () => { await api(url + '/status', {status: b.dataset.status}); await reload(); }));
  document.querySelectorAll('[data-job]').forEach(b => click(b, 'Удалить работу?',
    async () => { await api(`${url}/jobs/${b.dataset.job}`, null, 'DELETE'); await reload(); }));
  if ($('del')) click($('del'), 'Удалить заказ безвозвратно?',
    async () => { await api(url, null, 'DELETE'); await showOrders(); });
  if ($('assign')) $('assign').onchange = e => run(async () => { await api(url + '/assign', {assignee: +e.target.value}); await reload(); });
  onSubmit('job', async d => { await api(url + '/jobs', {name: d.name, price: kop(d.price)}); await reload(); });
  onSubmit('part', async d => { await api(url + '/parts', {items: [{product: +d.product, quantity: +d.quantity}]}); await reload(); });
}
