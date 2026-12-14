'use strict';
/* keep.js — المتصفح يحتفظ بنسخة من حسابك وفرقك، ولو انمسحت من السيرفر ترجع لحالها
   التشغيل:  node keep.js   (بدل node server.js) — وحطه بنفس المجلد */
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const KEY = '215366c9ee4195c61172b659ce78774f9f09f47c487f4bfa6a922180faf20092';   /* سري: لا تنشره ولا تغيّره */
const DIR = process.env.DATA_DIR || __dirname;
const DATA = path.join(DIR, 'data.json'), IMG = path.join(DIR, 'img');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest('base64url');

/* لو البيانات ممسوحة نبدأ بأرقام ما تتعارض مع القديمة */
if (!fs.existsSync(DATA)) fs.writeFileSync(DATA, JSON.stringify({ users: [], teams: [], gchat: [], seq: Date.now(), secret: hmac(KEY, 'token'), urev: 1 }));

/* نمسك نفس قاعدة البيانات اللي يستخدمها السيرفر */
let db = null, handler = null;
const parse = JSON.parse, create = http.createServer;
JSON.parse = (...a) => { const r = parse(...a); if (!db && r && Array.isArray(r.users)) db = r; return r; };
http.createServer = h => { handler = h; return create(wrap); };

const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const sign = id => { const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 3650 * 864e5 })).toString('base64url'); return p + '.' + hmac(db.secret, p); };
function who(req) {
  const [p, s] = String(req.headers.authorization || '').slice(7).split('.');
  if (!s || s !== hmac(db.secret, p)) return null;
  const d = parse(Buffer.from(p, 'base64url').toString());
  return d.exp > Date.now() ? db.users.find(u => u.id === d.id) : null;
}

/* نسخة موقّعة: ما أحد يقدر يعدّلها من المتصفح */
function backup(me) {
  const teams = (db.teams || []).filter(t => t.members[me.id]);
  const others = db.users.filter(u => u.id !== me.id && teams.some(t => t.members[u.id]))
    .map(u => ({ id: u.id, username: u.username, name: u.name, bio: u.bio }));
  const imgs = {};
  for (const k of ['avatar', 'banner']) {
    try { const b = fs.readFileSync(path.join(IMG, me.id + '_' + k)); if (b.length < 1e6) imgs[k] = b.toString('base64'); } catch (e) {}
  }
  const data = JSON.stringify({ user: me, teams, others, imgs });
  return { data, sig: hmac(KEY, data) };
}

function restore(b) {
  if (!b || typeof b.data !== 'string' || b.sig !== hmac(KEY, b.data)) return null;
  const { user, teams, others, imgs } = parse(b.data);
  const old = db.users.find(u => u.username === user.username);
  if (old && old.hash) return null;                       /* الحساب موجود، ما نلمس شي */
  if (old) db.users.splice(db.users.indexOf(old), 1);
  db.users.push(user);
  for (const o of others) if (!db.users.some(u => u.id === o.id || u.username === o.username)) db.users.push(Object.assign({ hash: '', avatar: '', banner: '' }, o));
  db.teams = db.teams || [];
  for (const t of teams) {
    const i = db.teams.findIndex(x => x.id === t.id);
    if (i < 0) db.teams.push(t); else if (t.rev > db.teams[i].rev) db.teams[i] = t;
  }
  fs.mkdirSync(IMG, { recursive: true });
  for (const k in imgs) fs.writeFileSync(path.join(IMG, user.id + '_' + k), Buffer.from(imgs[k], 'base64'));
  db.urev = (db.urev || 1) + 1;
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(db));
  fs.renameSync(DATA + '.tmp', DATA);
  console.log('رجّعت حساب:', user.username);
  return user;
}

/* كود المتصفح، ينضاف على index.js وقت الإرسال */
const CLIENT = `
async function keepSave() {
  if (!token) return;
  try {
    var r = await fetch('/api/keep', { headers: { Authorization: 'Bearer ' + token } });
    if (r.ok) store.set('keep', await r.text());
  } catch (e) {}
}
async function keepRestore() {
  var b = store.get('keep'); if (!b) return;
  try {
    var r = await fetch('/api/keep', { method: 'POST', body: b });
    var d = await r.json();
    if (d.token && token) { token = d.token; store.set('token', token); }
  } catch (e) {}
}
setInterval(keepSave, 10000);
keepRestore().then(start).then(function () { setTimeout(keepSave, 2000); });
`;

function wrap(req, res) {
  const p = req.url.split('?')[0];
  if (p === '/index.js') {
    const js = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8').replace(/\nstart\(\);\s*$/, () => CLIENT);
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(js);
  }
  if (p !== '/api/keep') return handler(req, res);
  if (req.method === 'GET') { const me = who(req); return me ? json(res, 200, backup(me)) : json(res, 401, {}); }
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > 8e6) req.destroy(); else chunks.push(c); });
  req.on('end', () => {
    try { const u = restore(parse(Buffer.concat(chunks).toString())); json(res, 200, u ? { token: sign(u.id) } : {}); }
    catch (e) { console.error(e.message); json(res, 400, {}); }
  });
}

require('./server.js');
JSON.parse = parse;
