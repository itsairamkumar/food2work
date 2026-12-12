(() => {
'use strict';
const CFG = window.F2W_CONFIG || {}, $ = s => document.querySelector(s);
const ROLES = ['Worker', 'Beneficiary', 'Donor', 'Volunteer', 'Employer / Business'];
const h = (t, a = {}, ...k) => {
  const e = document.createElement(t);
  for (const n in a) n === 'class' ? e.className = a[n] : n.startsWith('on') ? e.addEventListener(n.slice(2), a[n]) : e.setAttribute(n, a[n]);
  k.flat().forEach(c => e.append(c instanceof Node ? c : String(c ?? ''))); // append() inserts text, never HTML
  return e;
};
const C = s => s.split(',').map(x => x.split(':'));

/* session lives only in sessionStorage (cleared when the tab closes) */
const S = { token: null, user: null };
try { S.token = sessionStorage.getItem('f2w_t'); S.user = JSON.parse(sessionStorage.getItem('f2w_u') || 'null'); } catch (e) {}
const save = () => { try { if (S.token) { sessionStorage.setItem('f2w_t', S.token); sessionStorage.setItem('f2w_u', JSON.stringify(S.user)); } else { sessionStorage.removeItem('f2w_t'); sessionStorage.removeItem('f2w_u'); } } catch (e) {} };

async function api(action, payload = {}, auth = true) {
  if (!/^https:\/\/script\.google\.com\//.test(CFG.API_URL || '')) throw new Error('API URL is not configured (assets/js/config.js)');
  if (!navigator.onLine) throw new Error('You are offline');
  const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, requestId: crypto.randomUUID(), token: auth ? S.token : undefined, payload }) });
  const j = await r.json();
  if (!j.success) { if (j.errorCode === 'UNAUTHENTICATED') logout(true); throw new Error(j.message || 'Request failed'); }
  return j.data;
}
function toast(m, bad) { const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, m); $('#toasts').append(t); setTimeout(() => t.remove(), 4000); }
function ask(label, type = 'text') {
  return new Promise(res => {
    const i = h('input', { type, required: '' });
    const d = h('dialog', {}, h('form', { method: 'dialog' }, h('label', {}, label, i),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', value: 'x', formnovalidate: '' }, 'Cancel'), h('button', { class: 'btn', value: 'ok' }, 'OK'))));
    d.addEventListener('close', () => { res(d.returnValue === 'ok' ? i.value : null); d.remove(); });
    document.body.append(d); d.showModal();
  });
}

/* generic form: fields = [name, label, type, options] ; a label containing "optional" is not required */
function form(f, done) {
  const fe = h('form', { class: 'card form' }, h('h3', {}, f.title));
  f.fields.forEach(([n, l, t = 'text', o]) => {
    const req = /optional/i.test(l) ? {} : { required: '' };
    const i = t === 'textarea' ? h('textarea', Object.assign({ name: n, rows: 3, maxlength: 500 }, req))
      : t === 'select' ? h('select', Object.assign({ name: n }, req), o.map(x => h('option', { value: x }, x)))
      : h('input', Object.assign({ name: n, type: t, autocomplete: t === 'password' ? 'current-password' : 'off' }, req, t === 'number' ? { min: 1 } : {}));
    fe.append(h('label', {}, l, i));
  });
  const b = h('button', { class: 'btn', type: 'submit' }, f.submit || 'Submit');
  fe.append(b);
  fe.addEventListener('submit', async ev => {
    ev.preventDefault(); b.disabled = true;
    try { const r = await api(f.action, Object.fromEntries(new FormData(fe)), f.auth !== false); if (f.onOk) f.onOk(r); else { toast(f.ok || 'Saved'); fe.reset(); } done && done(r); }
    catch (e) { toast(e.message, true); }
    b.disabled = false;
  });
  return fe;
}

/* generic list: L = {action,payload,load,map,cols,acts,empty}; acts = [{label,action,payload(row),when(row),ask,then}] */
async function renderList(L, box) {
  box.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  try {
    let d = await (L.load ? L.load() : api(L.action, L.payload ? L.payload() : {}));
    if (L.map) d = L.map(d);
    const rows = Array.isArray(d) ? d : (d && d.items) || [], detail = h('div');
    box.replaceChildren(rows.length ? table(rows, L, () => renderList(L, box), detail) : h('p', { class: 'empty' }, L.empty || 'Nothing here yet.'), detail);
  } catch (e) { box.replaceChildren(h('p', { class: 'error' }, e.message)); }
}
function table(rows, L, refresh, detail) {
  const acts = L.acts || [];
  return h('div', { class: 'tw' }, h('table', {},
    h('thead', {}, h('tr', {}, L.cols.map(c => h('th', {}, c[1])), acts.length ? h('th', {}, 'Actions') : '')),
    h('tbody', {}, rows.map(r => h('tr', {}, L.cols.map(c => h('td', {}, r[c[0]] ?? '')),
      acts.length ? h('td', {}, acts.filter(a => !a.when || a.when(r)).map(a => h('button', { class: 'btn sm', type: 'button', onclick: act(a, r, refresh, detail) }, a.label))) : '')))));
}
function act(a, r, refresh, detail) {
  return async () => {
    const x = {};
    if (a.ask) { const v = await ask(a.ask[1], a.ask[2]); if (v === null) return; x[a.ask[0]] = v; }
    if (a.then) { const box = h('div'); detail.replaceChildren(h('h4', {}, a.then.title), box); return renderList(Object.assign({}, a.then, { load: () => api(a.action, a.payload(r)) }), box); }
    try { await api(a.action, Object.assign(a.payload(r), x)); toast('Done'); refresh(); } catch (e) { toast(e.message, true); }
  };
}

/* ---------- role views ---------- */
const FOODQ = { title: 'Food requests', list: { action: 'food.list', cols: C('id:ID,regionId:Region,householdSize:Household,need:Need,status:Status,createdAt:Created'),
  acts: [['Approve', 'Approved'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'food.review', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Pending' })) } };
const EMPQ = { title: 'Employer verification', list: { action: 'employer.pending', cols: C('id:ID,business:Business,city:City'), acts: [{ label: 'Verify', action: 'employer.verify', payload: r => ({ id: r.id }) }] } };
const T = (label, to, from, ask) => ({ label, action: 'payment.transition', payload: r => ({ id: r.id, to }), when: r => r.status === from, ask });
const PAYQ = { title: 'Payments', list: { action: 'payment.list', cols: C('id:ID,assignmentId:Assignment,clientAmount:Client (₹),workerAmount:Worker (₹),ngoAmount:NGO/platform (₹),status:Status,reference:Reference'),
  acts: [T('Approve', 'Approved', 'Awaiting Verification'), T('Start processing', 'Processing', 'Approved'), T('Mark paid', 'Paid', 'Processing', ['reference', 'Worker payout reference']), T('Mark failed', 'Failed', 'Processing')] } };
const REPQ = { title: 'Reconciliation', list: { action: 'payment.report', map: d => Object.entries(d).map(([s, v]) => Object.assign({ status: s }, v)), cols: C('status:Status,count:Payments,client:Client (₹),worker:Worker (₹),ngo:NGO/platform (₹)') } };
const ATT = { title: 'Attendance', cols: C('id:ID,date:Date,status:Status'), acts: [{ label: 'Verify', action: 'attendance.verify', payload: r => ({ id: r.id }), when: r => r.status === 'Submitted' }] };
const ASG = { title: 'Workers', cols: C('id:ID,city:City,status:Status'), acts: [
  { label: 'Attendance', action: 'attendance.list', payload: r => ({ assignmentId: r.id }), then: ATT },
  { label: 'Complete', action: 'assignment.complete', payload: r => ({ id: r.id }), when: r => r.status === 'Active' }] };
const APP = { title: 'Applicants', cols: C('id:ID,skills:Skills,experience:Experience,city:City,status:Status'),
  acts: [['Select', 'Selected'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'application.decide', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Applied' })) };
const PAYS = acts => ({ title: 'Payments', list: { action: 'payment.my', cols: C('id:ID,assignmentId:Assignment,amount:Amount (₹),status:Status'), acts } });

const DONATE = { title: 'Donate', note: 'Record a donation you have already made. An administrator verifies it. Never share a PIN or password.',
  forms: [{ title: 'Record a donation', action: 'donation.submit', fields: [['amount', 'Amount (₹)', 'number'], ['purpose', 'Purpose', 'select', ['General', 'Food assistance', 'Employment support']], ['reference', 'Payment reference (transaction ID)']] }],
  list: { title: 'My donations', action: 'donation.my', cols: C('id:ID,amount:Amount (₹),purpose:Purpose,status:Status,createdAt:Recorded') } };
const TRANSP = { title: 'Transparency', list: { title: 'Verified donations', action: 'donation.report', map: d => [{ purpose: 'All verified', amount: d.total, count: d.count }].concat(Object.entries(d.byPurpose).map(([k, v]) => ({ purpose: k, amount: v }))), cols: C('purpose:Purpose,amount:Verified amount (₹),count:Donations') } };
const DONQ = { title: 'Donations', list: { action: 'donation.list', cols: C('id:ID,amount:Amount (₹),purpose:Purpose,reference:Reference,status:Status,createdAt:Recorded'),
  acts: [['Verify', 'Verified'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'donation.verify', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Pending' })) } };
const ACTV = su => ({ title: 'Volunteer activities', forms: [{ title: 'Post an activity', action: 'activity.create', fields: [['title', 'Activity'], ['date', 'Date', 'date']].concat(su ? [['ngoId', 'NGO ID']] : []) }],
  list: { title: 'Activities', action: 'activity.manage.list', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO,status:Status'),
    acts: [{ label: 'Volunteers', action: 'activity.roster', payload: r => ({ activityId: r.id }), then: { title: 'Volunteers', cols: C('name:Name,city:City,skills:Skills,status:Status') } }] } });
const VOL = [{ title: 'My profile', forms: [{ title: 'Volunteer profile', action: 'volunteer.save', fields: [['city', 'City'], ['skills', 'Skills (optional)'], ['availability', 'Availability (optional)']] }] },
  { title: 'Activities', list: { action: 'activity.list', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO'), acts: [{ label: 'Join', action: 'activity.join', payload: r => ({ activityId: r.id }) }] } },
  { title: 'My activities', list: { action: 'activity.my', cols: C('id:ID,title:Activity,date:Date,status:Status') } }];

const VIEWS = {
  Beneficiary: [{ title: 'Food assistance', note: 'Food assistance is never conditional on working.',
    forms: [{ title: 'Request food assistance', action: 'food.request', fields: [['regionId', 'Region ID'], ['householdSize', 'Household size', 'number'], ['need', 'What do you need?', 'textarea'], ['ngoId', 'NGO ID (optional)']] }],
    list: { title: 'My requests', action: 'food.my', cols: C('id:ID,status:Status,householdSize:Household,need:Need,createdAt:Created') } }],
  Worker: [
    { title: 'My profile', note: 'Employment is voluntary. You will see pay, hours and duration before accepting any assignment.',
      forms: [{ title: 'Worker profile', action: 'worker.save', fields: [['city', 'City'], ['skills', 'Skills (optional)'], ['experience', 'Experience (optional)'], ['availability', 'Availability (optional)']] }] },
    { title: 'Browse jobs', list: { action: 'job.list', cols: C('id:ID,title:Job,business:Business,city:City,hours:Hours,duration:Duration,pay:Pay (₹)'), acts: [{ label: 'Apply', action: 'job.apply', payload: r => ({ jobId: r.id }) }] } },
    { title: 'Applications', list: { action: 'application.my', cols: C('id:ID,job:Job,status:Status,createdAt:Applied') } },
    { title: 'Assignments', note: 'Check the terms below before accepting an offer.', list: { action: 'assignment.my', cols: C('id:ID,title:Job,city:City,hours:Hours,duration:Duration,pay:Pay (₹),status:Status'), acts: [
      { label: 'Accept', action: 'assignment.respond', payload: r => ({ id: r.id, accept: true }), when: r => r.status === 'Offered' },
      { label: 'Decline', action: 'assignment.respond', payload: r => ({ id: r.id, accept: false }), when: r => r.status === 'Offered' },
      { label: 'Submit attendance', action: 'attendance.submit', payload: r => ({ assignmentId: r.id }), when: r => r.status === 'Active', ask: ['date', 'Date worked', 'date'] }] } },
    Object.assign(PAYS([]), { title: 'Payments' })],
  'Employer / Business': [
    { title: 'Business', note: 'An administrator must verify your business before you can post jobs.',
      forms: [{ title: 'Business details', action: 'employer.save', fields: [['business', 'Business name'], ['city', 'City']] }],
      list: { title: 'Status', action: 'employer.me', map: d => d ? [d] : [], cols: C('id:ID,business:Business,city:City,verified:Verified') } },
    { title: 'Post a job', note: 'Client rate is ₹550 per worker; what remains after worker pay is the NGO/platform allocation.',
      forms: [{ title: 'New job', action: 'job.create', fields: [['title', 'Job title'], ['city', 'Work location'], ['hours', 'Working hours'], ['duration', 'Duration'], ['workers', 'Workers needed', 'number'], ['pay', 'Pay per worker (₹, under 550)', 'number']] }] },
    { title: 'My jobs', list: { action: 'job.mine', cols: C('id:ID,title:Job,city:City,workers:Workers,pay:Pay (₹),status:Status'), acts: [
      { label: 'Applicants', action: 'application.list', payload: r => ({ jobId: r.id }), then: APP },
      { label: 'Workers', action: 'assignment.list', payload: r => ({ jobId: r.id }), then: ASG }] } },
    PAYS([{ label: 'Submit reference', action: 'payment.submitRef', payload: r => ({ id: r.id }), when: r => r.status === 'Pending', ask: ['reference', 'Payment reference'] }])],
  Donor: [DONATE, TRANSP], Volunteer: VOL,
  'Regional Administrator': [FOODQ, EMPQ], 'NGO Administrator': [FOODQ, ACTV(), TRANSP], 'NGO Staff': [FOODQ, ACTV()],
  'Super Administrator': [FOODQ, EMPQ, PAYQ, REPQ, DONQ, ACTV(true)]
};

function show(v, btn) {
  [...$('#nav').children].forEach(b => b.classList.toggle('on', b === btn));
  const m = $('#main'), box = h('div');
  m.replaceChildren(h('h2', {}, v.title), v.note ? h('p', { class: 'note' }, v.note) : '');
  (v.forms || []).forEach(f => m.append(form(f, () => v.list && renderList(v.list, box))));
  if (v.list) { m.append(h('h3', {}, v.list.title || 'Records'), box); renderList(v.list, box); }
}
function showAuth() {
  $('#shell').hidden = true; $('#auth').hidden = false;
  const login = form({ title: 'Sign in', action: 'auth.login', auth: false, submit: 'Sign in', fields: [['email', 'Email', 'email'], ['password', 'Password', 'password']],
    onOk: r => { S.token = r.token; S.user = r.user; save(); boot(); } });
  const reg = form({ title: 'Create account', action: 'auth.register', auth: false, submit: 'Register',
    fields: [['name', 'Full name'], ['email', 'Email', 'email'], ['phone', 'Phone (optional)', 'tel'], ['password', 'Password (10+ characters)', 'password'], ['role', 'I am a', 'select', ROLES], ['regionId', 'Region ID (optional)']],
    onOk: () => { toast('Account created. Please sign in.'); reg.hidden = true; login.hidden = false; } });
  reg.hidden = true;
  const sw = h('button', { class: 'link', type: 'button', onclick: () => { reg.hidden = !reg.hidden; login.hidden = !login.hidden; } }, 'Sign in / Create account');
  $('#auth-box').replaceChildren(login, reg, sw);
}
function boot() {
  if (!S.token || !S.user) return showAuth();
  $('#auth').hidden = true; $('#shell').hidden = false;
  $('#who').textContent = S.user.name + ' · ' + S.user.role;
  const vs = VIEWS[S.user.role] || [], nav = $('#nav');
  nav.replaceChildren(...vs.map((v, i) => h('button', { class: 'nav-btn', type: 'button', onclick: () => show(v, nav.children[i]) }, v.title)));
  vs.length ? show(vs[0], nav.children[0]) : $('#main').replaceChildren(h('p', { class: 'empty' }, 'Your dashboard for this role is not available yet.'));
}
async function logout(silent) { if (!silent) { try { await api('auth.logout'); } catch (e) {} } S.token = null; S.user = null; save(); boot(); }

$('#out').addEventListener('click', () => logout());
const net = () => { $('#offline').hidden = navigator.onLine; };
addEventListener('online', net); addEventListener('offline', net); net();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
})();
