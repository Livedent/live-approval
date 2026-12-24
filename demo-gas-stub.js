/**
 * Apps Script 흉내(메모리). 체험 모드(브라우저)와 자동 테스트(node)에서 서버 코드를 그대로 돌리기 위한 것.
 * 실제 배포에는 쓰이지 않는다.
 */
(function (G) {
  'use strict';
  var uid = 0;
  function id(p) { uid += 1; return p + Date.now().toString(36) + uid; }

  // ---------- Spreadsheet ----------
  function Sheet(name) { this.name = name; this.data = []; }
  Sheet.prototype.getName = function () { return this.name; };
  Sheet.prototype.deleteRow = function (r) { this.data.splice(r - 1, 1); };
  Sheet.prototype.getLastRow = function () { return this.data.length; };
  Sheet.prototype.getLastColumn = function () { return this.data.reduce(function (m, r) { return Math.max(m, r.length); }, 0); };
  Sheet.prototype.appendRow = function (r) { this.data.push(r.map(norm)); return this; };
  Sheet.prototype.setFrozenRows = function () { return this; };
  Sheet.prototype.getRange = function (row, col, nr, nc) { return new Range(this, row, col, nr || 1, nc || 1); };
  Sheet.prototype.getDataRange = function () { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
  function norm(v) { return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }
  function Range(s, r, c, nr, nc) { this.s = s; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype.getValues = function () {
    var out = [];
    for (var i = 0; i < this.nr; i++) {
      var src = this.s.data[this.r - 1 + i] || [], row = [];
      for (var j = 0; j < this.nc; j++) { var v = src[this.c - 1 + j]; row.push(v == null ? '' : v); }
      out.push(row);
    }
    return out;
  };
  Range.prototype.setValues = function (vals) {
    for (var i = 0; i < vals.length; i++) {
      var ri = this.r - 1 + i;
      while (this.s.data.length <= ri) this.s.data.push([]);
      for (var j = 0; j < vals[i].length; j++) this.s.data[ri][this.c - 1 + j] = norm(vals[i][j]);
    }
    return this;
  };
  Range.prototype.setFontWeight = function () { return this; };
  Range.prototype.setBackground = function () { return this; };

  function Book(name) { this.id = id('ss'); this.name = name; this.sheets = [new Sheet('Sheet1')]; }
  Book.prototype.getId = function () { return this.id; };
  Book.prototype.getName = function () { return this.name; };
  Book.prototype.getUrl = function () { return 'memory://' + this.id; };
  Book.prototype.getSheets = function () { return this.sheets; };
  Book.prototype.getSheetByName = function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; };
  Book.prototype.insertSheet = function (n) { var s = new Sheet(n); this.sheets.push(s); return s; };
  Book.prototype.deleteSheet = function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); };

  var books = {};
  G.SpreadsheetApp = {
    create: function (n) { var b = new Book(n); books[b.id] = b; files[b.id] = { moveTo: function () {} }; return b; },
    openById: function (i) { if (!books[i]) throw new Error('no book ' + i); return books[i]; },
    flush: function () {}
  };

  // ---------- Drive ----------
  var files = {}, folders = {};
  function Folder(name) { this.id = id('fd'); this.name = name; this.kids = []; folders[this.id] = this; }
  Folder.prototype.getId = function () { return this.id; };
  Folder.prototype.getName = function () { return this.name; };
  Folder.prototype.getUrl = function () { return 'memory://' + this.id; };
  Folder.prototype.createFolder = function (n) { var f = new Folder(n); this.kids.push(f); return f; };
  Folder.prototype.getFoldersByName = function (n) {
    var list = this.kids.filter(function (k) { return k.name === n; }), i = 0;
    return { hasNext: function () { return i < list.length; }, next: function () { return list[i++]; } };
  };
  Folder.prototype.createFile = function (blob) {
    var f = { id: id('fl'), blob: blob, desc: '' };
    f.getId = function () { return f.id; };
    f.getName = function () { return blob.getName(); };
    f.getSize = function () { return blob.getBytes().length; };
    f.getMimeType = function () { return blob.getContentType(); };
    f.getBlob = function () { return blob; };
    f.setDescription = function (d) { f.desc = d; return f; };
    f.getDescription = function () { return f.desc; };
    f.moveTo = function () { return f; };
    files[f.id] = f;
    return f;
  };
  G.DriveApp = {
    createFolder: function (n) { return new Folder(n); },
    getFolderById: function (i) { if (!folders[i]) throw new Error('no folder'); return folders[i]; },
    getFileById: function (i) { if (!files[i]) throw new Error('no file'); return files[i]; }
  };

  // ---------- Utilities ----------
  function b64enc(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes.map(function (b) { return b & 255; })).toString('base64');
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i] & 255); return btoa(s);
  }
  function b64dec(str) {
    if (typeof Buffer !== 'undefined') return Array.from(Buffer.from(str, 'base64'));
    var s = atob(str), out = new Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out;
  }
  function strBytes(s) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(s));
    return Array.from(Buffer.from(s, 'utf8'));
  }
  function Blob_(bytes, mime, name) { this.b = bytes; this.m = mime; this.n = name || 'file'; }
  Blob_.prototype.getBytes = function () { return this.b; };
  Blob_.prototype.getContentType = function () { return this.m; };
  Blob_.prototype.getName = function () { return this.n; };
  Blob_.prototype.setName = function (n) { this.n = this.m === 'text/html' ? n.replace(/\.pdf$/, '.html') : n; return this; };
  // 체험 모드에는 PDF 변환기가 없어서 HTML 파일로 대신 저장한다
  Blob_.prototype.getAs = function () { return new Blob_(this.b, 'text/html', this.n); };
  var pad = function (n) { return ('0' + n).slice(-2); };
  G.Utilities = {
    getUuid: function () { return 'uuid-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); },
    formatDate: function (d, tz, f) {
      var k = new Date(d.getTime() + 9 * 3600000);
      var y = k.getUTCFullYear(), m = pad(k.getUTCMonth() + 1), dd = pad(k.getUTCDate());
      if (f === 'u') return String(k.getUTCDay() || 7);
      var T = { yyyy: y, MM: m, dd: dd, HH: pad(k.getUTCHours()), H: String(k.getUTCHours()), mm: pad(k.getUTCMinutes()), M: String(k.getUTCMonth() + 1), d: String(k.getUTCDate()) };
      return f.replace(/yyyy|MM|dd|HH|H|mm|M|d/g, function (t) { return T[t]; });
    },
    newBlob: function (data, mime, name) { return new Blob_(typeof data === 'string' ? strBytes(data) : data, mime, name); },
    base64Decode: b64dec,
    base64Encode: b64enc,
    base64EncodeWebSafe: function (b) { return b64enc(b).replace(/\+/g, '-').replace(/\//g, '_'); },
    computeDigest: function (a, s) { return strBytes(String(s)).slice(0, 32); },
    // 체험·테스트용 가짜 서명(키와 내용이 모두 섞이는 32바이트). 실제 Apps Script는 진짜 HMAC-SHA256
    computeHmacSha256Signature: function (v, k) { var s = String(k) + '|' + String(v), out = []; for (var i = 0; i < 32; i++) { var h = 2166136261 ^ i; for (var j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; } out.push((h & 255) - 128); } return out; },
    DigestAlgorithm: { SHA_256: 'sha256' }
  };

  // ---------- 기타 서비스 ----------
  var props = {};
  G.PropertiesService = { getScriptProperties: function () {
    return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = String(v); } };
  } };
  var cache = {};
  G.CacheService = { getScriptCache: function () { return { get: function (k) { return cache[k] || null; }, put: function (k, v) { cache[k] = v; }, getAll: function (ks) { var o = {}; ks.forEach(function (k) { if (cache[k] != null) o[k] = cache[k]; }); return o; }, putAll: function (o) { Object.keys(o).forEach(function (k) { cache[k] = o[k]; }); }, remove: function (k) { delete cache[k]; }, removeAll: function (ks) { ks.forEach(function (k) { delete cache[k]; }); } }; } };
  G.STUB_CACHE = cache;
  G.LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } };
  G.MAIL_OUTBOX = [];
  G.MailApp = { sendEmail: function (o) { G.MAIL_OUTBOX.push({ to: o.to, subject: o.subject, htmlBody: o.htmlBody || o.body || '' }); } };
  G.Session = { getEffectiveUser: function () { return { getEmail: function () { return G.STUB_OWNER || 'admin@liveorals.com'; } }; } };
  var trig = { timeBased: function () { return trig; }, everyDays: function () { return trig; }, everyMinutes: function () { return trig; }, everyHours: function () { return trig; }, atHour: function () { return trig; }, inTimezone: function () { return trig; }, forSpreadsheet: function () { return trig; }, onChange: function () { return trig; }, onEdit: function () { return trig; }, create: function () { return trig; } };
  G.ScriptApp = { getProjectTriggers: function () { return []; }, deleteTrigger: function () {}, newTrigger: function () { return trig; } };
  G.ContentService = {
    MimeType: { JSON: 'json' },
    createTextOutput: function (s) { return { setMimeType: function () { return this; }, getContent: function () { return s; } }; }
  };
  G.Logger = { log: function () {} };

  /** 체험 데이터 저장/복원 (브라우저 localStorage) */
  G.GasStub = {
    dump: function () {
      var b = {}; Object.keys(books).forEach(function (k) { b[k] = { name: books[k].name, sheets: books[k].sheets.map(function (s) { return { name: s.name, data: s.data }; }) }; });
      var f = {}; Object.keys(files).forEach(function (k) { if (files[k].blob) f[k] = { b: b64enc(files[k].blob.getBytes()), m: files[k].blob.getContentType(), n: files[k].blob.getName(), d: files[k].desc }; });
      return JSON.stringify({ props: props, books: b, files: f });
    },
    load: function (json) {
      var o = JSON.parse(json);
      props = o.props;
      Object.keys(o.books).forEach(function (k) {
        var bk = new Book(o.books[k].name); bk.id = k;
        bk.sheets = o.books[k].sheets.map(function (s) { var sh = new Sheet(s.name); sh.data = s.data; return sh; });
        books[k] = bk;
      });
      var root = new Folder('root'); root.id = props.ROOT_FOLDER_ID; folders[root.id] = root;
      Object.keys(o.files).forEach(function (k) {
        var x = o.files[k], f = root.createFile(new Blob_(b64dec(x.b), x.m, x.n));
        delete files[f.id]; f.id = k; f.desc = x.d; files[k] = f;
      });
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
