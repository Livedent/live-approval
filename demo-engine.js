// 자동 생성 파일 (tools/build-demo.js). 직접 고치지 말 것.
// ===== Code.gs =====
/**
 * 라이브 전자결재 v0.3 - API 진입점과 로그인 검증
 *
 * 파일 구성 (수정할 때 해당 파일만 열면 된다)
 *  - Code.gs   : API 진입점, 구글 로그인 토큰 검증, 라우팅
 *  - Db.gs     : 구글시트 저장소 (탭/열 정의 SCHEMA)
 *  - Engine.gs : 결재 규칙 (상신, 승인, 반려, 전결, 회수, 목록)
 *  - Out.gs    : 첨부파일, PDF, 메일
 *  - Setup.gs  : 최초 설치, 기본 데이터, 매일 트리거, 마이라이브 이관 준비
 *
 * 스크립트 속성 (프로젝트 설정 > 스크립트 속성)
 *  CLIENT_ID       : 구글 OAuth 클라이언트 ID (필수)
 *  APP_URL         : 화면 주소 (GitHub Pages 주소, 메일 링크용)
 *  ALLOWED_DOMAINS : 기본 liveorals.com,liveliveh.com
 *  DB_ID, ROOT_FOLDER_ID : setup()이 자동으로 채움
 */
var VERSION = '0.3.0';

// 로그인만 되어 있으면 쓸 수 있는 동작 (가입 전 단계)
var PUBLIC_ACTIONS = { me: 1, teams: 1, register: 1 };
// 데이터를 바꾸는 동작은 잠금(LockService) 안에서 실행
var WRITE_ACTIONS = {
  register: 1, save: 1, submit: 1, act: 1, bulkApprove: 1, withdraw: 1, addApprover: 1,
  comment: 1, remove: 1, lineSave: 1, lineDelete: 1, adminUpdateUser: 1
};

var ROUTES = {
  me: function (d, c) { return { email: c.email, name: c.name, user: c.user ? Engine.publicUser(c.user) : null }; },
  teams: function () { return Db.rows('Teams').map(Db.strip); },
  register: function (d, c) { return Engine.register(d, c); },
  boot: function (d, c) { return Engine.boot(c); },
  list: function (d, c) { return Engine.list(d, c); },
  get: function (d, c) { return Engine.getDoc(d.docId, c); },
  save: function (d, c) { return Engine.save(d, c); },
  submit: function (d, c) { return Engine.submit(d, c); },
  act: function (d, c) { return Engine.act(d, c); },
  bulkApprove: function (d, c) { return Engine.bulkApprove(d, c); },
  withdraw: function (d, c) { return Engine.withdraw(d, c); },
  addApprover: function (d, c) { return Engine.addApprover(d, c); },
  comment: function (d, c) { return Engine.comment(d, c); },
  remove: function (d, c) { return Engine.remove(d, c); },
  lineSave: function (d, c) { return Engine.lineSave(d, c); },
  lineDelete: function (d, c) { return Engine.lineDelete(d, c); },
  upload: function (d, c) { return Out.upload(d, c); },
  file: function (d, c) { return Out.file(d, c); },
  adminUsers: function (d, c) { return Engine.adminUsers(c); },
  adminUpdateUser: function (d, c) { return Engine.adminUpdateUser(d, c); },
  legacySearch: function (d, c) { return Legacy.search(d, c); }
};

function doGet() {
  return json_({ ok: true, app: 'live-approval', version: VERSION });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'bad_request' }); }
  var lock = null;
  try {
    var auth = verifyToken_(req.token);
    var fn = ROUTES[req.action];
    if (!fn) throw err_('unknown_action', '알 수 없는 요청입니다');
    if (WRITE_ACTIONS[req.action]) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    var user = Db.one('Users', 'email', auth.email);
    if (auth.guest && !user) {
      // 게스트(회사 외 구글 계정)는 처음 로그인할 때 자동 등록. 게스트 공간만 쓸 수 있다.
      if (!lock) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      user = Db.one('Users', 'email', auth.email) || Engine.registerGuest(auth);
    }
    if (user && Engine.isGuest(user) !== !!auth.guest) throw err_('auth_domain', '계정 종류가 맞지 않습니다. 관리자에게 문의해 주세요');
    if (!PUBLIC_ACTIONS[req.action] && (!user || user.status !== 'active')) throw err_('not_active', '관리자 승인 후 사용할 수 있습니다');
    var ctx = { email: auth.email, name: auth.name, user: user };
    return json_({ ok: true, data: fn(req.data || {}, ctx) });
  } catch (x) {
    if (!x.code) console.error(x && x.stack ? x.stack : x);
    return json_({ ok: false, error: x.code || 'server_error', message: x.code ? x.message : '서버 오류: ' + (x.message || x) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

/** 구글 로그인 ID 토큰 검증: 우리 앱용 토큰인지, 허용 도메인(회사 계정)인지 확인 */
function verifyToken_(token) {
  if (!token) throw err_('auth_required', '로그인이 필요합니다');
  var key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw err_('auth_expired', '로그인이 만료되었습니다');
  var t = JSON.parse(res.getContentText());
  var email = String(t.email || '').toLowerCase();
  var domain = email.split('@')[1] || '';
  var allowed = (prop_('ALLOWED_DOMAINS') || 'liveorals.com,liveliveh.com').split(',').map(function (s) { return s.trim().toLowerCase(); });
  if (t.aud !== prop_('CLIENT_ID')) throw err_('auth_bad_client', '다른 앱의 로그인 정보입니다');
  if (String(t.email_verified) !== 'true') throw err_('auth_unverified', '확인되지 않은 계정입니다');
  // hd = 회사 Workspace 도메인. liveorals.com은 liveliveh.com 조직의 보조 도메인이라 hd가 다를 수 있어 둘 다 허용 목록에 있으면 통과
  var company = allowed.indexOf(domain) >= 0 && allowed.indexOf(String(t.hd || '').toLowerCase()) >= 0;
  // 그 외 구글 계정은 게스트. Config guestMode=off 이면 막는다.
  if (!company && String(Db.cfg('guestMode', 'auto')) === 'off') throw err_('auth_domain', '회사 계정(' + allowed.join(', ') + ')으로만 로그인할 수 있습니다');
  var out = { email: email, name: t.name || email, guest: !company };
  var ttl = Math.max(60, Math.min(3000, Number(t.exp) - Math.floor(Date.now() / 1000) - 60));
  cache.put(key, JSON.stringify(out), ttl);
  return out;
}

function err_(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function nowIso_() { return new Date().toISOString(); }
function truthy_(v) { return v === true || /^(y|yes|true|1|o)$/i.test(String(v == null ? '' : v).trim()); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

// ===== Db.gs =====
/**
 * 구글시트 저장소.
 * 규칙: 열은 SCHEMA 순서대로 읽는다. 새 열은 반드시 "맨 뒤에" 추가하고 setup()을 다시 실행한다.
 * 행은 지우지 않는다(상태값으로 표시). 그래야 행 번호가 바뀌지 않는다.
 */
var SCHEMA = {
  Users: ['email', 'name', 'company', 'team', 'title', 'isLeader', 'roles', 'status', 'createdAt', 'updatedAt'],
  Teams: ['company', 'team', 'parent', 'leaderEmail', 'order'],
  Forms: ['formId', 'name', 'kind', 'active', 'order', 'financeCoop', 'attach', 'amountField', 'guide', 'fields', 'defaultLine'],
  MyLines: ['lineId', 'owner', 'name', 'formId', 'steps', 'cc', 'order', 'updatedAt'],
  Docs: ['docId', 'docNo', 'formId', 'formName', 'kind', 'company', 'team', 'title', 'author', 'authorName', 'amount', 'category',
    'status', 'curSeq', 'data', 'files', 'cc', 'refs', 'line', 'pdfFileId', 'createdAt', 'submittedAt', 'doneAt', 'updatedAt',
    'source', 'legacyNo', 'legacyId'],
  Steps: ['docId', 'seq', 'label', 'mode', 'approver', 'approverName', 'status', 'locked', 'actedAt', 'comment', 'pendingAt'],
  History: ['docId', 'at', 'actor', 'action', 'detail'],
  Comments: ['docId', 'at', 'author', 'authorName', 'text'],
  Config: ['key', 'value', 'note'],
  // 마이라이브 기존 문서 보관용 (읽기 전용 아카이브, 이관할 때만 채움)
  Legacy: ['legacyId', 'legacyNo', 'company', 'kind', 'formName', 'title', 'author', 'createdAt', 'status', 'evidence', 'amount',
    'line', 'body', 'files', 'importedAt']
};
var JSON_COLS = { fields: 'a', defaultLine: 'a', steps: 'a', cc: 'a', files: 'a', refs: 'a', line: 'a', data: 'o' };

var Db = (function () {
  var ss_ = null, cache = {};

  function ss() { return ss_ || (ss_ = SpreadsheetApp.openById(prop_('DB_ID'))); }
  function sheet(name) {
    var s = ss().getSheetByName(name);
    if (!s) throw err_('no_sheet', 'DB 탭이 없습니다: ' + name + ' (setup 실행 필요)');
    return s;
  }
  function decode(col, v) {
    if (JSON_COLS[col]) {
      if (v === '' || v == null) return JSON_COLS[col] === 'o' ? {} : [];
      try { return JSON.parse(v); } catch (e) { return JSON_COLS[col] === 'o' ? {} : []; }
    }
    if (v instanceof Date) return v.toISOString();
    return v;
  }
  function encode(col, v) {
    if (JSON_COLS[col]) return JSON.stringify(v == null ? (JSON_COLS[col] === 'o' ? {} : []) : v);
    if (v == null) return '';
    // 수식으로 해석되지 않게 (=, +, -, @ 로 시작하는 글자)
    if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
    return v;
  }
  function rows(name) {
    if (cache[name]) return cache[name];
    var s = sheet(name), cols = SCHEMA[name], n = s.getLastRow() - 1;
    var vals = n > 0 ? s.getRange(2, 1, n, cols.length).getValues() : [];
    cache[name] = vals.map(function (v, i) {
      var o = { _row: i + 2 };
      cols.forEach(function (c, j) { o[c] = decode(c, v[j]); });
      return o;
    });
    return cache[name];
  }
  function insert(name, obj) { insertMany(name, [obj]); return obj; }
  function insertMany(name, list) {
    if (!list.length) return;
    var cols = SCHEMA[name], s = sheet(name);
    s.getRange(s.getLastRow() + 1, 1, list.length, cols.length)
      .setValues(list.map(function (o) { return cols.map(function (c) { return encode(c, o[c]); }); }));
    delete cache[name];
  }
  function update(name, row, patch) {
    var cols = SCHEMA[name];
    Object.keys(patch).forEach(function (k) { row[k] = patch[k]; });
    sheet(name).getRange(row._row, 1, 1, cols.length).setValues([cols.map(function (c) { return encode(c, row[c]); })]);
    return row;
  }
  function find(name, key, val) { return rows(name).filter(function (r) { return String(r[key]) === String(val); }); }
  function one(name, key, val) { return find(name, key, val)[0] || null; }
  function cfg(key, def) { var r = one('Config', 'key', key); return r && r.value !== '' ? r.value : def; }
  function setCfg(key, val, note) {
    var r = one('Config', 'key', key);
    if (r) update('Config', r, { value: val }); else insert('Config', { key: key, value: val, note: note || '' });
  }
  function strip(o) { var r = {}; Object.keys(o).forEach(function (k) { if (k !== '_row') r[k] = o[k]; }); return r; }
  function reset() { cache = {}; ss_ = null; }

  return { ss: ss, rows: rows, insert: insert, insertMany: insertMany, update: update, find: find, one: one, cfg: cfg, setCfg: setCfg, strip: strip, reset: reset };
})();

// ===== Engine.gs =====
/**
 * 결재 규칙 엔진.
 * 문서 상태: draft(임시저장) / progress(진행중) / done(완료) / rejected(반려) / withdrawn(회수) / deleted(삭제된 임시저장)
 * 결재 단계 상태: wait(대기) / pending(결재 차례) / approved(승인) / rejected(반려) / skipped(생략) / canceled(취소)
 * 한 단계(seq)에 여러 명: mode AND = 전원 승인, OR = 1명 승인
 * 재무 협조: 서식의 financeCoop=Y 이면 finance 역할 사용자를 잠금 단계로 자동 추가 (기안자가 뺄 수 없음, 전결로도 건너뛰지 않음)
 * 게스트 공간: 회사 외 구글 계정(roles=guest)은 게스트끼리만 결재선·참조를 만들고, 회사 문서는 볼 수 없다.
 *   게스트 문서는 재무 협조가 붙지 않고 번호는 GUEST-로 시작한다. 회사 사용자 목록에는 게스트가 보이지 않는다.
 */
var Engine = (function () {
  var OPEN = { wait: 1, pending: 1 };

  // ---------- 공통 ----------
  function roles(u) { return String(u && u.roles || '').split(',').map(function (s) { return s.trim(); }).filter(String); }
  function has(u, r) { return roles(u).indexOf(r) >= 0; }
  function isGuest(u) { return has(u, 'guest'); }
  /** 같은 공간(회사/게스트)의 사용 중인 사람만. c가 없으면 회사 공간 */
  function activePeople(c) {
    var g = !!(c && isGuest(c.user)), m = {};
    Db.rows('Users').forEach(function (u) { if (u.status === 'active' && isGuest(u) === g) m[u.email] = u; });
    return m;
  }
  function registerGuest(auth) {
    var u = { email: auth.email, name: String(auth.name || auth.email).slice(0, 30), company: '게스트', team: '게스트', title: '', isLeader: '', roles: 'guest', status: 'active', createdAt: nowIso_(), updatedAt: nowIso_() };
    Db.insert('Users', u);
    return Db.one('Users', 'email', auth.email);
  }
  function financeUsers() { return Db.rows('Users').filter(function (u) { return u.status === 'active' && has(u, 'finance') && !isGuest(u); }); }
  function form(id) {
    var f = Db.one('Forms', 'formId', id);
    if (!f || !truthy_(f.active)) throw err_('no_form', '서식을 찾을 수 없습니다');
    return f;
  }
  function doc(id) {
    var d = Db.one('Docs', 'docId', id);
    if (!d || d.status === 'deleted') throw err_('no_doc', '문서를 찾을 수 없습니다');
    return d;
  }
  function steps(id) { return Db.find('Steps', 'docId', id).sort(function (a, b) { return a.seq - b.seq; }); }
  function log(docId, actor, action, detail) { Db.insert('History', { docId: docId, at: nowIso_(), actor: actor, action: action, detail: detail || '' }); }
  function newId(p) { return (p || 'D') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function num(v) { var s = String(v == null ? '' : v).replace(/[,\s원]/g, ''); if (s === '') return ''; var n = Number(s); return isNaN(n) ? '' : n; }
  function financeForm(formId) { var f = Db.one('Forms', 'formId', formId); return !!(f && truthy_(f.financeCoop)); }
  function canView(d, st, c) {
    return d.author === c.email || has(c.user, 'admin') || (has(c.user, 'finance') && financeForm(d.formId)) ||
      st.some(function (r) { return r.approver === c.email; }) || (d.cc || []).indexOf(c.email) >= 0;
  }
  function publicUser(u) {
    return { email: u.email, name: u.name, company: u.company, team: u.team, title: u.title, isLeader: truthy_(u.isLeader), roles: roles(u), status: u.status };
  }

  // ---------- 가입 ----------
  function register(d, c) {
    if (c.user) return publicUser(c.user);
    var u = {
      email: c.email, name: String(d.name || c.name).slice(0, 30), company: d.company || '라브', team: d.team || '', title: d.title || '',
      isLeader: '', roles: '', status: 'pending', createdAt: nowIso_(), updatedAt: nowIso_()
    };
    Db.insert('Users', u);
    Db.rows('Users').filter(function (x) { return x.status === 'active' && has(x, 'admin'); }).forEach(function (a) {
      Out.mail(a.email, '가입 승인 요청: ' + u.name, '<p>' + esc_(u.name) + ' (' + esc_(u.email) + ', ' + esc_(u.team) + ')님이 가입을 요청했습니다.</p><p><a href="' + (prop_('APP_URL') || '') + '#/admin">관리 화면 열기</a></p>');
    });
    return publicUser(u);
  }

  // ---------- 첫 화면 데이터 ----------
  function boot(c) {
    var guest = isGuest(c.user);
    var forms = Db.rows('Forms').filter(function (f) { return truthy_(f.active); })
      .sort(function (a, b) { return a.order - b.order; })
      .map(function (f) {
        return { formId: f.formId, name: f.name, kind: f.kind, financeCoop: !guest && truthy_(f.financeCoop), attach: f.attach, amountField: f.amountField, guide: guest ? '' : f.guide, fields: f.fields, defaultLine: guest ? [] : f.defaultLine };
      });
    var pm = activePeople(c);
    var people = Object.keys(pm).map(function (e) { var u = pm[e]; return { email: u.email, name: u.name, company: u.company, team: u.team, title: u.title }; });
    var lines = Db.rows('MyLines').filter(function (l) { return l.owner === c.email; })
      .sort(function (a, b) { return a.order - b.order; }).map(Db.strip);
    return {
      me: publicUser(c.user), forms: forms, people: people, lines: lines,
      finance: guest ? [] : financeUsers().map(function (u) { return u.email; }), guest: guest,
      config: { appName: Db.cfg('appName', '라이브 전자결재'), financeLabel: Db.cfg('financeLabel', '협조'), financePosition: Db.cfg('financePosition', 'beforeLast') },
      counts: counts(c)
    };
  }

  function counts(c, byDoc) {
    byDoc = byDoc || groupSteps();
    var todo = 0, draft = 0;
    Db.rows('Docs').forEach(function (d) {
      if (d.status === 'draft' && d.author === c.email) draft++;
      if (d.status === 'progress' && (byDoc[d.docId] || []).some(function (r) { return r.approver === c.email && r.status === 'pending'; })) todo++;
    });
    return { todo: todo, draft: draft };
  }
  function groupSteps() {
    var m = {};
    Db.rows('Steps').forEach(function (r) { (m[r.docId] = m[r.docId] || []).push(r); });
    return m;
  }

  // ---------- 목록 ----------
  function list(d, c) {
    var e = c.email, box = d.box || 'todo', byDoc = groupSteps();
    var st = function (x) { return byDoc[x.docId] || []; };
    var mineActed = function (x, s) { return st(x).some(function (r) { return r.approver === e && s.indexOf(r.status) >= 0; }); };
    var finForms = {};
    Db.rows('Forms').forEach(function (f) { if (truthy_(f.financeCoop)) finForms[f.formId] = 1; });
    var filters = {
      todo: function (x) { return x.status === 'progress' && mineActed(x, ['pending']); },
      progress: function (x) { return x.status === 'progress' && (x.author === e || mineActed(x, ['approved'])); },
      done: function (x) { return x.status === 'done' && (x.author === e || mineActed(x, ['approved', 'rejected'])); },
      rejected: function (x) { return (x.status === 'rejected' || x.status === 'withdrawn') && (x.author === e || mineActed(x, ['rejected', 'approved'])); },
      cc: function (x) { return x.status !== 'draft' && (x.cc || []).indexOf(e) >= 0; },
      draft: function (x) { return x.status === 'draft' && x.author === e; },
      all: function (x) { return x.status !== 'draft' && (has(c.user, 'admin') || finForms[x.formId]); }
    };
    if (!filters[box]) throw err_('invalid', '잘못된 문서함입니다');
    if (box === 'all' && !has(c.user, 'admin') && !has(c.user, 'finance')) throw err_('forbidden', '권한이 없습니다');
    var q = String(d.q || '').trim().toLowerCase();
    var docs = Db.rows('Docs').filter(function (x) {
      if (x.status === 'deleted' || !filters[box](x)) return false;
      if (d.formId && x.formId !== d.formId) return false;
      if (d.status && x.status !== d.status) return false;
      var day = String(x.submittedAt || x.createdAt).slice(0, 10);
      if (d.from && day < d.from) return false;
      if (d.to && day > d.to) return false;
      if (q && [x.title, x.docNo, x.authorName, x.formName, x.category].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) { return String(b.submittedAt || b.createdAt) > String(a.submittedAt || a.createdAt) ? 1 : -1; });
    var off = Number(d.offset || 0), lim = Math.min(Number(d.limit || 100), 500);
    return {
      total: docs.length,
      items: docs.slice(off, off + lim).map(function (x) {
        return {
          docId: x.docId, docNo: x.docNo, formId: x.formId, formName: x.formName, kind: x.kind, title: x.title, authorName: x.authorName, team: x.team,
          amount: x.amount, category: x.category, status: x.status, submittedAt: x.submittedAt, createdAt: x.createdAt, doneAt: x.doneAt,
          line: st(x).slice().sort(function (a, b) { return a.seq - b.seq; }).map(function (r) { return { n: r.approverName, s: r.status, l: r.label, k: truthy_(r.locked) }; })
        };
      }),
      counts: counts(c, byDoc)
    };
  }

  // ---------- 문서 보기 ----------
  function getDoc(id, c) {
    var d = doc(id), st = steps(id);
    if (!canView(d, st, c)) throw err_('forbidden', '열람 권한이 없습니다');
    var f = Db.one('Forms', 'formId', d.formId) || {};
    var cur = Number(d.curSeq);
    var myTurn = d.status === 'progress' && st.some(function (r) { return r.seq === cur && r.approver === c.email && r.status === 'pending'; });
    var started = st.some(function (r) { return (r.status === 'approved' && r.approver !== d.author) || r.status === 'rejected'; });
    var isAuthor = d.author === c.email;
    return {
      doc: Db.strip(d),
      form: { formId: f.formId, name: f.name, kind: f.kind, fields: f.fields || [], attach: f.attach, financeCoop: truthy_(f.financeCoop) },
      steps: st.map(Db.strip),
      history: Db.find('History', 'docId', id).map(Db.strip),
      comments: Db.find('Comments', 'docId', id).map(Db.strip),
      can: {
        approve: myTurn, reject: myTurn, decide: myTurn && has(c.user, 'decide'),
        withdraw: isAuthor && d.status === 'progress' && !started,
        edit: isAuthor && d.status === 'draft', remove: isAuthor && d.status === 'draft',
        addApprover: d.status === 'progress' && (isAuthor || has(c.user, 'admin')),
        comment: d.status !== 'draft', copy: isAuthor
      }
    };
  }

  // ---------- 작성 / 임시저장 ----------
  function cleanLine(line, c) {
    var people = activePeople(c);
    return (line || []).map(function (s) {
      var seen = {};
      return {
        label: String(s.label || '승인').slice(0, 10), mode: s.mode === 'OR' ? 'OR' : 'AND',
        approvers: (s.approvers || []).filter(function (e) { if (!people[e] || seen[e]) return false; seen[e] = 1; return true; })
      };
    }).filter(function (s) { return s.approvers.length; });
  }
  function upsert(d, c) {
    var f = form(d.formId), data = d.data || {};
    var prev = d.docId ? doc(d.docId) : null;
    if (prev && (prev.author !== c.email || prev.status !== 'draft')) throw err_('forbidden', '임시저장 문서만 수정할 수 있습니다');
    var people = activePeople(c);
    var base = {
      formId: f.formId, formName: f.name, kind: f.kind, title: String(d.title || '').trim().slice(0, 200), data: data,
      files: Out.checkFiles(d.files || [], c, prev),
      cc: (d.cc || []).filter(function (e) { return people[e]; }),
      refs: (d.refs || []).slice(0, 10).map(function (r) { return { docId: r.docId, docNo: r.docNo, title: r.title }; }),
      line: cleanLine(d.line, c), amount: f.amountField ? num(data[f.amountField]) : '',
      category: String(data.category || ''), updatedAt: nowIso_()
    };
    if (prev) return Db.update('Docs', prev, base);
    var nd = {
      docId: newId('D'), docNo: '', company: c.user.company || '라브', team: c.user.team || '', author: c.email, authorName: c.user.name,
      status: 'draft', curSeq: '', pdfFileId: '', createdAt: nowIso_(), submittedAt: '', doneAt: '', source: 'native', legacyNo: '', legacyId: ''
    };
    Object.keys(base).forEach(function (k) { nd[k] = base[k]; });
    Db.insert('Docs', nd);
    return Db.one('Docs', 'docId', nd.docId);
  }
  function save(d, c) { return getDoc(upsert(d, c).docId, c); }

  function visible(fd, data) { return !fd.showIf || String(data[fd.showIf.field] || '') === String(fd.showIf.eq); }
  function validate(f, d) {
    var errs = [], data = d.data || {};
    if (!d.title) errs.push('제목');
    (f.fields || []).forEach(function (fd) {
      if (!visible(fd, data)) return;
      var v = data[fd.key];
      var empty = v == null || String(v).trim() === '' ||
        (Array.isArray(v) && !v.some(function (r) { return r && Object.keys(r).some(function (k) { return String(r[k] || '').trim(); }); }));
      if (fd.required && empty) errs.push(fd.label);
      if (!empty && (fd.type === 'money' || fd.type === 'number') && num(v) === '') errs.push(fd.label + '(숫자)');
    });
    var a = String(f.attach || 'optional'), n = (d.files || []).length;
    var m = a.match(/^required_unless:(\w+)=(.+)$/);
    if (a === 'required' && !n) errs.push('첨부파일');
    if (m && !n && String(data[m[1]] || '') !== m[2]) errs.push('첨부파일(증빙)');
    if (errs.length) throw err_('invalid', '확인해 주세요: ' + errs.join(', '));
  }

  /** 결재선 → 단계 행. 재무 협조 잠금 단계 자동 추가 */
  function buildSteps(d, f, c) {
    var people = activePeople(c);
    var list = (d.line || []).map(function (s) { return { label: s.label, mode: s.mode, approvers: s.approvers, locked: false }; });
    if (truthy_(f.financeCoop) && !isGuest(c.user)) {
      var fin = financeUsers().map(function (u) { return u.email; });
      if (!fin.length) throw err_('no_finance', '재무 담당자(finance 역할)가 아직 등록되지 않았습니다. 관리자에게 문의해 주세요');
      var fs = { label: Db.cfg('financeLabel', '협조'), mode: Db.cfg('financeMode', 'AND') === 'OR' ? 'OR' : 'AND', approvers: fin, locked: true };
      var pos = Db.cfg('financePosition', 'beforeLast');
      if (pos === 'first') list.unshift(fs);
      else if (pos === 'last' || list.length === 0) list.push(fs);
      else list.splice(list.length - 1, 0, fs);
    }
    if (!list.length) throw err_('invalid', '결재선을 지정해 주세요');
    var out = [];
    list.forEach(function (s, i) {
      s.approvers.forEach(function (e) {
        out.push({ docId: d.docId, seq: i + 1, label: s.label, mode: s.mode, approver: e, approverName: people[e] ? people[e].name : e, status: 'wait', locked: s.locked ? 'Y' : '', actedAt: '', comment: '', pendingAt: '' });
      });
    });
    return out;
  }

  function issueNo(d, c) {
    var day = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
    var prefix = (isGuest(c.user) ? 'GUEST' : Db.cfg('docPrefix', '라브')) + '-' + day + '-' + d.kind;
    var key = 'seq|' + prefix;
    var n = Number(Db.cfg(key, 0)) + 1;
    Db.setCfg(key, n, '문서번호 일련 (자동)');
    return prefix + '-' + ('00' + n).slice(-3);
  }

  function submit(d, c) {
    var x = upsert(d, c), f = form(x.formId);
    validate(f, x);
    if (!x.line.length && (!truthy_(f.financeCoop) || isGuest(c.user))) throw err_('invalid', '결재선을 지정해 주세요');
    Db.insertMany('Steps', buildSteps(x, f, c));
    var t = nowIso_();
    Db.update('Docs', x, { status: 'progress', docNo: issueNo(x, c), submittedAt: t, updatedAt: t });
    log(x.docId, c.email, '상신', x.docNo);
    advance(x);
    return getDoc(x.docId, c);
  }

  // ---------- 진행 ----------
  function stepDone(rows) {
    var ok = function (r) { return r.status === 'approved' || r.status === 'skipped'; };
    if (rows[0].mode === 'OR') return rows.some(function (r) { return r.status === 'approved'; }) || rows.every(ok);
    return rows.every(ok);
  }
  function closeStep(rows) { rows.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'skipped' }); }); }

  /** 다음 결재 차례를 찾는다. 남은 단계가 없으면 완료 처리 */
  function advance(d) {
    var st = steps(d.docId);
    var seqs = [];
    st.forEach(function (r) { if (OPEN[r.status] && seqs.indexOf(r.seq) < 0) seqs.push(r.seq); });
    seqs.sort(function (a, b) { return a - b; });
    for (var i = 0; i < seqs.length; i++) {
      var cur = st.filter(function (r) { return r.seq === seqs[i]; }), newly = [];
      cur.forEach(function (r) {
        if (r.status !== 'wait') return;
        if (r.approver === d.author) Db.update('Steps', r, { status: 'approved', actedAt: nowIso_(), comment: '기안자 본인(자동)' });
        else { Db.update('Steps', r, { status: 'pending', pendingAt: nowIso_() }); newly.push(r); }
      });
      if (stepDone(cur)) { closeStep(cur); continue; }
      Db.update('Docs', d, { curSeq: seqs[i], updatedAt: nowIso_() });
      newly.forEach(function (r) { Out.notify(r.approver, d, '결재 요청'); });
      return;
    }
    finish(d);
  }

  function finish(d) {
    var t = nowIso_();
    Db.update('Docs', d, { status: 'done', doneAt: t, updatedAt: t, curSeq: '' });
    log(d.docId, 'system', '완료', '');
    try { Db.update('Docs', d, { pdfFileId: Out.pdf(d, steps(d.docId), Db.one('Forms', 'formId', d.formId) || {}) }); }
    catch (e) { console.error('pdf', e); log(d.docId, 'system', 'PDF 저장 실패', String(e && e.message || e)); }
    [d.author].concat(d.cc || []).forEach(function (e) { Out.notify(e, d, '결재 완료'); });
  }

  /** 승인(approve) / 반려(reject) / 전결(decide) */
  function act(d, c) {
    var x = doc(d.docId);
    if (x.status !== 'progress') throw err_('closed', '이미 처리된 문서입니다');
    var st = steps(x.docId), cur = Number(x.curSeq);
    var mine = st.filter(function (r) { return r.seq === cur && r.approver === c.email && r.status === 'pending'; });
    if (!mine.length) throw err_('not_your_turn', '지금 결재할 차례가 아닙니다');
    var t = nowIso_(), cm = String(d.comment || '').trim().slice(0, 1000);
    if (d.op === 'reject') {
      if (!cm) throw err_('invalid', '반려 사유를 입력해 주세요');
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'rejected', actedAt: t, comment: cm }); });
      st.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'canceled' }); });
      Db.update('Docs', x, { status: 'rejected', doneAt: t, updatedAt: t, curSeq: '' });
      log(x.docId, c.email, '반려', cm);
      Out.notify(x.author, x, '반려');
      return getDoc(x.docId, c);
    }
    if (d.op === 'decide') {
      if (!has(c.user, 'decide')) throw err_('forbidden', '전결 권한이 없습니다');
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'approved', actedAt: t, comment: ('[전결] ' + cm).trim() }); });
      // 남은 일반 단계는 생략, 재무 협조(잠금)는 그대로 진행
      st.forEach(function (r) { if (OPEN[r.status] && !truthy_(r.locked)) Db.update('Steps', r, { status: 'skipped' }); });
      log(x.docId, c.email, '전결', cm);
    } else {
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'approved', actedAt: t, comment: cm }); });
      log(x.docId, c.email, '승인', cm);
    }
    var rows = st.filter(function (r) { return r.seq === cur; });
    if (stepDone(rows)) { closeStep(rows); advance(x); } else Db.update('Docs', x, { updatedAt: t });
    return getDoc(x.docId, c);
  }

  function bulkApprove(d, c) {
    return (d.docIds || []).slice(0, 50).map(function (id) {
      try { act({ docId: id, op: 'approve', comment: '' }, c); return { docId: id, ok: true }; }
      catch (e) { return { docId: id, ok: false, message: e.message }; }
    });
  }

  function withdraw(d, c) {
    var x = doc(d.docId);
    if (x.author !== c.email) throw err_('forbidden', '기안자만 회수할 수 있습니다');
    if (x.status !== 'progress') throw err_('closed', '진행중 문서만 회수할 수 있습니다');
    var st = steps(x.docId);
    if (st.some(function (r) { return (r.status === 'approved' && r.approver !== x.author) || r.status === 'rejected'; }))
      throw err_('forbidden', '이미 결재가 시작되어 회수할 수 없습니다');
    st.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'canceled' }); });
    Db.update('Docs', x, { status: 'withdrawn', updatedAt: nowIso_(), curSeq: '' });
    log(x.docId, c.email, '회수', '');
    return getDoc(x.docId, c);
  }

  /** 진행 중 결재자 추가 (플렉스와 같이 추가만 가능, 삭제·교체 불가) */
  function addApprover(d, c) {
    var x = doc(d.docId);
    if (x.status !== 'progress') throw err_('closed', '진행중 문서만 가능합니다');
    if (x.author !== c.email && !has(c.user, 'admin')) throw err_('forbidden', '기안자나 관리자만 추가할 수 있습니다');
    var p = activePeople(c)[d.email];
    if (!p) throw err_('invalid', '사용자를 찾을 수 없습니다');
    var st = steps(x.docId), cur = Number(x.curSeq);
    var max = st.reduce(function (m, r) { return Math.max(m, r.seq); }, 0);
    var seq = d.at === 'end' ? max + 1 : cur + 1;
    st.forEach(function (r) { if (r.seq >= seq) Db.update('Steps', r, { seq: r.seq + 1 }); });
    Db.insert('Steps', { docId: x.docId, seq: seq, label: String(d.label || '승인').slice(0, 10), mode: 'AND', approver: p.email, approverName: p.name, status: 'wait', locked: '', actedAt: '', comment: '', pendingAt: '' });
    log(x.docId, c.email, '결재자 추가', p.name + ' (' + (d.label || '승인') + ')');
    return getDoc(x.docId, c);
  }

  function comment(d, c) {
    var x = doc(d.docId);
    if (!canView(x, steps(x.docId), c)) throw err_('forbidden', '열람 권한이 없습니다');
    var text = String(d.text || '').trim().slice(0, 2000);
    if (!text) throw err_('invalid', '내용을 입력해 주세요');
    Db.insert('Comments', { docId: x.docId, at: nowIso_(), author: c.email, authorName: c.user.name, text: text });
    if (x.author !== c.email) Out.notify(x.author, x, '새 댓글');
    return getDoc(x.docId, c);
  }

  function remove(d, c) {
    var x = doc(d.docId);
    if (x.author !== c.email || x.status !== 'draft') throw err_('forbidden', '임시저장 문서만 삭제할 수 있습니다');
    Db.update('Docs', x, { status: 'deleted', updatedAt: nowIso_() });
    return true;
  }

  // ---------- 내 결재선 ----------
  function lineSave(d, c) {
    var name = String(d.name || '').trim().slice(0, 40), st = cleanLine(d.steps, c);
    if (!name) throw err_('invalid', '결재선 이름을 입력해 주세요');
    if (!st.length) throw err_('invalid', '결재자를 1명 이상 넣어 주세요');
    var people = activePeople(c);
    var cc = (d.cc || []).filter(function (e) { return people[e]; });
    var patch = { name: name, formId: d.formId || '', steps: st, cc: cc, updatedAt: nowIso_() };
    if (d.lineId) {
      var l = Db.one('MyLines', 'lineId', d.lineId);
      if (!l || l.owner !== c.email) throw err_('forbidden', '내 결재선만 수정할 수 있습니다');
      return Db.strip(Db.update('MyLines', l, patch));
    }
    var nl = { lineId: newId('L'), owner: c.email, order: Date.now() };
    Object.keys(patch).forEach(function (k) { nl[k] = patch[k]; });
    Db.insert('MyLines', nl);
    return nl;
  }
  function lineDelete(d, c) {
    var l = Db.one('MyLines', 'lineId', d.lineId);
    if (!l || l.owner !== c.email) throw err_('forbidden', '내 결재선만 삭제할 수 있습니다');
    Db.update('MyLines', l, { owner: '', name: '(삭제) ' + l.name, updatedAt: nowIso_() });
    return true;
  }

  // ---------- 관리자 ----------
  function needAdmin(c) { if (!has(c.user, 'admin')) throw err_('forbidden', '관리자만 가능합니다'); }
  function adminUsers(c) { needAdmin(c); return Db.rows('Users').map(Db.strip); }
  function adminUpdateUser(d, c) {
    needAdmin(c);
    var u = Db.one('Users', 'email', d.email);
    if (!u) throw err_('invalid', '사용자를 찾을 수 없습니다');
    var wasPending = u.status === 'pending', p = {};
    ['name', 'company', 'team', 'title', 'isLeader', 'roles', 'status'].forEach(function (k) { if (d.patch && k in d.patch) p[k] = d.patch[k]; });
    if (p.roles && Array.isArray(p.roles)) p.roles = p.roles.join(',');
    if (u.email === c.email && p.roles != null && String(p.roles).indexOf('admin') < 0) throw err_('invalid', '내 관리자 권한은 스스로 뺄 수 없습니다');
    p.updatedAt = nowIso_();
    Db.update('Users', u, p);
    if (wasPending && u.status === 'active') Out.mail(u.email, '가입이 승인되었습니다', '<p>이제 라이브 전자결재를 사용할 수 있습니다.</p><p><a href="' + (prop_('APP_URL') || '') + '">열기</a></p>');
    return Db.strip(u);
  }

  // ---------- 매일 트리거: 리마인드, 자동 승인 ----------
  function daily() {
    var dow = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'u'));
    if (dow > 5) return; // 주말 제외
    var remindDays = Number(Db.cfg('remindDays', 2)), autoDays = Number(Db.cfg('autoApproveDays', 0));
    var DAY = 86400000, now = Date.now(), docs = {}, digest = {};
    Db.rows('Docs').forEach(function (x) { if (x.status === 'progress') docs[x.docId] = x; });
    Db.rows('Steps').filter(function (r) { return r.status === 'pending' && docs[r.docId]; }).forEach(function (r) {
      var x = docs[r.docId];
      if (x.status !== 'progress' || r.status !== 'pending') return;
      var age = (now - new Date(r.pendingAt || x.submittedAt).getTime()) / DAY;
      if (autoDays > 0 && age >= autoDays && !truthy_(r.locked)) {
        Db.update('Steps', r, { status: 'approved', actedAt: nowIso_(), comment: '자동 승인 (' + autoDays + '일 경과)' });
        log(x.docId, 'system', '자동 승인', r.approverName);
        var rows = steps(x.docId).filter(function (s) { return s.seq === r.seq; });
        if (stepDone(rows)) { closeStep(rows); advance(x); }
      } else if (remindDays > 0 && age >= remindDays) {
        (digest[r.approver] = digest[r.approver] || []).push({ x: x, days: Math.floor(age) });
      }
    });
    Object.keys(digest).forEach(function (to) {
      var url = prop_('APP_URL') || '';
      var li = digest[to].map(function (it) { return '<li>' + esc_(it.x.docNo) + ' ' + esc_(it.x.title) + ' (' + esc_(it.x.authorName) + ', ' + it.days + '일째)</li>'; }).join('');
      Out.mail(to, '결재 대기 ' + digest[to].length + '건', '<p>아래 문서가 결재를 기다리고 있습니다.</p><ul>' + li + '</ul><p><a href="' + url + '#/box/todo">결재 대기함 열기</a></p>');
    });
  }

  return {
    publicUser: publicUser, register: register, registerGuest: registerGuest, isGuest: isGuest, boot: boot, list: list, getDoc: getDoc, save: save, submit: submit, act: act,
    bulkApprove: bulkApprove, withdraw: withdraw, addApprover: addApprover, comment: comment, remove: remove,
    lineSave: lineSave, lineDelete: lineDelete, adminUsers: adminUsers, adminUpdateUser: adminUpdateUser, daily: daily,
    _has: has
  };
})();

// ===== Out.gs =====
/**
 * 첨부파일, PDF, 메일.
 * 파일은 배포 계정 드라이브에 비공개로 저장하고, 화면에는 서버가 권한을 확인한 뒤 내려준다.
 * (두 도메인 사용자에게 드라이브 공유를 따로 걸 필요가 없다)
 */
var Out = (function () {
  var MAX = 15 * 1024 * 1024;

  function root() { return DriveApp.getFolderById(prop_('ROOT_FOLDER_ID')); }
  function sub(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
  function safeName(s) { return String(s || 'file').replace(/[\\/:*?"<>|#\r\n]/g, '_').slice(0, 120); }
  function ym() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'); }

  function upload(d, c) {
    var bytes = Utilities.base64Decode(String(d.base64 || ''));
    if (!bytes.length) throw err_('invalid', '빈 파일입니다');
    if (bytes.length > MAX) throw err_('too_large', '파일은 15MB 이하만 올릴 수 있습니다');
    var name = safeName(d.name);
    var f = sub(sub(root(), '_첨부'), ym()).createFile(Utilities.newBlob(bytes, d.mime || 'application/octet-stream', name));
    f.setDescription('owner:' + c.email);
    return { fileId: f.getId(), name: name, size: bytes.length, mime: d.mime || '' };
  }

  /** 문서에 붙일 파일 확인: 이미 붙어 있던 파일이거나, 본인이 올린 파일만 허용 */
  function checkFiles(files, c, prev) {
    var had = {};
    ((prev && prev.files) || []).forEach(function (f) { had[f.fileId] = f; });
    return files.slice(0, 20).map(function (f) {
      if (had[f.fileId]) return had[f.fileId];
      var df;
      try { df = DriveApp.getFileById(f.fileId); } catch (e) { throw err_('invalid', '파일을 찾을 수 없습니다: ' + f.name); }
      if (df.getDescription() !== 'owner:' + c.email) throw err_('forbidden', '내가 올린 파일만 첨부할 수 있습니다');
      return { fileId: f.fileId, name: df.getName(), size: df.getSize(), mime: df.getMimeType() };
    });
  }

  function file(d, c) {
    var g = Engine.getDoc(d.docId, c);
    var ok = (g.doc.files || []).some(function (f) { return f.fileId === d.fileId; }) || g.doc.pdfFileId === d.fileId;
    if (!ok) throw err_('forbidden', '이 문서의 파일이 아닙니다');
    var f = DriveApp.getFileById(d.fileId), b = f.getBlob();
    return { name: f.getName(), mime: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) };
  }

  // ---------- PDF ----------
  var STEP_TXT = { wait: '대기', pending: '미결', approved: '승인', rejected: '반려', skipped: '생략', canceled: '취소' };
  function fmt(fd, v) {
    if (v == null || v === '') return '';
    if (fd.type === 'money') return Number(v).toLocaleString('ko-KR') + '원';
    if (fd.type === 'docref') return (v || []).map ? v.map(function (r) { return r.docNo + ' ' + r.title; }).join(', ') : String(v);
    return String(v);
  }
  function fieldsHtml(form, data) {
    return (form.fields || []).map(function (fd) {
      if (fd.showIf && String(data[fd.showIf.field] || '') !== String(fd.showIf.eq)) return '';
      var v = data[fd.key];
      if (fd.type === 'table') {
        var cols = fd.columns || [];
        var body = (v || []).map(function (r) { return '<tr>' + cols.map(function (cl) { return '<td>' + esc_(r[cl.key]) + '</td>'; }).join('') + '</tr>'; }).join('');
        return '<tr><th>' + esc_(fd.label) + '</th><td><table class="in"><tr>' + cols.map(function (cl) { return '<th>' + esc_(cl.label) + '</th>'; }).join('') + '</tr>' + body + '</table></td></tr>';
      }
      return '<tr><th>' + esc_(fd.label) + '</th><td style="white-space:pre-wrap">' + esc_(fmt(fd, v)) + '</td></tr>';
    }).join('');
  }
  function pdf(d, st, form) {
    var line = st.map(function (r) {
      return '<td><div class="lb">' + esc_(r.label) + (truthy_(r.locked) ? ' (고정)' : '') + '</div><div class="nm">' + esc_(r.approverName) + '</div><div class="ss">' +
        esc_(STEP_TXT[r.status] || r.status) + '<br>' + esc_(String(r.actedAt || '').slice(0, 10)) + '</div></td>';
    }).join('');
    var comments = st.filter(function (r) { return r.comment; }).map(function (r) { return '<li>' + esc_(r.approverName) + ': ' + esc_(r.comment) + '</li>'; }).join('');
    var html = '<html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:11px;color:#111}h1{font-size:18px;margin:0 0 4px}' +
      '.meta{color:#555;margin-bottom:10px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px;vertical-align:top;text-align:left}' +
      'th{background:#f2f4f7;width:22%}.line td{text-align:center;width:auto}.lb{font-size:10px;color:#555}.nm{font-weight:bold;margin:3px 0}.ss{font-size:10px}' +
      'table.in th{width:auto}</style></head><body>' +
      '<h1>' + esc_(form.name || d.formName) + '</h1><div class="meta">문서번호 ' + esc_(d.docNo) + ' · 기안자 ' + esc_(d.authorName) + ' (' + esc_(d.team) + ') · 상신 ' +
      esc_(String(d.submittedAt).slice(0, 10)) + ' · 완료 ' + esc_(String(d.doneAt).slice(0, 10)) + '</div>' +
      '<table class="line"><tr>' + line + '</tr></table><br><table><tr><th>제목</th><td>' + esc_(d.title) + '</td></tr>' + fieldsHtml(form, d.data || {}) +
      '<tr><th>첨부</th><td>' + (d.files || []).map(function (f) { return esc_(f.name); }).join('<br>') + '</td></tr></table>' +
      (comments ? '<p><b>결재 의견</b></p><ul>' + comments + '</ul>' : '') + '</body></html>';
    var blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf').setName(safeName(d.docNo + '_' + d.title) + '.pdf');
    var folder = sub(sub(root(), d.company || '라브'), String(d.submittedAt || nowIso_()).slice(0, 7));
    return folder.createFile(blob).getId();
  }

  // ---------- 메일 ----------
  function mail(to, subject, html) {
    try { MailApp.sendEmail({ to: to, subject: '[라이브 전자결재] ' + subject, htmlBody: html, name: '라이브 전자결재' }); }
    catch (e) { console.error('mail fail', to, e); }
  }
  function notify(to, d, what) {
    var url = (prop_('APP_URL') || '') + '#/doc/' + d.docId;
    mail(to, what + ' - ' + d.title,
      '<p><b>' + esc_(what) + '</b></p><p>' + esc_(d.docNo || '') + ' ' + esc_(d.title) + '<br>' + esc_(d.formName) + ' · 기안자 ' + esc_(d.authorName) +
      (d.amount ? ' · ' + Number(d.amount).toLocaleString('ko-KR') + '원' : '') + '</p><p><a href="' + url + '">문서 열기</a></p>');
  }

  return { upload: upload, checkFiles: checkFiles, file: file, pdf: pdf, mail: mail, notify: notify };
})();

// ===== Setup.gs =====
/**
 * 최초 설치와 기본 데이터. setup()은 여러 번 실행해도 안전하다(있는 것은 건드리지 않음).
 * 서식 추가·수정은 코드가 아니라 DB 시트 Forms 탭에서 한다. (fields 열 = JSON)
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ALLOWED_DOMAINS')) props.setProperty('ALLOWED_DOMAINS', 'liveorals.com,liveliveh.com');

  // 1) 폴더
  var rootId = props.getProperty('ROOT_FOLDER_ID'), root;
  try { root = rootId ? DriveApp.getFolderById(rootId) : null; } catch (e) { root = null; }
  if (!root) { root = DriveApp.createFolder('라이브 전자결재'); props.setProperty('ROOT_FOLDER_ID', root.getId()); }

  // 2) DB 시트
  var ss, id = props.getProperty('DB_ID');
  try { ss = id ? SpreadsheetApp.openById(id) : null; } catch (e) { ss = null; }
  if (!ss) {
    ss = SpreadsheetApp.create('라이브 전자결재 DB');
    props.setProperty('DB_ID', ss.getId());
    DriveApp.getFileById(ss.getId()).moveTo(root);
  }
  Object.keys(SCHEMA).forEach(function (name) {
    var s = ss.getSheetByName(name) || ss.insertSheet(name), cols = SCHEMA[name];
    var have = s.getLastColumn() ? s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0] : [];
    if (have.length < cols.length) s.getRange(1, 1, 1, cols.length).setValues([cols]); // 새 열은 뒤에 붙는다
    s.setFrozenRows(1);
    s.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#eef2ff');
  });
  ['Sheet1', '시트1'].forEach(function (n) { var s = ss.getSheetByName(n); if (s && ss.getSheets().length > 1) ss.deleteSheet(s); });
  Db.reset();

  // 3) 기본 데이터 (비어 있을 때만)
  if (!Db.rows('Config').length) Db.insertMany('Config', SEED_CONFIG);
  if (!Db.rows('Teams').length) Db.insertMany('Teams', SEED_TEAMS);
  if (!Db.rows('Forms').length) Db.insertMany('Forms', SEED_FORMS);

  // 4) 실행 계정을 관리자로
  var me = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!Db.one('Users', 'email', me)) {
    Db.insert('Users', { email: me, name: '관리자', company: '라브', team: '개발팀', title: '', isLeader: '', roles: 'admin', status: 'active', createdAt: nowIso_(), updatedAt: nowIso_() });
  }

  // 5) 매일 09:00 트리거 (리마인드, 자동 승인)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Seoul').create();

  Logger.log('DB 시트: ' + ss.getUrl());
  Logger.log('폴더: ' + root.getUrl());
  Logger.log('남은 일: 스크립트 속성에 CLIENT_ID, APP_URL 입력 → 웹 앱 배포');
}

function dailyJob() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { Engine.daily(); } finally { lock.releaseLock(); }
}

/** 권한 승인 창을 다시 띄우거나 연결을 시험할 때 실행 */
function testSetup() {
  Logger.log('DB: ' + Db.ss().getName() + ' / 사용자 ' + Db.rows('Users').length + '명 / 서식 ' + Db.rows('Forms').length + '개');
  Logger.log('CLIENT_ID 설정: ' + (prop_('CLIENT_ID') ? '예' : '아니오') + ' / APP_URL: ' + (prop_('APP_URL') || '(없음)'));
}

var SEED_CONFIG = [
  { key: 'appName', value: '라이브 전자결재', note: '화면 이름' },
  { key: 'docPrefix', value: '라브', note: '문서번호 앞자리 (라브-YYYYMMDD-지출-001)' },
  { key: 'financeLabel', value: '협조', note: '재무 자동 단계 이름' },
  { key: 'financePosition', value: 'beforeLast', note: '재무 협조 위치: first / beforeLast(최종결재 바로 앞) / last' },
  { key: 'financeMode', value: 'AND', note: '재무 협조: AND=재무 담당 전원, OR=1명' },
  { key: 'remindDays', value: 2, note: '결재 대기 N일째부터 매일 09:00 리마인드 메일 (0=끔)' },
  { key: 'autoApproveDays', value: 0, note: 'N일 지나면 자동 승인 (0=끔, 재무 협조는 제외)' },
  { key: 'decideRules', value: '', note: '금액별 전결 기준 (추후 입력 예정)' },
  { key: 'guestMode', value: 'auto', note: '회사 외 구글 계정: auto=게스트 공간으로 자동 입장, off=막음' }
];

var SEED_TEAMS = [
  ['라브', '개발팀'], ['라브', '마케팅팀'], ['라브', '국내 영업팀'], ['라브', '영업지원팀'], ['라브', '디자인팀'], ['라브', '해외 영업팀'], ['라브', '김포 물류팀'],
  ['경영지원실', '인사팀'], ['경영지원실', '재무팀'], ['경영지원실', '시설팀'], ['대표', '대표']
].map(function (r, i) { return { company: r[0], team: r[1], parent: '', leaderEmail: '', order: i + 1 }; });

var EVIDENCE = ['전자세금계산서', '종이세금계산서', '계산서', '종이계산서', '현금영수증', '사업자지출증빙', '간이영수증', '카드영수증', '기부영수증', '기타', '증빙없음'];

var SEED_FORMS = [
  {
    formId: 'EXP', name: '지출결의서', kind: '지출', active: 'Y', order: 1, financeCoop: 'Y', attach: 'required_unless:evidence=증빙없음', amountField: 'amount',
    guide: '재무 협조(심미연·김민주3)는 자동으로 붙고 뺄 수 없습니다. 발주 건은 사전승인 기안을 참조 문서로 연결해 주세요.',
    fields: [
      { key: 'category', label: '구분', type: 'select', options: ['일반', '당일', '사후보고', '월말결산', '부서운영비'], required: true },
      { key: 'payee', label: '지급처', type: 'text', required: true },
      { key: 'amount', label: '금액(원, VAT 포함)', type: 'money', required: true },
      { key: 'payDate', label: '지급 예정일', type: 'date', required: true },
      { key: 'evidence', label: '증빙방식', type: 'select', options: EVIDENCE, required: true },
      { key: 'noEvidenceReason', label: '증빙없음 사유', type: 'textarea', required: true, showIf: { field: 'evidence', eq: '증빙없음' } },
      { key: 'account', label: '지급 계좌 (은행 / 계좌번호 / 예금주)', type: 'text' },
      { key: 'refs', label: '참조 문서 (발주 사전승인 기안 등)', type: 'docref' },
      { key: 'body', label: '내용', type: 'textarea', required: true }
    ],
    defaultLine: []
  },
  {
    formId: 'DRF', name: '기안서', kind: '기안', active: 'Y', order: 2, financeCoop: '', attach: 'optional', amountField: 'amount',
    guide: '발주 사전승인, 외근·출장, 추가근무, 교육·회식 등.',
    fields: [
      { key: 'category', label: '구분', type: 'select', options: ['발주 사전승인', '외근·출장', '추가근무', '교육·회식', '계약', '기타'], required: true },
      { key: 'startDate', label: '시작일', type: 'date' },
      { key: 'endDate', label: '종료일', type: 'date' },
      { key: 'amount', label: '예상 금액(원)', type: 'money' },
      { key: 'body', label: '내용', type: 'textarea', required: true }
    ],
    defaultLine: []
  },
  {
    formId: 'SHP', name: '출고요청서', kind: '출고', active: 'Y', order: 3, financeCoop: '', attach: 'optional', amountField: 'costAmount',
    guide: '같은 출고 건은 한 문서로 올려 주세요(품목은 표에 여러 줄).',
    fields: [
      { key: 'category', label: '출고 목적', type: 'select', options: ['공구 샘플', '인플루언서', 'AS 교환', '영업', '거래처 발주', '기타'], required: true },
      { key: 'items', label: '품목', type: 'table', required: true, columns: [{ key: 'name', label: '품목' }, { key: 'option', label: '옵션' }, { key: 'qty', label: '수량' }] },
      { key: 'receiver', label: '받는 곳 (이름 / 연락처 / 주소)', type: 'textarea', required: true },
      { key: 'method', label: '발송 방법', type: 'select', options: ['택배', '퀵', '화물·차량', '직접 전달'], required: true },
      { key: 'shipDate', label: '출고 희망일', type: 'date', required: true },
      { key: 'cost', label: '비용 발생', type: 'select', options: ['없음', '있음'], required: true },
      { key: 'costAmount', label: '비용(원)', type: 'money', required: true, showIf: { field: 'cost', eq: '있음' } },
      { key: 'body', label: '메모', type: 'textarea' }
    ],
    defaultLine: []
  }
];

/**
 * 마이라이브 이관 준비 (지금은 사용 안 함).
 * 나중에 마이라이브 문서를 CSV/JSON으로 뽑아 importLegacy(rows)로 Legacy 탭에 넣는다.
 * rows 형식 = SCHEMA.Legacy 열 이름을 키로 갖는 객체 배열. legacyId(마이라이브 문서 idx)가 같으면 건너뛴다.
 * 새 문서(Docs)와 섞지 않으므로 이관해도 결재 엔진·목록 속도에 영향이 없다.
 */
var Legacy = (function () {
  function importRows(rows) {
    var have = {};
    Db.rows('Legacy').forEach(function (r) { have[String(r.legacyId)] = 1; });
    var add = rows.filter(function (r) { return r.legacyId && !have[String(r.legacyId)]; })
      .map(function (r) { r.importedAt = nowIso_(); return r; });
    for (var i = 0; i < add.length; i += 500) Db.insertMany('Legacy', add.slice(i, i + 500));
    return { added: add.length, skipped: rows.length - add.length };
  }
  function search(d, c) {
    var admin = Engine._has(c.user, 'admin') || Engine._has(c.user, 'finance');
    var q = String(d.q || '').trim().toLowerCase();
    return Db.rows('Legacy').filter(function (r) {
      if (!admin && r.author !== c.user.name) return false;
      return !q || [r.legacyNo, r.title, r.author, r.formName].join(' ').toLowerCase().indexOf(q) >= 0;
    }).slice(0, 200).map(Db.strip);
  }
  return { importRows: importRows, search: search };
})();
function importLegacy(rows) { return Legacy.importRows(rows); }
