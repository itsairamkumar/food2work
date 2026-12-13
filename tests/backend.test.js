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
  ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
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
  ok(n1 === 29 && rep2.length === 0 && Object.keys(dbs.ss0.sheets).length === 29, 'idempotent setup, 29 sheets: ' + n1);
  props.BOOTSTRAP_EMAIL = 'admin@x.org'; props.BOOTSTRAP_PASSWORD = 'AdminPassword#123'; sb.bootstrapAdmin(); ok(!props.BOOTSTRAP_PASSWORD, 'bootstrap password removed');
  const A = good(login('admin@x.org', 'AdminPassword#123'), 'admin login').token;
  ok(good(call('admin.overview', {}, A), 'admin overview').totalUsers === 1, 'admin overview returns aggregate totals');
  const N1 = good(call('ngo.create', { name: 'Local NGO', regionId: 'R1' }, A), 'admin registers NGO').id;
  const N2 = good(call('ngo.create', { name: 'Second NGO', regionId: 'R1' }, A), 'admin registers second NGO').id;
  err(call('ngo.create', { name: 'Local NGO', regionId: 'R1' }, A), 'DUPLICATE', 'duplicate NGO registration blocked');
  err(await0(reg('evil@x.org', 'Super Administrator')), 'VALIDATION_ERROR', 'privileged self-register blocked');
  const bt = good(login((reg('ben@x.org', 'Beneficiary', { regionId: 'R1' }), 'ben@x.org')), 'ben login').token;
  reg('wk@x.org', 'Worker'); reg('wk2@x.org', 'Worker'); reg('emp@x.org', 'Employer / Business', { regionId: 'R1' }); reg('don@x.org', 'Donor'); reg('vol@x.org', 'Volunteer');
  // food
  const f = good(call('food.request', { regionId: 'R1', need: 'Rice', householdSize: 4 }, bt), 'food request').id;
  err(call('food.request', { regionId: 'R1', need: 'More', householdSize: 2 }, bt), 'DUPLICATE', 'food duplicate');
  err(call('food.list', {}, bt), 'FORBIDDEN', 'beneficiary cannot list');
  err(call('admin.overview', {}, bt), 'FORBIDDEN', 'non-admin cannot access platform overview');
  err(call('food.list', {}), 'UNAUTHENTICATED', 'no token');
  good(call('staff' && 'admin.createStaff', { email: 'staff@x.org', password: 'StaffPassword#123', role: 'NGO Staff', ngoId: N1, name: 'Staff' }, A), 'create staff');
  good(call('admin.createStaff', { email: 'staff2@x.org', password: 'StaffPassword#123', role: 'NGO Staff', ngoId: N2, name: 'Staff2' }, A), 'create staff2');
  good(call('admin.createStaff', { email: 'partner@x.org', password: 'PartnerPassword#123', role: 'NGO Partner', ngoId: N1, name: 'Partner' }, A), 'create NGO Partner');
  const S1 = good(login('staff@x.org', 'StaffPassword#123'), 'staff login').token, S2 = good(login('staff2@x.org', 'StaffPassword#123'), 'staff2 login').token, NP = good(login('partner@x.org', 'PartnerPassword#123'), 'NGO Partner login').token;
  ok(good(call('food.list', {}, S1), 'staff list').total === 0, 'NGO staff scope excludes unrelated request');
  err(call('admin.createStaff', {}, S1), 'FORBIDDEN', 'staff cannot create staff');
  ok(good(call('food.list', {}, A), 'admin list').total === 1, 'admin sees request');
  good(call('food.review', { id: f, decision: 'Approved' }, A), 'approve'); err(call('food.review', { id: f, decision: 'Rejected' }, A), 'INVALID_STATE', 'double review');
  ok(good(call('food.my', {}, bt), 'food.my')[0].status === 'Approved', 'beneficiary sees approved');
  // Anonymous food requests and community reports
  const guestFoodPayload = { name: 'Guest Person', phone: '9876543210', email: 'guest@example.org', state: 'Odisha', district: 'Ganjam', city: 'Berhampur', address: '12 Main Road', pinCode: '760001', householdSize: 3, category: 'Food assistance', need: 'Rice and lentils', monthlyIncome: '9000', employmentStatus: 'Seasonal work', consent: 'yes' };
  const guestFood = good(call('public.food.request', guestFoodPayload), 'guest food request');
  ok(/^FOOD-/.test(guestFood.id) && guestFood.trackingCode, 'guest receives request ID and private tracking code');
  ok(good(call('public.request.track', { id: guestFood.id, trackingCode: guestFood.trackingCode }), 'guest tracks food request').status === 'Pending', 'guest tracking exposes status');
  good(call('food.assign', { id: guestFood.id, ngoId: N1 }, A), 'admin assigns food request');
  ok(good(call('food.list', {}, NP), 'assigned NGO food queue').items.some(r => r.id === guestFood.id), 'assigned NGO sees food request');
  const ngoFoodDetails = good(call('food.list', {}, NP), 'assigned NGO case details').items.find(r => r.id === guestFood.id);
  ok(ngoFoodDetails.name === guestFoodPayload.name && ngoFoodDetails.address === guestFoodPayload.address, 'assigned NGO receives case details needed for verification');
  ok(!good(call('food.list', {}, S2), 'other NGO food queue').items.some(r => r.id === guestFood.id), 'other NGO cannot see food request');
  good(call('food.review', { id: guestFood.id, decision: 'Approved' }, NP), 'assigned NGO approves food request');
  const trackedFood = good(call('public.request.track', { id: guestFood.id, trackingCode: guestFood.trackingCode }), 'food request status update');
  ok(trackedFood.status === 'Approved' && !('name' in trackedFood) && !('address' in trackedFood), 'public tracker reflects approval without exposing personal details');
  err(call('public.request.track', { id: guestFood.id, trackingCode: 'WRONGCODE' }), 'NOT_FOUND', 'tracking requires private code');
  let trackingLimit;
  for (let attempt = 0; attempt < 11; attempt++) trackingLimit = call('public.request.track', { id: guestFood.id, trackingCode: 'WRONGCODE' });
  err(trackingLimit, 'RATE_LIMITED', 'repeated tracking attempts are rate limited');
  err(call('public.food.request', guestFoodPayload), 'DUPLICATE', 'guest food duplicate detection');
  err(call('public.food.request', Object.assign({}, guestFoodPayload, { phone: '9876543211', pinCode: '760002', consent: '' })), 'VALIDATION_ERROR', 'guest food requires consent');
  const guestReportPayload = { personName: 'Person In Need', phone: '9123456780', state: 'Odisha', district: 'Ganjam', city: 'Berhampur', address: '44 Market Road', pinCode: '760003', category: 'Medical assistance', description: 'Needs urgent help arranging a clinic visit and transport.', anonymous: 'yes', familyDetails: 'Lives with two children', consent: 'yes' };
  const guestReport = good(call('public.help.report', guestReportPayload), 'anonymous community report');
  ok(good(call('public.request.track', { id: guestReport.id, trackingCode: guestReport.trackingCode }), 'community report tracking').status === 'Pending', 'community report status tracking');
  err(call('public.help.report', guestReportPayload), 'DUPLICATE', 'community report duplicate prevention');
  good(call('community.assign', { id: guestReport.id, ngoId: N1 }, A), 'admin assigns community report');
  const assignedReports = good(call('community.list', {}, NP), 'assigned NGO report queue');
  ok(assignedReports.length === 1 && assignedReports[0].address === guestReportPayload.address, 'NGO Partner sees assigned report details');
  ok(good(call('community.list', {}, S2), 'unassigned NGO report queue').length === 0, 'other NGO cannot see report');
  err(call('community.assign', { id: guestReport.id, ngoId: 'N1' }, NP), 'FORBIDDEN', 'NGO cannot assign reports');
  good(call('community.review', { id: guestReport.id, status: 'Verified' }, NP), 'NGO verifies community report');
  ok(good(call('public.request.track', { id: guestReport.id, trackingCode: guestReport.trackingCode }), 'updated report tracking').status === 'Verified', 'public report tracking reflects NGO update');
  const ticket = good(call('support.create', { category: 'Food assistance', subject: 'Request update', body: 'Please let me know when my request will be reviewed.' }, bt), 'beneficiary opens support ticket').id;
  ok(good(call('support.my', {}, bt), 'beneficiary sees own ticket').length === 1, 'ticket is visible to owner');
  err(call('support.update', { id: ticket, status: 'Resolved', response: 'Resolved for the account.' }, bt), 'FORBIDDEN', 'beneficiary cannot resolve tickets');
  good(call('support.update', { id: ticket, status: 'Resolved', response: 'Your request has been reviewed.' }, A), 'admin responds to ticket');
  ok(good(call('support.my', {}, bt), 'ticket owner sees response')[0].response === 'Your request has been reviewed.', 'support response visible to owner');
  const notification = good(call('notification.my', {}, bt), 'beneficiary notification list')[0];
  ok(notification && notification.message.includes(ticket), 'support response creates an in-app notification');
  err(call('notification.read', { id: notification.id }, A), 'NOT_FOUND', 'other user cannot mark notification read');
  good(call('notification.read', { id: notification.id }, bt), 'owner marks notification read');
  // employment + payments
  const et = good(login('emp@x.org'), 'emp login').token, wt = good(login('wk@x.org'), 'wk login').token, wt2 = good(login('wk2@x.org'), 'wk2 login').token;
  const empDetails = { business: 'Acme', category: 'Food distribution', ownerName: 'Business Owner', city: 'Kolkata', address: '12 Market Road', gstin: 'GSTIN123', contactEmail: 'business@acme.test', contactPhone: '9876500001' };
  const emp = good(call('employer.save', empDetails, et), 'employer save');
  err(call('job.create', { title: 'Loader', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 400 }, et), 'NOT_VERIFIED', 'unverified employer blocked');
  ok(good(call('employer.pending', {}, A), 'pending').length === 1, 'pending list');
  good(call('employer.verify', { id: emp.id }, A), 'verify employer');
  ok(good(call('employer.me', {}, et), 'employer profile').gstin === 'GSTIN123', 'employer profile stores business verification details');
  good(call('employer.save', Object.assign({}, empDetails, { address: '13 Market Road' }), et), 'employer edits verified address');
  ok(good(call('employer.me', {}, et), 'employer verification reset').verified === 'no', 'business profile changes reset verification');
  err(call('job.create', { title: 'Loader', description: 'Load boxes.', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 400 }, et), 'NOT_VERIFIED', 'changed employer must be reverified');
  good(call('employer.verify', { id: emp.id }, A), 'reverify employer after profile change');
  err(call('job.create', { title: 'Loader', city: 'K', hours: '9-5', duration: '1 day', workers: 1, pay: 600 }, et), 'VALIDATION_ERROR', 'pay >= client rate rejected');
  const job = good(call('job.create', { title: 'Loader', description: 'Load and stack food supply boxes safely.', category: 'Warehouse', skills: 'Lifting', city: 'Kolkata', hours: '9-5', duration: '1 day', workers: 1, pay: 400, paymentFrequency: 'Weekly' }, et), 'job create').id;
  err(call('job.create', {}, wt), 'FORBIDDEN', 'worker cannot create job');
  err(call('job.apply', { jobId: job }, wt), 'PROFILE_REQUIRED', 'apply needs profile');
  good(call('worker.save', { city: 'Kolkata', skills: 'lifting', education: 'Secondary school', preferredCategory: 'Warehouse', expectedSalary: 15000, emergencyName: 'Family contact', emergencyPhone: '9876500000' }, wt), 'worker save'); good(call('worker.save', { city: 'Kolkata' }, wt2), 'worker2 save');
  const workerProfile = good(call('worker.me', {}, wt), 'worker profile read');
  ok(workerProfile.preferredCategory === 'Warehouse' && workerProfile.expectedSalary === '15000' && workerProfile.education === 'Secondary school', 'worker profile stores job preferences and education');
  ok(good(call('worker.save', { city: 'Howrah' }, wt), 'worker upsert').id === 'WORKER-00001', 'worker upsert same id');
  ok(good(call('job.list', {}, wt), 'job list').items[0].pay === 400, 'job list shows pay');
  ok(good(call('job.list', { category: 'Warehouse', city: 'kol', minPay: 350, maxPay: 450 }, wt), 'filtered job search').items.length === 1, 'job search filters category, location, and salary');
  ok(good(call('job.list', { category: 'Medical assistance' }, wt), 'empty category search').items.length === 0, 'job category filter excludes other work');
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
  // New security, validation, and performance checks
  const bt2 = good(login('ben@x.org'), 'ben relogin').token;
  const me = good(call('auth.me', {}, A), 'auth.me');
  ok(me && me.id && !('_exp' in me), 'auth.me strips internal _exp');
  err(call('auth.login', { email: 'admin@x.org', password: 'x'.repeat(200) }), 'AUTH_FAILED', 'oversized password rejected');
  err(call('food.request', { regionId: 'R1', need: 'Rice', householdSize: 2, ngoId: 'NGO-99999' }, bt2), 'VALIDATION_ERROR', 'invalid ngoId in food.request rejected');
  err(call('activity.create', { title: 'Drive', date: today, ngoId: 'NGO-99999' }, A), 'VALIDATION_ERROR', 'invalid ngoId in activity.create rejected');
  err(call('job.create', { title: 'Old Job', description: 'Past deadline test job', city: 'Kolkata', hours: '9-5', duration: '1 day', workers: 1, pay: 400, deadline: '2020-01-01' }, et), 'VALIDATION_ERROR', 'past job deadline rejected');
  err(call('employer.verify', { id: emp.id }, A), 'INVALID_STATE', 'duplicate employer verification rejected');
  err(call('attendance.verify', { id: at }, et), 'INVALID_STATE', 'duplicate attendance verification rejected');
  err(call('public.food.request', Object.assign({}, guestFoodPayload, { phone: '9876543219', pinCode: '760009', lat: '20.5' })), 'VALIDATION_ERROR', 'unpaired lat without lng rejected');
  const t2 = good(call('support.create', { category: 'Other', subject: 'Second ticket', body: 'Testing notification readAll flow.' }, bt2), 'second ticket').id;
  good(call('support.update', { id: t2, status: 'Resolved', response: 'Done and verified.' }, A), 'resolve second ticket');
  ok(good(call('notification.readAll', {}, bt2), 'notification readAll').updated >= 1, 'notification.readAll marks unread notifications');
  ok(good(call('notification.my', {}, bt2), 'notifications after readAll').every(n => n.read === 'yes'), 'all notifications marked read');
  const ov = good(call('admin.overview', {}, A), 'overview with tailRows');
  ok(ov && ov.byRole && ov.payByStatus && Array.isArray(ov.recentActivity) && ov.recentActivity.length <= 15, 'overview includes breakdowns and bounded recentActivity');
  ok(sb.str_('=IMPORTXML("http://evil")', 80) === 'IMPORTXML("http://evil")', 'str_ strips leading formula trigger =');
  const bigPost = JSON.parse(sb.doPost({ postData: { contents: 'x'.repeat(40000) } }).getContent());
  err(bigPost, 'VALIDATION_ERROR', 'oversized doPost rejected cleanly');
  // Regional Administrator, NGO Administrator, CommunityReports, Worker decline, Employer reset checks
  good(call('admin.createStaff', { email: 'reg1@x.org', password: 'RegionalPass#123', role: 'Regional Administrator', regionId: 'R1', name: 'Reg Admin' }, A), 'create Regional Administrator');
  good(call('admin.createStaff', { email: 'ngoa@x.org', password: 'NgoAdminPass#123', role: 'NGO Administrator', ngoId: N1, name: 'NGO Admin' }, A), 'create NGO Administrator');
  const RA = good(login('reg1@x.org', 'RegionalPass#123'), 'Regional Admin login').token;
  const NA = good(login('ngoa@x.org', 'NgoAdminPass#123'), 'NGO Admin login').token;
  err(call('admin.overview', {}, RA), 'FORBIDDEN', 'Regional Admin blocked from admin.overview');
  err(call('donation.report', {}, S1), 'FORBIDDEN', 'NGO Staff blocked from donation.report');
  ok(good(call('donation.report', {}, NA), 'NGO Admin reads donation.report').total >= 0, 'NGO Admin can read donation.report');
  const guestHelp = good(call('public.help.report', { reporterName: 'Citizen', personName: 'Elderly Neighbor', state: 'Odisha', district: 'Ganjam', city: 'Berhampur', address: '8 Station Rd', pinCode: '760002', category: 'Food assistance', description: 'Household needs urgent dry rations for one week.', consent: 'yes' }), 'guest community report');
  good(call('community.assign', { id: guestHelp.id, ngoId: N1 }, A), 'admin assigns community report to N1');
  err(call('community.review', { id: guestHelp.id, status: 'Verified' }, S2), 'NOT_FOUND', 'unrelated NGO cannot review community report');
  good(call('community.review', { id: guestHelp.id, status: 'Verified' }, NA), 'NGO Admin verifies assigned community report');
  const regEmpPayload = good(call('employer.pending', {}, RA), 'Regional Admin lists pending regional employers');
  ok(Array.isArray(regEmpPayload), 'Regional Admin employer.pending returns scoped list');
  good(call('employer.save', { business: 'Acme Logistics Updated', city: 'Kolkata' }, et), 'Employer edit resets verification');
  ok(good(call('employer.me', {}, et), 'employer.me after edit').verified === 'no', 'employer verified reset to no on profile edit');
  err(call('job.create', { title: 'Blocked Job', description: 'Should fail until reverified', city: 'Kolkata', hours: '9-5', duration: '1 day', workers: 1, pay: 300 }, et), 'NOT_VERIFIED', 'unverified employer cannot post job');
  if (fail) process.exitCode = 1;
  console.log(`passed ${pass}, failed ${fail}`);
})();
function await0(x) { return x; }
