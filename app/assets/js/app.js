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

const inFlight = new Map();
const readCache = new Map();
const READ_CACHE_TTL = 25000;
const refCache = { ngos: null, ts: 0 };
const READ_ACTIONS = new Set([
  'auth.me', 'auth.sessions', 'admin.overview', 'admin.storage', 'ngo.list', 'community.list', 'support.my', 'support.list',
  'notification.my', 'food.my', 'food.list', 'worker.me', 'worker.experience', 'employer.me', 'employer.pending',
  'job.list', 'application.my', 'application.list', 'assignment.my', 'payment.my', 'payment.list',
  'payment.report', 'donation.my', 'donation.list', 'donation.report', 'volunteer.me',
  'activity.list', 'activity.manage.list', 'activity.my', 'activity.roster', 'job.mine',
  'assignment.list', 'attendance.list'
]);

function warmBackend() {
  if (/^https:\/\/script\.google\.com\//.test(CFG.API_URL || '') && navigator.onLine) {
    fetch(`${CFG.API_URL}?action=ping`, { mode: 'no-cors', credentials: 'omit' }).catch(() => {});
  }
}

async function api(action, payload = {}, auth = true, fresh = false) {
  if (!/^https:\/\/script\.google\.com\//.test(CFG.API_URL || '')) throw new Error('API URL is not configured (assets/js/config.js)');
  if (!navigator.onLine) throw new Error('You are offline');
  const isRead = READ_ACTIONS.has(action);
  const cacheKey = isRead ? `${action}:${auth ? S.token || '' : ''}:${JSON.stringify(payload)}` : null;

  if (cacheKey && !fresh) {
    const cached = readCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < READ_CACHE_TTL) return cached.data;
  }
  if (cacheKey && inFlight.has(cacheKey)) return inFlight.get(cacheKey);

  const reqPromise = (async () => {
    const r = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, requestId: crypto.randomUUID(), token: auth ? S.token : undefined, payload })
    });
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('Service temporarily unavailable. Please try again.'); }
    if (!j.success) {
      if (j.errorCode === 'UNAUTHENTICATED') logout(true);
      throw new Error(j.message || 'Request failed');
    }
    if (cacheKey) {
      readCache.set(cacheKey, { data: j.data, ts: Date.now() });
    } else {
      // Clear cached reads after any state-changing mutation to prevent stale UI data.
      readCache.clear();
      if (action === 'ngo.create') { refCache.ngos = null; refCache.ts = 0; }
    }
    return j.data;
  })();

  if (cacheKey) {
    inFlight.set(cacheKey, reqPromise);
    try { return await reqPromise; } finally { inFlight.delete(cacheKey); }
  }
  return reqPromise;
}

async function getNgosCached() {
  if (refCache.ngos && Date.now() - refCache.ts < 60000) return refCache.ngos;
  try {
    const list = await api('ngo.list');
    refCache.ngos = Array.isArray(list) ? list : (list && list.items) || [];
    refCache.ts = Date.now();
    return refCache.ngos;
  } catch (e) {
    return [];
  }
}

function toast(m, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: bad ? 'alert' : 'status' }, m);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4200);
}

function formatDate(iso) {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function ask(label, type = 'text', options = null) {
  return new Promise(res => {
    const id = 'ask-' + (++uid);
    const titleId = id + '-title';
    const control = options && options.length
      ? h('select', { id, required: '' },
          h('option', { value: '' }, 'Choose one…'),
          options.map(([val, text]) => h('option', { value: val }, text))
        )
      : h('input', Object.assign({ id, type, required: '' }, type === 'date' ? { max: new Date().toISOString().slice(0, 10) } : {}));
    const dialog = h('dialog', { class: 'app-dialog', closedby: 'any', 'aria-labelledby': titleId },
      h('h1', { id: titleId }, 'Confirm details'),
      h('form', { method: 'dialog' },
        h('div', { class: 'field' }, h('label', { for: id }, label, h('span', { class: 'req-mark', 'aria-hidden': 'true' }, '*')), control),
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
    dialog.addEventListener('close', () => {
      const v = dialog.returnValue === 'ok' ? control.value : null;
      dialog.returnValue = '';
      dialog.remove();
      res(v);
    });
    document.body.append(dialog);
    dialog.showModal();
    control.focus();
  });
}

function autoToken(name, type, isReg) {
  if (name === 'email') return isReg ? 'email' : 'username';
  if (name === 'name') return 'name';
  if (name === 'phone' || name === 'contactPhone' || name === 'emergencyPhone') return 'tel';
  if (name === 'city') return 'address-level2';
  if (name === 'address') return 'street-address';
  if (type === 'password') return isReg ? 'new-password' : 'current-password';
  return 'off';
}

function validateControl(control, errEl) {
  if (typeof control.setCustomValidity === 'function') {
    const isTextLike = control.tagName === 'TEXTAREA' || (control.tagName === 'INPUT' && !['password', 'select-one', 'date', 'number', 'checkbox'].includes(control.type));
    if (isTextLike && control.required && control.value && !control.value.trim()) {
      control.setCustomValidity('Please enter a non-empty value.');
    } else {
      control.setCustomValidity('');
    }
  }
  const valid = control.checkValidity();
  if (valid) {
    control.removeAttribute('aria-invalid');
    errEl.textContent = '';
  } else {
    control.setAttribute('aria-invalid', 'true');
    errEl.textContent = control.validationMessage || 'Please check this field before continuing.';
  }
  return valid;
}

/* generic form: fields = [name, label, type, options] ; a label containing "optional" is not required */
function form(f, done) {
  const formId = 'f-' + (++uid);
  const titleId = formId + '-title';
  const isReg = f.action === 'auth.register';
  const isStaff = f.action === 'admin.createStaff';
  const isResetConf = f.action === 'auth.reset.confirm';
  const fieldsBox = h('div', { class: 'form-fields' });
  const fe = h('form', { class: f.plain ? 'form' : 'card form', 'aria-labelledby': titleId, novalidate: '' },
    h('h2', { id: titleId }, f.title),
    fieldsBox
  );

  const controls = [];
  f.fields.forEach(([n, l, t = 'text', o]) => {
    const id = formId + '-' + n;
    const errId = id + '-err';
    const hintId = id + '-hint';
    const optional = /optional/i.test(l);
    const req = optional ? {} : { required: '' };
    const ac = autoToken(n, t, isReg || isStaff);
    let control;
    if (t === 'textarea') {
      control = h('textarea', Object.assign({ id, name: n, rows: 3, maxlength: 500, 'aria-describedby': errId }, req));
    } else if (t === 'select') {
      control = h('select', Object.assign({ id, name: n, 'aria-describedby': errId }, req), o.map(x => {
        const val = Array.isArray(x) ? x[0] : x;
        const txt = Array.isArray(x) ? x[1] : x;
        return h('option', { value: val }, txt);
      }));
    } else {
      const attrs = { id, name: n, type: t, autocomplete: ac, 'aria-describedby': errId };
      if (t === 'email') { attrs.inputmode = 'email'; attrs.spellcheck = 'false'; attrs.autocapitalize = 'none'; attrs.autocorrect = 'off'; }
      if (t === 'tel') { attrs.inputmode = 'tel'; }
      if (t === 'number') { attrs.min = 1; attrs.inputmode = 'numeric'; }
      if (n === 'code' && isResetConf) { attrs.inputmode = 'numeric'; attrs.maxlength = 6; attrs.pattern = '[0-9]{6}'; }
      if (t === 'password' && (isReg || isStaff || isResetConf)) { attrs.minlength = isStaff ? 12 : 10; attrs['aria-describedby'] = `${hintId} ${errId}`; }
      control = h('input', Object.assign(attrs, req));
    }

    const errSpan = h('span', { id: errId, class: 'field-error', role: 'status' }, '');
    let touched = false;
    control.addEventListener('blur', () => { touched = true; validateControl(control, errSpan); });
    control.addEventListener('input', () => {
      if (touched || control.hasAttribute('aria-invalid')) validateControl(control, errSpan);
    });
    control.addEventListener('change', () => {
      if (touched || control.hasAttribute('aria-invalid')) validateControl(control, errSpan);
    });
    controls.push({ control, errSpan });

    const fieldDiv = h('div', { class: 'field' },
      h('label', { for: id }, l, optional ? '' : h('span', { class: 'req-mark', 'aria-hidden': 'true' }, '*'))
    );
    if (t === 'password' && (isReg || isStaff || isResetConf)) {
      fieldDiv.append(h('span', { id: hintId, class: 'field-hint' }, `Minimum ${isStaff ? 12 : 10} characters.`));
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

    fieldDiv.append(errSpan);
    fieldsBox.append(fieldDiv);
  });

  if (f.prefillAction) {
    api(f.prefillAction).then(saved => {
      if (!saved) return;
      controls.forEach(({ control }) => {
        const val = saved[control.name];
        if (val !== undefined && val !== '' && !control.value) control.value = val;
      });
    }).catch(() => {});
  }

  const submitLabel = f.submit || 'Submit';
  const b = h('button', { class: 'btn', type: 'submit' }, submitLabel);
  fe.append(b);
  fe.addEventListener('submit', async ev => {
    ev.preventDefault();
    let firstBad = null;
    controls.forEach(({ control, errSpan }) => {
      if (!validateControl(control, errSpan) && !firstBad) firstBad = control;
    });
    if (firstBad) { firstBad.focus(); return; }
    b.disabled = true;
    b.textContent = 'Submitting…';
    try {
      const r = await api(f.action, Object.fromEntries(new FormData(fe)), f.auth !== false);
      if (f.onOk) f.onOk(r);
      else {
        toast(f.ok || 'Saved successfully');
        if (!f.keepValues) fe.reset();
        controls.forEach(({ control, errSpan }) => { control.removeAttribute('aria-invalid'); errSpan.textContent = ''; });
      }
      done && done(r);
    } catch (e) { toast(e.message, true); }
    b.disabled = false;
    b.textContent = submitLabel;
  });
  return fe;
}

function filterForm(fields, apply, submitLabel = 'Apply filters') {
  const fe = h('form', { class: 'filter-form', 'aria-label': 'Filter results' });
  fields.forEach(([name, label, type = 'text', options]) => {
    let control;
    if (type === 'select') control = h('select', { name }, options.map(([value, text]) => h('option', { value }, text)));
    else control = h('input', Object.assign({ name, type, placeholder: label, 'aria-label': label }, type === 'number' ? { min: '0' } : {}));
    fe.append(h('label', {}, h('span', {}, label), control));
  });
  fe.append(h('button', { type: 'submit', class: 'btn sm' }, submitLabel));
  fe.addEventListener('submit', event => { event.preventDefault(); apply(Object.fromEntries(new FormData(fe))); });
  return fe;
}

const STATUS_KEYS = new Set(['status', 'verified', 'read', 'emergency', 'recommended']);
function badgeFor(val, key = '') {
  const s = String(val ?? '');
  const low = s.toLowerCase();
  if (key === 'emergency') {
    return low === 'yes'
      ? h('span', { class: 'status-badge is-urgent' }, 'URGENT')
      : h('span', { class: 'status-badge' }, 'Standard');
  }
  if (key === 'recommended') {
    return low === 'recommended'
      ? h('span', { class: 'status-badge is-rec' }, 'Recommended')
      : h('span', { class: 'status-badge' }, s);
  }
  let cls = '';
  if (['approved', 'verified', 'paid', 'active', 'selected', 'completed', 'resolved', 'joined', 'yes', 'true'].includes(low)) cls = ' is-good';
  else if (['pending', 'awaiting verification', 'processing', 'submitted', 'offered', 'applied', 'assigned', 'in progress', 'open', 'no'].includes(low)) cls = ' is-warn';
  else if (['rejected', 'failed', 'false', 'declined', 'disputed', 'closed'].includes(low)) cls = ' is-bad';
  else cls = ' is-info';
  return h('span', { class: 'status-badge' + cls }, s);
}

function renderSkeleton() {
  return h('div', { class: 'skeleton-box', 'aria-busy': 'true', 'aria-label': 'Loading records' },
    h('div', { class: 'skeleton-line short' }),
    h('div', { class: 'skeleton-line' }),
    h('div', { class: 'skeleton-line' })
  );
}

function renderOverviewSkeleton() {
  return h('div', { class: 'dashboard-wrap', 'aria-busy': 'true', 'aria-label': 'Loading platform overview' },
    h('div', { class: 'kpi-strip' }, Array.from({ length: 7 }, (_, i) =>
      h('div', { class: 'skeleton-kpi' + (i === 6 ? ' is-featured' : '') },
        h('div', { class: 'skeleton-line short' }),
        h('div', { class: 'skeleton-line' })
      )
    )),
    h('div', { class: 'skeleton-box skeleton-bento' },
      h('div', { class: 'skeleton-line short' }),
      h('div', { class: 'skeleton-line' }),
      h('div', { class: 'skeleton-line' })
    )
  );
}

/* generic list: L = {action,payload,load,map,cols,acts,empty,bulkAct}; acts = [{label,action,payload(row),when(row),ask,askNgo,then}] */
async function renderList(L, box, state = { query: {}, page: 1 }, fresh = false) {
  box.replaceChildren(renderSkeleton());
  try {
    const reqPayload = Object.assign({}, L.payload ? L.payload() : {}, state.query);
    if (state.page && state.page > 1) reqPayload.page = state.page;
    const raw = await (L.load ? L.load() : api(L.action, reqPayload, true, fresh));
    const d = L.map ? L.map(raw) : raw;
    const isPaginated = d && !Array.isArray(d) && Array.isArray(d.items) && typeof d.total === 'number';
    const rows = Array.isArray(d) ? d : (d && d.items) || [];
    const detail = h('div', { class: 'detail-box' });
    const nodes = [];
    if (L.summary) {
      const sumNode = L.summary(raw);
      if (sumNode) nodes.push(sumNode);
    }

    if (L.bulkAct && rows.some(L.bulkAct.when)) {
      const bulkBtn = h('button', { class: 'btn ghost sm', type: 'button' }, L.bulkAct.label);
      bulkBtn.addEventListener('click', async () => {
        bulkBtn.disabled = true;
        try {
          const res = await api(L.bulkAct.action, {});
          toast(L.bulkAct.ok || 'Updated');
          if (L.bulkAct.onDone) { L.bulkAct.onDone(res); bulkBtn.disabled = false; }
          else renderList(L, box, state);
        } catch (e) { toast(e.message, true); bulkBtn.disabled = false; }
      });
      nodes.push(h('div', { class: 'records-head' }, h('span'), bulkBtn));
    }

    if (rows.length) {
      nodes.push(table(rows, L, () => renderList(L, box, state), detail));
    } else {
      nodes.push(h('p', { class: 'empty' }, L.empty || 'No records available yet.'));
    }

    if (isPaginated && d.total > d.pageSize) {
      const totalPages = Math.max(1, Math.ceil(d.total / d.pageSize));
      const curPage = d.page || state.page || 1;
      const prevBtn = h('button', { class: 'btn ghost sm', type: 'button', ...(curPage <= 1 ? { disabled: '' } : {}) }, 'Previous');
      const nextBtn = h('button', { class: 'btn ghost sm', type: 'button', ...(curPage >= totalPages ? { disabled: '' } : {}) }, 'Next');
      prevBtn.addEventListener('click', () => { state.page = curPage - 1; renderList(L, box, state); });
      nextBtn.addEventListener('click', () => { state.page = curPage + 1; renderList(L, box, state); });
      nodes.push(h('nav', { class: 'pagination-bar', 'aria-label': 'Table pagination' },
        h('span', {}, `Showing page ${curPage} of ${totalPages} (${d.total} total)`),
        h('div', { class: 'pagination-controls' }, prevBtn, nextBtn)
      ));
    }

    nodes.push(detail);
    box.replaceChildren(...nodes);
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
        L.cols.map((c, idx) => {
          const val = r[c[0]] ?? '';
          const formatted = (c[0] === 'createdAt' || c[0] === 'updatedAt') ? formatDate(val) : String(val);
          const cellContent = STATUS_KEYS.has(c[0]) && val !== '' ? badgeFor(val, c[0]) : formatted;
          return idx === 0
            ? h('th', { scope: 'row', 'data-label': c[1] }, cellContent)
            : h('td', { 'data-label': c[1] }, cellContent);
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
  return async ev => {
    const btn = ev?.currentTarget;
    const x = {};
    if (a.ask) {
      let opts = null;
      if (a.ask[0] === 'ngoId' && S.user && S.user.role === 'Super Administrator') {
        const ngos = await getNgosCached();
        const active = ngos.filter(n => n.status === 'Active');
        if (active.length) opts = active.map(n => [n.id, `${n.name} (${n.id} · ${n.regionId})`]);
      }
      const v = await ask(a.ask[1], a.ask[2], opts);
      if (v === null || v === '') return;
      x[a.ask[0]] = v;
    }
    if (a.detail) {
      const items = a.detail(r).map(([label, value]) =>
        h('div', { class: 'detail-item' }, h('dt', {}, label), h('dd', {}, value || 'Not provided'))
      );
      detail.replaceChildren(h('h4', {}, a.detailTitle || 'Request details'), h('dl', { class: 'detail-grid' }, items));
      detail.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (a.then) {
      const box = h('div');
      detail.replaceChildren(h('h4', {}, a.then.title), box);
      return renderList(Object.assign({}, a.then, { load: () => api(a.action, a.payload(r)) }), box);
    }
    if (btn) btn.disabled = true;
    try { await api(a.action, Object.assign(a.payload(r), x)); toast('Action completed'); refresh(); }
    catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
  };
}

/* ---------- role views (backend API contracts preserved verbatim) ---------- */
const FOODQ = { title: 'Food requests', list: { action: 'food.list', title: 'Food assistance requests',
  filters: [['status', 'Status', 'select', [['', 'All statuses'], ['Pending', 'Pending'], ['Assigned', 'Assigned'], ['Approved', 'Approved'], ['Rejected', 'Rejected']]]],
  filterLabel: 'Filter',
  cols: C('id:ID,emergency:Priority,regionId:Region,ngoId:Assigned NGO,householdSize:Household,need:Need,status:Status,createdAt:Created'), acts: [
  { label: 'Details', detailTitle: 'Beneficiary request details', detail: r => [['Name', r.name], ['Mobile', r.phone], ['Email', r.email], ['Address', `${r.address || ''}, ${r.city || ''}, ${r.district || ''}, ${r.state || ''} ${r.pinCode || ''}`], ['Household size', r.householdSize], ['Monthly income', r.monthlyIncome], ['Employment status', r.employmentStatus], ['Emergency', r.emergency], ['Food need', r.need], ['GPS', r.lat && r.lng ? `${r.lat}, ${r.lng}` : 'Not shared']] },
  { label: 'Assign NGO', action: 'food.assign', payload: r => ({ id: r.id }), ask: ['ngoId', 'Registered NGO'], when: r => S.user.role === 'Super Administrator' && r.status === 'Pending' },
  { label: 'Approve', action: 'food.review', payload: r => ({ id: r.id, decision: 'Approved' }), when: r => ['Pending', 'Assigned'].includes(r.status) },
  { label: 'Reject', action: 'food.review', payload: r => ({ id: r.id, decision: 'Rejected' }), ask: ['note', 'Reason for rejection'], when: r => ['Pending', 'Assigned'].includes(r.status) }
] } };
const COMMUNITYQ = { title: 'Community referrals', note: 'Reports are private to the assigned NGO team. Share beneficiary details only with staff involved in verification.', list: { action: 'community.list', title: 'Community help reports', cols: C('id:ID,personName:Person,state:State,district:District,category:Help,status:Status,assignedNgo:NGO,createdAt:Reported'), acts: [
  { label: 'Details', detailTitle: 'Referral details', detail: r => [['Person', r.personName], ['Contact', r.phone], ['Address', `${r.address || ''}, ${r.city || ''}, ${r.district || ''}, ${r.state || ''} ${r.pinCode || ''}`], ['Help category', r.category], ['Situation', r.description], ['Family details', r.familyDetails], ['Anonymous report', r.anonymous], ['Reporter', r.reporterName], ['Reporter email', r.reporterEmail]] },
  { label: 'Assign NGO', action: 'community.assign', payload: r => ({ id: r.id }), ask: ['ngoId', 'Registered NGO'], when: r => S.user.role === 'Super Administrator' && !r.assignedNgo && !['Completed', 'Rejected'].includes(r.status) },
  { label: 'Verify', action: 'community.review', payload: r => ({ id: r.id, status: 'Verified' }), when: r => ['Assigned', 'Pending'].includes(r.status) },
  { label: 'Start follow-up', action: 'community.review', payload: r => ({ id: r.id, status: 'In Progress' }), when: r => ['Assigned', 'Verified'].includes(r.status) },
  { label: 'Complete', action: 'community.review', payload: r => ({ id: r.id, status: 'Completed' }), when: r => ['Verified', 'In Progress'].includes(r.status) },
  { label: 'Reject', action: 'community.review', payload: r => ({ id: r.id, status: 'Rejected' }), ask: ['note', 'Reason for rejection'], when: r => !['Completed', 'Rejected'].includes(r.status) }
] } };
const EMPQ = { title: 'Employer verification', list: { action: 'employer.pending', title: 'Pending employer verifications', cols: C('id:ID,business:Business,city:City,ownerName:Owner,gstin:GSTIN'), acts: [{ label: 'Verify', action: 'employer.verify', payload: r => ({ id: r.id }) }] } };
const T = (label, to, from, askSpec) => ({ label, action: 'payment.transition', payload: r => ({ id: r.id, to }), when: r => r.status === from, ask: askSpec });
const PAYQ = { title: 'Payments', list: { action: 'payment.list', title: 'Payment ledger queue',
  filters: [['status', 'Status', 'select', [['', 'All statuses'], ['Pending', 'Pending'], ['Awaiting Verification', 'Awaiting Verification'], ['Approved', 'Approved'], ['Processing', 'Processing'], ['Paid', 'Paid'], ['Failed', 'Failed'], ['Disputed', 'Disputed']]]],
  filterLabel: 'Filter',
  cols: C('id:ID,assignmentId:Assignment,clientAmount:Client (₹),workerAmount:Worker (₹),ngoAmount:NGO/platform (₹),status:Status,reference:Reference'),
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
const TRANSP = { title: 'Transparency', list: { title: 'Verified donations', action: 'donation.report', map: d => [{ purpose: 'All verified', amount: d.total, count: d.count }].concat(Object.entries(d.byPurpose || {}).map(([k, v]) => ({ purpose: k, amount: v, count: '—' }))), cols: C('purpose:Purpose,amount:Verified amount (₹),count:Donations') } };
const DONQ = { title: 'Donations', list: { action: 'donation.list', title: 'Donation verification queue',
  filters: [['status', 'Status', 'select', [['', 'All statuses'], ['Pending', 'Pending'], ['Verified', 'Verified'], ['Rejected', 'Rejected']]]],
  filterLabel: 'Filter',
  cols: C('id:ID,amount:Amount (₹),purpose:Purpose,reference:Reference,status:Status,createdAt:Recorded'),
  acts: [['Verify', 'Verified'], ['Reject', 'Rejected']].map(([l, d]) => ({ label: l, action: 'donation.verify', payload: r => ({ id: r.id, decision: d }), when: r => r.status === 'Pending' })) } };
const SUPPORT = { title: 'Support', forms: [{ title: 'Open a support ticket', action: 'support.create', fields: [['category', 'Category', 'select', ['Food assistance', 'Employment', 'Account', 'Payment', 'Donation', 'Privacy', 'Other']], ['subject', 'Subject'], ['body', 'Describe the issue', 'textarea']] }],
  list: { title: 'My support tickets', action: 'support.my', cols: C('id:Ticket,category:Category,subject:Subject,status:Status,response:Latest response,updatedAt:Updated') } };
const SUPPORTQ = { title: 'Support inbox', list: { action: 'support.list', title: 'Open and resolved support tickets',
  filters: [['status', 'Status', 'select', [['', 'All statuses'], ['Open', 'Open'], ['In Progress', 'In Progress'], ['Resolved', 'Resolved'], ['Closed', 'Closed']]]],
  filterLabel: 'Filter',
  cols: C('id:Ticket,userId:Account,category:Category,subject:Subject,status:Status,createdAt:Submitted'), acts: [
  { label: 'Reply / assign', action: 'support.update', payload: r => ({ id: r.id, status: 'In Progress' }), ask: ['response', 'Support response'], when: r => r.status !== 'Closed' },
  { label: 'Resolve', action: 'support.update', payload: r => ({ id: r.id, status: 'Resolved' }), ask: ['response', 'Resolution response'], when: r => r.status !== 'Closed' },
  { label: 'Close', action: 'support.update', payload: r => ({ id: r.id, status: 'Closed' }), ask: ['response', 'Closure response'], when: r => r.status !== 'Closed' }
] } };
const NOTICES = { title: 'Notifications', list: { title: 'My notifications', action: 'notification.my',
  bulkAct: { label: 'Mark all read', action: 'notification.readAll', ok: 'All notifications marked read', when: r => r.read !== 'yes' },
  cols: C('message:Update,read:Read,createdAt:Received'), acts: [{ label: 'Mark read', action: 'notification.read', payload: r => ({ id: r.id }), when: r => r.read !== 'yes' }] } };
const OVERVIEW = { title: 'Platform overview', dashboard: true };
const ROLE_OVERVIEW = { title: 'Dashboard', dashboard: true };
const NGOADMIN = { title: 'NGO partners', forms: [{ title: 'Register an NGO partner', action: 'ngo.create', fields: [['name', 'Organization name'], ['regionId', 'Region ID'], ['serviceAreas', 'Service PINs / Districts (optional)'], ['registrationNumber', 'Registration number (optional)'], ['address', 'Organization address (optional)'], ['contactEmail', 'Contact email (optional)', 'email'], ['contactPhone', 'Contact phone (optional)', 'tel']] }],
  list: { title: 'Registered NGO partners', action: 'ngo.list', cols: C('id:NGO ID,name:Organization,regionId:Region,serviceAreas:Service Areas,registrationNumber:Registration,status:Status') } };
const BROADCAST = { title: 'Announcements', note: 'Send platform-wide updates directly to active user notifications.',
  forms: [{ title: 'Broadcast announcement', action: 'admin.broadcast', submit: 'Send announcement', ok: 'Announcement sent to active accounts',
    fields: [['targetRole', 'Audience', 'select', ['All Users', 'All NGOs', 'Workers', 'Employers', 'Volunteers', 'Donors', 'Beneficiaries']], ['message', 'Announcement message', 'textarea']] }] };
const STORAGE = { title: 'Database & scale', note: 'Monitor Google Sheets row counts against the 10,000-row Postgres/Supabase migration threshold.',
  list: { title: 'Table row summary', action: 'admin.storage',
    summary: raw => h('div', { class: 'exp-summary' },
      h('div', { class: 'exp-stat' }, h('span', {}, 'Storage driver'), h('strong', {}, String(raw?.driver || 'sheets'))),
      h('div', { class: 'exp-stat' }, h('span', {}, 'Total records'), h('strong', {}, String(raw?.totalRows ?? 0))),
      h('div', { class: 'exp-stat' }, h('span', {}, 'Postgres status'), h('strong', {}, raw?.postgresRecommended ? 'Ready to migrate' : 'Within Sheets capacity'))
    ),
    bulkAct: { label: 'Export JSON snapshot', action: 'admin.exportMigration', ok: 'Migration snapshot downloaded', when: () => true,
      onDone: snap => {
        const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `food2work-migration-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } },
    map: d => Object.entries((d && d.tables) || {}).map(([table, rows]) => ({ table, rows, status: rows >= 5000 ? 'Monitor' : 'Healthy' })),
    cols: C('table:Table,rows:Rows,status:Status') } };
const SECURITY = { title: 'Security', note: 'Review active sessions on your account. Signing out everywhere revokes every session immediately.',
  list: { title: 'Active sessions', action: 'auth.sessions',
    bulkAct: { label: 'Sign out everywhere', action: 'auth.logoutAll', ok: 'All sessions signed out', when: rs => rs.length > 0, onDone: () => logout(true) },
    cols: C('id:Session,createdAt:Signed in,expiresAt:Expires,status:Device') } };
const WORK_EXP = { title: 'Work history', note: 'Verifiable record of your completed assignments and verified working days.',
  list: { title: 'Completed assignments', action: 'worker.experience',
    summary: raw => h('div', { class: 'exp-summary' },
      h('div', { class: 'exp-stat' }, h('span', {}, 'Completed shifts'), h('strong', {}, String(raw?.totalCompleted ?? 0))),
      h('div', { class: 'exp-stat' }, h('span', {}, 'Verified working days'), h('strong', {}, String(raw?.totalVerifiedDays ?? 0))),
      h('div', { class: 'exp-stat' }, h('span', {}, 'Paid earnings'), h('strong', {}, `₹${Number(raw?.totalPaid || 0).toLocaleString('en-IN')}`))
    ),
    map: d => (d && d.items) || [], cols: C('id:Assignment,title:Role,category:Category,city:City,duration:Duration,verifiedDays:Verified Days,payPerDay:Daily Pay (₹),payoutStatus:Payout') } };
const STAFFADMIN = { title: 'Create staff account', forms: [{ title: 'Provision role access', action: 'admin.createStaff', fields: [['name', 'Full name'], ['email', 'Email', 'email'], ['password', 'Password (12+ characters)', 'password'], ['role', 'Role', 'select', ['Regional Administrator', 'NGO Partner', 'NGO Administrator', 'NGO Staff']], ['regionId', 'Region ID (optional)'], ['ngoId', 'Registered NGO ID (optional)']] }] };
const ACTV = su => ({ title: 'Volunteer activities', forms: [{ title: 'Post an activity', action: 'activity.create', fields: [['title', 'Activity'], ['date', 'Date', 'date']].concat(su ? [['ngoId', 'NGO ID']] : []) }],
  list: { title: 'Activities', action: 'activity.manage.list', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO,status:Status'),
    acts: [{ label: 'Volunteers', action: 'activity.roster', payload: r => ({ activityId: r.id }), then: { title: 'Volunteers', cols: C('name:Name,city:City,skills:Skills,status:Status') } }] } });
const VOL = [{ title: 'My profile', forms: [{ title: 'Volunteer profile', action: 'volunteer.save', prefillAction: 'volunteer.me', keepValues: true, fields: [['city', 'City'], ['skills', 'Skills (optional)'], ['availability', 'Availability (optional)']] }] },
  { title: 'Activities', list: { action: 'activity.list', title: 'Available volunteer activities', cols: C('id:ID,title:Activity,date:Date,ngoId:NGO'), acts: [{ label: 'Join', action: 'activity.join', payload: r => ({ activityId: r.id }) }] } },
  { title: 'My activities', list: { action: 'activity.my', title: 'My joined activities', cols: C('id:ID,title:Activity,date:Date,status:Status') } }];

const VIEWS = {
  Beneficiary: [{ title: 'Food assistance', note: 'Food assistance is never conditional on working.',
    forms: [{ title: 'Request food assistance', action: 'food.request', fields: [['regionId', 'Region ID'], ['householdSize', 'Household size', 'number'], ['emergency', 'Urgency level (optional)', 'select', [['no', 'Standard'], ['yes', 'Emergency — urgent need']]], ['need', 'What do you need?', 'textarea'], ['ngoId', 'NGO ID (optional)']] }],
    list: { title: 'My requests', action: 'food.my', cols: C('id:ID,emergency:Priority,status:Status,householdSize:Household,need:Need,reviewNote:Note,createdAt:Created') } }],
  Worker: [
    { title: 'My profile', note: 'Employment is voluntary. You will see pay, hours and duration before accepting any assignment.',
      forms: [{ title: 'Worker profile', action: 'worker.save', prefillAction: 'worker.me', keepValues: true, fields: [['city', 'Preferred city'], ['skills', 'Skills (optional)'], ['experience', 'Experience (optional)'], ['education', 'Education (optional)'], ['preferredCategory', 'Preferred job category (optional)'], ['expectedSalary', 'Expected monthly pay (₹, optional)', 'number'], ['availability', 'Work availability (optional)'], ['emergencyName', 'Emergency contact name (optional)'], ['emergencyPhone', 'Emergency contact number (optional)', 'tel']] }] },
    { title: 'Browse jobs', list: { action: 'job.list', title: 'Available jobs', filters: [['city', 'Location (optional)'], ['category', 'Category (optional)', 'select', [['', 'Any category'], ['Warehouse', 'Warehouse'], ['Hospitality', 'Hospitality'], ['Retail', 'Retail'], ['Construction', 'Construction'], ['Other', 'Other']]], ['minPay', 'Minimum daily pay (₹)', 'number'], ['maxPay', 'Maximum daily pay (₹)', 'number']], filterLabel: 'Filter jobs', cols: C('id:ID,recommended:Match,title:Job,category:Category,business:Business,city:City,skills:Skills,hours:Hours,duration:Duration,pay:Pay (₹),paymentFrequency:Payment schedule'), acts: [{ label: 'Apply', action: 'job.apply', payload: r => ({ jobId: r.id }) }] } },
    { title: 'Applications', list: { action: 'application.my', title: 'My applications', cols: C('id:ID,job:Job,status:Status,createdAt:Applied') } },
    { title: 'Assignments', note: 'Check the terms below before accepting an offer.', list: { action: 'assignment.my', title: 'My assignments', cols: C('id:ID,title:Job,city:City,hours:Hours,duration:Duration,pay:Pay (₹),status:Status'), acts: [
      { label: 'Accept', action: 'assignment.respond', payload: r => ({ id: r.id, accept: true }), when: r => r.status === 'Offered' },
      { label: 'Decline', action: 'assignment.respond', payload: r => ({ id: r.id, accept: false }), when: r => r.status === 'Offered' },
      { label: 'Submit attendance', action: 'attendance.submit', payload: r => ({ assignmentId: r.id }), when: r => r.status === 'Active', ask: ['date', 'Date worked', 'date'] }] } },
    WORK_EXP,
    Object.assign(PAYS([]), { title: 'Payments' })],
  'Employer / Business': [
    { title: 'Business', note: 'An administrator must verify your business before you can post jobs. Updating business details resets verification for review.',
      forms: [{ title: 'Business details', action: 'employer.save', prefillAction: 'employer.me', keepValues: true, fields: [['business', 'Business name'], ['category', 'Business category (optional)'], ['ownerName', 'Owner / contact person (optional)'], ['city', 'City'], ['address', 'Business address (optional)'], ['gstin', 'GSTIN (optional)'], ['contactEmail', 'Business email (optional)', 'email'], ['contactPhone', 'Business phone (optional)', 'tel']] }],
      list: { title: 'Status', action: 'employer.me', map: d => d ? [d] : [], cols: C('id:ID,business:Business,city:City,verified:Verified') } },
    { title: 'Post a job', note: 'Include clear duties, safety requirements, hours, duration and pay. Workers see these terms before applying.',
      forms: [{ title: 'New job', action: 'job.create', fields: [['title', 'Job title'], ['description', 'Job description', 'textarea'], ['category', 'Job category', 'select', ['Warehouse', 'Hospitality', 'Retail', 'Construction', 'Other']], ['skills', 'Required skills (optional)'], ['city', 'Work location'], ['hours', 'Working hours'], ['duration', 'Job duration'], ['experience', 'Experience requirement (optional)'], ['safety', 'Safety requirements (optional)'], ['workers', 'Workers needed', 'number'], ['pay', 'Pay per worker per day (₹)', 'number'], ['paymentFrequency', 'Payment frequency', 'select', ['Daily', 'Weekly', 'After verified work']], ['deadline', 'Application deadline (optional)', 'date']] }] },
    { title: 'My jobs', list: { action: 'job.mine', title: 'Posted jobs', cols: C('id:ID,title:Job,city:City,workers:Workers,pay:Pay (₹),status:Status'), acts: [
      { label: 'Applicants', action: 'application.list', payload: r => ({ jobId: r.id }), then: APP },
      { label: 'Workers', action: 'assignment.list', payload: r => ({ jobId: r.id }), then: ASG }] } },
    PAYS([{ label: 'Submit reference', action: 'payment.submitRef', payload: r => ({ id: r.id }), when: r => r.status === 'Pending', ask: ['reference', 'Payment reference'] }])],
  Donor: [DONATE, TRANSP], Volunteer: VOL,
  'Regional Administrator': [FOODQ, EMPQ], 'NGO Partner': [FOODQ, COMMUNITYQ, ACTV(), TRANSP], 'NGO Administrator': [FOODQ, COMMUNITYQ, ACTV(), TRANSP], 'NGO Staff': [FOODQ, COMMUNITYQ, ACTV()],
  'Super Administrator': [OVERVIEW, NGOADMIN, STAFFADMIN, FOODQ, COMMUNITYQ, EMPQ, PAYQ, REPQ, DONQ, SUPPORTQ, ACTV(true), BROADCAST, STORAGE]
};
Object.keys(VIEWS).forEach(role => {
  if (role !== 'Super Administrator') VIEWS[role].unshift(ROLE_OVERVIEW);
  VIEWS[role].push(NOTICES, SECURITY, SUPPORT);
});

const appShell = $('#shell');
const appSidebar = $('#app-sidebar');
const appMain = $('#main');
const appToggle = $('#app-sidebar-toggle');
const appMobileToggle = $('#app-mobile-toggle');
const appClose = $('#app-sidebar-close');
const appScrim = $('#app-scrim');
const desktopMQ = window.matchMedia('(min-width: 861px)');
const viewSearchWrap = $('#view-search-wrap');
const viewSearch = $('#view-search');
const viewTitleEl = $('#view-title');
const viewSubtitleEl = $('#view-subtitle');
const appPrimaryBtn = $('#app-primary-btn');
const appBellBtn = $('#app-bell-btn');
const bellDot = $('#bell-dot');

let activeRefreshFn = null;
const navButtons = new Map();

function jumpToView(title) {
  const btn = navButtons.get(title.toLowerCase());
  if (btn) btn.click();
}

function greetingForNow() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function initialsOf(text) {
  const parts = String(text || 'U').trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

function filterCurrentView() {
  const query = (viewSearch?.value || '').trim().toLowerCase();
  document.querySelectorAll('#main tbody').forEach(tbody => {
    const existingEmpty = tbody.querySelector('tr.search-empty-row');
    if (existingEmpty) existingEmpty.remove();
    const dataRows = [...tbody.querySelectorAll('tr')];
    let shown = 0;
    dataRows.forEach(row => {
      const match = !query || row.textContent.toLowerCase().includes(query);
      row.hidden = !match;
      if (match) shown++;
    });
    if (query && dataRows.length && shown === 0) {
      const cols = tbody.closest('table')?.querySelectorAll('thead th').length || 1;
      tbody.append(h('tr', { class: 'search-empty-row' }, h('td', { colspan: cols, class: 'muted' }, `No matching records for "${viewSearch.value.trim()}".`)));
    }
  });
  document.querySelectorAll('#main .kpi-card, #main .pipeline-stage, #main .queue-row, #main .activity-card').forEach(card => {
    card.hidden = !!query && !card.textContent.toLowerCase().includes(query);
  });
  document.querySelectorAll('#main .queue-list, #main .activity-cards').forEach(wrap => {
    const prev = wrap.querySelector('.search-empty-msg');
    if (prev) prev.remove();
    const items = [...wrap.children];
    if (query && items.length && items.every(el => el.hidden)) {
      wrap.append(h('p', { class: 'empty-inline search-empty-msg' }, `No matches for "${viewSearch.value.trim()}".`));
    }
  });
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
  appMobileToggle?.setAttribute('aria-expanded', String(open));
  appToggle.setAttribute(
    'aria-label',
    isDesk
      ? (open ? 'Collapse sidebar to icons' : 'Expand sidebar with labels')
      : (open ? 'Close navigation menu' : 'Open navigation menu')
  );
  if (open && !isDesk) appClose?.focus();
  else if (!open && !isDesk && returnFocus) appMobileToggle?.focus();
}

appToggle?.addEventListener('click', () => {
  const isOpen = desktopMQ.matches
    ? !appShell.classList.contains('sidebar-collapsed')
    : appShell.classList.contains('sidebar-open');
  syncAppSidebar(!isOpen, false);
});
appMobileToggle?.addEventListener('click', () => syncAppSidebar(true, false));
appClose?.addEventListener('click', () => syncAppSidebar(false, true));
appScrim?.addEventListener('click', () => syncAppSidebar(false, true));
appBellBtn?.addEventListener('click', () => jumpToView('Notifications'));
appPrimaryBtn?.addEventListener('click', () => { if (activeRefreshFn) activeRefreshFn(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !desktopMQ.matches && appShell?.classList.contains('sidebar-open')) {
    syncAppSidebar(false, true);
  }
});
desktopMQ.addEventListener('change', () => syncAppSidebar(desktopMQ.matches));

function show(v, btn) {
  $('#nav').querySelectorAll('.nav-btn').forEach(b => {
    const active = b === btn;
    b.classList.toggle('on', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (!desktopMQ.matches) syncAppSidebar(false, false);
  window.scrollTo({ top: 0, behavior: 'auto' });
  document.title = `${v.title} | Food2Work App`;
  if (viewTitleEl) {
    if (v.dashboard && S.user) {
      const first = (S.user.name || '').trim().split(/\s+/)[0] || '';
      const isRoleTitle = !first || /^(super|regional|ngo|admin)/i.test(first);
      viewTitleEl.textContent = isRoleTitle ? `${greetingForNow()} · Overview` : `${greetingForNow()}, ${first}`;
    } else {
      viewTitleEl.textContent = v.title;
    }
  }
  if (viewSubtitleEl) {
    if (v.dashboard && S.user) {
      viewSubtitleEl.textContent = `${S.user.role} · Real-time platform command center`;
    } else {
      viewSubtitleEl.textContent = v.list?.title || v.forms?.[0]?.title || (S.user ? S.user.role : '');
    }
  }
  if (viewSearchWrap) viewSearchWrap.hidden = !v.list && !v.dashboard;
  if (viewSearch) viewSearch.value = '';
  const m = $('#main'), box = h('div', { class: v.dashboard ? 'dashboard-wrap' : 'view-stack' });
  const state = { query: {}, page: 1 };
  activeRefreshFn = (v.list || v.dashboard)
    ? () => (v.dashboard ? renderOverview(box, true) : renderList(v.list, box, state, true))
    : null;
  if (appPrimaryBtn) {
    appPrimaryBtn.hidden = !activeRefreshFn;
    appPrimaryBtn.textContent = v.dashboard ? '› Refresh overview' : '› Refresh view';
  }

  m.replaceChildren(
    v.note ? h('p', { class: 'note' }, v.note) : ''
  );
  (v.forms || []).forEach(f => m.append(form(f, () => v.list && renderList(v.list, box, state))));
  if (v.dashboard) { m.append(box); renderOverview(box); return; }
  if (v.list) {
    if (v.list.filters) {
      m.append(filterForm(v.list.filters, query => {
        state.query = query;
        state.page = 1;
        renderList(v.list, box, state);
      }, v.list.filterLabel || 'Apply filters'));
    }
    m.append(h('section', { class: 'records-section' }, h('h2', { class: 'records-title' }, v.list.title || 'Records'), box));
    renderList(v.list, box, state);
  }
}

function applyNavCounts(countMap, unreadAlertCount = 0) {
  Object.entries(countMap || {}).forEach(([key, val]) => {
    const btn = navButtons.get(key);
    const pill = btn?.querySelector('.nav-count');
    if (pill && val != null) {
      pill.textContent = String(val);
      pill.hidden = false;
    }
  });
  if (bellDot) bellDot.hidden = Number(unreadAlertCount || 0) <= 0;
}

function itemsOf(res) {
  return Array.isArray(res) ? res : (res && Array.isArray(res.items) ? res.items : []);
}

function totalOf(res) {
  return res && typeof res.total === 'number' ? res.total : itemsOf(res).length;
}

function tallyBy(items, key, fallback = 'Other') {
  const map = {};
  (items || []).forEach(it => {
    const k = (it && it[key]) ? String(it[key]) : fallback;
    map[k] = (map[k] || 0) + 1;
  });
  return map;
}

function safeApi(action, payload = {}, fresh = false) {
  return api(action, payload, true, fresh).catch(() => null);
}

function renderCompactBarList(entries) {
  const total = entries.reduce((sum, [, val]) => sum + Number(val || 0), 0);
  if (!total) return h('p', { class: 'empty-inline' }, 'No records yet.');
  return h('ul', { class: 'bar-list' }, entries.map(([label, val]) => {
    const pct = Math.max(4, Math.round((Number(val || 0) / total) * 100));
    return h('li', { class: 'bar-row' },
      h('div', { class: 'bar-row-head' }, h('span', {}, label), h('span', {}, `${val} (${pct}%)`)),
      h('div', { class: 'bar-track', 'aria-hidden': 'true' }, h('div', { class: 'bar-fill', style: `--pct:${pct}%` }))
    );
  }));
}

async function loadRoleOverviewConfig(role, fresh) {
  if (role === 'Super Administrator') {
    const data = await api('admin.overview', {}, true, fresh);
    const roleEntries = Object.entries(data.byRole || {});
    const activity = (data.recentActivity || []).slice(0, 6).map(item => ({
      badge: item.role || item.entity || 'SY',
      title: item.action || 'Platform action',
      meta: item.entity || 'System',
      tag: item.role || 'System',
      time: item.createdAt || ''
    }));
    return {
      navCounts: {
        'ngo partners': data.totalNGOs,
        'food requests': data.totalBeneficiaries,
        'community referrals': data.communityRequests,
        'employer verification': data.pendingVerifications,
        'payments': data.pendingPayments
      },
      alertCount: Number(data.pendingVerifications || 0),
      kpis: [
        ['Total users', data.totalUsers ?? 0, 'accounts', false, 'Create staff account'],
        ['Food requests', data.totalBeneficiaries ?? 0, 'households', false, 'Food requests'],
        ['Referrals', data.communityRequests ?? 0, 'community', false, 'Community referrals'],
        ['Workers', data.totalWorkers ?? 0, `${(data.byRole || {}).Worker || 0} accounts`, false, 'Employer verification'],
        ['Employers', data.totalEmployers ?? 0, `${(data.byRole || {})['Employer / Business'] || 0} accounts`, false, 'Employer verification'],
        ['Pending reviews', data.pendingVerifications ?? 0, 'queue', false, 'Employer verification'],
        ['Verified donations', `₹${Number(data.totalDonations || 0).toLocaleString('en-IN')}`, 'ledger', true, 'Donations']
      ],
      pipelineTitle: 'Platform pipeline',
      pipelineSub: 'Assistance, workforce, and verification flow · real-time records',
      pipelineTabs: [
        ['all', 'All modules', [
          ['Food requests', data.totalBeneficiaries ?? 0, 'requests', 'Food requests'],
          ['Referrals', data.communityRequests ?? 0, 'reports', 'Community referrals'],
          ['NGO partners', data.totalNGOs ?? 0, 'partners', 'NGO partners'],
          ['Active jobs', data.activeJobs ?? 0, 'openings', 'Employer verification'],
          ['Completed', data.completedJobs ?? 0, 'assignments', 'Reconciliation', true]
        ]],
        ['food', 'Food & NGOs', [
          ['Food requests', data.totalBeneficiaries ?? 0, 'households', 'Food requests'],
          ['Referrals', data.communityRequests ?? 0, 'referrals', 'Community referrals'],
          ['NGO partners', data.totalNGOs ?? 0, 'partners', 'NGO partners'],
          ['Pending queue', data.pendingVerifications ?? 0, 'reviews', 'Employer verification'],
          ['Verified ₹', Number(data.totalDonations || 0), 'donated', 'Donations', true]
        ]],
        ['work', 'Work & Pay', [
          ['Workers', data.totalWorkers ?? 0, 'profiles', 'Employer verification'],
          ['Employers', data.totalEmployers ?? 0, 'businesses', 'Employer verification'],
          ['Active jobs', data.activeJobs ?? 0, 'roles', 'Employer verification'],
          ['Completed', data.completedJobs ?? 0, 'shifts', 'Reconciliation'],
          ['Payouts open', data.pendingPayments ?? 0, 'in ledger', 'Payments', true]
        ]]
      ],
      queueTarget: 'Employer verification',
      queueLinkText: 'All queues ›',
      queues: [
        [String(data.pendingVerifications ?? 0), 'Pending reviews', 'Employer & partner checks', Number(data.pendingVerifications || 0) > 0 ? ['Review', 'is-warn'] : ['Clear', 'is-good'], 'Employer verification'],
        [String(data.totalBeneficiaries ?? 0), 'Food requests', 'Unconditional household support', ['Requests', 'is-info'], 'Food requests'],
        [String(data.communityRequests ?? 0), 'Community referrals', 'Public third-party reports', ['Referrals', ''], 'Community referrals'],
        [String(data.pendingPayments ?? 0), 'Payments in progress', 'Awaiting verification or payout', Number(data.pendingPayments || 0) > 0 ? ['Ledger', 'is-warn'] : ['Settled', 'is-good'], 'Payments']
      ],
      slotsLabel: 'Active roles',
      slotChips: roleEntries.slice(0, 4).map(([name, cnt]) => `${name} · ${cnt}`),
      activityTitle: 'Recent activity',
      activitySub: 'Latest role mutations and platform audit log',
      activityPill: `${activity.length} logs`,
      activities: activity,
      sideCards: [
        { title: 'Payments by status', linkLabel: 'Open ›', target: 'Payments', entries: Object.entries(data.payByStatus || {}) },
        { title: 'Accounts by role', linkLabel: 'Staff ›', target: 'Create staff account', entries: roleEntries },
        { title: 'Donors & support', linkLabel: 'Ledger ›', target: 'Donations', kvs: [
          ['Registered donors', String(data.totalDonors ?? 0)],
          ['NGO partners', String(data.totalNGOs ?? 0)],
          ['Active jobs', String(data.activeJobs ?? 0)]
        ] }
      ]
    };
  }

  if (role === 'Regional Administrator') {
    const [foodRes, empRes, noticesRes, ticketsRes] = await Promise.all([
      safeApi('food.list', {}, fresh),
      safeApi('employer.pending', {}, fresh),
      safeApi('notification.my', {}, fresh),
      safeApi('support.my', {}, fresh)
    ]);
    const foods = itemsOf(foodRes), foodTotal = totalOf(foodRes), emps = itemsOf(empRes);
    const notices = itemsOf(noticesRes), unread = notices.filter(n => n.read !== 'yes').length;
    const tickets = itemsOf(ticketsRes);
    const foodByStatus = tallyBy(foods, 'status');
    const pendingFood = (foodByStatus.Pending || 0) + (foodByStatus.Assigned || 0);
    return {
      navCounts: { 'food requests': foodTotal, 'employer verification': emps.length, 'notifications': unread, 'support': tickets.length },
      alertCount: pendingFood + emps.length + unread,
      kpis: [
        ['Regional requests', foodTotal, 'households', false, 'Food requests'],
        ['Pending food', pendingFood, 'awaiting', false, 'Food requests'],
        ['Approved food', foodByStatus.Approved || 0, 'cleared', false, 'Food requests'],
        ['Employer queue', emps.length, 'to verify', false, 'Employer verification'],
        ['Unread alerts', unread, 'notices', true, 'Notifications']
      ],
      pipelineTitle: 'Regional review pipeline',
      pipelineSub: 'Scoped food assistance and employer verifications in your region',
      pipelineTabs: [['region', 'Region overview', [
        ['Total requests', foodTotal, 'requests', 'Food requests'],
        ['Pending', foodByStatus.Pending || 0, 'unreviewed', 'Food requests'],
        ['Assigned', foodByStatus.Assigned || 0, 'in progress', 'Food requests'],
        ['Approved', foodByStatus.Approved || 0, 'verified', 'Food requests'],
        ['Emp pending', emps.length, 'businesses', 'Employer verification', true]
      ]]],
      queueTarget: 'Food requests',
      queueLinkText: 'Review queue ›',
      queues: [
        [String(pendingFood), 'Food reviews waiting', 'Requests in your region', pendingFood > 0 ? ['Review', 'is-warn'] : ['Clear', 'is-good'], 'Food requests'],
        [String(emps.length), 'Employer verifications', 'Businesses awaiting approval', emps.length > 0 ? ['Verify', 'is-warn'] : ['Clear', 'is-good'], 'Employer verification'],
        [String(unread), 'Unread notifications', 'Regional updates', unread > 0 ? ['Unread', 'is-info'] : ['Caught up', 'is-good'], 'Notifications'],
        [String(tickets.length), 'My support tickets', 'Escalations & help', ['Support', ''], 'Support']
      ],
      slotsLabel: 'Regional status counts',
      slotChips: Object.entries(foodByStatus).slice(0, 4).map(([k, v]) => `${k} · ${v}`),
      activityTitle: 'Recent regional items',
      activitySub: 'Latest pending employers & food assistance records',
      activityPill: `${foods.slice(0, 4).length + emps.slice(0, 2).length} items`,
      activities: [
        ...emps.slice(0, 3).map(e => ({ badge: 'EM', title: e.business || 'Business verification', meta: e.city || 'Region', tag: 'Employer', time: e.createdAt || '' })),
        ...foods.slice(0, 4).map(r => ({ badge: 'FD', title: r.need || `Request ${r.id}`, meta: `${r.householdSize || 1} members`, tag: r.status || 'Pending', time: r.createdAt || '' }))
      ].slice(0, 6),
      sideCards: [
        { title: 'Food by status', linkLabel: 'Open ›', target: 'Food requests', entries: Object.entries(foodByStatus) },
        { title: 'Pending businesses', linkLabel: 'Verify ›', target: 'Employer verification', kvs: [
          ['Awaiting review', String(emps.length)],
          ['Support tickets', String(tickets.length)],
          ['Unread alerts', String(unread)]
        ] }
      ]
    };
  }

  if (role === 'NGO Partner' || role === 'NGO Administrator' || role === 'NGO Staff') {
    const canReport = role !== 'NGO Staff';
    const [foodRes, commRes, actRes, noticesRes, donRes] = await Promise.all([
      safeApi('food.list', {}, fresh),
      safeApi('community.list', {}, fresh),
      safeApi('activity.manage.list', {}, fresh),
      safeApi('notification.my', {}, fresh),
      canReport ? safeApi('donation.report', {}, fresh) : Promise.resolve(null)
    ]);
    const foods = itemsOf(foodRes), foodTotal = totalOf(foodRes);
    const comms = itemsOf(commRes), commTotal = totalOf(commRes);
    const acts = itemsOf(actRes), notices = itemsOf(noticesRes), unread = notices.filter(n => n.read !== 'yes').length;
    const foodByStatus = tallyBy(foods, 'status'), commByStatus = tallyBy(comms, 'status');
    const pendingFood = (foodByStatus.Pending || 0) + (foodByStatus.Assigned || 0);
    const kpis = [
      ['Food requests', foodTotal, 'assigned', false, 'Food requests'],
      ['Pending review', pendingFood, 'queue', false, 'Food requests'],
      ['Referrals', commTotal, 'community', false, 'Community referrals'],
      ['Volunteer drives', acts.length, 'activities', false, 'Volunteer activities'],
      ['Unread notices', unread, 'alerts', !canReport, 'Notifications']
    ];
    if (canReport) kpis.push(['Pilot verified ₹', `₹${Number((donRes && donRes.total) || 0).toLocaleString('en-IN')}`, 'transparency', true, 'Transparency']);
    return {
      navCounts: { 'food requests': foodTotal, 'community referrals': commTotal, 'volunteer activities': acts.length, 'notifications': unread },
      alertCount: pendingFood + unread,
      kpis,
      pipelineTitle: 'NGO relief & volunteer pipeline',
      pipelineSub: 'Assigned food aid, community referrals, and volunteer mobilization',
      pipelineTabs: [['ngo', 'NGO operations', [
        ['Food assigned', foodTotal, 'households', 'Food requests'],
        ['Pending review', pendingFood, 'awaiting', 'Food requests'],
        ['Approved aid', foodByStatus.Approved || 0, 'approved', 'Food requests'],
        ['Referrals', commTotal, 'reports', 'Community referrals'],
        ['Activities', acts.length, 'drives', 'Volunteer activities', true]
      ]]],
      queueTarget: 'Food requests',
      queueLinkText: 'Food queue ›',
      queues: [
        [String(pendingFood), 'Food aid reviews', 'Assigned to your NGO', pendingFood > 0 ? ['Review', 'is-warn'] : ['Clear', 'is-good'], 'Food requests'],
        [String(commTotal), 'Community referrals', 'Follow-up reports', commTotal > 0 ? ['Inspect', 'is-info'] : ['None', ''], 'Community referrals'],
        [String(acts.length), 'Volunteer drives', 'Manage rosters & events', ['Drives', 'is-info'], 'Volunteer activities'],
        [String(unread), 'Notifications', 'Recent alerts', unread > 0 ? ['Unread', 'is-warn'] : ['Read', 'is-good'], 'Notifications']
      ],
      slotsLabel: 'Referral statuses',
      slotChips: Object.entries(commByStatus).slice(0, 4).map(([k, v]) => `${k} · ${v}`),
      activityTitle: 'Recent NGO records',
      activitySub: 'Latest community referrals & food requests in scope',
      activityPill: `${Math.min(6, comms.length + foods.length)} items`,
      activities: [
        ...comms.slice(0, 3).map(c => ({ badge: 'CR', title: c.personName || 'Community referral', meta: `${c.city || 'Area'} · ${c.category || 'Aid'}`, tag: c.status || 'Assigned', time: c.createdAt || '' })),
        ...foods.slice(0, 3).map(f => ({ badge: 'FD', title: f.need || `Request ${f.id}`, meta: `${f.householdSize || 1} members`, tag: f.status || 'Assigned', time: f.createdAt || '' }))
      ].slice(0, 6),
      sideCards: [
        { title: 'Food by status', linkLabel: 'Food ›', target: 'Food requests', entries: Object.entries(foodByStatus) },
        { title: 'Referrals by status', linkLabel: 'Referrals ›', target: 'Community referrals', entries: Object.entries(commByStatus) }
      ]
    };
  }

  if (role === 'Worker') {
    const [jobsRes, appsRes, asgRes, paysRes, noticesRes, expRes] = await Promise.all([
      safeApi('job.list', {}, fresh),
      safeApi('application.my', {}, fresh),
      safeApi('assignment.my', {}, fresh),
      safeApi('payment.my', {}, fresh),
      safeApi('notification.my', {}, fresh),
      safeApi('worker.experience', {}, fresh)
    ]);
    const jobs = itemsOf(jobsRes), jobTotal = totalOf(jobsRes);
    const apps = itemsOf(appsRes), asgs = itemsOf(asgRes), pays = itemsOf(paysRes);
    const notices = itemsOf(noticesRes), unread = notices.filter(n => n.read !== 'yes').length;
    const exp = expRes || { totalCompleted: 0, totalVerifiedDays: 0, totalPaid: 0 };
    const offered = asgs.filter(a => a.status === 'Offered').length;
    const active = asgs.filter(a => a.status === 'Active').length;
    const recCount = jobs.filter(j => j.recommended === 'Recommended').length;
    const earned = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
    return {
      navCounts: { 'browse jobs': jobTotal, 'applications': apps.length, 'assignments': asgs.length, 'work history': exp.totalCompleted || 0, 'payments': pays.length, 'notifications': unread },
      alertCount: offered + unread,
      kpis: [
        ['Open jobs', jobTotal, `${recCount} matched`, false, 'Browse jobs'],
        ['Applications', apps.length, 'submitted', false, 'Applications'],
        ['Job offers', offered, 'pending reply', false, 'Assignments'],
        ['Active shifts', active, 'in progress', false, 'Assignments'],
        ['Verified days', exp.totalVerifiedDays || 0, `${exp.totalCompleted || 0} completed`, false, 'Work history'],
        ['Recorded pay (₹)', `₹${earned.toLocaleString('en-IN')}`, 'total', true, 'Payments']
      ],
      pipelineTitle: 'Work & earnings pipeline',
      pipelineSub: 'Voluntary opportunities, applications, active shifts, and payouts',
      pipelineTabs: [['worker', 'Work journey', [
        ['Open jobs', jobTotal, 'available', 'Browse jobs'],
        ['Applied', apps.length, 'applications', 'Applications'],
        ['Offered', offered, 'awaiting you', 'Assignments'],
        ['Active shifts', active, 'working', 'Assignments'],
        ['Payments', pays.length, 'records', 'Payments', true]
      ]]],
      queueTarget: 'Assignments',
      queueLinkText: 'Assignments ›',
      queues: [
        [String(offered), 'Pending job offers', 'Review pay & hours before accepting', offered > 0 ? ['Respond', 'is-warn'] : ['None', ''], 'Assignments'],
        [String(active), 'Active assignments', 'Submit daily attendance', active > 0 ? ['Active', 'is-good'] : ['Idle', ''], 'Assignments'],
        [String(jobTotal), 'Open verified jobs', 'Browse & apply voluntarily', ['Browse', 'is-info'], 'Browse jobs'],
        [String(unread), 'Unread notices', 'Offers & status updates', unread > 0 ? ['Unread', 'is-warn'] : ['Clear', 'is-good'], 'Notifications']
      ],
      slotsLabel: 'Recent applications',
      slotChips: apps.slice(0, 4).map(a => `${a.job || a.id} · ${a.status}`),
      activityTitle: 'Latest jobs & shifts',
      activitySub: 'Open postings and your current work assignments',
      activityPill: `${Math.min(6, asgs.length + jobs.length)} items`,
      activities: [
        ...asgs.slice(0, 3).map(a => ({ badge: 'WK', title: a.title || a.id, meta: `${a.city || 'Location'} · ₹${a.pay || 0}/day`, tag: a.status || 'Active', time: a.duration || '' })),
        ...jobs.slice(0, 3).map(j => ({ badge: 'JB', title: j.title || 'Job opening', meta: `${j.business || 'Verified'} · ₹${j.pay || 0}/day`, tag: j.category || 'Open', time: j.city || '' }))
      ].slice(0, 6),
      sideCards: [
        { title: 'Applications by status', linkLabel: 'Apps ›', target: 'Applications', entries: Object.entries(tallyBy(apps, 'status')) },
        { title: 'Payments by status', linkLabel: 'Ledger ›', target: 'Payments', entries: Object.entries(tallyBy(pays, 'status')) }
      ]
    };
  }

  if (role === 'Employer / Business') {
    const [meRes, jobsRes, paysRes, noticesRes] = await Promise.all([
      safeApi('employer.me', {}, fresh),
      safeApi('job.mine', {}, fresh),
      safeApi('payment.my', {}, fresh),
      safeApi('notification.my', {}, fresh)
    ]);
    const jobs = itemsOf(jobsRes), pays = itemsOf(paysRes), notices = itemsOf(noticesRes);
    const unread = notices.filter(n => n.read !== 'yes').length;
    const isVerified = !!(meRes && meRes.verified === 'yes');
    const openJobs = jobs.filter(j => j.status === 'Open').length;
    const workerSlots = jobs.reduce((s, j) => s + Number(j.workers || 0), 0);
    const pendingRefs = pays.filter(p => p.status === 'Pending').length;
    return {
      navCounts: { 'my jobs': jobs.length, 'payments': pays.length, 'notifications': unread },
      alertCount: (isVerified ? 0 : 1) + pendingRefs + unread,
      kpis: [
        ['Verification', isVerified ? 'Verified' : 'Pending', meRes ? (meRes.city || 'business') : 'setup', false, 'Business'],
        ['Posted jobs', jobs.length, 'total', false, 'My jobs'],
        ['Open jobs', openJobs, 'live', false, 'My jobs'],
        ['Worker slots', workerSlots, 'capacity', false, 'My jobs'],
        ['Pending payouts', pendingRefs, 'submit ref', true, 'Payments']
      ],
      pipelineTitle: 'Hiring & verification pipeline',
      pipelineSub: 'Business verification, manpower postings, and payout ledger',
      pipelineTabs: [['employer', 'Business flow', [
        ['Posted jobs', jobs.length, 'total', 'My jobs'],
        ['Open jobs', openJobs, 'hiring', 'My jobs'],
        ['Worker slots', workerSlots, 'positions', 'My jobs'],
        ['Payment items', pays.length, 'invoices', 'Payments'],
        ['Paid / Verified', pays.filter(p => p.status === 'Paid').length, 'settled', 'Payments', true]
      ]]],
      queueTarget: isVerified ? 'Post a job' : 'Business',
      queueLinkText: isVerified ? 'Post job ›' : 'Setup ›',
      queues: [
        [isVerified ? 'Yes' : 'No', 'Business verification', isVerified ? (meRes.business || 'Verified') : 'Required before posting jobs', isVerified ? ['Verified', 'is-good'] : ['Pending', 'is-warn'], 'Business'],
        [String(openJobs), 'Active job listings', 'Inspect applicants & attendance', ['Manage', 'is-info'], 'My jobs'],
        [String(pendingRefs), 'Payments awaiting ref', 'Submit transaction reference', pendingRefs > 0 ? ['Action', 'is-warn'] : ['Settled', 'is-good'], 'Payments'],
        [String(unread), 'Unread notices', 'Account & verification alerts', unread > 0 ? ['Unread', 'is-info'] : ['Clear', 'is-good'], 'Notifications']
      ],
      slotsLabel: 'Posted job categories',
      slotChips: Object.entries(tallyBy(jobs, 'category')).slice(0, 4).map(([k, v]) => `${k} · ${v}`),
      activityTitle: 'My posted jobs',
      activitySub: 'Latest manpower opportunities created by your business',
      activityPill: `${jobs.length} jobs`,
      activities: jobs.slice(0, 6).map(j => ({
        badge: 'JB', title: j.title || j.id, meta: `${j.city || ''} · ${j.workers || 0} workers · ₹${j.pay || 0}`, tag: j.status || 'Open', time: j.hours || ''
      })),
      sideCards: [
        { title: 'Jobs by status', linkLabel: 'Jobs ›', target: 'My jobs', entries: Object.entries(tallyBy(jobs, 'status')) },
        { title: 'Payments by status', linkLabel: 'Pay ›', target: 'Payments', entries: Object.entries(tallyBy(pays, 'status')) }
      ]
    };
  }

  if (role === 'Donor') {
    const [donRes, repRes, noticesRes, ticketsRes] = await Promise.all([
      safeApi('donation.my', {}, fresh),
      safeApi('donation.report', {}, fresh),
      safeApi('notification.my', {}, fresh),
      safeApi('support.my', {}, fresh)
    ]);
    const dons = itemsOf(donRes), rep = repRes || { count: 0, total: 0, byPurpose: {} };
    const notices = itemsOf(noticesRes), unread = notices.filter(n => n.read !== 'yes').length;
    const tickets = itemsOf(ticketsRes);
    const myTotal = dons.reduce((s, d) => s + Number(d.amount || 0), 0);
    const myVerified = dons.filter(d => d.status === 'Verified').reduce((s, d) => s + Number(d.amount || 0), 0);
    const myPending = dons.filter(d => d.status === 'Pending').length;
    return {
      navCounts: { 'donate': dons.length, 'notifications': unread, 'support': tickets.length },
      alertCount: unread,
      kpis: [
        ['My donations', dons.length, 'entries', false, 'Donate'],
        ['My recorded (₹)', `₹${myTotal.toLocaleString('en-IN')}`, 'submitted', false, 'Donate'],
        ['My verified (₹)', `₹${myVerified.toLocaleString('en-IN')}`, 'confirmed', false, 'Donate'],
        ['Pending check', myPending, 'review', false, 'Donate'],
        ['Pilot verified (₹)', `₹${Number(rep.total || 0).toLocaleString('en-IN')}`, `${rep.count || 0} gifts`, true, 'Transparency']
      ],
      pipelineTitle: 'Contribution & transparency pipeline',
      pipelineSub: 'Your recorded contributions and aggregated pilot-wide verification totals',
      pipelineTabs: [['donor', 'Giving breakdown', [
        ['My entries', dons.length, 'submitted', 'Donate'],
        ['Pending', myPending, 'in review', 'Donate'],
        ['My verified', dons.filter(d => d.status === 'Verified').length, 'confirmed', 'Donate'],
        ['Pilot verified', rep.count || 0, 'donations', 'Transparency'],
        ['Total ₹', Number(rep.total || 0), 'verified', 'Transparency', true]
      ]]],
      queueTarget: 'Donate',
      queueLinkText: 'Record gift ›',
      queues: [
        [String(myPending), 'Pending verifications', 'Awaiting administrator confirmation', myPending > 0 ? ['Pending', 'is-warn'] : ['Clear', 'is-good'], 'Donate'],
        [String(rep.count || 0), 'Pilot verified gifts', 'Aggregated public transparency', ['Report', 'is-info'], 'Transparency'],
        [String(unread), 'Unread notices', 'Donation & account alerts', unread > 0 ? ['Unread', 'is-info'] : ['Clear', 'is-good'], 'Notifications'],
        [String(tickets.length), 'Support tickets', 'Open inquiries', ['Support', ''], 'Support']
      ],
      slotsLabel: 'Pilot funds by purpose',
      slotChips: Object.entries(rep.byPurpose || {}).slice(0, 4).map(([k, v]) => `${k} · ₹${Number(v).toLocaleString('en-IN')}`),
      activityTitle: 'My recent donations',
      activitySub: 'Transaction references recorded in your account',
      activityPill: `${dons.length} gifts`,
      activities: dons.slice(0, 6).map(d => ({
        badge: 'DN', title: `₹${Number(d.amount || 0).toLocaleString('en-IN')} · ${d.purpose || 'General'}`, meta: `Ref: ${d.reference || '—'}`, tag: d.status || 'Pending', time: d.createdAt || ''
      })),
      sideCards: [
        { title: 'Pilot funds by purpose', linkLabel: 'Report ›', target: 'Transparency', entries: Object.entries(rep.byPurpose || {}) },
        { title: 'My donations by status', linkLabel: 'Donate ›', target: 'Donate', entries: Object.entries(tallyBy(dons, 'status')) }
      ]
    };
  }

  if (role === 'Volunteer') {
    const [openRes, myRes, noticesRes, ticketsRes] = await Promise.all([
      safeApi('activity.list', {}, fresh),
      safeApi('activity.my', {}, fresh),
      safeApi('notification.my', {}, fresh),
      safeApi('support.my', {}, fresh)
    ]);
    const open = itemsOf(openRes), mine = itemsOf(myRes), notices = itemsOf(noticesRes), tickets = itemsOf(ticketsRes);
    const unread = notices.filter(n => n.read !== 'yes').length;
    return {
      navCounts: { 'activities': open.length, 'my activities': mine.length, 'notifications': unread, 'support': tickets.length },
      alertCount: unread,
      kpis: [
        ['Open drives', open.length, 'available', false, 'Activities'],
        ['Joined drives', mine.length, 'enrolled', false, 'My activities'],
        ['Active joined', mine.filter(a => a.status === 'Joined' || a.status === 'Active').length, 'upcoming', false, 'My activities'],
        ['Support tickets', tickets.length, 'requests', false, 'Support'],
        ['Unread notices', unread, 'alerts', true, 'Notifications']
      ],
      pipelineTitle: 'Volunteer engagement',
      pipelineSub: 'Open community drives and your joined volunteer activities',
      pipelineTabs: [['volunteer', 'Drives flow', [
        ['Open drives', open.length, 'available', 'Activities'],
        ['Joined', mine.length, 'enrolled', 'My activities'],
        ['Upcoming', mine.filter(a => a.status !== 'Completed').length, 'active', 'My activities'],
        ['Notices', notices.length, 'total', 'Notifications'],
        ['Unread', unread, 'alerts', 'Notifications', true]
      ]]],
      queueTarget: 'Activities',
      queueLinkText: 'Browse drives ›',
      queues: [
        [String(open.length), 'Available activities', 'Join NGO volunteer drives', ['Join ›', 'is-info'], 'Activities'],
        [String(mine.length), 'My joined drives', 'Track participation', ['Roster', 'is-good'], 'My activities'],
        [String(unread), 'Unread notices', 'Drive updates', unread > 0 ? ['Unread', 'is-warn'] : ['Clear', 'is-good'], 'Notifications'],
        [String(tickets.length), 'Support tickets', 'Questions or feedback', ['Support', ''], 'Support']
      ],
      slotsLabel: 'Open NGOs',
      slotChips: [...new Set(open.map(a => a.ngoId).filter(Boolean))].slice(0, 4).map(id => `NGO · ${id}`),
      activityTitle: 'Available volunteer drives',
      activitySub: 'Latest open drives posted by NGO partners',
      activityPill: `${open.length} open`,
      activities: open.slice(0, 6).map(a => ({
        badge: 'VL', title: a.title || a.id, meta: `NGO ${a.ngoId || '—'} · Date ${a.date || ''}`, tag: 'Open', time: a.date || ''
      })),
      sideCards: [
        { title: 'My participation', linkLabel: 'Joined ›', target: 'My activities', entries: Object.entries(tallyBy(mine, 'status')) },
        { title: 'Quick summary', linkLabel: 'Profile ›', target: 'My profile', kvs: [
          ['Open drives', String(open.length)],
          ['Joined drives', String(mine.length)],
          ['Unread notices', String(unread)]
        ] }
      ]
    };
  }

  // Default: Beneficiary
  const [foodRes, noticesRes, ticketsRes] = await Promise.all([
    safeApi('food.my', {}, fresh),
    safeApi('notification.my', {}, fresh),
    safeApi('support.my', {}, fresh)
  ]);
  const foods = itemsOf(foodRes), notices = itemsOf(noticesRes), tickets = itemsOf(ticketsRes);
  const unread = notices.filter(n => n.read !== 'yes').length;
  const bySt = tallyBy(foods, 'status');
  const openCount = (bySt.Pending || 0) + (bySt.Assigned || 0);
  return {
    navCounts: { 'food assistance': foods.length, 'notifications': unread, 'support': tickets.length },
    alertCount: unread,
    kpis: [
      ['My requests', foods.length, 'total', false, 'Food assistance'],
      ['Pending / Assigned', openCount, 'in review', false, 'Food assistance'],
      ['Approved', bySt.Approved || 0, 'confirmed', false, 'Food assistance'],
      ['Support tickets', tickets.length, 'inquiries', false, 'Support'],
      ['Unread updates', unread, 'notices', true, 'Notifications']
    ],
    pipelineTitle: 'Food assistance status',
    pipelineSub: 'Unconditional support requests — never linked to employment',
    pipelineTabs: [['food', 'My request track', [
      ['Total submitted', foods.length, 'requests', 'Food assistance'],
      ['Pending', bySt.Pending || 0, 'waiting', 'Food assistance'],
      ['Assigned', bySt.Assigned || 0, 'NGO assigned', 'Food assistance'],
      ['Approved', bySt.Approved || 0, 'approved', 'Food assistance'],
      ['Updates', notices.length, 'notifications', 'Notifications', true]
    ]]],
    queueTarget: 'Food assistance',
    queueLinkText: 'Request food ›',
    queues: [
      [String(openCount), 'Active food requests', 'Being reviewed by regional / NGO team', openCount > 0 ? ['In review', 'is-info'] : ['None', ''], 'Food assistance'],
      [String(bySt.Approved || 0), 'Approved requests', 'Cleared for support', bySt.Approved ? ['Approved', 'is-good'] : ['0 yet', ''], 'Food assistance'],
      [String(unread), 'Unread notifications', 'Updates on your requests', unread > 0 ? ['Unread', 'is-warn'] : ['Caught up', 'is-good'], 'Notifications'],
      [String(tickets.length), 'My support tickets', 'Ask for help anytime', ['Support', ''], 'Support']
    ],
    slotsLabel: 'Request statuses',
    slotChips: Object.entries(bySt).slice(0, 4).map(([k, v]) => `${k} · ${v}`),
    activityTitle: 'My request history',
    activitySub: 'Latest household food assistance submissions',
    activityPill: `${foods.length} total`,
    activities: foods.slice(0, 6).map(r => ({
      badge: 'FD', title: r.need || `Request ${r.id}`, meta: `Household of ${r.householdSize || 1}`, tag: r.status || 'Pending', time: r.createdAt || ''
    })),
    sideCards: [
      { title: 'Requests by status', linkLabel: 'Open ›', target: 'Food assistance', entries: Object.entries(bySt) },
      { title: 'Dignity guarantees', linkLabel: 'Support ›', target: 'Support', kvs: [
        ['Work required', 'Never'],
        ['Unread alerts', String(unread)],
        ['Open tickets', String(tickets.length)]
      ] }
    ]
  };
}

async function renderOverview(box, fresh = false) {
  box.replaceChildren(renderOverviewSkeleton());
  try {
    const cfg = await loadRoleOverviewConfig(S.user?.role, fresh);
    applyNavCounts(cfg.navCounts, cfg.alertCount);

    const kpiStrip = h('section', {
      class: 'kpi-strip',
      style: `--kpi-cols:${Math.max(1, cfg.kpis.length)}`,
      'aria-label': 'Summary metrics'
    },
      cfg.kpis.map(([label, value, unit, featured, target]) => h('button', {
        type: 'button',
        class: 'kpi-card' + (featured ? ' is-featured' : ''),
        onclick: () => jumpToView(target)
      },
        h('span', { class: 'kpi-label' }, label),
        h('div', { class: 'kpi-bottom' },
          h('strong', { class: 'kpi-val' }, String(value)),
          h('span', { class: 'kpi-unit' }, unit)
        )
      ))
    );

    const stagesHost = h('div', { class: 'pipeline-stages' });
    const renderPipelineStages = stages => {
      const maxVal = Math.max(1, ...stages.map(s => Number(s[1] || 0)));
      const totalVal = stages.reduce((acc, s) => acc + Number(s[1] || 0), 0);
      stagesHost.replaceChildren(...stages.map(([name, rawVal, unit, target, isFinal]) => {
        const num = Number(rawVal || 0);
        const pctHeight = num > 0 ? Math.max(18, Math.round((num / maxVal) * 100)) : 8;
        const share = totalVal > 0 ? Math.round((num / totalVal) * 100) : 0;
        const displayVal = /₹/.test(name) ? `₹${num.toLocaleString('en-IN')}` : String(num);
        return h('button', {
          type: 'button',
          class: 'pipeline-stage' + (isFinal ? ' is-final' : ''),
          onclick: () => jumpToView(target)
        },
          h('div', { class: 'stage-head' },
            h('span', { class: 'stage-pill' }, name),
            h('span', { class: 'stage-pct' }, `${share}% ›`)
          ),
          h('div', { class: 'stage-visual', 'aria-hidden': 'true' },
            h('div', { class: 'stage-bar', style: `--bar-h:${pctHeight}%` })
          ),
          h('div', { class: 'stage-foot' },
            h('strong', {}, displayVal),
            h('span', {}, unit)
          )
        );
      }));
    };

    const segGroup = cfg.pipelineTabs.length > 1
      ? h('div', { class: 'seg-pills', role: 'tablist', 'aria-label': 'Pipeline focus' })
      : '';
    if (segGroup) {
      cfg.pipelineTabs.forEach(([, label, stages], idx) => {
        const tabBtn = h('button', {
          type: 'button',
          role: 'tab',
          class: 'seg-pill' + (idx === 0 ? ' is-active' : ''),
          'aria-selected': String(idx === 0),
          onclick: () => {
            [...segGroup.children].forEach(c => {
              const active = c === tabBtn;
              c.classList.toggle('is-active', active);
              c.setAttribute('aria-selected', String(active));
            });
            renderPipelineStages(stages);
          }
        }, label);
        segGroup.append(tabBtn);
      });
    }
    renderPipelineStages(cfg.pipelineTabs[0][2]);

    const pipelineCard = h('section', { class: 'bento-card pipeline-card' },
      h('div', { class: 'bento-head' },
        h('div', {},
          h('h2', {}, cfg.pipelineTitle),
          h('p', { class: 'bento-sub' }, cfg.pipelineSub)
        ),
        segGroup
      ),
      stagesHost
    );

    const queueCard = h('article', { class: 'bento-card bento-queues' },
      h('div', { class: 'bento-head' },
        h('h2', {}, 'Priority queues'),
        h('button', { type: 'button', class: 'bento-link', onclick: () => jumpToView(cfg.queueTarget) }, cfg.queueLinkText)
      ),
      h('div', { class: 'queue-list' }, cfg.queues.map(([count, title, sub, [badge, badgeCls], target]) => h('button', {
        type: 'button',
        class: 'queue-row',
        onclick: () => jumpToView(target)
      },
        h('strong', { class: 'queue-count' }, count),
        h('div', { class: 'queue-info' }, h('strong', {}, title), h('span', {}, sub)),
        h('span', { class: 'status-badge ' + badgeCls }, badge)
      ))),
      cfg.slotChips && cfg.slotChips.length ? h('div', { class: 'queue-slots' },
        h('span', { class: 'slots-label' }, cfg.slotsLabel),
        h('div', { class: 'slot-chips' }, cfg.slotChips.map(chip => h('span', { class: 'slot-chip' }, chip)))
      ) : ''
    );

    const activityCard = h('article', { class: 'bento-card bento-activity' },
      h('div', { class: 'bento-head' },
        h('div', {},
          h('h2', {}, cfg.activityTitle),
          h('p', { class: 'bento-sub' }, cfg.activitySub)
        ),
        h('span', { class: 'bento-pill' }, cfg.activityPill)
      ),
      cfg.activities.length
        ? h('div', { class: 'activity-cards' }, cfg.activities.map(item => h('div', { class: 'activity-card' },
            h('span', { class: 'act-avatar', 'aria-hidden': 'true' }, initialsOf(item.badge)),
            h('div', { class: 'act-body' },
              h('div', { class: 'act-title-row' },
                h('strong', {}, item.title),
                h('span', { class: 'act-dot-meta' }, item.meta)
              ),
              h('div', { class: 'act-tags' },
                h('span', { class: 'act-tag' }, item.tag),
                item.time ? h('time', {}, /^\d{4}-\d{2}-\d{2}T/.test(item.time) ? formatDate(item.time) : item.time) : ''
              )
            )
          )))
        : h('p', { class: 'empty-inline' }, 'No records available yet.')
    );

    const sideStack = h('div', { class: 'bento-stack' },
      cfg.sideCards.map(sc => h('article', { class: 'bento-card mini-card' },
        h('div', { class: 'bento-head' },
          h('h2', {}, sc.title),
          h('button', { type: 'button', class: 'bento-link', onclick: () => jumpToView(sc.target) }, sc.linkLabel)
        ),
        sc.entries
          ? renderCompactBarList(sc.entries)
          : h('div', { class: 'mini-kv-list' }, sc.kvs.map(([k, val]) =>
              h('div', { class: 'mini-kv' }, h('span', {}, k), h('strong', {}, val))
            ))
      ))
    );

    box.replaceChildren(kpiStrip, pipelineCard, h('div', { class: 'bento-grid' }, queueCard, activityCard, sideStack));
    filterCurrentView();
  } catch (error) { box.replaceChildren(h('p', { class: 'error', role: 'alert' }, error.message)); }
}

function showAuth() {
  document.title = 'Sign in | Food2Work App';
  $('#shell').hidden = true; $('#auth').hidden = false;
  let resetEmailVal = '';
  const login = form({ plain: true, title: 'Sign in to your account', action: 'auth.login', auth: false, submit: 'Sign in', fields: [['email', 'Email', 'email'], ['password', 'Password', 'password']],
    onOk: r => { S.token = r.token; S.user = r.user; save(); boot(); } });
  const reg = form({ plain: true, title: 'Create a pilot account', action: 'auth.register', auth: false, submit: 'Create account',
    fields: [['name', 'Full name'], ['email', 'Email', 'email'], ['phone', 'Phone (optional)', 'tel'], ['password', 'Password', 'password'], ['role', 'I am a', 'select', ROLES], ['regionId', 'Region ID (optional)']],
    onOk: () => { toast('Account created. Please sign in.'); switchAuth('login'); } });
  const resetReq = form({ plain: true, title: 'Reset your password', action: 'auth.reset.request', auth: false, submit: 'Send 6-digit code',
    fields: [['email', 'Account email', 'email']],
    onOk: () => {
      resetEmailVal = resetReq.querySelector('input[name="email"]')?.value || '';
      const confEmail = resetConf.querySelector('input[name="email"]');
      if (confEmail && resetEmailVal) confEmail.value = resetEmailVal;
      toast('If an active account exists, a 6-digit code was sent.');
      switchAuth('reset2');
    } });
  const resetConf = form({ plain: true, title: 'Enter reset code & new password', action: 'auth.reset.confirm', auth: false, submit: 'Update password',
    fields: [['email', 'Account email', 'email'], ['code', '6-digit verification code'], ['newPassword', 'New password (10+ characters)', 'password']],
    onOk: () => { toast('Password updated. Please sign in.'); switchAuth('login'); } });
  reg.hidden = true;
  resetReq.hidden = true;
  resetConf.hidden = true;

  const forgotBtn = h('button', { type: 'button', class: 'auth-link-btn' }, 'Forgot password?');
  const backLoginBtn = h('button', { type: 'button', class: 'auth-link-btn' }, '← Back to sign in');
  backLoginBtn.hidden = true;

  const tLogin = h('button', { class: 'auth-tab', type: 'button', role: 'tab', 'aria-selected': 'true' }, 'Sign in');
  const tReg = h('button', { class: 'auth-tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, 'Create account');
  const switchAuth = mode => {
    login.hidden = mode !== 'login';
    reg.hidden = mode !== 'reg';
    resetReq.hidden = mode !== 'reset1';
    resetConf.hidden = mode !== 'reset2';
    forgotBtn.hidden = mode !== 'login';
    backLoginBtn.hidden = mode !== 'reset1' && mode !== 'reset2';
    tLogin.setAttribute('aria-selected', String(mode === 'login'));
    tReg.setAttribute('aria-selected', String(mode === 'reg'));
  };
  tLogin.addEventListener('click', () => switchAuth('login'));
  tReg.addEventListener('click', () => switchAuth('reg'));
  forgotBtn.addEventListener('click', () => switchAuth('reset1'));
  backLoginBtn.addEventListener('click', () => switchAuth('login'));

  const tabs = h('div', { class: 'auth-tabs', role: 'tablist', 'aria-label': 'Authentication mode' }, tLogin, tReg);
  $('#auth-box').replaceChildren(tabs, login, reg, resetReq, resetConf, forgotBtn, backLoginBtn);
}

function navIconSvg(title) {
  const name = title.toLowerCase();
  const icons = [
    [/overview|dashboard/, 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    [/ngo partner/, 'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z'],
    [/staff/, 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6'],
    [/profile|business/, 'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8'],
    [/job|browse/, 'M3 10h18v10H3zM8 10V7a4 4 0 0 1 8 0v3'],
    [/reconcil|report|transparency/, 'M3 20h18M7 16v-5M12 16V7M17 16v-8'],
    [/donat/, 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z'],
    [/payment/, 'M3 7h18v10H3zM7 12h4M15 12h2'],
    [/application|community|referral/, 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7'],
    [/assignment|worker|work history/, 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0 8'],
    [/food/, 'M4 8h16l-2 12H6zM9 8V5h6v3'],
    [/notification|announcement/, 'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4'],
    [/security/, 'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z'],
    [/database|scale/, 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3zM4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
    [/support/, 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
    [/activity|volunteer/, 'M3 12h4l3-8 4 16 3-8h4'],
    [/employer|verification/, 'M4 21V7l8-4 8 4v14M9 21v-6h6v6M8 10h.01M16 10h.01'],
    [/default/, 'M4 7h16M4 12h16M4 17h10']
  ];
  const d = (icons.find(([pattern]) => pattern.test(name)) || icons[icons.length - 1])[1];
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.75');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  s.append(p);
  return s;
}

function navGroupOf(title) {
  const t = title.toLowerCase();
  if (/overview|food|referral|employer|volunteer|activity|job|assignment|application/.test(t)) return 'Operations';
  if (/ngo|payment|reconcil|donat|transpar|profile|business/.test(t)) return 'Partners & Finance';
  return 'Workspace';
}

function boot() {
  if (!S.token || !S.user) return showAuth();
  $('#auth').hidden = true; $('#shell').hidden = false;
  syncAppSidebar(desktopMQ.matches);
  const userName = String(S.user.name || S.user.role || 'User');
  const userRole = String(S.user.role || 'Beneficiary');
  const sameRole = userName.trim().toLowerCase() === userRole.trim().toLowerCase();
  const initial = initialsOf(userName);
  $('#who').replaceChildren(
    h('span', { class: 'who-avatar', 'aria-hidden': 'true' }, initial),
    h('div', { class: 'who-meta' },
      h('strong', { class: 'who-name' }, userName),
      sameRole ? '' : h('span', { class: 'who-role-sub' }, userRole)
    )
  );
  const wsCard = $('#workspace-card');
  if (wsCard) {
    wsCard.replaceChildren(
      h('span', { class: 'ws-icon', 'aria-hidden': 'true' }, navIconSvg('ngo partner')),
      h('div', { class: 'ws-meta' },
        h('strong', {}, 'Pilot Workspace'),
        h('span', {}, S.user.role)
      )
    );
  }
  const vs = VIEWS[S.user.role] || [], nav = $('#nav');
  navButtons.clear();
  const useGroups = vs.length > 5;
  let lastGroup = '';
  const navNodes = [];
  let firstBtn = null;
  vs.forEach(v => {
    if (useGroups) {
      const grp = navGroupOf(v.title);
      if (grp !== lastGroup) {
        lastGroup = grp;
        navNodes.push(h('div', { class: 'nav-group-label' }, grp));
      }
    }
    const btn = h('button', {
      class: 'nav-btn',
      type: 'button',
      title: v.title,
      onclick: () => show(v, btn)
    },
      h('span', { class: 'nav-icon', 'aria-hidden': 'true' }, navIconSvg(v.title)),
      h('span', { class: 'nav-label' }, v.title),
      h('span', { class: 'nav-count', hidden: '' })
    );
    navButtons.set(v.title.toLowerCase(), btn);
    if (!firstBtn) firstBtn = btn;
    navNodes.push(btn);
  });
  nav.replaceChildren(...navNodes);
  vs.length && firstBtn ? show(vs[0], firstBtn) : $('#main').replaceChildren(h('p', { class: 'empty' }, 'Your dashboard for this role is not available yet.'));
}

async function logout(silent) { if (!silent) { try { await api('auth.logout'); } catch (e) {} } readCache.clear(); refCache.ngos = null; refCache.ts = 0; S.token = null; S.user = null; save(); boot(); }

$('#out').addEventListener('click', () => logout());
const net = () => { $('#offline').hidden = navigator.onLine; };
addEventListener('online', net); addEventListener('offline', net); net();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
warmBackend();
boot();
})();
