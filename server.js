'use strict';
/* جوثم GOTHAM — نسخة الفِرَق. بدون أي مكتبات خارجية (Node فقط) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const PORT = process.env.PORT || 3000;
const TZ_NAME = process.env.TZ_NAME || 'Asia/Riyadh';
const DATA = path.join(process.env.DATA_DIR || __dirname, 'data.json');
/* الملفات المسموح تنعرض فقط (data.json ما ينعرض أبد) */
const FILES = {
  '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'],
  '/index.js': ['index.js', 'text/javascript'],
  '/gotham_1.gif': ['gotham_1.gif', 'image/gif'], '/gotham_city.gif': ['gotham_city.gif', 'image/gif'],
  '/gotham_1.jpg': ['gotham_1.jpg', 'image/jpeg'], '/gotham_city.jpg': ['gotham_city.jpg', 'image/jpeg']
};
const WEEK = 7 * 864e5;
const EMOJIS = ['🦇', '🃏', '🚀', '🔥', '⚡', '🛠️', '🎮', '🐺', '🦅', '👑', '💎', '🎯'];

/* ---------- التخزين ---------- */
let db = null;
if (fs.existsSync(DATA)) {
  try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); }
  catch (e) {
    /* ما نكتب فوق ملف خربان عشان ما تضيع الحسابات */
    console.error('ملف data.json خربان، ما راح أشغل السيرفر عشان ما تنمسح البيانات:', e.message);
    process.exit(1);
  }
}
if (!db) db = { users: [], seq: 1 };
db.secret = db.secret || crypto.randomBytes(32).toString('hex');
db.urev = db.urev || 1;
db.gchat = db.gchat || [];   /* الشات العام لكل مستخدمين الموقع */
const nid = () => db.seq++;

/* صور الأعضاء ملفات مستقلة (مجلد img جنب data.json) عشان data.json يبقى صغير وحفظه سريع */
const IMG_DIR = path.join(process.env.DATA_DIR || __dirname, 'img');
fs.mkdirSync(IMG_DIR, { recursive: true });
const imgFile = (id, kind) => path.join(IMG_DIR, id + '_' + kind);
function delImg(id, kind) { try { fs.unlinkSync(imgFile(id, kind)); } catch (e) {} }
function putImg(id, kind, dataUrl) {            /* يرجّع القيمة اللي تنحفظ بسجل العضو */
  const m = typeof dataUrl === 'string' && /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(dataUrl);
  if (!m) { delImg(id, kind); return ''; }
  fs.writeFileSync(imgFile(id, kind), Buffer.from(m[2], 'base64'));
  return 'f:' + m[1];
}
/* ترحيل الصور القديمة (كانت داخل data.json) إلى ملفات */
let migrated = 0;
db.users.forEach(u => ['avatar', 'banner'].forEach(k => {
  if (typeof u[k] === 'string' && u[k].startsWith('data:')) { u[k] = putImg(u.id, k, u[k]); migrated++; }
}));

function flush() {
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(db));
  fs.renameSync(DATA + '.tmp', DATA);
}
let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try { flush(); } catch (e) { console.error('save error', e.message); }
  }, 300);
}
['SIGINT', 'SIGTERM'].forEach(s => process.on(s, () => {
  try { flush(); } catch (e) { console.error(e.message); }
  process.exit(0);
}));

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ_NAME });

function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 6 }, () => abc[crypto.randomInt(abc.length)]).join(''); }
  while (db.teams.some(t => t.code === c));
  return c;
}
function newTeam(name, emoji, ownerId) {
  return {
    id: nid(), name, emoji, code: makeCode(), ownerId, created: Date.now(),
    weekStart: Date.now(), weekEnd: Date.now() + WEEK, rev: 1,
    members: {}, roles: [], tasks: [], daily: [], dailyGen: {}, ideas: [], chat: [], news: []
  };
}

/* ---------- نقل بيانات النسخة القديمة إلى فريق ---------- */
if (!db.teams) {
  db.teams = [];
  if (db.users.length) {
    const owner = db.users.find(u => u.primary) || db.users.find(u => u.isAdmin) || db.users[0];
    const t = newTeam('الفريق الأساسي', '🚀', owner.id);
    db.users.forEach(u => {
      t.members[u.id] = { isAdmin: u.id === owner.id || !!u.isAdmin, roleId: u.roleId || null };
      delete u.isAdmin; delete u.primary; delete u.roleId;
    });
    ['roles', 'tasks', 'daily', 'dailyGen', 'ideas', 'chat', 'news'].forEach(k => { if (db[k]) t[k] = db[k]; });
    if (db.settings && db.settings.launchDate) t.weekEnd = db.settings.launchDate;
    db.teams.push(t);
    console.log('تم نقل البيانات القديمة إلى فريق. رمز الدخول:', t.code);
  }
  ['roles', 'tasks', 'daily', 'dailyGen', 'ideas', 'chat', 'news', 'settings', 'rev'].forEach(k => delete db[k]);
  save();
}

if (migrated) { save(); console.log('تم ترحيل', migrated, 'صورة إلى ملفات'); }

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
const mac = s => crypto.createHmac('sha256', db.secret).update(s).digest('base64url');
function sign(id) {
  const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 3650 * 864e5 })).toString('base64url');
  return p + '.' + mac(p);
}
function verify(t) {
  const parts = String(t).split('.');
  if (parts.length !== 2) return null;
  const e = Buffer.from(mac(parts[0])), g = Buffer.from(parts[1]);
  if (e.length !== g.length || !crypto.timingSafeEqual(e, g)) return null;
  try {
    const d = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return d.exp > Date.now() ? d.id : null;
  } catch (err) { return null; }
}

/* كوكي الدخول: يبقى حتى لو انمسح تخزين المتصفح، ويتجدد مع كل استخدام */
const COOKIE_AGE = 400 * 864e5 / 1000;   /* 400 يوم (أقصى مدة تسمح فيها المتصفحات) */
function setAuthCookie(req, res, token, age) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', 'th=' + token + '; Path=/; Max-Age=' + (age == null ? COOKIE_AGE : age) + '; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
}
function cookieToken(req) {
  const m = /(?:^|;\s*)th=([^;]+)/.exec(req.headers.cookie || '');
  return m ? m[1] : '';
}

/* استرجاع حساب: شغّل السيرفر مرة مع RESET_USER و RESET_PASS */
if (process.env.RESET_USER && process.env.RESET_PASS) {
  const ru = db.users.find(x => x.username === String(process.env.RESET_USER).trim().toLowerCase());
  if (ru) { ru.hash = hashPw(process.env.RESET_PASS); save(); console.log('تم تغيير باسورد:', ru.username); }
  else console.log('ما لقيت المستخدم:', process.env.RESET_USER);
}

/* ---------- أدوات ---------- */
const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n || 500);
const pubUser = u => ({
  id: u.id, name: u.name, username: u.username, bio: u.bio || '',
  hasAvatar: !!u.avatar, hasBanner: !!u.banner, imgV: u.imgV || 0
});
const IMG_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR = 200000, MAX_BANNER = 450000, MAX_GIF = 5600000;   /* ~4MB ملف */
/* null = ما فيه صورة، false = غير صالحة */
/* gif مسموح للبانر بس (بدون ما ينضغط عشان يتحرك) */
function imgOk(v, max, gif) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') return false;
  const isGif = v.startsWith('data:image/gif');
  if (isGif && !gif) return false;
  if (v.length > (isGif ? MAX_GIF : max) || !IMG_RE.test(v)) return false;
  return v;
}

/* ضغط الردود الكبيرة عشان الموقع يصير أخف */
function reply(res, code, headers, data) {
  if (data.length > 1024 && /\bgzip\b/.test(res.req.headers['accept-encoding'] || '')) {
    data = zlib.gzipSync(data);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(code, headers);
  res.end(data);
}
function send(res, code, obj) {
  reply(res, code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, Buffer.from(JSON.stringify(obj)));
}
/* الملفات النصية تنضغط مرة وحدة وتنحفظ بالذاكرة، والصور تنرسل بالتدفق. الـ GIF ينحفظ بالمتصفح سنة: لو غيرته غيّر رقم ?v= */
const fileCache = {};
function serveFile(req, res, file, type) {
  const full = path.join(__dirname, file);
  const st = fs.statSync(full);
  const tag = '"' + st.size + '-' + Math.round(st.mtimeMs) + '"';
  const bin = type.indexOf('text/') !== 0;
  const headers = bin
    ? { 'Content-Type': type, 'Cache-Control': type === 'image/gif' ? 'public, max-age=31536000, immutable' : 'public, max-age=86400', ETag: tag, 'Accept-Ranges': 'bytes' }
    : { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end(); }
  if (bin) {
    let start = 0, end = st.size - 1, code = 200;
    const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (r && (r[1] || r[2])) {
      if (r[1]) { start = +r[1]; if (r[2]) end = Math.min(+r[2], end); }
      else start = Math.max(0, st.size - +r[2]);
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
      code = 206; headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + st.size;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(code, headers);
    return fs.createReadStream(full, { start, end }).on('error', () => res.destroy()).pipe(res);
  }
  let c = fileCache[file];
  if (!c || c.tag !== tag) {
    const raw = fs.readFileSync(full);
    c = fileCache[file] = { tag, raw, gz: zlib.gzipSync(raw, { level: 9 }) };
  }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) headers['Content-Encoding'] = 'gzip';
  const body = gz ? c.gz : c.raw;
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(body);
}
function readBody(req) {
  return new Promise((ok, no) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 6.8e6) { no(new Error('big')); req.destroy(); } });
    req.on('end', () => { try { ok((d && JSON.parse(d)) || {}); } catch (e) { ok({}); } });
    req.on('error', no);
  });
}


/* تحديد المحاولات */
const hits = {};
function limited(key, max, ms) { const h = hits[key]; return !!h && h.n >= max && Date.now() - h.t < ms; }
function hit(key, ms) {
  const h = hits[key] && Date.now() - hits[key].t < ms ? hits[key] : { n: 0, t: Date.now() };
  h.n++; hits[key] = h;
}

const isAdmin = (t, id) => t.ownerId === id || !!(t.members[id] && t.members[id].isAdmin);
const memberUsers = t => db.users.filter(u => t.members[u.id]);

function news(t, text) {
  t.news.push({ id: nid(), text, t: Date.now() });
  t.news = t.news.slice(-200);
}

/* التارقت اليومي */
function ensureDaily(t) {
  const d = todayStr();
  let added = false;
  Object.keys(t.dailyGen).forEach(k => { if (k.indexOf(d + '|') !== 0) delete t.dailyGen[k]; });
  t.daily.forEach(tp => memberUsers(t).forEach(u => {
    const k = d + '|' + tp.id + '|' + u.id;
    if (t.dailyGen[k]) return;
    t.dailyGen[k] = 1;
    t.tasks.push({ id: nid(), title: tp.title, desc: tp.desc || '', date: d, assignee: u.id, percent: 0, tpl: tp.id });
    added = true;
  }));
  if (added) { t.rev++; save(); }
}
/* ---------- مسارات الفريق: /api/t/:id/... ---------- */
function teamRoute(req, res, me, t, sub, url, body) {
  const m = req.method;
  const ok = extra => { t.rev++; save(); send(res, 200, Object.assign({ ok: true }, extra)); };
  const bad = (msg, code) => send(res, code || 400, { error: msg });
  const admin = isAdmin(t, me.id), owner = t.ownerId === me.id;
  const adminOnly = () => { if (!admin) bad('هذا الشي لليدر فقط', 403); return admin; };
  const ownerOnly = () => { if (!owner) bad('هذا الشي لليدر الأساسي فقط', 403); return owner; };
  let mm;

  if (m === 'GET' && sub === 'state') {
    ensureDaily(t);
    const rev = t.rev + '.' + db.urev;
    if (url.searchParams.get('rev') === rev) return send(res, 200, { same: true });
    const users = memberUsers(t).map(u => Object.assign(pubUser(u), {
      isAdmin: isAdmin(t, u.id), primary: t.ownerId === u.id, roleId: t.members[u.id].roleId
    }));
    return send(res, 200, {
      rev, me: users.find(u => u.id === me.id), users,
      team: { id: t.id, name: t.name, emoji: t.emoji, code: t.code, weekStart: t.weekStart, weekEnd: t.weekEnd },
      roles: t.roles, tasks: t.tasks, daily: t.daily, ideas: t.ideas,
      chat: t.chat.slice(-150), news: t.news.slice(-100)
    });
  }

  if (m === 'POST' && sub === 'leave') {
    if (owner) return bad('أنت الليدر الأساسي، تقدر تحذف الفريق من لوحة التحكم');
    delete t.members[me.id];
    t.tasks = t.tasks.filter(x => x.assignee !== me.id);
    news(t, '🚪 ' + me.name + ' طلع من الفريق');
    return ok();
  }
  if (m === 'DELETE' && sub === 'team') {
    if (!ownerOnly()) return;
    db.teams = db.teams.filter(x => x !== t);
    save();
    return send(res, 200, { ok: true });
  }
  if (m === 'PATCH' && sub === 'team') {
    if (!adminOnly()) return;
    const name = clean(body.name, 40);
    if (name) t.name = name;
    if (EMOJIS.includes(body.emoji)) t.emoji = body.emoji;
    return ok();
  }
  if (m === 'POST' && sub === 'code') {
    if (!adminOnly()) return;
    t.code = makeCode();
    return ok();
  }
  if (m === 'PUT' && sub === 'week') {
    if (!adminOnly()) return;
    const d = +body.weekEnd;
    if (!d || d <= t.weekStart) return bad('تاريخ غلط');
    t.weekEnd = d;
    news(t, '⏳ تم تحديث موعد نهاية الأسبوع');
    return ok();
  }
  if (m === 'POST' && sub === 'week') {
    if (!adminOnly()) return;
    t.weekStart = Date.now(); t.weekEnd = Date.now() + WEEK;
    news(t, '🚀 بدأ أسبوع جديد!');
    return ok();
  }

  /* الأعضاء */
  if ((mm = sub.match(/^members\/(\d+)(\/owner)?$/))) {
    if (!adminOnly()) return;
    const id = +mm[1], u = db.users.find(x => x.id === id), mem = t.members[id];
    if (!u || !mem) return bad('غير موجود', 404);
    if (m === 'POST' && mm[2]) {
      if (!ownerOnly()) return;
      if (id === t.ownerId) return bad('ما تقدر تغيّر الليدر الأساسي');
      mem.isAdmin = !!body.owner;
      news(t, mem.isAdmin ? '🤝 ' + u.name + ' صار ليدر' : '🔻 ' + u.name + ' ما عاد ليدر');
      return ok();
    }
    if (m === 'PATCH' && !mm[2]) {
      const r = +body.roleId;
      mem.roleId = t.roles.some(x => x.id === r) ? r : null;
      return ok();
    }
    if (m === 'DELETE' && !mm[2]) {
      if (id === me.id) return bad('ما تقدر تحذف نفسك');
      if (id === t.ownerId) return bad('ما تقدر تحذف الليدر الأساسي');
      if (mem.isAdmin && !owner) return bad('بس الليدر الأساسي يطرد ليدر ثاني', 403);
      delete t.members[id];
      t.tasks = t.tasks.filter(x => x.assignee !== id);
      t.code = makeCode();           /* رمز جديد عشان المطرود ما يرجع بالقديم */
      return ok();
    }
  }

  /* الرولات */
  if (m === 'POST' && sub === 'roles') {
    if (!adminOnly()) return;
    const name = clean(body.name, 40);
    if (!name) return bad('اكتب اسم الرول');
    t.roles.push({ id: nid(), name, duties: clean(body.duties, 800), tasks: clean(body.tasks, 800) });
    return ok();
  }
  if ((mm = sub.match(/^roles\/(\d+)$/))) {
    if (!adminOnly()) return;
    const id = +mm[1], r = t.roles.find(x => x.id === id);
    if (!r) return bad('غير موجود', 404);
    if (m === 'PUT') {
      r.name = clean(body.name, 40) || r.name;
      r.duties = clean(body.duties, 800);
      r.tasks = clean(body.tasks, 800);
      return ok();
    }
    if (m === 'DELETE') {
      t.roles = t.roles.filter(x => x.id !== id);
      Object.values(t.members).forEach(x => { if (x.roleId === id) x.roleId = null; });
      return ok();
    }
  }

  /* العضو يسجّل إنجاز: لو المهمة موجودة عنده تُكمَّل، وإذا لا تنضاف وتنحسب له */
  if (m === 'POST' && sub === 'done') {
    const title = clean(body.title, 120);
    if (!title) return bad('اكتب وش اللي خلصته');
    const d = todayStr(), low = title.toLowerCase();
    const mine = t.tasks.filter(x => x.assignee === me.id);
    if (mine.filter(x => x.self && x.date === d).length >= 20) return bad('وصلت الحد اليومي للتسجيل');
    const open = mine.find(x => x.percent < 100 && x.title.trim().toLowerCase() === low);
    if (open) {
      open.percent = 100;                      /* مهمة موجودة: نكمّلها بدل ما نكررها */
    } else {
      if (mine.some(x => x.percent === 100 && x.date === d && x.title.trim().toLowerCase() === low))
        return bad('هذي مسجلة عندك اليوم');
      t.tasks.push({ id: nid(), title, desc: clean(body.desc, 400), date: d, assignee: me.id, percent: 100, self: true });
    }
    news(t, '✅ ' + me.name + ' أنجز المهمة «' + title + '» — 100%');
    return ok();
  }

  /* المهام */
  if (m === 'POST' && sub === 'tasks') {
    if (!adminOnly()) return;
    /* titles: عدة مهام مرة وحدة (كل مهمة سطر) — وتبقى title القديمة تشتغل */
    const titles = (Array.isArray(body.titles) ? body.titles : [body.title]).map(x => clean(x, 120)).filter(Boolean).slice(0, 30);
    if (!titles.length) return bad('اكتب مهمة وحدة على الأقل');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : todayStr();
    const targets = body.assignee === 'all' ? memberUsers(t).map(u => u.id)
      : [...new Set((Array.isArray(body.assignees) ? body.assignees : [body.assignee]).map(Number))].filter(a => t.members[a]);
    if (!targets.length) return bad('اختر عضو على الأقل');
    news(t, titles.length > 1 ? '🎯 نزلت ' + titles.length + ' مهام جديدة' : '🎯 مهمة جديدة: «' + titles[0] + '»');
    targets.forEach(a => titles.forEach(title => {
      t.tasks.push({ id: nid(), title, desc: clean(body.desc, 400), date, assignee: a, by: me.id, percent: 0 });
    }));
    return ok();
  }
  if ((mm = sub.match(/^tasks\/(\d+)$/))) {
    const id = +mm[1], k = t.tasks.find(x => x.id === id);
    if (!k) return bad('غير موجود', 404);
    if (m === 'PATCH') {
      if (k.assignee !== me.id && !admin) return bad('مو مهمتك', 403);
      const pc = Math.max(0, Math.min(100, Math.round(+body.percent || 0)));
      const old = k.percent;
      k.percent = pc;
      const who = db.users.find(u => u.id === k.assignee);
      const name = who ? who.name : '؟';
      if (pc === 100 && old < 100) news(t, '✅ ' + name + ' أنجز المهمة «' + k.title + '» — 100%');
      else if (pc > old) news(t, '📈 ' + name + ' تقدم في «' + k.title + '» — النسبة ' + pc + '%');
      return ok();
    }
    if (m === 'DELETE') {
      if (!adminOnly()) return;
      t.tasks = t.tasks.filter(x => x.id !== id);
      return ok();
    }
  }
  if (m === 'POST' && sub === 'daily') {
    if (!adminOnly()) return;
    const title = clean(body.title, 120);
    if (!title) return bad('اكتب عنوان التارقت');
    t.daily.push({ id: nid(), title, desc: clean(body.desc, 400) });
    news(t, '🔁 تارقت يومي جديد: «' + title + '»');
    ensureDaily(t);
    return ok();
  }
  if ((mm = sub.match(/^daily\/(\d+)$/)) && m === 'DELETE') {
    if (!adminOnly()) return;
    t.daily = t.daily.filter(x => x.id !== +mm[1]);
    return ok();
  }

  /* الأفكار */
  if (m === 'POST' && sub === 'ideas') {
    const text = clean(body.text, 600);
    if (!text) return bad('اكتب الفكرة');
    t.ideas.push({ id: nid(), text, by: me.id, t: Date.now(), up: [], down: [], status: 'pending' });
    news(t, '💡 ' + me.name + ' اقترح فكرة جديدة');
    return ok();
  }
  if ((mm = sub.match(/^ideas\/(\d+)(?:\/(vote|decide))?$/))) {
    const id = +mm[1], i = t.ideas.find(x => x.id === id);
    if (!i) return bad('غير موجود', 404);
    if (m === 'POST' && mm[2] === 'vote') {
      const key = +body.v === 1 ? 'up' : 'down', other = key === 'up' ? 'down' : 'up';
      i[other] = i[other].filter(x => x !== me.id);
      i[key] = i[key].includes(me.id) ? i[key].filter(x => x !== me.id) : i[key].concat(me.id);
      return ok();
    }
    if (m === 'POST' && mm[2] === 'decide') {
      if (!adminOnly()) return;
      if (!['pending', 'trash', 'ready'].includes(body.status)) return bad('خطأ');
      i.status = body.status;
      if (i.status === 'ready') news(t, '🟢 فكرة صارت جاهزة للتطبيق');
      return ok();
    }
    if (m === 'DELETE' && !mm[2]) {
      if (!adminOnly()) return;
      t.ideas = t.ideas.filter(x => x.id !== id);
      return ok();
    }
  }

  /* الشات */
  if (m === 'POST' && sub === 'chat') {
    const text = clean(body.text, 500);
    if (!text) return bad('الرسالة فاضية');
    t.chat.push({ id: nid(), userId: me.id, text, t: Date.now() });
    t.chat = t.chat.slice(-300);
    return ok();
  }

  return bad('غير موجود', 404);
}

setInterval(() => db.teams.forEach(ensureDaily), 60 * 1000);

/* ---------- الراوتر ---------- */
function route(req, res, p, url, body) {
  const m = req.method;
  const ip = req.socket.remoteAddress || 'x';

  if (m === 'POST' && p === '/api/login') {
    const username = clean(body.username, 40).toLowerCase();
    const key = 'login|' + ip + '|' + username;
    if (limited(key, 10, 6e5)) return send(res, 429, { error: 'محاولات كثيرة، انتظر شوي' });
    const u = db.users.find(x => x.username === username);
    if (!u || !checkPw(body.password || '', u.hash)) {
      hit(key, 6e5);
      return send(res, 400, { error: 'الاسم أو الباسورد غلط' });
    }
    delete hits[key];
    const tk = sign(u.id);
    setAuthCookie(req, res, tk);
    return send(res, 200, { token: tk });
  }

  if (m === 'POST' && p === '/api/signup') {
    if (limited('signup|' + ip, 30, 36e5)) return send(res, 429, { error: 'حاولت كثير، جرب بعد شوي' });
    const username = clean(body.username, 40).toLowerCase();
    const password = String(body.password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return send(res, 400, { error: 'اسم المستخدم: إنجليزي أو أرقام أو _ (من 3 إلى 20)' });
    if (password.length < 4) return send(res, 400, { error: 'الباسورد 4 حروف على الأقل' });
    if (db.users.some(u => u.username === username)) return send(res, 400, { error: 'اسم المستخدم مأخوذ' });
    const avatar = imgOk(body.avatar, MAX_AVATAR), banner = imgOk(body.banner, MAX_BANNER, true);
    if (avatar === false) return send(res, 400, { error: 'الصورة الشخصية غير صالحة أو كبيرة' });
    if (banner === false) return send(res, 400, { error: 'البانر غير صالح أو كبير' });
    const u = {
      id: nid(), username, name: clean(body.name, 40) || username, hash: hashPw(password),
      bio: clean(body.bio, 300), avatar: '', banner: '', imgV: Date.now()
    };
    u.avatar = putImg(u.id, 'avatar', avatar);
    u.banner = putImg(u.id, 'banner', banner);
    db.users.push(u);
    save();
    hit('signup|' + ip, 36e5);
    const tk = sign(u.id);
    setAuthCookie(req, res, tk);
    return send(res, 200, { token: tk });
  }

  if (m === 'POST' && p === '/api/logout') {
    setAuthCookie(req, res, '', 0);
    return send(res, 200, { ok: true });
  }

  /* الدخول: من الهيدر، وإذا ما نفع من الكوكي */
  let tok = (req.headers.authorization || '').slice(7), viaCookie = false;
  let uid = tok ? verify(tok) : null;
  if (!uid) { tok = cookieToken(req); uid = tok ? verify(tok) : null; viaCookie = !!uid; }
  const me = db.users.find(u => u.id === uid);
  if (!me) return send(res, 401, { error: 'سجل دخولك أول' });
  /* حماية من الطلبات الجاية من مواقع ثانية لما نعتمد على الكوكي */
  if (viaCookie && m !== 'GET' && !/application\/json/.test(req.headers['content-type'] || '')) return send(res, 403, { error: 'طلب مرفوض' });
  setAuthCookie(req, res, tok);   /* تجديد المدة مع كل استخدام */
  const bad = (msg, code) => send(res, code || 400, { error: msg });

  if (m === 'GET' && p === '/api/me') {
    return send(res, 200, {
      me: pubUser(me), emojis: EMOJIS, token: sign(me.id),
      teams: db.teams.filter(t => t.members[me.id]).map(t => ({
        id: t.id, name: t.name, emoji: t.emoji, count: Object.keys(t.members).length,
        owner: t.ownerId === me.id, weekStart: t.weekStart, weekEnd: t.weekEnd
      }))
    });
  }

  /* ملف عام لأي مستخدم (للشات العام وغيره) */
  let um;
  if (m === 'GET' && (um = p.match(/^\/api\/users\/(\d+)$/))) {
    const u = db.users.find(x => x.id === +um[1]);
    return u ? send(res, 200, { user: pubUser(u) }) : bad('غير موجود', 404);
  }

  if (m === 'POST' && p === '/api/profile') {
    const name = clean(body.name, 40);
    const a = body.avatar === undefined ? undefined : imgOk(body.avatar, MAX_AVATAR);
    const b = body.banner === undefined ? undefined : imgOk(body.banner, MAX_BANNER, true);
    if (a === false) return bad('الصورة الشخصية غير صالحة أو كبيرة');
    if (b === false) return bad('البانر غير صالح أو كبير');
    if (name) me.name = name;
    if ('bio' in body) me.bio = clean(body.bio, 300);
    if (a !== undefined) me.avatar = putImg(me.id, 'avatar', a);
    if (b !== undefined) me.banner = putImg(me.id, 'banner', b);
    me.imgV = Date.now();
    db.urev++; save();
    return send(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/password') {
    if (!checkPw(body.oldPass || '', me.hash)) return bad('الباسورد القديم غلط');
    if (String(body.newPass || '').length < 4) return bad('الباسورد الجديد قصير');
    me.hash = hashPw(body.newPass);
    save();
    return send(res, 200, { ok: true });
  }

  /* الشات العام: كل مستخدمين الموقع */
  if (p === '/api/gchat') {
    if (m === 'GET') {
      return send(res, 200, { msgs: db.gchat.slice(-100).map(g => {
        const u = db.users.find(x => x.id === g.userId);
        return { id: g.id, text: g.text, t: g.t, userId: g.userId, name: u ? u.name : 'عضو سابق', hasAvatar: !!(u && u.avatar), imgV: u ? u.imgV || 0 : 0 };
      }) });
    }
    if (m === 'POST') {
      const key = 'gchat|' + me.id;
      if (limited(key, 15, 6e4)) return bad('بطّئ شوي، رسائل كثيرة', 429);
      const text = clean(body.text, 300);
      if (!text) return bad('الرسالة فاضية');
      hit(key, 6e4);
      db.gchat.push({ id: nid(), userId: me.id, text, t: Date.now() });
      db.gchat = db.gchat.slice(-500);
      save();
      return send(res, 200, { ok: true });
    }
  }

  /* إنشاء فريق: يبدأ الأسبوع فورًا */
  if (m === 'POST' && p === '/api/teams') {
    const name = clean(body.name, 40);
    if (name.length < 2) return bad('اكتب اسم الفريق (حرفين على الأقل)');
    if (db.teams.filter(t => t.ownerId === me.id).length >= 5) return bad('تقدر تنشئ 5 فرق كحد أقصى');
    const t = newTeam(name, EMOJIS.includes(body.emoji) ? body.emoji : EMOJIS[0], me.id);
    t.members[me.id] = { isAdmin: true, roleId: null };
    news(t, '🚀 ' + me.name + ' أنشأ الفريق وبدأ الأسبوع!');
    db.teams.push(t);
    save();
    return send(res, 200, { id: t.id });
  }
  if (m === 'POST' && p === '/api/teams/join') {
    const key = 'join|' + me.id;
    if (limited(key, 10, 6e5)) return bad('محاولات كثيرة، انتظر شوي', 429);
    const code = clean(body.code, 12).toUpperCase();
    const t = db.teams.find(x => x.code === code);
    if (!t) { hit(key, 6e5); return bad('رمز الفريق غلط'); }
    if (!t.members[me.id]) {
      t.members[me.id] = { isAdmin: false, roleId: null };
      news(t, '👋 ' + me.name + ' انضم للفريق');
      ensureDaily(t);
      t.rev++; save();
    }
    return send(res, 200, { id: t.id });
  }

  const mm = p.match(/^\/api\/t\/(\d+)\/(.+)$/);
  if (mm) {
    const t = db.teams.find(x => x.id === +mm[1]);
    if (!t || !t.members[me.id]) return bad('ما أنت بهذا الفريق', 403);
    return teamRoute(req, res, me, t, mm[2], url, body);
  }
  return bad('غير موجود', 404);
}

function serveImg(res, id, kind) {
  const u = db.users.find(x => x.id === id);
  const mt = u && /^f:(image\/(?:jpeg|png|webp|gif))$/.exec(u[kind] || '');
  let buf = null;
  if (mt) { try { buf = fs.readFileSync(imgFile(id, kind)); } catch (e) {} }
  if (!buf) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {
    'Content-Type': mt[1],
    'Content-Length': buf.length,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(FILES, p)) return serveFile(req, res, ...FILES[p]);
    let im;
    if (req.method === 'GET' && (im = p.match(/^\/img\/(\d+)\/(avatar|banner)$/))) return serveImg(res, +im[1], im[2]);
    if (p.indexOf('/api/') !== 0) { res.writeHead(404); return res.end('not found'); }
    const body = req.method === 'GET' ? {} : await readBody(req);
    route(req, res, p, url, body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'خطأ بالسيرفر' });
  }
});

server.listen(PORT, () => console.log('Team Hub on', PORT));
