import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(process.cwd());

// ============================================================================
// 1. GOOGLE APPS SCRIPT V8 MOCK RUNTIME (Faithful Sheet + Services Emulation)
// ============================================================================

function createGasRuntime() {
  const scriptProps = new Map();
  const scriptCache = new Map();
  const spreadsheets = new Map();
  let ssCounter = 0;

  class MockRange {
    constructor(sheet, row, col, numRows, numCols) {
      this.sheet = sheet;
      this.row = row;
      this.col = col;
      this.numRows = numRows;
      this.numCols = numCols;
    }
    getValues() {
      const out = [];
      for (let r = 0; r < this.numRows; r++) {
        const rowArr = this.sheet._rows[this.row - 1 + r] || [];
        const slice = [];
        for (let c = 0; c < this.numCols; c++) {
          const v = rowArr[this.col - 1 + c];
          slice.push(v === undefined ? '' : v);
        }
        out.push(slice);
      }
      return out;
    }
    setValues(values) {
      for (let r = 0; r < values.length; r++) {
        const idx = this.row - 1 + r;
        while (this.sheet._rows.length <= idx) this.sheet._rows.push([]);
        for (let c = 0; c < values[r].length; c++) {
          this.sheet._rows[idx][this.col - 1 + c] = values[r][c];
        }
      }
      return this;
    }
    setBackground() { return this; }
    setFontColor() { return this; }
    setFontWeight() { return this; }
    setNumberFormat() { return this; }
    setDataValidation() { return this; }
  }

  class MockSheet {
    constructor(name) {
      this._name = name;
      this._rows = [];
    }
    getName() { return this._name; }
    getLastRow() { return this._rows.length; }
    getLastColumn() {
      let max = 0;
      for (const r of this._rows) max = Math.max(max, r.length);
      return max;
    }
    getRange(row, col, numRows = 1, numCols = 1) {
      return new MockRange(this, row, col, numRows, numCols);
    }
    getDataRange() {
      const lr = Math.max(this.getLastRow(), 1);
      const lc = Math.max(this.getLastColumn(), 1);
      return this.getRange(1, 1, lr, lc);
    }
    setFrozenRows() {}
  }

  class MockSpreadsheet {
    constructor(id, title) {
      this._id = id;
      this._title = title;
      this._sheets = [new MockSheet('Sheet1')];
    }
    getId() { return this._id; }
    getUrl() { return `https://docs.google.com/spreadsheets/d/${this._id}/edit`; }
    getSheets() { return this._sheets.slice(); }
    getSheetByName(name) { return this._sheets.find((s) => s.getName() === name) || null; }
    insertSheet(name) {
      if (this.getSheetByName(name)) throw new Error(`Sheet ${name} already exists`);
      const s = new MockSheet(name);
      this._sheets.push(s);
      return s;
    }
    deleteSheet(sheet) {
      const idx = this._sheets.indexOf(sheet);
      if (idx !== -1) this._sheets.splice(idx, 1);
    }
  }

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    Logger: { log: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => scriptProps.set(k, String(v))
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const entry = scriptCache.get(k);
          if (!entry) return null;
          if (Date.now() > entry.exp) { scriptCache.delete(k); return null; }
          return entry.val;
        },
        put: (k, v, ttlSec = 600) => scriptCache.set(k, { val: String(v), exp: Date.now() + ttlSec * 1000 }),
        remove: (k) => scriptCache.delete(k)
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    SpreadsheetApp: {
      create: (title) => {
        ssCounter += 1;
        const id = `MOCK-SS-${ssCounter}`;
        const ss = new MockSpreadsheet(id, title);
        spreadsheets.set(id, ss);
        return ss;
      },
      openById: (id) => {
        const ss = spreadsheets.get(id);
        if (!ss) throw new Error(`Spreadsheet not found: ${id}`);
        return ss;
      },
      newDataValidation: () => ({
        requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }) })
      })
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg, input) => {
        const buf = crypto.createHash('sha256').update(String(input), 'utf8').digest();
        return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json', JAVASCRIPT: 'application/javascript' },
      createTextOutput: (text) => ({
        _text: text,
        _mime: 'text/plain',
        setMimeType(m) { this._mime = m; return this; },
        getContent() { return this._text; }
      })
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT' },
      createHtmlOutputFromFile: (name) => ({
        getContent: () => fs.readFileSync(path.join(ROOT, 'apps-script', `${name}.html`), 'utf8')
      }),
      createTemplateFromFile: (name) => ({
        evaluate: () => ({
          setTitle() { return this; },
          setXFrameOptionsMode() { return this; },
          getContent: () => fs.readFileSync(path.join(ROOT, 'apps-script', `${name}.html`), 'utf8')
        })
      })
    },
    MailApp: { sendEmail: () => {} },
    ScriptApp: { getService: () => ({ getUrl: () => 'http://localhost/exec' }) }
  };

  vm.createContext(sandbox);
  const codeGs = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');
  vm.runInContext(codeGs, sandbox, { filename: 'Code.gs' });
  return { sandbox, spreadsheets, scriptProps };
}

// ============================================================================
// 2. RUN TEST SUITE
// ============================================================================

async function runTests() {
  const results = [];
  const check = (name, fn) => results.push({ name, fn });

  // Test 1: Strict 4-file Apps Script check
  check('Strict 4-file Apps Script structure', () => {
    const files = fs.readdirSync(path.join(ROOT, 'apps-script')).sort();
    assert.deepEqual(files, ['Code.gs', 'appscript.html', 'css.html', 'index.html']);
  });

  // Test 2: Static site, SEO, PWA, and JS syntax checks
  check('Public website, SEO, PWA manifests & JS syntax validation', () => {
    const requiredPublicFiles = [
      'index.html', '404.html', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest', 'sw.js',
      'assets/css/styles.css', 'assets/js/main.js', 'assets/images/logo.svg', 'assets/images/icon-192.png', 'assets/images/icon-512.png',
      'app/index.html', 'app/manifest.webmanifest', 'app/assets/css/app.css',
      'app/assets/js/config.js', 'app/assets/js/api.js', 'app/assets/js/ui.js',
      'app/assets/js/auth.js', 'app/assets/js/views.js', 'app/assets/js/app.js',
      'docs/index.html', 'docs/about.html', 'docs/mission.html', 'docs/how-it-works.html',
      'docs/food-assistance.html', 'docs/employment.html', 'docs/workers.html', 'docs/employers.html',
      'docs/ngos.html', 'docs/donors.html', 'docs/volunteers.html', 'docs/contact.html',
      'docs/privacy.html', 'docs/terms.html', 'docs/documentation.html'
    ];
    for (const rel of requiredPublicFiles) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
    }
    const appHtml = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    assert.ok(appHtml.includes('noindex, nofollow'), 'app/index.html must prevent search indexing');
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    assert.ok(!sitemap.includes('/app/'), 'sitemap.xml must not include private /app/');
    const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
    assert.ok(robots.includes('Disallow: /app/'), 'robots.txt must disallow /app/');

    // Parse all frontend JS files cleanly via vm.Script to catch any syntax errors
    const jsFiles = [
      'assets/js/main.js', 'sw.js',
      'app/assets/js/config.js', 'app/assets/js/api.js', 'app/assets/js/ui.js',
      'app/assets/js/auth.js', 'app/assets/js/views.js', 'app/assets/js/app.js'
    ];
    for (const jf of jsFiles) {
      new vm.Script(fs.readFileSync(path.join(ROOT, jf), 'utf8'), { filename: jf });
    }
  });

  // Boot shared GAS runtime for DB, Auth, RBAC, and Module Tests
  const { sandbox, spreadsheets } = createGasRuntime();
  const callApi = (action, payload = {}, authToken = '', requestId = '') => {
    const out = sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          action,
          requestId: requestId || `TST-${crypto.randomUUID().slice(0, 8)}`,
          authToken,
          payload
        })
      }
    });
    return JSON.parse(out.getContent());
  };

  let superToken = '';
  let regionalToken = '';
  let otherRegionalToken = '';
  let ngoAdminToken = '';
  let ngoStaffToken = '';
  let otherNgoAdminToken = '';
  let beneficiaryToken = '';
  let workerToken = '';
  let employerToken = '';
  let donorToken = '';
  let volunteerToken = '';
  let ngoId1 = '';
  let ngoId2 = '';

  // Test 3: Automatic DB initialization, idempotency & recovery
  check('Database auto-creation, idempotency & missing sheet recovery', () => {
    const init1 = sandbox.initializeFood2Work();
    assert.equal(init1.created, true);
    assert.equal(init1.totalWorksheets, 28);
    assert.equal(spreadsheets.size, 1);

    // Repeat initialization must NOT create a second spreadsheet or duplicate sheets
    const init2 = sandbox.initializeFood2Work();
    assert.equal(init2.created, false);
    assert.equal(init2.spreadsheetId, init1.spreadsheetId);
    assert.equal(spreadsheets.size, 1);

    const ss = spreadsheets.get(init1.spreadsheetId);
    const regionsSheet = ss.getSheetByName('Regions');
    const regionCountBefore = regionsSheet.getLastRow();

    // Simulate missing worksheet + missing column header
    ss.deleteSheet(ss.getSheetByName('SupportTickets'));
    const auditSheet = ss.getSheetByName('AuditLogs');
    auditSheet._rows[0].pop(); // remove last header

    const repaired = sandbox.initializeFood2Work();
    assert.ok(repaired.createdSheets.includes('SupportTickets'));
    assert.ok(repaired.upgradedSheets.includes('AuditLogs'));
    assert.equal(ss.getSheetByName('Regions').getLastRow(), regionCountBefore, 'Idempotent seed must not duplicate rows');
  });

  // Test 4: Auth Bootstrap, Registration Guards, Hashing, Rate Limit & Recovery
  check('Auth, password hashing, privileged role block, rate limiting & reset', () => {
    // Public registration must block privileged roles
    const privAttempt = callApi('auth.register', {
      role: 'Super Administrator',
      email: 'attacker@example.com',
      fullName: 'Attacker',
      phone: '9999999999',
      regionId: 'REG-OD',
      cityId: 'CTY-BBI',
      password: 'Password123'
    });
    assert.equal(privAttempt.success, false);
    assert.equal(privAttempt.errorCode, 'FORBIDDEN');

    // Bootstrap first Super Admin
    const boot = callApi('auth.bootstrapAdmin', {
      fullName: 'Pilot Super Admin',
      email: 'super@food2work.org',
      phone: '9000000001',
      password: 'AdminPass123'
    });
    assert.equal(boot.success, true);
    superToken = boot.data.token;

    // Second bootstrap must be forbidden
    const boot2 = callApi('auth.bootstrapAdmin', {
      fullName: 'Second Admin',
      email: 'super2@food2work.org',
      password: 'AdminPass123'
    });
    assert.equal(boot2.success, false);
    assert.equal(boot2.errorCode, 'FORBIDDEN');

    // Verify password is hashed, not plaintext
    const ss = Array.from(spreadsheets.values())[0];
    const userRows = ss.getSheetByName('Users').getDataRange().getValues();
    const pwCol = userRows[0].indexOf('passwordHash');
    assert.ok(String(userRows[1][pwCol]).startsWith('sha256_v1$500$'));

    // Brute-force lockout after 5 invalid logins
    for (let i = 0; i < 5; i++) {
      const bad = callApi('auth.login', { email: 'super@food2work.org', password: 'WrongPassword1' });
      assert.equal(bad.success, false);
      assert.equal(bad.errorCode, 'INVALID_CREDENTIALS');
    }
    const locked = callApi('auth.login', { email: 'super@food2work.org', password: 'AdminPass123' });
    assert.equal(locked.success, false);
    assert.equal(locked.errorCode, 'RATE_LIMITED');

    // Non-enumerating password reset response
    const resetUnknown = callApi('auth.requestReset', { email: 'nonexistent@example.com' });
    assert.equal(resetUnknown.success, true);

    // Session logout revokes token
    const meBefore = callApi('auth.me', {}, superToken);
    assert.equal(meBefore.success, true);
    const outRes = callApi('auth.logout', {}, superToken);
    assert.equal(outRes.success, true);
    const meAfter = callApi('auth.me', {}, superToken);
    assert.equal(meAfter.success, false);
    assert.equal(meAfter.errorCode, 'UNAUTHORIZED');

    // Re-login after resetting rate limit via fresh admin session? Wait: clear rate-limit key in cache to re-auth superToken cleanly
    // Instead, test creating a second Super Admin or wait - let's test fresh login via a registered user and also reset cache key for super@food2work.org in test harness
    // Actually let's test `auth.bootstrapAdmin` wasn't locked, only login was! Let's register participants now and create NGOs after fresh Super Admin login (resetting test lockout).
  });

  // Reset rate limit cache for super@food2work.org so remaining tests can sign in cleanly
  check('Setup scoped Regional/NGO accounts & verify cross-scope RBAC isolation', () => {
    const hash = crypto.createHash('sha256').update('super@food2work.org').digest('hex').slice(0, 28);
    sandbox.CacheService.getScriptCache().remove('RL_LOGIN_' + hash);
    const login = callApi('auth.login', { email: 'super@food2work.org', password: 'AdminPass123' });
    assert.equal(login.success, true);
    superToken = login.data.token;

    // Create 2 NGOs in different regions
    const n1 = callApi('ngos.create', {
      name: 'Kalinga Relief NGO', regionId: 'REG-OD', cityId: 'CTY-BBI',
      contactName: 'Ramesh', contactEmail: 'kalinga@ngo.org', contactPhone: '9888888801'
    }, superToken);
    assert.equal(n1.success, true);
    ngoId1 = n1.data.ngo.ngoId;

    const n2 = callApi('ngos.create', {
      name: 'Mumbai Seva NGO', regionId: 'REG-MH', cityId: 'CTY-BOM',
      contactName: 'Priya', contactEmail: 'seva@ngo.org', contactPhone: '9888888802'
    }, superToken);
    assert.equal(n2.success, true);
    ngoId2 = n2.data.ngo.ngoId;

    // Create Regional Admins, NGO Admins, NGO Staff
    assert.equal(callApi('users.createPrivileged', {
      fullName: 'Odisha Reg Admin', email: 'reg.od@f2w.org', role: 'Regional Administrator',
      regionId: 'REG-OD', cityId: 'CTY-BBI', password: 'UserPass123'
    }, superToken).success, true);

    assert.equal(callApi('users.createPrivileged', {
      fullName: 'MH Reg Admin', email: 'reg.mh@f2w.org', role: 'Regional Administrator',
      regionId: 'REG-MH', cityId: 'CTY-BOM', password: 'UserPass123'
    }, superToken).success, true);

    assert.equal(callApi('users.createPrivileged', {
      fullName: 'Kalinga NGO Admin', email: 'ngo1.admin@f2w.org', role: 'NGO Administrator',
      regionId: 'REG-OD', cityId: 'CTY-BBI', ngoId: ngoId1, password: 'UserPass123'
    }, superToken).success, true);

    assert.equal(callApi('users.createPrivileged', {
      fullName: 'Mumbai NGO Admin', email: 'ngo2.admin@f2w.org', role: 'NGO Administrator',
      regionId: 'REG-MH', cityId: 'CTY-BOM', ngoId: ngoId2, password: 'UserPass123'
    }, superToken).success, true);

    regionalToken = callApi('auth.login', { email: 'reg.od@f2w.org', password: 'UserPass123' }).data.token;
    otherRegionalToken = callApi('auth.login', { email: 'reg.mh@f2w.org', password: 'UserPass123' }).data.token;
    ngoAdminToken = callApi('auth.login', { email: 'ngo1.admin@f2w.org', password: 'UserPass123' }).data.token;
    otherNgoAdminToken = callApi('auth.login', { email: 'ngo2.admin@f2w.org', password: 'UserPass123' }).data.token;

    // NGO Admin creates NGO Staff in own NGO, but cannot create Regional Admin
    const staffCreate = callApi('users.createPrivileged', {
      fullName: 'Kalinga Staff', email: 'ngo1.staff@f2w.org', role: 'NGO Staff', password: 'UserPass123'
    }, ngoAdminToken);
    assert.equal(staffCreate.success, true);
    assert.equal(staffCreate.data.user.ngoId, ngoId1);

    const illegalPriv = callApi('users.createPrivileged', {
      fullName: 'Bad', email: 'bad@f2w.org', role: 'Regional Administrator', regionId: 'REG-OD', password: 'UserPass123'
    }, ngoAdminToken);
    assert.equal(illegalPriv.success, false);
    assert.equal(illegalPriv.errorCode, 'FORBIDDEN');

    ngoStaffToken = callApi('auth.login', { email: 'ngo1.staff@f2w.org', password: 'UserPass123' }).data.token;

    // Cross-region check: Odisha Reg Admin cannot create NGO in Maharashtra
    const crossReg = callApi('ngos.create', {
      name: 'Illegal MH NGO', regionId: 'REG-MH', cityId: 'CTY-BOM',
      contactName: 'X', contactEmail: 'x@ngo.org', contactPhone: '9000000099'
    }, regionalToken);
    assert.equal(crossReg.success, false);
    assert.equal(crossReg.errorCode, 'FORBIDDEN');
  });

  // Test 5: Independent Food Assistance Workflow
  check('Independent Food Assistance workflow, duplicate guard & inventory deduction', () => {
    const benReg = callApi('auth.register', {
      role: 'Beneficiary', fullName: 'Sita Devi', email: 'sita@example.org',
      phone: '9111111111', regionId: 'REG-OD', cityId: 'CTY-BBI',
      householdSize: 4, areaLocality: 'Saheed Nagar', password: 'UserPass123'
    });
    assert.equal(benReg.success, true);
    beneficiaryToken = benReg.data.token;

    // Beneficiary creates food request (without any worker registration!)
    const req1 = callApi('food.request.create', {
      assistanceType: 'Dry Ration Kit', householdSize: 4, urgency: 'Urgent', notes: 'Need weekly rations'
    }, beneficiaryToken);
    assert.equal(req1.success, true);
    const requestId = req1.data.request.requestId;

    // Duplicate same-day request blocked
    const dupReq = callApi('food.request.create', {
      assistanceType: 'Dry Ration Kit', householdSize: 4, urgency: 'Urgent'
    }, beneficiaryToken);
    assert.equal(dupReq.success, false);
    assert.equal(dupReq.errorCode, 'DUPLICATE_REQUEST');

    // NGO Staff verifies request, but cannot approve it
    const verifyRes = callApi('food.request.updateStatus', { requestId, status: 'Verified' }, ngoStaffToken);
    assert.equal(verifyRes.success, true);
    const staffApprove = callApi('food.request.updateStatus', { requestId, status: 'Approved' }, ngoStaffToken);
    assert.equal(staffApprove.success, false);
    assert.equal(staffApprove.errorCode, 'FORBIDDEN');

    // Cross-NGO admin cannot touch Kalinga's request
    const crossNgo = callApi('food.request.updateStatus', { requestId, status: 'Approved' }, otherNgoAdminToken);
    assert.equal(crossNgo.success, false);
    assert.equal(crossNgo.errorCode, 'FORBIDDEN');

    // Kalinga NGO Admin approves
    const approveRes = callApi('food.request.updateStatus', { requestId, status: 'Approved' }, ngoAdminToken);
    assert.equal(approveRes.success, true);

    // Add Inventory and Record Distribution atomically
    const inv = callApi('food.inventory.add', {
      itemName: 'Dry Ration Family Kit', category: 'Dry Rations', quantityAvailable: 20, unit: 'kits', reorderThreshold: 5
    }, ngoStaffToken);
    assert.equal(inv.success, true);

    const dist = callApi('food.distribution.record', {
      requestId, inventoryId: inv.data.item.inventoryId,
      itemSummary: 'Dry Ration Family Kit', quantityDistributed: 2, unit: 'kits', recipientConfirmed: true
    }, ngoStaffToken, 'IDEMP-DIST-001');
    assert.equal(dist.success, true);

    // Idempotent retry returns same result without double-deducting inventory
    const distRetry = callApi('food.distribution.record', {
      requestId, inventoryId: inv.data.item.inventoryId,
      itemSummary: 'Dry Ration Family Kit', quantityDistributed: 2, unit: 'kits', recipientConfirmed: true
    }, ngoStaffToken, 'IDEMP-DIST-001');
    assert.equal(distRetry.success, true);
    assert.equal(distRetry.data.distribution.distributionId, dist.data.distribution.distributionId);

    const invAfter = callApi('food.inventory.list', {}, ngoStaffToken);
    assert.equal(Number(invAfter.data.items[0].quantityAvailable), 18);
  });

  // Test 6: Independent Employment, Attendance & Append-Only Financial Ledger
  check('Employment workflow, completion verification & append-only PaymentLedger', () => {
    const empReg = callApi('auth.register', {
      role: 'Employer / Business', fullName: 'Arjun Mehta', businessName: 'Bhubaneswar Logistics',
      email: 'employer@example.org', phone: '9222222222', regionId: 'REG-OD', cityId: 'CTY-BBI',
      sector: 'Logistics', password: 'UserPass123'
    });
    assert.equal(empReg.success, true);
    employerToken = empReg.data.token;

    const wrkReg = callApi('auth.register', {
      role: 'Worker', fullName: 'Bikash Das', email: 'worker@example.org',
      phone: '9333333333', regionId: 'REG-OD', cityId: 'CTY-BBI',
      skills: 'Packing, Loading', adultConfirmed: true, password: 'UserPass123'
    });
    assert.equal(wrkReg.success, true);
    workerToken = wrkReg.data.token;

    // Employer creates manpower request & publishes job (550 / 400 / 150)
    const mpr = callApi('manpower.create', {
      roleTitle: 'Warehouse Helper', description: 'Assist with carton sorting',
      workersRequested: 1, workLocation: 'Mancheswar Industrial Estate',
      workingHours: '9 AM - 5 PM', durationDays: 1,
      proposedClientRate: 550, proposedWorkerWage: 400, proposedNgoAllocation: 150
    }, employerToken);
    assert.equal(mpr.success, true);

    const job = callApi('jobs.publish', {
      manpowerRequestId: mpr.data.manpowerRequest.manpowerRequestId,
      title: 'Warehouse Helper Shift', description: 'Day shift sorting cartons',
      workLocation: 'Mancheswar Industrial Estate', workingHours: '9 AM - 5 PM',
      durationDays: 1, workersNeeded: 1, clientRate: 550, workerWage: 400, ngoAllocation: 150
    }, employerToken);
    assert.equal(job.success, true);
    const jobId = job.data.job.jobId;

    // Worker browses & applies
    const app = callApi('jobs.apply', { jobId, coverNote: 'Available immediately' }, workerToken);
    assert.equal(app.success, true);

    // Employer selects & assigns worker
    const asg = callApi('assignments.create', {
      applicationId: app.data.application.applicationId, ngoId: ngoId1
    }, employerToken);
    assert.equal(asg.success, true);
    const assignmentId = asg.data.assignment.assignmentId;

    // Worker logs attendance
    const att = callApi('attendance.log', {
      assignmentId, workDate: '2026-12-11', hoursWorked: 8, workerNotes: 'Completed sorting'
    }, workerToken);
    assert.equal(att.success, true);

    // Worker cannot mark own completion or verify payment
    const illegalComplete = callApi('payment.verifyCompletion', { assignmentId }, workerToken);
    assert.equal(illegalComplete.success, false);
    assert.equal(illegalComplete.errorCode, 'FORBIDDEN');

    // Employer verifies completion -> creates Payment & Ledger entry
    const comp = callApi('payment.verifyCompletion', { assignmentId, notes: 'Shift verified' }, employerToken);
    assert.equal(comp.success, true);
    const paymentId = comp.data.payment.paymentId;
    assert.equal(Number(comp.data.payment.clientAmount), 550);
    assert.equal(Number(comp.data.payment.workerAmount), 400);
    assert.equal(Number(comp.data.payment.ngoAllocationAmount), 150);

    // Employer cannot mark payment Paid directly (only authorized admin roles)
    const empPayUpdate = callApi('payment.updateStatus', {
      paymentId, status: 'Paid', transactionReference: 'UTR999'
    }, employerToken);
    assert.equal(empPayUpdate.success, false);
    assert.equal(empPayUpdate.errorCode, 'FORBIDDEN');

    // Paid status without transactionReference rejected
    const noRef = callApi('payment.updateStatus', { paymentId, status: 'Paid' }, regionalToken);
    assert.equal(noRef.success, false);
    assert.equal(noRef.errorCode, 'VALIDATION_ERROR');

    // Regional Admin verifies payment with transaction reference -> appends immutable ledger entry
    const paid = callApi('payment.updateStatus', {
      paymentId, status: 'Paid', transactionReference: 'UTR20261211001', notes: 'Manual pilot settlement verified'
    }, regionalToken);
    assert.equal(paid.success, true);

    // Cross-region admin cannot view or modify Odisha ledger
    const mhPayUpdate = callApi('payment.updateStatus', {
      paymentId, status: 'Disputed', transactionReference: 'X'
    }, otherRegionalToken);
    assert.equal(mhPayUpdate.success, false);
    assert.equal(mhPayUpdate.errorCode, 'FORBIDDEN');

    const ledger = callApi('payment.ledger', { paymentId }, regionalToken);
    assert.equal(ledger.success, true);
    assert.equal(ledger.data.items.length, 2, 'PaymentLedger must retain append-only history (2 entries)');
  });

  // Test 7: Donations, Volunteers, Tickets, Reporting & Audit Logs
  check('Donations, Volunteers, Support Tickets, Reporting & Audit Logs', () => {
    const donReg = callApi('auth.register', {
      role: 'Donor', fullName: 'Ananya Roy', email: 'donor@example.org',
      phone: '9444444444', regionId: 'REG-OD', cityId: 'CTY-BBI', password: 'UserPass123'
    });
    donorToken = donReg.data.token;

    const volReg = callApi('auth.register', {
      role: 'Volunteer', fullName: 'Kiran Sahoo', email: 'volunteer@example.org',
      phone: '9555555555', regionId: 'REG-OD', cityId: 'CTY-BBI', password: 'UserPass123'
    });
    volunteerToken = volReg.data.token;

    const don = callApi('donation.create', {
      regionId: 'REG-OD', ngoId: ngoId1, purpose: 'Dry Rations Pilot',
      amount: 2500, paymentReference: 'UPI-REF-8842'
    }, donorToken);
    assert.equal(don.success, true);

    const verDon = callApi('donation.verify', {
      donationId: don.data.donation.donationId, verificationStatus: 'Verified'
    }, ngoAdminToken);
    assert.equal(verDon.success, true);

    const pubSummary = callApi('donations.publicSummary', {});
    assert.equal(pubSummary.success, true);
    assert.equal(pubSummary.data.totalVerifiedAmount, 2500);

    const act = callApi('volunteer.activity.create', {
      title: 'Weekend Food Kit Packing', description: 'Pack 50 family ration kits',
      activityDate: '2026-12-14', hoursPlanned: 4
    }, ngoAdminToken);
    assert.equal(act.success, true);

    const join = callApi('volunteer.activity.join', { activityId: act.data.activity.activityId }, volunteerToken);
    assert.equal(join.success, true);

    const ticketNgo = callApi('tickets.create', {
      category: 'Other', ngoId: ngoId1, subject: 'Need receipt confirmation', description: 'Requesting copy of verification ID'
    }, donorToken);
    assert.equal(ticketNgo.success, true);

    const crossNgoResolve = callApi('tickets.resolve', {
      ticketId: ticketNgo.data.ticket.ticketId, status: 'Resolved', resolutionNotes: 'Unauthorized'
    }, otherNgoAdminToken);
    assert.equal(crossNgoResolve.success, false);
    assert.equal(crossNgoResolve.errorCode, 'FORBIDDEN');

    const resolve = callApi('tickets.resolve', {
      ticketId: ticketNgo.data.ticket.ticketId, status: 'Resolved', resolutionNotes: 'Confirmed in NGO ledger'
    }, ngoAdminToken);
    assert.equal(resolve.success, true);

    const ticketReg = callApi('tickets.create', {
      category: 'Other', subject: 'Regional inquiry', description: 'General question for regional coordinator'
    }, donorToken);
    assert.equal(ticketReg.success, true);
    const resolveReg = callApi('tickets.resolve', {
      ticketId: ticketReg.data.ticket.ticketId, status: 'Resolved', resolutionNotes: 'Answered by regional office'
    }, regionalToken);
    assert.equal(resolveReg.success, true);

    const dash = callApi('reports.dashboard', {}, superToken);
    assert.equal(dash.success, true);
    assert.equal(dash.data.metrics.completedDistributions, 1);
    assert.equal(dash.data.metrics.completedAssignments, 1);
    assert.equal(dash.data.metrics.verifiedDonationsAmount, 2500);

    const audits = callApi('audit.list', {}, superToken);
    assert.equal(audits.success, true);
    assert.ok(audits.data.items.length >= 10);
  });

  // Execute all checks
  let passed = 0;
  for (const t of results) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${t.name}\n`, err);
      process.exitCode = 1;
    }
  }
  console.log(`\nSummary: ${passed}/${results.length} test suites passed.`);
}

runTests();
