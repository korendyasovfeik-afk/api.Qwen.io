const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const sessions = new Map();
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };

async function readUsers() {
  try { return JSON.parse(await fs.readFile(USERS_FILE, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
async function writeUsers(users) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 });
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(`${salt}:${key.toString('hex')}`)));
}
function verifyPassword(password, stored) {
  const [salt, key] = (stored || '').split(':');
  if (!salt || !key) return Promise.resolve(false);
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (error, derived) => {
    if (error) return reject(error);
    const expected = Buffer.from(key, 'hex');
    resolve(expected.length === derived.length && crypto.timingSafeEqual(expected, derived));
  }));
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(body));
}
async function bodyJson(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 10_000) throw new Error('Слишком большой запрос'); }
  return JSON.parse(raw || '{}');
}
function cookie(req, name) {
  const item = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : '';
}
function safeUser(user) { return { name: user.name, email: user.email }; }

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'POST' && ['/api/register', '/api/login'].includes(url.pathname)) {
        const { name = '', email = '', password = '' } = await bodyJson(req);
        const normalizedEmail = String(email).trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(normalizedEmail) || String(password).length < 8 || String(password).length > 200) return send(res, 400, { error: 'Введите корректную почту и пароль от 8 символов.' });
        let users = await readUsers();
        let user;
        if (url.pathname === '/api/register') {
          const cleanName = String(name).trim().slice(0, 60);
          if (cleanName.length < 2) return send(res, 400, { error: 'Имя должно быть не короче 2 символов.' });
          if (users.some(item => item.email === normalizedEmail)) return send(res, 409, { error: 'Аккаунт с такой почтой уже существует.' });
          user = { name: cleanName, email: normalizedEmail, passwordHash: await hashPassword(String(password)), createdAt: new Date().toISOString() };
          users.push(user);
          await writeUsers(users);
        } else {
          user = users.find(item => item.email === normalizedEmail);
          if (!user || !(await verifyPassword(String(password), user.passwordHash))) return send(res, 401, { error: 'Неверная почта или пароль.' });
        }
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, user.email);
        return send(res, 200, { user: safeUser(user) }, { 'Set-Cookie': `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}` });
      }
      if (req.method === 'GET' && url.pathname === '/api/me') {
        const userEmail = sessions.get(cookie(req, 'session'));
        const user = userEmail && (await readUsers()).find(item => item.email === userEmail);
        return send(res, 200, { user: user ? safeUser(user) : null });
      }
      if (req.method === 'POST' && url.pathname === '/api/logout') {
        sessions.delete(cookie(req, 'session'));
        return send(res, 200, { ok: true }, { 'Set-Cookie': 'session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
      }
      return send(res, 404, { error: 'Не найдено.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(ROOT, `.${pathname}`);
    if (!file.startsWith(`${ROOT}${path.sep}`)) { res.writeHead(403); return res.end('Forbidden'); }
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (error.code === 'ENOENT') { res.writeHead(404); return res.end('Not found'); }
    console.error(error);
    send(res, 500, { error: 'Внутренняя ошибка сервера.' });
  }
});
server.listen(PORT, () => console.log(`Тёплый дом открыт: http://localhost:${PORT}`));
