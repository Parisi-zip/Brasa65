const form = document.querySelector('#whatsapp-form');
const reservation = document.querySelector('#reservation-fields');
const order = document.querySelector('#order-fields');
const dateInput = form.elements.date;
const people = form.elements.people;
const dateFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = dateFormatter.format(new Date());
dateInput.min = today;
dateInput.value = today;
const dateLabels = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayButtons = document.querySelector('#day-buttons');

function updateDates() {
  for (const button of dayButtons.children) button.setAttribute('aria-pressed', String(dateInput.value === button.dataset.date));
}

for (let offset = 0; offset < 4; offset++) {
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.date = date.toISOString().slice(0, 10);
  button.textContent = ['Hoje', 'Amanhã'][offset] ?? dateLabels.format(date);
  button.addEventListener('click', () => { dateInput.value = button.dataset.date; updateDates(); });
  dayButtons.append(button);
}
updateDates();
dateInput.addEventListener('input', updateDates);

for (const button of form.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => {
    const count = Number(people.value) + Number(button.dataset.step);
    people.value = Math.max(1, count);
    form.querySelector('[data-step="-1"]').disabled = Number(people.value) <= 1;
  });
}

function updateMode() {
  const ordering = form.elements.mode.value === 'pedido';
  reservation.hidden = reservation.disabled = ordering;
  order.hidden = order.disabled = !ordering;
  form.querySelector('button[type="submit"]').textContent = ordering ? 'Enviar pedido pelo WhatsApp' : 'Solicitar reserva pelo WhatsApp';
}
form.addEventListener('change', event => { if (event.target.name === 'mode') updateMode(); });
updateMode();

form.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(form);
  const name = String(data.get('customer')).trim();
  const ordering = data.get('mode') === 'pedido';
  const items = String(data.get('items') ?? '').trim();
  if (!name || (ordering && !items)) {
    const field = !name ? form.elements.customer : form.elements.items;
    field.setCustomValidity('Preencha este campo.');
    field.reportValidity();
    return;
  }
  const lines = [ordering ? 'Olá, Brasa 65! Gostaria de fazer um pedido.' : 'Olá, Brasa 65! Gostaria de solicitar uma reserva.', '', 'Nome: ' + name];
  if (ordering) lines.push('Pedido: ' + items);
  else lines.push('Pessoas: ' + data.get('people'), 'Data: ' + dateInput.value.split('-').reverse().join('/'), 'Horário: ' + data.get('time'));
  const notes = String(data.get('notes')).trim();
  if (notes) lines.push('Observações: ' + notes);
  window.open('https://wa.me/5511942031619?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener,noreferrer');
});
form.addEventListener('input', event => {
  if (event.target.name === 'customer' || event.target.name === 'items') event.target.setCustomValidity('');
});

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(selected) {
  for (const tab of tabs) {
    const current = tab === selected;
    tab.setAttribute('aria-selected', String(current));
    tab.tabIndex = current ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !current;
  }
}
for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const keys = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
}
document.querySelectorAll('[data-order-link]').forEach(link => link.addEventListener('click', () => {
  form.elements.mode.value = 'pedido';
  updateMode();
}));
