const modal = document.querySelector('#auth-modal');
const form = document.querySelector('#auth-form');
const message = document.querySelector('#form-message');
const nameField = document.querySelector('#name-field');
const title = document.querySelector('#auth-title');
const submit = form.querySelector('.submit-button');
const passwordInput = form.elements.password;
let mode = 'login';
let currentUser = null;

function setMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll('.auth-tab').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
  nameField.hidden = mode !== 'register';
  form.elements.name.required = mode === 'register';
  passwordInput.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  title.innerHTML = mode === 'register' ? 'Стань частью<br>нашего дома<span class="accent">.</span>' : 'Войти в свой<br>дом<span class="accent">.</span>';
  submit.innerHTML = `${mode === 'register' ? 'Создать аккаунт' : 'Войти'} <span>↗</span>`;
  message.textContent = '';
}
function openModal() { modal.hidden = false; document.body.style.overflow = 'hidden'; setMode(currentUser ? 'login' : 'login'); document.querySelector('#modal-close').focus(); }
function closeModal() { modal.hidden = true; document.body.style.overflow = ''; }
document.querySelector('#account-open').addEventListener('click', () => {
  if (currentUser) { fetch('/api/logout', { method: 'POST' }).then(() => { currentUser = null; updateAccount(); }); }
  else openModal();
});
document.querySelector('#modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', event => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal.hidden) closeModal(); });
document.querySelectorAll('.auth-tab').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
document.querySelector('.menu-toggle').addEventListener('click', event => {
  const nav = document.querySelector('.nav');
  const isOpen = nav.classList.toggle('open');
  event.currentTarget.setAttribute('aria-expanded', String(isOpen));
});
document.querySelectorAll('.nav a').forEach(link => link.addEventListener('click', () => document.querySelector('.nav').classList.remove('open')));

function updateAccount() {
  const button = document.querySelector('#account-open');
  document.querySelector('#account-label').textContent = currentUser ? currentUser.name : 'Войти';
  button.title = currentUser ? 'Нажмите, чтобы выйти' : 'Войти или зарегистрироваться';
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  message.className = 'form-message';
  message.textContent = '';
  submit.disabled = true;
  const data = Object.fromEntries(new FormData(form));
  try {
    const response = await fetch(`/api/${mode === 'register' ? 'register' : 'login'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
    currentUser = result.user;
    updateAccount();
    closeModal();
    form.reset();
  } catch (error) {
    message.textContent = error.message === 'Failed to fetch' ? 'Сервер не запущен. Откройте сайт через npm start.' : error.message;
  } finally { submit.disabled = false; }
});
fetch('/api/me').then(response => response.json()).then(result => { currentUser = result.user; updateAccount(); }).catch(() => {});
