'use strict';
/* موقع الفريق — بدون أي مكتبات خارجية (Node فقط) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const TZ_NAME = process.env.TZ_NAME || 'Asia/Riyadh';   // توقيت "اليوم" للتارقت اليومي
const DATA = path.join(__dirname, 'data.json');
const INDEX = path.join(__dirname, 'index.html');

/* ---------- التخزين (ملف data.json) ---------- */
let db = null;
try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) { db = null; }
if (!db) {
  db = {
    users: [], roles: [], tasks: [], ideas: [], chat: [], news: [],
    settings: { launchDate: Date.now() + 7 * 864e5 }, seq: 1, rev: 1
  };
}
db.secret = db.secret || crypto.randomBytes(32).toString('hex');
db.daily = db.daily || [];          // قوالب التارقت اليومي
db.dailyGen = db.dailyGen || {};    // لمنع تكرار توليد نفس المهمة
const nid = () => db.seq++;

/* الأونر الأساسي: أول إداري موجود (للبيانات القديمة) */
if (db.users.length && !db.users.some(u => u.primary)) {
  const first = db.users.find(u => u.isAdmin);
  if (first) first.primary = true;
}

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { fs.writeFileSync(DATA, JSON.stringify(db)); } catch (e) { console.error('save error', e.message); }
  }, 300);
}

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ_NAME });

/* ---------- الباسورد والتوكن ---------- */
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
}
function checkPw(pw, stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  const a = Buffer.from(crypto.scryptSync(String(pw), parts[0], 32).toString('hex'));
  const b = Buffer.from(parts[1]);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function sign(id) {
  const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  return p + '.' + crypto.createHmac('sha256', db.secret).update(p).digest('base64url');
}
function verify(t) {
  const parts = String(t).split('.');
  if (parts.length !== 2) return null;
  const e = crypto.createHmac('sha256', db.secret).update(parts[0]).digest('base64url');
  if (e.length !== parts[1].length || !crypto.timingSafeEqual(Buffer.from(e), Buffer.from(parts[1]))) return null;
  try {
    const d = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return d.exp > Date.now() ? d.id : null;
  } catch (e2) { return null; }
}

/* حساب الأونر أول مرة */
if (!db.users.length) {
  const u = String(process.env.ADMIN_USER || 'admin').toLowerCase();
  const p = process.env.ADMIN_PASS || 'admin123';
  db.users.push({ id: nid(), username: u, name: 'المدير', hash: hashPw(p), isAdmin: true, primary: true, roleId: null });
  console.log('تم إنشاء حساب الأونر:', u);
  save();
}

/* استرجاع حساب نسيت باسورده: شغّل السيرفر مرة واحدة مع RESET_USER و RESET_PASS */
if (process.env.RESET_USER && process.env.RESET_PASS) {
  const ru = db.users.find(x => x.username === String(process.env.RESET_USER).trim().toLowerCase());
  if (ru) {
    ru.hash = hashPw(process.env.RESET_PASS);
    save();
    console.log('تم تغيير باسورد الحساب:', ru.username);
  } else {
    console.log('ما لقيت المستخدم:', process.env.RESET_USER);
  }
}
console.log('الحسابات الموجودة:', db.users.map(x => x.username + (x.primary ? ' (الأونر)' : '')).join(' ، '));

/* ---------- أدوات ---------- */
const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 500);
const pub = u => ({
  id: u.id, name: u.name, username: u.username, isAdmin: !!u.isAdmin, primary: !!u.primary, roleId: u.roleId,
  bio: u.bio || '', hasAvatar: !!u.avatar, hasBanner: !!u.banner, imgV: u.imgV || 0
});

/* الصور: تُخزن كـ data URL بعد فحصها */
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR = 200000;
const MAX_BANNER = 450000;
/* يرجع: null = ما فيه صورة، false = صورة غير صالحة، غير كذا = الصورة نفسها */
function imgOk(v, max) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > max || !IMG_RE.test(v)) return false;
  return v;
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((ok, no) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 1.2e6) { no(new Error('big')); req.destroy(); } });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { ok({}); } });
    req.on('error', no);
  });
}
function news(text) {
  db.news.push({ id: nid(), text, t: Date.now() });
  db.news = db.news.slice(-200);
}

/* التارقت اليومي: يوزع كل قالب على كل الأعضاء، مرة لكل يوم */
function ensureDaily() {
  const d = todayStr();
  let added = false;
  Object.keys(db.dailyGen).forEach(k => { if (k.indexOf(d + '|') !== 0) delete db.dailyGen[k]; });
  db.daily.forEach(tp => db.users.forEach(u => {
    const k = d + '|' + tp.id + '|' + u.id;
    if (db.dailyGen[k]) return;
    db.dailyGen[k] = 1;
    db.tasks.push({ id: nid(), title: tp.title, desc: tp.desc || '', date: d, assignee: u.id, percent: 0, tpl: tp.id });
    added = true;
  }));
  if (added) { db.rev++; save(); }
  return added;
}
ensureDaily();
setInterval(ensureDaily, 60 * 1000);

const fails = {};
function tooMany(ip) {
  const f = fails[ip];
  return f && f.n >= 10 && Date.now() - f.t < 10 * 60e3;
}
const signups = {};
function signupLimited(ip) {
  const s = signups[ip];
  return s && s.n >= 5 && Date.now() - s.t < 60 * 60e3;
}

/* ---------- الراوتر ---------- */
async function route(req, res, p, url, body) {
  const m = req.method;

  if (m === 'POST' && p === '/api/login') {
    const ip = req.socket.remoteAddress || 'x';
    if (tooMany(ip)) return send(res, 429, { error: 'محاولات كثيرة، انتظر شوي' });
    const u = db.users.find(x => x.username === clean(body.username, 40).toLowerCase());
    if (!u || !checkPw(body.password || '', u.hash)) {
      const f = fails[ip] && Date.now() - fails[ip].t < 10 * 60e3 ? fails[ip] : { n: 0 };
      f.n++; f.t = Date.now(); fails[ip] = f;
      return send(res, 400, { error: 'الاسم أو الباسورد غلط' });
    }
    delete fails[ip];
    return send(res, 200, { token: sign(u.id) });
  }

  /* إنشاء حساب (مفتوح للجميع، حساب عادي) */
  if (m === 'POST' && p === '/api/signup') {
    const ip = req.socket.remoteAddress || 'x';
    if (signupLimited(ip)) return send(res, 429, { error: 'حاولت كثير، جرب بعد شوي' });

    const username = clean(body.username, 40).toLowerCase();
    const password = String(body.password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return send(res, 400, { error: 'اسم المستخدم: إنجليزي أو أرقام أو _ (من 3 إلى 20)' });
    if (password.length < 4) return send(res, 400, { error: 'الباسورد 4 حروف على الأقل' });
    if (db.users.some(u => u.username === username)) return send(res, 400, { error: 'اسم المستخدم مأخوذ' });

    const avatar = imgOk(body.avatar, MAX_AVATAR);
    const banner = imgOk(body.banner, MAX_BANNER);
    if (avatar === false) return send(res, 400, { error: 'الصورة الشخصية غير صالحة أو كبيرة' });
    if (banner === false) return send(res, 400, { error: 'البانر غير صالح أو كبير' });

    const name = clean(body.name, 40) || username;
    const u = {
      id: nid(), username, name, hash: hashPw(password), isAdmin: false, primary: false, roleId: null,
      bio: clean(body.bio, 300), avatar: avatar || '', banner: banner || '', imgV: Date.now()
    };
    db.users.push(u);
    news('👋 ' + name + ' انضم للفريق');
    ensureDaily();                 // يستلم تارقت اليوم مباشرة
    db.rev++; save();

    const s = signups[ip] && Date.now() - signups[ip].t < 60 * 60e3 ? signups[ip] : { n: 0, t: Date.now() };
    s.n++; signups[ip] = s;
    return send(res, 200, { token: sign(u.id) });
  }

  const uid = verify((req.headers.authorization || '').slice(7));
  const me = db.users.find(u => u.id === uid);
  if (!me) return send(res, 401, { error: 'سجل دخولك أول' });

  const ok = () => { db.rev++; save(); send(res, 200, { ok: true }); };
  const bad = (msg, code) => send(res, code || 400, { error: msg });
  const adminOnly = () => { if (!me.isAdmin) { bad('هذا الشي للأونر فقط', 403); return false; } return true; };
  const primaryOnly = () => { if (!me.primary) { bad('هذا الشي للأونر الأساسي فقط', 403); return false; } return true; };
  let mm;

  if (m === 'GET' && p === '/api/state') {
    ensureDaily();
    if (+url.searchParams.get('rev') === db.rev) return send(res, 200, { same: true });
    return send(res, 200, {
      rev: db.rev, me: pub(me), users: db.users.map(pub), roles: db.roles, tasks: db.tasks,
      ideas: db.ideas, chat: db.chat.slice(-150), news: db.news.slice(-100),
      daily: db.daily, settings: { launchDate: db.settings.launchDate }
    });
  }

  /* الملف الشخصي (لصاحب الحساب) */
  if (m === 'POST' && p === '/api/profile') {
    const name = clean(body.name, 40);
    if (name) me.name = name;
    if ('bio' in body) me.bio = clean(body.bio, 300);
    if (body.avatar !== undefined) {
      const a = imgOk(body.avatar, MAX_AVATAR);
      if (a === false) return bad('الصورة الشخصية غير صالحة أو كبيرة');
      me.avatar = a || '';
    }
    if (body.banner !== undefined) {
      const b = imgOk(body.banner, MAX_BANNER);
      if (b === false) return bad('البانر غير صالح أو كبير');
      me.banner = b || '';
    }
    me.imgV = Date.now();
    return ok();
  }

  /* المستخدمين */
  if (m === 'POST' && p === '/api/users') {
    if (!adminOnly()) return;
    const username = clean(body.username, 40).toLowerCase();
    const password = String(body.password || '');
    if (!username || password.length < 4) return bad('اكتب اسم مستخدم وباسورد (4 حروف على الأقل)');
    if (db.users.some(u => u.username === username)) return bad('اسم المستخدم مأخوذ');
    db.users.push({
      id: nid(), username, name: clean(body.name, 40) || username, hash: hashPw(password),
      isAdmin: me.primary ? !!body.isAdmin : false,   // بس الأونر الأساسي يسوي شريك أونر
      primary: false, roleId: body.roleId ? +body.roleId : null
    });
    ensureDaily();
    return ok();
  }
  if ((mm = p.match(/^\/api\/users\/(\d+)(?:\/(owner|reset))?$/))) {
    if (!adminOnly()) return;
    const id = +mm[1];
    const u = db.users.find(x => x.id === id);
    if (!u) return bad('غير موجود', 404);

    /* الأونر الأساسي يعطي/يسحب "شريك أونر" */
    if (m === 'POST' && mm[2] === 'owner') {
      if (!primaryOnly()) return;
      if (u.primary) return bad('ما تقدر تغيّر الأونر الأساسي');
      u.isAdmin = !!body.owner;
      news(u.isAdmin ? '🤝 ' + u.name + ' صار شريك الأونر' : '🔻 ' + u.name + ' ما عاد شريك أونر');
      return ok();
    }
    /* الأونر يغيّر باسورد عضو نسيه */
    if (m === 'POST' && mm[2] === 'reset') {
      if (u.id !== me.id && u.isAdmin && !me.primary) return bad('بس الأونر الأساسي يغيّر باسورد شريك أونر', 403);
      const np = String(body.password || '');
      if (np.length < 4) return bad('الباسورد 4 حروف على الأقل');
      u.hash = hashPw(np);
      return ok();
    }
    if (m === 'PATCH' && !mm[2]) {
      if ('roleId' in body) u.roleId = body.roleId ? +body.roleId : null;
      return ok();
    }
    if (m === 'DELETE' && !mm[2]) {
      if (id === me.id) return bad('ما تقدر تحذف نفسك');
      if (u.primary) return bad('ما تقدر تحذف الأونر الأساسي');
      if (u.isAdmin && !me.primary) return bad('بس الأونر الأساسي يحذف شريك أونر', 403);
      db.users = db.users.filter(x => x.id !== id);
      db.tasks = db.tasks.filter(t => t.assignee !== id);
      return ok();
    }
  }
  if (m === 'POST' && p === '/api/password') {
    if (!checkPw(body.oldPass || '', me.hash)) return bad('الباسورد القديم غلط');
    if (String(body.newPass || '').length < 4) return bad('الباسورد الجديد قصير');
    me.hash = hashPw(body.newPass);
    return ok();
  }

  /* الرولات */
  if (m === 'POST' && p === '/api/roles') {
    if (!adminOnly()) return;
    const name = clean(body.name, 40);
    if (!name) return bad('اكتب اسم الرول');
    db.roles.push({ id: nid(), name, duties: clean(body.duties, 800), tasks: clean(body.tasks, 800) });
    return ok();
  }
  if ((mm = p.match(/^\/api\/roles\/(\d+)$/))) {
    if (!adminOnly()) return;
    const id = +mm[1];
    const r = db.roles.find(x => x.id === id);
    if (!r) return bad('غير موجود', 404);
    if (m === 'PUT') {
      r.name = clean(body.name, 40) || r.name;
      r.duties = clean(body.duties, 800);
      r.tasks = clean(body.tasks, 800);
      return ok();
    }
    if (m === 'DELETE') {
      db.roles = db.roles.filter(x => x.id !== id);
      db.users.forEach(u => { if (u.roleId === id) u.roleId = null; });
      return ok();
    }
  }

  /* المهام */
  if (m === 'POST' && p === '/api/tasks') {
    if (!adminOnly()) return;
    const title = clean(body.title, 120);
    if (!title) return bad('اكتب عنوان المهمة');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : todayStr();
    const targets = body.assignee === 'all' ? db.users.map(u => u.id) : [+body.assignee];
    targets.forEach(a => {
      if (db.users.some(u => u.id === a))
        db.tasks.push({ id: nid(), title, desc: clean(body.desc, 400), date, assignee: a, percent: 0 });
    });
    return ok();
  }
  if ((mm = p.match(/^\/api\/tasks\/(\d+)$/))) {
    const id = +mm[1];
    const t = db.tasks.find(x => x.id === id);
    if (!t) return bad('غير موجود', 404);
    if (m === 'PATCH') {
      if (t.assignee !== me.id && !me.isAdmin) return bad('مو مهمتك', 403);
      const pc = Math.max(0, Math.min(100, Math.round(+body.percent || 0)));
      const old = t.percent;
      t.percent = pc;
      const who = db.users.find(u => u.id === t.assignee);
      const name = who ? who.name : '؟';
      if (pc === 100 && old < 100) news('✅ ' + name + ' أنجز المهمة «' + t.title + '» — 100%');
      else if (pc > old) news('📈 ' + name + ' تقدم في «' + t.title + '» — النسبة ' + pc + '%');
      return ok();
    }
    if (m === 'DELETE') {
      if (!adminOnly()) return;
      db.tasks = db.tasks.filter(x => x.id !== id);
      return ok();
    }
  }

  /* التارقت اليومي (قوالب توزع على الكل كل يوم) */
  if (m === 'POST' && p === '/api/daily') {
    if (!adminOnly()) return;
    const title = clean(body.title, 120);
    if (!title) return bad('اكتب عنوان التارقت');
    db.daily.push({ id: nid(), title, desc: clean(body.desc, 400) });
    news('🔁 تارقت يومي جديد: «' + title + '»');
    ensureDaily();
    return ok();
  }
  if ((mm = p.match(/^\/api\/daily\/(\d+)$/)) && m === 'DELETE') {
    if (!adminOnly()) return;
    db.daily = db.daily.filter(x => x.id !== +mm[1]);
    return ok();
  }

  /* الأفكار */
  if (m === 'POST' && p === '/api/ideas') {
    const text = clean(body.text, 600);
    if (!text) return bad('اكتب الفكرة');
    db.ideas.push({ id: nid(), text, by: me.id, t: Date.now(), up: [], down: [], status: 'pending' });
    news('💡 ' + me.name + ' اقترح فكرة جديدة');
    return ok();
  }
  if ((mm = p.match(/^\/api\/ideas\/(\d+)(?:\/(vote|decide))?$/))) {
    const id = +mm[1];
    const i = db.ideas.find(x => x.id === id);
    if (!i) return bad('غير موجود', 404);
    if (m === 'POST' && mm[2] === 'vote') {
      const key = +body.v === 1 ? 'up' : 'down';
      const other = key === 'up' ? 'down' : 'up';
      i[other] = i[other].filter(x => x !== me.id);
      i[key] = i[key].includes(me.id) ? i[key].filter(x => x !== me.id) : i[key].concat(me.id);
      return ok();
    }
    if (m === 'POST' && mm[2] === 'decide') {
      if (!adminOnly()) return;
      if (['pending', 'trash', 'ready'].indexOf(body.status) < 0) return bad('خطأ');
      i.status = body.status;
      if (i.status === 'ready') news('🟢 فكرة صارت جاهزة للتطبيق');
      return ok();
    }
    if (m === 'DELETE' && !mm[2]) {
      if (!adminOnly()) return;
      db.ideas = db.ideas.filter(x => x.id !== id);
      return ok();
    }
  }

  /* الشات */
  if (m === 'POST' && p === '/api/chat') {
    const text = clean(body.text, 500);
    if (!text) return bad('الرسالة فاضية');
    db.chat.push({ id: nid(), userId: me.id, text, t: Date.now() });
    db.chat = db.chat.slice(-300);
    return ok();
  }

  /* الإعدادات */
  if (m === 'PUT' && p === '/api/settings') {
    if (!adminOnly()) return;
    const d = +body.launchDate;
    if (!d) return bad('تاريخ غلط');
    db.settings.launchDate = d;
    news('⏳ تم تحديث موعد الإطلاق التجريبي');
    return ok();
  }

  return bad('غير موجود', 404);
}

/* تقديم الصور (الصورة الشخصية والبانر) */
function serveImg(res, id, kind) {
  const u = db.users.find(x => x.id === id);
  const data = u && u[kind];
  const mt = data && data.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!mt) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {
    'Content-Type': mt[1],
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(Buffer.from(mt[2], 'base64'));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(INDEX));
    }
    let im;
    if (req.method === 'GET' && (im = p.match(/^\/img\/(\d+)\/(avatar|banner)$/))) {
      return serveImg(res, +im[1], im[2]);
    }
    if (p.indexOf('/api/') !== 0) { res.writeHead(404); return res.end('not found'); }
    const body = req.method === 'GET' ? {} : await readBody(req);
    await route(req, res, p, url, body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'خطأ بالسيرفر' });
  }
});

server.listen(PORT, () => console.log('Team Hub on', PORT));
