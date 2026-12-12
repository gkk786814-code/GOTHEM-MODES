const token = localStorage.getItem('token');
if (!token) location.href = '/';

let S = null, me = null;
let tab = localStorage.getItem('tab') || 'home';
let viewUser = null;
let taskFilter = 'all';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA');
const pct = list => list.length ? Math.round(list.reduce((a, t) => a + t.percent, 0) / list.length) : 0;
const uname = id => (S.users.find(u => u.id === id) || { name: 'محذوف' }).name;
const rname = id => (S.roles.find(r => r.id === id) || { name: 'بدون رول' }).name;
const bar = p => `<div class="bar"><i style="width:${p}%"></i><b>${p}%</b></div>`;
const when = t => new Date(t).toLocaleString('ar-SA', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body ? JSON.stringify(body) : undefined
  });
  if (r.status === 401) { localStorage.removeItem('token'); location.href = '/'; throw new Error('401'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { alert(d.error || 'صار خطأ'); throw new Error(d.error); }
  return d;
}

async function load() { S = await api('/state'); me = S.me; render(); }
io().on('update', load);

/* ---------- المكونات ---------- */
const newsItem = n => `<div class="news">${esc(n.text)} <span class="muted">· ${when(n.t)}</span></div>`;

function taskCard(t) {
  const can = t.assignee === me.id || me.isAdmin;
  return `<div class="card">
    <div class="row"><b>${esc(t.title)}</b><span class="tag">${esc(uname(t.assignee))} · ${t.date}</span></div>
    ${t.desc ? `<p class="muted">${esc(t.desc)}</p>` : ''}
    ${bar(t.percent)}
    ${can ? `<input type="range" min="0" max="100" step="5" value="${t.percent}" onchange="setPct(${t.id},this.value)" aria-label="نسبة الإنجاز">` : ''}
    ${me.isAdmin ? `<button class="sm danger" onclick="delTask(${t.id})">حذف المهمة</button>` : ''}
  </div>`;
}

/* ---------- الصفحات ---------- */
const VIEWS = {
  home() {
    const p = pct(S.tasks);
    const mine = S.tasks.filter(t => t.assignee === me.id && t.date === today());
    return `
    <div class="card"><h3>⏳ الإطلاق التجريبي بعد</h3><div id="cd" class="cd"></div></div>
    <div class="card big"><h3>📊 تقدم الفريق كله</h3>${bar(p)}
      <p class="muted">المتبقي لإطلاق السيرفر: <b>${100 - p}%</b> · خلصت ${S.tasks.filter(t => t.percent === 100).length} من ${S.tasks.length} مهمة</p></div>
    <div class="card"><h3>🎯 تارقتك اليوم</h3>
      ${mine.length ? mine.map(taskCard).join('') : '<p class="muted">ما عندك مهام اليوم. الإداري يضيفها من صفحة التارقت.</p>'}</div>
    <div class="card"><h3>📰 آخر الأخبار</h3>
      ${S.news.slice(-5).reverse().map(newsItem).join('') || '<p class="muted">ما فيه أخبار للحين.</p>'}</div>`;
  },

  tasks() {
    const f = { all: () => true, mine: t => t.assignee === me.id, today: t => t.date === today() }[taskFilter];
    const list = S.tasks.filter(f).sort((a, b) => b.date.localeCompare(a.date));
    const form = me.isAdmin ? `
    <div class="card"><h3>➕ مهمة جديدة</h3>
      <input id="nt_title" placeholder="عنوان المهمة">
      <textarea id="nt_desc" placeholder="تفاصيل (اختياري)"></textarea>
      <input id="nt_date" type="date" value="${today()}">
      <select id="nt_as"><option value="all">الكل (كل واحد ياخذ نسخة)</option>
        ${S.users.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select>
      <button class="b" onclick="addTask()">أضف المهمة</button></div>` : '';
    return `${form}
    <div class="card"><div class="row">
      ${[['all', 'الكل'], ['mine', 'مهامي'], ['today', 'اليوم']].map(([k, l]) =>
        `<button class="sm ${taskFilter === k ? 'on' : ''}" onclick="taskFilter='${k}';render()">${l}</button>`).join('')}
      </div></div>
    ${list.map(taskCard).join('') || '<p class="muted">ما فيه مهام.</p>'}`;
  },

  ideas() {
    const label = { pending: ['⏳ قيد التصويت', 'st-pending'], ready: ['🟢 جاهزة للتطبيق', 'st-ready'], trash: ['🗑️ قمامة', 'st-trash'] };
    return `
    <div class="card"><h3>💡 اكتب فكرتك</h3>
      <textarea id="idea_text" placeholder="وش فكرتك؟"></textarea>
      <button class="b" onclick="addIdea()">أرسل الفكرة</button></div>
    ${S.ideas.slice().reverse().map(i => `
      <div class="card">
        <div class="row"><span class="${label[i.status][1]}">${label[i.status][0]}</span>
          <span class="muted">${esc(uname(i.by))} · ${when(i.t)}</span></div>
        <p style="margin:8px 0">${esc(i.text)}</p>
        <button class="sm ${i.up.includes(me.id) ? 'on' : ''}" onclick="vote(${i.id},1)">👍 ${i.up.length}</button>
        <button class="sm ${i.down.includes(me.id) ? 'on' : ''}" onclick="vote(${i.id},-1)">👎 ${i.down.length}</button>
        ${me.isAdmin ? `
          <button class="sm" onclick="decide(${i.id},'ready')">جاهزة</button>
          <button class="sm" onclick="decide(${i.id},'trash')">قمامة</button>
          <button class="sm" onclick="decide(${i.id},'pending')">رجّعها للتصويت</button>
          <button class="sm danger" onclick="delIdea(${i.id})">حذف</button>` : ''}
      </div>`).join('') || '<p class="muted">ما فيه أفكار للحين، كن أول واحد.</p>'}`;
  },

  chat() {
    return `<div class="card"><h3>🆘 شات المساعدة</h3>
      <p class="muted" style="margin-bottom:8px">إذا ما عرفت تسوي شغلك، اكتب سؤالك والفريق يرد عليك.</p>
      <div class="msgs" id="msgs">${S.chat.map(m => `
        <div class="msg ${m.userId === me.id ? 'me' : ''}"><small>${esc(uname(m.userId))} · ${when(m.t)}</small>${esc(m.text)}</div>`).join('')
        || '<p class="muted">ما فيه رسائل.</p>'}</div>
      <input id="chat_text" placeholder="اكتب رسالتك..." onkeydown="if(event.key==='Enter')sendChat()">
      <button class="b" onclick="sendChat()">إرسال</button></div>`;
  },

  news() {
    return `<div class="card"><h3>📰 الأخبار</h3>
      ${S.news.slice().reverse().map(newsItem).join('') || '<p class="muted">ما فيه أخبار للحين.</p>'}</div>`;
  },

  profile() {
    const uid = viewUser || me.id;
    const u = S.users.find(x => x.id === uid) || me;
    const ts = S.tasks.filter(t => t.assignee === u.id).sort((a, b) => b.date.localeCompare(a.date));
    const myNews = S.news.filter(n => n.text.includes(u.name) && /أنجز|تقدم/.test(n.text)).slice().reverse();
    const pw = u.id === me.id ? `
      <div class="card"><h3>🔑 تغيير الباسورد</h3>
        <input id="pw_old" type="password" placeholder="الباسورد الحالي">
        <input id="pw_new" type="password" placeholder="الباسورد الجديد">
        <button class="b" onclick="changePass()">غيّر</button></div>` : '';
    return `
    <div class="card"><select id="pu" onchange="viewUser=+this.value;render()">
        ${S.users.map(x => `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <h3>${esc(u.name)} <span class="tag">${esc(rname(u.roleId))}</span></h3>
      <div class="stats">
        <div><b>${ts.length}</b><span class="muted">مهمة</span></div>
        <div><b>${ts.filter(t => t.percent === 100).length}</b><span class="muted">منجزة</span></div>
        <div><b>${pct(ts)}%</b><span class="muted">المتوسط</span></div></div>
      ${bar(pct(ts))}</div>
    <div class="card"><h3>ملف الإنجاز</h3>
      ${ts.map(t => `<div class="news"><div class="row"><span>${esc(t.title)}</span><span class="tag">${t.date}</span></div>${bar(t.percent)}</div>`).join('') || '<p class="muted">ما فيه مهام.</p>'}</div>
    <div class="card"><h3>سجل التقدم</h3>${myNews.map(newsItem).join('') || '<p class="muted">ما فيه شي للحين.</p>'}</div>
    ${pw}`;
  },

  roles() {
    return `${me.isAdmin ? `<div class="card"><h3>➕ رول جديد</h3>
        <input id="r_name" placeholder="اسم الرول (مثال: مبرمج، مصمم)">
        <textarea id="r_duties" placeholder="المسؤوليات"></textarea>
        <textarea id="r_tasks" placeholder="المهام"></textarea>
        <button class="b" onclick="addRole()">أضف الرول</button></div>` : ''}
      ${S.roles.map(r => `<div class="card">
        <div class="row"><h3>${esc(r.name)}</h3>
          <span class="muted">${S.users.filter(u => u.roleId === r.id).map(u => esc(u.name)).join('، ') || 'ما فيه أعضاء'}</span></div>
        <p><b>المسؤوليات:</b> ${esc(r.duties) || '—'}</p>
        <p><b>المهام:</b> ${esc(r.tasks) || '—'}</p>
        ${me.isAdmin ? `<button class="sm" onclick="editRole(${r.id})">تعديل</button><button class="sm danger" onclick="delRole(${r.id})">حذف</button>` : ''}
      </div>`).join('') || '<p class="muted">ما فيه رولات للحين.</p>'}`;
  },

  admin() {
    const ld = new Date(S.settings.launchDate - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    return `
    <div class="card"><h3>⏳ موعد الإطلاق التجريبي</h3>
      <input id="ld" type="datetime-local" value="${ld}">
      <button class="b" onclick="saveLaunch()">حفظ الموعد</button></div>
    <div class="card"><h3>➕ حساب جديد</h3>
      <input id="nu_name" placeholder="الاسم الظاهر">
      <input id="nu_user" placeholder="اسم المستخدم (إنجليزي)" autocapitalize="none">
      <input id="nu_pass" placeholder="الباسورد">
      <select id="nu_role"><option value="">بدون رول</option>${S.roles.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select>
      <label><input id="nu_admin" type="checkbox">إداري</label><br><br>
      <button class="b" onclick="addUser()">أنشئ الحساب</button></div>
    <div class="card"><h3>👥 الأعضاء</h3>
      ${S.users.map(u => `<div class="news"><div class="row"><span><b>${esc(u.name)}</b> <span class="muted">@${esc(u.username)}${u.isAdmin ? ' · إداري' : ''}</span></span>
        <span><select style="width:auto;margin:0" onchange="setUserRole(${u.id},this.value)">
          <option value="">بدون رول</option>${S.roles.map(r => `<option value="${r.id}" ${u.roleId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
        ${u.id !== me.id ? `<button class="sm danger" onclick="delUser(${u.id})">حذف</button>` : ''}</span></div></div>`).join('')}</div>`;
  }
};

const TABS = [['home', '🏠 الرئيسية'], ['tasks', '🎯 التارقت'], ['ideas', '💡 الأفكار'], ['chat', '🆘 المساعدة'],
  ['news', '📰 الأخبار'], ['profile', '👤 ملف الإنجاز'], ['roles', '🧩 الرولات']];

function render() {
  if (!S) return;
  if (tab === 'admin' && !me.isAdmin) tab = 'home';
  const keep = {};
  document.querySelectorAll('#view input[id],#view textarea[id],#view select[id]').forEach(e => {
    if (e.type !== 'checkbox') keep[e.id] = e.value;
  });
  const focus = document.activeElement && document.activeElement.id;
  $('#who').textContent = `${me.name}${me.isAdmin ? ' (إداري)' : ''}`;
  const tabs = me.isAdmin ? [...TABS, ['admin', '⚙️ الإدارة']] : TABS;
  $('#nav').innerHTML = tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="setTab('${k}')">${l}</button>`).join('');
  $('#view').innerHTML = VIEWS[tab]();
  Object.entries(keep).forEach(([k, v]) => { const e = document.getElementById(k); if (e && k !== 'pu') e.value = v; });
  if (focus) { const e = document.getElementById(focus); if (e) e.focus(); }
  if (tab === 'chat') { const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; }
  tick();
}

function tick() {
  const el = $('#cd'); if (!el || !S) return;
  const d = S.settings.launchDate - Date.now();
  if (d <= 0) { el.innerHTML = '<h2 style="grid-column:1/-1">🚀 انطلق السيرفر!</h2>'; return; }
  const s = Math.floor(d / 1000);
  el.innerHTML = [['يوم', Math.floor(s / 86400)], ['ساعة', Math.floor(s % 86400 / 3600)], ['دقيقة', Math.floor(s % 3600 / 60)], ['ثانية', s % 60]]
    .map(([l, n]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
}
setInterval(tick, 1000);

/* ---------- الأفعال ---------- */
const val = id => document.getElementById(id).value;
function setTab(k) { tab = k; localStorage.setItem('tab', k); render(); }
function logout() { localStorage.removeItem('token'); location.href = '/'; }

const setPct = (id, v) => api('/tasks/' + id, 'PATCH', { percent: +v });
const delTask = id => confirm('تحذف المهمة؟') && api('/tasks/' + id, 'DELETE');
async function addTask() {
  await api('/tasks', 'POST', { title: val('nt_title'), desc: val('nt_desc'), date: val('nt_date'), assignee: val('nt_as') });
  ['nt_title', 'nt_desc'].forEach(i => document.getElementById(i).value = '');
}

async function addIdea() { await api('/ideas', 'POST', { text: val('idea_text') }); document.getElementById('idea_text').value = ''; }
const vote = (id, v) => api(`/ideas/${id}/vote`, 'POST', { v });
const decide = (id, status) => api(`/ideas/${id}/decide`, 'POST', { status });
const delIdea = id => confirm('تحذف الفكرة؟') && api('/ideas/' + id, 'DELETE');

async function sendChat() {
  const t = val('chat_text'); if (!t.trim()) return;
  document.getElementById('chat_text').value = '';
  await api('/chat', 'POST', { text: t });
}

async function addRole() {
  await api('/roles', 'POST', { name: val('r_name'), duties: val('r_duties'), tasks: val('r_tasks') });
  ['r_name', 'r_duties', 'r_tasks'].forEach(i => document.getElementById(i).value = '');
}
function editRole(id) {
  const r = S.roles.find(x => x.id === id);
  const name = prompt('اسم الرول', r.name); if (name === null) return;
  const duties = prompt('المسؤوليات', r.duties); if (duties === null) return;
  const tasks = prompt('المهام', r.tasks); if (tasks === null) return;
  api('/roles/' + id, 'PUT', { name, duties, tasks });
}
const delRole = id => confirm('تحذف الرول؟') && api('/roles/' + id, 'DELETE');

async function addUser() {
  await api('/users', 'POST', {
    name: val('nu_name'), username: val('nu_user'), password: val('nu_pass'),
    roleId: val('nu_role'), isAdmin: document.getElementById('nu_admin').checked
  });
  ['nu_name', 'nu_user', 'nu_pass'].forEach(i => document.getElementById(i).value = '');
}
const setUserRole = (id, roleId) => api('/users/' + id, 'PATCH', { roleId });
const delUser = id => confirm('تحذف العضو ومهامه؟') && api('/users/' + id, 'DELETE');
const saveLaunch = () => api('/settings', 'PUT', { launchDate: new Date(val('ld')).getTime() }).then(() => alert('تم حفظ الموعد'));
async function changePass() {
  await api('/password', 'POST', { oldPass: val('pw_old'), newPass: val('pw_new') });
  alert('تم تغيير الباسورد');
  ['pw_old', 'pw_new'].forEach(i => document.getElementById(i).value = '');
}

load();
