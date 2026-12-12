const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ---------- التخزين ----------
   لو حطيت MONGO_URL يحفظ في MongoDB (ما يضيع شيء).
   لو ما حطيته يحفظ في data.json (يضيع عند إعادة تشغيل Render المجاني). */
const FILE = path.join(__dirname, 'data.json');
let db = null;
let col = null;

async function load() {
  if (process.env.MONGO_URL) {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(process.env.MONGO_URL);
    await client.connect();
    col = client.db('teamhub').collection('state');
    const d = await col.findOne({ _id: 'main' });
    if (d) { delete d._id; db = d; }
  } else if (fs.existsSync(FILE)) {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  }
  if (!db) {
    db = {
      users: [], roles: [], tasks: [], ideas: [], chat: [], news: [],
      settings: { launchDate: Date.now() + 7 * 864e5 }, seq: 1
    };
  }
  db.settings.secret = db.settings.secret || crypto.randomBytes(24).toString('hex');
  if (!db.users.length) {
    const u = (process.env.ADMIN_USER || 'admin').toLowerCase();
    const p = process.env.ADMIN_PASS || 'admin123';
    db.users.push({ id: nid(), username: u, name: 'المدير', hash: bcrypt.hashSync(p, 10), isAdmin: true, roleId: null });
    console.log('تم إنشاء حساب الأدمن:', u);
    save();
  }
}

let timer;
function save() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      if (col) await col.replaceOne({ _id: 'main' }, { _id: 'main', ...db }, { upsert: true });
      else fs.writeFileSync(FILE, JSON.stringify(db));
    } catch (e) { console.error('save error', e); }
  }, 300);
}

const nid = () => db.seq++;
const clean = (s, n = 500) => String(s ?? '').trim().slice(0, n);
function news(text) {
  db.news.push({ id: nid(), text, t: Date.now() });
  db.news = db.news.slice(-200);
}
function done(res) { save(); io.emit('update'); res.json({ ok: true }); }
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

/* ---------- الدخول ---------- */
const wrap = f => (req, res) =>
  Promise.resolve(f(req, res)).catch(e => { console.error(e); bad(res, 'خطأ بالسيرفر', 500); });

function auth(req, res, next) {
  try {
    const t = (req.headers.authorization || '').slice(7);
    const p = jwt.verify(t, db.settings.secret);
    const u = db.users.find(x => x.id === p.id);
    if (!u) throw new Error('no user');
    req.user = u;
    next();
  } catch { bad(res, 'سجل دخولك أول', 401); }
}
const adminOnly = (req, res, next) => (req.user.isAdmin ? next() : bad(res, 'هذا الشي للإداري فقط', 403));

app.post('/api/login', wrap(async (req, res) => {
  const username = clean(req.body.username, 40).toLowerCase();
  const u = db.users.find(x => x.username === username);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.hash)))
    return bad(res, 'الاسم أو الباسورد غلط');
  res.json({ token: jwt.sign({ id: u.id }, db.settings.secret, { expiresIn: '30d' }) });
}));

/* ---------- الحالة العامة ---------- */
const pub = u => ({ id: u.id, name: u.name, username: u.username, isAdmin: u.isAdmin, roleId: u.roleId });
app.get('/api/state', auth, (req, res) => {
  res.json({
    me: pub(req.user),
    users: db.users.map(pub),
    roles: db.roles,
    tasks: db.tasks,
    ideas: db.ideas,
    chat: db.chat.slice(-150),
    news: db.news.slice(-100),
    settings: { launchDate: db.settings.launchDate }
  });
});

/* ---------- المستخدمين (أدمن) ---------- */
app.post('/api/users', auth, adminOnly, wrap(async (req, res) => {
  const username = clean(req.body.username, 40).toLowerCase();
  const password = String(req.body.password || '');
  if (!username || password.length < 4) return bad(res, 'اكتب اسم مستخدم وباسورد (4 حروف على الأقل)');
  if (db.users.some(u => u.username === username)) return bad(res, 'اسم المستخدم مأخوذ');
  db.users.push({
    id: nid(), username, name: clean(req.body.name, 40) || username,
    hash: await bcrypt.hash(password, 10),
    isAdmin: !!req.body.isAdmin, roleId: req.body.roleId ? +req.body.roleId : null
  });
  done(res);
}));

app.patch('/api/users/:id', auth, adminOnly, (req, res) => {
  const u = db.users.find(x => x.id === +req.params.id);
  if (!u) return bad(res, 'غير موجود', 404);
  if ('roleId' in req.body) u.roleId = req.body.roleId ? +req.body.roleId : null;
  if ('isAdmin' in req.body && u.id !== req.user.id) u.isAdmin = !!req.body.isAdmin;
  done(res);
});

app.delete('/api/users/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  if (id === req.user.id) return bad(res, 'ما تقدر تحذف نفسك');
  db.users = db.users.filter(u => u.id !== id);
  db.tasks = db.tasks.filter(t => t.assignee !== id);
  done(res);
});

app.post('/api/password', auth, wrap(async (req, res) => {
  const { oldPass, newPass } = req.body;
  if (!(await bcrypt.compare(String(oldPass || ''), req.user.hash))) return bad(res, 'الباسورد القديم غلط');
  if (String(newPass || '').length < 4) return bad(res, 'الباسورد الجديد قصير');
  req.user.hash = await bcrypt.hash(String(newPass), 10);
  done(res);
}));

/* ---------- الرولات ---------- */
app.post('/api/roles', auth, adminOnly, (req, res) => {
  const name = clean(req.body.name, 40);
  if (!name) return bad(res, 'اكتب اسم الرول');
  db.roles.push({ id: nid(), name, duties: clean(req.body.duties, 800), tasks: clean(req.body.tasks, 800) });
  done(res);
});
app.put('/api/roles/:id', auth, adminOnly, (req, res) => {
  const r = db.roles.find(x => x.id === +req.params.id);
  if (!r) return bad(res, 'غير موجود', 404);
  r.name = clean(req.body.name, 40) || r.name;
  r.duties = clean(req.body.duties, 800);
  r.tasks = clean(req.body.tasks, 800);
  done(res);
});
app.delete('/api/roles/:id', auth, adminOnly, (req, res) => {
  const id = +req.params.id;
  db.roles = db.roles.filter(r => r.id !== id);
  db.users.forEach(u => { if (u.roleId === id) u.roleId = null; });
  done(res);
});

/* ---------- المهام / التارقت ---------- */
app.post('/api/tasks', auth, adminOnly, (req, res) => {
  const title = clean(req.body.title, 120);
  if (!title) return bad(res, 'اكتب عنوان المهمة');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.date) ? req.body.date : new Date().toISOString().slice(0, 10);
  const targets = req.body.assignee === 'all' ? db.users.map(u => u.id) : [+req.body.assignee];
  targets.forEach(a => {
    if (db.users.some(u => u.id === a))
      db.tasks.push({ id: nid(), title, desc: clean(req.body.desc, 400), date, assignee: a, percent: 0 });
  });
  done(res);
});

app.patch('/api/tasks/:id', auth, (req, res) => {
  const t = db.tasks.find(x => x.id === +req.params.id);
  if (!t) return bad(res, 'غير موجود', 404);
  if (t.assignee !== req.user.id && !req.user.isAdmin) return bad(res, 'مو مهمتك', 403);
  const p = Math.max(0, Math.min(100, Math.round(+req.body.percent || 0)));
  const old = t.percent;
  t.percent = p;
  const who = db.users.find(u => u.id === t.assignee);
  const name = who ? who.name : '؟';
  if (p === 100 && old < 100) news(`✅ ${name} أنجز المهمة «${t.title}» — 100%`);
  else if (p > old) news(`📈 ${name} تقدم في «${t.title}» — النسبة ${p}%`);
  t.userId = t.assignee;
  done(res);
});

app.delete('/api/tasks/:id', auth, adminOnly, (req, res) => {
  db.tasks = db.tasks.filter(t => t.id !== +req.params.id);
  done(res);
});

/* ---------- الأفكار ---------- */
app.post('/api/ideas', auth, (req, res) => {
  const text = clean(req.body.text, 600);
  if (!text) return bad(res, 'اكتب الفكرة');
  db.ideas.push({ id: nid(), text, by: req.user.id, t: Date.now(), up: [], down: [], status: 'pending' });
  news(`💡 ${req.user.name} اقترح فكرة جديدة`);
  done(res);
});
app.post('/api/ideas/:id/vote', auth, (req, res) => {
  const i = db.ideas.find(x => x.id === +req.params.id);
  if (!i) return bad(res, 'غير موجود', 404);
  const key = +req.body.v === 1 ? 'up' : 'down';
  const other = key === 'up' ? 'down' : 'up';
  i[other] = i[other].filter(x => x !== req.user.id);
  i[key] = i[key].includes(req.user.id) ? i[key].filter(x => x !== req.user.id) : [...i[key], req.user.id];
  done(res);
});
app.post('/api/ideas/:id/decide', auth, adminOnly, (req, res) => {
  const i = db.ideas.find(x => x.id === +req.params.id);
  if (!i || !['pending', 'trash', 'ready'].includes(req.body.status)) return bad(res, 'خطأ');
  i.status = req.body.status;
  if (i.status === 'ready') news('🟢 فكرة صارت جاهزة للتطبيق');
  done(res);
});
app.delete('/api/ideas/:id', auth, adminOnly, (req, res) => {
  db.ideas = db.ideas.filter(i => i.id !== +req.params.id);
  done(res);
});

/* ---------- الشات ---------- */
app.post('/api/chat', auth, (req, res) => {
  const text = clean(req.body.text, 500);
  if (!text) return bad(res, 'الرسالة فاضية');
  db.chat.push({ id: nid(), userId: req.user.id, text, t: Date.now() });
  db.chat = db.chat.slice(-300);
  done(res);
});

/* ---------- الإعدادات ---------- */
app.put('/api/settings', auth, adminOnly, (req, res) => {
  const d = +req.body.launchDate;
  if (!d) return bad(res, 'تاريخ غلط');
  db.settings.launchDate = d;
  news('⏳ تم تحديث موعد الإطلاق التجريبي');
  done(res);
});

const PORT = process.env.PORT || 3000;
load().then(() => server.listen(PORT, () => console.log('Team Hub on', PORT)))
  .catch(e => { console.error(e); process.exit(1); });
