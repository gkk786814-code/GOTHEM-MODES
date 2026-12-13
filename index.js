/* index.js — كل جافا سكريبت الموقع */
/* التخزين بالمتصفح (ما يطيح الموقع لو المتصفح مانعه) */
var store = {
  get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};
var token = store.get('token');
var HOME = null, S = null, me = null;
var teamId = +store.get('teamId') || 0;
var tab = store.get('tab') || 'dash';
var panel = 'tasks', picked = {}, openMember = 0, boardMode = 'week';
var viewUser = null, moreOpen = false, lastView = '', lastMsg = 0, newEmoji = '🦇';
var signImg = {}, editImg = {}, GC = null;

function $(s) { return document.querySelector(s); }
function byId(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function today() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }); }
function pct(list) { return list.length ? Math.round(list.reduce(function (a, t) { return a + t.percent; }, 0) / list.length) : 0; }
function findUser(id) { return S.users.find(function (x) { return x.id === id; }); }
function uname(id) { var u = findUser(id); return u ? u.name : 'عضو سابق'; }
function rname(id) { var r = S.roles.find(function (x) { return x.id === id; }); return r ? r.name : 'بدون رول'; }
function bar(p) { return '<div class="bar"><i style="width:' + p + '%"></i><b>' + p + '%</b></div>'; }
function when(t) { return new Date(t).toLocaleString('ar-SA-u-ca-gregory', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }); }
function val(id) { return byId(id).value; }
function clear(ids) { ids.forEach(function (i) { if (byId(i)) byId(i).value = ''; }); }
function maxId(list) { return list.reduce(function (a, x) { return x.id > a ? x.id : a; }, 0); }
function seenKey(k) { return k + 'Seen_' + me.id + '_' + teamId; }
function seen(k) { return +store.get(seenKey(k)) || 0; }

function toast(msg, isBad) {
  var d = document.createElement('div');
  d.textContent = msg; if (isBad) d.className = 'bad';
  byId('toast').appendChild(d);
  setTimeout(function () { d.remove(); }, 3300);
}
function confetti() {
  var colors = ['#e2a64f', '#4f9aa3', '#4fd1a1', '#ffd166', '#ff7384'];
  for (var i = 0; i < 36; i++) {
    var c = document.createElement('i');
    c.className = 'confetti';
    c.style.cssText = 'left:' + Math.random() * 100 + 'vw;background:' + colors[i % 5] + ';--x:' + (Math.random() * 200 - 100) + 'px;animation-duration:' + (1.8 + Math.random() * 1.8) + 's;animation-delay:' + Math.random() * .5 + 's';
    document.body.appendChild(c);
    setTimeout(c.remove.bind(c), 4400);
  }
}

function ownerTag(u) {
  if (!u) return '';
  if (u.primary) return '<span class="tag owner">👑 الليدر</span>';
  if (u.isAdmin) return '<span class="tag owner">⭐ ليدر</span>';
  return '';
}
function img(u, kind) { return '/img/' + u.id + '/' + kind + '?v=' + (u.imgV || 0); }
function av(u, s) {
  var st = 'width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s / 2.2) + 'px';
  if (u && u.hasAvatar) return '<img loading="lazy" decoding="async" class="av" style="' + st + '" src="' + img(u, 'avatar') + '" alt="">';
  return '<span class="av" style="' + st + '">' + esc(((u && u.name) || '?').charAt(0)) + '</span>';
}

/* صورة تفتح ملف صاحبها بالضغط */
function avc(u, s) {
  return '<span class="pv" onclick="event.stopPropagation();showProfile(' + ((u && u.id) || 0) + ')">' + av(u, s) + '</span>';
}

/* تصغير الصورة وقصّها قبل الرفع */
function pickImg(file, w, h) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var s = Math.max(w / im.width, h / im.height);
        var dw = im.width * s, dh = im.height * s;
        var x = c.getContext('2d');
        x.fillStyle = '#161f30'; x.fillRect(0, 0, w, h);
        x.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      im.onerror = rej;
      im.src = fr.result;
    };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}
function readData(file) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () { res(fr.result); };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}
async function pick(target, kind, input, previewId) {
  var f = input.files[0]; if (!f) return;
  var d = kind === 'avatar' ? [160, 160] : [640, 214];
  try {
    if (kind === 'banner' && f.type === 'image/gif') {
      /* GIF نرفعه زي ما هو عشان يبقى يتحرك */
      if (f.size > 4000000) { toast('الـ GIF كبير، الحد الأقصى 4MB', true); input.value = ''; return; }
      target[kind] = await readData(f);
    } else target[kind] = await pickImg(f, d[0], d[1]);
  }
  catch (e) { toast('ما قدرت أفتح الصورة، جرب صورة ثانية', true); return; }
  if (byId(previewId)) byId(previewId).style.backgroundImage = 'url(' + target[kind] + ')';
}

/* ---------- الاتصال بالسيرفر ---------- */
async function api(url, method, body) {
  var r, sent = token, ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 20000);
  try {
    r = await fetch('/api' + url, {
      method: method || 'GET',
      headers: sent ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sent } : { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal
    });
  } catch (e) { clearTimeout(to); toast('ما فيه اتصال بالسيرفر', true); throw e; }
  clearTimeout(to);
  var d = await r.json().catch(function () { return {}; });
  if (r.status === 401 && url !== '/login' && url !== '/signup') { if (sent === token) logout(); throw new Error('401'); }
  if (!r.ok) {
    var err = new Error(d.error || 'صار خطأ'); err.status = r.status;
    if (url !== '/login' && url !== '/signup' && r.status !== 403) toast(err.message, true);
    throw err;
  }
  return d;
}
/* طلب يخص الفريق المفتوح، وبعده تحديث */
async function act(path, method, body) {
  var d = await api('/t/' + teamId + '/' + path, method, body);
  await load();
  return d;
}

async function loadHome() {
  var asked = token;
  var d = await api('/me');
  if (asked !== token || teamId) return;
  if (d.token) { token = d.token; store.set('token', d.token); }
  HOME = d; me = d.me; render();
}
async function load() {
  if (!teamId) return loadHome();
  var id = teamId;
  try {
    var d = await api('/t/' + id + '/state');
    if (id !== teamId) return;
    S = d; me = d.me; render();
  } catch (e) { if (e.status === 403) leftTeam(); else throw e; }
}
var polling = false;
async function poll() {
  if (!token || !teamId || !S || polling || document.hidden) return;
  var id = teamId;
  polling = true;
  try {
    var d = await api('/t/' + id + '/state?rev=' + encodeURIComponent(S.rev));
    if (!d.same && id === teamId && S) {
      var el = document.activeElement;
      /* ما نعيد الرسم وأنت ساحب الشريط */
      if (!(el && el.type === 'range' && el.matches(':active'))) { S = d; me = d.me; render(); }
    }
  } catch (e) { if (e.status === 403) leftTeam(); }
  polling = false;
}
setInterval(poll, 5000);
document.addEventListener('visibilitychange', poll);
function leftTeam() { if (!teamId) return; goHome(); toast('ما عدت بهذا الفريق', true); }

/* ---------- شاشة التحميل: ما نترك الصفحة فاضية أبد ---------- */
function hideBoot() { byId('boot').style.display = 'none'; }
function showBoot(msg, failed) {
  ['loginBox', 'signupBox', 'appBox'].forEach(function (i) { byId(i).style.display = 'none'; });
  byId('boot').style.display = 'block';
  byId('bootmsg').textContent = msg;
  byId('spin').style.display = failed ? 'none' : '';
  byId('bootbtns').innerHTML = failed ? '<button class="b" onclick="retryBoot()">إعادة المحاولة</button> <button class="sm" onclick="logout()">تسجيل خروج</button>' : '';
}
function bootFail() { if (token) showBoot('ما قدرت أتصل بالسيرفر', true); }
function start() {
  if (!token) {
    /* ما فيه توكن بالمتصفح؟ نجرب الكوكي قبل ما نطلب كلمة المرور */
    showBoot('جاري التحميل...');
    return fetch('/api/me', { headers: { 'Content-Type': 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.token) { token = d.token; store.set('token', d.token); start(); } else showAuth('login'); })
      .catch(function () { showAuth('login'); });
  }
  (teamId ? load() : loadHome()).catch(bootFail);
}
function retryBoot() { showBoot('جاري التحميل...'); start(); }
/* حارس: لو صارت الصفحة فاضية لأي سبب نرجّع شاشة */
setInterval(function () {
  var shown = ['loginBox', 'signupBox', 'appBox', 'boot'].some(function (i) { return getComputedStyle(byId(i)).display !== 'none'; });
  if (!shown) { if (token) showBoot('ما قدرت أحمّل الصفحة', true); else showAuth('login'); }
}, 2500);
window.addEventListener('unhandledrejection', function () { setTimeout(function () { if (token && !S && !HOME) bootFail(); }, 0); });

/* ---------- الدخول ---------- */
function showAuth(which) {
  hideBoot();
  byId('appBox').style.display = 'none';
  byId('modal').innerHTML = '';
  byId('loginBox').style.display = which === 'login' ? 'block' : 'none';
  byId('signupBox').style.display = which === 'signup' ? 'block' : 'none';
  if (which === 'login' && !val('lu')) byId('lu').value = store.get('lastUser') || '';
}
function fail(id, msg) {
  var e = byId(id); e.textContent = msg;
  var box = e.closest('.card');
  box.style.animation = 'none'; box.classList.remove('shake'); void box.offsetWidth;
  box.style.animation = ''; box.classList.add('shake');
}
async function doLogin(ev) {
  ev.preventDefault();
  try {
    var d = await api('/login', 'POST', { username: val('lu'), password: val('lp') });
    store.set('lastUser', val('lu').trim().toLowerCase());
    clear(['lp']); byId('lerr').textContent = '';
    enter(d.token);
  } catch (e) { fail('lerr', e.message); }
}
async function doSignup(ev) {
  ev.preventDefault();
  var btn = ev.target.querySelector('button'); btn.disabled = true;
  try {
    var d = await api('/signup', 'POST', {
      name: val('su_name'), username: val('su_user'), password: val('su_pass'), bio: val('su_bio'),
      avatar: signImg.avatar, banner: signImg.banner
    });
    store.set('lastUser', val('su_user').trim().toLowerCase());
    clear(['su_name', 'su_user', 'su_pass', 'su_bio']); byId('serr').textContent = '';
    signImg = {}; byId('sp_avatar').style.backgroundImage = ''; byId('sp_banner').style.backgroundImage = '';
    enter(d.token); confetti(); toast('تم حفظ حسابك ✅');
  } catch (e) { fail('serr', e.message); }
  btn.disabled = false;
}
function enter(t) { token = t; store.set('token', t); goHome(); }
function logout() {
  try { fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }).catch(function () {}); } catch (e) {}
  store.del('token'); store.del('teamId');
  token = null; GC = null; S = HOME = me = null; teamId = 0; moreOpen = false; editImg = {}; lastView = '';
  byId('view').innerHTML = ''; byId('sheet').innerHTML = '';
  showAuth('login');
}

/* ---------- الفرق ---------- */
function goHome() {
  teamId = 0; S = null; moreOpen = false; viewUser = null; editImg = {}; lastView = '';
  store.del('teamId');
  byId('view').innerHTML = '';
  loadHome().catch(bootFail);
}
function openTeam(id) {
  teamId = id; S = null; tab = 'dash'; viewUser = null; panel = 'tasks'; picked = {}; openMember = 0; lastView = ''; lastMsg = 0; editImg = {};
  store.set('teamId', id); store.set('tab', tab);
  byId('view').innerHTML = '';
  window.scrollTo(0, 0);
  return load().catch(function () {});
}
function modal(html) {
  byId('modal').innerHTML = '<div class="modal" onmousedown="if(event.target===this)closeModal()"><div class="box">' + html + '</div></div>';
}
function closeModal() { byId('modal').innerHTML = ''; }

function emojiPicker(current, fn) {
  return '<div class="emojis">' + HOME_EMOJIS.map(function (e) {
    return '<button type="button" class="' + (e === current ? 'on' : '') + '" onclick="' + fn + '(\'' + e + '\',this)">' + e + '</button>';
  }).join('') + '</div>';
}
var HOME_EMOJIS = ['🦇', '🃏', '🚀', '🔥', '⚡', '🛠️', '🎮', '🐺', '🦅', '👑', '💎', '🎯'];
function chooseEmoji(e, btn) {
  newEmoji = e;
  btn.parentNode.querySelectorAll('button').forEach(function (b) { b.classList.remove('on'); });
  btn.classList.add('on');
}
function showCreate() {
  newEmoji = '🦇';
  modal('<div class="bigicon"><span>🦇</span></div><h3 style="text-align:center">إنشاء فريق</h3>' +
    '<p class="muted" style="margin-bottom:10px;text-align:center">أول ما تنشئه يبدأ أسبوع الفريق (7 أيام).</p>' +
    '<form onsubmit="createTeam(event)"><input id="tm_name" placeholder="اسم الفريق" maxlength="40" autofocus>' +
    '<label class="fl">شعار الفريق</label>' + emojiPicker(newEmoji, 'chooseEmoji') +
    '<div class="err" id="terr"></div><button class="b w">أنشئ وابدأ الأسبوع</button></form>' +
    '<button class="sm" style="margin-top:10px" onclick="closeModal()">إلغاء</button>');
}
async function createTeam(ev) {
  ev.preventDefault();
  if (val('tm_name').trim().length < 2) { byId('terr').textContent = 'اكتب اسم الفريق (حرفين على الأقل)'; return; }
  var btn = ev.target.querySelector('button.b'); btn.disabled = true;
  try {
    var d = await api('/teams', 'POST', { name: val('tm_name'), emoji: newEmoji });
    closeModal();
    await openTeam(d.id);
    confetti(); showInvite();
  } catch (e) { btn.disabled = false; }
}
function showJoin() {
  modal('<div class="bigicon"><span>🔑</span></div><h3 style="text-align:center">دخول فريق</h3>' +
    '<p class="muted" style="margin-bottom:10px;text-align:center">اكتب الرمز اللي عطاك إياه صاحب الفريق.</p>' +
    '<form onsubmit="joinTeam(event)"><input id="jn_code" maxlength="6" autocomplete="off" autocapitalize="characters" autofocus>' +
    '<button class="b w">ادخل الفريق</button></form>' +
    '<button class="sm" style="margin-top:10px" onclick="closeModal()">إلغاء</button>');
}
async function joinTeam(ev) {
  ev.preventDefault();
  try {
    var d = await api('/teams/join', 'POST', { code: val('jn_code').trim() });
    closeModal();
    await openTeam(d.id);
    confetti(); toast('حياك في الفريق 👋');
  } catch (e) {}
}
function showInvite() {
  if (!S) return;
  modal('<h3 style="text-align:center">ادعُ فريقك 🎉</h3><p class="muted" style="text-align:center">عطهم هذا الرمز، ويحطونه في «دخول فريق».</p>' +
    '<div class="code">' + esc(S.team.code) + '</div>' +
    '<button class="b w" onclick="copyCode()">انسخ الرمز</button>' +
    '<button class="sm" style="margin-top:10px" onclick="closeModal()">تمام</button>');
}
function copyCode() {
  var c = S.team.code;
  if (navigator.clipboard) navigator.clipboard.writeText(c).then(function () { toast('تم نسخ الرمز'); }, function () { toast('الرمز: ' + c); });
  else toast('الرمز: ' + c);
}

/* ---------- القوائم والرسم ---------- */
var TABS = [['dash', '🏠', 'الرئيسية'], ['mine', '🎯', 'مهامي'], ['members', '🏆', 'الأعضاء'], ['ideas', '💡', 'الأفكار'],
  ['chat', '🆘', 'المساعدة'], ['general', '🌍', 'الشات العام'], ['news', '📰', 'الأخبار'], ['profile', '👤', 'ملفي'], ['roles', '🧩', 'الرولات']];
var PANEL = ['panel', '⚙️', 'لوحة التحكم'];   /* تطلع لليدر فقط */

function badges() {
  return {
    chat: S.chat.filter(function (m) { return m.id > seen('chat') && m.userId !== me.id; }).length,
    news: S.news.filter(function (n) { return n.id > seen('news'); }).length,
    ideas: S.ideas.filter(function (i) { return i.status === 'pending' && i.by !== me.id && i.up.indexOf(me.id) < 0 && i.down.indexOf(me.id) < 0; }).length
  };
}
function bd(n) { return n ? '<span class="bd">' + (n > 99 ? '99+' : n) + '</span>' : ''; }
function renderNav() {
  if (!S) { byId('nav').innerHTML = ''; byId('nav').style.display = 'none'; byId('bnav').innerHTML = ''; byId('bnav').classList.remove('show'); byId('sheet').innerHTML = ''; return; }
  byId('nav').style.display = ''; byId('bnav').classList.add('show');
  var tabs = me.isAdmin ? TABS.concat([PANEL]) : TABS;
  var quick = ['dash', 'mine', 'members', me.isAdmin ? 'panel' : 'chat'];
  var b = badges();
  function btn(t, icClass) {
    return '<button class="' + (tab === t[0] ? 'on' : '') + '" onclick="setTab(\'' + t[0] + '\')"><span class="' + icClass + '">' + t[1] + '</span>' + t[2] + bd(b[t[0]]) + '</button>';
  }
  byId('nav').innerHTML = tabs.map(function (t) { return btn(t, ''); }).join('');
  var main = tabs.filter(function (t) { return quick.indexOf(t[0]) >= 0; });
  var rest = tabs.filter(function (t) { return quick.indexOf(t[0]) < 0; });
  var restBadge = rest.reduce(function (a, t) { return a + (b[t[0]] || 0); }, 0);
  var inRest = rest.some(function (t) { return t[0] === tab; });
  byId('bnav').innerHTML = main.map(function (t) { return btn(t, 'ic'); }).join('') +
    '<button class="' + (inRest || moreOpen ? 'on' : '') + '" onclick="toggleMore()"><span class="ic">☰</span>المزيد' + bd(restBadge) + '</button>';
  byId('sheet').innerHTML = moreOpen ? '<div class="sheet" onclick="toggleMore()"><div class="sp" onclick="event.stopPropagation()"><h3>القائمة</h3><div class="g">' +
    rest.map(function (t) { return btn(t, ''); }).join('') + '</div></div></div>' : '';
}

function render() {
  if (!me || (teamId && !S) || (!teamId && !HOME)) return;
  byId('loginBox').style.display = 'none';
  byId('signupBox').style.display = 'none';
  byId('appBox').style.display = 'block';
  hideBoot();

  if (S) {
    if ((tab === 'panel' && !me.isAdmin) || !VIEWS[tab]) tab = 'dash';
    ['chat', 'news'].forEach(function (k) {
      if (store.get(seenKey(k)) === null || tab === k) store.set(seenKey(k), maxId(S[k]));
    });
  }
  byId('head').innerHTML = S ?
    '<button class="sm" onclick="goHome()">→ فرقي</button><h1><span class="logo">' + S.team.emoji + '</span> ' + esc(S.team.name) + '</h1>' +
    '<span class="sp1"></span>' + avc(me, 30) + '<button class="sm" onclick="logout()">خروج</button>' :
    '<h1><span class="logo">🦇</span> جوثم</h1><span class="sp1"></span><button class="sm" onclick="showMe()">' + esc(me.name) + ' ⚙️</button><button class="sm" onclick="logout()">خروج</button>';

  /* نحفظ اللي كتبه المستخدم قبل إعادة الرسم */
  var view = byId('view'), key = S ? teamId + '/' + tab + '/' + (viewUser || '') + (tab === 'panel' ? panel : '') : 'home';
  var fresh = key !== lastView;
  var keep = {}, active = document.activeElement, focus = active && view.contains(active) && active.id;
  if (!fresh) view.querySelectorAll('input[id],textarea[id],select[id]').forEach(function (e) {
    var changed = e.tagName === 'SELECT' || e.value !== e.defaultValue;
    if (e.type !== 'range' && e.type !== 'file' && e.id !== 'pu' && changed) keep[e.id] = e.value;
  });
  var old = byId('msgs'), stick = !old || old.scrollHeight - old.scrollTop - old.clientHeight < 60, pos = old ? old.scrollTop : 0;

  renderNav();
  view.className = fresh ? 'enter' : '';
  try { view.innerHTML = S ? VIEWS[tab]() : homeView(); }
  catch (e) {
    console.error(e);
    view.innerHTML = '<div class="card"><h3>صار خطأ بالعرض</h3><p class="muted">' + esc(e.message) + '</p><button class="b" onclick="tab=\'dash\';lastView=\'\';render()">الرئيسية</button></div>';
  }
  lastView = key;

  Object.keys(keep).forEach(function (k) { if (byId(k)) byId(k).value = keep[k]; });
  if (focus && byId(focus)) byId(focus).focus({ preventScroll: true });
  var m = byId('msgs');
  if (m) m.scrollTop = fresh || stick ? m.scrollHeight : pos;
  if (S && tab === 'chat') lastMsg = maxId(S.chat);
  tick();
}
function setTxt(el, v) { v = String(v); if (el.dataset.v !== v) { el.dataset.v = v; el.textContent = v; } }
/* العد التنازلي */
function tick() {
  var el = byId('cd'); if (!el || !S || document.hidden) return;
  var now = Date.now(), t = S.team, left = t.weekEnd - now, total = t.weekEnd - t.weekStart;
  var done = Math.min(1, Math.max(0, (now - t.weekStart) / total));
  var days = Math.max(1, Math.ceil(total / 864e5)), day = Math.min(days, Math.floor((now - t.weekStart) / 864e5) + 1);
  byId('ringfg').style.strokeDashoffset = 326.7 * (1 - done);
  setTxt(byId('daynum'), left > 0 ? day : '🏆');
  byId('daylbl').textContent = left > 0 ? 'اليوم من ' + days : 'خلص الأسبوع';
  var s = Math.max(0, Math.floor(left / 1000));
  var parts = [['يوم', Math.floor(s / 86400)], ['ساعة', Math.floor(s % 86400 / 3600)], ['دقيقة', Math.floor(s % 3600 / 60)], ['ثانية', s % 60]];
  if (!el.children.length) el.innerHTML = parts.map(function (x) { return '<div><b></b><span>' + x[0] + '</span></div>'; }).join('');
  parts.forEach(function (x, i) {
    var b = el.children[i].firstChild;
    if (b.textContent !== String(x[1])) {
      b.textContent = x[1];
      b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip');
    }
  });
  var cells = '';
  for (var i = 1; i <= Math.min(days, 7); i++) cells += '<div class="' + (left <= 0 || i < day ? 'past' : i === day ? 'now' : '') + '">' + (left <= 0 || i < day ? '✓' : i) + '</div>';
  var dEl = byId('days'); if (dEl.dataset.c !== cells) { dEl.dataset.c = cells; dEl.innerHTML = cells; }
}
setInterval(tick, 1000);


/* ---------- الصفحات ولوحة التحكم ---------- */
function newsItem(n) { return '<div class="news">' + esc(n.text) + ' <span class="muted">· ' + when(n.t) + '</span></div>'; }
/* سطر مهمة: مربع يضغط عليه العضو لما يخلصها */
function taskRow(t) {
  var mineT = t.assignee === me.id, can = mineT || me.isAdmin, done = t.percent === 100;
  var giver = t.by && t.by !== t.assignee && findUser(t.by);
  return '<div class="trow ' + (done ? 'done' : '') + '">' +
    (can ? '<button class="chk ' + (done ? 'on' : '') + '" onclick="toggleTask(' + t.id + ')" aria-label="تم">' + (done ? '✓' : '') + '</button>'
      : '<span class="chk dis">' + (done ? '✓' : '') + '</span>') +
    (mineT ? '' : avc(findUser(t.assignee) || { id: t.assignee }, 32)) +
    '<div class="grow"><b>' + esc(t.title) + '</b>' + (t.tpl ? ' <span class="tag">🔁 يومي</span>' : '') + (t.self ? ' <span class="tag">✋ سجّلها بنفسه</span>' : '') +
    (t.desc ? '<div class="muted">' + esc(t.desc) + '</div>' : '') +
    '<span class="muted">' + (mineT ? '' : esc(uname(t.assignee)) + ' · ') + t.date + '</span>' +
    (giver ? ' <span class="who muted">· من ' + avc(giver, 20) + esc(giver.name) + '</span>' : '') + '</div>' +
    (me.isAdmin ? '<button class="sm danger" onclick="delTask(' + t.id + ')">حذف</button>' : '') + '</div>';
}
function toggleTask(id) {
  var k = S.tasks.find(function (x) { return x.id === id; });
  if (k) setPct(id, k.percent === 100 ? 0 : 100);
}
/* إحصائيات كل عضو: كم مهمة خلص، ونسبة إنجازه */
function ranking(weekOnly) {
  var from = weekOnly ? new Date(S.team.weekStart).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }) : '';
  return S.users.map(function (u) {
    var ts = S.tasks.filter(function (t) { return t.assignee === u.id && t.date >= from; });
    return { u: u, n: ts.length, done: ts.filter(function (t) { return t.percent === 100; }).length, p: pct(ts) };
  }).sort(function (a, b) { return b.done - a.done || b.p - a.p; });
}
function champs(list) {
  function card(cup, title, key, text) {
    var best = Math.max.apply(null, list.map(function (x) { return x[key]; }));
    var win = best > 0 ? list.filter(function (x) { return x[key] === best; }) : [];
    return '<div class="champ"><div class="cup">' + cup + '</div><span class="muted">' + title + '</span>' +
      (win.length ? '<div>' + avc(win[0].u, 46) + '</div><b>' + win.map(function (x) { return esc(x.u.name); }).join('، ') + '</b><span class="tag">' + text(best) + '</span>' :
        '<b>لسا ما فيه</b>') + '</div>';
  }
  return '<div class="champs">' + card('🏆', 'أكثر واحد خلص مهام', 'done', function (n) { return n + ' مهمة'; }) +
    card('💯', 'أعلى نسبة إنجاز', 'p', function (n) { return n + '%'; }) + '</div>';
}
function setBoard(m) { boardMode = m; render(); }
function setPanel(p) { panel = p; render(); }
function togglePick(id) { if (!id) picked = {}; else if (picked[id]) delete picked[id]; else picked[id] = 1; render(); }
function toggleMember(id) { openMember = openMember === id ? 0 : id; render(); }

function weekCard() {
  return '<div class="card"><h3>⏳ أسبوع الفريق</h3><div class="week">' +
    '<div class="ring"><svg viewBox="0 0 120 120"><defs><linearGradient id="grad"><stop offset="0" stop-color="#e2a64f"/><stop offset="1" stop-color="#4f9aa3"/></linearGradient></defs>' +
    '<circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" id="ringfg" cx="60" cy="60" r="52" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg>' +
    '<div><b id="daynum"></b><span class="muted" id="daylbl"></span></div></div>' +
    '<div class="wk"><div id="cd" class="cd"></div><div class="days" id="days"></div></div></div>' +
    '<div id="weekEnd"></div></div>';
}
function profileForm(u) {
  return '<div class="card"><h3>✏️ تعديل ملفي</h3>' +
    '<div class="prev-ban" id="prev_banner" style="' + (editImg.banner ? 'background-image:url(' + editImg.banner + ')' : u.hasBanner ? 'background-image:url(' + img(u, 'banner') + ')' : '') + '"></div>' +
    '<div class="prev-av" id="prev_avatar" style="' + (editImg.avatar ? 'background-image:url(' + editImg.avatar + ')' : u.hasAvatar ? 'background-image:url(' + img(u, 'avatar') + ')' : '') + '"></div>' +
    '<label class="fl">البانر (يدعم GIF متحرك حتى 4MB)</label><input type="file" accept="image/*" onchange="pick(editImg,\'banner\',this,\'prev_banner\')">' +
    '<label class="fl">الصورة الشخصية</label><input type="file" accept="image/*" onchange="pick(editImg,\'avatar\',this,\'prev_avatar\')">' +
    '<input id="pf_name" value="' + esc(u.name) + '" placeholder="الاسم الظاهر" maxlength="40">' +
    '<textarea id="pf_bio" placeholder="البايو" maxlength="300">' + esc(u.bio || '') + '</textarea>' +
    '<button class="b" onclick="saveProfile()">حفظ</button></div>' +
    '<div class="card"><h3>🔑 تغيير الباسورد</h3>' +
    '<input id="pw_old" type="password" placeholder="الباسورد الحالي">' +
    '<input id="pw_new" type="password" placeholder="الباسورد الجديد">' +
    '<button class="b" onclick="changePass()">غيّر</button></div>';
}

function homeView() {
  var teams = HOME.teams;
  return '<div class="welcome"><img class="vbg" data-gif="/gotham_1.gif?v=1" style="background:url(/gotham_1.jpg) center/cover" alt="" decoding="async" aria-hidden="true"><div class="rocket">🦇</div><h2>هلا ' + esc(me.name) + '، وش ناوي تسوي؟</h2>' +
    '<p class="muted">أنشئ فريقك أو ادخل فريق موجود</p></div>' +
    '<div class="choices">' +
    '<button class="choice" onclick="showCreate()"><span class="ic">✨</span><b>إنشاء فريق</b><span class="muted">سوّ فريقك ويبدأ أسبوعكم على طول</span></button>' +
    '<button class="choice" onclick="showJoin()"><span class="ic">🤝</span><b>دخول فريق</b><span class="muted">عندك رمز؟ ادخل مع ربعك</span></button></div>' +
    (teams.length ? '<div><h3>فرقي</h3><div class="teams">' + teams.map(function (t) {
      var left = Math.ceil((t.weekEnd - Date.now()) / 864e5);
      return '<button class="team" onclick="openTeam(' + t.id + ')"><span class="em">' + t.emoji + '</span><span class="grow"><b>' + esc(t.name) + (t.owner ? ' 👑' : '') + '</b>' +
        '<span class="muted">' + t.count + ' أعضاء · ' + (left > 0 ? 'باقي ' + left + ' يوم' : 'خلص الأسبوع') + '</span></span><span>‹</span></button>';
    }).join('') + '</div></div>' : '');
}

function dayBefore(s) { var d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }
/* الأوسمة والإنجازات */
function achievements(ts) {
  var done = ts.filter(function (t) { return t.percent === 100; }), days = {}, streak = 0, c = today();
  done.forEach(function (t) { days[t.date] = 1; });
  if (!days[c]) c = dayBefore(c);
  while (days[c]) { streak++; c = dayBefore(c); }
  var n = done.length;
  var list = [
    ['🌱', 'أول إنجاز', n >= 1], ['🔥', '5 مهام', n >= 5], ['🏅', '10 مهام', n >= 10], ['💎', '25 مهمة', n >= 25],
    ['👑', '50 مهمة', n >= 50], ['📅', 'يومين ورا بعض', streak >= 2], ['⚡', '5 أيام ورا بعض', streak >= 5],
    ['💯', 'كل مهامه 100%', ts.length >= 3 && n === ts.length]
  ];
  return { streak: streak, earned: list.filter(function (b) { return b[2]; }), html: '<div class="badges">' + list.map(function (b) {
    return '<div class="badge ' + (b[2] ? 'on' : '') + '" title="' + b[1] + '"><span>' + b[0] + '</span><small>' + b[1] + '</small></div>';
  }).join('') + '</div>' };
}
function reportDone() {
  var t = val('dn_title').trim(); if (!t) return toast('اكتب وش اللي خلصته', true);
  api('/t/' + teamId + '/done', 'POST', { title: t }).then(function () {
    clear(['dn_title']); confetti(); toast('انحسبت لك ✅'); return load();
  }).catch(function () {});
}

/* الشات العام: كل مستخدمين الموقع */
function loadG() {
  return api('/gchat').then(function (d) {
    var a = GC, b = d.msgs;
    var changed = !a || a.length !== b.length || (b.length && a[a.length - 1].id !== b[b.length - 1].id);
    GC = b;
    if (changed && S && tab === 'general') render();
  }).catch(function () {});
}
setInterval(function () { if (token && S && tab === 'general' && !document.hidden) loadG(); }, 4000);
async function sendG() {
  var text = val('g_text'); if (!text.trim()) return;
  byId('g_text').value = '';
  try { await api('/gchat', 'POST', { text: text }); await loadG(); }
  catch (e) { if (byId('g_text')) byId('g_text').value = text; }
}

var VIEWS = {

  dash: function () {
    var p = pct(S.tasks), done = S.tasks.filter(function (t) { return t.percent === 100; }).length;
    var left = S.tasks.filter(function (t) { return t.assignee === me.id && t.percent < 100; }).length;
    return '<div class="card hero">' + avc(me, 56) + '<div><h2>أهلًا ' + esc(me.name) + ' <span class="wave">👋</span></h2><span class="tag">' + esc(rname(me.roleId)) + '</span> ' + ownerTag(me) + '</div></div>' +
      '<div class="card invite"><span>🎯 ' + (left ? 'باقي عليك <b>' + left + '</b> مهمة' : 'ما عليك مهام 👌') + '</span><button class="sm on" onclick="setTab(\'mine\')">افتح مهامي</button></div>' +
      weekCard() +
      '<div class="card"><h3>🌟 أبطال الأسبوع</h3>' + champs(ranking(true)) + '</div>' +
      '<div class="card big"><h3>📊 تقدم الفريق كله</h3>' + bar(p) + '<p class="muted">خلصت ' + done + ' من ' + S.tasks.length + ' مهمة</p></div>' +
      '<div class="card invite"><span>🔑 رمز الدعوة: <code>' + esc(S.team.code) + '</code></span><button class="sm" onclick="copyCode()">نسخ</button></div>' +
      '<div class="card"><h3>📰 آخر الأخبار</h3>' + (S.news.slice(-4).reverse().map(newsItem).join('') || '<p class="muted">ما فيه أخبار للحين.</p>') + '</div>';
  },

  mine: function () {
    var ts = S.tasks.filter(function (t) { return t.assignee === me.id; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    var open = ts.filter(function (t) { return t.percent < 100; }), done = ts.filter(function (t) { return t.percent === 100; });
    return '<div class="card"><h3>🎯 مهامي</h3><div class="stats"><div><b>' + open.length + '</b><span class="muted">باقية</span></div><div><b>' + done.length +
      '</b><span class="muted">خلصتها</span></div><div><b>' + pct(ts) + '%</b><span class="muted">إنجازي</span></div></div>' + bar(pct(ts)) +
      '<p class="muted">لما تخلص المهمة اضغط على المربع ✓ عشان تنحسب لك.</p></div>' +
      '<div class="card"><h3>📌 المطلوب منك</h3>' + (open.map(taskRow).join('') || '<p class="muted">ما عليك شي الحين 🎉</p>') + '</div>' +
      (done.length ? '<div class="card"><h3>✅ المنجزة</h3>' + done.slice(0, 30).map(taskRow).join('') + '</div>' : '') +
      '<div class="card"><h3>🏁 خلصت شي مو مكتوب؟ سجّله</h3><p class="muted" style="margin-bottom:8px">لو المهمة موجودة عندك تنكمّل، ولو مو موجودة تنضاف وتنحسب لك.</p>' +
      '<input id="dn_title" maxlength="120" placeholder="وش اللي خلصته؟" onkeydown="if(event.key===\'Enter\')reportDone()"><button class="b" onclick="reportDone()">سجّل الإنجاز</button></div>';
  },

  members: function () {
    var list = ranking(boardMode === 'week'), medals = ['🥇', '🥈', '🥉'];
    return '<div class="tabs2"><button class="' + (boardMode === 'week' ? 'on' : '') + '" onclick="setBoard(\'week\')">هذا الأسبوع</button>' +
      '<button class="' + (boardMode === 'all' ? 'on' : '') + '" onclick="setBoard(\'all\')">كل الوقت</button></div>' +
      '<div class="card">' + champs(list) + '</div>' +
      '<div class="card"><h3>👥 الأعضاء (' + list.length + ')</h3>' + list.map(function (x, i) {
        return '<div class="member" onclick="openProfile(' + x.u.id + ')"><span class="rank">' + (x.done && medals[i] ? medals[i] : i + 1) + '</span>' + avc(x.u, 40) +
          '<div class="grow"><b>' + esc(x.u.name) + '</b> ' + ownerTag(x.u) + bar(x.p) + '<span class="muted">خلص ' + x.done + ' من ' + x.n + ' مهمة</span></div></div>';
      }).join('') + '</div>';
  },

  ideas: function () {
    var label = { pending: ['⏳ قيد التصويت', 'st-pending'], ready: ['🟢 جاهزة للتطبيق', 'st-ready'], trash: ['🗑️ قمامة', 'st-trash'] };
    return '<div class="card"><h3>💡 اكتب فكرتك</h3><textarea id="idea_text" placeholder="وش فكرتك؟"></textarea><button class="b" onclick="addIdea()">أرسل الفكرة</button></div>' +
      (S.ideas.slice().reverse().map(function (i) {
        return '<div class="card"><div class="row"><span class="' + label[i.status][1] + '">' + label[i.status][0] + '</span><span class="muted">' + esc(uname(i.by)) + ' · ' + when(i.t) + '</span></div>' +
          '<p style="margin:8px 0;word-break:break-word">' + esc(i.text) + '</p>' +
          '<button class="sm ' + (i.up.indexOf(me.id) >= 0 ? 'on' : '') + '" onclick="vote(' + i.id + ',1)">👍 ' + i.up.length + '</button>' +
          '<button class="sm ' + (i.down.indexOf(me.id) >= 0 ? 'on' : '') + '" onclick="vote(' + i.id + ',-1)">👎 ' + i.down.length + '</button>' +
          (me.isAdmin ? '<button class="sm" onclick="decide(' + i.id + ',\'ready\')">جاهزة</button><button class="sm" onclick="decide(' + i.id + ',\'trash\')">قمامة</button>' +
            '<button class="sm" onclick="decide(' + i.id + ',\'pending\')">رجّعها للتصويت</button><button class="sm danger" onclick="delIdea(' + i.id + ')">حذف</button>' : '') + '</div>';
      }).join('') || '<p class="muted">ما فيه أفكار للحين، كن أول واحد.</p>');
  },

  chat: function () {
    return '<div class="card"><h3>🆘 شات المساعدة</h3><p class="muted" style="margin-bottom:8px">اكتب سؤالك والفريق يرد عليك.</p><div class="msgs" id="msgs">' +
      (S.chat.map(function (m) {
        return '<div class="msg ' + (m.userId === me.id ? 'me ' : '') + (lastMsg && m.id > lastMsg ? 'fresh' : '') + '">' +
          avc(findUser(m.userId) || { id: m.userId }, 30) +
          '<div class="mb"><small>' + esc(uname(m.userId)) + ' · ' + when(m.t) + '</small>' + esc(m.text) + '</div></div>';
      }).join('') || '<p class="muted">ما فيه رسائل.</p>') + '</div>' +
      '<input id="chat_text" placeholder="اكتب رسالتك..." maxlength="500" onkeydown="if(event.key===\'Enter\')sendChat()"><button class="b" onclick="sendChat()">إرسال</button></div>';
  },

  general: function () {
    if (!GC) { loadG(); return '<div class="card"><h3>🌍 الشات العام</h3><p class="muted">جاري التحميل...</p></div>'; }
    return '<div class="card"><h3>🌍 الشات العام</h3><p class="muted" style="margin-bottom:8px">شات مفتوح لكل مستخدمين الموقع، مو بس فريقك.</p><div class="msgs" id="msgs">' +
      (GC.map(function (m) {
        return '<div class="msg ' + (m.userId === me.id ? 'me' : '') + '">' + avc({ id: m.userId, name: m.name, hasAvatar: m.hasAvatar, imgV: m.imgV }, 30) +
          '<div class="mb"><small>' + esc(m.name) + ' · ' + when(m.t) + '</small>' + esc(m.text) + '</div></div>';
      }).join('') || '<p class="muted">ما فيه رسائل، ابدأ أنت.</p>') + '</div>' +
      '<input id="g_text" placeholder="اكتب للجميع..." maxlength="300" onkeydown="if(event.key===\'Enter\')sendG()"><button class="b" onclick="sendG()">إرسال</button></div>';
  },

  news: function () {
    return '<div class="card"><h3>📰 الأخبار</h3>' + (S.news.slice().reverse().map(newsItem).join('') || '<p class="muted">ما فيه أخبار للحين.</p>') + '</div>';
  },

  profile: function () {
    var u = findUser(viewUser || me.id) || me;
    var ts = S.tasks.filter(function (t) { return t.assignee === u.id; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
    var log = S.news.filter(function (n) { return n.text.indexOf(' ' + u.name + ' ') >= 0 && /أنجز|تقدم/.test(n.text); }).slice().reverse();
    var wf = new Date(S.team.weekStart).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
    var wk = ts.filter(function (t) { return t.date >= wf; }), ac = achievements(ts);
    return '<div class="card"><select id="pu" onchange="setViewUser(this.value)" style="margin:0">' +
      S.users.map(function (x) { return '<option value="' + x.id + '"' + (x.id === u.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="card"><div class="ban"' + (u.hasBanner ? ' style="background-image:url(' + img(u, 'banner') + ')"' : '') + '></div><div class="pav">' + av(u, 88) + '</div>' +
      '<h3 style="margin-top:6px">' + esc(u.name) + ' <span class="tag">' + esc(rname(u.roleId)) + '</span> ' + ownerTag(u) + '</h3>' +
      '<p class="muted">@' + esc(u.username) + '</p>' + (u.bio ? '<p class="bio">' + esc(u.bio) + '</p>' : '') + '</div>' +
      '<div class="card"><h3>📈 التقدم</h3><div class="stats" style="grid-template-columns:repeat(2,1fr)"><div><b>' + ts.length + '</b><span class="muted">مهمة</span></div><div><b>' +
      ts.filter(function (t) { return t.percent === 100; }).length + '</b><span class="muted">منجزة</span></div><div><b>' + ac.streak + '🔥</b><span class="muted">أيام ورا بعض</span></div><div><b>' + wk.length +
      '</b><span class="muted">مهام الأسبوع</span></div></div>' +
      '<span class="muted">الإنجاز الكلي</span>' + bar(pct(ts)) + '<span class="muted">إنجاز هذا الأسبوع</span>' + bar(pct(wk)) + '</div>' +
      '<div class="card"><h3>🏅 الإنجازات</h3>' + ac.html + '</div>' +
      (u.id === me.id ? profileForm(u) : '') +
      '<div class="card"><h3>ملف الإنجاز</h3>' + (ts.map(function (t) { return '<div class="news"><div class="row"><span>' + esc(t.title) + (t.tpl ? ' 🔁' : '') + (t.self ? ' ✋' : '') + '</span><span class="tag">' + t.date + '</span></div>' + bar(t.percent) + '</div>'; }).join('') || '<p class="muted">ما فيه مهام.</p>') + '</div>' +
      '<div class="card"><h3>سجل التقدم</h3>' + (log.map(newsItem).join('') || '<p class="muted">ما فيه شي للحين.</p>') + '</div>' +
      (u.id === me.id && !me.primary ? '<div class="card"><button class="sm danger" onclick="leaveTeam()">🚪 مغادرة الفريق</button></div>' : '');
  },

  roles: function () {
    return (me.isAdmin ? '<div class="card"><h3>➕ رول جديد</h3><input id="r_name" placeholder="اسم الرول (مثال: مبرمج، مصمم)"><textarea id="r_duties" placeholder="المسؤوليات"></textarea>' +
      '<textarea id="r_tasks" placeholder="المهام"></textarea><button class="b" onclick="addRole()">أضف الرول</button></div>' : '') +
      (S.roles.map(function (r) {
        var members = S.users.filter(function (u) { return u.roleId === r.id; }).map(function (u) { return esc(u.name); }).join('، ') || 'ما فيه أعضاء';
        return '<div class="card"><div class="row"><h3>' + esc(r.name) + '</h3><span class="muted">' + members + '</span></div>' +
          '<p><b>المسؤوليات:</b> ' + (esc(r.duties) || '—') + '</p><p><b>المهام:</b> ' + (esc(r.tasks) || '—') + '</p>' +
          (me.isAdmin ? '<button class="sm" onclick="editRole(' + r.id + ')">تعديل</button><button class="sm danger" onclick="delRole(' + r.id + ')">حذف</button>' : '') + '</div>';
      }).join('') || '<p class="muted">ما فيه رولات للحين.</p>');
  },


  /* لوحة التحكم: لليدر فقط */
  panel: function () {
    var head = '<div class="tabs2">' + [['tasks', '🎯 المهام'], ['people', '👥 الأعضاء'], ['team', '🛠️ الفريق']].map(function (x) {
      return '<button class="' + (panel === x[0] ? 'on' : '') + '" onclick="setPanel(\'' + x[0] + '\')">' + x[1] + '</button>';
    }).join('') + '</div>';

    if (panel === 'tasks') {
      var ids = Object.keys(picked).filter(findById);
      return head + '<div class="card"><h3>➕ إعطاء مهام لعضو</h3><label class="fl">1) اختر العضو (أو أكثر)</label><div class="chips">' +
        '<button class="sm ' + (ids.length ? '' : 'on') + '" onclick="togglePick(0)">الكل</button>' +
        S.users.map(function (u) { return '<button class="sm ' + (picked[u.id] ? 'on' : '') + '" onclick="togglePick(' + u.id + ')">' + av(u, 20) + ' ' + (picked[u.id] ? '✓ ' : '') + esc(u.name) + '</button>'; }).join('') +
        '</div><label class="fl">2) اكتب مهامه، كل مهمة في سطر</label><textarea id="nt_list" rows="5" placeholder="مثال:&#10;صمم الشعار&#10;اكتب النص&#10;راجع الأخطاء"></textarea>' +
        '<label class="fl">3) التاريخ</label><input id="nt_date" type="date" value="' + today() + '">' +
        '<p class="muted" style="margin-bottom:8px">نسبة إنجازه تنحسب من عدد المهام (مثلًا 5 مهام وخلص وحدة = 20%).</p>' +
        '<button class="b" onclick="addTask()">أرسل المهام</button></div>' +
        '<div class="card"><h3>🔁 تارقت يومي</h3><p class="muted" style="margin-bottom:8px">ينزل لكل عضو كل يوم.</p>' +
        '<input id="dl_title" placeholder="عنوان التارقت اليومي"><textarea id="dl_desc" placeholder="تفاصيل (اختياري)"></textarea><button class="b" onclick="addDaily()">أضف</button>' +
        S.daily.map(function (d) { return '<div class="news"><div class="row"><span>🔁 <b>' + esc(d.title) + '</b></span><button class="sm danger" onclick="delDaily(' + d.id + ')">إيقاف</button></div></div>'; }).join('') + '</div>' +
        '<div class="card"><h3>📋 مهام الأعضاء</h3><p class="muted">اضغط على العضو تشوف مهامه.</p>' + ranking(false).map(function (x) {
          var open = openMember === x.u.id;
          var ts = open ? S.tasks.filter(function (t) { return t.assignee === x.u.id; }).sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 30) : [];
          return '<div class="member" onclick="toggleMember(' + x.u.id + ')">' + avc(x.u, 34) + '<div class="grow"><b>' + esc(x.u.name) + '</b> <span class="muted">' + x.done + '/' + x.n + '</span>' + bar(x.p) + '</div><span>' + (open ? '▲' : '▼') + '</span></div>' +
            (open ? ts.map(taskRow).join('') || '<p class="muted">ما عنده مهام.</p>' : '');
        }).join('') + '</div>';
    }

    if (panel === 'people') {
      return head + '<div class="card"><h3>👥 الليدرز والأعضاء</h3>' +
        (me.primary ? '<p class="muted">تقدر تخلي أي عدد من الأعضاء ليدر معك.</p>' : '') +
        S.users.map(function (u) {
          var opts = '<option value="">بدون رول</option>' + S.roles.map(function (r) { return '<option value="' + r.id + '"' + (u.roleId === r.id ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('');
          var canDel = u.id !== me.id && !u.primary && (!u.isAdmin || me.primary);
          return '<div class="news"><div class="row"><span>' + av(u, 30) + ' <b>' + esc(u.name) + '</b> <span class="muted">@' + esc(u.username) + '</span> ' + ownerTag(u) + '</span></div>' +
            '<div class="row" style="justify-content:flex-start;margin-top:6px"><select style="width:auto;margin:0" onchange="setUserRole(' + u.id + ',this.value)">' + opts + '</select>' +
            (me.primary && !u.primary ? '<button class="sm gold" onclick="setOwner(' + u.id + ',' + !u.isAdmin + ')">' + (u.isAdmin ? 'شيل الليدر منه' : '⭐ خله ليدر') + '</button>' : '') +
            (canDel ? '<button class="sm danger" onclick="delUser(' + u.id + ')">طرد</button>' : '') + '</div></div>';
        }).join('') + '</div>';
    }

    var end = new Date(S.team.weekEnd - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    return head + '<div class="card"><h3>🏷️ الفريق</h3><input id="tn" value="' + esc(S.team.name) + '" maxlength="40">' + emojiPicker(S.team.emoji, 'setEmoji') +
      '<button class="b" onclick="saveTeam()">حفظ</button></div>' +
      '<div class="card"><h3>⏳ الأسبوع</h3><label class="fl">نهاية الأسبوع</label><input id="ld" type="datetime-local" value="' + end + '">' +
      '<button class="b" onclick="saveWeek()">حفظ الموعد</button> <button class="sm gold" onclick="newWeek()">🚀 ابدأ أسبوع جديد</button></div>' +
      '<div class="card"><h3>🔑 رمز الدعوة</h3><div class="code">' + esc(S.team.code) + '</div><button class="sm" onclick="copyCode()">نسخ</button><button class="sm" onclick="newCode()">غيّر الرمز</button></div>' +
      (me.primary ? '<div class="card"><h3>⚠️ حذف الفريق</h3><button class="sm danger" onclick="delTeam()">احذف الفريق نهائيًا</button></div>' : '');
  }
};

/* ---------- الأفعال ---------- */
function setTab(k) { tab = k; if (k === 'general') loadG(); moreOpen = false; if (k !== 'profile') viewUser = null; store.set('tab', k); render(); window.scrollTo(0, 0); }
function toggleMore() { moreOpen = !moreOpen; renderNav(); }
function openProfile(id) { showProfile(id); }
function fullProfile(id) { closeModal(); viewUser = id; setTab('profile'); }
function showProfile(id) {
  if (!id) return;
  var u = S && findUser(id);
  if (u) return profileModal(u, true);
  api('/users/' + id).then(function (d) { profileModal(d.user, false); }).catch(function () {});
}
function profileModal(u, inTeam) {
  var more = '';
  if (inTeam) {
    var ts = S.tasks.filter(function (t) { return t.assignee === u.id; }), ac = achievements(ts);
    var done = ts.filter(function (t) { return t.percent === 100; }).length;
    more = '<div class="stats" style="margin-top:12px"><div><b>' + ts.length + '</b><span class="muted">مهمة</span></div><div><b>' + done +
      '</b><span class="muted">منجزة</span></div><div><b>' + ac.streak + '🔥</b><span class="muted">أيام ورا بعض</span></div></div>' + bar(pct(ts)) +
      (ac.earned.length ? '<div class="earned">' + ac.earned.map(function (b) { return '<span title="' + b[1] + '">' + b[0] + '</span>'; }).join('') + '</div>' : '') +
      '<button class="b w" style="margin-top:8px" onclick="fullProfile(' + u.id + ')">الملف الكامل</button>';
  }
  modal('<div class="ban"' + (u.hasBanner ? ' style="background-image:url(' + img(u, 'banner') + ')"' : '') + '></div><div class="pav">' + av(u, 88) + '</div>' +
    '<h3 style="margin-top:6px">' + esc(u.name) + (inTeam ? ' <span class="tag">' + esc(rname(u.roleId)) + '</span> ' + ownerTag(u) : '') + '</h3>' +
    '<p class="muted">@' + esc(u.username) + '</p>' + (u.bio ? '<p class="bio">' + esc(u.bio) + '</p>' : '') + more +
    '<button class="sm" style="margin-top:10px" onclick="closeModal()">إغلاق</button>');
}
function setViewUser(v) { viewUser = +v; editImg = {}; render(); }
function quiet(p) { return p.catch(function () {}); }

async function setPct(id, v) {
  var k = S.tasks.find(function (x) { return x.id === id; });
  var before = k ? k.percent : 0;
  if (document.activeElement) document.activeElement.blur();
  try { await act('tasks/' + id, 'PATCH', { percent: +v }); if (+v === 100 && before < 100) { confetti(); toast('كفو! خلصت المهمة 🎉'); } }
  catch (e) {}
}
function delTask(id) { if (confirm('تحذف المهمة؟')) quiet(act('tasks/' + id, 'DELETE')); }
/* يرسل النموذج، ويفضي الحقول لو نجح */
async function submit(path, body, fields, msg) {
  try {
    await api('/t/' + teamId + '/' + path, 'POST', body);
    clear(fields); toast(msg);
    await load();
  } catch (e) {}
}
function addDaily() { submit('daily', { title: val('dl_title'), desc: val('dl_desc') }, ['dl_title', 'dl_desc'], 'انضاف التارقت اليومي 🔁'); }
function addIdea() { submit('ideas', { text: val('idea_text') }, ['idea_text'], 'وصلت فكرتك 💡'); }
function addRole() { submit('roles', { name: val('r_name'), duties: val('r_duties'), tasks: val('r_tasks') }, ['r_name', 'r_duties', 'r_tasks'], 'انضاف الرول 🧩'); }
function delDaily(id) { if (confirm('توقف هذا التارقت اليومي؟ (مهام اليوم تبقى)')) quiet(act('daily/' + id, 'DELETE')); }
function vote(id, v) { quiet(act('ideas/' + id + '/vote', 'POST', { v: v })); }
function decide(id, status) { quiet(act('ideas/' + id + '/decide', 'POST', { status: status })); }
function delIdea(id) { if (confirm('تحذف الفكرة؟')) quiet(act('ideas/' + id, 'DELETE')); }
async function sendChat() {
  var text = val('chat_text'); if (!text.trim()) return;
  byId('chat_text').value = '';
  try { await act('chat', 'POST', { text: text }); }
  catch (e) { if (byId('chat_text')) byId('chat_text').value = text; }
}
function editRole(id) {
  var r = S.roles.find(function (x) { return x.id === id; });
  var name = prompt('اسم الرول', r.name); if (name === null) return;
  var duties = prompt('المسؤوليات', r.duties); if (duties === null) return;
  var tasks = prompt('المهام', r.tasks); if (tasks === null) return;
  quiet(act('roles/' + id, 'PUT', { name: name, duties: duties, tasks: tasks }));
}
function delRole(id) { if (confirm('تحذف الرول؟')) quiet(act('roles/' + id, 'DELETE')); }
function setUserRole(id, roleId) { quiet(act('members/' + id, 'PATCH', { roleId: roleId })); }
function setOwner(id, owner) { if (confirm(owner ? 'تخليه ليدر معك؟' : 'تسحب منه صلاحية الليدر؟')) quiet(act('members/' + id + '/owner', 'POST', { owner: owner })); }
function delUser(id) { if (confirm('تطرد العضو؟ مهامه تنحذف ورمز الدعوة يتغير.')) quiet(act('members/' + id, 'DELETE')); }
function setEmoji(e) { quiet(act('team', 'PATCH', { emoji: e })); }
function saveTeam() { quiet(act('team', 'PATCH', { name: val('tn') }).then(function () { toast('تم الحفظ'); })); }
function saveWeek() { quiet(act('week', 'PUT', { weekEnd: new Date(val('ld')).getTime() }).then(function () { if (byId('ld')) byId('ld').defaultValue = byId('ld').value; toast('تم حفظ الموعد'); })); }
function newWeek() { if (confirm('تبدأ أسبوع جديد من الحين؟')) quiet(act('week', 'POST', {}).then(function () { lastView = ''; render(); confetti(); })); }
function newCode() { if (confirm('تغيّر الرمز؟ القديم يبطل.')) quiet(act('code', 'POST', {})); }
function delTeam() { if (confirm('تحذف الفريق وكل بياناته؟ ما تقدر ترجعها.')) quiet(api('/t/' + teamId + '/team', 'DELETE').then(goHome)); }

/* ملفي من الصفحة الرئيسية */
function showMe() {
  editImg = {};
  modal(profileForm(me) + '<button class="sm" onclick="closeModal()">إغلاق</button>');
}
async function saveProfile() {
  var body = { name: val('pf_name'), bio: val('pf_bio') };
  if (editImg.avatar) body.avatar = editImg.avatar;
  if (editImg.banner) body.banner = editImg.banner;
  try {
    await api('/profile', 'POST', body);
    editImg = {}; closeModal(); lastView = '';
    await load();
    toast('تم حفظ ملفك ✅');
  } catch (e) {}
}
async function changePass() {
  try {
    await api('/password', 'POST', { oldPass: val('pw_old'), newPass: val('pw_new') });
    clear(['pw_old', 'pw_new']); toast('تم تغيير الباسورد 🔑');
  } catch (e) {}
}


function findById(id) { return !!findUser(+id); }
function addTask() {
  var ids = Object.keys(picked).filter(findById).map(Number);
  var titles = val('nt_list').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  if (!titles.length) return toast('اكتب مهمة وحدة على الأقل', true);
  submit('tasks', { titles: titles, date: val('nt_date'), assignee: ids.length ? '' : 'all', assignees: ids.length ? ids : undefined },
    ['nt_list'], 'انرسلت ' + titles.length + ' مهمة ✅');
}

function leaveTeam() {
  if (confirm('تغادر الفريق؟ مهامك فيه تنحذف.')) quiet(api('/t/' + teamId + '/leave', 'POST', {}).then(goHome));
}

/* ---------- رسومات بدل الإيموجي ----------
   أي إيموجي يطلع بالنص ينستبدل تلقائيًا برسمة SVG (النصوص فقط، مو الخصائص)،
   فيشمل الأخبار والتنبيهات وشعارات الفرق ورسائل الشات. */
var IC = { A: '#e2a64f', A2: '#f6d28f', T: '#4f9aa3', T2: '#9fdde3', W: '#e8f0f1', R: '#ff7384', G: '#4fd1a1', Y: '#ffd166', D: '#0b1214', S: '#8fa7ab' };
var ICONS = {
  bat: '<path fill="{A}" d="M12 6.4c-.9 1.6-2.4 1.9-4 1.7C6 7.8 3.8 8.7 2 11c1.6-.3 2.7.2 3.4 1.3C6.6 12 8 12.3 9 14c.6-1 1.6-1.7 3-1.7s2.4.7 3 1.7c1-1.7 2.4-2 3.6-1.7.7-1.1 1.8-1.6 3.4-1.3-1.8-2.3-4-3.2-6-2.9-1.6.2-3.1-.1-4-1.7z"/><path fill="{A}" d="M10.3 7.6 10.6 4l1.4 1.8L13.4 4l.3 3.6z"/><circle cx="11" cy="8.6" r=".55" fill="{D}"/><circle cx="13" cy="8.6" r=".55" fill="{D}"/>',
  crown: '<path fill="{Y}" stroke="{A}" stroke-width="1" stroke-linejoin="round" d="M3 8l4.5 4L12 5l4.5 7L21 8l-1.8 10H4.8z"/><rect x="5" y="19" width="14" height="2.2" rx="1.1" fill="{A}"/><circle cx="3" cy="8" r="1.5" fill="{A2}"/><circle cx="12" cy="5" r="1.5" fill="{A2}"/><circle cx="21" cy="8" r="1.5" fill="{A2}"/>',
  star: '<path fill="{Y}" stroke="{A}" stroke-width="1" stroke-linejoin="round" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/>',
  star2: '<circle cx="12" cy="12" r="11" fill="{Y}" opacity=".18"/><path fill="{Y}" stroke="{A}" stroke-width="1" stroke-linejoin="round" d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z"/><path fill="{W}" d="M4 3l.5 1.5L6 5l-1.5.5L4 7l-.5-1.5L2 5l1.5-.5z"/>',
  checkc: '<circle cx="12" cy="12" r="10" fill="{G}"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#06201a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  joker: '<rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="{W}"/><path fill="{R}" d="M12 6.5l3.2 4.5-3.2 4.5L8.8 11z"/><circle cx="7.6" cy="5.6" r="1" fill="{T}"/><circle cx="16.4" cy="18.4" r="1" fill="{T}"/><path fill="{T}" d="M9 18.5h6v1H9z"/>',
  rocket: '<path fill="{W}" d="M12 2c3 2.5 4.5 6 4.5 9.5 0 2-.5 3.7-1.2 5H8.7C8 15.2 7.5 13.5 7.5 11.5 7.5 8 9 4.5 12 2z"/><circle cx="12" cy="9.5" r="1.9" fill="{T}"/><path fill="{R}" d="M7.8 13.5 4.5 17l3.6-.6zM16.2 13.5l3.3 3.5-3.6-.6z"/><path fill="{Y}" d="M10.2 17.5h3.6L12 22z"/>',
  flame: '<path fill="#ff7a3d" d="M12 2c.5 3-1.5 4.5-3 6.5C7.5 10.5 7 12 7 14a5 5 0 0 0 10 0c0-2-.8-3.3-1.8-4.6-.4 1.3-1.2 2-2 2 .6-3-.2-6-1.2-9.400z"/><path fill="{Y}" d="M12 21a3 3 0 0 0 3-3c0-1.6-1.2-2.6-2.2-3.8-.3 1-1 1.5-1.6 1.700C9.8 16 9 16.7 9 18a3 3 0 0 0 3 3z"/>',
  bolt: '<path fill="{Y}" stroke="{A}" stroke-width="1" stroke-linejoin="round" d="M13.5 2 5 13.500h5.500L9.5 22 19 9.800h-5.700z"/>',
  tools: '<path fill="{S}" d="M20.5 6.400a4.5 4.5 0 0 1-5.9 5.400L7 19.400a2.1 2.1 0 0 1-3-3l7.6-7.600A4.5 4.5 0 0 1 17 2.900l-2.9 2.9 1.6 1.600z"/><path d="M14 14l6 6" stroke="{A}" stroke-width="2.6" stroke-linecap="round"/>',
  pad: '<path fill="{T}" d="M7 7h10a5 5 0 0 1 4.9 4l.7 4.400a3 3 0 0 1-5 2.600L16 16H8l-1.6 2a3 3 0 0 1-5-2.600L2.1 11A5 5 0 0 1 7 7z"/><path d="M7.5 10v4M5.5 12h4" stroke="{W}" stroke-width="1.8" stroke-linecap="round"/><circle cx="16" cy="10.8" r="1.1" fill="{R}"/><circle cx="18.4" cy="12.8" r="1.1" fill="{Y}"/>',
  wolf: '<path fill="{S}" d="M4 3l4.5 3.200h7L20 3l-.8 7.500L17 17.5 12 21l-5-3.500L4.8 10.500z"/><path fill="{W}" d="M9.2 13.200l2.8 1.3 2.8-1.3-1 3-1.8 1.4-1.8-1.400z"/><ellipse cx="9.5" cy="10.5" rx="1" ry=".9" fill="{Y}"/><ellipse cx="14.5" cy="10.5" rx="1" ry=".9" fill="{Y}"/><circle cx="12" cy="17" r=".9" fill="{D}"/>',
  eagle: '<path fill="{Y}" d="M12 9C9 5.5 5 4.5 2 5.500c1.3 1.2 2.3 2.7 2.7 4.500C6 9.5 8 9.6 9.5 11c.9-.7 1.7-1.4 2.5-2zM12 9c3-3.5 7-4.5 10-3.5-1.3 1.2-2.3 2.7-2.7 4.500C18 9.5 16 9.6 14.5 11c-.9-.7-1.7-1.4-2.5-2z"/><path fill="{A}" d="M12 8c1 2 .5 4-.6 5.500L12 20l.6-6.500C11.5 12 11 10 12 8z"/><circle cx="12" cy="6.5" r="2" fill="{W}"/><path fill="{Y}" d="M12.6 6.300l2 .7-2 1z"/>',
  gem: '<path fill="{T2}" d="M6 3h12l4 6-10 12L2 9z"/><path fill="{W}" opacity=".45" d="M6 3h12l-3 6H9z"/><path fill="none" stroke="{T}" stroke-width="1.2" stroke-linejoin="round" d="M2 9h20M9 3 7 9l5 12M15 3l2 6-5 12"/>',
  target: '<circle cx="12" cy="12" r="10" fill="{R}"/><circle cx="12" cy="12" r="7" fill="{W}"/><circle cx="12" cy="12" r="4" fill="{R}"/><circle cx="12" cy="12" r="1.6" fill="{W}"/><path d="M12 12 20 4" stroke="{A}" stroke-width="1.8" stroke-linecap="round"/><path d="M17 3.500l3.5-.3-.3 3.5" fill="none" stroke="{A}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  key: '<circle cx="8" cy="8" r="4.5" fill="none" stroke="{Y}" stroke-width="2.6"/><path d="M11.5 11.5 20 20M16 16l2-2M18.5 18.500l2-2" stroke="{Y}" stroke-width="2.6" stroke-linecap="round"/>',
  hand: '<path fill="{Y}" stroke="{A}" stroke-width="1.2" stroke-linejoin="round" d="M8 11V5.500a1.5 1.5 0 0 1 3 0V10m0-5.500a1.5 1.5 0 0 1 3 0V10m0-3.500a1.5 1.5 0 0 1 3 0V13c0 4.5-2.5 8-7 8-3 0-5-2-6.3-4.500L3 12.500a1.5 1.5 0 0 1 2.6-1.500L8 14z"/>',
  party: '<path fill="{A}" d="M3 21 7.5 8.500l8 8z"/><path d="M5 16.500l5 5M6.5 12.500l7 7" stroke="{A2}" stroke-width="1.2"/><circle cx="14" cy="5" r="1.5" fill="{R}"/><circle cx="19.5" cy="9" r="1.4" fill="{G}"/><circle cx="18" cy="3.5" r="1.2" fill="{T2}"/><rect x="9" y="3" width="2.2" height="2.2" fill="{Y}" transform="rotate(25 10 4)"/><path d="M11.5 9c1-3 3-3.5 4.5-3.500M14.5 12c3-1 3.5-3 3.5-4.5" fill="none" stroke="{W}" stroke-width="1.3" stroke-linecap="round"/>',
  home: '<path fill="{A}" d="M12 3 2 12h3v8.500h14V12h3z"/><rect x="10" y="14.5" width="4" height="6" fill="{D}"/><path fill="{A2}" d="M12 3 2 12h20z" opacity=".5"/>',
  trophy: '<path fill="{Y}" d="M7 3h10v6a5 5 0 0 1-10 0z"/><path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" fill="none" stroke="{A}" stroke-width="1.8"/><rect x="11" y="14" width="2" height="4" fill="{A}"/><rect x="8" y="18" width="8" height="3" rx="1" fill="{A}"/>',
  bulb: '<path fill="{Y}" d="M12 2a6.5 6.5 0 0 0-3.8 11.800c.5.4.8 1 .8 1.700V17h6v-1.500c0-.7.3-1.3.8-1.700A6.5 6.5 0 0 0 12 2z"/><rect x="9" y="18" width="6" height="1.8" rx=".9" fill="{S}"/><rect x="10" y="20.4" width="4" height="1.6" rx=".8" fill="{S}"/>',
  buoy: '<circle cx="12" cy="12" r="8" fill="none" stroke="{R}" stroke-width="5"/><circle cx="12" cy="12" r="8" fill="none" stroke="{W}" stroke-width="5" stroke-dasharray="6.28 6.28" stroke-dashoffset="3.14"/>',
  globe: '<circle cx="12" cy="12" r="10" fill="{T}"/><path fill="{G}" opacity=".9" d="M6 6c2-1 4 0 5 1s-1 3-2 3-3 1-3 3-2-1-2-3 0-3 2-4zM14 13c2-1 5 0 5 2s-1 4-3 4-3-3-2-6z"/><circle cx="12" cy="12" r="10" fill="none" stroke="{W}" stroke-width="1" opacity=".5"/>',
  news: '<rect x="3" y="4" width="18" height="16" rx="2" fill="{W}"/><rect x="6" y="7" width="7" height="5" fill="{T}"/><path d="M15 8h3M15 11h3M6 15h12M6 18h12" stroke="{S}" stroke-width="1.4" stroke-linecap="round"/>',
  user: '<circle cx="12" cy="8" r="4" fill="{T2}"/><path fill="{T}" d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/>',
  puzzle: '<path fill="{T}" d="M10 3a2 2 0 0 1 4 0v1.500h4.500V9H20a2 2 0 0 1 0 4h-1.500v6.500H14V18a2 2 0 0 0-4 0v1.500H5.500V13H4a2 2 0 0 1 0-4h1.500V4.500H10z"/>',
  gear: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="{S}" stroke-width="3" stroke-dasharray="2.1 2.09"/><circle cx="12" cy="12" r="6.5" fill="{S}"/><circle cx="12" cy="12" r="2.6" fill="{D}"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="{W}" stroke-width="2.2" stroke-linecap="round"/>',
  arrow: '<path d="M20 12H5M11 6l-6 6 6 6" fill="none" stroke="{W}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M5 12.500l4.2 4.200L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  repeat: '<path d="M4 11V9a4 4 0 0 1 4-4h10M15 2l3 3-3 3M20 13v2a4 4 0 0 1-4 4H6M9 22l-3-3 3-3" fill="none" stroke="{T2}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  hundred: '<rect x="1.5" y="5" width="21" height="14" rx="4" fill="{R}"/><text x="12" y="15.5" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Arial,sans-serif" fill="#fff">100</text><path d="M5 18h14" stroke="#fff" stroke-width="1" opacity=".7"/>',
  glass: '<rect x="5" y="2" width="14" height="2.4" rx="1" fill="{A}"/><rect x="5" y="19.6" width="14" height="2.4" rx="1" fill="{A}"/><path fill="{W}" fill-opacity=".3" stroke="{T2}" stroke-width="1.2" d="M7 4.400h10c0 4-3 5.5-5 7.6 2 2.1 5 3.6 5 7.600H7c0-4 3-5.5 5-7.600C10 9.9 7 8.4 7 4.400z"/><path fill="{Y}" d="M9 18.500c1-2 2-2.5 3-2.500s2 .5 3 2.500zM9.3 5.600h5.400c-.5 1.8-1.7 2.8-2.7 3.8-1-1-2.2-2-2.7-3.800z"/>',
  pencil: '<path fill="{Y}" d="M3 21l1-5L16.5 3.500a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20z"/><path fill="{W}" d="M3 21l1-5 4 4z"/><path d="M15 5l4 4" stroke="{R}" stroke-width="3"/>',
  sparks: '<path fill="{Y}" d="M10 3l1.8 5.200L17 10l-5.2 1.800L10 17l-1.8-5.200L3 10l5.2-1.800z"/><path fill="{A2}" d="M18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/><path fill="{W}" d="M19 3l.6 1.8 1.8.6-1.8.6L19 7.800l-.6-1.8-1.8-.6 1.8-.6z"/>',
  shake: '<rect x="1" y="8" width="4" height="8" rx="1" fill="{T}"/><rect x="19" y="8" width="4" height="8" rx="1" fill="{A}"/><path fill="{Y}" d="M5 9l5-2 3 1.5 3-.5 3 1.500v5l-4 3-3-.5-2.5 1.500L5 15z"/><path d="M10 12l2 2M12.5 11l2 2M14.5 10l2 2" stroke="{A}" stroke-width="1.2" stroke-linecap="round"/>',
  sprout: '<path d="M12 21v-9" stroke="{G}" stroke-width="2" stroke-linecap="round"/><path fill="{G}" d="M12 12C12 7 8 5 4 6c0 4 3 6.5 8 6z"/><path fill="{T}" d="M12 14c0-4 3-6 7-5.5 0 4-3 6-7 5.500z"/>',
  medal: '<path fill="{T}" d="M7 2h4l1.5 6.500L9 9zM17 2h-4l-1.5 6.500L15 9z"/><circle cx="12" cy="15" r="6" fill="{Y}" stroke="{A}" stroke-width="1.2"/><path fill="{A}" d="M12 12l1 2h2l-1.6 1.4.6 2.1-2-1.2-2 1.2.6-2.100L9 14h2z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2" fill="{W}"/><path fill="{R}" d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3H3z"/><rect x="7" y="2.5" width="2" height="5" rx="1" fill="{S}"/><rect x="15" y="2.5" width="2" height="5" rx="1" fill="{S}"/><path fill="{S}" d="M6 13h3v2.500H6zM10.5 13h3v2.500h-3zM15 13h3v2.500h-3zM6 17h3v2.500H6zM10.5 17h3v2.500h-3z"/>',
  up: '<path fill="{Y}" stroke="{A}" stroke-width="1.2" stroke-linejoin="round" d="M2 10h4v11H2zM6 10l4-7c1.5 0 2.5 1 2.2 2.600L11.5 9H19a2 2 0 0 1 2 2.300l-1.2 7A2 2 0 0 1 17.8 20H6z"/>',
  down: '<g transform="rotate(180 12 12)"><path fill="{R}" stroke="#c9485a" stroke-width="1.2" stroke-linejoin="round" d="M2 10h4v11H2zM6 10l4-7c1.5 0 2.5 1 2.2 2.600L11.5 9H19a2 2 0 0 1 2 2.300l-1.2 7A2 2 0 0 1 17.8 20H6z"/></g>',
  chart: '<rect x="4" y="12" width="4" height="8" rx="1" fill="{T}"/><rect x="10" y="5" width="4" height="15" rx="1" fill="{A}"/><rect x="16" y="9" width="4" height="11" rx="1" fill="{G}"/><path d="M3 21h18" stroke="{S}" stroke-width="1.2"/>',
  pin: '<path fill="{R}" d="M12.5 3.500l8 8-3 .8-3 3 .3 3.5-1.7 1.7-4.5-4.5-5.7 5.7-.7-.7 5.7-5.7-4.5-4.5 1.7-1.7 3.5.3 3-3z"/>',
  flag: '<rect x="4" y="3" width="2" height="18" rx="1" fill="{S}"/><rect x="6" y="4" width="14" height="9" fill="{W}"/><path fill="{D}" d="M6 4h3.500v3H6zM13 4h3.500v3H13zM9.5 7H13v3H9.500zM16.5 7H20v3h-3.500zM6 10h3.500v3H6zM13 10h3.500v3H13z"/>',
  m1: '<path fill="{R}" d="M8 2h3l1 5-3 1zM16 2h-3l-1 5 3 1z"/><circle cx="12" cy="15" r="7" fill="{Y}" stroke="{A}" stroke-width="1.2"/><text x="12" y="18.5" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Arial,sans-serif" fill="{D}">1</text>',
  m2: '<path fill="{R}" d="M8 2h3l1 5-3 1zM16 2h-3l-1 5 3 1z"/><circle cx="12" cy="15" r="7" fill="#d3dcdf" stroke="#9aa9ad" stroke-width="1.2"/><text x="12" y="18.5" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Arial,sans-serif" fill="{D}">2</text>',
  m3: '<path fill="{R}" d="M8 2h3l1 5-3 1zM16 2h-3l-1 5 3 1z"/><circle cx="12" cy="15" r="7" fill="#d9965a" stroke="#a8692f" stroke-width="1.2"/><text x="12" y="18.5" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Arial,sans-serif" fill="{D}">3</text>',
  users: '<circle cx="9" cy="8" r="3.5" fill="{T2}"/><path fill="{T}" d="M2 20c0-3.8 3-6 7-6s7 2.2 7 6z"/><circle cx="17" cy="9" r="3" fill="{A2}"/><path fill="{A}" d="M15 14.300c4 0 7 2 7 5.700h-5.500c0-2-.6-4-1.5-5.700z"/>',
  dot: '<circle cx="12" cy="12" r="8" fill="{G}"/><circle cx="9.5" cy="9.5" r="2.5" fill="#fff" opacity=".45"/>',
  trash: '<rect x="9" y="2.5" width="6" height="2.5" rx="1" fill="{S}"/><rect x="4" y="5" width="16" height="2.5" rx="1" fill="{S}"/><path fill="#6f868a" d="M6 8.500h12l-1 12a1.5 1.5 0 0 1-1.5 1.400h-7A1.5 1.5 0 0 1 7 20.500z"/><path d="M10 11v7M14 11v7" stroke="{D}" stroke-width="1.4" stroke-linecap="round"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8" fill="none" stroke="{G}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 7h6v6" fill="none" stroke="{G}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  door: '<rect x="5" y="2" width="14" height="20" rx="1.5" fill="{A}"/><rect x="7.5" y="4.5" width="9" height="6" fill="#c98a3a"/><rect x="7.5" y="12.5" width="9" height="7" fill="#c98a3a"/><circle cx="16" cy="12" r="1.1" fill="{D}"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="{A}" stroke-width="3" stroke-linecap="round"/>',
  clip: '<rect x="4" y="4" width="16" height="18" rx="2" fill="{A}"/><rect x="6.5" y="7" width="11" height="13" rx="1" fill="{W}"/><rect x="8.5" y="2" width="7" height="4" rx="1.2" fill="{T}"/><path d="M9 11h6M9 14h6M9 17h4" stroke="{S}" stroke-width="1.2" stroke-linecap="round"/>',
  tu: '<path fill="currentColor" d="M12 7l6 8H6z"/>',
  td: '<path fill="currentColor" d="M12 17l-6-8h12z"/>',
  tag: '<path fill="{A}" d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.6" fill="{D}"/>',
  warn: '<path fill="{Y}" stroke="{A}" stroke-width="1.2" stroke-linejoin="round" d="M12 2.5 22.5 21h-21z"/><rect x="11" y="9" width="2" height="6" rx="1" fill="{D}"/><circle cx="12" cy="17.6" r="1.2" fill="{D}"/>',
  rd: '<path fill="{R}" stroke-linejoin="round" d="M3 6h18L12 20z"/>',
  chev: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'
};
var EMO = { '🦇': 'bat', '👑': 'crown', '⭐': 'star', '🌟': 'star2', '✅': 'checkc', '🃏': 'joker', '🚀': 'rocket', '🔥': 'flame', '⚡': 'bolt', '🛠': 'tools', '🎮': 'pad',
  '🐺': 'wolf', '🦅': 'eagle', '💎': 'gem', '🎯': 'target', '🔑': 'key', '👋': 'hand', '✋': 'hand', '🎉': 'party', '🏠': 'home', '🏆': 'trophy', '💡': 'bulb', '🆘': 'buoy',
  '🌍': 'globe', '📰': 'news', '👤': 'user', '🧩': 'puzzle', '⚙': 'gear', '☰': 'menu', '→': 'arrow', '✓': 'check', '🔁': 'repeat', '💯': 'hundred', '⏳': 'glass',
  '✏': 'pencil', '✨': 'sparks', '🤝': 'shake', '🌱': 'sprout', '🏅': 'medal', '📅': 'cal', '👌': 'up', '👍': 'up', '👎': 'down', '📊': 'chart', '📌': 'pin', '🏁': 'flag',
  '🥇': 'm1', '🥈': 'm2', '🥉': 'm3', '👥': 'users', '🟢': 'dot', '🗑': 'trash', '📈': 'trend', '🚪': 'door', '➕': 'plus', '📋': 'clip', '▲': 'tu', '▼': 'td',
  '🏷': 'tag', '⚠': 'warn', '🔻': 'rd', '‹': 'chev' };
var EMO_RE = new RegExp('(' + Object.keys(EMO).join('|') + ')\uFE0F?', 'g');
var ICON_CACHE = {};
function iconNode(name) {
  if (!ICON_CACHE[name]) {
    var t = document.createElement('template');
    t.innerHTML = '<svg class="ei" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name].replace(/\{(\w+)\}/g, function (m, k) { return IC[k]; }) + '</svg>';
    ICON_CACHE[name] = t.content.firstChild;
  }
  return ICON_CACHE[name].cloneNode(true);
}
var SKIP = { TEXTAREA: 1, SCRIPT: 1, STYLE: 1, OPTION: 1, TITLE: 1, TEXT: 1 };
function fixText(n) {
  var p = n.parentNode, s = n.nodeValue;
  if (!p || SKIP[(p.nodeName || '').toUpperCase()]) return;
  EMO_RE.lastIndex = 0;
  if (!EMO_RE.test(s)) return;
  EMO_RE.lastIndex = 0;
  var frag = document.createDocumentFragment(), last = 0, m;
  while ((m = EMO_RE.exec(s))) {
    if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
    frag.appendChild(iconNode(EMO[m[1]]));
    last = m.index + m[0].length;
  }
  if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
  p.replaceChild(frag, n);
}
function paint(root) {
  if (root.nodeType === 3) return fixText(root);
  if (root.nodeType !== 1) return;
  var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [], n;
  while ((n = w.nextNode())) list.push(n);
  list.forEach(fixText);
}
var paintQ = [], paintOn = false;
new MutationObserver(function (recs) {
  recs.forEach(function (r) {
    if (r.type === 'characterData') paintQ.push(r.target);
    else r.addedNodes.forEach(function (n) { paintQ.push(n); });
  });
  if (!paintOn) { paintOn = true; Promise.resolve().then(function () { paintOn = false; var l = paintQ; paintQ = []; l.forEach(function (n) { if (n.isConnected) paint(n); }); }); }
}).observe(document.body, { childList: true, subtree: true, characterData: true });
paint(document.body);

/* الـ GIF ما يتحمل إلا بعد ما تفتح الصفحة ولما يكون ظاهر، ولا يتحمل لو الجهاز موفّر بيانات أو المستخدم مقلل الحركة */
var LOWPOWER = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !!(navigator.connection && navigator.connection.saveData);
var pageReady = document.readyState === 'complete';
function showGif(el) { el.src = el.getAttribute('data-gif'); el.removeAttribute('data-gif'); }
var gio = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
  es.forEach(function (e) { if (e.isIntersecting) { gio.unobserve(e.target); showGif(e.target); } });
}) : null;
function watchGifs() {
  if (LOWPOWER || !pageReady) return;
  document.querySelectorAll('img.vbg[data-gif]:not([data-w])').forEach(function (el) {
    el.dataset.w = 1;
    if (gio) gio.observe(el); else showGif(el);
  });
}
new MutationObserver(watchGifs).observe(document.body, { childList: true, subtree: true });
if (pageReady) watchGifs();
else window.addEventListener('load', function () { pageReady = true; watchGifs(); });

/* ---------- البداية: الحساب محفوظ فتدخل على طول ---------- */
/* نطلب من المتصفح ما يمسح بيانات الموقع تلقائيًا */
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
start();
