const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
let lockDepth = 0, digestCallsUnderLock = 0;
const mkSheet = () => { const d = []; const sh = { d,
  getLastColumn: () => d.reduce((m, r) => Math.max(m, r.length), 0), getLastRow: () => d.length, getMaxRows: () => 1000, getMaxColumns: () => 26, setFrozenRows() {},
  getDataRange: () => ({ getValues: () => d.map(r => r.slice()) }), appendRow: r => { d.push(r.slice()); },
  getRange: (r, c, nr = 1, nc = 1) => ({ getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? '')),
    setValues: v => v.forEach((row, i) => row.forEach((x, j) => { (d[r - 1 + i] = d[r - 1 + i] || [])[c - 1 + j] = x; })),
    setValue: x => { (d[r - 1] = d[r - 1] || [])[c - 1] = x; }, setNumberFormat() {} }) }; return sh; };
const dbs = {};
const props = {}, cache = new Map();
const sb = { console,
  SpreadsheetApp: { create: n => { const sheets = { Sheet1: mkSheet() }, id = 'ss' + Object.keys(dbs).length; dbs[id] = { getId: () => id, getSheetByName: n => sheets[n] || null, insertSheet: n => sheets[n] = mkSheet(), getSheets: () => Object.values(sheets), deleteSheet: s => { for (const k in sheets) if (sheets[k] === s) delete sheets[k]; }, sheets }; return dbs[id]; }, openById: id => dbs[id] },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
  CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
  LockService: { getScriptLock: () => ({ waitLock() { lockDepth++; }, releaseLock() { lockDepth--; } }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, computeDigest: (a, t) => { if (lockDepth) digestCallsUnderLock++; return crypto.createHash('sha256').update(t).digest(); }, base64Encode: b => Buffer.from(b).toString('base64') } };
vm.createContext(sb); vm.runInContext(fs.readFileSync(require('path').join(__dirname, '../apps-script/Code.gs'), 'utf8'), sb);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL:', m)); };
const call = (action, payload = {}, token) => sb.handle_({ action, requestId: crypto.randomUUID(), token, payload });
const today = new Date().toISOString().slice(0, 10);
const reg = (email, role, extra = {}) => call('auth.register', Object.assign({ name: email.split('@')[0], email, password: 'Password#12345', role }, extra));
const login = (email, pw = 'Password#12345') => call('auth.login', { email, password: pw });
const err = (r, code, m) => ok(!r.success && r.errorCode === code, m + ' -> ' + JSON.stringify(r).slice(0, 120));
const good = (r, m) => { ok(r.success, m + ' -> ' + JSON.stringify(r).slice(0, 160)); return r.data; };
(function main() {
  sb.setup(); const n1 = Object.keys(dbs.ss0.sheets).length; const rep2 = sb.setup();
  ok(n1 === 28 && rep2.length === 0 && Object.keys(dbs.ss0.sheets).length === 28, 'idempotent setup, 28 sheets: ' + n1);
  props.BOOTSTRAP_EMAIL = 'admin@x.org'; props.BOOTSTRAP_PASSWORD = 'AdminPassword#123'; sb.bootstrapAdmin(); ok(!props.BOOTSTRAP_PASSWORD, 'bootstrap password removed');
  const A = good(login('admin@x.org', 'AdminPassword#123'), 'admin login').token;
  err(await0(reg('evil@x.org', 'Super Administrator')), 'VALIDATION_ERROR', 'privileged self-register blocked');
  const bt = good(login((reg('ben@x.org', 'Beneficiary', { regionId: 'R1' }), 'ben@x.org')), 'ben login').token;
  reg('wk@x.org', 'Worker'); reg('wk2@x.org', 'Worker'); reg('emp@x.org', 'Employer / Business', { regionId: 'R1' }); reg('don@x.org', 'Donor'); reg('vol@x.org', 'Volunteer');
  // food
  const f = good(call('food.request', { regionId: 'R1', need: 'Rice', householdSize: 4 }, bt), 'food request').id;
  err(call('food.request', { regionId: 'R1', need: 'More', householdSize: 2 }, bt), 'DUPLICATE', 'food duplicate');
  err(call('food.list', {}, bt), 'FORBIDDEN', 'beneficiary cannot list');
  err(call('food.list', {}), 'UNAUTHENTICATED', 'no token');
  good(call('staff' && 'admin.createStaff', { email: 'staff@x.org', password: 'StaffPassword#123', role: 'NGO Staff', ngoId: 'N1', name: 'Staff' }, A), 'create staff');
  good(call('admin.createStaff', { email: 'staff2@x.org', password: 'StaffPassword#123', role: 'NGO Staff', ngoId: 'N2', name: 'Staff2' }, A), 'create staff2');
  const S1 = good(login('staff@x.org', 'StaffPassword#123'), 'staff login').token, S2 = good(login('staff2@x.org', 'StaffPassword#123'), 'staff2 login').token;
  ok(good(call('food.list', {}, S1), 'staff list').total === 0, 'NGO staff scope excludes unrelated request');
  err(call('admin.createStaff', {}, S1), 'FORBIDDEN', 'staff cannot create staff');
  ok(good(call('food.list', {}, A), 'admin list').total === 1, 'admin sees request');
  good(call('food.review', { id: f, decision: 'Approved' }, A), 'approve'); err(call('food.review', { id: f, decision: 'Rejected' }, A), 'INVALID_STATE', 'double review');
  ok(good(call('food.my', {}, bt), 'food.my')[0].status === 'Approved', 'beneficiary sees approved');
  // employment + payments
  const et = good(login('emp@x.org'), 'emp login').token, wt = good(login('wk@x.org'), 'wk login').token, wt2 = good(login('wk2@x.org'), 'wk2 login').token;
  const emp = good(call('employer.save', { business: 'Acme', city: 'Kolkata' }, et), 'employer save');
  err(call('job.create', { title: 'Loader', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 400 }, et), 'NOT_VERIFIED', 'unverified employer blocked');
  ok(good(call('employer.pending', {}, A), 'pending').length === 1, 'pending list');
  good(call('employer.verify', { id: emp.id }, A), 'verify employer');
  err(call('job.create', { title: 'Loader', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 600 }, et), 'VALIDATION_ERROR', 'pay >= client rate rejected');
  const job = good(call('job.create', { title: 'Loader', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 400 }, et), 'job create').id;
  err(call('job.create', {}, wt), 'FORBIDDEN', 'worker cannot create job');
  err(call('job.apply', { jobId: job }, wt), 'PROFILE_REQUIRED', 'apply needs profile');
  good(call('worker.save', { city: 'Kolkata', skills: 'lifting' }, wt), 'worker save'); good(call('worker.save', { city: 'Kolkata' }, wt2), 'worker2 save');
  ok(good(call('worker.save', { city: 'Howrah' }, wt), 'worker upsert').id === 'WORKER-00001', 'worker upsert same id');
  ok(good(call('job.list', {}, wt), 'job list').items[0].pay === 400, 'job list shows pay');
  const ap = good(call('job.apply', { jobId: job }, wt), 'apply').id; good(call('job.apply', { jobId: job }, wt2), 'apply2');
  err(call('job.apply', { jobId: job }, wt), 'DUPLICATE', 'duplicate apply');
  ok(good(call('application.list', { jobId: job }, et), 'applicants').length === 2, 'applicant list');
  err(call('application.list', { jobId: job }, wt), 'FORBIDDEN', 'worker cannot list applicants');
  good(call('application.decide', { id: ap, decision: 'Selected' }, et), 'select');
  const ap2 = good(call('application.list', { jobId: job }, et), 'applicants').find(a => a.status === 'Applied').id;
  err(call('application.decide', { id: ap2, decision: 'Selected' }, et), 'CAPACITY_FULL', 'capacity enforced');
  const asg = good(call('assignment.my', {}, wt), 'assignments')[0]; ok(asg.status === 'Offered' && asg.pay === 400 && asg.hours === '9-5', 'offer shows terms');
  err(call('assignment.respond', { id: asg.id, accept: true }, wt2), 'NOT_FOUND', "other worker cannot answer someone else's offer");
  good(call('assignment.respond', { id: asg.id, accept: true }, wt), 'accept');
  err(call('attendance.submit', { assignmentId: asg.id, date: '2999-01-01' }, wt), 'VALIDATION_ERROR', 'future date rejected');
  const at = good(call('attendance.submit', { assignmentId: asg.id, date: today }, wt), 'attendance').id; err(call('attendance.submit', { assignmentId: asg.id, date: today }, wt), 'DUPLICATE', 'dup attendance');
  err(call('assignment.complete', { id: asg.id }, et), 'INVALID_STATE', 'complete needs verified attendance');
  good(call('attendance.verify', { id: at }, et), 'verify attendance'); good(call('assignment.complete', { id: asg.id }, et), 'complete');
  const pw = good(call('payment.my', {}, wt), 'worker pay')[0], pe = good(call('payment.my', {}, et), 'employer pay')[0];
  ok(pw.amount === 400 && pe.amount === 550, 'amounts 400 / 550'); ok(good(call('payment.my', {}, wt2), 'w2 pay').length === 0, 'other worker sees no payment');
  err(call('payment.transition', { id: pe.id, to: 'Paid' }, et), 'FORBIDDEN', 'employer cannot transition');
  err(call('payment.transition', { id: pe.id, to: 'Paid', reference: 'PAYOUT123' }, A), 'INVALID_STATE', 'cannot skip to Paid');
  good(call('payment.submitRef', { id: pe.id, reference: 'UTR123456' }, et), 'submit ref'); err(call('payment.submitRef', { id: pe.id, reference: 'UTR123456' }, et), 'INVALID_STATE', 'ref resubmit');
  good(call('payment.transition', { id: pe.id, to: 'Approved' }, A), 'approve pay'); good(call('payment.transition', { id: pe.id, to: 'Processing' }, A), 'processing');
  err(call('payment.transition', { id: pe.id, to: 'Paid', reference: 'UTR123456' }, A), 'VALIDATION_ERROR', 'payout ref must be unique');
  good(call('payment.transition', { id: pe.id, to: 'Paid', reference: 'PAYOUT123' }, A), 'paid');
  const rp = good(call('payment.report', {}, A), 'report'); ok(rp.Paid && rp.Paid.ngo === 150 && rp.Paid.worker === 400, 'reconciliation 550/400/150');
  const led = dbs.ss0.sheets.PaymentLedger.d.length - 1; ok(led === 7, 'ledger append-only entries: ' + led);
  // donations
  const dt = good(login('don@x.org'), 'don login').token;
  const dn = good(call('donation.submit', { amount: 500, purpose: 'General', reference: 'DON-REF-1' }, dt), 'donate').id; err(call('donation.submit', { amount: 5, purpose: 'General', reference: 'DON-REF-1' }, dt), 'DUPLICATE', 'dup donation ref');
  ok(good(call('donation.report', {}, dt), 'report before').count === 0, 'unverified not counted');
  err(call('donation.verify', { id: dn, decision: 'Verified' }, dt), 'FORBIDDEN', 'donor cannot verify'); good(call('donation.verify', { id: dn, decision: 'Verified' }, A), 'verify donation');
  const dr = good(call('donation.report', {}, dt), 'report after'); ok(dr.total === 500 && dr.byPurpose.General === 500 && !JSON.stringify(dr).includes('don@'), 'aggregated, no PII');
  // volunteers
  const vt = good(login('vol@x.org'), 'vol login').token;
  const ac = good(call('activity.create', { title: 'Food drive', date: today }, S1), 'activity create').id; err(call('activity.create', { title: 'x', date: today }, vt), 'FORBIDDEN', 'volunteer cannot create');
  err(call('activity.join', { activityId: ac }, vt), 'PROFILE_REQUIRED', 'join needs profile'); good(call('volunteer.save', { city: 'Kolkata' }, vt), 'vol save');
  ok(good(call('activity.list', {}, vt), 'activity list').length === 1, 'open activities'); good(call('activity.join', { activityId: ac }, vt), 'join'); err(call('activity.join', { activityId: ac }, vt), 'DUPLICATE', 'dup join');
  ok(good(call('activity.my', {}, vt), 'my acts')[0].title === 'Food drive', 'my activities'); ok(good(call('activity.roster', { activityId: ac }, S1), 'roster').length === 1, 'roster');
  err(call('activity.roster', { activityId: ac }, S2), 'NOT_FOUND', 'other NGO cannot see roster');
  // auth
  good(call('auth.logout', {}, bt), 'logout'); sb.CacheService.getScriptCache().remove('s_' + sb.sha_(bt)); err(call('auth.me', {}, bt), 'UNAUTHENTICATED', 'revoked session rejected');
  for (let i = 0; i < 5; i++) login('wk@x.org', 'wrongpass'); err(login('wk@x.org'), 'RATE_LIMITED', 'lockout after 5 failures');
  err(call('nope', {}), 'UNKNOWN_ACTION', 'unknown action');
  const logs = dbs.ss0.sheets.AuditLogs.d.length - 1; ok(logs > 20, 'audit logs written: ' + logs);
  ok(digestCallsUnderLock === 0, 'password hashing stays outside the shared write lock');
  const packedUsers = JSON.parse(cache.get('tbl2_Users') || 'null');
  ok(!!packedUsers && Array.isArray(packedUsers[0]) && Array.isArray(packedUsers[1]), 'user rows use compact cache representation');
  console.log(`passed ${pass}, failed ${fail}`);
})();
function await0(x) { return x; }
