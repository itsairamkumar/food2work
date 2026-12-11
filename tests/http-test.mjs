import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(process.cwd());

function createGasRuntime() {
  const scriptProps = new Map();
  const scriptCache = new Map();
  const spreadsheets = new Map();
  let ssCounter = 0;

  class MockRange {
    constructor(sheet, row, col, numRows, numCols) {
      this.sheet = sheet; this.row = row; this.col = col; this.numRows = numRows; this.numCols = numCols;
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
        for (let c = 0; c < values[r].length; c++) this.sheet._rows[idx][this.col - 1 + c] = values[r][c];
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
    constructor(name) { this._name = name; this._rows = []; }
    getName() { return this._name; }
    getLastRow() { return this._rows.length; }
    getLastColumn() { let m = 0; for (const r of this._rows) m = Math.max(m, r.length); return m; }
    getRange(row, col, numRows = 1, numCols = 1) { return new MockRange(this, row, col, numRows, numCols); }
    getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
    setFrozenRows() {}
  }

  class MockSpreadsheet {
    constructor(id, title) { this._id = id; this._title = title; this._sheets = [new MockSheet('Sheet1')]; }
    getId() { return this._id; }
    getUrl() { return `https://docs.google.com/spreadsheets/d/${this._id}/edit`; }
    getSheets() { return this._sheets.slice(); }
    getSheetByName(name) { return this._sheets.find((s) => s.getName() === name) || null; }
    insertSheet(name) { const s = new MockSheet(name); this._sheets.push(s); return s; }
    deleteSheet(sheet) { const i = this._sheets.indexOf(sheet); if (i !== -1) this._sheets.splice(i, 1); }
  }

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN,
    Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => scriptProps.get(k) ?? null, setProperty: (k, v) => scriptProps.set(k, String(v)) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => scriptCache.get(k)?.val ?? null, put: (k, v) => scriptCache.set(k, { val: String(v) }), remove: (k) => scriptCache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: {
      create: (title) => { ssCounter += 1; const ss = new MockSpreadsheet(`SS-${ssCounter}`, title); spreadsheets.set(ss.getId(), ss); return ss; },
      openById: (id) => spreadsheets.get(id),
      newDataValidation: () => ({ requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }) }) })
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_a, input) => Array.from(crypto.createHash('sha256').update(String(input), 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b))
    },
    ContentService: {
      MimeType: { JSON: 'application/json', JAVASCRIPT: 'application/javascript' },
      createTextOutput: (t) => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } })
    },
    HtmlService: { XFrameOptionsMode: { DEFAULT: 'DEFAULT' }, createTemplateFromFile: () => ({ evaluate: () => ({ setTitle() { return this; }, setXFrameOptionsMode() { return this; } }) }) }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
  return sandbox;
}

async function runHttpIntegration() {
  const sandbox = createGasRuntime();
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.webmanifest': 'application/manifest+json',
    '.xml': 'application/xml', '.txt': 'text/plain'
  };
  const echoPayloads = new Map();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/exec' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const out = sandbox.doPost({ postData: { contents: body } }).getContent();
        const id = crypto.randomUUID();
        echoPayloads.set(id, out);
        res.writeHead(302, { Location: `/echo?id=${id}`, 'Access-Control-Allow-Origin': '*' });
        res.end();
      });
      return;
    }
    if (url.pathname === '/echo') {
      const payload = echoPayloads.get(url.searchParams.get('id')) || '{}';
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(payload);
      return;
    }
    let filePath = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
    if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const route of ['/', '/docs/about.html', '/docs/food-assistance.html', '/docs/employment.html', '/app/', '/sitemap.xml', '/robots.txt']) {
      const r = await fetch(`${base}${route}`);
      assert.equal(r.status, 200, `Expected 200 for ${route}`);
    }
    const apiRes = await fetch(`${base}/exec`, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'system.health', requestId: 'HTTP-TEST-1', payload: {} })
    });
    assert.equal(apiRes.status, 200);
    assert.equal(apiRes.headers.get('access-control-allow-origin'), '*');
    const json = await apiRes.json();
    assert.equal(json.success, true);
    assert.equal(json.data.initialized, true);
    assert.equal(json.data.totalRequired, 28);
    console.log('PASS: HTTP static pages & cross-origin POST text/plain + 302 redirect /exec test');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

runHttpIntegration();
