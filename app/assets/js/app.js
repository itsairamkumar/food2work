(() => {
'use strict';
const CFG = window.F2W_CONFIG || {}, $ = s => document.querySelector(s);
const ROLES = ['Worker', 'Donor', 'Volunteer', 'Employer / Business'];
const h = (t, a = {}, ...k) => {
  const e = document.createElement(t);
  for (const n in a) n === 'class' ? e.className = a[n] : n.startsWith('on') ? e.addEventListener(n.slice(2), a[n]) : e.setAttribute(n, a[n]);
  k.flat().forEach(c => e.append(c instanceof Node ? c : String(c ?? ''))); // append() inserts text, never HTML
  return e;
};
const C = s => s.split(',').map(x => x.split(':'));
let uid = 0;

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
function toast(m, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: bad ? 'alert' : 'status' }, m);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}

function ask(label, type = 'text') {
  return new Promise(res => {
    const id = 'ask-' + (++uid);
    const titleId = id + '-title';
    const input = h('input', { id, type, required: '' });
    const dialog = h('dialog', { class: 'app-dialog', closedby: 'any', 'aria-labelledby': titleId },
      h('h1', { id: titleId }, 'Confirm details'),
      h('form', { method: 'dialog' },
        h('div', { class: 'field' }, h('label', { for: id }, label, h('span', { class: 'req-mark', 'aria-hidden': 'true' }, '*')), input),
        h('div', { class: 'dialog-actions' },
          h('button', { class: 'btn ghost', value: 'x', formnovalidate: '' }, 'Cancel'),
          h('button', { class: 'btn', value: 'ok' }, 'Confirm')
        )
      )
    );
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = e => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let downOutside = false;
      dialog.addEventListener('pointerdown', e => { downOutside = outside(e); });
      dialog.addEventListener('pointerup', e => { if (downOutside && outside(e)) dialog.close(''); });
    }
    dialog.addEventListener('close', () => { const v = dialog.returnValue === 'ok' ? input.value : null; dialog.returnValue = ''; dialog.remove(); res(v); });
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
}

function autoToken(name, type, isReg) {
  if (name === 'email') return isReg ? 'email' : 'username';
  if (name === 'name') return 'name';
  if (name === 'phone') return 'tel';
  if (name === 'city') return 'address-level2';
  if (type === 'password') return isReg ? 'new-password' : 'current-password';
  return 'off';
}

/* generic form: fields = [name, label, type, options] ; a label containing "optional" is not required */
function form(f, done) {
  const formId = 'f-' + (++uid);
  const titleId = formId + '-title';
  const isReg = f.action === 'auth.register';
  const fieldsBox = h('div', { class: 'form-fields' });
  const fe = h('form', { class: f.plain ? 'form' : 'card form', 'aria-labelledby': titleId },
    h('h2', { id: titleId }, f.title),
    fieldsBox
  );

  f.fields.forEach(([n, l, t = 'text', o]) => {
    const id = formId + '-' + n;
    const errId = id + '-err';
    const hintId = id + '-hint';
    const optional = /optional/i.test(l);
    const req = optional ? {} : { required: '' };
    const ac = autoToken(n, t, isReg);
    let control;
    if (t === 'textarea') {
      control = h('textarea', Object.assign({ id, name: n, rows: 3, maxlength: 500, 'data-error': errId }, req));
    } else if (t === 'select') {
      control = h('select', Object.assign({ id, name: n, 'data-error': errId }, req), o.map(x => h('option', { value: x }, x)));
    } else {
      const attrs = { id, name: n, type: t, autocomplete: ac, 'data-error': errId };
      if (t === 'email') { attrs.inputmode = 'email'; attrs.spellcheck = 'false'; }
      if (t === 'tel') { attrs.inputmode = 'tel'; }
      if (t === 'number') { attrs.min = 1; attrs.inputmode = 'numeric'; }
      if (t === 'password' && isReg) { attrs.minlength = 10; attrs['aria-describedby'] = hintId; }
      control = h('input', Object.assign(attrs, req));
    }

    const fieldDiv = h('div', { class: 'field' },
      h('label', { for: id }, l, optional ? '' : h('span', { class: 'req-mark', 'aria-hidden': 'true' }, '*'))
    );
    if (t === 'password' && isReg) {
      fieldDiv.append(h('span', { id: hintId, class: 'field-hint' }, 'Minimum 10 characters.'));
    }

    if (t === 'password') {
      const toggle = h('button', {
        type: 'button',
        class: 'pw-toggle',
        'aria-pressed': 'false',
        'aria-label': 'Show password'
      }, 'Show');
      toggle.addEventListener('click', () => {
        const shown = control.type === 'text';
        control.type = shown ? 'password' : 'text';
        toggle.setAttribute('aria-pressed', String(!shown));
        toggle.setAttribute('aria-label', shown ? 'Show password' : 'Hide password');
        toggle.textContent = shown ? 'Show' : 'Hide';
      });
      fieldDiv.append(h('div', { class: 'input-wrap' }, control, toggle));
    } else {
      fieldDiv.append(control);
    }

    fieldDiv.append(h('span', { id: errId, class: 'field-error' }, 'Please check this field before continuing.'));
    fieldsBox.append(fieldDiv);
  });

  const submitLabel = f.submit || 'Submit';
  const b = h('button', { class: 'btn', type: 'submit' }, submitLabel);
  fe.append(b);
  fe.addEventListener('submit', async ev => {
    ev.preventDefault();
    b.disabled = true;
    b.textContent = 'Submitting…';
    try {
      const r = await api(f.action, Object.fromEntries(new FormData(fe)), f.auth !== false);
      if (f.onOk) f.onOk(r);
      else { toast(f.ok || 'Saved'); fe.reset(); }
      done && done(r);
    } catch (e) { toast(e.message, true); }
    b.disabled = false;
    b.textContent = submitLabel;
  });
  return fe;
}

function filterForm(fields, apply) {
  const fe = h('form', { class: 'filter-form', 'aria-label': 'Filter results' });
  fields.forEach(([name, label, type = 'text', options]) => {
    let control;
    if (type === 'select') control = h('select', { name }, options.map(([value, text]) => h('option', { value }, text)));
    else control = h('input', Object.assign({ name, type, placeholder: label, 'aria-label': label }, type === 'number' ? { min: '0' } : {}));
    fe.append(h('label', {}, h('span', {}, label), control));
  });
  fe.append(h('button', { type: 'submit', class: 'btn sm' }, 'Filter jobs'));
  fe.addEventListener('submit', event => { event.preventDefault(); apply(Object.fromEntries(new FormData(fe))); });
  return fe;
}

const STATUS_KEYS = new Set(['status', 'verified']);
function badgeFor(val) {
  const s = String(val ?? '');
  const low = s.toLowerCase();
  let cls = '';
  if (['approved', 'verified', 'paid', 'active', 'selected', 'completed', 'true'].includes(low)) cls = ' is-good';
  else if (['pending', 'awaiting verification', 'processing', 'submitted', 'offered', 'applied'].includes(low)) cls = ' is-warn';
  else if (['rejected', 'failed', 'false', 'declined'].includes(low)) cls = ' is-bad';
  else cls = ' is-info';
  return h('span', { class: 'status-badge' + cls }, s);
}

/* generic list: L = {action,payload,load,map,cols,acts,empty}; acts = [{label,action,payload(row),when(row),ask,then}] */
async function renderList(L, box, state = { query: {} }) {
  box.replaceChildren(h('p', { class: 'muted' }, 'Loading records…'));
  try {
    let d = await (L.load ? L.load() : api(L.action, Object.assign({}, L.payload ? L.payload() : {}, state.query)));
    if (L.map) d = L.map(d);
    const rows = Array.isArray(d) ? d : (d && d.items) || [], detail = h('div', { class: 'detail-box' });
    box.replaceChildren(rows.length ? table(rows, L, () => renderList(L, box, state), detail) : h('p', { class: 'empty' }, L.empty || 'No records available yet.'), detail);
    filterCurrentView();
  } catch (e) { box.replaceChildren(h('p', { class: 'error', role: 'alert' }, e.message)); }
}

function table(rows, L, refresh, detail) {
  const acts = L.acts || [];
  const capId = 'cap-' + (++uid);
  const titleText = L.title || 'Records';
  return h('div', { class: 'tw', tabindex: '0', role: 'region', 'aria-labelledby': capId },
    h('table', {},
      h('caption', { id: capId }, titleText),
      h('thead', {}, h('tr', {},
        L.cols.map(c => h('th', { scope: 'col' }, c[1])),
        acts.length ? h('th', { scope: 'col' }, 'Actions') : ''
      )),
      h('tbody', {}, rows.map(r => h('tr', {},
        L.cols.map(c => {
          const val = r[c[0]] ?? '';
          const cellContent = STATUS_KEYS.has(c[0]) && val !== '' ? badgeFor(val) : String(val);
          return h('td', { 'data-label': c[1] }, cellContent);
        }),
        acts.length ? h('td', { 'data-label': 'Actions' },
          h('div', { class: 'action-cell' },
            acts.filter(a => !a.when || a.when(r)).map(a =>
              h('button', { class: 'btn sm', type: 'button', onclick: act(a, r, refresh, detail) }, a.label)
            )
          )
        ) : ''
      )))
    )
  );
}

function act(a, r, refresh, detail) {
  return async () => {
    const x = {};
    if (a.ask) { const v = await ask(a.ask[1], a.ask[2]); if (v === null) return; x[a.ask[0]] = v; }
    if (a.detail) {
      detail.replaceChildren(h('h4', {}, a.detailTitle || 'Request details'), ...a.detail(r).map(([label, value]) => h('p', {}, h('strong', {}, label), ` ${value || 'Not provided'}`)));
      return;
    }
    if (a.then) {
      const box = h('div');
      detail.replaceChildren(h('h4', {}, a.then.title), box);
      return renderList(Object.assign({}, a.then, { load: () => api(a.action, a.payload(r)) }), box);
    }
    try { await api(a.action, Object.assign(a.payload(r), x)); toast('Action completed'); refresh(); }
    catch (e) { toast(e.message, true); }
  };
}

/* ---------- role views (backend API contracts preserved verbatim) ---------- */
const FOODQ = { title: 'Food requests', list: { action: 'food.list', title: 'Food assistance requests', cols: C('id:ID,regionId:Region,ngoId:Assigned NGO,householdSize:Household,need:Need,status:Status,createdAt:Created'), acts: [
  { label: 'Details', detailTitle: 'Beneficiary request details', detail: r => [['Name', r.name], ['Mobile', r.phone], ['Email', r.email], ['Address', `${r.address || ''}, ${r.city || ''}, ${r.district || ''}, ${r.state || ''} ${r.pinCode || ''}`], ['Household size', r.householdSize], ['Monthly income', r.monthlyIncome], ['Employment status', r.employmentStatus], ['Emergency', r.emergency], ['Food need', r.need], ['GPS', r.lat && r.lng ? `${r.lat}, ${r.lng}` : 'Not shared']] },
  { label: 'Assign NGO', action: 'food.assign', payload: r => ({ id: r.id }), ask: ['ngoId', 'Registered NGO ID'], when: r => S.user.role === 'Super Administrator' && r.status === 'Pending' },
  { label: 'Approve', action: 'food.review', payload: r => ({ id: r.id, decision: 'Approved' }), when: r => ['Pending', 'Assigned'].includes(r.status) },
  { label: 'Reject', action: 'food.review', payload: r => ({ id: r.id, decision: 'Rejected' }), ask: ['note', 'Reason for rejection'], when: r => ['Pending', 'Assigned'].includes(r.status) }
] } };
const COMMUNITYQ = { title: 'Community referrals', note: 'Reports are private to the assigned NGO team. Share beneficiary details only with staff involved in verification.', list: { action: 'community.list', title: 'Community help reports', cols: C('id:ID,personName:Person,state:State,district:District,category:Help,status:Status,assignedNgo:NGO,createdAt:Reported'), acts: [
  { label: 'Details', detailTitle: 'Referral details', detail: r => [['Person', r.personName], ['Contact', r.phone], ['Address', `${r.address || ''}, ${r.city || ''}, ${r.district || ''}, ${r.state || ''} ${r.pinCode || ''}`], ['Help category', r.category], ['Situation', r.description], ['Family details', r.familyDetails], ['Anonymous report', r.anonymous], ['Reporter', r.reporterName], ['Reporter email', r.reporterEmail]] },
  { label: 'Assign NGO', action: 'community.assign', payload: r => ({ id: r.id }), ask: ['ngoId', 'Registered NGO ID'], when: r => !r.assignedNgo && !['Completed', 'Rejected'].includes(r.status) },
  { label: 'Verify', action: 'community.review', payload: r => ({ id: r.id, status: 'Verified' }), when: r => ['Assigned', 'Pending'].includes(r.status) },
  { label: 'Start follow-up', action: 'community.review', payload: r => ({ id: r.id, status: 'In Progress' }), when: r => ['Assigned', 'Verified'].includes(r.status) },
  { label: 'Complete', action: 'community.review', payload: r => ({ id: r.id, status: 'Completed' }), when: r => ['Verified', 'In Progress'].includes(r.status) },
  { label: 'Reject', action: 'community.review', payload: r => ({ id: r.id, status: 'Rejected' }), ask: ['note', 'Reason for rejection'], when: r => !['Completed', 'Rejected'].includes(r.status) }
] } };
const EMPQ = { title: 'Employer verification', list: { action: 'employer.pending', title: 'Pending employer verifications', cols: C('id:ID,business:Business,city:City'), acts: [{ label: 'Verify', action: 'employer.verify', payload: r => ({ id: r.id }) }] } };
const T = (label, to, from, ask) => ({ label, action: 'payment.transition', payload: r => ({ id: r.id, to }), when: r => r.status === from, ask });
const PAYQ = { title: 'Payments', list: { action: 'payment.list', title: 'Payment ledger queue', cols: C('id:ID,assignmentId:Assignment,clientAmount:Client (₹),workerAmount:Worker (₹),ngoAmount:NGO/platform (₹),status:Status,reference:Reference'),
  acts: [T('Approve', 'Approved', 'Awaiting Verification'), T('Start processing', 'Processing', 'Approved'), T('Mark paid', 'Paid', 'Processing', ['reference', 'Worker payout reference']), T('Mark failed', 'Failed', 'Processing')] } };
const REPQ = { title: 'Reconciliation', list: { action: 'payment.report', title: 'Payment reconciliation summary', map: d => Object.entries(d).map(([s, v]) => Object.assign({ status: s }, v)), cols: C('status:Status,count:Payments,client:Client (₹),worker:Worker (₹),ngo:NGO/platform (₹)') } };
const ATT = { title: 'Attendance', cols: C('id:ID,date:Date,status:Status'), acts: [{ label: 'Verify', action: 'attendance.verify', payload: r => ({ id: r.id }), when: r => r.status === 'Submitted' }] };
const ASG = { title: 'Workers', cols: C('id:ID,city:City,status:Status'), acts: [
  { label: 'Attendance', action: 'attendance.list', payload: r => ({ assignmentId: r.id }), then: ATT },
  { label: 'Complete', action: 'assignment.complete', payload: r => ({ id: r.id }), when: r => r.status === 'Active' }] };
const APP = { title: 'Applicants', cols: C('id:ID,skills:Skills,experience:Experience,city:City,status:Status'),
  acts: [['Select', 'Selected'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'application.decide', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Applied' })) };
const PAYS = acts => ({ title: 'Payments', list: { action: 'payment.my', title: 'My payment records', cols: C('id:ID,assignmentId:Assignment,amount:Amount (₹),status:Status'), acts } });

const DONATE = { title: 'Donate', note: 'Record a donation you have already made. An administrator verifies it. Never share a PIN or password.',
  forms: [{ title: 'Record a donation', action: 'donation.submit', fields: [['amount', 'Amount (₹)', 'number'], ['purpose', 'Purpose', 'select', ['General', 'Food assistance', 'Employment support']], ['reference', 'Payment reference (transaction ID)']] }],
  list: { title: 'My donations', action: 'donation.my', cols: C('id:ID,amount:Amount (₹),purpose:Purpose,status:Status,createdAt:Recorded') } };
const TRANSP = { title: 'Transparency', list: { title: 'Verified donations', action: 'donation.report', map: d => [{ purpose: 'All verified', amount: d.total, count: d.count }].concat(Object.entries(d.byPurpose).map(([k, v]) => ({ purpose: k, amount: v }))), cols: C('purpose:Purpose,amount:Verified amount (₹),count:Donations') } };
const DONQ = { title: 'Donations', list: { action: 'donation.list', title: 'Donation verification queue', cols: C('id:ID,amount:Amount (₹),purpose:Purpose,reference:Reference,status:Status,createdAt:Recorded'),
  acts: [['Verify', 'Verified'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'donation.verify', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Pending' })) } };
const SUPPORT = { title: 'Support', forms: [{ title: 'Open a support ticket', action: 'support.create', fields: [['category', 'Category', 'select', ['Food assistance', 'Employment', 'Account', 'Payment', 'Donation', 'Privacy', 'Other']], ['subject', 'Subject'], ['body', 'Describe the issue', 'textarea']] }],
  list: { title: 'My support tickets', action: 'support.my', cols: C('id:Ticket,category:Category,subject:Subject,status:Status,response:Latest response,updatedAt:Updated') } };
const SUPPORTQ = { title: 'Support inbox', list: { action: 'support.list', title: 'Open and resolved support tickets', cols: C('id:Ticket,userId:Account,category:Category,subject:Subject,status:Status,createdAt:Submitted'), acts: [
  { label: 'Reply / assign', action: 'support.update', payload: r => ({ id: r.id, status: 'In Progress' }), ask: ['response', 'Support response'] },
  { label: 'Resolve', action: 'support.update', payload: r => ({ id: r.id, status: 'Resolved' }), ask: ['response', 'Resolution response'], when: r => r.status !== 'Closed' },
  { label: 'Close', action: 'support.update', payload: r => ({ id: r.id, status: 'Closed' }), ask: ['response', 'Closure response'], when: r => r.status !== 'Closed' }
] } };
const NOTICES = { title: 'Notifications', list: { title: 'My notifications', action: 'notification.my', cols: C('message:Update,read:Read,createdAt:Received'), acts: [{ label: 'Mark read', action: 'notification.read', payload: r => ({ id: r.id }), when: r => r.read !== 'yes' }] } };
const OVERVIEW = { title: 'Platform overview', dashboard: true };
const NGOADMIN = { title: 'NGO partners', forms: [{ title: 'Register an NGO partner', action: 'ngo.create', fields: [['name', 'Organization name'], ['regionId', 'Region ID'], ['registrationNumber', 'Registration number (optional)'], ['address', 'Organization address (optional)'], ['contactEmail', 'Contact email (optional)', 'email'], ['contactPhone', 'Contact phone (optional)', 'tel']] }],
  list: { title: 'Registered NGO partners', action: 'ngo.list', cols: C('id:NGO ID,name:Organization,regionId:Region,registrationNumber:Registration,status:Status') } };
const STAFFADMIN = { title: 'Create staff account', forms: [{ title: 'Provision role access', action: 'admin.createStaff', fields: [['name', 'Full name'], ['email', 'Email', 'email'], ['password', 'Password (12+ characters)', 'password'], ['role', 'Role', 'select', ['Regional Administrator', 'NGO Partner', 'NGO Administrator', 'NGO Staff']], ['regionId', 'Region ID (optional)'], ['ngoId', 'Registered NGO ID (optional)']] }] };
const ACTV = su => ({ title: 'Volunteer activities', forms: [{ title: 'Post an activity', action: 'activity.create', fields: [['title', 'Activity'], ['date', 'Date', 'date']].concat(su ? [['ngoId', 'NGO ID']] : []) }],
  list: { title: 'Activities', action: 'activity.manage.list', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO,status:Status'),
    acts: [{ label: 'Volunteers', action: 'activity.roster', payload: r => ({ activityId: r.id }), then: { title: 'Volunteers', cols: C('name:Name,city:City,skills:Skills,status:Status') } }] } });
const VOL = [{ title: 'My profile', forms: [{ title: 'Volunteer profile', action: 'volunteer.save', fields: [['city', 'City'], ['skills', 'Skills (optional)'], ['availability', 'Availability (optional)']] }] },
  { title: 'Activities', list: { action: 'activity.list', title: 'Available volunteer activities', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO'), acts: [{ label: 'Join', action: 'activity.join', payload: r => ({ activityId: r.id }) }] } },
  { title: 'My activities', list: { action: 'activity.my', title: 'My joined activities', cols: C('id:ID,title:Activity,date:Date,status:Status') } }];

const VIEWS = {
  Beneficiary: [{ title: 'Food assistance', note: 'Food assistance is never conditional on working.',
    forms: [{ title: 'Request food assistance', action: 'food.request', fields: [['regionId', 'Region ID'], ['householdSize', 'Household size', 'number'], ['need', 'What do you need?', 'textarea'], ['ngoId', 'NGO ID (optional)']] }],
    list: { title: 'My requests', action: 'food.my', cols: C('id:ID,status:Status,householdSize:Household,need:Need,createdAt:Created') } }],
  Worker: [
    { title: 'My profile', note: 'Employment is voluntary. You will see pay, hours and duration before accepting any assignment.',
      forms: [{ title: 'Worker profile', action: 'worker.save', fields: [['city', 'Preferred city'], ['skills', 'Skills (optional)'], ['experience', 'Experience (optional)'], ['education', 'Education (optional)'], ['preferredCategory', 'Preferred job category (optional)'], ['expectedSalary', 'Expected monthly pay (₹, optional)', 'number'], ['availability', 'Work availability (optional)'], ['emergencyName', 'Emergency contact name (optional)'], ['emergencyPhone', 'Emergency contact number (optional)', 'tel']] }] },
    { title: 'Browse jobs', list: { action: 'job.list', title: 'Available jobs', filters: [['city', 'Location (optional)'], ['category', 'Category (optional)', 'select', [['', 'Any category'], ['Warehouse', 'Warehouse'], ['Hospitality', 'Hospitality'], ['Retail', 'Retail'], ['Construction', 'Construction'], ['Other', 'Other']]], ['minPay', 'Minimum daily pay (₹)', 'number'], ['maxPay', 'Maximum daily pay (₹)', 'number']], cols: C('id:ID,title:Job,category:Category,business:Business,city:City,skills:Skills,hours:Hours,duration:Duration,pay:Pay (₹),paymentFrequency:Payment schedule'), acts: [{ label: 'Apply', action: 'job.apply', payload: r => ({ jobId: r.id }) }] } },
    { title: 'Applications', list: { action: 'application.my', title: 'My applications', cols: C('id:ID,job:Job,status:Status,createdAt:Applied') } },
    { title: 'Assignments', note: 'Check the terms below before accepting an offer.', list: { action: 'assignment.my', title: 'My assignments', cols: C('id:ID,title:Job,city:City,hours:Hours,duration:Duration,pay:Pay (₹),status:Status'), acts: [
      { label: 'Accept', action: 'assignment.respond', payload: r => ({ id: r.id, accept: true }), when: r => r.status === 'Offered' },
      { label: 'Decline', action: 'assignment.respond', payload: r => ({ id: r.id, accept: false }), when: r => r.status === 'Offered' },
      { label: 'Submit attendance', action: 'attendance.submit', payload: r => ({ assignmentId: r.id }), when: r => r.status === 'Active', ask: ['date', 'Date worked', 'date'] }] } },
    Object.assign(PAYS([]), { title: 'Payments' })],
  'Employer / Business': [
    { title: 'Business', note: 'An administrator must verify your business before you can post jobs.',
      forms: [{ title: 'Business details', action: 'employer.save', fields: [['business', 'Business name'], ['category', 'Business category'], ['ownerName', 'Owner / contact person'], ['city', 'City'], ['address', 'Business address (optional)'], ['gstin', 'GSTIN (optional)'], ['contactEmail', 'Business email (optional)', 'email'], ['contactPhone', 'Business phone (optional)', 'tel']] }],
      list: { title: 'Status', action: 'employer.me', map: d => d ? [d] : [], cols: C('id:ID,business:Business,city:City,verified:Verified') } },
    { title: 'Post a job', note: 'Include clear duties, safety requirements, hours, duration and pay. Workers see these terms before applying.',
      forms: [{ title: 'New job', action: 'job.create', fields: [['title', 'Job title'], ['description', 'Job description', 'textarea'], ['category', 'Job category', 'select', ['Warehouse', 'Hospitality', 'Retail', 'Construction', 'Other']], ['skills', 'Required skills (optional)'], ['city', 'Work location'], ['hours', 'Working hours'], ['duration', 'Job duration'], ['experience', 'Experience requirement (optional)'], ['safety', 'Safety requirements (optional)'], ['workers', 'Workers needed', 'number'], ['pay', 'Pay per worker per day (₹)', 'number'], ['paymentFrequency', 'Payment frequency', 'select', ['Daily', 'Weekly', 'After verified work']], ['deadline', 'Application deadline (optional)', 'date']] }] },
    { title: 'My jobs', list: { action: 'job.mine', title: 'Posted jobs', cols: C('id:ID,title:Job,city:City,workers:Workers,pay:Pay (₹),status:Status'), acts: [
      { label: 'Applicants', action: 'application.list', payload: r => ({ jobId: r.id }), then: APP },
      { label: 'Workers', action: 'assignment.list', payload: r => ({ jobId: r.id }), then: ASG }] } },
    PAYS([{ label: 'Submit reference', action: 'payment.submitRef', payload: r => ({ id: r.id }), when: r => r.status === 'Pending', ask: ['reference', 'Payment reference'] }])],
  Donor: [DONATE, TRANSP], Volunteer: VOL,
  'Regional Administrator': [FOODQ, EMPQ], 'NGO Partner': [FOODQ, COMMUNITYQ, ACTV(), TRANSP], 'NGO Administrator': [FOODQ, COMMUNITYQ, ACTV(), TRANSP], 'NGO Staff': [FOODQ, COMMUNITYQ, ACTV()],
  'Super Administrator': [OVERVIEW, NGOADMIN, STAFFADMIN, FOODQ, COMMUNITYQ, EMPQ, PAYQ, REPQ, DONQ, SUPPORTQ, ACTV(true)]
};
Object.keys(VIEWS).forEach(role => VIEWS[role].push(NOTICES, SUPPORT));

const appShell = $('#shell');
const appSidebar = $('#app-sidebar');
const appMain = $('#main');
const appToggle = $('#app-sidebar-toggle');
const appClose = $('#app-sidebar-close');
const appScrim = $('#app-scrim');
const desktopMQ = window.matchMedia('(min-width: 861px)');
const viewSearchWrap = $('#view-search-wrap');
const viewSearch = $('#view-search');

function filterCurrentView() {
  const query = (viewSearch?.value || '').trim().toLowerCase();
  document.querySelectorAll('#main tbody tr').forEach(row => { row.hidden = !!query && !row.textContent.toLowerCase().includes(query); });
  document.querySelectorAll('#main .metric').forEach(metric => { metric.hidden = !!query && !metric.textContent.toLowerCase().includes(query); });
}
viewSearch?.addEventListener('input', filterCurrentView);

function syncAppSidebar(open, returnFocus = false) {
  if (!appShell || !appSidebar || !appToggle) return;
  const isDesk = desktopMQ.matches;
  if (isDesk) {
    appShell.classList.remove('sidebar-open');
    appShell.classList.toggle('sidebar-collapsed', !open);
    appSidebar.inert = false;
    if (appMain) appMain.inert = false;
    if (appScrim) appScrim.hidden = true;
  } else {
    appShell.classList.remove('sidebar-collapsed');
    appShell.classList.toggle('sidebar-open', open);
    appSidebar.inert = !open;
    if (appMain) appMain.inert = open;
    if (appScrim) appScrim.hidden = !open;
  }
  appToggle.setAttribute('aria-expanded', String(open));
  appToggle.setAttribute(
    'aria-label',
    isDesk
      ? (open ? 'Collapse sidebar to icons' : 'Expand sidebar with labels')
      : (open ? 'Close navigation menu' : 'Open navigation menu')
  );
  const lbl = appToggle.querySelector('.sidebar-toggle-label');
  if (lbl) lbl.textContent = isDesk ? (open ? 'Collapse' : 'Expand') : (open ? 'Close' : 'Menu');
  if (open && !isDesk) appClose?.focus();
  else if (!open && !isDesk && returnFocus) appToggle.focus();
}

appToggle?.addEventListener('click', () => {
  const isOpen = desktopMQ.matches
    ? !appShell.classList.contains('sidebar-collapsed')
    : appShell.classList.contains('sidebar-open');
  syncAppSidebar(!isOpen, false);
});
appClose?.addEventListener('click', () => syncAppSidebar(false, true));
appScrim?.addEventListener('click', () => syncAppSidebar(false, true));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !desktopMQ.matches && appShell?.classList.contains('sidebar-open')) {
    syncAppSidebar(false, true);
  }
});
desktopMQ.addEventListener('change', () => syncAppSidebar(false));

function show(v, btn) {
  [...$('#nav').children].forEach(b => {
    const active = b === btn;
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (!desktopMQ.matches) syncAppSidebar(false, false);
  document.title = `${v.title} | Food2Work App`;
  if (viewSearchWrap) viewSearchWrap.hidden = !v.list && !v.dashboard;
  if (viewSearch) viewSearch.value = '';
  const m = $('#main'), box = h('div');
  m.replaceChildren(
    h('div', { class: 'view-header' }, h('h1', {}, v.title)),
    v.note ? h('p', { class: 'note' }, v.note) : ''
  );
  (v.forms || []).forEach(f => m.append(form(f, () => v.list && renderList(v.list, box))));
  if (v.dashboard) { m.append(box); renderOverview(box); return; }
  if (v.list) {
    const state = { query: {} };
    if (v.list.filters) m.append(filterForm(v.list.filters, query => { state.query = query; renderList(v.list, box, state); }));
    m.append(h('section', { class: 'records-section' }, h('h2', { class: 'records-title' }, v.list.title || 'Records'), box));
    renderList(v.list, box, state);
  }
}

async function renderOverview(box) {
  box.replaceChildren(h('p', { class: 'muted' }, 'Loading platform totals…'));
  try {
    const data = await api('admin.overview');
    const cards = [
      ['Users', data.totalUsers], ['Beneficiary requests', data.totalBeneficiaries], ['Community reports', data.communityRequests],
      ['Workers', data.totalWorkers], ['Employers', data.totalEmployers], ['NGO partners', data.totalNGOs], ['Donors', data.totalDonors],
      ['Verified donations', `₹${Number(data.totalDonations || 0).toLocaleString('en-IN')}`], ['Active jobs', data.activeJobs],
      ['Completed assignments', data.completedJobs], ['Pending reviews', data.pendingVerifications], ['Payments in progress', data.pendingPayments]
    ].map(([label, value]) => h('article', { class: 'metric' }, h('span', {}, label), h('strong', {}, String(value ?? 0))));
    const activity = data.recentActivity || [];
    const activityList = activity.length ? h('ol', { class: 'activity-list' }, activity.map(item => h('li', {},
      h('strong', {}, item.action || 'Activity'), h('span', {}, `${item.entity || 'Platform'} · ${item.role || 'System'}`), h('time', {}, item.createdAt || '')
    ))) : h('p', { class: 'empty' }, 'No recent platform activity.');
    box.replaceChildren(h('section', { class: 'dashboard-section' }, h('h2', {}, 'Platform at a glance'), h('div', { class: 'metrics-grid' }, cards)),
      h('section', { class: 'dashboard-section' }, h('h2', {}, 'Recent activity'), activityList));
  } catch (error) { box.replaceChildren(h('p', { class: 'error', role: 'alert' }, error.message)); }
}

function showAuth() {
  document.title = 'Sign in | Food2Work App';
  $('#shell').hidden = true; $('#auth').hidden = false;
  const login = form({ plain: true, title: 'Sign in to your account', action: 'auth.login', auth: false, submit: 'Sign in', fields: [['email', 'Email', 'email'], ['password', 'Password', 'password']],
    onOk: r => { S.token = r.token; S.user = r.user; save(); boot(); } });
  const reg = form({ plain: true, title: 'Create a pilot account', action: 'auth.register', auth: false, submit: 'Create account',
    fields: [['name', 'Full name'], ['email', 'Email', 'email'], ['phone', 'Phone (optional)', 'tel'], ['password', 'Password', 'password'], ['role', 'I am a', 'select', ROLES], ['regionId', 'Region ID (optional)']],
    onOk: () => { toast('Account created. Please sign in.'); switchAuth(false); } });
  reg.hidden = true;

  const tLogin = h('button', { class: 'auth-tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, 'Sign in');
  const tReg = h('button', { class: 'auth-tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, 'Create account');
  const switchAuth = (showReg) => {
    login.hidden = showReg;
    reg.hidden = !showReg;
    tLogin.setAttribute('aria-selected', String(!showReg));
    tReg.setAttribute('aria-selected', String(showReg));
  };
  tLogin.addEventListener('click', () => switchAuth(false));
  tReg.addEventListener('click', () => switchAuth(true));

  const tabs = h('div', { class: 'auth-tabs', role: 'tablist', 'aria-label': 'Authentication mode' }, tLogin, tReg);
  $('#auth-box').replaceChildren(tabs, login, reg);
}

function navIconSvg(title) {
  const name = title.toLowerCase();
  const icons = [
    [/overview|dashboard/, 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    [/profile|business/, 'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8'],
    [/job|browse/, 'M3 10h18v10H3zM8 10V7a4 4 0 0 1 8 0v3M7 15h.01M12 15h.01M17 15h.01'],
    [/application|report|community|referral/, 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7'],
    [/assignment|worker|staff|partner/, 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6'],
    [/payment|donat|transparency|reconcil/, 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6'],
    [/food/, 'M4 8h16l-2 12H6zM9 8V5h6v3M8 12h8'],
    [/notification/, 'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4'],
    [/support/, 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9.5 9a2.5 2.5 0 1 1 4.3 1.8c-1.1 1.1-1.8 1.2-1.8 3.2M12 18h.01'],
    [/activity|volunteer/, 'M3 12h4l3-8 4 16 3-8h4'],
    [/employer|verification/, 'M4 21V7l8-4 8 4v14M9 21v-6h6v6M8 10h.01M16 10h.01'],
    [/default/, 'M4 7h16M4 12h16M4 17h10']
  ];
  const d = (icons.find(([pattern]) => pattern.test(name)) || icons[icons.length - 1])[1];
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.7');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}

function boot() {
  if (!S.token || !S.user) return showAuth();
  $('#auth').hidden = true; $('#shell').hidden = false;
  syncAppSidebar(false);
  $('#who').replaceChildren(
    h('span', {}, S.user.name),
    h('span', { class: 'who-role' }, S.user.role)
  );
  const vs = VIEWS[S.user.role] || [], nav = $('#nav');
  nav.replaceChildren(...vs.map((v, i) => h('button', {
    class: 'nav-btn',
    type: 'button',
    title: v.title,
    onclick: () => show(v, nav.children[i])
  }, h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, navIconSvg(v.title)), h('span', { class: 'nav-label' }, v.title))));
  vs.length ? show(vs[0], nav.children[0]) : $('#main').replaceChildren(h('p', { class: 'empty' }, 'Your dashboard for this role is not available yet.'));
}

async function logout(silent) { if (!silent) { try { await api('auth.logout'); } catch (e) {} } S.token = null; S.user = null; save(); boot(); }

$('#out').addEventListener('click', () => logout());
const net = () => { $('#offline').hidden = navigator.onLine; };
addEventListener('online', net); addEventListener('offline', net); net();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
})();
