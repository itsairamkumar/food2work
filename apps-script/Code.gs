/** Food2Work backend (Apps Script V8). Run setup() once from the editor, then deploy as Web App (Execute as: Me, Access: Anyone). */
const CFG = { VERSION: '0.2.0', SCHEMA: 1, SESSION_H: 12, MAX_FAILS: 5, CLIENT_RATE: 550, LOCK_S: 900, ROUNDS: 2000, FAST_ROUNDS: 600,
  CACHE_TTL: 300, MAX_CACHE_BYTES: 90000,
  PUBLIC_ROLES: ['Worker', 'Beneficiary', 'Donor', 'Volunteer', 'Employer / Business'],
  STAFF_ROLES: ['Regional Administrator', 'NGO Administrator', 'NGO Staff'] };

const s_ = t => t.split(' ');
const SCHEMA = {
  Users: s_('id email pwHash salt name phone role regionId ngoId status createdAt updatedAt'),
  Sessions: s_('id userId tokenHash expiresAt revoked createdAt'),
  Roles: s_('role description'), Permissions: s_('role permission'),
  Regions: s_('id name status'), Cities: s_('id regionId name'),
  Workers: s_('id userId skills experience city availability status createdAt'),
  Employers: s_('id userId business city verified status createdAt regionId'),
  NGOs: s_('id name regionId status createdAt'),
  Beneficiaries: s_('id userId regionId status createdAt'),
  FoodRequests: s_('id userId regionId ngoId householdSize need status reviewedBy reviewNote createdAt updatedAt'),
  FoodDistribution: s_('id requestId ngoId items status distributedBy createdAt'),
  Jobs: s_('id employerId title city workers hours duration pay status createdAt'),
  ManpowerRequests: s_('id employerId jobId count status createdAt'),
  Applications: s_('id jobId workerId status createdAt'),
  Assignments: s_('id jobId workerId status createdAt'),
  Attendance: s_('id assignmentId date status createdAt'),
  Payments: s_('id assignmentId clientAmount workerAmount ngoAmount status reference createdAt'),
  PaymentLedger: s_('id paymentId entry amount reference createdAt'),
  Donations: s_('id donorId amount purpose reference status createdAt'),
  Volunteers: s_('id userId skills city availability status createdAt'),
  VolunteerActivities: s_('id volunteerId activity date status createdAt kind ngoId'),
  Inventory: s_('id ngoId item qty unit updatedAt'),
  Notifications: s_('id userId message read createdAt'),
  SupportTickets: s_('id userId subject body status createdAt'),
  AuditLogs: s_('id userId role action entity entityId detail createdAt'),
  AppConfig: s_('key value'),
  SystemLogs: s_('id level message createdAt')
};

const ROLE_PERMS = {
  'Super Administrator': ['*'],
  'Regional Administrator': ['food.review', 'employer.verify'],
  'NGO Administrator': ['food.review', 'activity.manage', 'donation.report'],
  'NGO Staff': ['food.review', 'activity.manage'],
  'Beneficiary': ['food.request', 'food.own'],
  'Worker': ['worker.profile', 'job.browse', 'job.apply', 'work.own', 'pay.own'],
  'Employer / Business': ['employer.profile', 'job.manage', 'pay.own'],
  'Donor': ['donation.submit', 'donation.report'],
  'Volunteer': ['vol.profile', 'vol.join']
};

/* ---------- per-execution memoization ---------- */
let _dbId = null, _ss = null, _sheets = {}, _headers = {}, _memRows = {};
function resetMem_(full) {
  _memRows = {};
  if (full) { _dbId = null; _ss = null; _sheets = {}; _headers = {}; }
}

/* ---------- entry points ---------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'ping') return out_({ success: true, data: { version: CFG.VERSION } });
  try {
    return HtmlService.createTemplateFromFile('index').evaluate().setTitle('Food2Work Diagnostics');
  } catch (err) {
    return out_({ success: true, message: 'Backend running. Diagnostics page not available.', data: { version: CFG.VERSION } });
  }
}
function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); }
  catch (x) { return out_({ success: false, message: 'Invalid request', errorCode: 'BAD_JSON' }); }
  return out_(handle_(req));
}
function include(n) { return HtmlService.createHtmlOutputFromFile(n).getContent(); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function healthStatus() {
  return { version: CFG.VERSION, schema: CFG.SCHEMA, dbReady: !!PropertiesService.getScriptProperties().getProperty('DB_ID'), execUrl: ScriptApp.getService().getUrl() };
}

/* ---------- router ---------- */
const ROUTES = {
  'system.health': { fn: () => ({ version: CFG.VERSION, schema: CFG.SCHEMA }) },
  'auth.register': { mut: true, fn: register_ },
  'auth.login': { fn: login_ },
  'auth.logout': { auth: true, fn: logout_ },
  'auth.me': { auth: true, fn: (p, u) => u },
  'admin.createStaff': { mut: true, perm: 'admin.users', fn: createStaff_ },
  'food.request': { mut: true, perm: 'food.request', fn: foodRequest_ },
  'food.my': { perm: 'food.own', fn: foodMy_ },
  'food.list': { perm: 'food.review', fn: foodList_ },
  'food.review': { mut: true, perm: 'food.review', fn: foodReview_ },
  'worker.save': { mut: true, perm: 'worker.profile', fn: workerSave_ },
  'worker.me': { perm: 'worker.profile', fn: meFn_('Workers') },
  'employer.save': { mut: true, perm: 'employer.profile', fn: employerSave_ },
  'employer.me': { perm: 'employer.profile', fn: meFn_('Employers') },
  'employer.pending': { perm: 'employer.verify', fn: employerPending_ },
  'employer.verify': { mut: true, perm: 'employer.verify', fn: employerVerify_ },
  'job.create': { mut: true, perm: 'job.manage', fn: jobCreate_ },
  'job.list': { perm: 'job.browse', fn: jobList_ },
  'job.apply': { mut: true, perm: 'job.apply', fn: jobApply_ },
  'application.my': { perm: 'job.apply', fn: appMy_ },
  'application.list': { perm: 'job.manage', fn: appList_ },
  'application.decide': { mut: true, perm: 'job.manage', fn: appDecide_ },
  'assignment.my': { perm: 'work.own', fn: assignmentMy_ },
  'assignment.respond': { mut: true, perm: 'work.own', fn: assignmentRespond_ },
  'assignment.complete': { mut: true, perm: 'job.manage', fn: assignmentComplete_ },
  'attendance.submit': { mut: true, perm: 'work.own', fn: attSubmit_ },
  'attendance.verify': { mut: true, perm: 'job.manage', fn: attVerify_ },
  'payment.my': { perm: 'pay.own', fn: payMy_ },
  'payment.submitRef': { mut: true, perm: 'job.manage', fn: paySubmitRef_ },
  'payment.list': { perm: 'pay.verify', fn: payList_ },
  'payment.transition': { mut: true, perm: 'pay.verify', fn: payTransition_ },
  'donation.submit': { mut: true, perm: 'donation.submit', fn: donSubmit_ },
  'donation.my': { perm: 'donation.submit', fn: donMy_ },
  'donation.list': { perm: 'donation.verify', fn: donList_ },
  'donation.verify': { mut: true, perm: 'donation.verify', fn: donVerify_ },
  'donation.report': { perm: 'donation.report', fn: donReport_ },
  'volunteer.save': { mut: true, perm: 'vol.profile', fn: volSave_ },
  'volunteer.me': { perm: 'vol.profile', fn: meFn_('Volunteers') },
  'activity.create': { mut: true, perm: 'activity.manage', fn: actCreate_ },
  'activity.list': { perm: 'vol.join', fn: actListOpen_ },
  'activity.manage.list': { perm: 'activity.manage', fn: actListManage_ },
  'activity.join': { mut: true, perm: 'vol.join', fn: actJoin_ },
  'activity.my': { perm: 'vol.join', fn: actMy_ },
  'activity.roster': { perm: 'activity.manage', fn: actRoster_ },
  'job.mine': { perm: 'job.manage', fn: jobMine_ },
  'assignment.list': { perm: 'job.manage', fn: asgList_ },
  'attendance.list': { perm: 'job.manage', fn: attList_ },
  'payment.report': { perm: 'pay.verify', fn: payReport_ }
};

function handle_(req) {
  resetMem_(false);
  const rid = String((req && req.requestId) || '').slice(0, 64);
  try {
    const r = ROUTES[req && req.action];
    if (!r) throw err_('UNKNOWN_ACTION', 'Unknown action');
    if (r.mut && !rid) throw err_('VALIDATION_ERROR', 'requestId is required');
    let user = null;
    if (r.auth || r.perm) {
      user = session_(req.token);
      if (!user) throw err_('UNAUTHENTICATED', 'Please sign in');
      if (r.perm && !can_(user, r.perm)) throw err_('FORBIDDEN', 'You are not permitted to do this');
    }
    const cache = CacheService.getScriptCache();
    const ck = r.mut ? 'r_' + sha_((user ? user.id : 'anon') + req.action + rid) : null;
    if (ck) { const hit = cache.get(ck); if (hit) return JSON.parse(hit); }
    const res = { success: true, message: 'OK', data: r.fn(req.payload || {}, user, req), requestId: rid };
    if (ck) { try { cache.put(ck, JSON.stringify(res), 600); } catch (ce) {} }
    return res;
  } catch (e) {
    if (!e.code) log_('ERROR', String(e && e.stack || e));
    return { success: false, message: e.code ? e.message : 'Unable to process your request', errorCode: e.code || 'INTERNAL_ERROR', requestId: rid };
  }
}
function err_(code, msg) { const e = new Error(msg); e.code = code; return e; }
function can_(u, perm) { const p = ROLE_PERMS[u.role] || []; return p.indexOf('*') >= 0 || p.indexOf(perm) >= 0; }

/* ---------- database layer ---------- */
function setup() { return initDb_(); }
function initDb_() {
  return withLock_(() => {
    resetMem_(true);
    const props = PropertiesService.getScriptProperties();
    const id = props.getProperty('DB_ID');
    const ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('Food2Work Database');
    if (!id) props.setProperty('DB_ID', ss.getId());
    _dbId = ss.getId();
    _ss = ss;
    const report = [];
    Object.keys(SCHEMA).forEach(n => {
      let sh = ss.getSheetByName(n);
      // Keep text-only cells (protects IDs and user text) but format only schema
      // columns, not every unused default column in every new sheet.
      if (!sh) { sh = ss.insertSheet(n); sh.getRange(1, 1, sh.getMaxRows(), SCHEMA[n].length).setNumberFormat('@'); report.push('created ' + n); }
      const cur = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
      const missing = SCHEMA[n].filter(c => cur.indexOf(c) < 0);
      if (missing.length) { sh.getRange(1, cur.length + 1, 1, missing.length).setValues([missing]); report.push(n + ' +' + missing.join(',')); }
      sh.setFrozenRows(1);
      _sheets[n] = sh;
      delete _headers[n];
      invalidate_(n);
    });
    const def = ss.getSheetByName('Sheet1');
    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
    seed_(ss, 'Roles', ['Super Administrator', 'Regional Administrator', 'NGO Administrator', 'NGO Staff', 'Employer / Business', 'Worker', 'Beneficiary', 'Donor', 'Volunteer', 'Public Visitor'].map(r => [r, '']));
    seed_(ss, 'Permissions', Object.keys(ROLE_PERMS).reduce((a, r) => a.concat(ROLE_PERMS[r].map(p => [r, p])), []));
    seed_(ss, 'AppConfig', [['schemaVersion', String(CFG.SCHEMA)], ['pilotCountry', 'IN']]);
    log_('INFO', 'initDb ' + (report.join('; ') || 'no changes'));
    return report;
  });
}
function seed_(ss, name, rows) { const sh = ss.getSheetByName(name); if (sh.getLastRow() < 2 && rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows); }
function db_() {
  if (_ss) return _ss;
  if (!_dbId) _dbId = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!_dbId) throw err_('NOT_INITIALISED', 'Backend not initialised');
  _ss = SpreadsheetApp.openById(_dbId);
  return _ss;
}
function sheet_(n) {
  if (_sheets[n]) return _sheets[n];
  const sh = db_().getSheetByName(n);
  if (!sh) throw err_('SCHEMA_MISSING', 'Run setup() to repair the database');
  _sheets[n] = sh;
  return sh;
}
function headers_(n) {
  if (_headers[n]) return _headers[n];
  const cache = CacheService.getScriptCache();
  const hit = cache.get('hdr_' + n);
  if (hit) { _headers[n] = JSON.parse(hit); return _headers[n]; }
  const sh = sheet_(n);
  const cols = sh.getLastColumn();
  const h = cols ? sh.getRange(1, 1, 1, cols).getValues()[0].map(String) : (SCHEMA[n] || []);
  _headers[n] = h;
  if (h.length) { try { cache.put('hdr_' + n, JSON.stringify(h), 3600); } catch (e) {} }
  return h;
}
function invalidate_(n) {
  delete _memRows[n];
  try {
    const cache = CacheService.getScriptCache();
    cache.remove('tbl2_' + n);
    cache.remove('tbl_' + n); // retire the pre-packed cache key during rollout
  } catch (e) {}
}
const NO_TBL_CACHE = { AuditLogs: 1, SystemLogs: 1 };
function rowObjects_(h, matrix) {
  return matrix.map((r, i) => {
    const o = { _row: i + 2 };
    for (let j = 0; j < h.length; j++) o[h[j]] = r[j] === undefined ? '' : String(r[j]);
    return o;
  });
}
function utf8Bytes_(s) {
  let size = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) size++;
    else if (c < 0x800) size += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) { size += 4; i++; }
    else size += 3;
    if (size >= CFG.MAX_CACHE_BYTES) return size;
  }
  return size;
}
function rows_(n) {
  if (_memRows[n]) return _memRows[n];
  const cache = !NO_TBL_CACHE[n] ? CacheService.getScriptCache() : null;
  if (cache) {
    const key = 'tbl2_' + n, hit = cache.get(key);
    if (hit) {
      try {
        const packed = JSON.parse(hit), h = packed[0], matrix = packed[1];
        if (Array.isArray(h) && Array.isArray(matrix)) {
          _headers[n] = h.map(String);
          _memRows[n] = rowObjects_(_headers[n], matrix);
          return _memRows[n];
        }
      } catch (e) {}
      try { cache.remove(key); } catch (e) {}
    }
  }
  const v = sheet_(n).getDataRange().getValues();
  if (!v.length) return [];
  const h = v.shift().map(String);
  _headers[n] = h;
  const out = rowObjects_(h, v);
  _memRows[n] = out;
  if (cache) {
    try {
      // Store the header once and each row as a compact value array. This fits
      // substantially more rows under CacheService's per-item byte limit.
      const packed = JSON.stringify([h, v.map(r => h.map((_, j) => r[j] === undefined ? '' : String(r[j])))]);
      if (utf8Bytes_(packed) < CFG.MAX_CACHE_BYTES) cache.put('tbl2_' + n, packed, CFG.CACHE_TTL);
    } catch (e) {}
  }
  return out;
}
function appendBatch_(n, list) {
  if (!list.length) return;
  const sh = sheet_(n), h = headers_(n);
  const matrix = list.map(o => h.map(k => o[k] === undefined ? '' : String(o[k])));
  // Most writes are one row. appendRow avoids a separate getLastRow() call;
  // keep the contiguous setValues path for the few multi-row ledger writes.
  if (matrix.length === 1) sh.appendRow(matrix[0]);
  else {
    const startRow = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(startRow, 1, matrix.length, h.length).setValues(matrix);
  }
  invalidate_(n);
}
function append_(n, o) { appendBatch_(n, [o]); }
function update_(n, row, patch) {
  const sh = sheet_(n), h = headers_(n);
  const cached = _memRows[n] && _memRows[n].find(x => x._row === row);
  const base = cached
    ? h.map(k => cached[k] === undefined ? '' : String(cached[k]))
    : sh.getRange(row, 1, 1, h.length).getValues()[0].map(v => v === undefined ? '' : String(v));
  let changed = false;
  Object.keys(patch).forEach(k => {
    const c = h.indexOf(k);
    if (c >= 0) { base[c] = String(patch[k]); changed = true; }
  });
  if (changed) {
    sh.getRange(row, 1, 1, h.length).setValues([base]);
    invalidate_(n);
  }
}
function withLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }
function nextId_(prefix) { // call inside withLock_
  const p = PropertiesService.getScriptProperties(), k = 'seq_' + prefix, n = (+p.getProperty(k) || 0) + 1;
  p.setProperty(k, String(n)); return prefix + '-' + ('00000' + n).slice(-5);
}
function now_() { return new Date().toISOString(); }
function str_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max); }
function sha_(t) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t)); }
function descStr_(a, b) { return a < b ? 1 : a > b ? -1 : 0; }
function ascStr_(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function log_(level, msg) { try { append_('SystemLogs', { id: Utilities.getUuid(), level, message: msg.slice(0, 500), createdAt: now_() }); } catch (e) { console.error(msg); } }
function audit_(u, action, entity, entityId, detail) {
  append_('AuditLogs', { id: Utilities.getUuid(), userId: u ? u.id : '', role: u ? u.role : '', action, entity, entityId, detail: str_(detail, 300), createdAt: now_() });
}

/* ---------- authentication ---------- */
// NOTE: Apps Script has no native bcrypt/argon2. Salted, iterated SHA-256 with backward-compatible v2$ round marker.
function iterateSha_(pw, salt, rounds) {
  let d = pw + salt;
  for (let i = 0; i < rounds; i++) d = sha_(d + salt);
  return d;
}
function hash_(pw, salt) { return 'v2$' + iterateSha_(pw, salt, CFG.FAST_ROUNDS); }
function verifyPw_(pw, salt, stored) {
  if (!stored) return false;
  if (stored.indexOf('v2$') === 0) return ('v2$' + iterateSha_(pw, salt, CFG.FAST_ROUNDS)) === stored;
  return iterateSha_(pw, salt, CFG.ROUNDS) === stored;
}
function register_(p) {
  const email = str_(p.email, 120).toLowerCase(), pw = String(p.password || ''), name = str_(p.name, 80), role = String(p.role || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 10 || pw.length > 128 || !name) throw err_('VALIDATION_ERROR', 'Valid name, email and a password of 10+ characters are required');
  if (CFG.PUBLIC_ROLES.indexOf(role) < 0) throw err_('VALIDATION_ERROR', 'Invalid role'); // privileged roles can never be self-assigned
  if (rows_('Users').some(u => u.email.trim().toLowerCase() === email)) throw err_('VALIDATION_ERROR', 'Unable to register with these details');
  const salt = Utilities.getUuid(), pwHash = hash_(pw, salt);
  return withLock_(() => {
    if (rows_('Users').some(u => u.email.trim().toLowerCase() === email)) throw err_('VALIDATION_ERROR', 'Unable to register with these details');
    const id = nextId_('USER'), t = now_();
    append_('Users', { id, email, pwHash, salt, name, phone: str_(p.phone, 20), role, regionId: str_(p.regionId, 40), status: 'Active', createdAt: t, updatedAt: t });
    audit_({ id, role }, 'auth.register', 'Users', id, '');
    return { id, status: 'Active' };
  });
}
function login_(p) {
  const email = str_(p.email, 120).toLowerCase(), cache = CacheService.getScriptCache(), k = 'f_' + sha_(email);
  if ((+cache.get(k) || 0) >= CFG.MAX_FAILS) throw err_('RATE_LIMITED', 'Too many attempts. Try again later.');
  const u = rows_('Users').find(x => x.email.trim().toLowerCase() === email);
  if (!u || u.status !== 'Active' || !verifyPw_(String(p.password || ''), u.salt, u.pwHash)) {
    cache.put(k, String((+cache.get(k) || 0) + 1), CFG.LOCK_S);
    throw err_('AUTH_FAILED', 'Invalid email or password');
  }
  cache.remove(k);
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const th = sha_(token);
  const exp = new Date(Date.now() + CFG.SESSION_H * 36e5).toISOString();
  append_('Sessions', { id: Utilities.getUuid(), userId: u.id, tokenHash: th, expiresAt: exp, revoked: 'no', createdAt: now_() });
  const sessionObj = { id: u.id, name: u.name, email: u.email, role: u.role, regionId: u.regionId, ngoId: u.ngoId, _exp: exp };
  try { cache.put('s_' + th, JSON.stringify(sessionObj), 300); } catch (e) {}
  audit_(u, 'auth.login', 'Users', u.id, '');
  return { token, expiresAt: exp, user: { id: u.id, name: u.name, role: u.role } };
}
function session_(token) {
  if (typeof token !== 'string' || token.length < 40) return null;
  const th = sha_(token), c = CacheService.getScriptCache(), hit = c.get('s_' + th);
  if (hit) { const o = JSON.parse(hit); if (new Date(o._exp) > new Date()) return o; }
  const s = rows_('Sessions').find(x => x.tokenHash === th && x.revoked === 'no' && new Date(x.expiresAt) > new Date());
  if (!s) return null;
  const u = rows_('Users').find(x => x.id === s.userId);
  if (!u || u.status !== 'Active') return null;
  const o = { id: u.id, name: u.name, email: u.email, role: u.role, regionId: u.regionId, ngoId: u.ngoId, _exp: s.expiresAt };
  try { c.put('s_' + th, JSON.stringify(o), 300); } catch (e) {}
  return o;
}
function logout_(p, u, req) {
  const th = sha_(req.token), s = rows_('Sessions').find(x => x.tokenHash === th);
  if (s) update_('Sessions', s._row, { revoked: 'yes' });
  CacheService.getScriptCache().remove('s_' + th);
  audit_(u, 'auth.logout', 'Users', u.id, ''); return {};
}
function bootstrapAdmin() {
  const pr = PropertiesService.getScriptProperties(), email = (pr.getProperty('BOOTSTRAP_EMAIL') || '').toLowerCase(), pw = pr.getProperty('BOOTSTRAP_PASSWORD');
  if (!email || !pw || pw.length < 12) throw new Error('Set BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD (12+ chars) first');
  if (rows_('Users').some(u => u.role === 'Super Administrator')) throw new Error('Super Administrator already exists');
  const salt = Utilities.getUuid(), pwHash = hash_(pw, salt);
  withLock_(() => {
    if (rows_('Users').some(u => u.role === 'Super Administrator')) throw new Error('Super Administrator already exists');
    const id = nextId_('USER'), t = now_();
    append_('Users', { id, email, pwHash, salt, name: 'Super Administrator', role: 'Super Administrator', status: 'Active', createdAt: t, updatedAt: t });
    audit_({ id, role: 'Super Administrator' }, 'bootstrap', 'Users', id, '');
  });
  pr.deleteProperty('BOOTSTRAP_PASSWORD');
}
function createStaff_(p, u) {
  const email = str_(p.email, 120).toLowerCase(), pw = String(p.password || ''), role = String(p.role || '');
  if (CFG.STAFF_ROLES.indexOf(role) < 0 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pw.length < 12) throw err_('VALIDATION_ERROR', 'Invalid staff details');
  const region = str_(p.regionId, 40), ngo = str_(p.ngoId, 40);
  if ((role === 'Regional Administrator' && !region) || (role !== 'Regional Administrator' && !ngo)) throw err_('VALIDATION_ERROR', 'Region or NGO scope is required');
  if (rows_('Users').some(x => x.email.trim().toLowerCase() === email)) throw err_('VALIDATION_ERROR', 'Unable to create this account');
  const salt = Utilities.getUuid(), pwHash = hash_(pw, salt);
  return withLock_(() => {
    if (rows_('Users').some(x => x.email.trim().toLowerCase() === email)) throw err_('VALIDATION_ERROR', 'Unable to create this account');
    const id = nextId_('USER'), t = now_();
    append_('Users', { id, email, pwHash, salt, name: str_(p.name, 80), role, regionId: region, ngoId: ngo, status: 'Active', createdAt: t, updatedAt: t });
    audit_(u, 'admin.createStaff', 'Users', id, role); return { id, role };
  });
}

/* ---------- food assistance (independent of employment) ---------- */
const FOOD_PUBLIC = r => ({ id: r.id, regionId: r.regionId, ngoId: r.ngoId, householdSize: +r.householdSize, need: r.need, status: r.status, createdAt: r.createdAt });
function inScope_(u, r) {
  if (u.role === 'Super Administrator') return true;
  if (u.role === 'Regional Administrator') return !!u.regionId && r.regionId === u.regionId;
  return !!u.ngoId && r.ngoId === u.ngoId;
}
function foodRequest_(p, u) {
  const need = str_(p.need, 500), region = str_(p.regionId, 40), size = Math.min(Math.max(parseInt(p.householdSize, 10) || 1, 1), 30);
  if (!need || !region) throw err_('VALIDATION_ERROR', 'Region and need are required');
  return withLock_(() => {
    const week = Date.now() - 7 * 864e5;
    if (rows_('FoodRequests').some(r => r.userId === u.id && (r.status === 'Pending' || r.status === 'Approved') && new Date(r.createdAt).getTime() > week))
      throw err_('DUPLICATE', 'You already have an open request');
    const id = nextId_('FOOD'), t = now_();
    append_('FoodRequests', { id, userId: u.id, regionId: region, ngoId: str_(p.ngoId, 40), householdSize: size, need, status: 'Pending', createdAt: t, updatedAt: t });
    audit_(u, 'food.request', 'FoodRequests', id, ''); return { id, status: 'Pending' };
  });
}
function foodMy_(p, u) { return rows_('FoodRequests').filter(r => r.userId === u.id).map(FOOD_PUBLIC).reverse(); }
function foodList_(p, u) {
  const size = Math.min(Math.max(parseInt(p.pageSize, 10) || 20, 1), 50), page = Math.max(parseInt(p.page, 10) || 1, 1), st = str_(p.status, 20);
  const all = rows_('FoodRequests').filter(r => inScope_(u, r) && (!st || r.status === st)).sort((a, b) => descStr_(a.createdAt, b.createdAt));
  return { total: all.length, page, pageSize: size, items: all.slice((page - 1) * size, page * size).map(FOOD_PUBLIC) };
}
function foodReview_(p, u) {
  if (['Approved', 'Rejected'].indexOf(p.decision) < 0) throw err_('VALIDATION_ERROR', 'Invalid decision');
  return withLock_(() => {
    const r = rows_('FoodRequests').find(x => x.id === p.id);
    if (!r || !inScope_(u, r)) throw err_('NOT_FOUND', 'Request not found');
    if (r.status !== 'Pending') throw err_('INVALID_STATE', 'Request already reviewed');
    update_('FoodRequests', r._row, { status: p.decision, reviewedBy: u.id, reviewNote: str_(p.note, 300), updatedAt: now_() });
    audit_(u, 'food.review', 'FoodRequests', r.id, p.decision); return { id: r.id, status: p.decision };
  });
}

/* ---------- employment ---------- */
function mine_(t, u) { return rows_(t).find(r => r.userId === u.id); }
function pub_(r) { const o = Object.assign({}, r); delete o._row; return o; }
function meFn_(t) { return (p, u) => { const r = mine_(t, u); return r ? pub_(r) : null; }; }
function num_(v, lo, hi) { const n = Number(v); if (!isFinite(n) || n < lo || n > hi) throw err_('VALIDATION_ERROR', 'Invalid number'); return n; }
function page_(all, p) {
  const size = Math.min(Math.max(parseInt(p.pageSize, 10) || 20, 1), 50), pg = Math.max(parseInt(p.page, 10) || 1, 1);
  return { total: all.length, page: pg, pageSize: size, items: all.slice((pg - 1) * size, pg * size) };
}
function ownJob_(u, jobId) {
  const e = mine_('Employers', u), j = rows_('Jobs').find(x => x.id === jobId);
  if (!e || !j || j.employerId !== e.id) throw err_('NOT_FOUND', 'Not found');
  return j;
}
function upsert_(t, prefix, f, u) {
  return withLock_(() => {
    const r = mine_(t, u);
    if (r) { update_(t, r._row, f); return { id: r.id }; }
    const id = nextId_(prefix); append_(t, Object.assign({}, f, { id, userId: u.id, status: 'Active', createdAt: now_() })); return { id };
  });
}
function workerSave_(p, u) {
  const f = { skills: str_(p.skills, 200), experience: str_(p.experience, 200), city: str_(p.city, 60), availability: str_(p.availability, 100) };
  if (!f.city) throw err_('VALIDATION_ERROR', 'City is required');
  return upsert_('Workers', 'WORKER', f, u);
}
function employerSave_(p, u) {
  const f = { business: str_(p.business, 100), city: str_(p.city, 60) };
  if (!f.business || !f.city) throw err_('VALIDATION_ERROR', 'Business name and city are required');
  return withLock_(() => {
    const e = mine_('Employers', u);
    if (e) { if (e.business !== f.business) f.verified = 'no'; update_('Employers', e._row, f); return { id: e.id }; }
    const id = nextId_('EMP');
    append_('Employers', Object.assign(f, { id, userId: u.id, regionId: u.regionId, verified: 'no', status: 'Active', createdAt: now_() })); return { id, verified: 'no' };
  });
}
function empInScope_(u, e) { return u.role === 'Super Administrator' || (u.role === 'Regional Administrator' && !!u.regionId && e.regionId === u.regionId); }
function employerPending_(p, u) { return rows_('Employers').filter(e => e.verified !== 'yes' && empInScope_(u, e)).map(pub_); }
function employerVerify_(p, u) {
  return withLock_(() => {
    const e = rows_('Employers').find(x => x.id === p.id);
    if (!e || !empInScope_(u, e)) throw err_('NOT_FOUND', 'Employer not found');
    update_('Employers', e._row, { verified: 'yes' }); audit_(u, 'employer.verify', 'Employers', e.id, ''); return { id: e.id, verified: 'yes' };
  });
}
function jobCreate_(p, u) {
  const e = mine_('Employers', u);
  if (!e || e.verified !== 'yes') throw err_('NOT_VERIFIED', 'Business verification is pending');
  const f = { title: str_(p.title, 100), city: str_(p.city, 60), hours: str_(p.hours, 60), duration: str_(p.duration, 60), workers: num_(p.workers, 1, 500), pay: num_(p.pay, 1, CFG.CLIENT_RATE - 1) };
  if (!f.title || !f.city || !f.hours || !f.duration) throw err_('VALIDATION_ERROR', 'Title, city, hours and duration are required');
  return withLock_(() => {
    const id = nextId_('JOB'), t = now_();
    append_('Jobs', Object.assign(f, { id, employerId: e.id, status: 'Open', createdAt: t }));
    append_('ManpowerRequests', { id: nextId_('MPR'), employerId: e.id, jobId: id, count: f.workers, status: 'Open', createdAt: t });
    audit_(u, 'job.create', 'Jobs', id, ''); return { id, status: 'Open' };
  });
}
function jobList_(p) {
  const emp = {}; rows_('Employers').forEach(e => emp[e.id] = e.business);
  const all = rows_('Jobs').filter(j => j.status === 'Open').sort((a, b) => descStr_(a.createdAt, b.createdAt))
    .map(j => ({ id: j.id, title: j.title, business: emp[j.employerId] || '', city: j.city, workers: +j.workers, hours: j.hours, duration: j.duration, pay: +j.pay }));
  return page_(all, p);
}
function jobApply_(p, u) {
  const w = mine_('Workers', u);
  if (!w) throw err_('PROFILE_REQUIRED', 'Create your worker profile first');
  return withLock_(() => {
    const j = rows_('Jobs').find(x => x.id === p.jobId);
    if (!j || j.status !== 'Open') throw err_('NOT_FOUND', 'Job not available');
    if (rows_('Applications').some(a => a.jobId === j.id && a.workerId === w.id)) throw err_('DUPLICATE', 'Already applied');
    const id = nextId_('APP'); append_('Applications', { id, jobId: j.id, workerId: w.id, status: 'Applied', createdAt: now_() }); return { id, status: 'Applied' };
  });
}
function appMy_(p, u) {
  const w = mine_('Workers', u); if (!w) return [];
  const jobs = {}; rows_('Jobs').forEach(j => jobs[j.id] = j.title);
  return rows_('Applications').filter(a => a.workerId === w.id).map(a => ({ id: a.id, jobId: a.jobId, job: jobs[a.jobId], status: a.status, createdAt: a.createdAt }));
}
function appList_(p, u) {
  const j = ownJob_(u, p.jobId), ws = {}; rows_('Workers').forEach(w => ws[w.id] = w);
  return rows_('Applications').filter(a => a.jobId === j.id).map(a => { const w = ws[a.workerId] || {}; return { id: a.id, status: a.status, skills: w.skills, experience: w.experience, city: w.city }; });
}
function appDecide_(p, u) {
  if (['Selected', 'Rejected'].indexOf(p.decision) < 0) throw err_('VALIDATION_ERROR', 'Invalid decision');
  return withLock_(() => {
    const a = rows_('Applications').find(x => x.id === p.id); if (!a) throw err_('NOT_FOUND', 'Not found');
    const j = ownJob_(u, a.jobId);
    if (a.status !== 'Applied') throw err_('INVALID_STATE', 'Already decided');
    if (p.decision === 'Selected') {
      const taken = rows_('Assignments').filter(x => x.jobId === j.id && ['Declined', 'Cancelled'].indexOf(x.status) < 0).length;
      if (taken >= +j.workers) throw err_('CAPACITY_FULL', 'All positions are filled');
      append_('Assignments', { id: nextId_('ASG'), jobId: j.id, workerId: a.workerId, status: 'Offered', createdAt: now_() });
    }
    update_('Applications', a._row, { status: p.decision }); audit_(u, 'application.decide', 'Applications', a.id, p.decision); return { id: a.id, status: p.decision };
  });
}
function assignmentMy_(p, u) {
  const w = mine_('Workers', u); if (!w) return [];
  const jobs = {}; rows_('Jobs').forEach(j => jobs[j.id] = j);
  return rows_('Assignments').filter(a => a.workerId === w.id).map(a => { const j = jobs[a.jobId] || {}; return { id: a.id, status: a.status, title: j.title, city: j.city, hours: j.hours, duration: j.duration, pay: +j.pay }; });
}
function assignmentRespond_(p, u) {
  const w = mine_('Workers', u);
  return withLock_(() => {
    const a = w && rows_('Assignments').find(x => x.id === p.id && x.workerId === w.id);
    if (!a) throw err_('NOT_FOUND', 'Not found');
    if (a.status !== 'Offered') throw err_('INVALID_STATE', 'Offer already answered');
    const st = p.accept === true ? 'Active' : 'Declined'; // employment is voluntary
    update_('Assignments', a._row, { status: st }); audit_(u, 'assignment.respond', 'Assignments', a.id, st); return { id: a.id, status: st };
  });
}
function attSubmit_(p, u) {
  const w = mine_('Workers', u), d = String(p.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > now_().slice(0, 10)) throw err_('VALIDATION_ERROR', 'Invalid date');
  return withLock_(() => {
    const a = w && rows_('Assignments').find(x => x.id === p.assignmentId && x.workerId === w.id && x.status === 'Active');
    if (!a) throw err_('NOT_FOUND', 'Active assignment not found');
    if (rows_('Attendance').some(x => x.assignmentId === a.id && x.date === d)) throw err_('DUPLICATE', 'Attendance already submitted');
    const id = nextId_('ATT'); append_('Attendance', { id, assignmentId: a.id, date: d, status: 'Submitted', createdAt: now_() }); return { id, status: 'Submitted' };
  });
}
function attVerify_(p, u) {
  return withLock_(() => {
    const t = rows_('Attendance').find(x => x.id === p.id); if (!t) throw err_('NOT_FOUND', 'Not found');
    const a = rows_('Assignments').find(x => x.id === t.assignmentId); if (!a) throw err_('NOT_FOUND', 'Assignment not found');
    ownJob_(u, a.jobId);
    update_('Attendance', t._row, { status: 'Verified' }); audit_(u, 'attendance.verify', 'Attendance', t.id, ''); return { id: t.id, status: 'Verified' };
  });
}

/* ---------- payments (manual verification; ledger is append-only) ---------- */
function ledger_(payId, entry, amount, ref) { append_('PaymentLedger', { id: Utilities.getUuid(), paymentId: payId, entry, amount: amount === undefined ? '' : amount, reference: ref || '', createdAt: now_() }); }
function refUsed_(ref) { return rows_('Payments').some(x => x.reference === ref) || rows_('PaymentLedger').some(x => x.reference === ref); }
function assignmentComplete_(p, u) {
  return withLock_(() => {
    const a = rows_('Assignments').find(x => x.id === p.id); if (!a) throw err_('NOT_FOUND', 'Not found');
    const j = ownJob_(u, a.jobId);
    if (a.status !== 'Active') throw err_('INVALID_STATE', 'Assignment is not active');
    if (!rows_('Attendance').some(x => x.assignmentId === a.id && x.status === 'Verified')) throw err_('INVALID_STATE', 'Verify attendance first');
    if (rows_('Payments').some(x => x.assignmentId === a.id)) throw err_('DUPLICATE', 'Payment already created');
    const pay = +j.pay, id = nextId_('PAY'), ts = now_();
    append_('Payments', { id, assignmentId: a.id, clientAmount: CFG.CLIENT_RATE, workerAmount: pay, ngoAmount: CFG.CLIENT_RATE - pay, status: 'Pending', createdAt: ts });
    appendBatch_('PaymentLedger', [
      { id: Utilities.getUuid(), paymentId: id, entry: 'CLIENT_DUE', amount: CFG.CLIENT_RATE, reference: '', createdAt: ts },
      { id: Utilities.getUuid(), paymentId: id, entry: 'WORKER_DUE', amount: pay, reference: '', createdAt: ts },
      { id: Utilities.getUuid(), paymentId: id, entry: 'NGO_ALLOC', amount: CFG.CLIENT_RATE - pay, reference: '', createdAt: ts }
    ]);
    update_('Assignments', a._row, { status: 'Completed' }); audit_(u, 'assignment.complete', 'Assignments', a.id, id); return { assignmentId: a.id, paymentId: id, status: 'Pending' };
  });
}
function payMy_(p, u) {
  const asg = rows_('Assignments'), jobs = {}; rows_('Jobs').forEach(j => jobs[j.id] = j);
  let mineA = {};
  if (u.role === 'Worker') { const w = mine_('Workers', u); asg.filter(a => w && a.workerId === w.id).forEach(a => mineA[a.id] = 1); }
  else { const e = mine_('Employers', u); asg.filter(a => e && jobs[a.jobId] && jobs[a.jobId].employerId === e.id).forEach(a => mineA[a.id] = 1); }
  return rows_('Payments').filter(x => mineA[x.assignmentId]).map(x => u.role === 'Worker'
    ? { id: x.id, assignmentId: x.assignmentId, amount: +x.workerAmount, status: x.status }
    : { id: x.id, assignmentId: x.assignmentId, amount: +x.clientAmount, status: x.status, reference: x.reference });
}
function paySubmitRef_(p, u) {
  const ref = str_(p.reference, 60);
  if (ref.length < 6) throw err_('VALIDATION_ERROR', 'Enter the payment reference (min 6 characters)');
  return withLock_(() => {
    const x = rows_('Payments').find(y => y.id === p.id); if (!x) throw err_('NOT_FOUND', 'Not found');
    const a = rows_('Assignments').find(y => y.id === x.assignmentId); if (!a) throw err_('NOT_FOUND', 'Assignment not found');
    ownJob_(u, a.jobId);
    if (x.status !== 'Pending') throw err_('INVALID_STATE', 'Reference already submitted');
    if (refUsed_(ref)) throw err_('DUPLICATE', 'This reference was already used');
    update_('Payments', x._row, { status: 'Awaiting Verification', reference: ref }); ledger_(x.id, 'CLIENT_REF_SUBMITTED', x.clientAmount, ref);
    return { id: x.id, status: 'Awaiting Verification' };
  });
}
function payList_(p) { const st = str_(p.status, 30); return page_(rows_('Payments').filter(x => !st || x.status === st).map(pub_), p); }
const PAY_TRANS = { 'Pending': ['Disputed'], 'Awaiting Verification': ['Approved', 'Failed', 'Disputed'], 'Approved': ['Processing', 'Disputed'], 'Processing': ['Paid', 'Failed'], 'Paid': ['Refunded', 'Disputed'], 'Failed': ['Pending'], 'Disputed': ['Approved', 'Refunded'] };
function payTransition_(p, u) {
  const to = String(p.to || ''), ref = str_(p.reference, 60);
  return withLock_(() => {
    const x = rows_('Payments').find(y => y.id === p.id); if (!x) throw err_('NOT_FOUND', 'Not found');
    if ((PAY_TRANS[x.status] || []).indexOf(to) < 0) throw err_('INVALID_STATE', 'Transition not allowed');
    if (to === 'Paid') { if (ref.length < 6 || refUsed_(ref)) throw err_('VALIDATION_ERROR', 'A unique worker payout reference is required'); ledger_(x.id, 'WORKER_PAID', x.workerAmount, ref); }
    else ledger_(x.id, 'STATUS_' + to.toUpperCase().replace(/ /g, '_'), '', ref && !refUsed_(ref) ? ref : '');
    update_('Payments', x._row, { status: to }); audit_(u, 'payment.transition', 'Payments', x.id, x.status + '>' + to); return { id: x.id, status: to };
  });
}
function payReport_() {
  const r = {}; rows_('Payments').forEach(x => { const o = r[x.status] = r[x.status] || { count: 0, client: 0, worker: 0, ngo: 0 }; o.count++; o.client += +x.clientAmount; o.worker += +x.workerAmount; o.ngo += +x.ngoAmount; });
  return r;
}

/* ---------- employer lists ---------- */
function jobMine_(p, u) { const e = mine_('Employers', u); return rows_('Jobs').filter(j => e && j.employerId === e.id).map(j => ({ id: j.id, title: j.title, city: j.city, workers: +j.workers, pay: +j.pay, status: j.status })); }
function asgList_(p, u) { const j = ownJob_(u, p.jobId), ws = {}; rows_('Workers').forEach(w => ws[w.id] = w); return rows_('Assignments').filter(a => a.jobId === j.id).map(a => ({ id: a.id, status: a.status, city: (ws[a.workerId] || {}).city })); }
function attList_(p, u) { const a = rows_('Assignments').find(x => x.id === p.assignmentId); if (!a) throw err_('NOT_FOUND', 'Not found'); ownJob_(u, a.jobId); return rows_('Attendance').filter(x => x.assignmentId === a.id).map(x => ({ id: x.id, date: x.date, status: x.status })); }

/* ---------- donations (records only; verification is manual) ---------- */
function donSubmit_(p, u) {
  const amount = num_(p.amount, 1, 10000000), purpose = str_(p.purpose, 100), ref = str_(p.reference, 60);
  if (!purpose || ref.length < 6) throw err_('VALIDATION_ERROR', 'Purpose and a payment reference (min 6 characters) are required');
  return withLock_(() => {
    if (rows_('Donations').some(d => d.reference === ref)) throw err_('DUPLICATE', 'This reference was already submitted');
    const id = nextId_('DON'); append_('Donations', { id, donorId: u.id, amount, purpose, reference: ref, status: 'Pending', createdAt: now_() });
    audit_(u, 'donation.submit', 'Donations', id, ''); return { id, status: 'Pending' };
  });
}
const DON_PUBLIC = d => ({ id: d.id, amount: +d.amount, purpose: d.purpose, reference: d.reference, status: d.status, createdAt: d.createdAt });
function donMy_(p, u) { return rows_('Donations').filter(d => d.donorId === u.id).map(DON_PUBLIC); }
function donList_(p) { const st = str_(p.status, 20); return page_(rows_('Donations').filter(d => !st || d.status === st).map(DON_PUBLIC), p); }
function donVerify_(p, u) {
  if (['Verified', 'Rejected'].indexOf(p.decision) < 0) throw err_('VALIDATION_ERROR', 'Invalid decision');
  return withLock_(() => {
    const d = rows_('Donations').find(x => x.id === p.id); if (!d) throw err_('NOT_FOUND', 'Not found');
    if (d.status !== 'Pending') throw err_('INVALID_STATE', 'Already decided');
    update_('Donations', d._row, { status: p.decision }); audit_(u, 'donation.verify', 'Donations', d.id, p.decision); return { id: d.id, status: p.decision };
  });
}
function donReport_() { // aggregated only: no donor details
  const r = { count: 0, total: 0, byPurpose: {} };
  rows_('Donations').filter(d => d.status === 'Verified').forEach(d => { r.count++; r.total += +d.amount; r.byPurpose[d.purpose] = (r.byPurpose[d.purpose] || 0) + +d.amount; });
  return r;
}

/* ---------- volunteers (VolunteerActivities holds kind=Activity and kind=Join rows) ---------- */
function volSave_(p, u) {
  const f = { skills: str_(p.skills, 200), city: str_(p.city, 60), availability: str_(p.availability, 100) };
  if (!f.city) throw err_('VALIDATION_ERROR', 'City is required');
  return upsert_('Volunteers', 'VOL', f, u);
}
function actCreate_(p, u) {
  const ngo = u.role === 'Super Administrator' ? str_(p.ngoId, 40) : u.ngoId, title = str_(p.title, 100), date = String(p.date || '');
  if (!ngo || !title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err_('VALIDATION_ERROR', 'Title, date and NGO scope are required');
  return withLock_(() => {
    const id = nextId_('ACT'); append_('VolunteerActivities', { id, kind: 'Activity', ngoId: ngo, activity: title, date, status: 'Open', createdAt: now_() });
    audit_(u, 'activity.create', 'VolunteerActivities', id, ''); return { id, status: 'Open' };
  });
}
const ACT_PUBLIC = a => ({ id: a.id, title: a.activity, date: a.date, ngoId: a.ngoId, status: a.status });
const acts_ = () => rows_('VolunteerActivities').filter(a => a.kind === 'Activity');
function actListOpen_() { return acts_().filter(a => a.status === 'Open').sort((a, b) => ascStr_(a.date, b.date)).map(ACT_PUBLIC); }
function actListManage_(p, u) { return acts_().filter(a => u.role === 'Super Administrator' || (!!u.ngoId && a.ngoId === u.ngoId)).map(ACT_PUBLIC); }
function actJoin_(p, u) {
  const v = mine_('Volunteers', u); if (!v) throw err_('PROFILE_REQUIRED', 'Create your volunteer profile first');
  return withLock_(() => {
    const a = acts_().find(x => x.id === p.activityId && x.status === 'Open'); if (!a) throw err_('NOT_FOUND', 'Activity not available');
    if (rows_('VolunteerActivities').some(x => x.kind === 'Join' && x.activity === a.id && x.volunteerId === v.id)) throw err_('DUPLICATE', 'Already joined');
    const id = nextId_('VJOIN'); append_('VolunteerActivities', { id, kind: 'Join', volunteerId: v.id, activity: a.id, status: 'Joined', createdAt: now_() }); return { id, status: 'Joined' };
  });
}
function actMy_(p, u) {
  const v = mine_('Volunteers', u); if (!v) return []; const m = {}; acts_().forEach(a => m[a.id] = a);
  return rows_('VolunteerActivities').filter(x => x.kind === 'Join' && x.volunteerId === v.id).map(x => ({ id: x.id, title: (m[x.activity] || {}).activity, date: (m[x.activity] || {}).date, status: x.status }));
}
function actRoster_(p, u) {
  const a = acts_().find(x => x.id === p.activityId);
  if (!a || !(u.role === 'Super Administrator' || (!!u.ngoId && a.ngoId === u.ngoId))) throw err_('NOT_FOUND', 'Not found');
  const vs = {}, us = {}; rows_('Volunteers').forEach(v => vs[v.id] = v); rows_('Users').forEach(x => us[x.id] = x);
  return rows_('VolunteerActivities').filter(x => x.kind === 'Join' && x.activity === a.id).map(x => { const v = vs[x.volunteerId] || {}; return { name: (us[v.userId] || {}).name, city: v.city, skills: v.skills, status: x.status }; });
}
