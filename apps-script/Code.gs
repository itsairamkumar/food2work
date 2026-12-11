/**
 * Food2Work — Google Apps Script Serverless Backend & API
 * Work. Dignity. Opportunity.
 *
 * Original Social Impact Initiative by A. Sairam Kumar Patro
 * https://www.itsairamkumar.com/
 *
 * Strict 4-File Apps Script Architecture:
 *   1. Code.gs        (Backend, DB Engine, Auth, RBAC, Business Modules, API Router)
 *   2. index.html     (Internal Diagnostics & Setup Interface)
 *   3. css.html       (Internal Interface Design System)
 *   4. appscript.html (Internal Interface Client Script)
 *
 * Runtime: Google Apps Script V8
 * Database: Google Sheets (Auto-created & idempotently initialized)
 */

'use strict';

// ============================================================================
// 1. PLATFORM CONSTANTS & CONFIGURATION
// ============================================================================

var F2W_CONSTANTS = {
  APP_NAME: 'Food2Work',
  API_VERSION: '1.0.0',
  SCHEMA_VERSION: '1.0.0',
  SPREADSHEET_PROP_KEY: 'F2W_SPREADSHEET_ID',
  SCHEMA_PROP_KEY: 'F2W_SCHEMA_VERSION',
  SPREADSHEET_TITLE: 'Food2Work_Pilot_Database',
  SESSION_TTL_HOURS: 24,
  RESET_TOKEN_TTL_MINUTES: 30,
  PASSWORD_HASH_ITERATIONS: 500,
  MAX_LOGIN_ATTEMPTS: 5,
  LOGIN_LOCKOUT_SECONDS: 900,
  DEFAULT_PAGE_SIZE: 25,
  MAX_PAGE_SIZE: 100,
  IDEMPOTENCY_TTL_SECONDS: 600
};

var ROLES = {
  SUPER_ADMIN: 'Super Administrator',
  REGIONAL_ADMIN: 'Regional Administrator',
  NGO_ADMIN: 'NGO Administrator',
  NGO_STAFF: 'NGO Staff',
  EMPLOYER: 'Employer / Business',
  WORKER: 'Worker',
  BENEFICIARY: 'Beneficiary',
  DONOR: 'Donor',
  VOLUNTEER: 'Volunteer',
  PUBLIC: 'Public Visitor'
};

var PUBLIC_REGISTRATION_ROLES = [
  ROLES.WORKER,
  ROLES.EMPLOYER,
  ROLES.BENEFICIARY,
  ROLES.DONOR,
  ROLES.VOLUNTEER
];

var ADMIN_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.REGIONAL_ADMIN,
  ROLES.NGO_ADMIN
];

var PAYMENT_STATUSES = [
  'Pending',
  'Awaiting Verification',
  'Approved',
  'Processing',
  'Paid',
  'Failed',
  'Refunded',
  'Disputed'
];

var FOOD_REQUEST_STATUSES = [
  'Submitted',
  'Under Review',
  'Verified',
  'Approved',
  'Allocated',
  'Distributed',
  'Rejected',
  'Cancelled'
];

// ============================================================================
// 2. COMPLETE DATABASE SCHEMA DEFINITION (28 WORKSHEETS)
// ============================================================================

var SCHEMA_DEFINITION = {
  Users: [
    'userId', 'email', 'fullName', 'phone', 'role', 'status',
    'regionId', 'cityId', 'ngoId', 'profileId',
    'passwordHash', 'emailVerified', 'failedAttempts',
    'createdAt', 'updatedAt', 'lastLoginAt'
  ],
  Roles: [
    'roleId', 'roleName', 'scopeLevel', 'isPrivileged', 'description', 'createdAt'
  ],
  Permissions: [
    'permissionId', 'roleName', 'resource', 'action', 'scopeRule', 'createdAt'
  ],
  Sessions: [
    'sessionId', 'userId', 'tokenHash', 'role', 'regionId', 'ngoId',
    'status', 'createdAt', 'expiresAt', 'revokedAt', 'userAgent'
  ],
  Regions: [
    'regionId', 'name', 'state', 'country', 'status', 'coordinatorUserId', 'createdAt'
  ],
  Cities: [
    'cityId', 'regionId', 'name', 'postalPrefix', 'status', 'createdAt'
  ],
  Workers: [
    'workerId', 'userId', 'fullName', 'phone', 'regionId', 'cityId',
    'skills', 'experienceYears', 'availability', 'preferredHours',
    'adultConfirmed', 'verificationStatus', 'status', 'createdAt', 'updatedAt'
  ],
  Employers: [
    'employerId', 'userId', 'businessName', 'contactPerson', 'phone', 'email',
    'sector', 'regionId', 'cityId', 'address', 'verificationStatus',
    'status', 'createdAt', 'updatedAt'
  ],
  NGOs: [
    'ngoId', 'name', 'registrationNote', 'regionId', 'cityId',
    'contactName', 'contactEmail', 'contactPhone', 'focusAreas',
    'status', 'createdAt', 'updatedAt'
  ],
  Beneficiaries: [
    'beneficiaryId', 'userId', 'fullName', 'phone', 'regionId', 'cityId',
    'areaLocality', 'householdSize', 'dietaryNotes', 'verificationStatus',
    'status', 'createdAt', 'updatedAt'
  ],
  FoodRequests: [
    'requestId', 'beneficiaryId', 'userId', 'regionId', 'cityId', 'ngoId',
    'householdSize', 'assistanceType', 'urgency', 'notes',
    'status', 'verifiedBy', 'approvedBy', 'rejectionReason',
    'duplicateCheckKey', 'createdAt', 'updatedAt'
  ],
  FoodDistribution: [
    'distributionId', 'requestId', 'beneficiaryId', 'ngoId', 'regionId', 'cityId',
    'inventoryId', 'itemSummary', 'quantityDistributed', 'unit',
    'distributedBy', 'recipientConfirmed', 'notes', 'distributedAt', 'createdAt'
  ],
  Jobs: [
    'jobId', 'manpowerRequestId', 'employerId', 'regionId', 'cityId',
    'title', 'description', 'skillsRequired', 'workLocation',
    'workingHours', 'durationDays', 'workersNeeded', 'workersAssigned',
    'clientRate', 'workerWage', 'ngoAllocation', 'currency',
    'safetyConditions', 'status', 'publishedBy', 'createdAt', 'updatedAt'
  ],
  ManpowerRequests: [
    'manpowerRequestId', 'employerId', 'regionId', 'cityId',
    'roleTitle', 'description', 'workersRequested', 'workLocation',
    'workingHours', 'durationDays', 'proposedClientRate', 'proposedWorkerWage',
    'proposedNgoAllocation', 'status', 'reviewedBy', 'createdAt', 'updatedAt'
  ],
  Applications: [
    'applicationId', 'jobId', 'workerId', 'userId', 'employerId', 'regionId',
    'coverNote', 'availabilityConfirmed', 'status', 'reviewedBy',
    'createdAt', 'updatedAt'
  ],
  Assignments: [
    'assignmentId', 'jobId', 'applicationId', 'workerId', 'employerId',
    'regionId', 'cityId', 'ngoId', 'agreedWorkerWage', 'agreedClientRate',
    'agreedNgoAllocation', 'startDate', 'endDate', 'status',
    'completionVerifiedBy', 'completionVerifiedAt', 'createdAt', 'updatedAt'
  ],
  Attendance: [
    'attendanceId', 'assignmentId', 'jobId', 'workerId', 'employerId', 'regionId',
    'workDate', 'hoursWorked', 'workerNotes', 'submittedBy',
    'verificationStatus', 'verifiedBy', 'verifiedAt', 'createdAt'
  ],
  Payments: [
    'paymentId', 'assignmentId', 'jobId', 'workerId', 'employerId', 'ngoId', 'regionId',
    'clientAmount', 'workerAmount', 'ngoAllocationAmount', 'currency',
    'status', 'transactionReference', 'paymentChannel', 'verifiedBy',
    'verifiedAt', 'notes', 'createdAt', 'updatedAt'
  ],
  PaymentLedger: [
    'ledgerId', 'paymentId', 'entryType', 'previousStatus', 'newStatus',
    'clientAmount', 'workerAmount', 'ngoAllocationAmount', 'currency',
    'transactionReference', 'actorUserId', 'actorRole', 'notes', 'createdAt'
  ],
  Donations: [
    'donationId', 'donorUserId', 'donorName', 'donorEmail', 'ngoId', 'regionId',
    'purpose', 'amount', 'currency', 'paymentReference',
    'verificationStatus', 'verifiedBy', 'verifiedAt', 'notes', 'createdAt'
  ],
  Volunteers: [
    'volunteerId', 'userId', 'fullName', 'phone', 'regionId', 'cityId',
    'skills', 'availability', 'ngoId', 'status', 'createdAt', 'updatedAt'
  ],
  VolunteerActivities: [
    'activityId', 'title', 'description', 'ngoId', 'regionId', 'cityId',
    'activityDate', 'hoursPlanned', 'volunteerId', 'userId',
    'participationStatus', 'hoursLogged', 'verifiedBy', 'createdAt', 'updatedAt'
  ],
  Inventory: [
    'inventoryId', 'ngoId', 'regionId', 'cityId', 'itemName', 'category',
    'quantityAvailable', 'unit', 'reorderThreshold', 'status',
    'updatedBy', 'createdAt', 'updatedAt'
  ],
  Notifications: [
    'notificationId', 'userId', 'roleTarget', 'regionId', 'title', 'message',
    'category', 'isRead', 'createdAt', 'readAt'
  ],
  SupportTickets: [
    'ticketId', 'userId', 'userRole', 'regionId', 'ngoId', 'category',
    'subject', 'description', 'priority', 'status', 'assignedTo',
    'resolutionNotes', 'createdAt', 'updatedAt'
  ],
  AuditLogs: [
    'auditId', 'actorUserId', 'actorRole', 'action', 'resourceType',
    'resourceId', 'regionId', 'ngoId', 'outcome', 'details', 'requestId', 'createdAt'
  ],
  AppConfig: [
    'configKey', 'configValue', 'category', 'description', 'updatedBy', 'updatedAt'
  ],
  SystemLogs: [
    'logId', 'level', 'source', 'message', 'requestId', 'createdAt'
  ]
};

// ============================================================================
// 3. DATA VALIDATIONS & SEED DEFAULTS
// ============================================================================

var DEFAULT_CONFIG_ENTRIES = [
  ['SCHEMA_VERSION', F2W_CONSTANTS.SCHEMA_VERSION, 'system', 'Current database schema version'],
  ['PILOT_COUNTRY', 'India', 'pilot', 'Primary pilot launch country'],
  ['DEFAULT_CURRENCY', 'INR', 'finance', 'Default platform currency'],
  ['PILOT_CLIENT_RATE_INR', '550', 'finance', 'Illustrative pilot client manpower payment per shift'],
  ['PILOT_WORKER_WAGE_INR', '400', 'finance', 'Illustrative pilot worker wage per shift'],
  ['PILOT_NGO_ALLOCATION_INR', '150', 'finance', 'Illustrative pilot NGO/platform allocation per shift'],
  ['SESSION_TTL_HOURS', '24', 'security', 'Session token validity duration in hours'],
  ['ENABLE_EMAIL_DELIVERY', 'false', 'notifications', 'Set true only when MailApp/SMTP delivery is verified'],
  ['FOOD_WORK_SEPARATION_ENFORCED', 'true', 'governance', 'Food assistance is strictly independent of employment']
];

var DEFAULT_ROLES_SEED = [
  ['ROL-01', ROLES.SUPER_ADMIN, 'global', 'true', 'Complete platform administration across all regions'],
  ['ROL-02', ROLES.REGIONAL_ADMIN, 'region', 'true', 'Manage assigned region operations and reporting'],
  ['ROL-03', ROLES.NGO_ADMIN, 'ngo', 'true', 'Manage assigned NGO staff, food programs, and volunteers'],
  ['ROL-04', ROLES.NGO_STAFF, 'ngo', 'true', 'Verify records and coordinate distributions within NGO'],
  ['ROL-05', ROLES.EMPLOYER, 'self', 'false', 'Submit manpower requests, publish jobs, verify attendance'],
  ['ROL-06', ROLES.WORKER, 'self', 'false', 'Browse jobs, apply, log attendance, view payments'],
  ['ROL-07', ROLES.BENEFICIARY, 'self', 'false', 'Request non-conditional food assistance and track status'],
  ['ROL-08', ROLES.DONOR, 'self', 'false', 'Record donations and view transparency reports'],
  ['ROL-09', ROLES.VOLUNTEER, 'self', 'false', 'Join community activities and track participation'],
  ['ROL-10', ROLES.PUBLIC, 'public', 'false', 'Unauthenticated access to safe public information only']
];

var DEFAULT_PERMISSIONS_SEED = [
  ['PRM-01', ROLES.SUPER_ADMIN, '*', '*', 'global'],
  ['PRM-02', ROLES.REGIONAL_ADMIN, 'food,employment,payments,ngos,donations,volunteers,reports,users', 'read,create,verify,approve,update', 'region'],
  ['PRM-03', ROLES.NGO_ADMIN, 'food,inventory,volunteers,donations,reports,ngo_staff', 'read,create,verify,approve,distribute,update', 'ngo'],
  ['PRM-04', ROLES.NGO_STAFF, 'food,inventory,volunteers', 'read,verify,distribute,update', 'ngo'],
  ['PRM-05', ROLES.EMPLOYER, 'manpower,jobs,applications,assignments,attendance,payments', 'read,create,select,verify', 'own_employer'],
  ['PRM-06', ROLES.WORKER, 'worker_profile,jobs,applications,assignments,attendance,payments,tickets', 'read,create,update', 'own_worker'],
  ['PRM-07', ROLES.BENEFICIARY, 'beneficiary_profile,food_requests,distributions,tickets', 'read,create,update', 'own_beneficiary'],
  ['PRM-08', ROLES.DONOR, 'donations,transparency_reports,tickets', 'read,create', 'own_donor'],
  ['PRM-09', ROLES.VOLUNTEER, 'volunteer_profile,volunteer_activities,tickets', 'read,create,join', 'own_volunteer'],
  ['PRM-10', ROLES.PUBLIC, 'public_overview,jobs_public,regions,ngos_public,donations_public', 'read', 'public']
];

var DEFAULT_REGIONS_SEED = [
  ['REG-OD', 'Odisha Pilot Region', 'Odisha', 'India', 'Active', ''],
  ['REG-MH', 'Maharashtra Region', 'Maharashtra', 'India', 'Active', ''],
  ['REG-DL', 'Delhi NCR Region', 'Delhi', 'India', 'Active', ''],
  ['REG-KA', 'Karnataka Region', 'Karnataka', 'India', 'Active', ''],
  ['REG-WB', 'West Bengal Region', 'West Bengal', 'India', 'Active', ''],
  ['REG-TN', 'Tamil Nadu Region', 'Tamil Nadu', 'India', 'Active', ''],
  ['REG-TS', 'Telangana Region', 'Telangana', 'India', 'Active', '']
];

var DEFAULT_CITIES_SEED = [
  ['CTY-BBI', 'REG-OD', 'Bhubaneswar', '751', 'Active'],
  ['CTY-CTC', 'REG-OD', 'Cuttack', '753', 'Active'],
  ['CTY-BOM', 'REG-MH', 'Mumbai', '400', 'Active'],
  ['CTY-DEL', 'REG-DL', 'New Delhi', '110', 'Active'],
  ['CTY-BLR', 'REG-KA', 'Bengaluru', '560', 'Active'],
  ['CTY-CCU', 'REG-WB', 'Kolkata', '700', 'Active'],
  ['CTY-MAA', 'REG-TN', 'Chennai', '600', 'Active'],
  ['CTY-HYD', 'REG-TS', 'Hyderabad', '500', 'Active']
];

// ============================================================================
// 4. DATABASE ABSTRACTION LAYER (GOOGLE SHEETS ENGINE)
// ============================================================================

var DB = (function () {
  var _reqSheetCache = {};
  var _ssInstance = null;

  function clearRequestCache() {
    _reqSheetCache = {};
  }

  function invalidateSheet(sheetName) {
    delete _reqSheetCache[sheetName];
  }

  function getSpreadsheetId() {
    return PropertiesService.getScriptProperties().getProperty(F2W_CONSTANTS.SPREADSHEET_PROP_KEY);
  }

  function getSpreadsheet() {
    if (_ssInstance) return _ssInstance;
    var id = getSpreadsheetId();
    if (id) {
      try {
        _ssInstance = SpreadsheetApp.openById(id);
        return _ssInstance;
      } catch (err) {
        Logger.log('Failed to open stored spreadsheet ID ' + id + ': ' + err.message);
      }
    }
    return null;
  }

  function ensureInitialized() {
    var existingId = getSpreadsheetId();
    var schemaVer = PropertiesService.getScriptProperties().getProperty(F2W_CONSTANTS.SCHEMA_PROP_KEY);
    if (existingId && schemaVer === F2W_CONSTANTS.SCHEMA_VERSION) {
      var ss = getSpreadsheet();
      if (ss) return { spreadsheetId: existingId, created: false, repaired: false };
    }
    return initializeDatabase(false);
  }

  function initializeDatabase(forceRepair) {
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var props = PropertiesService.getScriptProperties();
      var ss = getSpreadsheet();
      var created = false;
      var repaired = false;
      var createdSheets = [];
      var upgradedSheets = [];

      if (!ss) {
        ss = SpreadsheetApp.create(F2W_CONSTANTS.SPREADSHEET_TITLE);
        props.setProperty(F2W_CONSTANTS.SPREADSHEET_PROP_KEY, ss.getId());
        _ssInstance = ss;
        created = true;
      }

      var existingSheetsMap = {};
      var allSheets = ss.getSheets();
      for (var i = 0; i < allSheets.length; i++) {
        existingSheetsMap[allSheets[i].getName()] = allSheets[i];
      }

      var sheetNames = Object.keys(SCHEMA_DEFINITION);
      for (var s = 0; s < sheetNames.length; s++) {
        var name = sheetNames[s];
        var expectedHeaders = SCHEMA_DEFINITION[name];
        var sheet = existingSheetsMap[name];

        if (!sheet) {
          sheet = ss.insertSheet(name);
          sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
          formatHeaderRow(sheet, expectedHeaders.length);
          applySheetValidations(sheet, name, expectedHeaders);
          createdSheets.push(name);
          repaired = true;
        } else {
          var lastCol = Math.max(sheet.getLastColumn(), 1);
          var currentHeaders = sheet.getLastRow() >= 1
            ? sheet.getRange(1, 1, 1, lastCol).getValues()[0]
            : [];
          var cleanCurrent = currentHeaders.map(function (h) { return String(h || '').trim(); }).filter(Boolean);

          if (cleanCurrent.length === 0) {
            sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
            formatHeaderRow(sheet, expectedHeaders.length);
            applySheetValidations(sheet, name, expectedHeaders);
            upgradedSheets.push(name);
            repaired = true;
          } else {
            var missingHeaders = [];
            for (var h = 0; h < expectedHeaders.length; h++) {
              if (cleanCurrent.indexOf(expectedHeaders[h]) === -1) {
                missingHeaders.push(expectedHeaders[h]);
              }
            }
            if (missingHeaders.length > 0) {
              var startCol = cleanCurrent.length + 1;
              sheet.getRange(1, startCol, 1, missingHeaders.length).setValues([missingHeaders]);
              formatHeaderRow(sheet, cleanCurrent.length + missingHeaders.length);
              upgradedSheets.push(name);
              repaired = true;
            }
          }
          if (forceRepair) {
            applySheetValidations(sheet, name, expectedHeaders);
          }
        }
      }

      // Remove default empty "Sheet1" if all expected sheets exist
      var defaultSheet = ss.getSheetByName('Sheet1');
      if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
        ss.deleteSheet(defaultSheet);
      }

      // Idempotent seeding of reference & configuration tables
      var now = nowIso();
      seedIfMissingKeys(ss.getSheetByName('AppConfig'), 'configKey', DEFAULT_CONFIG_ENTRIES.map(function (r) {
        return [r[0], r[1], r[2], r[3], 'system', now];
      }));
      seedIfMissingKeys(ss.getSheetByName('Roles'), 'roleId', DEFAULT_ROLES_SEED.map(function (r) {
        return [r[0], r[1], r[2], r[3], r[4], now];
      }));
      seedIfMissingKeys(ss.getSheetByName('Permissions'), 'permissionId', DEFAULT_PERMISSIONS_SEED.map(function (r) {
        return [r[0], r[1], r[2], r[3], r[4], now];
      }));
      seedIfMissingKeys(ss.getSheetByName('Regions'), 'regionId', DEFAULT_REGIONS_SEED.map(function (r) {
        return [r[0], r[1], r[2], r[3], r[4], r[5], now];
      }));
      seedIfMissingKeys(ss.getSheetByName('Cities'), 'cityId', DEFAULT_CITIES_SEED.map(function (r) {
        return [r[0], r[1], r[2], r[3], r[4], now];
      }));

      // Run versioned schema migrations if upgrading
      var prevSchema = props.getProperty(F2W_CONSTANTS.SCHEMA_PROP_KEY);
      if (prevSchema && prevSchema !== F2W_CONSTANTS.SCHEMA_VERSION) {
        migrateSchema(ss, prevSchema, F2W_CONSTANTS.SCHEMA_VERSION);
      }
      props.setProperty(F2W_CONSTANTS.SCHEMA_PROP_KEY, F2W_CONSTANTS.SCHEMA_VERSION);
      clearRequestCache();

      return {
        spreadsheetId: ss.getId(),
        spreadsheetUrl: ss.getUrl(),
        schemaVersion: F2W_CONSTANTS.SCHEMA_VERSION,
        created: created,
        repaired: repaired,
        createdSheets: createdSheets,
        upgradedSheets: upgradedSheets,
        totalWorksheets: Object.keys(SCHEMA_DEFINITION).length
      };
    } finally {
      lock.releaseLock();
    }
  }

  function formatHeaderRow(sheet, colCount) {
    var range = sheet.getRange(1, 1, 1, colCount);
    range.setBackground('#0F172A');
    range.setFontColor('#FFFFFF');
    range.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }

  function applySheetValidations(sheet, sheetName, headers) {
    if (typeof SpreadsheetApp.newDataValidation !== 'function') return;
    var colIndex = function (colName) { return headers.indexOf(colName) + 1; };
    var applyEnum = function (colName, values) {
      var idx = colIndex(colName);
      if (idx > 0) {
        var rule = SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
        sheet.getRange(2, idx, 500, 1).setDataValidation(rule);
      }
    };
    if (sheetName === 'Payments') applyEnum('status', PAYMENT_STATUSES);
    if (sheetName === 'FoodRequests') applyEnum('status', FOOD_REQUEST_STATUSES);
    if (sheetName === 'Users') applyEnum('role', Object.keys(ROLES).map(function (k) { return ROLES[k]; }));
  }

  function seedIfMissingKeys(sheet, keyColName, rowsToSeed) {
    if (!sheet || !rowsToSeed || rowsToSeed.length === 0) return;
    var values = sheet.getDataRange().getValues();
    if (values.length === 0) return;
    var headers = values[0];
    var keyIdx = headers.indexOf(keyColName);
    if (keyIdx === -1) return;

    var existingKeys = {};
    for (var i = 1; i < values.length; i++) {
      var k = String(values[i][keyIdx] || '').trim();
      if (k) existingKeys[k] = true;
    }

    var missingRows = [];
    for (var j = 0; j < rowsToSeed.length; j++) {
      var candidateKey = String(rowsToSeed[j][keyIdx] || '').trim();
      if (candidateKey && !existingKeys[candidateKey]) {
        missingRows.push(rowsToSeed[j]);
        existingKeys[candidateKey] = true;
      }
    }

    if (missingRows.length > 0) {
      var startRow = sheet.getLastRow() + 1;
      sheet.getRange(startRow, 1, missingRows.length, headers.length).setValues(missingRows);
    }
  }

  function migrateSchema(ss, fromVersion, toVersion) {
    // Documented idempotent migration hook for future schema upgrades
    logSystem('INFO', 'DB.migrateSchema', 'Schema verified from ' + fromVersion + ' to ' + toVersion, '');
  }

  function getSheet(sheetName) {
    var ss = getSpreadsheet();
    if (!ss) {
      ensureInitialized();
      ss = getSpreadsheet();
    }
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet && SCHEMA_DEFINITION[sheetName]) {
      // Auto-recover missing worksheet on demand
      initializeDatabase(false);
      sheet = getSpreadsheet().getSheetByName(sheetName);
    }
    if (!sheet) {
      throw createAppError('DB_ERROR', 'Worksheet not found: ' + sheetName);
    }
    return sheet;
  }

  function readSheetData(sheetName) {
    if (_reqSheetCache[sheetName]) {
      return _reqSheetCache[sheetName];
    }
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 1 || lastCol < 1) {
      var empty = { headers: SCHEMA_DEFINITION[sheetName] || [], rows: [] };
      _reqSheetCache[sheetName] = empty;
      return empty;
    }
    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0].map(function (h) { return String(h || '').trim(); });
    var rows = [];
    for (var r = 1; r < values.length; r++) {
      var rawRow = values[r];
      var isEmpty = true;
      var obj = { _rowIndex: r + 1 };
      for (var c = 0; c < headers.length; c++) {
        var val = rawRow[c];
        if (val !== '' && val !== null && val !== undefined) {
          isEmpty = false;
        }
        obj[headers[c]] = val instanceof Date ? val.toISOString() : val;
      }
      if (!isEmpty) rows.push(obj);
    }
    var result = { headers: headers, rows: rows };
    _reqSheetCache[sheetName] = result;
    return result;
  }

  function readAll(sheetName) {
    return readSheetData(sheetName).rows.slice();
  }

  function query(sheetName, filterFn, pagination) {
    var all = readAll(sheetName);
    var filtered = filterFn ? all.filter(filterFn) : all;
    // Default newest first if createdAt exists
    filtered.sort(function (a, b) {
      var ta = String(a.createdAt || '');
      var tb = String(b.createdAt || '');
      return tb.localeCompare(ta);
    });
    return paginateArray(filtered, pagination);
  }

  function findOne(sheetName, predicate) {
    var rows = readAll(sheetName);
    for (var i = 0; i < rows.length; i++) {
      if (predicate(rows[i])) return rows[i];
    }
    return null;
  }

  function findById(sheetName, idField, idValue) {
    return findOne(sheetName, function (row) {
      return String(row[idField]) === String(idValue);
    });
  }

  function insert(sheetName, record, uniqueField) {
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      invalidateSheet(sheetName);
      var data = readSheetData(sheetName);
      var headers = data.headers;
      if (uniqueField && record[uniqueField] !== undefined) {
        var targetVal = String(record[uniqueField]).trim().toLowerCase();
        for (var i = 0; i < data.rows.length; i++) {
          if (String(data.rows[i][uniqueField] || '').trim().toLowerCase() === targetVal) {
            throw createAppError('DUPLICATE_RECORD', 'Record already exists with ' + uniqueField);
          }
        }
      }
      var rowValues = headers.map(function (h) {
        return record[h] !== undefined && record[h] !== null ? sanitizeSheetCell(record[h]) : '';
      });
      var sheet = getSheet(sheetName);
      var targetRow = sheet.getLastRow() + 1;
      var range = sheet.getRange(targetRow, 1, 1, headers.length);
      range.setNumberFormat('@');
      range.setValues([rowValues]);
      invalidateSheet(sheetName);
      return Object.assign({}, record, { _rowIndex: targetRow });
    } finally {
      lock.releaseLock();
    }
  }

  function updateById(sheetName, idField, idValue, updates) {
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      invalidateSheet(sheetName);
      var data = readSheetData(sheetName);
      var headers = data.headers;
      var target = null;
      for (var i = 0; i < data.rows.length; i++) {
        if (String(data.rows[i][idField]) === String(idValue)) {
          target = data.rows[i];
          break;
        }
      }
      if (!target) {
        throw createAppError('NOT_FOUND', sheetName + ' record not found: ' + idValue);
      }
      var merged = Object.assign({}, target, updates);
      var rowValues = headers.map(function (h) {
        return merged[h] !== undefined && merged[h] !== null ? sanitizeSheetCell(merged[h]) : '';
      });
      var sheet = getSheet(sheetName);
      var range = sheet.getRange(target._rowIndex, 1, 1, headers.length);
      range.setNumberFormat('@');
      range.setValues([rowValues]);
      invalidateSheet(sheetName);
      return merged;
    } finally {
      lock.releaseLock();
    }
  }

  function getConfigMap() {
    var rows = readAll('AppConfig');
    var map = {};
    for (var i = 0; i < rows.length; i++) {
      map[rows[i].configKey] = rows[i].configValue;
    }
    return map;
  }

  function verifyHealth() {
    var ss = getSpreadsheet();
    if (!ss) {
      return {
        initialized: false,
        spreadsheetId: null,
        schemaVersion: null,
        missingWorksheets: Object.keys(SCHEMA_DEFINITION)
      };
    }
    var sheets = ss.getSheets();
    var names = {};
    for (var i = 0; i < sheets.length; i++) {
      names[sheets[i].getName()] = true;
    }
    var required = Object.keys(SCHEMA_DEFINITION);
    var missing = required.filter(function (n) { return !names[n]; });
    return {
      initialized: missing.length === 0,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      schemaVersion: PropertiesService.getScriptProperties().getProperty(F2W_CONSTANTS.SCHEMA_PROP_KEY) || 'unknown',
      totalRequired: required.length,
      presentWorksheets: required.length - missing.length,
      missingWorksheets: missing
    };
  }

  return {
    clearRequestCache: clearRequestCache,
    ensureInitialized: ensureInitialized,
    initializeDatabase: initializeDatabase,
    readAll: readAll,
    query: query,
    findOne: findOne,
    findById: findById,
    insert: insert,
    updateById: updateById,
    getConfigMap: getConfigMap,
    verifyHealth: verifyHealth
  };
})();

// ============================================================================
// 5. UTILITY, VALIDATION, CRYPTO & LOGGING HELPERS
// ============================================================================

function nowIso() {
  return new Date().toISOString();
}

function generateId(prefix) {
  var uuid = Utilities.getUuid().replace(/-/g, '').toUpperCase();
  return prefix + '-' + uuid.substring(0, 10);
}

function createAppError(code, message) {
  var err = new Error(message);
  err.errorCode = code;
  return err;
}

function sanitizeSheetCell(val) {
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  var str = String(val);
  // Prevent spreadsheet formula injection while keeping plain phone numbers intact via '@' format
  if (/^[=@]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function sanitizeText(val, maxLen) {
  if (val === null || val === undefined) return '';
  var s = String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (maxLen && s.length > maxLen) {
    s = s.substring(0, maxLen);
  }
  return s;
}

function requireString(obj, field, label, minLen, maxLen) {
  var val = sanitizeText(obj && obj[field], maxLen || 500);
  if (!val || val.length < (minLen || 1)) {
    throw createAppError('VALIDATION_ERROR', (label || field) + ' is required (min ' + (minLen || 1) + ' characters).');
  }
  return val;
}

function requireEmail(obj, field) {
  var email = requireString(obj, field, 'Email', 5, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw createAppError('VALIDATION_ERROR', 'Please provide a valid email address.');
  }
  return email;
}

function requirePositiveNumber(obj, field, label, allowZero) {
  var num = Number(obj && obj[field]);
  if (isNaN(num) || (!allowZero && num <= 0) || (allowZero && num < 0)) {
    throw createAppError('VALIDATION_ERROR', (label || field) + ' must be a valid ' + (allowZero ? 'non-negative' : 'positive') + ' number.');
  }
  return Math.round(num * 100) / 100;
}

function requireEnum(val, allowed, label) {
  if (allowed.indexOf(val) === -1) {
    throw createAppError('VALIDATION_ERROR', 'Invalid ' + label + '. Allowed: ' + allowed.join(', '));
  }
  return val;
}

function paginateArray(items, pagination) {
  var page = Math.max(1, parseInt(pagination && pagination.page, 10) || 1);
  var pageSize = Math.min(
    F2W_CONSTANTS.MAX_PAGE_SIZE,
    Math.max(1, parseInt(pagination && pagination.pageSize, 10) || F2W_CONSTANTS.DEFAULT_PAGE_SIZE)
  );
  var total = items.length;
  var totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (page > totalPages) page = totalPages;
  var start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    pagination: {
      page: page,
      pageSize: pageSize,
      total: total,
      totalPages: totalPages
    }
  };
}

function sha256Hex(input) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = (digest[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

function generateSalt() {
  return sha256Hex(Utilities.getUuid() + ':' + Date.now() + ':' + Math.random()).substring(0, 32);
}

function hashPassword(password, existingSalt) {
  var salt = existingSalt || generateSalt();
  var iterations = F2W_CONSTANTS.PASSWORD_HASH_ITERATIONS;
  var derived = salt + ':' + password;
  for (var i = 0; i < iterations; i++) {
    derived = sha256Hex(derived + ':' + salt + ':' + i);
  }
  return 'sha256_v1$' + iterations + '$' + salt + '$' + derived;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  var parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'sha256_v1') return false;
  var iterations = parseInt(parts[1], 10);
  var salt = parts[2];
  var expected = parts[3];
  var derived = salt + ':' + password;
  for (var i = 0; i < iterations; i++) {
    derived = sha256Hex(derived + ':' + salt + ':' + i);
  }
  return constantTimeEqual(derived, expected);
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSecureToken() {
  var raw = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  return sha256Hex(raw) + sha256Hex(raw + ':ext').substring(0, 32);
}

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch (e) {
    return fallback;
  }
}

function logAudit(ctx, action, resourceType, resourceId, outcome, details, regionId, ngoId) {
  try {
    DB.insert('AuditLogs', {
      auditId: generateId('AUD'),
      actorUserId: (ctx && ctx.user && ctx.user.userId) || 'PUBLIC',
      actorRole: (ctx && ctx.user && ctx.user.role) || ROLES.PUBLIC,
      action: action,
      resourceType: resourceType || '',
      resourceId: resourceId || '',
      regionId: regionId || (ctx && ctx.user && ctx.user.regionId) || '',
      ngoId: ngoId || (ctx && ctx.user && ctx.user.ngoId) || '',
      outcome: outcome || 'SUCCESS',
      details: sanitizeText(typeof details === 'string' ? details : JSON.stringify(details || {}), 800),
      requestId: (ctx && ctx.requestId) || '',
      createdAt: nowIso()
    });
  } catch (e) {
    Logger.log('AuditLog error: ' + e.message);
  }
}

function logSystem(level, source, message, requestId) {
  try {
    DB.insert('SystemLogs', {
      logId: generateId('SYS'),
      level: level || 'INFO',
      source: source || 'Backend',
      message: sanitizeText(message, 800),
      requestId: requestId || '',
      createdAt: nowIso()
    });
  } catch (e) {
    Logger.log('SystemLog error: ' + e.message);
  }
}

function checkIdempotency(requestId, action) {
  if (!requestId) return null;
  var cache = CacheService.getScriptCache();
  var key = 'IDEMP_' + sha256Hex(action + ':' + requestId).substring(0, 32);
  var cached = cache.get(key);
  if (cached) {
    return safeJsonParse(cached, null);
  }
  return null;
}

function storeIdempotency(requestId, action, responseObj) {
  if (!requestId) return;
  var cache = CacheService.getScriptCache();
  var key = 'IDEMP_' + sha256Hex(action + ':' + requestId).substring(0, 32);
  try {
    var payload = JSON.stringify(responseObj);
    if (payload.length < 90000) {
      cache.put(key, payload, F2W_CONSTANTS.IDEMPOTENCY_TTL_SECONDS);
    }
  } catch (e) {
    // Cache write is best-effort
  }
}

function createNotification(userId, roleTarget, regionId, title, message, category) {
  try {
    DB.insert('Notifications', {
      notificationId: generateId('NTF'),
      userId: userId || '',
      roleTarget: roleTarget || '',
      regionId: regionId || '',
      title: sanitizeText(title, 120),
      message: sanitizeText(message, 400),
      category: category || 'general',
      isRead: 'false',
      createdAt: nowIso(),
      readAt: ''
    });
  } catch (e) {
    Logger.log('Notification error: ' + e.message);
  }
}

// ============================================================================
// 6. AUTHENTICATION, SESSIONS & RATE LIMITING
// ============================================================================

var RateLimiter = (function () {
  function getKey(identifier) {
    return 'RL_LOGIN_' + sha256Hex(String(identifier).toLowerCase()).substring(0, 28);
  }

  function isLocked(identifier) {
    var raw = CacheService.getScriptCache().get(getKey(identifier));
    if (!raw) return false;
    var data = safeJsonParse(raw, { count: 0 });
    return data.count >= F2W_CONSTANTS.MAX_LOGIN_ATTEMPTS;
  }

  function recordFailure(identifier) {
    var cache = CacheService.getScriptCache();
    var k = getKey(identifier);
    var data = safeJsonParse(cache.get(k), { count: 0 });
    data.count = (data.count || 0) + 1;
    cache.put(k, JSON.stringify(data), F2W_CONSTANTS.LOGIN_LOCKOUT_SECONDS);
    return data.count;
  }

  function reset(identifier) {
    CacheService.getScriptCache().remove(getKey(identifier));
  }

  return { isLocked: isLocked, recordFailure: recordFailure, reset: reset };
})();

function sanitizeUserForClient(user) {
  if (!user) return null;
  return {
    userId: user.userId,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    status: user.status,
    regionId: user.regionId,
    cityId: user.cityId,
    ngoId: user.ngoId,
    profileId: user.profileId,
    emailVerified: user.emailVerified === 'true' || user.emailVerified === true,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt
  };
}

function authenticateToken(token) {
  if (!token || typeof token !== 'string' || token.length < 24) {
    return null;
  }
  var tokenHash = sha256Hex(token);
  var session = DB.findOne('Sessions', function (s) {
    return s.tokenHash === tokenHash && s.status === 'Active';
  });
  if (!session) return null;

  var nowMs = Date.now();
  var expMs = Date.parse(session.expiresAt);
  if (isNaN(expMs) || nowMs > expMs) {
    DB.updateById('Sessions', 'sessionId', session.sessionId, {
      status: 'Expired',
      revokedAt: nowIso()
    });
    return null;
  }

  var user = DB.findById('Users', 'userId', session.userId);
  if (!user || user.status !== 'Active') {
    return null;
  }
  return {
    session: session,
    user: user
  };
}

function issueSession(user, userAgent) {
  var rawToken = generateSecureToken();
  var tokenHash = sha256Hex(rawToken);
  var cfg = DB.getConfigMap();
  var ttlHours = parseInt(cfg.SESSION_TTL_HOURS, 10) || F2W_CONSTANTS.SESSION_TTL_HOURS;
  var expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

  var session = DB.insert('Sessions', {
    sessionId: generateId('SES'),
    userId: user.userId,
    tokenHash: tokenHash,
    role: user.role,
    regionId: user.regionId || '',
    ngoId: user.ngoId || '',
    status: 'Active',
    createdAt: nowIso(),
    expiresAt: expiresAt,
    revokedAt: '',
    userAgent: sanitizeText(userAgent || '', 200)
  });

  return {
    token: rawToken,
    expiresAt: session.expiresAt,
    sessionId: session.sessionId
  };
}

function validatePasswordPolicy(password) {
  if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw createAppError('VALIDATION_ERROR', 'Password must be between 8 and 128 characters.');
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    throw createAppError('VALIDATION_ERROR', 'Password must include uppercase, lowercase, and a number.');
  }
}

// ============================================================================
// 7. RBAC & SERVER-SIDE SCOPE GUARDS
// ============================================================================

function requireAuth(ctx, allowedRoles) {
  if (!ctx || !ctx.user) {
    throw createAppError('UNAUTHORIZED', 'Authentication is required for this operation.');
  }
  if (allowedRoles && allowedRoles.length > 0 && allowedRoles.indexOf(ctx.user.role) === -1) {
    logAudit(ctx, 'RBAC_DENIED', 'Auth', ctx.action, 'DENIED', 'Role ' + ctx.user.role + ' attempted restricted action');
    throw createAppError('FORBIDDEN', 'You do not have permission to perform this action.');
  }
  return ctx.user;
}

function assertRegionScope(ctx, targetRegionId) {
  var user = ctx.user;
  if (user.role === ROLES.SUPER_ADMIN) return;
  if (user.role === ROLES.REGIONAL_ADMIN) {
    if (!targetRegionId || String(targetRegionId) !== String(user.regionId)) {
      logAudit(ctx, 'CROSS_REGION_DENIED', 'Region', targetRegionId, 'DENIED', 'Attempted cross-region access');
      throw createAppError('FORBIDDEN', 'Regional access violation: unauthorized region.');
    }
  }
}

function assertNgoScope(ctx, targetNgoId, targetRegionId) {
  var user = ctx.user;
  if (user.role === ROLES.SUPER_ADMIN) return;
  if (user.role === ROLES.REGIONAL_ADMIN) {
    assertRegionScope(ctx, targetRegionId);
    return;
  }
  if (user.role === ROLES.NGO_ADMIN || user.role === ROLES.NGO_STAFF) {
    if (!targetNgoId || String(targetNgoId) !== String(user.ngoId)) {
      logAudit(ctx, 'CROSS_NGO_DENIED', 'NGO', targetNgoId, 'DENIED', 'Attempted cross-NGO access');
      throw createAppError('FORBIDDEN', 'NGO access violation: unauthorized NGO scope.');
    }
  }
}

function applyScopeFilter(ctx, rows) {
  var user = ctx.user;
  if (!user) return [];
  if (user.role === ROLES.SUPER_ADMIN) return rows;
  if (user.role === ROLES.REGIONAL_ADMIN) {
    return rows.filter(function (r) { return String(r.regionId) === String(user.regionId); });
  }
  if (user.role === ROLES.NGO_ADMIN || user.role === ROLES.NGO_STAFF) {
    return rows.filter(function (r) { return String(r.ngoId) === String(user.ngoId); });
  }
  return rows;
}

// ============================================================================
// 8. AUTHENTICATION & USER HANDLERS
// ============================================================================

function handleBootstrapAdmin(ctx, payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var existingAdmins = DB.readAll('Users').filter(function (u) {
      return u.role === ROLES.SUPER_ADMIN && u.status === 'Active';
    });
    if (existingAdmins.length > 0) {
      throw createAppError('FORBIDDEN', 'Super Administrator already exists. Sign in to manage administrators.');
    }
    var email = requireEmail(payload, 'email');
    var fullName = requireString(payload, 'fullName', 'Full name', 2, 120);
    var phone = sanitizeText(payload.phone || '', 20);
    var password = String(payload.password || '');
    validatePasswordPolicy(password);

    var userId = generateId('USR');
    var user = DB.insert('Users', {
      userId: userId,
      email: email,
      fullName: fullName,
      phone: phone,
      role: ROLES.SUPER_ADMIN,
      status: 'Active',
      regionId: sanitizeText(payload.regionId || 'REG-OD', 40),
      cityId: sanitizeText(payload.cityId || 'CTY-BBI', 40),
      ngoId: '',
      profileId: '',
      passwordHash: hashPassword(password),
      emailVerified: 'true',
      failedAttempts: 0,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lastLoginAt: ''
    }, 'email');

    var session = issueSession(user, ctx.userAgent);
    logAudit({ user: user, requestId: ctx.requestId }, 'ADMIN_BOOTSTRAP', 'Users', userId, 'SUCCESS', 'Initial Super Administrator created');
    return {
      message: 'Super Administrator account initialized.',
      data: {
        token: session.token,
        expiresAt: session.expiresAt,
        user: sanitizeUserForClient(user)
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function handleRegister(ctx, payload) {
  var requestedRole = requireString(payload, 'role', 'Account role', 3, 40);
  if (PUBLIC_REGISTRATION_ROLES.indexOf(requestedRole) === -1) {
    logAudit(ctx, 'PRIVILEGED_REG_BLOCKED', 'Users', '', 'DENIED', 'Public registration attempted role: ' + requestedRole);
    throw createAppError('FORBIDDEN', 'Self-registration is only permitted for Worker, Employer, Beneficiary, Donor, or Volunteer roles.');
  }

  var email = requireEmail(payload, 'email');
  var fullName = requireString(payload, 'fullName', 'Full name', 2, 120);
  var phone = requireString(payload, 'phone', 'Phone number', 7, 20);
  var password = String(payload.password || '');
  validatePasswordPolicy(password);

  var regionId = requireString(payload, 'regionId', 'Region', 2, 40);
  var cityId = requireString(payload, 'cityId', 'City', 2, 40);
  var region = DB.findById('Regions', 'regionId', regionId);
  if (!region) throw createAppError('VALIDATION_ERROR', 'Selected region does not exist.');

  var userId = generateId('USR');
  var profileId = '';
  var now = nowIso();

  // Create role-specific profile record atomically with User
  if (requestedRole === ROLES.WORKER) {
    if (payload.adultConfirmed !== true && payload.adultConfirmed !== 'true') {
      throw createAppError('VALIDATION_ERROR', 'Workers must confirm they are adults legally permitted to work.');
    }
    profileId = generateId('WRK');
    DB.insert('Workers', {
      workerId: profileId,
      userId: userId,
      fullName: fullName,
      phone: phone,
      regionId: regionId,
      cityId: cityId,
      skills: sanitizeText(payload.skills || 'General Labour', 300),
      experienceYears: Number(payload.experienceYears) || 0,
      availability: sanitizeText(payload.availability || 'Full-time', 100),
      preferredHours: sanitizeText(payload.preferredHours || 'Daytime (9 AM - 5 PM)', 100),
      adultConfirmed: 'true',
      verificationStatus: 'Pending',
      status: 'Active',
      createdAt: now,
      updatedAt: now
    });
  } else if (requestedRole === ROLES.EMPLOYER) {
    profileId = generateId('EMP');
    DB.insert('Employers', {
      employerId: profileId,
      userId: userId,
      businessName: requireString(payload, 'businessName', 'Business name', 2, 160),
      contactPerson: fullName,
      phone: phone,
      email: email,
      sector: sanitizeText(payload.sector || 'Logistics & Services', 120),
      regionId: regionId,
      cityId: cityId,
      address: sanitizeText(payload.address || '', 300),
      verificationStatus: 'Pending',
      status: 'Active',
      createdAt: now,
      updatedAt: now
    });
  } else if (requestedRole === ROLES.BENEFICIARY) {
    profileId = generateId('BEN');
    DB.insert('Beneficiaries', {
      beneficiaryId: profileId,
      userId: userId,
      fullName: fullName,
      phone: phone,
      regionId: regionId,
      cityId: cityId,
      areaLocality: sanitizeText(payload.areaLocality || '', 200),
      householdSize: Math.max(1, parseInt(payload.householdSize, 10) || 1),
      dietaryNotes: sanitizeText(payload.dietaryNotes || '', 200),
      verificationStatus: 'Pending',
      status: 'Active',
      createdAt: now,
      updatedAt: now
    });
  } else if (requestedRole === ROLES.VOLUNTEER) {
    profileId = generateId('VOL');
    DB.insert('Volunteers', {
      volunteerId: profileId,
      userId: userId,
      fullName: fullName,
      phone: phone,
      regionId: regionId,
      cityId: cityId,
      skills: sanitizeText(payload.skills || 'Community Support', 250),
      availability: sanitizeText(payload.availability || 'Weekends', 100),
      ngoId: sanitizeText(payload.ngoId || '', 40),
      status: 'Active',
      createdAt: now,
      updatedAt: now
    });
  }

  var user = DB.insert('Users', {
    userId: userId,
    email: email,
    fullName: fullName,
    phone: phone,
    role: requestedRole,
    status: 'Active',
    regionId: regionId,
    cityId: cityId,
    ngoId: '',
    profileId: profileId,
    passwordHash: hashPassword(password),
    emailVerified: 'false',
    failedAttempts: 0,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now
  }, 'email');

  var session = issueSession(user, ctx.userAgent);
  logAudit({ user: user, requestId: ctx.requestId }, 'USER_REGISTERED', 'Users', userId, 'SUCCESS', 'Role: ' + requestedRole, regionId, '');

  return {
    message: 'Account registered successfully.',
    data: {
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUserForClient(user)
    }
  };
}

function handleLogin(ctx, payload) {
  var email = requireEmail(payload, 'email');
  var password = String(payload.password || '');
  if (!password) {
    throw createAppError('VALIDATION_ERROR', 'Password is required.');
  }

  if (RateLimiter.isLocked(email)) {
    logAudit(ctx, 'LOGIN_LOCKED', 'Users', '', 'DENIED', 'Rate limit exceeded for email hash: ' + sha256Hex(email).substring(0, 12));
    throw createAppError('RATE_LIMITED', 'Too many failed sign-in attempts. Please wait 15 minutes before trying again.');
  }

  var user = DB.findOne('Users', function (u) {
    return String(u.email || '').toLowerCase() === email;
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    RateLimiter.recordFailure(email);
    if (user) {
      DB.updateById('Users', 'userId', user.userId, {
        failedAttempts: (parseInt(user.failedAttempts, 10) || 0) + 1,
        updatedAt: nowIso()
      });
    }
    logAudit(ctx, 'LOGIN_FAILED', 'Users', user ? user.userId : '', 'FAILURE', 'Invalid credentials');
    throw createAppError('INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  if (user.status !== 'Active') {
    throw createAppError('ACCOUNT_INACTIVE', 'Your account is currently ' + user.status + '. Please contact support.');
  }

  RateLimiter.reset(email);
  var updatedUser = DB.updateById('Users', 'userId', user.userId, {
    failedAttempts: 0,
    lastLoginAt: nowIso(),
    updatedAt: nowIso()
  });

  var session = issueSession(updatedUser, ctx.userAgent);
  logAudit({ user: updatedUser, requestId: ctx.requestId }, 'LOGIN_SUCCESS', 'Users', updatedUser.userId, 'SUCCESS', 'Session issued', updatedUser.regionId, updatedUser.ngoId);

  return {
    message: 'Signed in successfully.',
    data: {
      token: session.token,
      expiresAt: session.expiresAt,
      user: sanitizeUserForClient(updatedUser)
    }
  };
}

function handleLogout(ctx) {
  if (ctx.session) {
    DB.updateById('Sessions', 'sessionId', ctx.session.sessionId, {
      status: 'Revoked',
      revokedAt: nowIso()
    });
    logAudit(ctx, 'LOGOUT', 'Sessions', ctx.session.sessionId, 'SUCCESS', 'Session revoked');
  }
  return { message: 'Signed out successfully.', data: {} };
}

function handleRequestPasswordReset(ctx, payload) {
  var email = requireEmail(payload, 'email');
  var user = DB.findOne('Users', function (u) {
    return String(u.email || '').toLowerCase() === email && u.status === 'Active';
  });

  // Always return a non-enumerating response regardless of whether account exists
  if (user) {
    var resetCode = generateSecureToken().substring(0, 16).toUpperCase();
    var resetHash = sha256Hex(resetCode);
    var exp = Date.now() + F2W_CONSTANTS.RESET_TOKEN_TTL_MINUTES * 60 * 1000;
    CacheService.getScriptCache().put(
      'PW_RESET_' + sha256Hex(email),
      JSON.stringify({ userId: user.userId, resetHash: resetHash, exp: exp }),
      F2W_CONSTANTS.RESET_TOKEN_TTL_MINUTES * 60
    );

    var cfg = DB.getConfigMap();
    if (cfg.ENABLE_EMAIL_DELIVERY === 'true') {
      try {
        MailApp.sendEmail({
          to: user.email,
          subject: 'Food2Work Account Recovery Code',
          body: 'Your Food2Work password reset code is: ' + resetCode + '\nThis code expires in ' + F2W_CONSTANTS.RESET_TOKEN_TTL_MINUTES + ' minutes.'
        });
      } catch (mailErr) {
        logSystem('WARN', 'auth.requestReset', 'MailApp delivery failed: ' + mailErr.message, ctx.requestId);
      }
    }
    logAudit({ user: user, requestId: ctx.requestId }, 'PASSWORD_RESET_REQUESTED', 'Users', user.userId, 'SUCCESS', 'Reset request recorded');
  }

  return {
    message: 'If an active account matches that email address, recovery instructions have been processed.',
    data: { emailDeliveryConfigured: DB.getConfigMap().ENABLE_EMAIL_DELIVERY === 'true' }
  };
}

function handleConfirmPasswordReset(ctx, payload) {
  var email = requireEmail(payload, 'email');
  var resetCode = requireString(payload, 'resetCode', 'Reset code', 6, 64).toUpperCase();
  var newPassword = String(payload.newPassword || '');
  validatePasswordPolicy(newPassword);

  var cacheKey = 'PW_RESET_' + sha256Hex(email);
  var raw = CacheService.getScriptCache().get(cacheKey);
  var record = safeJsonParse(raw, null);
  if (!record || Date.now() > record.exp || !constantTimeEqual(sha256Hex(resetCode), record.resetHash)) {
    throw createAppError('INVALID_TOKEN', 'Invalid or expired recovery code.');
  }

  DB.updateById('Users', 'userId', record.userId, {
    passwordHash: hashPassword(newPassword),
    failedAttempts: 0,
    updatedAt: nowIso()
  });
  CacheService.getScriptCache().remove(cacheKey);

  // Revoke all active sessions for security
  var activeSessions = DB.readAll('Sessions').filter(function (s) {
    return s.userId === record.userId && s.status === 'Active';
  });
  for (var i = 0; i < activeSessions.length; i++) {
    DB.updateById('Sessions', 'sessionId', activeSessions[i].sessionId, {
      status: 'Revoked',
      revokedAt: nowIso()
    });
  }

  logAudit(ctx, 'PASSWORD_RESET_COMPLETED', 'Users', record.userId, 'SUCCESS', 'Password updated and sessions revoked');
  return { message: 'Password has been reset. Please sign in with your new password.', data: {} };
}

function handleAdminCreateUser(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.NGO_ADMIN]);
  var email = requireEmail(payload, 'email');
  var fullName = requireString(payload, 'fullName', 'Full name', 2, 120);
  var phone = sanitizeText(payload.phone || '', 20);
  var role = requireString(payload, 'role', 'Role', 3, 40);
  var password = String(payload.password || '');
  validatePasswordPolicy(password);

  var validRoles = Object.keys(ROLES).map(function (k) { return ROLES[k]; });
  requireEnum(role, validRoles, 'role');

  var regionId = sanitizeText(payload.regionId || actor.regionId || '', 40);
  var cityId = sanitizeText(payload.cityId || actor.cityId || '', 40);
  var ngoId = sanitizeText(payload.ngoId || '', 40);

  if (actor.role === ROLES.NGO_ADMIN) {
    if (role !== ROLES.NGO_STAFF) {
      throw createAppError('FORBIDDEN', 'NGO Administrators can only create NGO Staff accounts within their NGO.');
    }
    ngoId = actor.ngoId;
    regionId = actor.regionId;
  }

  if ((role === ROLES.REGIONAL_ADMIN) && !regionId) {
    throw createAppError('VALIDATION_ERROR', 'Regional Administrator requires a regionId.');
  }
  if ((role === ROLES.NGO_ADMIN || role === ROLES.NGO_STAFF) && !ngoId) {
    throw createAppError('VALIDATION_ERROR', role + ' requires an ngoId.');
  }

  var userId = generateId('USR');
  var created = DB.insert('Users', {
    userId: userId,
    email: email,
    fullName: fullName,
    phone: phone,
    role: role,
    status: 'Active',
    regionId: regionId,
    cityId: cityId,
    ngoId: ngoId,
    profileId: '',
    passwordHash: hashPassword(password),
    emailVerified: 'true',
    failedAttempts: 0,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    lastLoginAt: ''
  }, 'email');

  logAudit(ctx, 'ADMIN_USER_CREATED', 'Users', userId, 'SUCCESS', 'Created ' + role, regionId, ngoId);
  return { message: 'User created successfully.', data: { user: sanitizeUserForClient(created) } };
}

function handleAdminUpdateUserStatus(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var targetUserId = requireString(payload, 'userId', 'User ID', 4, 40);
  var newStatus = requireEnum(payload.status, ['Active', 'Suspended', 'Deactivated'], 'status');

  if (targetUserId === actor.userId && newStatus !== 'Active') {
    throw createAppError('FORBIDDEN', 'You cannot deactivate your own active session account.');
  }
  if (payload.role) {
    throw createAppError('FORBIDDEN', 'Role reassignment requires dedicated administrator procedure; users cannot alter roles here.');
  }

  var target = DB.findById('Users', 'userId', targetUserId);
  if (!target) throw createAppError('NOT_FOUND', 'User not found.');
  if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, target.regionId);
  if (actor.role === ROLES.NGO_ADMIN) {
    assertNgoScope(ctx, target.ngoId, target.regionId);
    if (target.role !== ROLES.NGO_STAFF) {
      throw createAppError('FORBIDDEN', 'NGO Administrators can only manage NGO Staff accounts.');
    }
  }

  var updated = DB.updateById('Users', 'userId', targetUserId, {
    status: newStatus,
    updatedAt: nowIso()
  });

  if (newStatus !== 'Active') {
    var sessions = DB.readAll('Sessions').filter(function (s) {
      return s.userId === targetUserId && s.status === 'Active';
    });
    for (var i = 0; i < sessions.length; i++) {
      DB.updateById('Sessions', 'sessionId', sessions[i].sessionId, {
        status: 'Revoked',
        revokedAt: nowIso()
      });
    }
  }

  logAudit(ctx, 'USER_STATUS_UPDATED', 'Users', targetUserId, 'SUCCESS', 'Status -> ' + newStatus, target.regionId, target.ngoId);
  return { message: 'User status updated.', data: { user: sanitizeUserForClient(updated) } };
}

function handleListUsers(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var res = DB.query('Users', function (u) {
    if (actor.role === ROLES.REGIONAL_ADMIN && String(u.regionId) !== String(actor.regionId)) return false;
    if (actor.role === ROLES.NGO_ADMIN && String(u.ngoId) !== String(actor.ngoId)) return false;
    if (payload.role && u.role !== payload.role) return false;
    if (payload.status && u.status !== payload.status) return false;
    return true;
  }, payload);

  res.items = res.items.map(sanitizeUserForClient);
  return { message: 'Users retrieved.', data: res };
}

// ============================================================================
// 9. REGIONS, CITIES, NGOs & CONFIGURATION HANDLERS
// ============================================================================

function handleListRegions() {
  var regions = DB.readAll('Regions').filter(function (r) { return r.status === 'Active'; });
  var cities = DB.readAll('Cities').filter(function (c) { return c.status === 'Active'; });
  return { message: 'Regions loaded.', data: { regions: regions, cities: cities } };
}

function handleCreateNgo(ctx, payload) {
  requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN]);
  var regionId = requireString(payload, 'regionId', 'Region', 2, 40);
  assertRegionScope(ctx, regionId);

  var ngo = DB.insert('NGOs', {
    ngoId: generateId('NGO'),
    name: requireString(payload, 'name', 'NGO Name', 2, 160),
    registrationNote: sanitizeText(payload.registrationNote || '', 200),
    regionId: regionId,
    cityId: requireString(payload, 'cityId', 'City', 2, 40),
    contactName: requireString(payload, 'contactName', 'Contact Name', 2, 120),
    contactEmail: requireEmail(payload, 'contactEmail'),
    contactPhone: requireString(payload, 'contactPhone', 'Contact Phone', 7, 20),
    focusAreas: sanitizeText(payload.focusAreas || 'Food Assistance, Livelihood Support', 250),
    status: 'Active',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'NGO_CREATED', 'NGOs', ngo.ngoId, 'SUCCESS', ngo.name, regionId, ngo.ngoId);
  return { message: 'Partner NGO created.', data: { ngo: ngo } };
}

function handleListNgos(ctx, payload) {
  var ngos = DB.readAll('NGOs').filter(function (n) { return n.status === 'Active'; });
  if (payload && payload.regionId) {
    ngos = ngos.filter(function (n) { return n.regionId === payload.regionId; });
  }
  if (ctx.user && (ctx.user.role === ROLES.NGO_ADMIN || ctx.user.role === ROLES.NGO_STAFF)) {
    ngos = ngos.filter(function (n) { return n.ngoId === ctx.user.ngoId; });
  } else if (ctx.user && ctx.user.role === ROLES.REGIONAL_ADMIN) {
    ngos = ngos.filter(function (n) { return n.regionId === ctx.user.regionId; });
  } else if (!ctx.user) {
    // Public safe projection
    ngos = ngos.map(function (n) {
      return { ngoId: n.ngoId, name: n.name, regionId: n.regionId, cityId: n.cityId, focusAreas: n.focusAreas };
    });
  }
  return { message: 'NGOs loaded.', data: paginateArray(ngos, payload) };
}

function handleGetConfig(ctx) {
  requireAuth(ctx, [ROLES.SUPER_ADMIN]);
  return { message: 'Configuration loaded.', data: { items: DB.readAll('AppConfig') } };
}

function handleUpdateConfig(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN]);
  var key = requireString(payload, 'configKey', 'Config key', 2, 80);
  var val = sanitizeText(payload.configValue, 300);
  var existing = DB.findById('AppConfig', 'configKey', key);
  if (existing) {
    DB.updateById('AppConfig', 'configKey', key, {
      configValue: val,
      updatedBy: actor.userId,
      updatedAt: nowIso()
    });
  } else {
    DB.insert('AppConfig', {
      configKey: key,
      configValue: val,
      category: sanitizeText(payload.category || 'custom', 40),
      description: sanitizeText(payload.description || '', 200),
      updatedBy: actor.userId,
      updatedAt: nowIso()
    });
  }
  logAudit(ctx, 'CONFIG_UPDATED', 'AppConfig', key, 'SUCCESS', 'Updated to ' + val);
  return { message: 'Configuration updated.', data: { configKey: key, configValue: val } };
}

// ============================================================================
// 10. FOOD ASSISTANCE MODULE (INDEPENDENT OF EMPLOYMENT)
// ============================================================================

function handleCreateFoodRequest(ctx, payload) {
  var actor = requireAuth(ctx, [
    ROLES.BENEFICIARY, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN
  ]);

  var beneficiaryId = actor.profileId;
  var regionId = actor.regionId;
  var cityId = actor.cityId;

  if (actor.role !== ROLES.BENEFICIARY) {
    beneficiaryId = requireString(payload, 'beneficiaryId', 'Beneficiary ID', 4, 40);
    var ben = DB.findById('Beneficiaries', 'beneficiaryId', beneficiaryId);
    if (!ben) throw createAppError('NOT_FOUND', 'Beneficiary profile not found.');
    regionId = ben.regionId;
    cityId = ben.cityId;
    if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, regionId);
  } else if (!beneficiaryId) {
    throw createAppError('VALIDATION_ERROR', 'Beneficiary profile is incomplete.');
  }

  var householdSize = Math.max(1, parseInt(payload.householdSize, 10) || 1);
  var assistanceType = requireString(payload, 'assistanceType', 'Assistance type', 2, 100);
  var urgency = requireEnum(payload.urgency || 'Standard', ['Standard', 'Urgent', 'Emergency'], 'urgency');
  var ngoId = sanitizeText(payload.ngoId || actor.ngoId || '', 40);
  if (actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF) {
    ngoId = actor.ngoId;
  }

  // Duplicate request detection: block active duplicate same-day/open request of same type
  var todayKey = nowIso().substring(0, 10);
  var dupKey = beneficiaryId + '|' + assistanceType.toLowerCase() + '|' + todayKey;
  var existingDup = DB.findOne('FoodRequests', function (r) {
    return r.beneficiaryId === beneficiaryId &&
      ['Submitted', 'Under Review', 'Verified', 'Approved', 'Allocated'].indexOf(r.status) !== -1 &&
      r.duplicateCheckKey === dupKey;
  });
  if (existingDup) {
    throw createAppError('DUPLICATE_REQUEST', 'An active food assistance request for this category already exists today (' + existingDup.requestId + ').');
  }

  var reqRecord = DB.insert('FoodRequests', {
    requestId: generateId('FREQ'),
    beneficiaryId: beneficiaryId,
    userId: actor.userId,
    regionId: regionId,
    cityId: cityId,
    ngoId: ngoId,
    householdSize: householdSize,
    assistanceType: assistanceType,
    urgency: urgency,
    notes: sanitizeText(payload.notes || '', 400),
    status: 'Submitted',
    verifiedBy: '',
    approvedBy: '',
    rejectionReason: '',
    duplicateCheckKey: dupKey,
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'FOOD_REQUEST_CREATED', 'FoodRequests', reqRecord.requestId, 'SUCCESS', assistanceType, regionId, ngoId);
  return { message: 'Food assistance request submitted.', data: { request: reqRecord } };
}

function handleListFoodRequests(ctx, payload) {
  var actor = requireAuth(ctx, [
    ROLES.BENEFICIARY, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN
  ]);

  var res = DB.query('FoodRequests', function (r) {
    if (actor.role === ROLES.BENEFICIARY && r.beneficiaryId !== actor.profileId && r.userId !== actor.userId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && r.regionId !== actor.regionId) return false;
    if ((actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF)) {
      // NGO staff/admin see requests assigned to their NGO or unassigned in their region for triage
      if (r.ngoId && r.ngoId !== actor.ngoId) return false;
      if (!r.ngoId && r.regionId !== actor.regionId) return false;
    }
    if (payload.status && r.status !== payload.status) return false;
    return true;
  }, payload);

  return { message: 'Food requests retrieved.', data: res };
}

function handleUpdateFoodRequestStatus(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var requestId = requireString(payload, 'requestId', 'Request ID', 4, 40);
  var newStatus = requireEnum(payload.status, ['Under Review', 'Verified', 'Approved', 'Allocated', 'Rejected', 'Cancelled'], 'status');

  var reqRecord = DB.findById('FoodRequests', 'requestId', requestId);
  if (!reqRecord) throw createAppError('NOT_FOUND', 'Food request not found.');

  if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, reqRecord.regionId);
  if (actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF) {
    if (reqRecord.ngoId) {
      assertNgoScope(ctx, reqRecord.ngoId, reqRecord.regionId);
    } else if (reqRecord.regionId !== actor.regionId) {
      throw createAppError('FORBIDDEN', 'Cannot claim food request outside your region.');
    }
  }

  // Only NGO Admin, Regional Admin, or Super Admin can issue final Approval/Rejection
  if ((newStatus === 'Approved' || newStatus === 'Rejected') && actor.role === ROLES.NGO_STAFF) {
    throw createAppError('FORBIDDEN', 'NGO Staff can verify requests; Approval requires NGO Administrator or higher.');
  }

  var updates = {
    status: newStatus,
    updatedAt: nowIso()
  };
  if (!reqRecord.ngoId && (actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF)) {
    updates.ngoId = actor.ngoId;
  }
  if (payload.ngoId && (actor.role === ROLES.SUPER_ADMIN || actor.role === ROLES.REGIONAL_ADMIN)) {
    updates.ngoId = sanitizeText(payload.ngoId, 40);
  }
  if (newStatus === 'Verified') updates.verifiedBy = actor.userId;
  if (newStatus === 'Approved') updates.approvedBy = actor.userId;
  if (newStatus === 'Rejected') updates.rejectionReason = requireString(payload, 'rejectionReason', 'Rejection reason', 3, 300);

  var updated = DB.updateById('FoodRequests', 'requestId', requestId, updates);
  createNotification(
    reqRecord.userId, ROLES.BENEFICIARY, reqRecord.regionId,
    'Food Request Update',
    'Your food assistance request ' + requestId + ' status is now: ' + newStatus,
    'food_assistance'
  );
  logAudit(ctx, 'FOOD_REQUEST_STATUS', 'FoodRequests', requestId, 'SUCCESS', 'Status -> ' + newStatus, reqRecord.regionId, updated.ngoId);
  return { message: 'Food request updated to ' + newStatus + '.', data: { request: updated } };
}

function handleAddInventory(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var ngoId = actor.ngoId || requireString(payload, 'ngoId', 'NGO ID', 3, 40);
  var ngo = DB.findById('NGOs', 'ngoId', ngoId);
  if (!ngo) throw createAppError('NOT_FOUND', 'NGO not found.');
  assertNgoScope(ctx, ngoId, ngo.regionId);

  var qty = requirePositiveNumber(payload, 'quantityAvailable', 'Quantity', true);
  var threshold = requirePositiveNumber({ val: payload.reorderThreshold !== undefined ? payload.reorderThreshold : 10 }, 'val', 'Reorder threshold', true);

  var item = DB.insert('Inventory', {
    inventoryId: generateId('INV'),
    ngoId: ngoId,
    regionId: ngo.regionId,
    cityId: ngo.cityId,
    itemName: requireString(payload, 'itemName', 'Item name', 2, 120),
    category: sanitizeText(payload.category || 'Dry Rations', 80),
    quantityAvailable: qty,
    unit: requireString(payload, 'unit', 'Unit', 1, 30),
    reorderThreshold: threshold,
    status: qty <= threshold ? 'Low Stock' : 'In Stock',
    updatedBy: actor.userId,
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'INVENTORY_ADDED', 'Inventory', item.inventoryId, 'SUCCESS', item.itemName + ' (' + qty + ' ' + item.unit + ')', ngo.regionId, ngoId);
  return { message: 'Inventory item added.', data: { item: item } };
}

function handleListInventory(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('Inventory', function (item) {
    if (actor.role === ROLES.REGIONAL_ADMIN && item.regionId !== actor.regionId) return false;
    if ((actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF) && item.ngoId !== actor.ngoId) return false;
    return true;
  }, payload);
  return { message: 'Inventory retrieved.', data: res };
}

function handleRecordDistribution(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var requestId = requireString(payload, 'requestId', 'Food Request ID', 4, 40);
  var reqRecord = DB.findById('FoodRequests', 'requestId', requestId);
  if (!reqRecord) throw createAppError('NOT_FOUND', 'Food request not found.');
  if (['Approved', 'Allocated'].indexOf(reqRecord.status) === -1) {
    throw createAppError('VALIDATION_ERROR', 'Food request must be Approved or Allocated before recording distribution.');
  }

  var ngoId = reqRecord.ngoId || actor.ngoId;
  if (!ngoId) throw createAppError('VALIDATION_ERROR', 'NGO assignment is required for distribution.');
  assertNgoScope(ctx, ngoId, reqRecord.regionId);

  var qtyDist = requirePositiveNumber(payload, 'quantityDistributed', 'Quantity distributed', false);
  var inventoryId = sanitizeText(payload.inventoryId || '', 40);
  var itemSummary = requireString(payload, 'itemSummary', 'Item summary', 2, 200);
  var unit = requireString(payload, 'unit', 'Unit', 1, 30);

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (inventoryId) {
      var inv = DB.findById('Inventory', 'inventoryId', inventoryId);
      if (!inv) throw createAppError('NOT_FOUND', 'Inventory item not found.');
      assertNgoScope(ctx, inv.ngoId, inv.regionId);
      var currentQty = Number(inv.quantityAvailable) || 0;
      if (currentQty < qtyDist) {
        throw createAppError('INSUFFICIENT_INVENTORY', 'Insufficient inventory stock (' + currentQty + ' available).');
      }
      var nextQty = currentQty - qtyDist;
      DB.updateById('Inventory', 'inventoryId', inventoryId, {
        quantityAvailable: nextQty,
        status: nextQty <= Number(inv.reorderThreshold || 0) ? 'Low Stock' : 'In Stock',
        updatedBy: actor.userId,
        updatedAt: nowIso()
      });
    }

    var dist = DB.insert('FoodDistribution', {
      distributionId: generateId('FDIST'),
      requestId: requestId,
      beneficiaryId: reqRecord.beneficiaryId,
      ngoId: ngoId,
      regionId: reqRecord.regionId,
      cityId: reqRecord.cityId,
      inventoryId: inventoryId,
      itemSummary: itemSummary,
      quantityDistributed: qtyDist,
      unit: unit,
      distributedBy: actor.userId,
      recipientConfirmed: payload.recipientConfirmed === true || payload.recipientConfirmed === 'true' ? 'true' : 'Pending',
      notes: sanitizeText(payload.notes || '', 300),
      distributedAt: nowIso(),
      createdAt: nowIso()
    });

    DB.updateById('FoodRequests', 'requestId', requestId, {
      status: 'Distributed',
      ngoId: ngoId,
      updatedAt: nowIso()
    });

    createNotification(
      reqRecord.userId, ROLES.BENEFICIARY, reqRecord.regionId,
      'Food Assistance Distributed',
      'Distribution ' + dist.distributionId + ' (' + itemSummary + ') completed for request ' + requestId + '.',
      'food_assistance'
    );
    logAudit(ctx, 'FOOD_DISTRIBUTED', 'FoodDistribution', dist.distributionId, 'SUCCESS', itemSummary + ' x' + qtyDist, reqRecord.regionId, ngoId);
    return { message: 'Food distribution recorded successfully.', data: { distribution: dist } };
  } finally {
    lock.releaseLock();
  }
}

function handleListDistributions(ctx, payload) {
  var actor = requireAuth(ctx, [
    ROLES.BENEFICIARY, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN
  ]);
  var res = DB.query('FoodDistribution', function (d) {
    if (actor.role === ROLES.BENEFICIARY && d.beneficiaryId !== actor.profileId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && d.regionId !== actor.regionId) return false;
    if ((actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF) && d.ngoId !== actor.ngoId) return false;
    return true;
  }, payload);
  return { message: 'Distributions retrieved.', data: res };
}

// ============================================================================
// 11. EMPLOYMENT, MANPOWER, ASSIGNMENTS & ATTENDANCE MODULE
// ============================================================================

function handleCreateManpowerRequest(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var employerId = actor.profileId;
  var regionId = actor.regionId;
  var cityId = actor.cityId;

  if (actor.role !== ROLES.EMPLOYER) {
    employerId = requireString(payload, 'employerId', 'Employer ID', 4, 40);
    var emp = DB.findById('Employers', 'employerId', employerId);
    if (!emp) throw createAppError('NOT_FOUND', 'Employer profile not found.');
    regionId = emp.regionId;
    cityId = emp.cityId;
    assertRegionScope(ctx, regionId);
  } else if (!employerId) {
    throw createAppError('VALIDATION_ERROR', 'Employer profile is incomplete.');
  }

  var cfg = DB.getConfigMap();
  var defaultClient = Number(cfg.PILOT_CLIENT_RATE_INR) || 550;
  var defaultWorker = Number(cfg.PILOT_WORKER_WAGE_INR) || 400;
  var defaultNgo = Number(cfg.PILOT_NGO_ALLOCATION_INR) || 150;

  var workerWage = payload.proposedWorkerWage !== undefined ? requirePositiveNumber(payload, 'proposedWorkerWage', 'Worker wage', false) : defaultWorker;
  var ngoAlloc = payload.proposedNgoAllocation !== undefined ? requirePositiveNumber(payload, 'proposedNgoAllocation', 'NGO allocation', true) : defaultNgo;
  var clientRate = payload.proposedClientRate !== undefined ? requirePositiveNumber(payload, 'proposedClientRate', 'Client rate', false) : (workerWage + ngoAlloc || defaultClient);

  if (clientRate < workerWage) {
    throw createAppError('VALIDATION_ERROR', 'Client payment rate cannot be less than the transparent worker wage.');
  }

  var mpr = DB.insert('ManpowerRequests', {
    manpowerRequestId: generateId('MPR'),
    employerId: employerId,
    regionId: regionId,
    cityId: cityId,
    roleTitle: requireString(payload, 'roleTitle', 'Role title', 2, 120),
    description: requireString(payload, 'description', 'Work description', 5, 600),
    workersRequested: Math.max(1, parseInt(payload.workersRequested, 10) || 1),
    workLocation: requireString(payload, 'workLocation', 'Work location', 2, 200),
    workingHours: requireString(payload, 'workingHours', 'Working hours', 2, 100),
    durationDays: Math.max(1, parseInt(payload.durationDays, 10) || 1),
    proposedClientRate: clientRate,
    proposedWorkerWage: workerWage,
    proposedNgoAllocation: ngoAlloc,
    status: 'Submitted',
    reviewedBy: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'MANPOWER_REQUEST_CREATED', 'ManpowerRequests', mpr.manpowerRequestId, 'SUCCESS', mpr.roleTitle, regionId, '');
  return { message: 'Manpower request submitted.', data: { manpowerRequest: mpr } };
}

function handleListManpowerRequests(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('ManpowerRequests', function (m) {
    if (actor.role === ROLES.EMPLOYER && m.employerId !== actor.profileId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && m.regionId !== actor.regionId) return false;
    if (actor.role === ROLES.NGO_ADMIN && m.regionId !== actor.regionId) return false;
    if (payload.status && m.status !== payload.status) return false;
    return true;
  }, payload);
  return { message: 'Manpower requests loaded.', data: res };
}

function handlePublishJob(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var employerId = actor.role === ROLES.EMPLOYER ? actor.profileId : requireString(payload, 'employerId', 'Employer ID', 4, 40);
  var emp = DB.findById('Employers', 'employerId', employerId);
  if (!emp) throw createAppError('NOT_FOUND', 'Employer not found.');
  assertRegionScope(ctx, emp.regionId);

  var mprId = sanitizeText(payload.manpowerRequestId || '', 40);
  if (mprId) {
    var mpr = DB.findById('ManpowerRequests', 'manpowerRequestId', mprId);
    if (mpr) {
      DB.updateById('ManpowerRequests', 'manpowerRequestId', mprId, {
        status: 'Approved',
        reviewedBy: actor.userId,
        updatedAt: nowIso()
      });
    }
  }

  var cfg = DB.getConfigMap();
  var workerWage = payload.workerWage !== undefined ? requirePositiveNumber(payload, 'workerWage', 'Worker wage', false) : (Number(cfg.PILOT_WORKER_WAGE_INR) || 400);
  var ngoAlloc = payload.ngoAllocation !== undefined ? requirePositiveNumber(payload, 'ngoAllocation', 'NGO allocation', true) : (Number(cfg.PILOT_NGO_ALLOCATION_INR) || 150);
  var clientRate = payload.clientRate !== undefined ? requirePositiveNumber(payload, 'clientRate', 'Client rate', false) : (workerWage + ngoAlloc);

  var job = DB.insert('Jobs', {
    jobId: generateId('JOB'),
    manpowerRequestId: mprId,
    employerId: employerId,
    regionId: emp.regionId,
    cityId: emp.cityId,
    title: requireString(payload, 'title', 'Job title', 2, 120),
    description: requireString(payload, 'description', 'Job description', 5, 800),
    skillsRequired: sanitizeText(payload.skillsRequired || 'None required', 200),
    workLocation: requireString(payload, 'workLocation', 'Work location', 2, 200),
    workingHours: requireString(payload, 'workingHours', 'Working hours', 2, 100),
    durationDays: Math.max(1, parseInt(payload.durationDays, 10) || 1),
    workersNeeded: Math.max(1, parseInt(payload.workersNeeded, 10) || 1),
    workersAssigned: 0,
    clientRate: clientRate,
    workerWage: workerWage,
    ngoAllocation: ngoAlloc,
    currency: cfg.DEFAULT_CURRENCY || 'INR',
    safetyConditions: sanitizeText(payload.safetyConditions || 'Voluntary adult employment, safe workplace standards, transparent daily wage.', 300),
    status: 'Open',
    publishedBy: actor.userId,
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'JOB_PUBLISHED', 'Jobs', job.jobId, 'SUCCESS', job.title + ' @ ' + workerWage + ' ' + job.currency, emp.regionId, '');
  return { message: 'Employment opportunity published.', data: { job: job } };
}

function handleListJobs(ctx, payload) {
  var isPublic = !ctx.user;
  var res = DB.query('Jobs', function (j) {
    if (isPublic && j.status !== 'Open') return false;
    if (ctx.user && ctx.user.role === ROLES.EMPLOYER && j.employerId !== ctx.user.profileId) return false;
    if (ctx.user && ctx.user.role === ROLES.REGIONAL_ADMIN && j.regionId !== ctx.user.regionId) return false;
    if (payload && payload.regionId && j.regionId !== payload.regionId) return false;
    if (payload && payload.status && j.status !== payload.status) return false;
    return true;
  }, payload);

  if (isPublic) {
    res.items = res.items.map(function (j) {
      return {
        jobId: j.jobId,
        title: j.title,
        regionId: j.regionId,
        cityId: j.cityId,
        workingHours: j.workingHours,
        durationDays: j.durationDays,
        workersNeeded: j.workersNeeded,
        workerWage: j.workerWage,
        currency: j.currency,
        safetyConditions: j.safetyConditions,
        status: j.status
      };
    });
  }
  return { message: 'Jobs loaded.', data: res };
}

function handleApplyForJob(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.WORKER]);
  if (!actor.profileId) throw createAppError('VALIDATION_ERROR', 'Worker profile is required.');
  var jobId = requireString(payload, 'jobId', 'Job ID', 4, 40);
  var job = DB.findById('Jobs', 'jobId', jobId);
  if (!job || job.status !== 'Open') {
    throw createAppError('NOT_FOUND', 'This job opportunity is not open for applications.');
  }

  var dup = DB.findOne('Applications', function (a) {
    return a.jobId === jobId && a.workerId === actor.profileId && a.status !== 'Withdrawn';
  });
  if (dup) {
    throw createAppError('DUPLICATE_RECORD', 'You have already applied to this job (' + dup.applicationId + ').');
  }

  var app = DB.insert('Applications', {
    applicationId: generateId('APP'),
    jobId: jobId,
    workerId: actor.profileId,
    userId: actor.userId,
    employerId: job.employerId,
    regionId: job.regionId,
    coverNote: sanitizeText(payload.coverNote || '', 300),
    availabilityConfirmed: 'true',
    status: 'Applied',
    reviewedBy: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'JOB_APPLIED', 'Applications', app.applicationId, 'SUCCESS', 'Job ' + jobId, job.regionId, '');
  return { message: 'Application submitted successfully.', data: { application: app } };
}

function handleListApplications(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.WORKER, ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('Applications', function (a) {
    if (actor.role === ROLES.WORKER && a.workerId !== actor.profileId) return false;
    if (actor.role === ROLES.EMPLOYER && a.employerId !== actor.profileId) return false;
    if ((actor.role === ROLES.REGIONAL_ADMIN || actor.role === ROLES.NGO_ADMIN) && a.regionId !== actor.regionId) return false;
    if (payload.jobId && a.jobId !== payload.jobId) return false;
    return true;
  }, payload);
  return { message: 'Applications retrieved.', data: res };
}

function handleAssignWorker(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var applicationId = requireString(payload, 'applicationId', 'Application ID', 4, 40);
  var app = DB.findById('Applications', 'applicationId', applicationId);
  if (!app) throw createAppError('NOT_FOUND', 'Application not found.');

  if (actor.role === ROLES.EMPLOYER && app.employerId !== actor.profileId) {
    throw createAppError('FORBIDDEN', 'You can only assign workers for your own job postings.');
  }
  assertRegionScope(ctx, app.regionId);

  var job = DB.findById('Jobs', 'jobId', app.jobId);
  if (!job) throw createAppError('NOT_FOUND', 'Job not found.');

  var existingAsg = DB.findOne('Assignments', function (asg) {
    return asg.applicationId === applicationId && asg.status !== 'Cancelled';
  });
  if (existingAsg) {
    throw createAppError('DUPLICATE_RECORD', 'Assignment already exists for this application.');
  }

  var ngoId = sanitizeText(payload.ngoId || actor.ngoId || '', 40);
  var asg = DB.insert('Assignments', {
    assignmentId: generateId('ASG'),
    jobId: job.jobId,
    applicationId: applicationId,
    workerId: app.workerId,
    employerId: job.employerId,
    regionId: job.regionId,
    cityId: job.cityId,
    ngoId: ngoId,
    agreedWorkerWage: job.workerWage,
    agreedClientRate: job.clientRate,
    agreedNgoAllocation: job.ngoAllocation,
    startDate: sanitizeText(payload.startDate || nowIso().substring(0, 10), 20),
    endDate: sanitizeText(payload.endDate || '', 20),
    status: 'Assigned',
    completionVerifiedBy: '',
    completionVerifiedAt: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  DB.updateById('Applications', 'applicationId', applicationId, {
    status: 'Selected',
    reviewedBy: actor.userId,
    updatedAt: nowIso()
  });

  var newCount = (parseInt(job.workersAssigned, 10) || 0) + 1;
  DB.updateById('Jobs', 'jobId', job.jobId, {
    workersAssigned: newCount,
    status: newCount >= parseInt(job.workersNeeded, 10) ? 'Filled' : job.status,
    updatedAt: nowIso()
  });

  createNotification(
    app.userId, ROLES.WORKER, job.regionId,
    'New Work Assignment',
    'You were selected for "' + job.title + '" (Wage: ' + job.workerWage + ' ' + job.currency + '/shift). Voluntary acceptance applies.',
    'employment'
  );
  logAudit(ctx, 'WORKER_ASSIGNED', 'Assignments', asg.assignmentId, 'SUCCESS', 'Worker ' + app.workerId + ' -> Job ' + job.jobId, job.regionId, ngoId);
  return { message: 'Worker assigned to job.', data: { assignment: asg } };
}

function handleListAssignments(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.WORKER, ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('Assignments', function (a) {
    if (actor.role === ROLES.WORKER && a.workerId !== actor.profileId) return false;
    if (actor.role === ROLES.EMPLOYER && a.employerId !== actor.profileId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && a.regionId !== actor.regionId) return false;
    if (actor.role === ROLES.NGO_ADMIN && a.ngoId && a.ngoId !== actor.ngoId) return false;
    if (actor.role === ROLES.NGO_ADMIN && !a.ngoId && a.regionId !== actor.regionId) return false;
    return true;
  }, payload);
  return { message: 'Assignments retrieved.', data: res };
}

function handleLogAttendance(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var assignmentId = requireString(payload, 'assignmentId', 'Assignment ID', 4, 40);
  var asg = DB.findById('Assignments', 'assignmentId', assignmentId);
  if (!asg) throw createAppError('NOT_FOUND', 'Assignment not found.');

  if (actor.role === ROLES.WORKER && asg.workerId !== actor.profileId) {
    throw createAppError('FORBIDDEN', 'You can only log attendance for your own assignments.');
  }
  if (actor.role === ROLES.EMPLOYER && asg.employerId !== actor.profileId) {
    throw createAppError('FORBIDDEN', 'Unauthorized employer assignment.');
  }

  var hours = requirePositiveNumber(payload, 'hoursWorked', 'Hours worked', false);
  if (hours > 16) throw createAppError('VALIDATION_ERROR', 'Logged hours per shift cannot exceed 16 hours.');

  var att = DB.insert('Attendance', {
    attendanceId: generateId('ATT'),
    assignmentId: assignmentId,
    jobId: asg.jobId,
    workerId: asg.workerId,
    employerId: asg.employerId,
    regionId: asg.regionId,
    workDate: requireString(payload, 'workDate', 'Work date', 8, 20),
    hoursWorked: hours,
    workerNotes: sanitizeText(payload.workerNotes || '', 250),
    submittedBy: actor.userId,
    verificationStatus: 'Pending',
    verifiedBy: '',
    verifiedAt: '',
    createdAt: nowIso()
  });

  logAudit(ctx, 'ATTENDANCE_LOGGED', 'Attendance', att.attendanceId, 'SUCCESS', hours + ' hrs on ' + att.workDate, asg.regionId, asg.ngoId);
  return { message: 'Attendance submitted for verification.', data: { attendance: att } };
}

function handleVerifyCompletionAndCreatePayment(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.EMPLOYER, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN, ROLES.SUPER_ADMIN]);
  var assignmentId = requireString(payload, 'assignmentId', 'Assignment ID', 4, 40);
  var asg = DB.findById('Assignments', 'assignmentId', assignmentId);
  if (!asg) throw createAppError('NOT_FOUND', 'Assignment not found.');

  if (actor.role === ROLES.EMPLOYER && asg.employerId !== actor.profileId) {
    throw createAppError('FORBIDDEN', 'You can only verify your own assignments.');
  }
  assertRegionScope(ctx, asg.regionId);

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    // Prevent duplicate payment obligation for the same assignment
    var existingPayment = DB.findOne('Payments', function (p) {
      return p.assignmentId === assignmentId && p.status !== 'Refunded' && p.status !== 'Failed';
    });
    if (existingPayment) {
      throw createAppError('DUPLICATE_RECORD', 'A payment obligation already exists for assignment ' + assignmentId + ' (' + existingPayment.paymentId + ').');
    }

    // Mark any pending attendance rows for this assignment as Verified
    var attRows = DB.readAll('Attendance').filter(function (a) {
      return a.assignmentId === assignmentId && a.verificationStatus === 'Pending';
    });
    for (var i = 0; i < attRows.length; i++) {
      DB.updateById('Attendance', 'attendanceId', attRows[i].attendanceId, {
        verificationStatus: 'Verified',
        verifiedBy: actor.userId,
        verifiedAt: nowIso()
      });
    }

    DB.updateById('Assignments', 'assignmentId', assignmentId, {
      status: 'Completed',
      completionVerifiedBy: actor.userId,
      completionVerifiedAt: nowIso(),
      updatedAt: nowIso()
    });

    var cfg = DB.getConfigMap();
    var currency = cfg.DEFAULT_CURRENCY || 'INR';
    var clientAmt = Number(asg.agreedClientRate) || Number(cfg.PILOT_CLIENT_RATE_INR) || 550;
    var workerAmt = Number(asg.agreedWorkerWage) || Number(cfg.PILOT_WORKER_WAGE_INR) || 400;
    var ngoAmt = Number(asg.agreedNgoAllocation) || Number(cfg.PILOT_NGO_ALLOCATION_INR) || 150;

    var paymentId = generateId('PAY');
    var payment = DB.insert('Payments', {
      paymentId: paymentId,
      assignmentId: assignmentId,
      jobId: asg.jobId,
      workerId: asg.workerId,
      employerId: asg.employerId,
      ngoId: asg.ngoId || '',
      regionId: asg.regionId,
      clientAmount: clientAmt,
      workerAmount: workerAmt,
      ngoAllocationAmount: ngoAmt,
      currency: currency,
      status: 'Awaiting Verification',
      transactionReference: sanitizeText(payload.transactionReference || '', 120),
      paymentChannel: sanitizeText(payload.paymentChannel || 'Manual Pilot Verification', 80),
      verifiedBy: '',
      verifiedAt: '',
      notes: sanitizeText(payload.notes || 'Work completion verified; obligation created.', 300),
      createdAt: nowIso(),
      updatedAt: nowIso()
    });

    // Append immutable ledger entry
    DB.insert('PaymentLedger', {
      ledgerId: generateId('LDG'),
      paymentId: paymentId,
      entryType: 'OBLIGATION_CREATED',
      previousStatus: 'None',
      newStatus: 'Awaiting Verification',
      clientAmount: clientAmt,
      workerAmount: workerAmt,
      ngoAllocationAmount: ngoAmt,
      currency: currency,
      transactionReference: payment.transactionReference,
      actorUserId: actor.userId,
      actorRole: actor.role,
      notes: payment.notes,
      createdAt: nowIso()
    });

    logAudit(ctx, 'WORK_COMPLETED_PAYMENT_CREATED', 'Payments', paymentId, 'SUCCESS', 'Assignment ' + assignmentId, asg.regionId, asg.ngoId);
    return {
      message: 'Work completion verified and payment obligation recorded.',
      data: { payment: payment }
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 12. FINANCIAL & PAYMENT LEDGER MODULE (APPEND-ONLY LEDGER)
// ============================================================================

function handleListPayments(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('Payments', function (p) {
    if (actor.role === ROLES.WORKER && p.workerId !== actor.profileId) return false;
    if (actor.role === ROLES.EMPLOYER && p.employerId !== actor.profileId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && p.regionId !== actor.regionId) return false;
    if (actor.role === ROLES.NGO_ADMIN && p.ngoId && p.ngoId !== actor.ngoId) return false;
    if (actor.role === ROLES.NGO_ADMIN && !p.ngoId && p.regionId !== actor.regionId) return false;
    if (payload.status && p.status !== payload.status) return false;
    return true;
  }, payload);
  return { message: 'Payments retrieved.', data: res };
}

function handleUpdatePaymentStatus(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var paymentId = requireString(payload, 'paymentId', 'Payment ID', 4, 40);
  var nextStatus = requireEnum(payload.status, PAYMENT_STATUSES, 'payment status');

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var payment = DB.findById('Payments', 'paymentId', paymentId);
    if (!payment) throw createAppError('NOT_FOUND', 'Payment record not found.');

    if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, payment.regionId);
    if (actor.role === ROLES.NGO_ADMIN) assertNgoScope(ctx, payment.ngoId || actor.ngoId, payment.regionId);

    var txRef = sanitizeText(payload.transactionReference || payment.transactionReference, 120);
    if (nextStatus === 'Paid' && !txRef) {
      throw createAppError('VALIDATION_ERROR', 'A transaction reference is required before marking a payment as Paid.');
    }

    var updates = {
      status: nextStatus,
      transactionReference: txRef,
      notes: sanitizeText(payload.notes || payment.notes, 300),
      updatedAt: nowIso()
    };
    if (nextStatus === 'Approved' || nextStatus === 'Paid') {
      updates.verifiedBy = actor.userId;
      updates.verifiedAt = nowIso();
    }

    var updated = DB.updateById('Payments', 'paymentId', paymentId, updates);

    // Strictly append-only ledger entry
    DB.insert('PaymentLedger', {
      ledgerId: generateId('LDG'),
      paymentId: paymentId,
      entryType: nextStatus === 'Paid' ? 'MANUAL_VERIFIED_SETTLEMENT' : 'STATUS_TRANSITION',
      previousStatus: payment.status,
      newStatus: nextStatus,
      clientAmount: payment.clientAmount,
      workerAmount: payment.workerAmount,
      ngoAllocationAmount: payment.ngoAllocationAmount,
      currency: payment.currency,
      transactionReference: txRef,
      actorUserId: actor.userId,
      actorRole: actor.role,
      notes: sanitizeText(payload.notes || 'Status updated via authorized verification', 300),
      createdAt: nowIso()
    });

    logAudit(ctx, 'PAYMENT_STATUS_UPDATED', 'Payments', paymentId, 'SUCCESS', payment.status + ' -> ' + nextStatus, payment.regionId, payment.ngoId);
    return { message: 'Payment status updated to ' + nextStatus + '.', data: { payment: updated } };
  } finally {
    lock.releaseLock();
  }
}

function handleListPaymentLedger(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var paymentIdsAllowed = null;
  if (actor.role !== ROLES.SUPER_ADMIN) {
    paymentIdsAllowed = {};
    var scopedPayments = DB.readAll('Payments').filter(function (p) {
      if (actor.role === ROLES.REGIONAL_ADMIN) return p.regionId === actor.regionId;
      return p.ngoId === actor.ngoId || (!p.ngoId && p.regionId === actor.regionId);
    });
    for (var i = 0; i < scopedPayments.length; i++) {
      paymentIdsAllowed[scopedPayments[i].paymentId] = true;
    }
  }

  var res = DB.query('PaymentLedger', function (entry) {
    if (paymentIdsAllowed && !paymentIdsAllowed[entry.paymentId]) return false;
    if (payload.paymentId && entry.paymentId !== payload.paymentId) return false;
    return true;
  }, payload);

  return { message: 'Payment ledger retrieved.', data: res };
}

// ============================================================================
// 13. DONATIONS & VOLUNTEERS MODULE
// ============================================================================

function handleCreateDonation(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.DONOR, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var amount = requirePositiveNumber(payload, 'amount', 'Donation amount', false);
  var regionId = requireString(payload, 'regionId', 'Region', 2, 40);
  var purpose = requireString(payload, 'purpose', 'Donation purpose', 3, 160);
  var paymentRef = requireString(payload, 'paymentReference', 'Payment reference', 3, 120);
  var cfg = DB.getConfigMap();

  var donation = DB.insert('Donations', {
    donationId: generateId('DON'),
    donorUserId: actor.userId,
    donorName: sanitizeText(payload.donorName || actor.fullName, 120),
    donorEmail: actor.email,
    ngoId: sanitizeText(payload.ngoId || '', 40),
    regionId: regionId,
    purpose: purpose,
    amount: amount,
    currency: cfg.DEFAULT_CURRENCY || 'INR',
    paymentReference: paymentRef,
    verificationStatus: 'Pending Verification',
    verifiedBy: '',
    verifiedAt: '',
    notes: sanitizeText(payload.notes || '', 300),
    createdAt: nowIso()
  });

  logAudit(ctx, 'DONATION_RECORDED', 'Donations', donation.donationId, 'SUCCESS', amount + ' ' + donation.currency, regionId, donation.ngoId);
  return { message: 'Donation record submitted for verification.', data: { donation: donation } };
}

function handleVerifyDonation(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var donationId = requireString(payload, 'donationId', 'Donation ID', 4, 40);
  var status = requireEnum(payload.verificationStatus, ['Verified', 'Rejected', 'Pending Verification'], 'verificationStatus');

  var donation = DB.findById('Donations', 'donationId', donationId);
  if (!donation) throw createAppError('NOT_FOUND', 'Donation not found.');
  if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, donation.regionId);
  if (actor.role === ROLES.NGO_ADMIN && donation.ngoId) assertNgoScope(ctx, donation.ngoId, donation.regionId);

  var updated = DB.updateById('Donations', 'donationId', donationId, {
    verificationStatus: status,
    verifiedBy: actor.userId,
    verifiedAt: nowIso(),
    notes: sanitizeText(payload.notes || donation.notes, 300)
  });

  logAudit(ctx, 'DONATION_VERIFIED', 'Donations', donationId, 'SUCCESS', status, donation.regionId, donation.ngoId);
  return { message: 'Donation status updated.', data: { donation: updated } };
}

function handleListDonations(ctx, payload) {
  if (!ctx.user) {
    // Public aggregated transparency summary (zero donor PII!)
    var verified = DB.readAll('Donations').filter(function (d) { return d.verificationStatus === 'Verified'; });
    var totalVerified = verified.reduce(function (sum, d) { return sum + (Number(d.amount) || 0); }, 0);
    return {
      message: 'Public donation summary loaded.',
      data: {
        verifiedCount: verified.length,
        totalVerifiedAmount: Math.round(totalVerified * 100) / 100,
        currency: 'INR'
      }
    };
  }
  var actor = ctx.user;
  var res = DB.query('Donations', function (d) {
    if (actor.role === ROLES.DONOR && d.donorUserId !== actor.userId) return false;
    if (actor.role === ROLES.REGIONAL_ADMIN && d.regionId !== actor.regionId) return false;
    if (actor.role === ROLES.NGO_ADMIN && d.ngoId !== actor.ngoId && d.regionId !== actor.regionId) return false;
    return true;
  }, payload);
  return { message: 'Donations loaded.', data: res };
}

function handleCreateVolunteerActivity(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var ngoId = actor.ngoId || requireString(payload, 'ngoId', 'NGO ID', 3, 40);
  var ngo = DB.findById('NGOs', 'ngoId', ngoId);
  if (!ngo) throw createAppError('NOT_FOUND', 'NGO not found.');
  assertNgoScope(ctx, ngoId, ngo.regionId);

  var act = DB.insert('VolunteerActivities', {
    activityId: generateId('VACT'),
    title: requireString(payload, 'title', 'Activity title', 3, 140),
    description: requireString(payload, 'description', 'Description', 5, 500),
    ngoId: ngoId,
    regionId: ngo.regionId,
    cityId: ngo.cityId,
    activityDate: requireString(payload, 'activityDate', 'Activity date', 8, 30),
    hoursPlanned: requirePositiveNumber(payload, 'hoursPlanned', 'Planned hours', false),
    volunteerId: '',
    userId: '',
    participationStatus: 'Open',
    hoursLogged: 0,
    verifiedBy: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'VOLUNTEER_ACTIVITY_CREATED', 'VolunteerActivities', act.activityId, 'SUCCESS', act.title, ngo.regionId, ngoId);
  return { message: 'Volunteer activity created.', data: { activity: act } };
}

function handleJoinVolunteerActivity(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.VOLUNTEER]);
  var activityId = requireString(payload, 'activityId', 'Activity ID', 4, 40);
  var template = DB.findById('VolunteerActivities', 'activityId', activityId);
  if (!template) throw createAppError('NOT_FOUND', 'Volunteer activity not found.');

  var dup = DB.findOne('VolunteerActivities', function (a) {
    return a.title === template.title && a.activityDate === template.activityDate && a.userId === actor.userId;
  });
  if (dup) throw createAppError('DUPLICATE_RECORD', 'You have already joined this volunteer activity.');

  var participation = DB.insert('VolunteerActivities', {
    activityId: generateId('VACT'),
    title: template.title,
    description: template.description,
    ngoId: template.ngoId,
    regionId: template.regionId,
    cityId: template.cityId,
    activityDate: template.activityDate,
    hoursPlanned: template.hoursPlanned,
    volunteerId: actor.profileId,
    userId: actor.userId,
    participationStatus: 'Registered',
    hoursLogged: 0,
    verifiedBy: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

  logAudit(ctx, 'VOLUNTEER_JOINED', 'VolunteerActivities', participation.activityId, 'SUCCESS', template.title, template.regionId, template.ngoId);
  return { message: 'Joined volunteer activity successfully.', data: { participation: participation } };
}

function handleListVolunteerActivities(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.VOLUNTEER, ROLES.NGO_STAFF, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
  var res = DB.query('VolunteerActivities', function (a) {
    if (actor.role === ROLES.VOLUNTEER) {
      return a.participationStatus === 'Open' || a.userId === actor.userId;
    }
    if (actor.role === ROLES.REGIONAL_ADMIN && a.regionId !== actor.regionId) return false;
    if ((actor.role === ROLES.NGO_ADMIN || actor.role === ROLES.NGO_STAFF) && a.ngoId !== actor.ngoId) return false;
    return true;
  }, payload);
  return { message: 'Volunteer activities retrieved.', data: res };
}

// ============================================================================
// 14. SUPPORT TICKETS, NOTIFICATIONS, AUDIT LOGS & REPORTING
// ============================================================================

function handleCreateTicket(ctx, payload) {
  var actor = requireAuth(ctx);
  var targetNgoId = sanitizeText(payload.ngoId || actor.ngoId || '', 40);
  var ticket = DB.insert('SupportTickets', {
    ticketId: generateId('TKT'),
    userId: actor.userId,
    userRole: actor.role,
    regionId: actor.regionId || '',
    ngoId: targetNgoId,
    category: requireString(payload, 'category', 'Category', 2, 60),
    subject: requireString(payload, 'subject', 'Subject', 3, 140),
    description: requireString(payload, 'description', 'Description', 5, 800),
    priority: requireEnum(payload.priority || 'Normal', ['Low', 'Normal', 'High', 'Urgent'], 'priority'),
    status: 'Open',
    assignedTo: '',
    resolutionNotes: '',
    createdAt: nowIso(),
    updatedAt: nowIso()
  });
  logAudit(ctx, 'TICKET_CREATED', 'SupportTickets', ticket.ticketId, 'SUCCESS', ticket.subject, actor.regionId, actor.ngoId);
  return { message: 'Support ticket submitted.', data: { ticket: ticket } };
}

function handleListTickets(ctx, payload) {
  var actor = requireAuth(ctx);
  var res = DB.query('SupportTickets', function (t) {
    if (actor.role === ROLES.SUPER_ADMIN) return true;
    if (actor.role === ROLES.REGIONAL_ADMIN) return t.regionId === actor.regionId;
    if (actor.role === ROLES.NGO_ADMIN) return t.ngoId === actor.ngoId || t.userId === actor.userId;
    return t.userId === actor.userId;
  }, payload);
  return { message: 'Support tickets loaded.', data: res };
}

function handleResolveTicket(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var ticketId = requireString(payload, 'ticketId', 'Ticket ID', 4, 40);
  var ticket = DB.findById('SupportTickets', 'ticketId', ticketId);
  if (!ticket) throw createAppError('NOT_FOUND', 'Ticket not found.');
  if (actor.role === ROLES.REGIONAL_ADMIN) assertRegionScope(ctx, ticket.regionId);
  if (actor.role === ROLES.NGO_ADMIN) assertNgoScope(ctx, ticket.ngoId, ticket.regionId);

  var status = requireEnum(payload.status || 'Resolved', ['In Progress', 'Resolved', 'Closed'], 'status');
  var updated = DB.updateById('SupportTickets', 'ticketId', ticketId, {
    status: status,
    assignedTo: actor.userId,
    resolutionNotes: requireString(payload, 'resolutionNotes', 'Resolution notes', 3, 500),
    updatedAt: nowIso()
  });
  logAudit(ctx, 'TICKET_UPDATED', 'SupportTickets', ticketId, 'SUCCESS', status, ticket.regionId, ticket.ngoId);
  return { message: 'Ticket updated.', data: { ticket: updated } };
}

function handleListNotifications(ctx, payload) {
  var actor = requireAuth(ctx);
  var res = DB.query('Notifications', function (n) {
    return n.userId === actor.userId;
  }, payload);
  return { message: 'Notifications retrieved.', data: res };
}

function handleMarkNotificationRead(ctx, payload) {
  var actor = requireAuth(ctx);
  var notificationId = requireString(payload, 'notificationId', 'Notification ID', 4, 40);
  var n = DB.findById('Notifications', 'notificationId', notificationId);
  if (!n || n.userId !== actor.userId) throw createAppError('NOT_FOUND', 'Notification not found.');
  var updated = DB.updateById('Notifications', 'notificationId', notificationId, {
    isRead: 'true',
    readAt: nowIso()
  });
  return { message: 'Notification marked as read.', data: { notification: updated } };
}

function handleListAuditLogs(ctx, payload) {
  var actor = requireAuth(ctx, [ROLES.SUPER_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.NGO_ADMIN]);
  var res = DB.query('AuditLogs', function (a) {
    if (actor.role === ROLES.REGIONAL_ADMIN && a.regionId !== actor.regionId) return false;
    if (actor.role === ROLES.NGO_ADMIN && a.ngoId !== actor.ngoId) return false;
    if (payload.actionFilter && String(a.action).indexOf(payload.actionFilter) === -1) return false;
    return true;
  }, payload);
  return { message: 'Audit logs retrieved.', data: res };
}

function handleGetDashboardReport(ctx) {
  var actor = requireAuth(ctx);
  var role = actor.role;

  var users = applyScopeFilter(ctx, DB.readAll('Users'));
  var foodRequests = applyScopeFilter(ctx, DB.readAll('FoodRequests'));
  var distributions = applyScopeFilter(ctx, DB.readAll('FoodDistribution'));
  var jobs = applyScopeFilter(ctx, DB.readAll('Jobs'));
  var manpower = applyScopeFilter(ctx, DB.readAll('ManpowerRequests'));
  var applications = applyScopeFilter(ctx, DB.readAll('Applications'));
  var assignments = applyScopeFilter(ctx, DB.readAll('Assignments'));
  var payments = applyScopeFilter(ctx, DB.readAll('Payments'));
  var donations = applyScopeFilter(ctx, DB.readAll('Donations'));
  var ngos = applyScopeFilter(ctx, DB.readAll('NGOs'));
  var volunteers = applyScopeFilter(ctx, DB.readAll('Volunteers'));

  if (role === ROLES.WORKER) {
    var myApps = applications.filter(function (a) { return a.workerId === actor.profileId; });
    var myAsgs = assignments.filter(function (a) { return a.workerId === actor.profileId; });
    var myPays = payments.filter(function (p) { return p.workerId === actor.profileId; });
    return {
      message: 'Worker dashboard metrics loaded.',
      data: {
        role: role,
        metrics: {
          openJobs: jobs.filter(function (j) { return j.status === 'Open'; }).length,
          myApplications: myApps.length,
          activeAssignments: myAsgs.filter(function (a) { return a.status === 'Assigned'; }).length,
          completedAssignments: myAsgs.filter(function (a) { return a.status === 'Completed'; }).length,
          totalPaymentsCount: myPays.length,
          paidAmount: myPays.filter(function (p) { return p.status === 'Paid'; }).reduce(function (s, p) { return s + Number(p.workerAmount || 0); }, 0)
        }
      }
    };
  }

  if (role === ROLES.BENEFICIARY) {
    var myReqs = foodRequests.filter(function (r) { return r.beneficiaryId === actor.profileId; });
    var myDists = distributions.filter(function (d) { return d.beneficiaryId === actor.profileId; });
    return {
      message: 'Beneficiary dashboard metrics loaded.',
      data: {
        role: role,
        metrics: {
          totalRequests: myReqs.length,
          pendingRequests: myReqs.filter(function (r) { return ['Submitted', 'Under Review', 'Verified', 'Approved', 'Allocated'].indexOf(r.status) !== -1; }).length,
          completedDistributions: myDists.length
        }
      }
    };
  }

  if (role === ROLES.EMPLOYER) {
    var empMpr = manpower.filter(function (m) { return m.employerId === actor.profileId; });
    var empJobs = jobs.filter(function (j) { return j.employerId === actor.profileId; });
    var empApps = applications.filter(function (a) { return a.employerId === actor.profileId; });
    var empAsgs = assignments.filter(function (a) { return a.employerId === actor.profileId; });
    var empPays = payments.filter(function (p) { return p.employerId === actor.profileId; });
    return {
      message: 'Employer dashboard metrics loaded.',
      data: {
        role: role,
        metrics: {
          manpowerRequests: empMpr.length,
          openJobs: empJobs.filter(function (j) { return j.status === 'Open'; }).length,
          applicants: empApps.length,
          activeAssignments: empAsgs.filter(function (a) { return a.status === 'Assigned'; }).length,
          completedAssignments: empAsgs.filter(function (a) { return a.status === 'Completed'; }).length,
          pendingPayments: empPays.filter(function (p) { return p.status !== 'Paid'; }).length
        }
      }
    };
  }

  if (role === ROLES.DONOR) {
    var myDon = donations.filter(function (d) { return d.donorUserId === actor.userId; });
    return {
      message: 'Donor dashboard metrics loaded.',
      data: {
        role: role,
        metrics: {
          myDonationsCount: myDon.length,
          myVerifiedAmount: myDon.filter(function (d) { return d.verificationStatus === 'Verified'; }).reduce(function (s, d) { return s + Number(d.amount || 0); }, 0),
          platformVerifiedDonations: donations.filter(function (d) { return d.verificationStatus === 'Verified'; }).reduce(function (s, d) { return s + Number(d.amount || 0); }, 0)
        }
      }
    };
  }

  if (role === ROLES.VOLUNTEER) {
    var acts = DB.readAll('VolunteerActivities');
    return {
      message: 'Volunteer dashboard metrics loaded.',
      data: {
        role: role,
        metrics: {
          availableActivities: acts.filter(function (a) { return a.participationStatus === 'Open'; }).length,
          myParticipations: acts.filter(function (a) { return a.userId === actor.userId; }).length
        }
      }
    };
  }

  // Super Admin, Regional Admin, NGO Admin, NGO Staff
  var verifiedDonationsAmt = donations.filter(function (d) { return d.verificationStatus === 'Verified'; })
    .reduce(function (s, d) { return s + Number(d.amount || 0); }, 0);
  var pendingPayCount = payments.filter(function (p) { return ['Pending', 'Awaiting Verification', 'Approved', 'Processing'].indexOf(p.status) !== -1; }).length;

  return {
    message: 'Administrative dashboard metrics loaded.',
    data: {
      role: role,
      metrics: {
        registeredUsers: users.length,
        activeWorkers: users.filter(function (u) { return u.role === ROLES.WORKER && u.status === 'Active'; }).length,
        registeredEmployers: users.filter(function (u) { return u.role === ROLES.EMPLOYER; }).length,
        partnerNgos: ngos.length,
        foodRequests: foodRequests.length,
        completedDistributions: distributions.length,
        openJobs: jobs.filter(function (j) { return j.status === 'Open'; }).length,
        manpowerRequests: manpower.length,
        completedAssignments: assignments.filter(function (a) { return a.status === 'Completed'; }).length,
        pendingPayments: pendingPayCount,
        verifiedDonationsAmount: Math.round(verifiedDonationsAmt * 100) / 100,
        volunteersCount: volunteers.length
      }
    }
  };
}

function handleGetPublicOverview() {
  // Strictly non-PII aggregated counts only
  var regions = DB.readAll('Regions').filter(function (r) { return r.status === 'Active'; });
  var openJobs = DB.readAll('Jobs').filter(function (j) { return j.status === 'Open'; });
  var distributions = DB.readAll('FoodDistribution');
  var ngos = DB.readAll('NGOs').filter(function (n) { return n.status === 'Active'; });
  var adminCount = DB.readAll('Users').filter(function (u) { return u.role === ROLES.SUPER_ADMIN && u.status === 'Active'; }).length;

  return {
    message: 'Public overview loaded.',
    data: {
      appName: F2W_CONSTANTS.APP_NAME,
      apiVersion: F2W_CONSTANTS.API_VERSION,
      requiresAdminBootstrap: adminCount === 0,
      activeRegions: regions.length,
      partnerNgos: ngos.length,
      openJobs: openJobs.length,
      completedDistributions: distributions.length
    }
  };
}

// ============================================================================
// 15. API ROUTER & WEB APP ENTRYPOINTS (doGet / doPost / HTML Service)
// ============================================================================

function handleApiRequest(rawReq) {
  DB.clearRequestCache();
  var req = rawReq || {};
  var action = sanitizeText(req.action || '', 80);
  var requestId = sanitizeText(req.requestId || generateId('REQ'), 80);
  var payload = req.payload && typeof req.payload === 'object' ? req.payload : {};

  try {
    if (!action) {
      throw createAppError('BAD_REQUEST', 'API action is required.');
    }

    // Ensure Google Sheets database exists and is healthy
    DB.ensureInitialized();

    // Check idempotency cache for mutating requests
    var isIdempotentAction = [
      'food.request.create', 'food.distribution.record',
      'job.apply', 'payment.verifyCompletion', 'payment.updateStatus', 'donation.create'
    ].indexOf(action) !== -1;

    if (isIdempotentAction && req.requestId) {
      var cached = checkIdempotency(req.requestId, action);
      if (cached) return cached;
    }

    var authResult = req.authToken ? authenticateToken(req.authToken) : null;
    var ctx = {
      action: action,
      requestId: requestId,
      user: authResult ? authResult.user : null,
      session: authResult ? authResult.session : null,
      userAgent: sanitizeText(req.userAgent || '', 200)
    };

    var result;
    switch (action) {
      // System & Public
      case 'system.health':
        result = { message: 'Food2Work API is operational.', data: DB.verifyHealth() };
        break;
      case 'system.init':
        requireAuth(ctx, [ROLES.SUPER_ADMIN]);
        result = { message: 'Database initialization verified.', data: DB.initializeDatabase(true) };
        break;
      case 'public.overview':
        result = handleGetPublicOverview();
        break;
      case 'regions.list':
        result = handleListRegions();
        break;
      case 'jobs.listPublic':
        result = handleListJobs({ user: null }, payload);
        break;
      case 'ngos.listPublic':
        result = handleListNgos({ user: null }, payload);
        break;
      case 'donations.publicSummary':
        result = handleListDonations({ user: null }, payload);
        break;

      // Authentication & Accounts
      case 'auth.bootstrapAdmin':
        result = handleBootstrapAdmin(ctx, payload);
        break;
      case 'auth.register':
        result = handleRegister(ctx, payload);
        break;
      case 'auth.login':
        result = handleLogin(ctx, payload);
        break;
      case 'auth.logout':
        result = handleLogout(ctx);
        break;
      case 'auth.me':
        requireAuth(ctx);
        result = { message: 'Session valid.', data: { user: sanitizeUserForClient(ctx.user) } };
        break;
      case 'auth.requestReset':
        result = handleRequestPasswordReset(ctx, payload);
        break;
      case 'auth.confirmReset':
        result = handleConfirmPasswordReset(ctx, payload);
        break;

      // Users, NGOs & Config
      case 'users.list':
        result = handleListUsers(ctx, payload);
        break;
      case 'users.createPrivileged':
        result = handleAdminCreateUser(ctx, payload);
        break;
      case 'users.updateStatus':
        result = handleAdminUpdateUserStatus(ctx, payload);
        break;
      case 'ngos.create':
        result = handleCreateNgo(ctx, payload);
        break;
      case 'ngos.list':
        requireAuth(ctx);
        result = handleListNgos(ctx, payload);
        break;
      case 'config.get':
        result = handleGetConfig(ctx);
        break;
      case 'config.update':
        result = handleUpdateConfig(ctx, payload);
        break;

      // Food Assistance Module
      case 'food.request.create':
        result = handleCreateFoodRequest(ctx, payload);
        break;
      case 'food.request.list':
        result = handleListFoodRequests(ctx, payload);
        break;
      case 'food.request.updateStatus':
        result = handleUpdateFoodRequestStatus(ctx, payload);
        break;
      case 'food.inventory.add':
        result = handleAddInventory(ctx, payload);
        break;
      case 'food.inventory.list':
        result = handleListInventory(ctx, payload);
        break;
      case 'food.distribution.record':
        result = handleRecordDistribution(ctx, payload);
        break;
      case 'food.distribution.list':
        result = handleListDistributions(ctx, payload);
        break;

      // Employment & Manpower Module
      case 'manpower.create':
        result = handleCreateManpowerRequest(ctx, payload);
        break;
      case 'manpower.list':
        result = handleListManpowerRequests(ctx, payload);
        break;
      case 'jobs.publish':
        result = handlePublishJob(ctx, payload);
        break;
      case 'jobs.list':
        requireAuth(ctx);
        result = handleListJobs(ctx, payload);
        break;
      case 'jobs.apply':
        result = handleApplyForJob(ctx, payload);
        break;
      case 'applications.list':
        result = handleListApplications(ctx, payload);
        break;
      case 'assignments.create':
        result = handleAssignWorker(ctx, payload);
        break;
      case 'assignments.list':
        result = handleListAssignments(ctx, payload);
        break;
      case 'attendance.log':
        result = handleLogAttendance(ctx, payload);
        break;
      case 'attendance.list':
        requireAuth(ctx, [ROLES.WORKER, ROLES.EMPLOYER, ROLES.NGO_ADMIN, ROLES.REGIONAL_ADMIN, ROLES.SUPER_ADMIN]);
        result = {
          message: 'Attendance loaded.',
          data: DB.query('Attendance', function (a) {
            if (ctx.user.role === ROLES.WORKER && a.workerId !== ctx.user.profileId) return false;
            if (ctx.user.role === ROLES.EMPLOYER && a.employerId !== ctx.user.profileId) return false;
            if (ctx.user.role === ROLES.REGIONAL_ADMIN && a.regionId !== ctx.user.regionId) return false;
            return true;
          }, payload)
        };
        break;

      // Financial & Payment Ledger Module
      case 'payment.verifyCompletion':
        result = handleVerifyCompletionAndCreatePayment(ctx, payload);
        break;
      case 'payments.list':
        result = handleListPayments(ctx, payload);
        break;
      case 'payment.updateStatus':
        result = handleUpdatePaymentStatus(ctx, payload);
        break;
      case 'payment.ledger':
        result = handleListPaymentLedger(ctx, payload);
        break;

      // Donations & Volunteers
      case 'donation.create':
        result = handleCreateDonation(ctx, payload);
        break;
      case 'donation.verify':
        result = handleVerifyDonation(ctx, payload);
        break;
      case 'donations.list':
        requireAuth(ctx);
        result = handleListDonations(ctx, payload);
        break;
      case 'volunteer.activity.create':
        result = handleCreateVolunteerActivity(ctx, payload);
        break;
      case 'volunteer.activity.join':
        result = handleJoinVolunteerActivity(ctx, payload);
        break;
      case 'volunteer.activity.list':
        result = handleListVolunteerActivities(ctx, payload);
        break;

      // Notifications, Support, Audit & Reporting
      case 'notifications.list':
        result = handleListNotifications(ctx, payload);
        break;
      case 'notifications.markRead':
        result = handleMarkNotificationRead(ctx, payload);
        break;
      case 'tickets.create':
        result = handleCreateTicket(ctx, payload);
        break;
      case 'tickets.list':
        result = handleListTickets(ctx, payload);
        break;
      case 'tickets.resolve':
        result = handleResolveTicket(ctx, payload);
        break;
      case 'audit.list':
        result = handleListAuditLogs(ctx, payload);
        break;
      case 'reports.dashboard':
        result = handleGetDashboardReport(ctx);
        break;

      default:
        throw createAppError('NOT_FOUND', 'Unknown API action: ' + action);
    }

    var response = {
      success: true,
      message: result.message || 'OK',
      data: result.data || {},
      requestId: requestId,
      apiVersion: F2W_CONSTANTS.API_VERSION
    };

    if (isIdempotentAction && req.requestId) {
      storeIdempotency(req.requestId, action, response);
    }
    return response;
  } catch (err) {
    var errorCode = err.errorCode || 'INTERNAL_ERROR';
    var publicMsg = errorCode === 'INTERNAL_ERROR'
      ? 'Unable to process your request at this time.'
      : err.message;
    if (errorCode === 'INTERNAL_ERROR') {
      logSystem('ERROR', action || 'handleApiRequest', err.message, requestId);
    }
    return {
      success: false,
      message: publicMsg,
      errorCode: errorCode,
      requestId: requestId,
      apiVersion: F2W_CONSTANTS.API_VERSION
    };
  }
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  if (!params.action) {
    return HtmlService.createTemplateFromFile('index')
      .evaluate()
      .setTitle('Food2Work — Apps Script Backend Console')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
  }

  var resp = handleApiRequest({
    action: params.action,
    requestId: params.requestId || '',
    authToken: params.authToken || '',
    payload: safeJsonParse(params.payload, {})
  });

  var jsonText = JSON.stringify(resp);
  if (params.callback && /^[a-zA-Z0-9_.]+$/.test(params.callback)) {
    return ContentService.createTextOutput(params.callback + '(' + jsonText + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(jsonText)
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
  var parsed = safeJsonParse(rawBody, null);
  if (!parsed) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: 'Invalid JSON request body.',
      errorCode: 'BAD_REQUEST'
    })).setMimeType(ContentService.MimeType.JSON);
  }
  var resp = handleApiRequest(parsed);
  return ContentService.createTextOutput(JSON.stringify(resp))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// 16. APPS SCRIPT HTML SERVICE HELPERS (INTERNAL CONSOLE ONLY)
// ============================================================================

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function initializeFood2Work() {
  return DB.initializeDatabase(true);
}

function getBackendStatus() {
  var health = DB.verifyHealth();
  var overview = health.initialized ? handleGetPublicOverview().data : null;
  var execUrl = '';
  try {
    execUrl = ScriptApp.getService().getUrl() || '';
  } catch (e) {
    execUrl = '';
  }
  return {
    health: health,
    overview: overview,
    execUrl: execUrl,
    schemaSheets: Object.keys(SCHEMA_DEFINITION)
  };
}

function executeDiagnosticApi(requestObj) {
  return handleApiRequest(requestObj);
}
