// 자동 생성 파일 (tools/build-demo.js). 직접 고치지 말 것.
// ===== Code.gs =====
/**
 * 라브 전자결재 v0.3 - API 진입점과 로그인 검증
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
var PUBLIC_ACTIONS = { me: 1, teams: 1, register: 1, login: 1 };
// 데이터를 바꾸는 동작은 잠금(LockService) 안에서 실행
var WRITE_ACTIONS = {
  payMasterSync: 1, payMasterCreate: 1, payMasterLink: 1, certRequest: 1, certIssue: 1, sealUpload: 1, hrSet: 1,
  register: 1, save: 1, submit: 1, act: 1, bulkApprove: 1, withdraw: 1, addApprover: 1,
  comment: 1, remove: 1, lineSave: 1, lineDelete: 1, adminUpdateUser: 1, adminBulk: 1, teamSave: 1, orgSave: 1, visReset: 1, optionsImport: 1, costRun: 1, legacyImport: 1, cfgSet: 1, attachFolderSave: 1, docEdit: 1, adminUpdateUsers: 1, sampleLoad: 1, sampleClear: 1, notifyMute: 1, shipFlowSet: 1, flowDocSet: 1, mailSet: 1, dbFlush: 1, shipFinanceClean: 1, shipLineSet: 1, notifyUserSet: 1, flowMatch: 1, shipFlowTest: 1, reqFlowTest: 1, legacyCheck: 1, legacyImport: 1, legacyClear: 1, drivesSync: 1, drivesFind: 1, drivesMigrate: 1, drivesDeleteOld: 1, shipCheck: 1, shipResync: 1, shipCleanClosed: 1, shareSet: 1, prefsSave: 1, guideSave: 1, reqSave: 1, reqAct: 1, addrSave: 1, addrDelete: 1,
  mapImport: 1, mapLink: 1, mapReqSave: 1, mapReqSet: 1, mapIgnore: 1, mapSetup: 1, stepSkipPerson: 1, userLeaveSync: 1, userJoinSync: 1, b2bSetup: 1, inbSetup: 1, hospRun: 1, hospFormat: 1, finLastFix: 1, payMark: 1, payReopen: 1, lateAttach: 1, lateRun: 1, costMylive: 1, flowRoster: 1, inbLines: 1, inbEcountSet: 1, usRecv: 1, usSetup: 1
};

var ROUTES = {
  me: function (d, c) { return { email: c.email, name: c.name, user: c.user ? Engine.publicUser(c.user) : null }; },
  // v0.21 로그인 키: 구글 확인(처음 한 번) 뒤 서버가 서명한 30일 키를 준다. 쓰는 동안 하루마다 자동 연장 (doPost sess)
  login: function (d, c) { return { token: issueSession_(c.email, c.name), days: sessDays_() }; },
  sessionRevoke: function (d, c) { return sessionRevoke_(d, c); },
  teams: function () { return Org.publicTeams(); },
  register: function (d, c) { return Org.register(d, c); },
  boot: function (d, c) { var b = Engine.boot(c); if (d.withDash && !b.guest) b.dash = Dash.mine(d, c); if (typeof ProdMap !== 'undefined') b.prodMap = ProdMap.bootInfo(c); if (typeof Inb !== 'undefined') b.inbBoard = Inb.canBoard(c); return b; },
  payMasterGet: function (d, c) { return PayMaster.get(d, c); },
  payMasterSync: function (d, c) { return PayMaster.sync(d, c); },
  payMasterCreate: function (d, c) { return PayMaster.create(d, c); },
  payMasterLink: function (d, c) { return PayMaster.link(d, c); },
  payMasterShare: function (d, c) { return PayMaster.share(d, c); },
  formsUpgrade: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); var r = upgradeForms14_(); var r22 = upgradeForms22_(); var r23 = upgradeCert23_(); var shpBulk = Ship.ensureForm(); Db.flush(); return { forms14: r, forms22: r22, forms23: r23, shpBulk: shpBulk }; },
  sealUpload: function (d, c) { return Cert.sealUpload(d, c); },
  hrList: function (d, c) { return Cert.hrList(d, c); },
  hrSet: function (d, c) { return Cert.hrSet(d, c); },
  certRequest: function (d, c) { return Cert.request(d, c); },
  certMine: function (d, c) { return Cert.mine(d, c); },
  certQueue: function (d, c) { return Cert.queue(d, c); },
  certIssue: function (d, c) { return Cert.issue(d, c); },
  certDownload: function (d, c) { return Cert.download(d, c); },
  dbFlush: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); Db.flush(); return { ok: true }; },
  // v0.27 속도 1단계: 트리거 설치(warmCache 5분 + DB 시트 onChange) / 캐시 상태 보기·대조 (최고관리자)
  perfSetup: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return perfSetup(); },
  perfStatus: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return { triggers: perfTriggers_(), warm: Db.warm(WARM_TABS, !!d.verify) }; },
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
  adminUsers: function (d, c) { return Org.users(c); },
  userLog: function (d, c) { return Org.userLog(d, c); },
  adminUpdateUser: function (d, c) { return Org.saveUser(d, c); },
  adminBulk: function (d, c) { return Org.bulk(d, c); },
  orgChart: function (d, c) { return Org.chart(c); },
  teamSave: function (d, c) { return Org.teamSave(d, c); },
  orgSave: function (d, c) { return Org.orgSave(d, c); },
  attachFolderSave: function (d, c) { return Org.attachFolderSave(d, c); },
  docEdit: function (d, c) { return Engine.docEdit(d, c); },
  payMark: function (d, c) { return Engine.payMark(d, c); }, // v0.24 재무 업체별 이체 완료
  lateAttach: function (d, c) { return Engine.lateAttach(d, c); }, // v0.29 세금계산서 후발행 증빙 추가 (추가만)
  lateRun: function (d, c) { return Engine.lateRun(d, c); }, // v0.29 후발행 알림 지금 실행 (최고관리자, dry 기본)
  payReopen: function (d, c) { return Engine.payReopen(d, c); }, // v0.24.1 완료된 지결을 재무 협조 차례로 되돌림 (최고관리자)
  finLastFix: function (d, c) { return Engine.finLastFix(d, c); }, // v0.23 재무 협조를 대표 결재 뒤로 (최고관리자, dry 기본)
  adminUpdateUsers: function (d, c) { return Org.saveUsers(d, c); },
  sampleLoad: function (d, c) { return Engine.sampleLoad(d, c); },
  sampleClear: function (d, c) { return Engine.sampleClear(d, c); },
  flowMatch: function (d, c) { return Notify.flowMatch(c); },
  flowRoster: function (d, c) { return Org.flowRoster(d, c); }, // v0.35 플로우 회사조직도에 없는 인원 = 퇴사 처리 (최고관리자, dry 기본)
  notifyUserSet: function (d, c) { return Notify.userSet(d, c); },
  shipLineSet: function (d, c) { return Engine.shipLineSet(d, c); },
  stepSkipPerson: function (d, c) { return Engine.skipPerson(d, c); },
  userLeaveSync: function (d, c) { return Engine.leaveSync(d, c); },
  userJoinSync: function (d, c) { return Engine.joinSync(d, c); }, // v0.44 재무팀·인사팀 담당 자동 연결 다시 실행 (최고관리자, dry 기본)
  shipFinanceClean: function (d, c) { return Engine.shipFinanceClean(d, c); },
  mailSet: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); if (d.off !== undefined) Db.setCfg('mailOff', d.off ? '1' : '', '메일 알림 끔: 1=플로우로 받는 사람에게는 메일을 보내지 않음 (플로우 계정이 없는 사람만 메일)'); var all = Db.rows('Users').filter(function (u) { return u.status === 'active' && !Org.isGuest(u); }); return { off: String(Db.cfg('mailOff', '')) === '1', mailOnly: all.filter(function (u) { return !Notify.flowReachable(u.email); }).map(function (u) { return u.name; }) }; },
  flowDocSet: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); if (d.on !== undefined) Db.setCfg('flowDocOn', d.on ? '1' : '', '결재 알림(요청·반려·완료 등)을 플로우 알림봇 개인 메시지로도 보냄: 1=켜짐'); return { on: String(Db.cfg('flowDocOn', '')) === '1', reqOn: String(Db.cfg('reqFlowOn', '1')) !== '0', key: !!prop_('FLOW_API_KEY'), bot: !!prop_('FLOW_BOT_ID') }; },
  shipFlowSet: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); if (d.on !== undefined) Db.setCfg('shipFlowOn', d.on ? '1' : '', '출고요청 승인 시 플로우 물류 소통방 알림: 1=켜짐'); if (d.mention !== undefined) Db.setCfg('shipFlowMention', String(d.mention || ''), '플로우 알림에 멘션할 이름(쉼표)'); return { on: String(Db.cfg('shipFlowOn', '')) === '1', mention: String(Db.cfg('shipFlowMention', '이정호,최형철')), hook: !!prop_('FLOW_SHIP_HOOK'), token: !!prop_('FLOW_SHIP_TOKEN') }; },
  shipFlowTest: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); var x = Db.one('Docs', 'docId', d.docId); if (!x || x.formId !== 'SHP') throw err_('invalid', '출고요청서가 아닙니다'); return Ship.flowTest(x) || { info: '보내지 않음 (ShipLog 확인)' }; },
  reqFlowTest: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); var r = Db.one('Requests', 'reqId', d.reqId); if (!r) throw err_('invalid', '요청을 찾을 수 없습니다'); var to = d.to || r.status; if (d.toSelf) r = Object.assign({}, r, { requester: c.email, requesterName: c.user.name }); return d.preview ? { text: Notify.reqText(r, to, r.response, r.release, c.user.name) } : Notify.reqResult(r, to, r.response, r.release, c, { force: true }); },
  shipFlowPreview: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); var x = Db.one('Docs', 'docId', d.docId); if (!x || x.formId !== 'SHP') throw err_('invalid', '출고요청서가 아닙니다'); return { text: Ship.flowText(x) }; },
  notifyMute: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); Db.setCfg('notifyMute', d.on ? '1' : '', '알림(메일·메신저) 일시 중지: 1=중지 (시험할 때만)'); return { mute: !!d.on }; },
  legacyCheck: function (d, c) { return Engine.legacyCheck(d, c); },
  legacyImport: function (d, c) { return Engine.legacyImport(d, c); },
  legacyClear: function (d, c) { return Engine.legacyClear(d, c); },
  drivesSync: function (d, c) { var r = Drives.syncAll(c); r.chart = Org.chart(c); return r; },
  drivesFind: function (d, c) { return Drives.findDrives(c, d); },
  drivesMigrate: function (d, c) { return Drives.migrateToSecure(c, d); },
  drivesDeleteOld: function (d, c) { return Drives.deleteOld(c, d); },
  drivesStatus: function (d, c) { return Drives.status(c); },
  shipCheck: function (d, c) { return Ship.check(c); },
  shipResync: function (d, c) { return Ship.resync(d, c); },
  shipCleanClosed: function (d, c) { return Ship.cleanClosed(c); },
  shareSet: function (d, c) { return Engine.shareSet(d, c); },
  visReset: function (d, c) { return Engine.visReset(d, c); },
  optionsImport: function (d, c) { return Engine.optionsImport(d, c); },
  costPreview: function (d, c) { return Cost.preview(d, c); },
  cfgSet: function (d, c) { return Engine.cfgSet(d, c); },
  costRun: function (d, c) { return Cost.run(d, c); },
  costMylive: function (d, c) { return Cost.mylive(d, c); }, // v0.25 마이라이브 상신분(전자결재 시작 전날까지) → 비용 시트
  costKnown: function (d, c) { return Cost.known(d, c); },
  dashboard: function (d, c) { return Dash.mine(d, c); },
  report: function (d, c) { return Dash.report(d, c); },
  prefsSave: function (d, c) { return Org.prefsSave(d, c); },
  notifyStatus: function (d, c) { return Notify.status(c); },
  notifyTest: function (d, c) { return Notify.test(c); },
  legacySearch: function (d, c) { return Legacy.search(d, c); },
  guides: function (d, c) { return Engine.guides(c); },
  guideSave: function (d, c) { return Engine.guideSave(d, c); },
  requests: function (d, c) { return Engine.requests(d, c); },
  reqGet: function (d, c) { return Engine.reqGet(d, c); },
  reqSave: function (d, c) { return Engine.reqSave(d, c); },
  reqAct: function (d, c) { return Engine.reqAct(d, c); },
  // v0.18.4 내 주소록 (출고요청서 자주 보내는 곳)
  addrList: function (d, c) { return Ship.addrs(c); },
  addrSave: function (d, c) { return Ship.addrSave(d, c); },
  addrDelete: function (d, c) { return Ship.addrDelete(d, c); },
  // v0.19 상품 매핑 (이카운트 ↔ 이지어드민 ↔ 판매처 매칭, server/ProdMap.gs)
  mapGet: function (d, c) { return ProdMap.get(d, c); },
  mapImport: function (d, c) { return ProdMap.importAll(d, c); },
  mapLink: function (d, c) { return ProdMap.link(d, c); },
  mapReqSave: function (d, c) { return ProdMap.reqSave(d, c); },
  mapReqSet: function (d, c) { return ProdMap.reqSet(d, c); },
  mapIgnore: function (d, c) { return ProdMap.ignore(d, c); },
  mapSetup: function (d, c) { return ProdMap.setup(d, c); },
  // v0.20 공동구매 발주 서식 만들기·결재자 확인 (최고관리자)
  // v0.26 라이브치과 병원 출고 자동 상신: 연결 확인(읽기만) / 지금 실행(dry = 고르기만) (최고관리자)
  hospCheck: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return Hosp.check(); },
  hospFormat: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return Hosp.format(); },
  hospRun: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return Hosp.run({ dry: !!d.dry, site: d.site || '' }); },
  inbSetup: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return Inb.setup(d); }, // v0.31 입고 확인: 연결 키·웹앱 주소 저장, 서식·결재선 점검
  inbCatalogGet: function (d, c) { return Inb.catalogGet(d, c); }, // v0.39 입고 품목 카테고리·제품·발주 잔량
  inbLines: function (d, c) { return Inb.saveLines(d, c); }, // v0.39 최성민·이재명: 문서 안에서 품목·수량 입력
  inbBoard: function (d, c) { return Inb.board(d, c); }, // v0.39 입고 현황 (발주 대비 입고)
  inbEcountSet: function (d, c) { return Inb.ecountSet(d, c); }, // v0.39 17:00 루틴: 이카운트 구매입력 결과 기록
  usRecv: function (d, c) { return Usr.recvApi(d, c); }, // v0.41 미국법인 입금 요청서: 재무 입금 기록 추가·삭제
  usSetup: function (d, c) { return Usr.setup(d, c); }, // v0.41 미국법인·라브 입금 정보 고치기(재무·관리자), 서식·대장 시트(관리자)
  b2bSetup: function (d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return { form: B2b.ensureForm(), approvers: B2b.approvers(), secret: !!prop_('B2B_SECRET'), portal: !!prop_('B2B_PORTAL_URL') }; }
};

function doGet() {
  return json_({ ok: true, app: 'live-approval', version: VERSION });
}

var PROF_ = [];
function doPost(e) {
  var T0 = Date.now(); PROF_ = [];
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'bad_request' }); }
  var lock = null, done = false;
  try {
    if ((req.action === 'inbIntake' || req.action === 'inbUpdate' || req.action === 'inbStatus' || req.action === 'inbCatalog' || req.action === 'inbNote')) { // v0.31 (v0.39 inbCatalog·inbNote) 입고 등록 웹앱(물류창고 거래명세서 사진)에서 오는 서버 간 호출 (server/Inb.gs)
      if (req.action !== 'inbStatus') { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      var inb = Inb.serve(req); done = true;
      return json_({ ok: true, data: inb });
    }
    if (req.action === 'b2bIntake' || req.action === 'b2bStatus') { // v0.20 B2B 발주 접수함(별도 웹앱)에서 오는 서버 간 호출: 구글 로그인 대신 공유 비밀값 (server/B2b.gs)
      if (req.action === 'b2bIntake') { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      var b2b = B2b.serve(req); done = true;
      return json_({ ok: true, data: b2b });
    }
    if (req.action === 'flowSubCreate' || req.action === 'flowSubConfig' || req.action === 'flowSubApi' || req.action === 'flowSubRotate') { // v0.32 외부 자동화(채널톡 ALF)가 플로우 하위업무를 만드는 서버 간 호출: 구글 로그인 대신 공유 비밀값 (server/FlowSub.gs)
      lock = LockService.getScriptLock(); lock.waitLock(20000);
      var fsub = FlowSub.serve(req); done = true;
      return json_({ ok: true, data: fsub });
    }
    var auth = verifyToken_(req.token); PROF_.push('auth ' + (Date.now() - T0) + 'ms');
    var fn = ROUTES[req.action];
    if (!fn) throw err_('unknown_action', '알 수 없는 요청입니다');
    if (WRITE_ACTIONS[req.action]) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    var user = Db.one('Users', 'email', auth.email);
    if (auth.guest && !user) {
      // 게스트(회사 외 구글 계정)는 처음 로그인할 때 자동 등록. 게스트 공간만 쓸 수 있다.
      if (!lock) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      user = Db.one('Users', 'email', auth.email) || Engine.registerGuest(auth);
    }
    if (!PUBLIC_ACTIONS[req.action] && (!user || user.status !== 'active')) throw err_('not_active', '관리자 승인 후 사용할 수 있습니다');
    var ctx = { email: auth.email, name: auth.name, user: user };
    var T1 = Date.now(); var out = fn(req.data || {}, ctx); done = true; PROF_.push('fn ' + (Date.now() - T1) + 'ms', 'total ' + (Date.now() - T0) + 'ms');
    var resp = req.prof ? { ok: true, data: out, _prof: PROF_ } : { ok: true, data: out };
    // 구글 토큰으로 온 요청(옛 화면·처음 로그인)이나 하루 넘은 로그인 키는 새 키로 바꿔 준다 → 쓰는 동안은 만료되지 않음
    if (req.action !== 'login' && (auth.via === 'google' || auth.renew)) resp.sess = issueSession_(auth.email, auth.name);
    return json_(resp);
  } catch (x) {
    if (!x.code) console.error(x && x.stack ? x.stack : x);
    return json_({ ok: false, error: x.code || 'server_error', message: x.code ? x.message : '서버 오류: ' + (x.message || x) });
  } finally {
    // v0.27 잠금 풀기 전에 쓴 내용을 시트에 반영하고 캐시를 새 내용으로 (읽기만 한 요청은 할 일 없음)
    dbCommit_(done);
    if (lock) lock.releaseLock();
  }
}

/**
 * 구글 로그인 ID 토큰 검증. 로그인은 지메일(@gmail.com)과 회사 계정(@liveorals.com, @liveliveh.com)만 허용한다.
 * 이 목록에 있는 계정도 처음에는 '승인 대기'이고, 최고관리자가 승인해야 쓸 수 있다.
 */
var COMPANY_DOMAINS = ['liveorals.com', 'liveliveh.com'];
var GMAIL_DOMAINS = ['gmail.com', 'googlemail.com'];
function verifyToken_(token) {
  if (!token) throw err_('auth_required', '로그인이 필요합니다');
  if (String(token).indexOf(SESS_PREFIX) === 0) return verifySession_(token);
  var key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw err_('auth_expired', '로그인이 만료되었습니다');
  var t = JSON.parse(res.getContentText());
  var email = String(t.email || '').toLowerCase();
  var domain = email.split('@')[1] || '', hd = String(t.hd || '').toLowerCase();
  if (t.aud !== prop_('CLIENT_ID')) throw err_('auth_bad_client', '다른 앱의 로그인 정보입니다');
  if (String(t.email_verified) !== 'true') throw err_('auth_unverified', '확인되지 않은 계정입니다');
  // liveorals.com은 liveliveh.com 조직의 보조 도메인이라 hd가 다를 수 있어 둘 다 회사 목록에 있으면 통과
  var company = COMPANY_DOMAINS.indexOf(domain) >= 0 && COMPANY_DOMAINS.indexOf(hd) >= 0;
  var gmail = GMAIL_DOMAINS.indexOf(domain) >= 0 && !hd;
  if (!company && !gmail) throw err_('auth_domain', '지메일(@gmail.com) 또는 회사 계정(@liveorals.com, @liveliveh.com)으로만 로그인할 수 있습니다');
  // guestMode=auto 이면 지메일 처음 로그인 사람은 승인 없이 게스트 공간으로 (기본값 off = 최고관리자 승인)
  var out = { email: email, name: t.name || email, guest: gmail && String(Db.cfg('guestMode', 'off')) === 'auto', via: 'google' };
  var ttl = Math.max(60, Math.min(3000, Number(t.exp) - Math.floor(Date.now() / 1000) - 60));
  cache.put(key, JSON.stringify(out), ttl);
  return out;
}

/**
 * v0.21 로그인 키 (MCP 연결처럼 '한 번 허용 → 계속 로그인').
 * 모양: las.<내용 base64url>.<서명 base64url>. 내용 = {email, name, iat, exp} (JWT처럼 화면이 email·exp를 읽을 수 있음).
 * 서명 = HMAC-SHA256(내용, 스크립트 속성 SESSION_SECRET, 없으면 처음 쓸 때 자동 생성). 비밀값을 바꾸면 모든 키가 무효.
 * 기간 = Config sessionDays(기본 30일). iat가 하루 넘으면 응답마다 새 키(sess)로 연장.
 * 강제 로그아웃 = sessionRevoke {email?} → 스크립트 속성 SESS_REV_<email> 또는 SESS_MIN_IAT (그 시각 이전 키 거부).
 * 퇴사·사용 중지는 원래대로 요청마다 Users 상태로 막힌다.
 */
var SESS_PREFIX = 'las.';
function sessSecret_() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('SESSION_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SESSION_SECRET', s); }
  return s;
}
function sessDays_() { var n = Number(Db.cfg('sessionDays', 30)); return n >= 1 && n <= 365 ? n : 30; }
function b64u_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function asciiBytes_(s) { var b = []; for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i)); return b; }
function sessSign_(body) { return b64u_(Utilities.computeHmacSha256Signature(body, sessSecret_())); }
function sameStr_(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
function issueSession_(email, name) {
  var now = Math.floor(Date.now() / 1000);
  // 한글 이름도 화면의 atob로 읽히게 \uXXXX로 바꿔 ASCII만 남긴다
  var json = JSON.stringify({ email: email, name: name || email, iat: now, exp: now + sessDays_() * 86400 })
    .replace(/[\u0080-\uffff]/g, function (ch) { return '\\u' + ('000' + ch.charCodeAt(0).toString(16)).slice(-4); });
  var body = b64u_(asciiBytes_(json));
  return SESS_PREFIX + body + '.' + sessSign_(body);
}
function verifySession_(token) {
  var parts = String(token).split('.');
  if (parts.length !== 3 || !sameStr_(sessSign_(parts[1]), parts[2])) throw err_('auth_expired', '로그인 정보가 올바르지 않습니다. 다시 로그인해 주세요');
  var p;
  try {
    var s = parts[1].replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    p = JSON.parse(Array.prototype.map.call(Utilities.base64Decode(s), function (b) { return String.fromCharCode(b & 255); }).join(''));
  } catch (x) { throw err_('auth_expired', '로그인 정보가 올바르지 않습니다. 다시 로그인해 주세요'); }
  var now = Math.floor(Date.now() / 1000), email = String(p.email || '').toLowerCase();
  if (!email || !(Number(p.exp) > now)) throw err_('auth_expired', '로그인이 만료되었습니다');
  var props = PropertiesService.getScriptProperties();
  var rev = Math.max(Number(props.getProperty('SESS_MIN_IAT') || 0), Number(props.getProperty('SESS_REV_' + email) || 0));
  if (Number(p.iat) < rev) throw err_('auth_expired', '다시 로그인해 주세요');
  var gmail = GMAIL_DOMAINS.indexOf(email.split('@')[1] || '') >= 0;
  return { email: email, name: p.name || email, guest: gmail && String(Db.cfg('guestMode', 'off')) === 'auto', via: 'session', renew: now - Number(p.iat) > 86400 };
}
/** 강제 로그아웃 (최고관리자): {email} 한 명, 없으면 전원. 지금 이전에 받은 로그인 키를 모두 거부한다. */
function sessionRevoke_(d, c) {
  if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
  var at = String(Math.floor(Date.now() / 1000)), email = String(d.email || '').trim().toLowerCase();
  PropertiesService.getScriptProperties().setProperty(email ? 'SESS_REV_' + email : 'SESS_MIN_IAT', at);
  return { email: email || '(전원)', at: at };
}

function err_(code, msg) { var e = new Error(msg || code); e.code = code; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function nowIso_() { return new Date().toISOString(); }
function truthy_(v) { return v === true || /^(y|yes|true|1|o)$/i.test(String(v == null ? '' : v).trim()); }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }


/** v0.14 서식 칸 조건: { field, eq: 값 또는 [값...] } / { field, ne: 값 또는 [값...] }. 없으면 true */
function condOk_(c, data) {
  if (!c) return true;
  var v = String((data || {})[c.field] == null ? '' : data[c.field]);
  if (c.eq !== undefined) return [].concat(c.eq).map(String).indexOf(v) >= 0;
  if (c.ne !== undefined) return [].concat(c.ne).map(String).indexOf(v) < 0;
  return true;
}
/** 서식 칸이 지금 보이는가 */
function fieldShown_(fd, data) { return condOk_(fd.showIf, data); }
/** 서식 칸이 지금 필수인가 (required + optionalIf / reqIf) */
function fieldReq_(fd, data) {
  if (fd.reqIf) return condOk_(fd.reqIf, data);
  return !!fd.required && !(fd.optionalIf && condOk_(fd.optionalIf, data));
}
/** 서식 칸 이름 (labelMap = { field, map: { 값: 이름 } }) */
function fieldLabel_(fd, data) {
  var m = fd.labelMap; if (!m) return fd.label;
  var v = String((data || {})[m.field] || ''); return (m.map && m.map[v]) || fd.label;
}

// ===== Db.gs =====
/**
 * 구글시트 저장소.
 * 규칙: 열은 SCHEMA 순서대로 읽는다. 새 열은 반드시 "맨 뒤에" 추가하고 setup()을 다시 실행한다.
 * 행은 지우지 않는다(상태값으로 표시). 그래야 행 번호가 바뀌지 않는다.
 */
var SCHEMA = {
  // 사용자: company/team은 화면에 보이는 이름(사업장·부서). 실제 연결은 orgId/teamId. roles = admin(최고관리자) ceo(대표) finance(재무) decide(전결) viewAll(전체 열람) editor(규칙 편집) guest
  Users: ['email', 'name', 'company', 'team', 'title', 'isLeader', 'roles', 'status', 'createdAt', 'updatedAt', 'orgId', 'teamId', 'approvedBy', 'approvedAt', 'notify', 'flowId',
    // v0.11 퇴사 기록: 퇴사 처리 때의 사업장·부서·직급을 그대로 남긴다 (나중에 부서 이름이 바뀌거나 없어져도 유지)
    'leftAt', 'leftBy', 'leftCompany', 'leftOrgId', 'leftTeam', 'leftTeamId', 'leftTitle',
    // v0.16 입사일 (재직증명서용, 인사팀이 관리자 모드에서 입력)
    'hireDate', 'certCompany'],
  // v0.11 인원 변경 이력 (승인·부서 이동·직급 변경·퇴사·복귀). 지우지 않고 쌓기만 한다
  UserLog: ['at', 'email', 'name', 'event', 'fromCompany', 'fromTeam', 'fromTeamId', 'toCompany', 'toTeam', 'toTeamId', 'fromTitle', 'toTitle', 'by', 'byName', 'note'],
  // 사업장(조직 단위). defaultVisibility: org(사업장 전체 공개) / team(부서만) / private(결재선·참조·지정 공유만). channel = 알림 기본 채널(flow / gchat / mail)
  Orgs: ['orgId', 'name', 'fullName', 'kind', 'prefix', 'defaultVisibility', 'channel', 'managed', 'order', 'active', 'note'],
  Teams: ['company', 'team', 'parent', 'leaderEmail', 'order', 'teamId', 'orgId', 'code', 'shareTeams', 'visibility', 'active', 'driveUrl', 'driveId'],
  ShipLog: ['at', 'docNo', 'event', 'ok', 'info'],
  // v0.17 재직증명서 신청·발급 (개인정보: 본인과 인사팀만 봅니다). 행은 지우지 않는다
  CertReq: ['reqId', 'createdAt', 'requester', 'requesterName', 'team', 'company', 'purpose', 'recipient', 'status', 'issuedAt', 'issuedBy', 'issuedByName', 'pdfFileId'],
  NotifyLog: ['at', 'to', 'channel', 'event', 'ok', 'info'],
  // 정해진 시각에 모아 보내는 사람(Users.notify.digest = [12, 16] 등)의 알림 대기열
  NotifyQueue: ['at', 'to', 'event', 'title', 'text', 'url', 'sentAt'],
  Forms: ['formId', 'name', 'kind', 'active', 'order', 'financeCoop', 'attach', 'amountField', 'guide', 'fields', 'defaultLine'],
  MyLines: ['lineId', 'owner', 'name', 'formId', 'steps', 'cc', 'order', 'updatedAt', 'shared'],
  // v0.18.4 내 주소록: 출고요청서 '자주 보내는 곳' (본인만 봄, 지우면 active=N). 탭은 처음 저장할 때 자동으로 만든다
  MyAddrs: ['addrId', 'owner', 'label', 'rname', 'phone', 'addr', 'uses', 'createdAt', 'updatedAt', 'active'],
  Docs: ['docId', 'docNo', 'formId', 'formName', 'kind', 'company', 'team', 'title', 'author', 'authorName', 'amount', 'category',
    'status', 'curSeq', 'data', 'files', 'cc', 'refs', 'line', 'pdfFileId', 'createdAt', 'submittedAt', 'doneAt', 'updatedAt',
    'source', 'legacyNo', 'legacyId', 'orgId', 'teamId', 'visibility', 'shareWith'],
  Steps: ['docId', 'seq', 'label', 'mode', 'approver', 'approverName', 'status', 'locked', 'actedAt', 'comment', 'pendingAt'],
  History: ['docId', 'at', 'actor', 'action', 'detail'],
  Comments: ['docId', 'at', 'author', 'authorName', 'text'],
  Config: ['key', 'value', 'note'],
  // 규칙·매뉴얼 (화면에서 관리자·재무가 고침, 고칠 때마다 GuideLog에 이력)
  Guides: ['guideId', 'title', 'formId', 'expType', 'summary', 'body', 'checklist', 'template', 'titleFormat', 'evidence', 'calc', 'order',
    'active', 'version', 'updatedAt', 'updatedBy', 'note'],
  GuideLog: ['guideId', 'version', 'at', 'by', 'byName', 'note', 'prev'],
  // 드롭다운 선택지 (list = 목록 이름, uses = 쓴 횟수. 많이 쓴 순서로 보인다. active=N 이면 숬김)
  Options: ['list', 'value', 'uses', 'builtin', 'active', 'updatedAt'],
  // 전자결재 개선 요청 (접수 → 검토 → 반영) + 상태·댓글 이력
  Requests: ['reqId', 'no', 'title', 'type', 'area', 'priority', 'body', 'status', 'requester', 'requesterName', 'space', 'assignee', 'release',
    'response', 'guideId', 'createdAt', 'updatedAt', 'resolvedAt'],
  RequestLog: ['reqId', 'at', 'by', 'byName', 'action', 'from', 'to', 'note'],
  // 마이라이브 기존 문서 보관용 (읽기 전용 아카이브, 이관할 때만 채움)
  Legacy: ['legacyId', 'legacyNo', 'company', 'kind', 'formName', 'title', 'author', 'createdAt', 'status', 'evidence', 'amount',
    'line', 'body', 'files', 'importedAt']
};
var JSON_COLS = { fields: 'a', defaultLine: 'a', steps: 'a', cc: 'a', files: 'a', refs: 'a', line: 'a', data: 'o', checklist: 'a', prev: 'o', managed: 'a', shareTeams: 'a', shareWith: 'a', notify: 'o' };

var Db = (function () {
  var ss_ = null, cache = {};

  function ss() { return ss_ || (ss_ = SpreadsheetApp.openById(prop_('DB_ID'))); }
  var sheets_ = {};
  function sheet(name) {
    var s = sheets_[name] || ss().getSheetByName(name);
    if (!s) throw err_('no_sheet', 'DB 탭이 없습니다: ' + name + ' (setup 실행 필요)');
    sheets_[name] = s;
    return s;
  }
  /** v0.27 탭 전체를 한 번에 읽기 (getLastRow + getRange 두 번 대신 getDataRange 한 번). 열 수는 SCHEMA에 맞춘다 */
  function readSheet(name) {
    var s = sheet(name), w = SCHEMA[name].length;
    if (typeof s.getDataRange === 'function') {
      var all = s.getDataRange().getValues(); all.shift();
      return all.map(function (r) { if (r.length === w) return r; r = r.slice(0, w); while (r.length < w) r.push(''); return r; });
    }
    var n = s.getLastRow() - 1;
    return n > 0 ? s.getRange(2, 1, n, w).getValues() : [];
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
  // ---------- 빠르게 읽기: 시트 내용을 CacheService 에 보관 (쓰면 그 탭의 버전을 바꿔 바로 무효화) ----------
  // v0.27 (2026-12-17 속도 1단계): 보관 10분 → 6시간. 요청이 끝날 때 commit()이 시트 반영(flush) 뒤 버전을 한 번 더 바꾸고,
  // 이 요청이 고친 줄만 시트에서 다시 읽어 새 버전으로 캐시를 채운다(쓰기 뒤에도 다음 사람이 시트를 다시 읽지 않음).
  // 사람이 시트를 직접 고치면 onChange 트리거(dbSheetChanged)가 전체 캐시를 비우고, warmCache(5분)가 채우며 30분마다 시트와 대조한다.
  var CP = 'db4:', TTL = 21600, CHUNK = 24000, vers = null, metas = {}, pre = null;
  // raw = 이 요청이 읽은 탭 원본 값, base = 읽을 때 버전, mine = 이 요청이 마지막으로 정한 버전, bad = 그 사이 다른 실행이 버전을 바꿈,
  // dirty = 읽은 뒤 고친 줄 번호, written = 이 요청에서 쓴 탭, wrote = 이 요청이 캐시에 넣은 조각 {v, n}
  var raw = {}, base = {}, mine = {}, bad = {}, dirty = {}, written = {}, wrote = {}, flushAll = false;
  function cc() { try { return typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null; } catch (e) { return null; } }
  function cacheOff() { return String(prop_('DB_CACHE') || '') === 'off'; }
  /** 요청마다 한 번: 모든 탭의 버전과 캐시 목록을 한 번에 읽는다 */
  function versions() {
    if (vers) return vers;
    vers = {}; metas = {};
    var c = cc(); if (!c || cacheOff()) return vers;
    var names = Object.keys(SCHEMA), keys = [];
    names.forEach(function (n) { keys.push(CP + 'v:' + n, CP + 'm:' + n); });
    var got = {}; try { got = c.getAll(keys) || {}; } catch (e) { got = {}; }
    var fresh = {};
    names.forEach(function (n) {
      var v = got[CP + 'v:' + n]; if (!v) { v = String(Date.now()) + n.length; fresh[CP + 'v:' + n] = v; } vers[n] = v;
      try { var m = JSON.parse(got[CP + 'm:' + n] || 'null'); if (m && m.v === v) metas[n] = m.n; } catch (e) { /* 무시 */ }
    });
    try { if (Object.keys(fresh).length) c.putAll(fresh, 21600); } catch (e) { /* 무시 */ }
    return vers;
  }
  /** 캐시에 있는 탭 내용을 한 번에 받아 둔다 (탭마다 따로 부르지 않음) */
  function prefetch() {
    if (pre) return pre;
    pre = {};
    var c = cc(); if (!c || cacheOff()) return pre;
    versions();
    var keys = [];
    Object.keys(metas).forEach(function (n) { for (var i = 0; i < metas[n]; i++) keys.push(CP + 'd:' + n + ':' + vers[n] + ':' + i); });
    if (!keys.length) return pre;
    var got = {}; try { got = c.getAll(keys) || {}; } catch (e) { got = {}; }
    Object.keys(metas).forEach(function (n) {
      var parts = [];
      for (var i = 0; i < metas[n]; i++) { var p = got[CP + 'd:' + n + ':' + vers[n] + ':' + i]; if (p == null) return; parts.push(p); }
      try { pre[n] = JSON.parse(parts.join('')); } catch (e) { /* 무시 */ }
    });
    return pre;
  }
  function chunkKeys(name, ver, n) { var k = []; for (var i = 0; i < n; i++) k.push(CP + 'd:' + name + ':' + ver + ':' + i); return k; }
  function bump(name) {
    written[name] = 1;
    var c = cc(); if (!c) return;
    // 이 요청이 읽은 뒤 다른 실행이 이 탭 버전을 바꿨으면 요청 끝에 캐시를 새로 채우지 않는다 (처음 쓸 때 한 번만 확인)
    if (raw[name] && !mine[name] && !bad[name] && !cacheOff()) { try { if (c.get(CP + 'v:' + name) !== base[name]) bad[name] = 1; } catch (e) { bad[name] = 1; } }
    var old = cacheOff() ? null : versions()[name], oldN = metas[name] || (wrote[name] && wrote[name].v === old ? wrote[name].n : 0);
    var v = String(Date.now()) + String(Math.floor(Math.random() * 1e6));
    try { c.put(CP + 'v:' + name, v, 21600); } catch (e) { /* 무시 */ }
    mine[name] = v;
    if (vers) vers[name] = v;
    delete metas[name]; if (pre) delete pre[name];
    // 옛 버전 조각은 바로 지운다 (보관이 길어져 캐시에 쓰레기가 쌓이지 않게)
    if (old && oldN && typeof c.removeAll === 'function') { try { c.removeAll(chunkKeys(name, old, oldN)); } catch (e) { /* 무시 */ } }
  }
  function cacheRead(name) {
    if (!cc() || cacheOff()) return null;
    var p = prefetch(); return p[name] || null;
  }
  function cacheWrite(name, vals) {
    var c = cc(); if (!c || cacheOff()) return;
    var v = versions()[name];
    try {
      var s = JSON.stringify(vals), o = {}, n = 0;
      for (var i = 0; i < s.length; i += CHUNK) { o[CP + 'd:' + name + ':' + v + ':' + n] = s.slice(i, i + CHUNK); n++; }
      if (n > 80) return; // 너무 크면 캐시하지 않음
      o[CP + 'm:' + name] = JSON.stringify({ v: v, n: n });
      c.putAll(o, TTL);
      wrote[name] = { v: v, n: n };
    } catch (e) { /* 캐시 실패는 무시 (시트에서 읽음) */ }
  }
  /** 시트를 직접 고쳤을 때 등: 모든 탭 캐시 무효화 */
  function flush() { Object.keys(SCHEMA).forEach(bump); cache = {}; raw = {}; flushAll = true; }

  /**
   * v0.27 요청(또는 트리거) 끝에 한 번: 쓴 내용을 시트에 반영(flush)한 뒤 쓴 탭의 버전을 다시 바꾼다
   * (반영 전에 읽은 다른 요청이 옛 내용을 최신 버전으로 캐시하는 것을 막음).
   * 이 요청이 그 탭을 읽었고 다른 실행이 끼어들지 않았으면, 고친 줄만 시트에서 다시 읽어 새 버전으로 캐시를 채운다.
   * ok=false(오류로 끝남)면 채우지 않고 무효화만 한다. 반환: {탭: 'fill' | 'drop'}
   */
  function commit(ok) {
    var names = Object.keys(written);
    if (!names.length && !flushAll) return null;
    try { if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush(); } catch (e) { /* 무시 */ }
    if (flushAll) names = Object.keys(SCHEMA);
    var c = cc(), out = {};
    names.forEach(function (name) {
      var can = ok !== false && !!c && !cacheOff() && !flushAll && !!raw[name] && !bad[name] && !!mine[name];
      if (can) { try { can = c.get(CP + 'v:' + name) === mine[name]; } catch (e) { can = false; } }
      if (can) {
        try {
          var rs = Object.keys(dirty[name] || {}).map(Number);
          if (rs.length) {
            var lo = Math.min.apply(null, rs), hi = Math.max.apply(null, rs), w = SCHEMA[name].length;
            if (lo < 2 || hi - 2 >= raw[name].length) can = false;
            else {
              var back = sheet(name).getRange(lo, 1, hi - lo + 1, w).getValues();
              for (var i = 0; i < back.length; i++) raw[name][lo - 2 + i] = back[i];
            }
          }
        } catch (e) { can = false; }
      }
      bump(name);
      if (can) { cacheWrite(name, raw[name]); out[name] = 'fill'; } else out[name] = 'drop';
    });
    written = {}; dirty = {}; flushAll = false;
    if (typeof PROF_ !== 'undefined') PROF_.push('commit ' + JSON.stringify(out));
    return out;
  }

  /**
   * v0.27 캐시 채우기 (warmCache 트리거). verify=false: 캐시에 없는 탭만 시트에서 읽어 채움.
   * verify=true: 시트를 읽어 캐시와 비교하고 다르면 새 버전으로 바꿔 채움 (읽는 동안 버전이 바뀌면 건너뜀). 반환 {탭: 상태}
   */
  function warm(names, verify) {
    var out = {}, c = cc();
    if (!c || cacheOff()) return { off: true };
    versions();
    (names || Object.keys(SCHEMA)).forEach(function (n) {
      if (!SCHEMA[n]) return;
      try {
        if (!verify) {
          var hit = !!cacheRead(n); rows(n);
          out[n] = (hit ? 'cache' : 'sheet') + ' ' + (wrote[n] ? wrote[n].n : (metas[n] || 0));
          return;
        }
        var vk = CP + 'v:' + n, v1 = c.get(vk);
        var fresh = readSheet(n), v2 = c.get(vk);
        if (!v1 || v1 !== v2) { out[n] = 'busy'; return; }
        var m = null; try { m = JSON.parse(c.get(CP + 'm:' + n) || 'null'); } catch (e) { m = null; }
        var same = false;
        if (m && m.v === v1) {
          var got = c.getAll(chunkKeys(n, v1, m.n)) || {}, parts = [];
          for (var i = 0; i < m.n; i++) { var p = got[CP + 'd:' + n + ':' + v1 + ':' + i]; if (p == null) { parts = null; break; } parts.push(p); }
          same = !!parts && parts.join('') === JSON.stringify(fresh);
          if (same) { out[n] = 'ok ' + m.n; return; }
        }
        vers[n] = v1; metas[n] = m && m.v === v1 ? m.n : 0;
        bump(n); cacheWrite(n, fresh);
        out[n] = (m && m.v === v1 ? 'fixed ' : 'filled ') + (wrote[n] ? wrote[n].n : 0);
      } catch (e) { out[n] = 'err ' + (e && e.message || e); }
    });
    written = {};
    return out;
  }

  function rows(name) {
    if (cache[name]) return cache[name];
    var t0 = Date.now(), cols = SCHEMA[name], src = 'cache';
    var vals = cacheRead(name);
    if (!vals) {
      src = 'sheet';
      vals = readSheet(name);
      cacheWrite(name, vals);
    }
    raw[name] = vals; base[name] = vers ? vers[name] : null; dirty[name] = {};
    cache[name] = vals.map(function (v, i) {
      var o = { _row: i + 2 };
      cols.forEach(function (c, j) { o[c] = decode(c, v[j]); });
      return o;
    });
    if (typeof PROF_ !== 'undefined') PROF_.push(name + ' ' + (Date.now() - t0) + 'ms ' + src + ' (' + cache[name].length + ')');
    return cache[name];
  }
  function insert(name, obj) { insertMany(name, [obj]); return obj; }
  function insertMany(name, list) {
    if (!list.length) return;
    var cols = SCHEMA[name], s = sheet(name);
    s.getRange(s.getLastRow() + 1, 1, list.length, cols.length)
      .setValues(list.map(function (o) { return cols.map(function (c) { return encode(c, o[c]); }); }));
    delete cache[name]; delete raw[name]; bump(name);
  }
  function update(name, row, patch) {
    var cols = SCHEMA[name];
    Object.keys(patch).forEach(function (k) { row[k] = patch[k]; });
    sheet(name).getRange(row._row, 1, 1, cols.length).setValues([cols.map(function (c) { return encode(c, row[c]); })]);
    if (raw[name]) (dirty[name] = dirty[name] || {})[row._row] = 1;
    bump(name);
    return row;
  }
  /** 행 지우기 (아래 행 번호가 바뀌므로 큰 번호부터 지우고 캐시를 비운다) */
  function remove(name, list) {
    var s = sheet(name);
    (list || []).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { s.deleteRow(n); });
    delete cache[name]; delete raw[name]; bump(name);
  }
  function find(name, key, val) { return rows(name).filter(function (r) { return String(r[key]) === String(val); }); }
  function one(name, key, val) { return find(name, key, val)[0] || null; }
  function cfg(key, def) { var r = one('Config', 'key', key); return r && r.value !== '' ? r.value : def; }
  function setCfg(key, val, note) {
    var r = one('Config', 'key', key);
    if (r) update('Config', r, { value: val }); else insert('Config', { key: key, value: val, note: note || '' });
  }
  function strip(o) { var r = {}; Object.keys(o).forEach(function (k) { if (k !== '_row') r[k] = o[k]; }); return r; }
  function reset() {
    cache = {}; ss_ = null; vers = null; metas = {}; pre = null; sheets_ = {};
    raw = {}; base = {}; mine = {}; bad = {}; dirty = {}; written = {}; wrote = {}; flushAll = false;
  }

  return { ss: ss, flush: flush, commit: commit, warm: warm, rows: rows, remove: remove, insert: insert, insertMany: insertMany, update: update, find: find, one: one, cfg: cfg, setCfg: setCfg, strip: strip, reset: reset };
})();

// ===== Org.gs =====
/**
 * 사업장(조직)·부서·인원 관리와 문서 열람 범위(가시성).
 *
 * 사업장 2개를 분리해서 관리한다.
 *  - LAO  라오 = 라이브오랄스(주식회사 라브). 기본 공개 범위 = 사업장 전체(같은 사업장 문서는 서로 자동으로 볼 수 있음)
 *  - LIVE 라이브 = 라이브치과병원 관리부서(인사·재무·시설·기획실). 강남점·인천점·주식회사 라브를 관리한다.
 * 두 사업장은 문서가 서로 보이지 않는 것이 기본이고, 참조·협조·결재선은 서로 걸 수 있다(결재선에 사람을 넣으면 그 문서가 보인다).
 *
 * 문서 열람 규칙 (canView)
 *  1) 기안자 본인, 임시저장은 기안자만
 *  2) 최고관리자·대표·전체열람 권한자는 모든 문서. 재무(finance)·재무팀·인사팀(Config viewAllTeams)은 모든 사업장 문서를 보되 출고요청서(Config financeHideForms)는 결재선·참조일 때만. 예시 문서는 모두
 *  3) 결재선에 있거나 참조자인 사람
 *  4) 문서의 '추가 공유' 대상(사람 u: / 부서 t: / 사업장 o:)
 *  5) 공개 범위: org = 같은 사업장 전체, team = 같은 부서(+ 부서 설정에서 공유한 다른 부서), private = 위 1~4만
 */
var Org = (function () {
  var VIS = { org: '사업장 전체', team: '우리 부서만', 'private': '비공개 (결재선·참조자만)' };
  var ROLE_KEYS = ['admin', 'ceo', 'finance', 'decide', 'viewAll', 'editor'];
  var STATUS = ['pending', 'active', 'left'];

  function roles(u) { return String(u && u.roles || '').split(',').map(function (s) { return s.trim(); }).filter(String); }
  function has(u, r) { return roles(u).indexOf(r) >= 0; }
  function isGuest(u) { return has(u, 'guest'); }
  function asArr(v) { return Array.isArray(v) ? v : []; }

  function orgList() { return Db.rows('Orgs').filter(function (o) { return String(o.active) !== 'N'; }).sort(function (a, b) { return Number(a.order) - Number(b.order); }); }
  function teamList() { return Db.rows('Teams').filter(function (t) { return t.teamId && String(t.active) !== 'N'; }).sort(function (a, b) { return Number(a.order) - Number(b.order); }); }
  function orgById(id) { return id ? Db.one('Orgs', 'orgId', id) : null; }
  function teamById(id) { return id ? Db.one('Teams', 'teamId', id) : null; }
  function orgName(id) { var o = orgById(id); return o ? o.name : ''; }
  function teamName(id) { var t = teamById(id); return t ? t.team : ''; }
  function prefixOf(u) { var o = u && orgById(u.orgId); return (o && o.prefix) || Db.cfg('docPrefix', '라브'); }

  /** 새 문서의 기본 공개 범위: 부서 설정 > 사업장 설정 */
  function defaultVisibility(orgId, teamId) {
    if (orgId === 'GUEST') return 'private';
    var t = teamById(teamId);
    if (t && t.visibility && VIS[t.visibility]) return t.visibility;
    var o = orgById(orgId);
    return (o && VIS[o.defaultVisibility]) ? o.defaultVisibility : 'org';
  }

  /** 문서를 볼 수 있는가 */
  /** 모든 사업장·부서 문서를 보는 사람: 'all' = 최고관리자·대표·전체열람 권한, 'most' = 재무(finance 역할)·Config viewAllTeams 부서(기본 재무팀·인사팀, 출고요청서 제외), '' = 일반 */
  function seesAll(u) {
    if (!u || isGuest(u)) return '';
    if (has(u, 'admin') || has(u, 'ceo') || has(u, 'viewAll')) return 'all';
    if (has(u, 'finance')) return 'most';
    var teams = String(Db.cfg('viewAllTeams', '재무팀,인사팀') || '').split(',').map(function (s) { return s.trim(); }).filter(String);
    var tn = String(u.team || (teamById(u.teamId) || {}).team || '').trim();
    return teams.indexOf(tn) >= 0 ? 'most' : '';
  }
  /** 재무가 보지 않는 서식 (기본: 출고요청서 SHP) */
  function financeHidden(formId) {
    var v = String(Db.cfg('financeHideForms', 'SHP') || '');
    return v.split(',').map(function (s) { return s.trim(); }).indexOf(String(formId || '')) >= 0;
  }
  function canView(d, st, c) {
    var u = c.user, e = c.email;
    if (d.author === e) return true;
    if (d.status === 'draft' || d.status === 'deleted') return false;
    var guestDoc = String(d.orgId) === 'GUEST', g = isGuest(u);
    if (g !== guestDoc) return false;
    var sa = g ? '' : seesAll(u);
    if (sa === 'all') return true;
    if (!g && d.source === 'sample') return !!sa || d.orgId === u.orgId; // 예시 문서는 작성 참고용: 같은 사업장 모두
    // 재무팀·인사팀: 라오·라이브 모든 사업장 문서를 보되, 제품 출고 지결(Config financeHideForms, 기본 출고요청서)은 제외
    if (sa === 'most') {
      if (financeHidden(d.formId)) return (st || []).some(function (r) { return r.approver === e; }) || asArr(d.cc).indexOf(e) >= 0;
      return true;
    }
    if ((st || []).some(function (r) { return r.approver === e; })) return true;
    if (asArr(d.cc).indexOf(e) >= 0) return true;
    var sw = asArr(d.shareWith);
    if (sw.indexOf('u:' + e) >= 0 || (u.teamId && sw.indexOf('t:' + u.teamId) >= 0) || (u.orgId && sw.indexOf('o:' + u.orgId) >= 0)) return true;
    var vis = d.visibility || defaultVisibility(d.orgId, d.teamId);
    if (vis === 'org') return !!d.orgId && d.orgId === u.orgId;
    if (vis === 'team') {
      if (d.teamId && d.teamId === u.teamId) return true;
      var t = teamById(d.teamId);
      return !!(t && asArr(t.shareTeams).indexOf(u.teamId) >= 0);
    }
    return false;
  }

  /** 공유 대상 정리: u:이메일 / t:부서ID / o:사업장ID 만 허용 */
  function cleanShare(list, c) {
    var seen = {}, ppl = {};
    Db.rows('Users').forEach(function (u) { if (u.status === 'active') ppl[u.email] = u; });
    return asArr(list).map(String).filter(function (k) {
      if (seen[k]) return false; seen[k] = 1;
      var p = k.slice(0, 2), id = k.slice(2);
      if (p === 'u:') return !!ppl[id] && isGuest(ppl[id]) === isGuest(c.user);
      if (p === 't:') return !!teamById(id);
      if (p === 'o:') return !!orgById(id);
      return false;
    }).slice(0, 30);
  }
  function shareLabel(k) {
    var p = k.slice(0, 2), id = k.slice(2);
    if (p === 'u:') { var u = Db.one('Users', 'email', id); return { key: k, kind: '사람', name: u ? u.name : id }; }
    if (p === 't:') return { key: k, kind: '부서', name: teamName(id) || id };
    return { key: k, kind: '사업장', name: orgName(id) || id };
  }

  // ---------- 조직도 ----------
  function pub(u) { return { email: u.email, name: u.name, title: u.title, isLeader: truthy_(u.isLeader), roles: roles(u), status: u.status, orgId: u.orgId, teamId: u.teamId, flowId: u.flowId }; }
  function chart(c) {
    var admin = has(c.user, 'admin'), guest = isGuest(c.user);
    var users = Db.rows('Users').filter(function (u) { return isGuest(u) === guest && (u.status === 'active' || (admin && u.status === 'pending')); });
    var teams = teamList();
    var out = orgList().map(function (o) {
      var ot = teams.filter(function (t) { return t.orgId === o.orgId; });
      return {
        orgId: o.orgId, name: o.name, fullName: o.fullName, kind: o.kind, prefix: o.prefix, defaultVisibility: o.defaultVisibility, channel: o.channel, managed: asArr(o.managed),
        teams: ot.map(function (t) {
          return {
            teamId: t.teamId, name: t.team, code: t.code, leaderEmail: t.leaderEmail, visibility: t.visibility || '', shareTeams: asArr(t.shareTeams), driveUrl: t.driveUrl || '',
            members: users.filter(function (u) { return u.teamId === t.teamId; }).sort(function (a, b) { return (truthy_(b.isLeader) ? 1 : 0) - (truthy_(a.isLeader) ? 1 : 0); }).map(pub)
          };
        })
      };
    });
    return { orgs: out, vis: VIS, pending: users.filter(function (u) { return u.status === 'pending'; }).length, guest: guest, attachFolder: admin ? (Db.cfg('attachFolderId', '') ? 'https://drive.google.com/drive/folders/' + Db.cfg('attachFolderId', '') : '') : '' };
  }
  /** 가입 화면용 (로그인만 되면 볼 수 있음) */
  function publicTeams() {
    return { orgs: orgList().map(function (o) { return { orgId: o.orgId, name: o.name, fullName: o.fullName, kind: o.kind }; }),
      teams: teamList().map(function (t) { return { teamId: t.teamId, orgId: t.orgId, name: t.team }; }) };
  }

  // ---------- 인원 관리 (최고관리자만) ----------
  function needAdmin(c) { if (!has(c.user, 'admin') || isGuest(c.user)) throw err_('forbidden', '최고관리자만 할 수 있습니다'); }
  function users(c) {
    needAdmin(c);
    return Db.rows('Users').map(function (u) { var o = Db.strip(u); o.roles = roles(u); return o; });
  }
  function cleanRoles(v) {
    var list = Array.isArray(v) ? v : String(v || '').split(',');
    var out = []; list.forEach(function (r) { r = String(r).trim(); if (ROLE_KEYS.indexOf(r) >= 0 && out.indexOf(r) < 0) out.push(r); });
    return out.join(',');
  }
  function adminCount(exceptEmail) { return Db.rows('Users').filter(function (u) { return u.status === 'active' && has(u, 'admin') && !isGuest(u) && u.email !== exceptEmail; }).length; }

  /** 인원 추가·수정. d.patch 형식(기존)과 d 직접 형식 모두 받는다 */
  var holdSync = false;
  function saveUser(d, c) {
    needAdmin(c);
    var email = String(d.email || '').trim().toLowerCase(), p = d.patch || d;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err_('invalid', '이메일 형식이 올바르지 않습니다');
    var u = Db.one('Users', 'email', email), t = nowIso_(), created = false;
    if (!u) {
      if (!d.create) throw err_('invalid', '사용자를 찾을 수 없습니다');
      var dom = email.split('@')[1];
      if (['gmail.com', 'googlemail.com', 'liveorals.com', 'liveliveh.com'].indexOf(dom) < 0) throw err_('invalid', '지메일, @liveorals.com, @liveliveh.com 주소만 등록할 수 있습니다');
      Db.insert('Users', { email: email, name: String(p.name || email.split('@')[0]).slice(0, 30), company: '', team: '', title: '', isLeader: '', roles: '', status: 'pending', createdAt: t, updatedAt: t, orgId: '', teamId: '', approvedBy: '', approvedAt: '', notify: {}, flowId: email });
      u = Db.one('Users', 'email', email); created = true;
    }
    var patch = { updatedAt: t }, wasPending = u.status === 'pending';
    ['name', 'title', 'flowId'].forEach(function (k) { if (k in p) patch[k] = String(p[k] == null ? '' : p[k]).slice(0, 60); });
    if ('isLeader' in p) patch.isLeader = truthy_(p.isLeader) ? 'Y' : '';
    if ('orgId' in p || 'teamId' in p) {
      var tm = teamById('teamId' in p ? p.teamId : u.teamId);
      var og = orgById(tm ? tm.orgId : ('orgId' in p ? p.orgId : u.orgId));
      if ('teamId' in p && p.teamId && !tm) throw err_('invalid', '부서를 찾을 수 없습니다');
      patch.teamId = tm ? tm.teamId : ''; patch.team = tm ? tm.team : '';
      patch.orgId = og ? og.orgId : ''; patch.company = og ? og.name : '';
    }
    if ('roles' in p) {
      patch.roles = isGuest(u) ? 'guest' : cleanRoles(p.roles);
      if (has(u, 'admin') && !has({ roles: patch.roles }, 'admin') && u.status === 'active' && adminCount(email) < 1) throw err_('invalid', '최고관리자가 한 명도 남지 않게 됩니다');
      if (u.email === c.email && has(u, 'admin') && !has({ roles: patch.roles }, 'admin')) throw err_('invalid', '내 최고관리자 권한은 스스로 뺄 수 없습니다');
    }
    if ('status' in p) {
      if (STATUS.indexOf(p.status) < 0) throw err_('invalid', '잘못된 상태입니다');
      if (u.email === c.email && p.status !== 'active') throw err_('invalid', '내 계정은 스스로 막을 수 없습니다');
      if (u.status === 'active' && p.status !== 'active' && has(u, 'admin') && adminCount(email) < 1) throw err_('invalid', '최고관리자가 한 명도 남지 않게 됩니다');
      patch.status = p.status;
      if (p.status === 'active' && u.status !== 'active') { patch.approvedBy = c.email; patch.approvedAt = t; }
    }
    var oldTeam = u.teamId, before = { status: u.status, company: u.company, team: u.team, teamId: u.teamId, title: u.title };
    var after = { status: 'status' in patch ? patch.status : u.status, company: 'company' in patch ? patch.company : u.company, team: 'team' in patch ? patch.team : u.team, teamId: 'teamId' in patch ? patch.teamId : u.teamId, title: 'title' in patch ? patch.title : u.title };
    // 퇴사: 그때의 사업장·부서·직급을 사용자 행에 남긴다 (부서 정보는 지우지 않음)
    if (before.status === 'active' && after.status === 'left') {
      patch.leftAt = t; patch.leftBy = c.email; patch.leftCompany = after.company || before.company; patch.leftOrgId = 'orgId' in patch ? patch.orgId : u.orgId;
      patch.leftTeam = after.team || before.team; patch.leftTeamId = after.teamId || before.teamId; patch.leftTitle = after.title || before.title;
    }
    Db.update('Users', u, patch);
    // v0.19.2 퇴사하면 결재선·설정·부서장·저장 결재선·진행 문서·알림 멘션에서 한 번에 빼낸다 (Engine.onLeave). 실패해도 퇴사 저장은 유지
    var leave = null;
    if (before.status === 'active' && after.status === 'left' && typeof Engine !== 'undefined' && Engine.onLeave) {
      try { leave = Engine.onLeave(email, c); } catch (e) { console.error('onLeave', e); leave = { text: '자동 정리 실패: ' + (e && e.message || e), warn: ['자동 정리가 실패했습니다. 관리자가 userLeaveSync를 다시 실행해 주세요'] }; }
    }
    // v0.44 입사(승인·추가)·부서 이동: 재무팀·인사팀 담당 자리에 자동 연결 (Engine.onJoin), 담당 부서에서 나가면 해제 (Engine.onTeamOut)
    var join = null, tout = null;
    if (after.status === 'active' && typeof Engine !== 'undefined' && Engine.onJoin) {
      var movedTeam = String(before.teamId || '') !== String(after.teamId || '');
      try { if (movedTeam && before.status === 'active' && before.team) tout = Engine.onTeamOut(email, before.team, c); } catch (e) { console.error('onTeamOut', e); }
      if (before.status !== 'active' || movedTeam) {
        try { join = Engine.onJoin(email, c, { quiet: wasPending }); } catch (e) { console.error('onJoin', e); join = { text: '담당 자동 연결 실패: ' + (e && e.message || e), warn: ['자동 연결이 실패했습니다. 관리자가 userJoinSync를 다시 실행해 주세요'] }; }
      }
    }
    var jtxt = [tout && tout.text, join && join.text].filter(String).join(' / ');
    logUser(u, before, after, c, created, (c.leaveNote && after.status === 'left' && before.status === 'active' ? c.leaveNote + (leave ? ' / ' : '') : '') + (leave ? leave.text : '') + (jtxt ? (leave ? ' / ' : '') + jtxt : '')); // v0.35 c.leaveNote = 플로우 조직도 자동 퇴사 사유
    if (!holdSync && ('teamId' in patch || 'status' in patch || 'roles' in patch)) { try { Drives.syncUser(Db.one('Users', 'email', email), oldTeam); } catch (e) { console.error('drive sync', e); } }
    if (wasPending && u.status === 'active') Notify.send(u.email, '가입이 승인되었습니다', '이제 라브 전자결재를 사용할 수 있습니다.' + (join && join.notice ? '\n\n' + join.notice : ''), prop_('APP_URL') || '', { skipPrefs: true });
    u = Db.one('Users', 'email', email) || u; // onJoin·onTeamOut이 권한을 바꿨을 수 있음
    var o = Db.strip(u); o.roles = roles(u); o.created = created; if (leave) o.leave = leave; if (join || (tout && tout.text)) o.join = { text: jtxt, warn: [].concat((join && join.warn) || [], (tout && tout.warn) || []) };
    return o;
  }
  /** 인원 변경 이력 남기기: 승인·부서 이동·직급 변경·퇴사·복귀·가입 거절 */
  function logUser(u, b, a, c, created, note) {
    var ev = [];
    if (created) ev.push('인원 추가');
    if (b.status !== a.status) ev.push(a.status === 'left' ? (b.status === 'pending' ? '가입 거절' : '퇴사') : a.status === 'active' ? (b.status === 'left' ? '복귀' : '승인') : '상태 변경');
    if (String(b.teamId || '') !== String(a.teamId || '')) ev.push('부서 이동');
    if (String(b.title || '') !== String(a.title || '')) ev.push('직급 변경');
    if (!ev.length) return;
    Db.insert('UserLog', { at: nowIso_(), email: u.email, name: u.name, event: ev.join(' · '), fromCompany: b.company || '', fromTeam: b.team || '', fromTeamId: b.teamId || '', toCompany: a.company || '', toTeam: a.team || '', toTeamId: a.teamId || '',
      fromTitle: b.title || '', toTitle: a.title || '', by: c.email, byName: (c.user && c.user.name) || '', note: String(note || '').slice(0, 500) });
  }
  /** 최고관리자: 인원 변경 이력 (email 주면 그 사람만, 최신순) */
  function userLog(d, c) {
    needAdmin(c);
    var e = String(d.email || '').toLowerCase();
    var rows = Db.rows('UserLog').filter(function (r) { return !e || r.email === e; }).sort(function (x, y) { return x.at < y.at ? 1 : -1; });
    return rows.slice(0, Number(d.limit) || 200).map(Db.strip);
  }
  /** 인원 여러 명 한 번에 저장 (인원 관리 '전체 저장'). 한 명이 잘못돼도 나머지는 저장하고 오류만 모아서 돌려준다 */
  function saveUsers(d, c) {
    needAdmin(c);
    var items = asArr(d.items).slice(0, 150), saved = 0, errors = [], leaves = [], joins = [], teams = {}, priv = false, KEYS = ['admin', 'ceo', 'finance', 'viewAll'];
    holdSync = true; // 드라이브 권한은 마지막에 한 번만 맞춘다
    try {
      items.forEach(function (it) {
        var email = String(it.email || '').toLowerCase(), u = Db.one('Users', 'email', email);
        if (!u) { errors.push(email + ': 사용자를 찾을 수 없습니다'); return; }
        var name = u.name, oldTeam = u.teamId, oldRoles = u.roles;
        try {
          var res = saveUser({ email: email, patch: it.patch || {} }, c);
          if (res && res.leave) leaves.push({ name: name, text: res.leave.text, warn: res.leave.warn || [] });
          if (res && res.join && res.join.text) joins.push({ name: name, text: res.join.text, warn: res.join.warn || [] });
          var nu = Db.one('Users', 'email', email);
          saved++; teams[oldTeam] = 1; teams[nu.teamId] = 1;
          KEYS.forEach(function (k) { if (has({ roles: oldRoles }, k) !== has(nu, k)) priv = true; });
          if (nu.status !== 'active') priv = priv || false;
        } catch (e) { errors.push(name + ': ' + e.message); }
      });
    } finally { holdSync = false; }
    try {
      if (priv) { if (Drives.ready() && Db.cfg('drivesSyncedAt', '')) Drives.syncAll(null); }
      else Object.keys(teams).forEach(function (id) { if (id) Drives.syncTeamById(id); });
    } catch (e) { console.error('drive sync', e); }
    return { saved: saved, errors: errors.slice(0, 20), leave: leaves, join: joins };
  }
  /** 승인 대기자 여러 명 한 번에 승인/거절 */
  function bulk(d, c) {
    needAdmin(c);
    var op = d.op === 'reject' ? 'left' : 'active', done = 0, teams = {};
    holdSync = true; // 여러 명이면 드라이브 권한은 마지막에 부서별로 한 번만 맞춘다
    try {
      asArr(d.emails).slice(0, 100).forEach(function (e) {
        var u = Db.one('Users', 'email', String(e).toLowerCase());
        if (u && u.status === 'pending' && u.email !== c.email) { saveUser({ email: u.email, patch: { status: op } }, c); teams[u.teamId] = 1; done++; }
      });
    } finally { holdSync = false; }
    if (done) { try { Object.keys(teams).forEach(function (id) { Drives.syncTeamById(id); }); } catch (e) { console.error('drive sync', e); } }
    return { done: done };
  }
  /** 가입 요청 (처음 로그인한 사람이 직접) */
  function register(d, c) {
    if (c.user) return pub(c.user);
    var tm = teamById(d.teamId), og = orgById(tm ? tm.orgId : d.orgId);
    if (!tm || !og) throw err_('invalid', '사업장과 부서를 골라 주세요');
    var t = nowIso_();
    Db.insert('Users', { email: c.email, name: String(d.name || c.name).slice(0, 30), company: og.name, team: tm.team, title: String(d.title || '').slice(0, 30), isLeader: '', roles: '', status: 'pending',
      createdAt: t, updatedAt: t, orgId: og.orgId, teamId: tm.teamId, approvedBy: '', approvedAt: '', notify: {}, flowId: c.email });
    var u = Db.one('Users', 'email', c.email);
    Db.rows('Users').filter(function (x) { return x.status === 'active' && has(x, 'admin') && !isGuest(x); }).forEach(function (a) {
      Notify.send(a.email, '가입 승인 요청: ' + u.name, u.name + ' (' + u.email + ', ' + og.name + ' ' + tm.team + ') 님이 가입을 요청했습니다.', (prop_('APP_URL') || '') + '#/org/people', { skipPrefs: true });
    });
    return pub(u);
  }
  /** 내 알림 채널 설정 */
  function prefsSave(d, c) {
    var n = c.user.notify || {};
    ['mail', 'flow', 'gchat'].forEach(function (k) { if (k in d) n[k] = !!d[k]; });
    Db.update('Users', c.user, { notify: n, updatedAt: nowIso_() });
    return { notify: n };
  }

  // ---------- 부서·사업장 설정 (최고관리자만) ----------
  function cleanDriveUrl(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!/^https:\/\/drive\.google\.com\/[^\s]+$/i.test(v)) throw err_('invalid', '구글 드라이브 폴더 링크(https://drive.google.com/...)를 넣어 주세요');
    return v.slice(0, 300);
  }
  /** 전자결재용 첨부파일 폴더 지정 + 부서별 하위 폴더 만들기 (최고관리자) */
  function attachFolderSave(d, c) {
    needAdmin(c);
    var v = String(d.folder || '').trim(), id = v;
    var m = /\/folders\/([\w-]+)/.exec(v) || /[?&]id=([\w-]+)/.exec(v);
    if (m) id = m[1];
    if (!/^[\w-]{10,}$/.test(id)) throw err_('invalid', '구글 드라이브 폴더 링크를 넣어 주세요');
    var root;
    try { root = DriveApp.getFolderById(id); } catch (e) { throw err_('invalid', '폴더를 열 수 없습니다. 이 서버 계정(star@liveorals.com)에 편집 권한이 있는지 확인해 주세요'); }
    var made = 0;
    teamList().forEach(function (t) {
      if (t.active === 'N') return;
      var it = root.getFoldersByName(t.team), f;
      if (it.hasNext()) f = it.next(); else { f = root.createFolder(t.team); made++; }
      if (!t.driveUrl) Db.update('Teams', t, { driveUrl: f.getUrl() });
    });
    Db.setCfg('attachFolderId', id, '전자결재용 첨부파일 폴더 ID (자동)');
    return { name: root.getName(), url: root.getUrl(), made: made, chart: chart(c) };
  }
  function teamSave(d, c) {
    needAdmin(c);
    var name = String(d.name || '').trim().slice(0, 40);
    if (!name) throw err_('invalid', '부서 이름을 입력해 주세요');
    var og = orgById(d.orgId);
    if (!og) throw err_('invalid', '사업장을 골라 주세요');
    var vis = (d.visibility && VIS[d.visibility]) ? d.visibility : '';
    var share = asArr(d.shareTeams).filter(function (id) { return !!teamById(id) && id !== d.teamId; });
    var t = d.teamId ? teamById(d.teamId) : null;
    var patch = { company: og.name, team: name, orgId: og.orgId, leaderEmail: String(d.leaderEmail || ''), visibility: vis, shareTeams: share, active: d.active === false ? 'N' : 'Y' };
    if ('code' in d) patch.code = String(d.code || '').slice(0, 10);
    if ('driveUrl' in d) patch.driveUrl = cleanDriveUrl(d.driveUrl);
    if (t) {
      Db.update('Teams', t, patch);
      Db.rows('Users').forEach(function (u) { if (u.teamId === t.teamId && (u.team !== name || u.orgId !== og.orgId)) Db.update('Users', u, { team: name, orgId: og.orgId, company: og.name }); });
    } else {
      var n = Number(Db.cfg('teamSeq', 100)) + 1; Db.setCfg('teamSeq', n, '부서 일련번호 (자동)');
      patch.teamId = 'T' + n; patch.parent = ''; patch.order = 100 + n; patch.code = patch.code || '';
      Db.insert('Teams', patch);
    }
    try { Drives.syncTeamById(t ? t.teamId : patch.teamId); } catch (e) { console.error('drive sync', e); }
    if (patch.leaderEmail) { var ld = Db.one('Users', 'email', patch.leaderEmail); if (ld && !truthy_(ld.isLeader)) Db.update('Users', ld, { isLeader: 'Y' }); }
    return chart(c);
  }
  function orgSave(d, c) {
    needAdmin(c);
    var o = orgById(d.orgId);
    if (!o) throw err_('invalid', '사업장을 찾을 수 없습니다');
    var patch = {};
    if ('name' in d) patch.name = String(d.name).trim().slice(0, 30) || o.name;
    if ('fullName' in d) patch.fullName = String(d.fullName).slice(0, 60);
    if (d.defaultVisibility && VIS[d.defaultVisibility]) patch.defaultVisibility = d.defaultVisibility;
    if (d.channel && ['flow', 'gchat', 'mail'].indexOf(d.channel) >= 0) patch.channel = d.channel;
    if ('prefix' in d) patch.prefix = String(d.prefix).trim().slice(0, 10) || o.prefix;
    Db.update('Orgs', o, patch);
    if (patch.name) Db.rows('Users').forEach(function (u) { if (u.orgId === o.orgId && u.company !== patch.name) Db.update('Users', u, { company: patch.name }); });
    return chart(c);
  }

  // ---------- v0.35 플로우 회사조직도 = 재직자 (개선 요청 R-013 '댓글로 알릴 사람에 퇴사자가 계속 포함됨') ----------
  /**
   * 플로우 구성원 목록(API v2/employees = 플로우 회사조직도)에 없는 '사용 중' 회사 인원을 퇴사로 처리한다.
   * 퇴사 처리 = 인원 관리에서 '퇴사' 저장과 같다(saveUser → Engine.onLeave: 결재선·설정·내 결재선·진행 중 결재 차례 정리 + 인원 이력).
   * 그러면 boot people(사람 고르기·댓글로 알릴 사람·결재선)에서 자동으로 빠진다.
   * 맞추기: 이메일(플로우 email·userId) → 없으면 이름(공백·끝 숫자 뺀 이름, 플로우에 1명일 때만).
   * 안전장치: 플로우 목록 5명 미만이거나 회사 인원 절반도 못 맞추면 처리 안 함(blocked), 게스트·신규(승인/가입 후 flowRosterGraceDays일, 기본 7일)·
   *   예외(flowRosterKeep: 이메일·이름 쉼표) 제외, 자동 실행은 한 번에 flowRosterMax(기본 5)명 넘게 빠지면 멈추고 알림만.
   *   이미 퇴사한 사람이 플로우에 다시 있으면(이메일 기준) 자동 복귀하지 않고 back 목록으로만 알린다.
   * Config: flowRosterOn(on|off, 기본 on) · flowRosterMax · flowRosterGraceDays · flowRosterKeep · flowRosterNotify(알림 받을 이메일 쉼표, 비면 최고관리자) · flowRosterLast(서버가 씀)
   */
  function flowEmployees() {
    var key = prop_('FLOW_API_KEY');
    if (!key) throw err_('invalid', '플로우 API 키가 없습니다 (스크립트 속성 FLOW_API_KEY)');
    var list = [], cursor = 0, guard = 0;
    while (cursor >= 0 && guard++ < 30) {
      var res = UrlFetchApp.fetch('https://api.flow.team/v2/employees?cursor=' + cursor, { headers: { 'x-flow-api-key': key }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw err_('invalid', '플로우 구성원 조회 실패: HTTP ' + res.getResponseCode());
      var j = JSON.parse(res.getContentText()), body = j.response && j.response.data ? j.response.data : j;
      (body.employees || []).forEach(function (e) { if (e.isActive !== false) list.push(e); });
      cursor = body.hasNext ? Number(body.nextCursor) : -1;
    }
    return list;
  }
  function csvList(s) { return String(s || '').split(/[,\n]+/).map(function (x) { return x.trim(); }).filter(String); }
  function nameKey(s) { return String(s || '').replace(/\s+/g, '').replace(/\d+$/, ''); }
  function rosterCfgNum(k, def) { var n = Number(Db.cfg(k, def)); return n >= 0 ? n : def; }
  function flowRosterCheck(now) {
    var flow = flowEmployees(), byMail = {}, byName = {};
    flow.forEach(function (e) {
      [e.email, e.userId].forEach(function (m) { if (m && String(m).indexOf('@') > 0) byMail[String(m).toLowerCase()] = e; });
      var k = nameKey(e.name); if (k) (byName[k] = byName[k] || []).push(e);
    });
    var keep = csvList(Db.cfg('flowRosterKeep', '')).map(function (x) { return x.toLowerCase(); });
    var grace = rosterCfgNum('flowRosterGraceDays', 7), t0 = (now || new Date()).getTime();
    var open = {}, prog = {};
    Db.rows('Docs').forEach(function (x) { if (x.status === 'progress') prog[x.docId] = 1; });
    Db.rows('Steps').forEach(function (r) { if (prog[r.docId] && (r.status === 'pending' || r.status === 'wait')) { var m = open[r.approver] = open[r.approver] || {}; m[r.docId] = 1; } });
    var out = { at: new Date(t0).toISOString(), flowCount: flow.length, active: 0, matched: 0, leave: [], fresh: [], kept: [], back: [], blocked: '' };
    Db.rows('Users').forEach(function (u) {
      if (isGuest(u)) return;
      var mail = String(u.email || '').toLowerCase();
      if (u.status === 'left') { if (byMail[mail]) out.back.push({ email: u.email, name: u.name, leftAt: u.leftAt || '' }); return; }
      if (u.status !== 'active') return;
      out.active++;
      var cands = byName[nameKey(u.name)] || [];
      if (byMail[mail] || cands.length === 1) { out.matched++; return; }
      var it = { email: u.email, name: u.name, company: u.company || '', team: u.team || '', title: u.title || '', admin: has(u, 'admin'), docs: Object.keys(open[u.email] || {}).length };
      if (keep.indexOf(mail) >= 0 || keep.indexOf(String(u.name || '').toLowerCase()) >= 0) { out.kept.push(it); return; }
      var since = Date.parse(u.approvedAt || u.createdAt || '');
      if (!isNaN(since) && t0 - since < grace * 86400000) { it.since = u.approvedAt || u.createdAt; out.fresh.push(it); return; }
      out.leave.push(it);
    });
    if (flow.length < 5) out.blocked = '플로우 구성원이 ' + flow.length + '명만 조회돼서 비교 결과를 쓰지 않았어요 (플로우 응답 확인 필요)';
    else if (out.active && out.matched * 2 < out.active) out.blocked = '사용 중 인원 ' + out.active + '명 중 ' + out.matched + '명만 플로우와 맞아서 처리를 멈췄어요 (플로우 응답 확인 필요)';
    return out;
  }
  function flowRosterApply(chk, c, only) {
    var done = [];
    chk.leave.forEach(function (it) {
      if (only && only.indexOf(String(it.email).toLowerCase()) < 0) return;
      try {
        var r = saveUser({ email: it.email, patch: { status: 'left' } }, c);
        done.push({ email: it.email, name: it.name, ok: true, text: r.leave ? r.leave.text : '', warn: (r.leave && r.leave.warn) || [] });
      } catch (e) { done.push({ email: it.email, name: it.name, ok: false, text: String(e && e.message || e), warn: [] }); }
    });
    return done;
  }
  function rosterLast() { try { return JSON.parse(Db.cfg('flowRosterLast', '') || 'null'); } catch (e) { return null; } }
  function rosterSave(r, mode, c) {
    var names = function (a) { return (a || []).map(function (x) { return x.name; }); };
    var o = { at: r.at || nowIso_(), mode: mode, by: c ? c.email : 'system', flowCount: r.flowCount, active: r.active, matched: r.matched, leave: names(r.leave), applied: names((r.applied || []).filter(function (x) { return x.ok; })),
      failed: names((r.applied || []).filter(function (x) { return !x.ok; })), fresh: names(r.fresh), kept: names(r.kept), back: names(r.back), blocked: r.blocked || '', error: r.error || '', sig: r.sig || '' };
    Db.setCfg('flowRosterLast', JSON.stringify(o).slice(0, 4000), '플로우 회사조직도 대조 마지막 결과 (서버가 씀, v0.35)');
    return o;
  }
  function rosterNotify(r) {
    var to = csvList(Db.cfg('flowRosterNotify', ''));
    if (!to.length) to = Db.rows('Users').filter(function (u) { return u.status === 'active' && has(u, 'admin') && !isGuest(u); }).map(function (u) { return u.email; });
    var ok = (r.applied || []).filter(function (x) { return x.ok; }), lines = [];
    if (ok.length) lines.push('플로우 회사조직도에 없는 ' + ok.length + '명을 퇴사 처리했어요. 이제 사람 고르기·댓글로 알릴 사람·결재선에서 빠져요.');
    ok.forEach(function (x) { var it = r.leave.filter(function (l) { return l.email === x.email; })[0] || {}; lines.push('· ' + x.name + ' (' + [it.company, it.team, it.title].filter(String).join(' ') + ') - ' + (x.text || '정리할 연결 없음') + (x.warn && x.warn.length ? ' ⚠ ' + x.warn.join(' / ') : '')); });
    (r.applied || []).filter(function (x) { return !x.ok; }).forEach(function (x) { lines.push('· ' + x.name + ' 처리 실패: ' + x.text); });
    if (r.blocked && r.leave.length) { lines.push(r.blocked); lines.push('플로우에 없는 사람: ' + r.leave.map(function (x) { return x.name; }).join(', ')); }
    if (!lines.length) return 0;
    lines.push('복귀·예외는 관리자 모드 > 퇴사자 · 인원 이력에서 바꿀 수 있어요.');
    var title = ok.length ? '[전자결재] 퇴사 자동 처리 ' + ok.length + '명 (플로우 조직도 기준)' : '[전자결재] 플로우 조직도 대조 확인 필요';
    var url = (prop_('APP_URL') || '') + '#/admin/history';
    to.forEach(function (e) { try { Notify.send(e, title, lines.join('\n'), url, { event: '플로우 조직도', skipPrefs: true }); } catch (x) { console.error('roster notify', x); } });
    return to.length;
  }
  /** 최고관리자: 플로우 회사조직도와 비교. d.dry(기본 true) / d.dry=false 면 퇴사 처리(d.emails 주면 그 사람만, d.force = 안전장치 무시) / d.lastOnly = 마지막 결과·설정만 / d.on = 자동 처리 켜기·끄기 */
  function flowRoster(d, c) {
    needAdmin(c);
    if (d.on !== undefined) Db.setCfg('flowRosterOn', d.on ? 'on' : 'off', '플로우 회사조직도에 없는 인원 매일 09:00 자동 퇴사 처리: on|off (v0.35)');
    var base = { on: String(Db.cfg('flowRosterOn', 'on')) !== 'off', max: rosterCfgNum('flowRosterMax', 5), grace: rosterCfgNum('flowRosterGraceDays', 7), keep: csvList(Db.cfg('flowRosterKeep', '')), key: !!prop_('FLOW_API_KEY'), last: rosterLast() };
    if (d.lastOnly || d.on !== undefined) return base;
    var chk = flowRosterCheck(new Date());
    Object.keys(base).forEach(function (k) { chk[k] = base[k]; });
    chk.dry = d.dry !== false;
    if (!chk.dry) {
      if (chk.blocked && !d.force) throw err_('invalid', chk.blocked);
      var only = Array.isArray(d.emails) ? d.emails.map(function (e) { return String(e).toLowerCase(); }) : null;
      chk.applied = flowRosterApply(chk, Object.assign({}, c, { leaveNote: '플로우 회사조직도에 없음' }), only);
      chk.last = rosterSave(chk, 'manual', c);
    }
    return chk;
  }
  /** 매일 09:00 dailyJob: 자동 퇴사 처리 (Config flowRosterOn=off 면 안 함). 처리했거나, 멈춘 목록이 지난번과 달라졌을 때만 알림 */
  function flowRosterDaily(now) {
    if (String(Db.cfg('flowRosterOn', 'on')) === 'off' || !prop_('FLOW_API_KEY')) return { off: true };
    var prev = rosterLast() || {}, chk;
    try { chk = flowRosterCheck(now || new Date()); } catch (e) { rosterSave({ at: nowIso_(), error: String(e && e.message || e), sig: prev.sig || '' }, 'auto'); return { error: String(e && e.message || e) }; }
    var max = rosterCfgNum('flowRosterMax', 5);
    if (!chk.blocked && chk.leave.length > max) chk.blocked = '플로우 회사조직도에 없는 사람이 ' + chk.leave.length + '명이라(한 번에 ' + max + '명 초과) 자동 퇴사 처리를 멈췄어요. 관리자 모드 > 퇴사자 · 인원 이력에서 확인 후 처리해 주세요';
    var sys = { email: 'system', name: '플로우 조직도 (자동)', user: { email: 'system', name: '플로우 조직도 (자동)', roles: 'admin', orgId: '', teamId: '' }, system: true, leaveNote: '플로우 회사조직도에 없음 (자동)' };
    chk.applied = chk.blocked ? [] : flowRosterApply(chk, sys, null);
    chk.sig = chk.blocked ? chk.leave.map(function (x) { return x.email; }).sort().join(',') : '';
    var sent = 0;
    if (chk.applied.length || (chk.blocked && chk.leave.length && chk.sig !== prev.sig)) sent = rosterNotify(chk);
    rosterSave(chk, 'auto');
    chk.notified = sent;
    return chk;
  }

  return {
    flowRoster: flowRoster, flowRosterDaily: flowRosterDaily, flowRosterCheck: flowRosterCheck,
    VIS: VIS, roles: roles, has: has, isGuest: isGuest, orgById: orgById, teamById: teamById, orgName: orgName, teamName: teamName, prefixOf: prefixOf,
    defaultVisibility: defaultVisibility, canView: canView, seesAll: seesAll, attachFolderSave: attachFolderSave, saveUsers: saveUsers, cleanShare: cleanShare, shareLabel: shareLabel, chart: chart, publicTeams: publicTeams,
    users: users, userLog: userLog, saveUser: saveUser, bulk: bulk, register: register, prefsSave: prefsSave, teamSave: teamSave, orgSave: orgSave, orgList: orgList, teamList: teamList
  };
})();

// ===== Notify.gs =====
/**
 * 알림: 결재 요청·반려·완료·댓글·리마인드를 메일 + 사업장별 메신저로 보낸다.
 *  - 라오(라이브오랄스): 플로우 개인 채팅으로 (플로우 알림봇 API)
 *  - 라이브(병원 관리부서): 구글챗 공간으로 (입력 웹훅 + 받는 사람 @멘션)
 * 사업장별 기본 채널은 Orgs.channel, 사람마다 메일·플로우·구글챗을 끌 수 있다(내 알림 설정).
 *
 * 연결 값 (프로젝트 설정 > 스크립트 속성, 비밀이므로 코드·시트에 넣지 않는다)
 *   FLOW_API_KEY          플로우 개발자 포털에서 발급한 API 키 (x-flow-api-key)
 *   FLOW_BOT_ID           플로우 알림봇 ID
 *   GCHAT_WEBHOOK_LIVE    구글챗 공간의 웹훅 주소 (사업장 ID 뒤에 붙여 GCHAT_WEBHOOK_<orgId>)
 * 값이 없으면 그 채널은 조용히 건너뛰고 NotifyLog에 '미연결'로 남긴다. 메일은 항상 동작한다.
 */
var Notify = (function () {
  function prefs(u) { var n = (u && u.notify) || {}; return { mail: n.mail !== false, flow: n.flow !== false, gchat: n.gchat !== false }; }
  function channelOf(u) { var o = Org.orgById(u.orgId); return (o && o.channel) || 'mail'; }
  function log(to, ch, ev, ok, info) {
    try { Db.insert('NotifyLog', { at: nowIso_(), to: to, channel: ch, event: ev, ok: ok ? 'Y' : 'N', info: String(info || '').slice(0, 200) }); } catch (e) { /* 로그 실패는 무시 */ }
  }
  function trim(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function flowSend(u, title, text, url) {
    var key = prop_('FLOW_API_KEY'), bot = prop_('FLOW_BOT_ID');
    if (!key || !bot) return { ok: false, info: '플로우 미연결' };
    /* '자세히 보기' 버튼이 안 열리는 환경(팝업 차단 등)도 있어 본문 끝에 링크를 글자로도 넣음 (2026-12-10) */
    var body = { receiverId: u.flowId || u.email, title: trim(title, 50), contents: trim(text, 7700) + (url ? '\n\n바로 열기: ' + url : '') };
    if (url) body.url = url;
    var res = UrlFetchApp.fetch('https://api.flow.team/v1/bots/' + encodeURIComponent(bot) + '/notifications', {
      method: 'post', contentType: 'application/json', headers: { 'x-flow-api-key': key }, payload: JSON.stringify(body), muteHttpExceptions: true
    });
    var code = res.getResponseCode(), txt = res.getContentText(), j = null;
    try { j = JSON.parse(txt); } catch (e) { /* 본문이 JSON이 아님 */ }
    var okFlag = code >= 200 && code < 300 && !(j && j.response && j.response.success === false);
    return { ok: okFlag, info: okFlag ? 'HTTP ' + code : 'HTTP ' + code + ' ' + trim(txt, 120) };
  }
  function gchatSend(u, title, text, url) {
    var hook = prop_('GCHAT_WEBHOOK_' + u.orgId);
    if (!hook) return { ok: false, info: '구글챗 미연결' };
    var msg = '<users/' + u.email + '> *' + title + '*\n' + text + (url ? '\n' + url : '');
    var res = UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json; charset=UTF-8', payload: JSON.stringify({ text: trim(msg, 3800) }), muteHttpExceptions: true });
    var code = res.getResponseCode();
    return { ok: code >= 200 && code < 300, info: 'HTTP ' + code + (code >= 300 ? ' ' + trim(res.getContentText(), 120) : '') };
  }

  /**
   * 한 사람에게 알림. opts.skipPrefs = 개인 설정과 무관하게 보냄(가입 승인 등), opts.event = 로그용 이름
   * 메일은 설정(기본 켜짐)에 따라, 메신저는 사업장 기본 채널로 보낸다.
   */
  function send(email, title, text, url, opts) {
    opts = opts || {};
    if (String(email || '').indexOf('@') < 0) return; // 시스템 기안자(B2B 발주 접수함 'b2b-intake' 등)는 알림 없음
    if (String(Db.cfg('notifyMute', '')) === '1') { log(email, 'mute', opts.event || title, true, '알림 일시 중지 중'); return; } // 시험·이관 때 최고관리자가 잠시 끔
    var u = Db.one('Users', 'email', email);
    var ev = opts.event || title;
    var body = function () { return '<p>' + esc_(text).replace(/\n/g, '<br>') + '</p>' + (url ? '<p><a href="' + esc_(url) + '">열기</a></p>' : ''); };
    if (!u || u.status !== 'active') { Out.mail(email, title, body()); return; }
    var p = prefs(u), ch = channelOf(u), skip = !!opts.skipPrefs;
    if (ch === 'gchat' && !prop_('GCHAT_WEBHOOK_' + u.orgId) && u.flowId) ch = 'flow'; // 구글챗이 아직 연결 안 됐고 플로우 계정이 있으면 플로우로
    if (digestOf(u).length) { // 정해진 시각에 모아서 플로우로만 (예: 최정우 대표 12시·16시)
      if (!skip && p.mail) { if (Out.mail(email, title, body()) !== false) log(email, 'mail', ev, true, ''); }
      Db.insert('NotifyQueue', { at: nowIso_(), to: email, event: ev, title: trim(title, 120), text: trim(text, 1500), url: url || '', sentAt: '' });
      log(email, 'queue', ev, true, '모아 보내기 대기 (' + digestOf(u).join('시·') + '시)');
      return;
    }
    if (skip || p.mail) { if (Out.mail(email, title, body()) !== false) log(email, 'mail', ev, true, ''); }
    var r = null;
    try {
      if (ch === 'flow' && (skip || p.flow) && String(Db.cfg('flowDocOn', '')) === '1') { /* 결재 알림의 플로우 발송은 Config flowDocOn=1 일 때만 */ r = flowSend(u, title, text, url); log(email, 'flow', ev, r.ok, r.info); }
      else if (ch === 'gchat' && (skip || p.gchat)) { r = gchatSend(u, title, text, url); log(email, 'gchat', ev, r.ok, r.info); }
    } catch (e) { log(email, ch, ev, false, e && e.message); }
  }

  /**
   * 개선 요청 결과를 요청한 사람에게 플로우 알림봇으로 바로 알린다 (사업장 채널과 상관없이).
   * 대상 상태: 반영완료 · 반려 · 보류. 끄기: Config reqFlowOn = '0'. 처리한 사람이 요청자 본인이면 보내지 않는다(opts.force 제외).
   */
  var REQ_WORD = { '반영완료': '반영이 완료됐습니다', '반려': '반려됐습니다', '보류': '보류됐습니다' };
  function reqText(r, to, note, release, by) {
    var lines = [];
    lines.push((r.requesterName || '') + '님, 올려 주신 개선 요청이 ' + (REQ_WORD[to] || to + ' 상태가 됐습니다') + '.');
    lines.push('');
    lines.push('요청: ' + (r.no || '') + ' ' + (r.title || ''));
    lines.push('결과: ' + to + (release && to === '반영완료' ? ' (버전 ' + release + ')' : ''));
    if (note) lines.push((to === '반영완료' ? '반영 내용: ' : '사유: ') + note);
    if (by) lines.push('처리: ' + by);
    lines.push('');
    lines.push('더 필요한 점이 있으면 요청 화면에 댓글로 남겨 주세요.');
    return lines.join('\n');
  }
  var reqHook = null; // 자동 테스트용
  function reqResult(r, to, note, release, c, opts) {
    opts = opts || {};
    if (!REQ_WORD[to] || r.space !== 'company') return { ok: false, info: '대상 아님' };
    if (!opts.force && c && c.email === r.requester) return { ok: false, info: '본인 처리' };
    if (String(Db.cfg('reqFlowOn', '1')) === '0') return { ok: false, info: '꺼짐' };
    if (String(Db.cfg('notifyMute', '')) === '1') { log(r.requester, 'mute', '개선 요청 결과', true, '알림 일시 중지 중'); return { ok: false, info: '알림 일시 중지' }; }
    var title = (opts.force ? '[시험] ' : '') + '[개선 요청 ' + (r.no || '') + '] ' + to;
    var text = reqText(r, to, note, release, c && c.user ? c.user.name : '');
    var url = (prop_('APP_URL') || '') + '#/req/' + r.reqId;
    var u = Db.one('Users', 'email', r.requester) || { email: r.requester };
    var res;
    try { res = reqHook ? (reqHook(u.email, title, text, url), { ok: true, info: '테스트 훅' }) : flowSend(u, title, text, url); }
    catch (e) { res = { ok: false, info: e && e.message }; }
    log(r.requester, 'flow', '개선 요청 결과', res.ok, res.info);
    return res;
  }

  /** 플로우 알림봇으로 받을 수 있는 사람인지 (키·봇이 있고 플로우 계정이 연결됨) */
  function flowReachable(email) { var u = Db.one('Users', 'email', email); return !!(prop_('FLOW_API_KEY') && prop_('FLOW_BOT_ID') && u && u.status === 'active' && u.flowId); }
  function digestOf(u) { var n = (u && u.notify) || {}; return Array.isArray(n.digest) ? n.digest.map(Number).filter(function (h) { return h >= 0 && h < 24; }) : []; }
  /**
   * 10분마다 실행(digestJob). 모아 보내기 시각(시)이 되면 그 사람에게 플로우 알림봇으로 한 번에 보낸다.
   * 내용 = 지금 그 사람이 결재할 문서 목록 + 지난번 이후 쌓인 다른 알림(반려·완료·댓글 등). 보낼 게 없으면 보내지 않는다. 주말은 쉰다.
   */
  function digestRun(now) {
    now = now || new Date();
    var dow = Number(Utilities.formatDate(now, 'Asia/Seoul', 'u')), hour = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H')), day = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
    if (dow > 5 && String(Db.cfg('digestWeekend', '')) !== '1') return [];
    var out = [], appUrl = prop_('APP_URL') || '';
    Db.rows('Users').forEach(function (u) {
      var hours = digestOf(u);
      if (u.status !== 'active' || hours.indexOf(hour) < 0) return;
      var key = 'digestSent|' + u.email, slot = day + ' ' + hour;
      if (String(Db.cfg(key, '')) === slot) return;
      Db.setCfg(key, slot, '모아 보내기 마지막 발송 (자동)');
      var docs = {}; Db.rows('Docs').forEach(function (x) { if (x.status === 'progress') docs[x.docId] = x; });
      var todo = Db.rows('Steps').filter(function (r) { return r.approver === u.email && r.status === 'pending' && docs[r.docId]; })
        .map(function (r) { return docs[r.docId]; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
      var queued = Db.rows('NotifyQueue').filter(function (q) { return q.to === u.email && !q.sentAt; });
      var others = queued.filter(function (q) { return q.event !== '결재 요청' && q.event !== '리마인드'; });
      var lines = [];
      if (todo.length) {
        lines.push('결재하실 문서 ' + todo.length + '건');
        todo.slice(0, 30).forEach(function (x, i) { lines.push((i + 1) + '. ' + (x.docNo || '') + ' ' + x.title + ' (기안 ' + x.authorName + (x.submittedAt ? ', ' + Utilities.formatDate(new Date(x.submittedAt), 'Asia/Seoul', 'M/d HH:mm') : '') + ')'); });
        if (todo.length > 30) lines.push('외 ' + (todo.length - 30) + '건');
      }
      if (others.length) {
        if (lines.length) lines.push('');
        lines.push('그 밖의 알림 ' + others.length + '건');
        others.slice(0, 20).forEach(function (q) { lines.push('· ' + q.title); });
      }
      var t = nowIso_();
      queued.forEach(function (q) { Db.update('NotifyQueue', q, { sentAt: t }); });
      if (!lines.length) { log(u.email, 'flow', '모아 보내기', true, hour + '시: 보낼 내용 없음'); return; }
      if (String(Db.cfg('notifyMute', '')) === '1') { log(u.email, 'mute', '모아 보내기', true, '알림 일시 중지 중'); return; }
      var title = '[전자결재] ' + hour + '시 알림' + (todo.length ? ' · 결재 대기 ' + todo.length + '건' : '');
      var r = flowSend(u, title, lines.join('\n'), appUrl + '#/box/todo');
      log(u.email, 'flow', '모아 보내기', r.ok, hour + '시 ' + r.info);
      out.push({ to: u.email, ok: r.ok, todo: todo.length, others: others.length });
    });
    return out;
  }
  /** 최고관리자: 사람별 알림 방식 (메일 끄기, 모아 보내기 시각) */
  function userSet(d, c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var u = Db.one('Users', 'email', d.email);
    if (!u) throw err_('invalid', '사용자를 찾을 수 없습니다');
    var n = u.notify || {};
    ['mail', 'flow', 'gchat'].forEach(function (k) { if (k in d) n[k] = !!d[k]; });
    if ('digest' in d) n.digest = (d.digest || []).map(Number).filter(function (h) { return h >= 0 && h < 24; });
    Db.update('Users', u, { notify: n, updatedAt: nowIso_() });
    return { email: u.email, name: u.name, notify: n, flowId: u.flowId || '' };
  }

  /** 최고관리자: 플로우 구성원 목록과 전자결재 인원을 이메일(없으면 같은 이름 1명)로 맞춰 Users.flowId 에 적는다 */
  function flowMatch(c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var key = prop_('FLOW_API_KEY');
    if (!key) throw err_('invalid', '플로우 API 키가 없습니다');
    var list = [], cursor = 0, guard = 0;
    while (cursor >= 0 && guard++ < 20) {
      var res = UrlFetchApp.fetch('https://api.flow.team/v2/employees?cursor=' + cursor, { headers: { 'x-flow-api-key': key }, muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw err_('invalid', '플로우 구성원 조회 실패: HTTP ' + res.getResponseCode());
      var j = JSON.parse(res.getContentText()), body = j.response && j.response.data ? j.response.data : j;
      (body.employees || []).forEach(function (e) { if (e.isActive !== false) list.push(e); });
      cursor = body.hasNext ? Number(body.nextCursor) : -1;
    }
    var byMail = {}, byName = {};
    list.forEach(function (e) { [e.email, e.userId].forEach(function (m) { if (m) byMail[String(m).toLowerCase()] = e; }); var n = String(e.name || '').trim(); (byName[n] = byName[n] || []).push(e); });
    var out = { flowCount: list.length, byEmail: 0, byName: [], missing: [], changed: 0 };
    Db.rows('Users').forEach(function (u) {
      if (u.status !== 'active' || Org.isGuest(u)) return;
      var e = byMail[String(u.email).toLowerCase()], how = 'mail';
      if (!e) { var cands = byName[String(u.name || '').trim()] || []; if (cands.length === 1) { e = cands[0]; how = 'name'; } }
      if (!e) { out.missing.push(u.name); if (u.flowId) { Db.update('Users', u, { flowId: '' }); out.changed++; } return; } // 플로우에 없는 사람은 비워서 메일로 받게
      if (how === 'mail') out.byEmail++; else out.byName.push(u.name);
      if (String(u.flowId || '') !== String(e.userId)) { Db.update('Users', u, { flowId: e.userId }); out.changed++; }
    });
    return out;
  }

  /** 연결 상태 (최고관리자 화면) */
  function status(c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 볼 수 있습니다');
    var all = Db.rows('NotifyLog');
    var recent = all.slice(-25).reverse().map(Db.strip);
    var failed = all.slice(-100).filter(function (r) { return r.ok === 'N'; }).length;
    return {
      flow: { key: !!prop_('FLOW_API_KEY'), bot: !!prop_('FLOW_BOT_ID') },
      gchat: Org.orgList().map(function (o) { return { orgId: o.orgId, name: o.name, channel: o.channel, hook: !!prop_('GCHAT_WEBHOOK_' + o.orgId) }; }),
      recent: recent, failed: failed
    };
  }
  /** 나에게 테스트 알림: 메일 + 내 사업장 메신저 */
  function test(c) {
    var u = c.user, ch = channelOf(u), url = (prop_('APP_URL') || '') + '#/dashboard';
    var title = '[테스트] 라브 전자결재 알림', text = u.name + '님, 알림이 잘 도착하는지 확인하는 테스트입니다.';
    var out = { mail: true, channel: ch, ok: false, info: '' };
    Out.mail(u.email, title, '<p>' + esc_(text) + '</p>');
    var r = ch === 'flow' ? flowSend(u, title, text, url) : ch === 'gchat' ? gchatSend(u, title, text, url) : { ok: true, info: '메일만 사용' };
    out.ok = r.ok; out.info = r.info;
    log(u.email, ch === 'mail' ? 'mail' : ch, '테스트', r.ok, r.info);
    return out;
  }
  return { send: send, flowSend: flowSend, status: status, test: test, prefs: prefs, reqResult: reqResult, flowMatch: flowMatch, flowReachable: flowReachable, digestRun: digestRun, userSet: userSet, reqText: reqText, setReqHook: function (f) { reqHook = f; } };
})();

// ===== Dash.gs =====
/**
 * 지결 대시보드: 내가 볼 수 있는 문서 기준으로 현황을 집계한다.
 *  - 나의 할 일: 내가 결재할 문서(결재 안 함), 내 문서 진행·반려, 임시저장
 *  - 결재 지연: 누가 얼마나 결재를 안 했는지(미결 일수)
 *  - 사업장·부서별, 월별, 유형별 현황
 * 열람 범위는 문서 열람 규칙(Org.canView)을 그대로 따른다.
 */
var Dash = (function () {
  var DAY = 86400000;

  function days(iso, now) { var t = new Date(iso).getTime(); return isNaN(t) ? 0 : Math.max(0, Math.floor((now - t) / DAY)); }
  function num(v) { var n = Number(v); return isNaN(n) ? 0 : n; }
  function ym(iso) { return String(iso || '').slice(0, 7); }

  function build(d, c) {
    var now = Date.now(), e = c.email, thisYm = ym(new Date(now + 9 * 3600000).toISOString());
    var byDoc = {};
    Db.rows('Steps').forEach(function (r) { (byDoc[r.docId] = byDoc[r.docId] || []).push(r); });
    var drafts = 0, docs = [];
    Db.rows('Docs').forEach(function (x) {
      if (x.status === 'deleted' || x.source === 'sample' || x.source === 'legacy') return;
      if (x.status === 'draft') { if (x.author === e) drafts++; return; }
      if (Org.canView(x, byDoc[x.docId] || [], c)) docs.push(x);
    });
    var teams = {}; Org.teamList().forEach(function (t) { teams[t.teamId] = t; });
    var orgs = {}; Org.orgList().forEach(function (o) { orgs[o.orgId] = o; });

    var me = { todo: 0, oldest: 0, progress: 0, rejected: 0, doneMonth: 0, drafts: drafts };
    var allS = { done: 0, doneMonth: 0, progress: 0, rejected: 0 }, doneList = [];
    var todoList = [], myDocs = [], ccList = [], doneMine = [], waiting = [], person = {}, orgStat = {}, teamStat = {}, month = {}, typeStat = {};

    docs.forEach(function (x) {
      var st = (byDoc[x.docId] || []).slice().sort(function (a, b) { return a.seq - b.seq; });
      var pend = st.filter(function (r) { return r.status === 'pending'; });
      var amt = num(x.amount), o = x.orgId || '-', t = x.teamId || '-';
      // 내가 볼 수 있는 전체 문서 현황 (다른 사람이 올린 문서 포함)
      if (x.status === 'done' && days(x.doneAt || x.updatedAt, now) <= 14) doneMine.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, formId: x.formId, formName: x.formName, amount: x.amount, doneAt: x.doneAt || x.updatedAt, mine: x.author === e, iApproved: st.some(function (r) { return r.approver === e && r.status === 'approved'; }) });
      if (x.status === 'done') {
        allS.done++; if (ym(x.doneAt) === thisYm) allS.doneMonth++;
        doneList.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, team: teams[x.teamId] ? teams[x.teamId].team : x.team, org: orgs[x.orgId] ? orgs[x.orgId].name : '', formName: x.formName, amount: x.amount, doneAt: x.doneAt || x.updatedAt });
      } else if (x.status === 'progress') allS.progress++;
      else if (x.status === 'rejected' || x.status === 'withdrawn') allS.rejected++;
      orgStat[o] = orgStat[o] || { orgId: o, name: orgs[o] ? orgs[o].name : (o === 'GUEST' ? '게스트' : '기타'), progress: 0, done: 0, rejected: 0, amountMonth: 0 };
      teamStat[t] = teamStat[t] || { teamId: t, name: teams[t] ? teams[t].team : '-', org: orgs[o] ? orgs[o].name : '', progress: 0, done: 0, rejected: 0 };
      if (x.status === 'progress') { orgStat[o].progress++; teamStat[t].progress++; }
      if (x.status === 'done') { orgStat[o].done++; teamStat[t].done++; }
      if (x.status === 'rejected') { orgStat[o].rejected++; teamStat[t].rejected++; }

      if (x.status === 'progress') {
        var pd = pend.map(function (r) { return { name: r.approverName, email: r.approver, days: days(r.pendingAt || x.submittedAt, now), label: r.label, locked: r.locked === 'Y' }; });
        var maxd = pd.reduce(function (m, r) { return Math.max(m, r.days); }, 0);
        waiting.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, formId: x.formId, formName: x.formName, amount: x.amount, days: maxd, pending: pd,
          team: teams[x.teamId] ? teams[x.teamId].team : (x.team || ''), submittedAt: x.submittedAt, mine: x.author === e, myTurn: pend.some(function (r) { return r.approver === e; }),
          approved: st.filter(function (r) { return r.status === 'approved' && !/기안자 본인/.test(String(r.comment || '')); }).map(function (r) { return r.approverName; }) });
        pend.forEach(function (r) {
          var p = person[r.approver] = person[r.approver] || { email: r.approver, name: r.approverName, pending: 0, maxDays: 0, sumDays: 0 };
          var dd = days(r.pendingAt || x.submittedAt, now); p.pending++; p.sumDays += dd; if (dd > p.maxDays) p.maxDays = dd;
        });
        if (pend.some(function (r) { return r.approver === e; })) {
          var my = pend.filter(function (r) { return r.approver === e; })[0], dd2 = days(my.pendingAt || x.submittedAt, now);
          me.todo++; if (dd2 > me.oldest) me.oldest = dd2;
          todoList.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, formId: x.formId, formName: x.formName, amount: x.amount, days: dd2, role: my.label || '결재', submittedAt: x.submittedAt,
            others: pend.filter(function (r) { return r.approver !== e; }).map(function (r) { return r.approverName; }), approved: st.filter(function (r) { return r.status === 'approved' && r.approver !== e && !/기안자 본인/.test(String(r.comment || '')); }).map(function (r) { return r.approverName; }) });
        }
      }
      // v0.36 결재 완료 후 협조 대기 (출고요청서·재무 잠금 제외, Config coopPosition=inline이면 없음)
      if (x.status === 'done' && x.formId !== 'SHP' && String(Db.cfg('coopPosition', 'after')) !== 'inline') {
        var myCo = pend.filter(function (r) { return r.approver === e && String(r.label || '') === '협조' && r.locked !== 'Y'; })[0];
        if (myCo) {
          var dc = days(myCo.pendingAt || x.doneAt || x.submittedAt, now);
          me.todo++; if (dc > me.oldest) me.oldest = dc;
          todoList.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, formId: x.formId, formName: x.formName, amount: x.amount, days: dc, role: '협조 · 결재 완료', coop: true, submittedAt: x.submittedAt,
            others: [], approved: st.filter(function (r) { return r.status === 'approved' && r.approver !== e && !/기안자 본인/.test(String(r.comment || '')); }).map(function (r) { return r.approverName; }) });
        }
      }
      if (x.author === e) {
        if (x.status === 'progress') { me.progress++; myDocs.push({ docId: x.docId, docNo: x.docNo, title: x.title, formId: x.formId, formName: x.formName, amount: x.amount, status: x.status, submittedAt: x.submittedAt, digest: pend.some(function (r) { var u = Db.one('Users', 'email', r.approver); return u && u.notify && Array.isArray(u.notify.digest) && u.notify.digest.length; }), pending: pend.map(function (r) { return { name: r.approverName, days: days(r.pendingAt || x.submittedAt, now), label: r.label }; }) }); }
        if (x.status === 'rejected' && days(x.doneAt || x.updatedAt, now) <= 30) { var rj = st.filter(function (r) { return r.status === 'rejected'; })[0]; me.rejected++; myDocs.push({ docId: x.docId, docNo: x.docNo, title: x.title, formId: x.formId, formName: x.formName, amount: x.amount, status: x.status, rejectBy: rj ? rj.approverName : '', rejectNote: rj ? String(rj.comment || '') : '', at: x.doneAt || x.updatedAt, pending: [] }); }
      }
      if ((x.cc || []).indexOf(e) >= 0 && x.author !== e && days(x.submittedAt || x.updatedAt, now) <= 30) ccList.push({ docId: x.docId, docNo: x.docNo, title: x.title, authorName: x.authorName, formId: x.formId, formName: x.formName, amount: x.amount, status: x.status, at: x.doneAt || x.submittedAt });
      var doneAt = ym(x.doneAt);
      if (x.status === 'done' && doneAt) {
        var m = month[doneAt] = month[doneAt] || { ym: doneAt, done: 0, amount: 0 };
        m.done++; m.amount += amt;
        if (doneAt === thisYm) {
          if (x.author === e) me.doneMonth++;
          orgStat[o].amountMonth += amt;
          var tp = (x.data && x.data.expType) || x.formName;
          var ts = typeStat[tp] = typeStat[tp] || { type: tp, n: 0, amount: 0 };
          ts.n++; ts.amount += amt;
        }
      }
    });

    var months = [];
    for (var i = 5; i >= 0; i--) {
      var dt = new Date(now + 9 * 3600000); dt.setUTCDate(1); dt.setUTCMonth(dt.getUTCMonth() - i);
      var k = dt.toISOString().slice(0, 7); months.push(month[k] || { ym: k, done: 0, amount: 0 });
    }
    var byDays = function (a, b) { return b.days - a.days; };
    return {
      me: me,
      all: allS,
      doneRecent: doneList.sort(function (a, b) { return String(b.doneAt) > String(a.doneAt) ? 1 : -1; }).slice(0, 12),
      todo: todoList.sort(byDays).slice(0, 50),
      myDocs: myDocs.sort(function (a, b) { return (a.status === 'rejected' ? 0 : 1) - (b.status === 'rejected' ? 0 : 1); }).slice(0, 30),
      done: doneMine.sort(function (a, b) { return String(b.doneAt) > String(a.doneAt) ? 1 : -1; }).slice(0, 15),
      cc: ccList.sort(function (a, b) { return String(b.at) > String(a.at) ? 1 : -1; }).slice(0, 20),
      reportable: canReport(c),
      waiting: waiting.sort(byDays).slice(0, 12),
      // 대시보드 첫 화면 '결재 승인 전 문서' (사용자 요청 2026-12-07): 내가 볼 수 있는 진행 중 문서 전부, 오래 기다린 순
      waitingAll: waiting.slice().sort(function (a, b) { return b.days - a.days || (String(a.submittedAt) > String(b.submittedAt) ? 1 : -1); }).slice(0, 200),
      waitingTotal: waiting.length,
      people: Object.keys(person).map(function (k) { var p = person[k]; p.avgDays = p.pending ? Math.round(p.sumDays / p.pending) : 0; delete p.sumDays; return p; })
        .sort(function (a, b) { return b.maxDays - a.maxDays || b.pending - a.pending; }).slice(0, 12),
      orgs: Object.keys(orgStat).map(function (k) { return orgStat[k]; }),
      teams: Object.keys(teamStat).map(function (k) { return teamStat[k]; }).filter(function (t) { return t.progress + t.done + t.rejected > 0; })
        .sort(function (a, b) { return (b.progress + b.done) - (a.progress + a.done); }).slice(0, 10),
      months: months,
      types: Object.keys(typeStat).map(function (k) { return typeStat[k]; }).sort(function (a, b) { return b.amount - a.amount; }).slice(0, 8),
      scope: Org.seesAll(c.user) ? 'all' : 'visible',
      total: docs.length
    };
  }
  function canReport(c) { return !Org.isGuest(c.user) && !!Org.seesAll(c.user); }
  /** 첫 화면(대시보드): 내 할 일만. 회사 전체 통계는 report 로 분리 */
  function mine(d, c) {
    var b = build(d, c);
    return { me: b.me, todo: b.todo, done: b.done, myDocs: b.myDocs, cc: b.cc, waiting: b.waitingAll, waitingTotal: b.waitingTotal, reportable: b.reportable, total: b.total };
  }
  /** 결재 현황 리포트: 대표·재무·최고관리자·전체 열람만 */
  function report(d, c) {
    if (!canReport(c)) throw err_('forbidden', '대표·재무·최고관리자만 볼 수 있습니다');
    var b = build(d, c);
    delete b.todo; delete b.myDocs; delete b.cc; delete b.done; delete b.waitingAll;
    return b;
  }
  return { build: build, mine: mine, report: report };
})();

// ===== Ship.gs =====
/**
 * 출고요청서 -> 발송리스트 구글시트 자동 입력.
 *
 * 시트(Config shipSheetId, shipSheetGid)의 한 줄 = 물품 1개 + 받는 분 1명.
 *   A 물품명 / B 수량 / C 빈칸 / D 이름 / E 연락처 / F 빈칸 / G 주소 / H 요청사항 / I 구분 / J 지결 승인 여부
 *   K 블로거 닉네임 / L 빈칸 / M 상품 출고일 / N 전자결재 문서번호 / O 송장번호
 * 규칙
 *  - 상신: 시트 맨 위(2행)에 새 줄을 끼워 넣고 J = '예정'
 *  - 최종 승인: 그 문서번호 줄의 J = '승인' / 반려·회수: 줄 삭제
 *  - 내용 수정(출고요청서 문서를 고침): 같은 문서번호 줄을 제자리에서 고친다. K(닉네임), M(출고일), O(송장번호)는 건드리지 않는다.
 *  - 시트 연결이 안 되어도 결재는 멈추지 않는다. 실패는 ShipLog 탭에 남긴다.
 */
var Ship = (function () {
  var COLS = 16, COL_NO = 14, COL_CODE = 16; // 15열 = 송장번호, 16열 = 품번

  function enabled(d) { return d && d.formId === 'SHP' && d.orgId !== 'GUEST' && !!Db.cfg('shipSheetId', ''); }

  var sheetHook = null; // 자동 테스트용
  function sheet() {
    if (sheetHook) return sheetHook();
    var ss = SpreadsheetApp.openById(String(Db.cfg('shipSheetId', '')));
    var gid = Number(Db.cfg('shipSheetGid', 0)), s = null;
    ss.getSheets().forEach(function (x) { if (x.getSheetId() === gid) s = x; });
    if (!s) s = ss.getSheetByName('발송 리스트');
    if (!s) throw new Error('발송 리스트 탭을 찾을 수 없습니다');
    return s;
  }
  function log(docNo, ev, ok, info) {
    try { Db.insert('ShipLog', { at: nowIso_(), docNo: docNo || '', event: ev, ok: ok ? 'Y' : 'N', info: String(info || '').slice(0, 200) }); } catch (e) { /* 무시 */ }
  }
  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function qtyOf(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return isNaN(n) || n <= 0 ? clean(v) : n; }

  // ---------- v0.42 대량납품(송장수량추가가능) (2026-12-23 사용자 요청) ----------
  // 출고 목적이 대량납품이면 받는 사람마다 송장 수(boxes)를 정하고, 제품 수량을 송장별로 나눈다(boxQty[송장][제품]).
  // 발송리스트에는 송장마다 받는 사람 이름 뒤에 ' (1/4)'를 붙여 줄을 따로 쓴다 → 이지어드민 합포(이름·연락처·주소가 같으면 한 송장)가
  // 송장마다 갈라져 송장이 N장 나온다. 퀵·화물·차량(송장 없음)은 나누지 않는다.
  var BULK = '대량납품(송장수량추가가능)', BOX_MAX = 100;
  var BULK_PH = '예: 납품처·PO번호 (○○몰 1,000개, 송장 나눠서 출고)';
  function isBulk(data) { return /^대량납품/.test(clean((data || {}).category)); }
  function catShort(v) { return clean(String(v == null ? '' : v).replace(/\s*\(송장수량추가가능\)/, '')); }
  function intOf(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d]/g, '')); return isNaN(n) ? 0 : n; }
  /** 제품마다 송장 n개에 고르게 나눈다. 나머지는 이어서 돌아가며 넣어 송장끼리 총수량 차이가 1을 넘지 않는다 */
  function splitEven(items, n) {
    var out = [], k, off = 0;
    for (k = 0; k < n; k++) out.push(items.map(function () { return 0; }));
    items.forEach(function (it, j) {
      var q = intOf(it.qty), base = Math.floor(q / n), rem = q % n;
      for (k = 0; k < n; k++) out[k][j] = base;
      for (k = 0; k < rem; k++) out[(off + k) % n][j] += 1;
      off = (off + rem) % n;
    });
    return out;
  }
  function boxShapeOk(bq, n, m) { return Array.isArray(bq) && bq.length === n && bq.every(function (row) { return Array.isArray(row) && row.length === m; }); }
  /** 상신·수정 검사: 송장 수 ≤ 제품 총수량, 제품별 송장 합계 = 수량, 빈 송장 없음 */
  function validate(data) {
    var errs = [];
    if (!isBulk(data)) return errs;
    (data.recipients || []).forEach(function (r, i) {
      var nb = intOf(r.boxes); if (nb <= 1) return;
      var who = '받는 사람 ' + (i + 1) + (r.rname ? '(' + r.rname + ')' : '');
      if (nb > BOX_MAX) { errs.push(who + ' 송장 수(최대 ' + BOX_MAX + '개)'); return; }
      var tot = 0; (r.items || []).forEach(function (it) { tot += intOf(it.qty); });
      if (nb > tot) { errs.push(who + ' 송장 수(' + nb + '개)가 제품 총수량(' + tot + '개)보다 많아요'); return; }
      var bq = r.boxQty || [];
      (r.items || []).forEach(function (it, j) { var s = 0; bq.forEach(function (row) { s += intOf(row[j]); }); if (s !== intOf(it.qty)) errs.push(who + ' ' + it.name + ' 송장별 수량 합계(' + s + ')가 제품 수량(' + intOf(it.qty) + ')과 달라요'); });
      bq.forEach(function (row, k) { var s = 0; row.forEach(function (x) { s += intOf(x); }); if (!s) errs.push(who + ' 송장 ' + (k + 1) + '에 넣은 제품이 없어요'); });
    });
    return errs;
  }
  /** DB Forms의 출고요청서 '출고 목적'에 대량납품을 넣는다 (여러 번 실행해도 안전) */
  function ensureForm() {
    var f = Db.one('Forms', 'formId', 'SHP'); if (!f) return false;
    var fs = JSON.parse(JSON.stringify(f.fields || [])), changed = false;
    fs.forEach(function (x) {
      if (x.key === 'category' && Array.isArray(x.options) && x.options.indexOf(BULK) < 0) {
        var at = x.options.indexOf('올리브영·쿠팡 납품');
        x.options.splice(at >= 0 ? at + 1 : Math.max(0, x.options.length - 1), 0, BULK); changed = true;
      }
      if (x.key === 'reason' && x.phBy && !x.phBy[BULK]) { x.phBy[BULK] = BULK_PH; changed = true; }
    });
    if (changed) Db.update('Forms', f, { fields: fs });
    return changed;
  }

  /** 문서 내용 -> 시트 줄들 (구분·요청사항은 문서 단위, 나머지는 표 한 줄마다) */
  function linesOf(d) {
    var data = d.data || {}, cat = catShort(data.category), reason = clean(data.reason);
    var gubun = reason ? (cat ? cat + '(' + reason + ')' : reason) : cat;
    var note = clean(data.note), when = clean(data.shipDate);
    if (when) note = (note ? note + ' ' : '') + '[출고희망 ' + when + ']';
    var prods = products(), byName = {}, byCode = {}, out = [];
    prods.forEach(function (p) { byName[p.name] = p; if (p.code) byCode[p.code] = p; });
    function pushLine(base, name) {
      var p = byName[clean(name)], code = p ? p.code : '';
      if (code && code.indexOf('+') >= 0) {
        // 세트 품목: 구성품마다 한 줄씩, 각자 품번을 단다
        code.split('+').forEach(function (c) { var part = byCode[c]; out.push(Object.assign({}, base, { name: part ? part.name : c, code: c })); });
      } else out.push(Object.assign({}, base, { name: clean(name), code: code }));
    }
    // v0.42 대량납품: 송장마다 이름 뒤 (k/N)를 붙여 따로 쓴다 (택배만. 퀵·용차는 송장이 없어 나누지 않음)
    var split = isBulk(data) && !isDirect(d) && Array.isArray(data.recipients) && data.recipients.some(function (r) { return intOf(r.boxes) > 1 && boxShapeOk(r.boxQty, intOf(r.boxes), (r.items || []).length); });
    if (split) {
      data.recipients.forEach(function (r) {
        var nb = intOf(r.boxes), base0 = { rname: clean(r.rname), phone: clean(r.phone), addr: clean(r.addr), note: note, gubun: gubun };
        if (!(nb > 1 && boxShapeOk(r.boxQty, nb, (r.items || []).length))) {
          (r.items || []).forEach(function (it) { if (it && clean(it.name)) pushLine(Object.assign({}, base0, { qty: qtyOf(it.qty) }), it.name); });
          return;
        }
        r.boxQty.forEach(function (row, k) {
          var tag = (k + 1) + '/' + nb;
          (r.items || []).forEach(function (it, j) {
            var q = intOf(row[j]); if (!q || !it || !clean(it.name)) return;
            pushLine(Object.assign({}, base0, { qty: q, rname: base0.rname + ' (' + tag + ')', note: (note ? note + ' ' : '') + '[대량납품 송장 ' + tag + ']' }), it.name);
          });
        });
      });
      return out;
    }
    (data.items || []).forEach(function (r) {
      if (!r || !clean(r.name)) return;
      pushLine({ qty: qtyOf(r.qty), rname: clean(r.rname), phone: clean(r.phone), addr: clean(r.addr), note: note, gubun: gubun }, r.name);
    });
    return out;
  }
  function rowOf(l, status, docNo) { return [l.name, l.qty, '', l.rname, l.phone, '', l.addr, l.note, l.gubun, status, '', '', '', docNo, '', l.code || '']; }

  /** 문서번호가 N열에 있는 줄 번호들 */
  function findRows(s, docNo) {
    var last = s.getLastRow(), out = [];
    if (last < 2) return out;
    var vals = s.getRange(2, COL_NO, last - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) if (String(vals[i][0]).trim() === docNo) out.push(i + 2);
    return out;
  }
  function putLine(s, row, l) {
    s.getRange(row, 1, 1, 2).setValues([[l.name, l.qty]]);
    s.getRange(row, 4, 1, 1).setValue(l.rname);
    s.getRange(row, 5, 1, 1).setNumberFormat('@').setValue(l.phone);
    s.getRange(row, 7, 1, 3).setValues([[l.addr, l.note, l.gubun]]);
    s.getRange(row, COL_CODE, 1, 1).setValue(l.code || '');
  }
  function copyLook(s, srcRow, dstRow, n) {
    try {
      var src = s.getRange(srcRow, 1, 1, COLS), dst = s.getRange(dstRow, 1, n, COLS);
      src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      src.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    } catch (e) { /* 서식 복사는 못 해도 데이터는 쓴다 */ }
  }

  /**
   * 문서 내용을 시트에 맞춘다. status가 있으면 J열도 그 값으로.
   * 이미 있는 줄은 제자리 수정, 모자라면 마지막 줄 아래에(없으면 맨 위에) 추가, 남으면 삭제.
   */
  function sync(d, status) {
    var s = sheet(), docNo = String(d.docNo || '').trim();
    if (!docNo) throw new Error('문서번호가 없습니다');
    var want = linesOf(d), have = findRows(s, docNo), i;
    if (!want.length && !have.length) return 0;
    for (i = 0; i < Math.min(want.length, have.length); i++) {
      putLine(s, have[i], want[i]);
      if (status) s.getRange(have[i], 10, 1, 1).setValue(status);
    }
    if (want.length > have.length) {
      var extra = want.slice(have.length), at;
      if (have.length) { at = have[have.length - 1] + 1; s.insertRowsAfter(at - 1, extra.length); copyLook(s, at - 1, at, extra.length); }
      else { at = 2; s.insertRowsBefore(2, extra.length); copyLook(s, 2 + extra.length, 2, extra.length); }
      s.getRange(at, 5, extra.length, 1).setNumberFormat('@');
      s.getRange(at, 1, extra.length, COLS).setValues(extra.map(function (l) { return rowOf(l, status || '예정', docNo); }));
    }
    if (have.length > want.length) {
      for (i = have.length - 1; i >= want.length; i--) s.deleteRow(have[i]);
    }
    return want.length;
  }
  function setStatus(docNo, status) {
    var s = sheet(), rows = findRows(s, docNo);
    rows.forEach(function (r) { s.getRange(r, 10, 1, 1).setValue(status); });
    return rows.length;
  }
  function removeRows(docNo) {
    var s = sheet(), rows = findRows(s, docNo);
    for (var i = rows.length - 1; i >= 0; i--) s.deleteRow(rows[i]);
    return rows.length;
  }

  /**
   * v0.28 (2026-12-18) 퀵·용차 출고 별도 관리. 발송 방법이 퀵·화물·차량(용차)이면 이지어드민에 안 올리므로(송장 없음)
   * 이카운트 재고 차감이 자동으로 안 된다. 최종 승인된 문서를 별도 재고 시트(발송리스트와 분리, Config ecSheetId,
   * 기본 = '[물류] 퀵·용차 출고 재고차감' 1v6zI5jE…)의 '퀵·용차 출고' 탭에 품번별로 적고,
   * 담당자가 이카운트에서 마이너스 친 뒤 K열(이카운트 차감)을 체크한다. '이카운트 차감 대기' 탭 = 미차감 품번별 합계(QUERY).
   * 방법 목록 = Config ecDirectMethods (기본 '퀵,화물·차량'). 차감 체크된 줄은 절대 지우지 않고 메모만 남긴다.
   */
  var EC_TAB = '퀵·용차 출고';
  var EC_HEAD = ['승인일', '전자결재 문서번호', '발송 방법', '출고 희망일', '구분', '받는 분', '물품명', '품번(이카운트)', '수량', '상신자', '이카운트 차감', '메모'];
  var EC_COLS = EC_HEAD.length;
  var ecHook = null; // 자동 테스트용
  function directMethods() { return String(Db.cfg('ecDirectMethods', '퀵,화물·차량')).split(',').map(function (s) { return s.trim(); }).filter(String); }
  function methodOf(d) { return clean(((d && d.data) || {}).method); }
  function isDirect(d) { var m = methodOf(d); return !!m && directMethods().indexOf(m) >= 0; }
  function methodLabel(m) { return m === '화물·차량' ? '용차(화물·차량)' : m; }
  function ecSheet() {
    if (ecHook) return ecHook();
    var ss = SpreadsheetApp.openById(ecSheetId());
    var s = ss.getSheetByName(EC_TAB);
    if (s) return s;
    s = ss.insertSheet(EC_TAB, 0); // 누가 탭을 지웠을 때만
    s.getRange(1, 1, 1, EC_COLS).setValues([EC_HEAD]).setFontWeight('bold');
    s.setFrozenRows(1);
    return s;
  }
  function ecSheetId() { return String(Db.cfg('ecSheetId', '1v6zI5jE9AgSUSEfo7uknRd8j7RqWme65BX6KSLlMmek')).trim(); }
  function ecEnabled(d) { return d && d.formId === 'SHP' && d.orgId !== 'GUEST' && (!!ecHook || (!!ecSheetId() && ecSheetId() !== 'off')); }
  function ecRows(s, docNo) {
    var last = s.getLastRow(), out = [];
    if (last < 2) return out;
    var vals = s.getRange(2, 1, last - 1, EC_COLS).getValues();
    for (var i = 0; i < vals.length; i++) if (String(vals[i][1]).trim() === docNo) out.push({ row: i + 2, done: vals[i][10] === true || String(vals[i][10]).toUpperCase() === 'TRUE', v: vals[i] });
    return out;
  }
  function kstDay(iso) { var t = iso ? new Date(iso).getTime() : Date.now(); if (isNaN(t)) t = Date.now(); return new Date(t + 9 * 3600e3).toISOString().slice(0, 10); }
  /** 문서 상태에 맞춰 퀵·용차 탭을 맞춘다. 최종 승인 + 퀵·용차면 줄이 있어야 하고, 아니면 없어야 한다. */
  function ecSync(d, isDone) {
    var docNo = String(d.docNo || '').trim();
    if (!docNo) return 0;
    var want = [];
    if (isDone && isDirect(d)) {
      var data = d.data || {}, who = Db.one('Users', 'email', d.author);
      var day = kstDay(d.doneAt), m = methodLabel(methodOf(d)), by = d.authorName || (who && who.name) || d.author || '';
      want = linesOf(d).map(function (l) { return [day, docNo, m, clean(data.shipDate), l.gubun, l.rname, l.name, l.code || '', l.qty, by, false, '']; });
    }
    var s = ecSheet(), have = ecRows(s, docNo);
    if (!want.length && !have.length) return 0;
    var key = function (r) { return [r[2], r[5], r[6], r[7], r[8]].join('|'); };
    var same = want.length === have.length && want.every(function (w, i) { return key(w) === key(have[i].v); });
    if (same) return want.length;
    if (have.some(function (h) { return h.done; })) { // 이미 이카운트에서 차감한 줄은 안 지운다
      have.forEach(function (h) { s.getRange(h.row, 12, 1, 1).setValue('⚠ ' + kstDay() + ' 문서 ' + (want.length ? '내용 바뀜' : '취소·반려·발송방법 변경') + ' - 이카운트 확인 필요'); });
      return -1;
    }
    for (var i = have.length - 1; i >= 0; i--) s.deleteRow(have[i].row);
    if (want.length) {
      var at = s.getLastRow() + 1;
      s.getRange(at, 1, want.length, EC_COLS).setValues(want);
      try { s.getRange(at, 11, want.length, 1).insertCheckboxes(); } catch (e) { /* 체크박스는 못 넣어도 값(FALSE)은 들어감 */ }
    }
    return want.length;
  }

  /** 결재 엔진이 부르는 곳. ev = submit | done | reject | withdraw | edit(문서 상태에 맞춰 J 유지) */
  function onEvent(d, ev, opt) {
    if (d && d.formId === 'B2B') { if (typeof B2b !== 'undefined') B2b.onEvent(d, ev); return; } // v0.20 공동구매 발주 → 접수함에 결과 알림
    if (d && d.formId === 'INB') { if (typeof Inb !== 'undefined') Inb.onEvent(d, ev); return; }
    if (d && d.formId === 'USR') { if (typeof Usr !== 'undefined') Usr.onEvent(d, ev); return; } // v0.41 미국법인 입금 → 인보이스 번호·대장 시트 // v0.31 입고 확인 → 입고 등록 웹앱에 결과 알림
    if (d && d.formId === 'SHP' && d.data && d.data.hosp && typeof Hosp !== 'undefined') { try { Hosp.onEvent(d, ev); } catch (e) { /* 병원 입력 시트 표시는 실패해도 결재는 그대로 */ } } // v0.26 라이브치과 병원 출고
    if (ev === 'submit' && d && d.formId === 'SHP') { try { addrTouch(d); } catch (e) { /* 주소록 사용 횟수는 실패해도 무시 */ } }
    if (ev === 'done' && d && d.formId === 'SHP' && d.orgId !== 'GUEST' && !(opt && opt.quiet)) flowDone(d); // quiet = 결재자 제외로 완료(이미 출고된 건 중복 방지) // 시트 연결과 상관없이 플로우 알림
    if (ecEnabled(d) && (isDirect(d) || (ev !== 'submit' && ev !== 'done'))) { // 퀵·용차 재고 시트 (택배 상신·승인 때는 시트를 안 연다)
      try { var en = ecSync(d, ev === 'done' || d.status === 'done'); if (en) log(d.docNo, 'ecount', en > 0, en > 0 ? '퀵·용차 재고 시트 ' + en + '줄' : '차감된 줄이 있어 메모만 남김'); } catch (e) { log(d.docNo, 'ecount', false, e && e.message); }
    }
    if (!enabled(d)) return;
    try {
      var n;
      if (ev === 'submit') n = sync(d, '예정');
      else if (ev === 'done') { sync(d, '승인'); n = 1; }
      else if (ev === 'reject') n = removeRows(d.docNo); // 반려되면 시트 줄도 지운다 (2026-12-04 사용자 요청)
      else if (ev === 'withdraw') n = removeRows(d.docNo);
      else if (ev === 'unreject') n = sync(d, '예정'); // 반려를 풀면 지웠던 발송리스트 줄을 다시 넣는다
      else if (ev === 'edit') n = sync(d, d.status === 'done' ? '승인' : (d.status === 'rejected' ? '반려' : '예정'));
      log(d.docNo, ev, true, n + '줄');
    } catch (e) { log(d.docNo, ev, false, e && e.message); }
  }

  /** 최고관리자: 연결 확인 (시트를 열어 보기만 한다) */
  function check(c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var id = String(Db.cfg('shipSheetId', ''));
    if (!id) return { ok: false, info: '발송리스트 시트가 지정되지 않았습니다' };
    try {
      var s = sheet(), head = s.getRange(1, 1, 1, COLS).getValues()[0];
      var ok = String(head[0]).trim() === '물품명' && String(head[COL_NO - 1]).trim() === '전자결재 문서번호';
      log('', 'check', ok, ok ? '연결 정상' : '머리글이 예상과 다름');
      return { ok: ok, info: ok ? '연결 정상' : '머리글이 예상과 다릅니다: ' + head.join(' | '), name: s.getParent().getName(), tab: s.getName(), rows: s.getLastRow(), url: 'https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=' + s.getSheetId(), products: products(true).length, recent: recent() };
    } catch (e) { log('', 'check', false, e && e.message); return { ok: false, info: '시트를 열 수 없습니다. 서버 계정에 편집 권한이 있는지 확인해 주세요: ' + (e && e.message), recent: recent() }; }
  }
  /**
   * 출고 제품 이름 목록 = 발송리스트 시트 '입력 가이드' 탭(Config shipGuideGid, 기본 548170129)의 B열.
   * A열의 "1. 미백제" 같은 줄이 분류, B열이 물품명. D열 이후(수량 예시 등)는 읽지 않는다.
   * 물류팀이 시트에서 이름을 고치면 10분 안에 출고요청서 목록에 반영(캐시).
   */
  var guideHook = null; // 자동 테스트용: function () { return [[A, B], ...] }
  function products(fresh) {
    if (!guideHook && !Db.cfg('shipSheetId', '')) return [];
    var cache = null, key = 'shipProd3';
    try { cache = CacheService.getScriptCache(); } catch (e) { cache = null; }
    if (cache && !fresh && !guideHook) { var hit = cache.get(key); if (hit) { try { return JSON.parse(hit); } catch (e) { /* 다시 읽음 */ } } }
    var rows = [];
    try {
      if (guideHook) rows = guideHook();
      else {
        var ss = SpreadsheetApp.openById(String(Db.cfg('shipSheetId', ''))), gid = Number(Db.cfg('shipGuideGid', 548170129)), g = null;
        ss.getSheets().forEach(function (x) { if (x.getSheetId() === gid) g = x; });
        if (!g) g = ss.getSheetByName('입력 가이드');
        if (!g) return [];
        var last = g.getLastRow(); if (last < 1) return [];
        rows = g.getRange(1, 1, last, 3).getDisplayValues();
      }
    } catch (e) { console.error('ship products: ' + (e && e.message)); return []; }
    var out = [], seen = {}, cat = '', started = false;
    rows.forEach(function (r) {
      var a = clean(r[0]), b = clean(r[1]), c = clean(r[2]);
      if (/물품명/.test(a)) { started = true; return; }
      if (!started) return;
      if (a && /^\d+\s*\./.test(a)) cat = a.replace(/^\d+\s*\.\s*/, '');
      if (!b || /반드시|아래의|사용해 주세요/.test(b)) return;
      if (seen[b]) return; seen[b] = 1;
      out.push({ cat: cat || '기타', name: b, code: c });
    });
    if (cache && out.length && !guideHook) { try { cache.put(key, JSON.stringify(out), 600); } catch (e) { /* 무시 */ } }
    return out;
  }
  function productNames() { return products().map(function (p) { return p.name; }); }
  function recent() { return Db.rows('ShipLog').slice(-12).reverse().map(Db.strip); }

  /** 최고관리자: 반려·회수된 출고요청서의 시트 줄을 한 번에 지운다 */
  function cleanClosed(c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var out = {};
    Db.rows('Docs').forEach(function (x) { if (x.formId === 'SHP' && x.docNo && enabled(x) && x.source !== 'sample' && x.source !== 'legacy' && (x.status === 'rejected' || x.status === 'withdrawn')) { var n = removeRows(x.docNo); if (n) { out[x.docNo] = n; log(x.docNo, 'clean', true, n + '줄 삭제'); } } });
    return { removed: out };
  }
  /** 최고관리자: 한 문서를 시트에 다시 맞추기 */
  function resync(d, c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var x = Db.one('Docs', 'docId', d.docId);
    if (!x || x.formId !== 'SHP' || !x.docNo || x.source === 'sample' || x.source === 'legacy') throw err_('invalid', '상신된 출고요청서만 다시 쓸 수 있습니다');
    if (!enabled(x)) throw err_('invalid', '발송리스트 시트가 지정되지 않았습니다');
    var n = (x.status === 'withdrawn' || x.status === 'deleted' || x.status === 'rejected') ? removeRows(x.docNo) : sync(x, x.status === 'done' ? '승인' : '예정'); // 반려·회수는 줄 삭제
    log(x.docNo, 'resync', true, n + '줄');
    return { rows: n };
  }

  /**
   * 최종 승인되면 플로우 물류 소통방에 웹훅으로 알린다 (상신자 · 내용 요약 · 멘션).
   * 연결 값(스크립트 속성, 비밀): FLOW_SHIP_HOOK = 웹훅 URL(api.flow.team/webhook/<id>/service), FLOW_SHIP_TOKEN = 웹훅 토큰
   * 켜기/끄기: Config shipFlowOn = '1' / 멘션할 이름: Config shipFlowMention (기본 없음, 2026-12-11 이정호·최형철 퇴사. 퇴사한 사람 이름은 자동으로 빠짐)
   * 실패해도 결재는 멈추지 않고 ShipLog에 남긴다.
   */
  var flowHook = null; // 자동 테스트용
  function flowText(d) {
    var data = normalize(JSON.parse(JSON.stringify(d.data || {}))), rc = data.recipients || [];
    var url = (prop_('APP_URL') || '') + '#/doc/' + d.docId;
    var who = Db.one('Users', 'email', d.author);
    var users = Db.rows('Users');
    var names = String(Db.cfg('shipFlowMention', '')).split(',').map(function (s) { return s.trim(); }).filter(String)
      .filter(function (n) { var same = users.filter(function (u) { return u.name === n; }); return !same.length || same.some(function (u) { return u.status === 'active'; }); }); // 퇴사자 멘션 빼기
    var lines = [];
    lines.push((names.length ? names.map(function (n) { return '@' + n; }).join(' ') + ' ' : '') + '출고요청이 최종 승인됐습니다. 출고 부탁드립니다.');
    lines.push('[출고요청 승인] ' + (d.docNo || ''));
    lines.push('상신자: ' + (d.authorName || (who && who.name) || d.author) + (d.team ? ' (' + d.team + ')' : ''));
    lines.push('출고 목적: ' + (data.category || '-') + (String(data.reason || '').trim() ? ' / ' + clean(data.reason) : ''));
    lines.push('받는 곳 ' + rc.length + '곳');
    rc.slice(0, 10).forEach(function (r) { lines.push('- ' + (r.rname || '-') + ': ' + r.items.map(function (i) { return i.name + ' ×' + i.qty; }).join(', ') + (isBulk(data) && intOf(r.boxes) > 1 ? ' (송장 ' + intOf(r.boxes) + '개로 나눔)' : '')); });
    if (rc.length > 10) lines.push('- 외 ' + (rc.length - 10) + '곳');
    lines.push('발송: ' + (data.method || '-') + ' / 출고 희망일 ' + (data.shipDate || '-'));
    if (String(data.note || '').trim()) lines.push('배송 요청: ' + clean(data.note));
    lines.push('발송리스트 시트에 "승인"으로 반영됐습니다.');
    var inv = invoiceLine(d);
    if (inv) lines.push(inv);
    if (url.indexOf('http') === 0) lines.push('문서 보기: ' + url);
    return lines.join('\n');
  }
  /** 발송리스트 Q열(이지어드민 송장생성, Aside 루틴 ezadmin-ship-routine이 씀)을 읽어 승인 알림에 넣을 한 줄 (2026-12-14) */
  function invoiceLine(d) {
    try {
      if (isDirect(d)) return '발송 방법 ' + methodLabel(methodOf(d)) + ': 이지어드민 등록 안 함(송장 없음). 퀵·용차 출고 재고차감 시트에 기록됨 - 이카운트 마이너스 후 체크.'; // 2026-12-18 퀵·용차는 이지어드민으로 안 넘김
      if (!enabled(d) || !d.docNo) return '';
      var s = sheet();
      if (String(s.getRange(1, 17).getValue()).indexOf('이지어드민') < 0) return '';
      var rows = findRows(s, d.docNo);
      if (!rows.length) return '';
      var q = rows.map(function (r) { return clean(s.getRange(r, 17).getValue()); });
      var all = function (re) { return q.every(function (v) { return re.test(v); }); };
      if (all(/송장생성/)) { var t = (q[0].match(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/) || [''])[0]; return '이지어드민 송장생성: 완료' + (t ? ' (' + t.slice(5).replace('-', '/') + ')' : '') + ' - 송장 출력만 해 주세요.'; }
      if (q.some(function (v) { return /매칭 대기/.test(v); })) return '이지어드민: 발주 등록됨, 상품 매칭 대기(이지어드민 발주 3단계 확인).';
      if (all(/기존 등록/)) return '이지어드민: 이미 등록된 건(물류 직접 등록).';
      if (q.some(function (v) { return /송장생성|기존 등록/.test(v); })) return '이지어드민 송장생성: 일부만 완료(' + q.filter(function (v) { return /송장생성|기존 등록/.test(v); }).length + '/' + q.length + '줄).';
      return '이지어드민 송장생성: 아직 안 됨 (평일 10시·14시 자동 등록, 등록되면 따로 알림).';
    } catch (e) { return ''; }
  }
  /** 최고관리자 시험 발송: 스위치와 상관없이 지금 한 번 보낸다 (본문 맨 앞에 [시험]) */
  function flowTest(d) { return flowDone(d, true); }
  function flowDone(d, test) {
    if (!test && String(Db.cfg('shipFlowOn', '')) !== '1') return;
    if (String(Db.cfg('notifyMute', '')) === '1') { log(d.docNo, 'flow', true, '알림 일시 중지 중이라 건너뜀'); return; }
    try {
      var text = (test ? '[시험 발송 - 실제 출고 아님]\n' : '') + flowText(d), title = '[출고요청 승인] ' + (d.docNo || '');
      if (flowHook) { flowHook(title, text); log(d.docNo, 'flow', true, '테스트 훅'); return; }
      var hook = prop_('FLOW_SHIP_HOOK'), token = prop_('FLOW_SHIP_TOKEN');
      if (!hook || !token) { log(d.docNo, 'flow', false, '플로우 웹훅 미연결 (FLOW_SHIP_HOOK / FLOW_SHIP_TOKEN)'); return; }
      var res = UrlFetchApp.fetch(hook, { method: 'post', contentType: 'application/json; charset=UTF-8', headers: { 'x-flow-webhook-token': token }, payload: JSON.stringify({ title: title, text: text }), muteHttpExceptions: true });
      var code = res.getResponseCode();
      log(d.docNo, 'flow', code >= 200 && code < 300, 'HTTP ' + code + (code >= 300 ? ' ' + String(res.getContentText()).slice(0, 120) : ''));
      return { code: code, body: String(res.getContentText()).slice(0, 300) };
    } catch (e) { log(d.docNo, 'flow', false, e && e.message); }
  }

  /** 받는 사람 목록(recipients)과 품목 줄(items)을 서로 맞춘다. recipients가 있으면 items를 만들고, items만 있는 예전 문서는 recipients를 만든다 */
  function normalize(data) {
    function s(v) { return String(v == null ? '' : v).trim(); }
    if (Array.isArray(data.recipients)) {
      var bulk = isBulk(data);
      data.recipients = data.recipients.map(function (r) {
        var o = { rname: s(r && r.rname), phone: s(r && r.phone), addr: s(r && r.addr), items: ((r && r.items) || []).filter(function (i) { return i && s(i.name); }).map(function (i) { return { name: s(i.name), qty: s(i.qty) || '1' }; }) };
        var nb = intOf(r && r.boxes);
        if (bulk && nb > 1) { // v0.42 대량납품 송장 나누기 (모양이 안 맞으면 고르게 다시 나눔)
          o.boxes = String(nb);
          if (nb <= BOX_MAX) o.boxQty = boxShapeOk(r.boxQty, nb, o.items.length) ? r.boxQty.map(function (row) { return row.map(intOf); }) : splitEven(o.items, nb);
        }
        return o;
      }).filter(function (r) { return r.rname || r.phone || r.addr || r.items.length; });
      var flat = [];
      data.recipients.forEach(function (r) { r.items.forEach(function (i) { flat.push({ name: i.name, qty: i.qty, rname: r.rname, phone: r.phone, addr: r.addr }); }); });
      data.items = flat;
    } else if (Array.isArray(data.items)) {
      var by = {}, list = [];
      data.items.forEach(function (i) {
        if (!i || !Object.keys(i).some(function (k) { return s(i[k]); })) return;
        var key = [s(i.rname), s(i.phone), s(i.addr)].join('|');
        if (!by[key]) { by[key] = { rname: s(i.rname), phone: s(i.phone), addr: s(i.addr), items: [] }; list.push(by[key]); }
        if (s(i.name)) by[key].items.push({ name: s(i.name), qty: s(i.qty) || '1' });
      });
      data.recipients = list;
    }
    return data;
  }
  /** 제목은 사람이 쓰지 않고 내용으로 자동 만든다 */
  function title(data) {
    var rc = data.recipients || [], first = rc.length ? rc[0].rname : '', n = rc.length, kinds = {}, boxes = 0;
    rc.forEach(function (r) { r.items.forEach(function (i) { kinds[i.name] = 1; }); boxes += Math.max(1, intOf(r.boxes)); });
    var why = String(data.reason || '').trim();
    return ('[출고] ' + (catShort(data.category) || '출고') + (why ? ' - ' + why : '') + (first ? ' · ' + first + (n > 1 ? ' 외 ' + (n - 1) + '명' : '') : '') + ' · 제품 ' + Object.keys(kinds).length + '종' + (isBulk(data) && boxes > n ? ' · 송장 ' + boxes + '개' : '')).slice(0, 200);
  }

  // ---------- v0.18.4 내 주소록 (정지윤 요청): 자주 보내는 곳(직접 저장) + 최근 보낸 곳(내가 올린 출고요청서에서 자동) ----------
  // 본인만 본다. MyAddrs 탭은 처음 저장할 때 만든다 (setup 다시 실행 필요 없음)
  var ADDR_MAX = 50, RECENT_MAX = 15;
  function addrTab() {
    var ss = Db.ss();
    if (ss.getSheetByName('MyAddrs')) return;
    var s = ss.insertSheet('MyAddrs'), cols = SCHEMA.MyAddrs;
    s.getRange(1, 1, 1, cols.length).setValues([cols]);
    Db.flush();
  }
  function addrKey(r) { return [r.rname, r.phone, r.addr].map(function (v) { return String(v == null ? '' : v).replace(/[\s-]+/g, '').toLowerCase(); }).join('|'); }
  function addrCut(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }
  function addrRows(owner) {
    var rows; try { rows = Db.rows('MyAddrs'); } catch (e) { rows = []; } // 탭이 아직 없으면 빈 주소록
    return rows.filter(function (r) { return r.owner === owner && r.active !== 'N'; });
  }
  function addrs(c) {
    if (!c || !c.email) return { saved: [], recent: [] };
    var saved = addrRows(c.email).sort(function (a, b) { return (Number(b.uses) || 0) - (Number(a.uses) || 0) || String(a.label).localeCompare(String(b.label)); })
      .map(function (r) { return { addrId: r.addrId, label: String(r.label || r.rname), rname: String(r.rname), phone: String(r.phone), addr: String(r.addr), uses: Number(r.uses) || 0 }; });
    var seen = {}, recent = [];
    saved.forEach(function (r) { seen[addrKey(r)] = 1; });
    Db.rows('Docs').filter(function (d) { return d.author === c.email && d.formId === 'SHP' && d.status !== 'draft' && d.source !== 'legacy' && d.source !== 'sample'; })
      .sort(function (a, b) { return String(b.submittedAt || b.createdAt).localeCompare(String(a.submittedAt || a.createdAt)); })
      .some(function (d) {
        var dd = normalize(JSON.parse(JSON.stringify(d.data || {})));
        (dd.recipients || []).forEach(function (r) {
          var k = addrKey(r);
          if (!r.rname || !r.addr || seen[k] || recent.length >= RECENT_MAX) return;
          seen[k] = 1;
          recent.push({ rname: r.rname, phone: r.phone, addr: r.addr, at: String(d.submittedAt || d.createdAt || '').slice(0, 10) });
        });
        return recent.length >= RECENT_MAX;
      });
    return { saved: saved, recent: recent };
  }
  /** 자주 보내는 곳 저장 (addrId가 있으면 고치기, 같은 사람·연락처·주소가 이미 있으면 이름만 바꿈) */
  function addrSave(d, c) {
    if (Org.isGuest(c.user)) throw err_('forbidden', '외부 사용자는 주소록을 쓸 수 없습니다');
    var o = { label: addrCut(d.label, 40), rname: addrCut(d.rname, 60), phone: addrCut(d.phone, 40), addr: addrCut(d.addr, 300) };
    if (!o.rname || !o.addr) throw err_('invalid', '받는 사람 이름과 주소를 먼저 넣어 주세요');
    if (!o.label) o.label = o.rname;
    addrTab();
    var mine = addrRows(c.email), t = nowIso_(), cur = null;
    if (d.addrId) {
      cur = mine.filter(function (r) { return r.addrId === d.addrId; })[0] || null;
      if (!cur) throw err_('invalid', '저장한 주소를 찾을 수 없습니다');
    } else cur = mine.filter(function (r) { return addrKey(r) === addrKey(o); })[0] || null;
    if (cur) Db.update('MyAddrs', cur, { label: o.label, rname: o.rname, phone: o.phone, addr: o.addr, updatedAt: t });
    else {
      if (mine.length >= ADDR_MAX) throw err_('invalid', '자주 보내는 곳은 ' + ADDR_MAX + '곳까지 저장할 수 있습니다. 안 쓰는 곳을 지워 주세요');
      Db.insert('MyAddrs', { addrId: 'A' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), owner: c.email, label: o.label, rname: o.rname, phone: o.phone, addr: o.addr, uses: 0, createdAt: t, updatedAt: t, active: 'Y' });
    }
    return addrs(c);
  }
  function addrDelete(d, c) {
    var cur = addrRows(c.email).filter(function (r) { return r.addrId === d.addrId; })[0];
    if (!cur) throw err_('invalid', '저장한 주소를 찾을 수 없습니다');
    Db.update('MyAddrs', cur, { active: 'N', updatedAt: nowIso_() });
    return addrs(c);
  }
  /** 상신할 때: 저장한 곳으로 보내면 쓴 횟수 +1 (많이 쓴 곳이 위로) */
  function addrTouch(d) {
    var mine = addrRows(d.author); if (!mine.length) return;
    var keys = {}; ((d.data || {}).recipients || []).forEach(function (r) { keys[addrKey(r)] = 1; });
    mine.forEach(function (r) { if (keys[addrKey(r)]) Db.update('MyAddrs', r, { uses: (Number(r.uses) || 0) + 1, updatedAt: nowIso_() }); });
  }

  return { BULK: BULK, isBulk: isBulk, splitEven: splitEven, validate: validate, ensureForm: ensureForm, addrs: addrs, addrSave: addrSave, addrDelete: addrDelete, products: products, productNames: productNames, setGuideHook: function (f) { guideHook = f; }, normalize: normalize, title: title, flowText: flowText, flowDone: flowDone, flowTest: flowTest, setFlowHook: function (f) { flowHook = f; }, onEvent: onEvent, check: check, resync: resync, cleanClosed: cleanClosed, linesOf: linesOf, ecSync: ecSync, isDirect: isDirect, _hook: function (f) { sheetHook = f; }, _ecHook: function (f) { ecHook = f; } };
})();

// ===== Drives.gs =====
/**
 * 부서별 첨부파일 공유 드라이브.
 *  - 부서마다 공유 드라이브 하나 ('[지결] 부서명 첨부'). 내 공유 드라이브 맨 위(최상위)에 만들어진다.
 *  - 그 부서 인원 = 뷰어(reader). 대표·재무·전체 열람 역할도 뷰어. 최고관리자만 편집(writer).
 *  - 서버 계정(드라이브를 만든 사람)은 관리자(organizer)로 남는다.
 *  - 첨부파일은 앱이 서버 계정으로 올린다(Out.attachDir). 직원은 뷰어만이라 드라이브에서 직접 올리거나 지우지 못한다.
 *  - 권한은 인원 승인·부서 이동 때, 부서를 만들거나 이름을 바꿀 때, 매일 아침 자동으로 맞춘다.
 * 필요: Apps Script 서비스 'Drive API'(v3, 식별자 Drive)를 켜야 한다.
 *
 * 2026-12-04 변경: Config secureDriveId(공유 드라이브 '● 보안(하위 폴더 인원들만 접근가능)')가 있으면
 *  부서마다 공유 드라이브를 따로 만들지 않고, 보안 드라이브 안에 '[지결] 부서명 첨부' 폴더를 만들어 폴더 단위로 권한을 준다.
 *  Teams.driveId = 그 폴더 ID. 예전 부서 공유 드라이브 ID는 Config oldDrive|<teamId> 에 남긴다 (migrateToSecure).
 */
var Drives = (function () {
  var PREFIX = '[지결] ', SUFFIX = ' 첨부';

  function ready() { return typeof Drive !== 'undefined' && Drive && Drive.Drives && Drive.Permissions; }
  function needApi() { if (!ready()) throw err_('no_drive_api', "Apps Script 서비스에서 'Drive API'를 추가해 주세요 (서비스 + > Drive API)"); }
  function nameOf(t) { return PREFIX + t.team + SUFFIX; }
  function urlOf(id) { return 'https://drive.google.com/drive/folders/' + id; }
  function lc(s) { return String(s || '').toLowerCase(); }

  function secureId() { return String(Db.cfg('secureDriveId', '')); }
  var FOLDER = 'application/vnd.google-apps.folder';
  /** 보안 드라이브 안의 부서 폴더가 없으면 만든다. 이미 있으면 이름만 맞춘다. */
  function ensureFolder(t, res) {
    var sid = secureId(), id = t.driveId;
    if (id) {
      try {
        var f = Drive.Files.get(id, { supportsAllDrives: true, fields: 'id,name,driveId,mimeType,trashed' });
        if (f.driveId === sid && f.mimeType === FOLDER && !f.trashed) {
          if (f.name !== nameOf(t)) Drive.Files.update({ name: nameOf(t) }, id, null, { supportsAllDrives: true });
          return id;
        }
      } catch (e) { /* 공유 드라이브 ID이거나 지워짐 → 새 폴더 */ }
    }
    var q = "'" + sid + "' in parents and mimeType = '" + FOLDER + "' and trashed = false and name = '" + nameOf(t).replace(/'/g, "\\'") + "'";
    var found = Drive.Files.list({ q: q, corpora: 'drive', driveId: sid, includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id,name)' }).files || [];
    var nid = found.length ? found[0].id : Drive.Files.create({ name: nameOf(t), mimeType: FOLDER, parents: [sid] }, null, { supportsAllDrives: true }).id;
    Db.update('Teams', t, { driveId: nid, driveUrl: urlOf(nid) });
    t.driveId = nid; t.driveUrl = urlOf(nid);
    if (res && !found.length) res.created++;
    return nid;
  }
  /** 부서의 공유 드라이브(또는 보안 드라이브 안 폴더)가 없으면 만든다. 이미 있으면 이름만 맞춘다. */
  function ensure(t, res) {
    needApi();
    if (secureId()) return ensureFolder(t, res);
    var id = t.driveId;
    if (id) {
      try {
        var cur = Drive.Drives.get(id, { fields: 'id,name' });
        if (cur.name !== nameOf(t)) Drive.Drives.update({ name: nameOf(t) }, id);
        return id;
      } catch (e) { id = ''; } // 지워졌거나 접근 불가 → 새로 만든다
    }
    var dr = Drive.Drives.create({ name: nameOf(t) }, Utilities.getUuid());
    Db.update('Teams', t, { driveId: dr.id, driveUrl: urlOf(dr.id) });
    t.driveId = dr.id; t.driveUrl = urlOf(dr.id);
    if (res) res.created++;
    return dr.id;
  }

  /** 이 부서 드라이브를 볼 사람(뷰어)과 편집할 사람(최고관리자) */
  function wanted(t) {
    var readers = {}, writers = {};
    Db.rows('Users').forEach(function (u) {
      if (u.status !== 'active' || Org.isGuest(u)) return;
      var e = lc(u.email);
      if (Org.has(u, 'admin')) writers[e] = 1;
      else if (u.teamId === t.teamId || Org.seesAll(u)) readers[e] = 1;
    });
    return { readers: readers, writers: writers };
  }
  function listPerms(id) {
    var out = [], tok = '';
    do {
      var r = Drive.Permissions.list(id, { supportsAllDrives: true, pageSize: 100, pageToken: tok || undefined, fields: 'nextPageToken,permissions(id,emailAddress,role,type,permissionDetails(inherited))' });
      (r.permissions || []).forEach(function (p) { out.push(p); });
      tok = r.nextPageToken || '';
    } while (tok);
    return out;
  }

  /** 한 부서의 권한을 원하는 상태로 맞춘다. */
  function syncTeam(t, res) {
    var id = ensure(t, res), w = wanted(t), have = {};
    listPerms(id).forEach(function (p) { if (p.type === 'user' && p.emailAddress) have[lc(p.emailAddress)] = p; });
    var target = {};
    Object.keys(w.readers).forEach(function (e) { target[e] = 'reader'; });
    Object.keys(w.writers).forEach(function (e) { target[e] = 'writer'; });
    Object.keys(target).forEach(function (e) {
      var cur = have[e];
      try {
        if (!cur) { Drive.Permissions.create({ type: 'user', role: target[e], emailAddress: e }, id, { supportsAllDrives: true, sendNotificationEmail: false }); res.added++; }
        else if (cur.role !== target[e] && cur.role !== 'organizer' && cur.role !== 'fileOrganizer' && !((cur.permissionDetails || []).length && cur.permissionDetails.every(function (x) { return x.inherited; }))) { Drive.Permissions.update({ role: target[e] }, id, cur.id, { supportsAllDrives: true }); res.changed++; }
      } catch (er) { res.errors.push(t.team + ' / ' + e + ': ' + (er && er.message || er)); }
    });
    Object.keys(have).forEach(function (e) {
      var cur = have[e];
      if (target[e] || (cur.role !== 'reader' && cur.role !== 'writer')) return; // 관리자(organizer) 등 수동 지정은 그대로 둔다
      if ((cur.permissionDetails || []).length && cur.permissionDetails.every(function (x) { return x.inherited; })) return; // 보안 드라이브 멤버로 물려받은 권한은 폴더에서 못 지운다
      try { Drive.Permissions.remove(id, cur.id, { supportsAllDrives: true }); res.removed++; }
      catch (er) { res.errors.push(t.team + ' / ' + e + ' 제거: ' + (er && er.message || er)); }
    });
  }

  function newRes() { return { created: 0, added: 0, changed: 0, removed: 0, errors: [] }; }
  function activeTeams() { return Org.teamList().filter(function (t) { return t.active !== 'N'; }); }

  /** 모든 부서: 드라이브 만들기 + 권한 맞추기 (최고관리자 버튼, 매일 아침) */
  function syncAll(c) {
    if (c && !Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    needApi();
    var res = newRes();
    activeTeams().forEach(function (t) {
      try { syncTeam(Org.teamById(t.teamId), res); }
      catch (e) { res.errors.push(t.team + ': ' + (e && e.message || e)); }
    });
    Db.setCfg('drivesSyncedAt', nowIso_(), '공유 드라이브 마지막 동기화 (자동)');
    res.errors = res.errors.slice(0, 20);
    return res;
  }
  /** 사람 한 명이 승인되거나 부서를 옮겼을 때 */
  function syncUser(u, oldTeamId) {
    if (!ready() || !Db.cfg('drivesSyncedAt', '')) return; // 처음 한 번 '동기화'를 누르기 전에는 건드리지 않는다
    var res = newRes();
    [oldTeamId, u.teamId].forEach(function (id, i, arr) {
      if (!id || arr.indexOf(id) !== i) return;
      var t = Org.teamById(id);
      if (t && t.driveId) syncTeam(t, res);
    });
    if (Org.seesAll(u)) syncAll(null); // 전 부서에 영향
    return res;
  }
  /** 부서를 새로 만들었거나 이름을 바꿨을 때 */
  function syncTeamById(id) {
    if (!ready() || !Db.cfg('drivesSyncedAt', '')) return;
    var t = Org.teamById(id); if (!t || t.active === 'N') return;
    syncTeam(t, newRes());
  }
  function status(c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 볼 수 있습니다');
    return { api: ready(), syncedAt: Db.cfg('drivesSyncedAt', ''), teams: activeTeams().map(function (t) { return { teamId: t.teamId, name: t.team, driveUrl: t.driveId ? urlOf(t.driveId) : '', has: !!t.driveId }; }) };
  }
  /** 공유 드라이브 이름으로 찾기 (내가 멤버인 것) */
  function findDrives(c, d) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    needApi();
    var out = [], tok = '';
    do {
      var r = Drive.Drives.list({ pageSize: 100, pageToken: tok || undefined, fields: 'nextPageToken,drives(id,name,capabilities(canAddChildren,canManageMembers,canShare))' });
      (r.drives || []).forEach(function (x) { if (!d.q || x.name.indexOf(d.q) >= 0) out.push({ id: x.id, name: x.name, canAdd: x.capabilities && x.capabilities.canAddChildren, canManage: x.capabilities && x.capabilities.canManageMembers, canShare: x.capabilities && x.capabilities.canShare }); });
      tok = r.nextPageToken || '';
    } while (tok);
    return out;
  }
  /** 폴더/드라이브 안의 항목을 다른 폴더로 옮긴다 (폴더는 같은 이름으로 만들고 안으로 들어가며 옮김) */
  function moveChildren(fromId, fromDrive, toId, res) {
    var tok = '';
    do {
      var r = Drive.Files.list({ q: "'" + fromId + "' in parents and trashed = false", corpora: 'drive', driveId: fromDrive, includeItemsFromAllDrives: true, supportsAllDrives: true, pageSize: 200, pageToken: tok || undefined, fields: 'nextPageToken,files(id,name,mimeType)' });
      (r.files || []).forEach(function (f) {
        try {
          if (f.mimeType === FOLDER) {
            var q = "'" + toId + "' in parents and mimeType = '" + FOLDER + "' and trashed = false and name = '" + f.name.replace(/'/g, "\\'") + "'";
            var ex = Drive.Files.list({ q: q, corpora: 'drive', driveId: secureId(), includeItemsFromAllDrives: true, supportsAllDrives: true, fields: 'files(id)' }).files || [];
            var nf = ex.length ? ex[0].id : Drive.Files.create({ name: f.name, mimeType: FOLDER, parents: [toId] }, null, { supportsAllDrives: true }).id;
            moveChildren(f.id, fromDrive, nf, res);
            res.folders++;
          } else {
            Drive.Files.update({}, f.id, null, { addParents: toId, removeParents: fromId, supportsAllDrives: true });
            res.files++;
          }
        } catch (e) { res.errors.push(f.name + ': ' + (e && e.message || e)); }
      });
      tok = r.nextPageToken || '';
    } while (tok);
  }
  /**
   * 최고관리자: 부서별 공유 드라이브 → 보안 공유 드라이브 안 부서 폴더로 이전.
   * d.secureDriveId (없으면 이름에 '보안'이 든 공유 드라이브 1개). 파일 ID는 그대로라 문서의 첨부 링크는 계속 열린다.
   */
  function migrateToSecure(c, d) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    needApi();
    var sid = d.secureDriveId;
    if (!sid) { var cand = findDrives(c, { q: '보안' }); if (cand.length !== 1) throw err_('invalid', "'보안' 공유 드라이브를 하나로 찾지 못했습니다: " + cand.map(function (x) { return x.name; }).join(', ')); sid = cand[0].id; }
    var sd = Drive.Drives.get(sid, { fields: 'id,name,capabilities(canAddChildren,canShare)' });
    if (!sd.capabilities || !sd.capabilities.canAddChildren) throw err_('forbidden', '보안 드라이브에 폴더를 만들 권한이 없습니다 (콘텐츠 관리자 이상 필요)');
    Db.setCfg('secureDriveId', sid, '부서별 지결 첨부 폴더를 담는 보안 공유 드라이브 (' + sd.name + ')');
    var res = { drive: sd.name, teams: [], files: 0, folders: 0, created: 0, added: 0, changed: 0, removed: 0, errors: [] };
    activeTeams().forEach(function (t0) {
      var t = Org.teamById(t0.teamId), old = t.driveId, isOld = false;
      if (old) { try { Drive.Drives.get(old, { fields: 'id' }); isOld = true; } catch (e) { isOld = false; } }
      if (isOld) Db.setCfg('oldDrive|' + t.teamId, old, '예전 부서 공유 드라이브 (' + t.team + ')');
      try {
        var nid = ensureFolder(t, res);
        syncTeam(t, res);
        var before = res.files;
        if (isOld) moveChildren(old, old, nid, res);
        res.teams.push({ team: t.team, folder: urlOf(nid), moved: res.files - before, oldDrive: isOld ? old : '' });
      } catch (e) { res.errors.push(t.team + ': ' + (e && e.message || e)); }
    });
    Db.setCfg('drivesSyncedAt', nowIso_(), '공유 드라이브 마지막 동기화 (자동)');
    res.errors = res.errors.slice(0, 30);
    return res;
  }
  /**
   * 최고관리자: 보안 드라이브로 옮기고 남은 예전 부서 공유 드라이브 삭제.
   * 대상은 Config oldDrive|<teamId> 에 기록된 ID만, 이름이 '[지결] … 첨부'이고 보안 드라이브가 아닌 것만.
   * 안에 파일이 하나라도 있으면 그 드라이브는 지우지 않는다 (빈 폴더만 있을 때만 폴더 삭제 후 드라이브 삭제).
   * d.run !== true 이면 미리보기만.
   */
  function deleteOld(c, d) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    needApi();
    var sid = secureId(), out = [];
    Db.rows('Config').filter(function (r) { return /^oldDrive\|/.test(r.key) && r.value; }).forEach(function (r) {
      var id = String(r.value), item = { key: r.key, id: id };
      try {
        if (id === sid) throw new Error('보안 드라이브는 대상 아님');
        var dr = Drive.Drives.get(id, { fields: 'id,name' }); item.name = dr.name;
        if (!/^\[지결\] .+ 첨부$/.test(dr.name)) throw new Error('이름이 [지결] … 첨부 형식이 아님');
        var all = [], tok = '';
        do { var l = Drive.Files.list({ q: 'trashed = false or trashed = true', corpora: 'drive', driveId: id, includeItemsFromAllDrives: true, supportsAllDrives: true, pageSize: 200, pageToken: tok || undefined, fields: 'nextPageToken,files(id,name,mimeType)' }); all = all.concat(l.files || []); tok = l.nextPageToken || ''; } while (tok);
        var files = all.filter(function (f) { return f.mimeType !== FOLDER; });
        item.folders = all.length - files.length; item.files = files.length;
        if (files.length) throw new Error('파일이 ' + files.length + '개 남아 있어 지우지 않음: ' + files.slice(0, 3).map(function (f) { return f.name; }).join(', '));
        if (d.run === true) {
          all.forEach(function (f) { Drive.Files.remove(f.id, { supportsAllDrives: true }); });
          Drive.Drives.remove(id);
          Db.setCfg(r.key, '', '삭제됨 ' + nowIso_() + ' (' + dr.name + ', ' + id + ')');
          item.deleted = true;
        }
      } catch (e) { item.error = String(e && e.message || e); }
      out.push(item);
    });
    return { run: d.run === true, drives: out };
  }
  return { deleteOld: deleteOld, findDrives: findDrives, migrateToSecure: migrateToSecure, syncAll: syncAll, syncUser: syncUser, syncTeamById: syncTeamById, status: status, ready: ready };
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
    var u = { email: auth.email, name: String(auth.name || auth.email).slice(0, 30), company: '게스트', team: '게스트', title: '', isLeader: '', roles: 'guest', status: 'active', createdAt: nowIso_(), updatedAt: nowIso_(), orgId: 'GUEST', teamId: '', approvedBy: 'system', approvedAt: nowIso_(), notify: {}, flowId: auth.email };
    Db.insert('Users', u);
    return Db.one('Users', 'email', auth.email);
  }
  function financeUsers() {
    var all = Db.rows('Users').filter(function (u) { return u.status === 'active' && has(u, 'finance') && !isGuest(u); });
    var only = String(Db.cfg('financeLine', '') || '').split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(String);
    if (!only.length) return all;
    var pick = all.filter(function (u) { return only.indexOf(String(u.email).toLowerCase()) >= 0; });
    return pick.length ? pick : all;
  }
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
  /** v0.36 사후 협조: 결재선의 '협조'(잠금 아닌 것 = 기안자가 넣은 협조자)는 결재가 모두 끝난(최종 승인) 뒤 확인만 한다.
   *  결재 차례에 끼지 않고 최종 승인을 막지 않으며, 결재선 맨 끝(오른쪽)에 둔다. 진행 중에는 내용만 볼 수 있다.
   *  Config coopPosition = after(기본) / inline(예전처럼 대표 앞에서 함께 승인). 출고요청서(자동 결재선)·재무 잠금 협조(이체)는 해당 없음. */
  function coopAfterOn() { return String(Db.cfg('coopPosition', 'after')) !== 'inline'; }
  function isCoopRow(x, r) { return !!x && x.formId !== 'SHP' && String(r.label || '') === '협조' && !truthy_(r.locked) && coopAfterOn(); }
  /** 결재 단계(사후 협조 제외) 중 마지막 seq */
  function apprMax(x, st) { var m = 0; st.forEach(function (r) { if (!isCoopRow(x, r)) m = Math.max(m, Number(r.seq)); }); return m; }
  /** 문서 열람 규칙은 Org.gs (사업장·부서 공개 범위, 최고관리자·대표·재무는 전체) */
  function canView(d, st, c) { return Org.canView(d, st, c); }
  function publicUser(u) {
    return { email: u.email, name: u.name, company: u.company, team: u.team, title: u.title, isLeader: truthy_(u.isLeader), roles: roles(u), status: u.status, orgId: u.orgId, teamId: u.teamId, notify: Notify.prefs(u) };
  }

  // ---------- 가입 ----------
  function register(d, c) { return Org.register(d, c); }

  // ---------- 첫 화면 데이터 ----------
  /** 지출결의서 기본 결재선: (재무 협조는 서버가 맨 앞에 자동) → 부서장 → 최종 결재자(최정우 대표). 기안자가 부서장이면 바로 최종 결재자. */
  function expDefaultLine(c) {
    var people = activePeople(c), t = Org.teamById(c.user.teamId), out = [];
    var fin = String(Db.cfg('finalApprover', '') || '');
    if (!fin) { var ceo = Db.rows('Users').filter(function (u) { return u.name === '최정우' && u.status === 'active'; })[0]; fin = ceo ? ceo.email : ''; }
    var leader = t && t.leaderEmail;
    if (leader && leader !== c.email && leader !== fin && people[leader]) out.push({ label: '승인', mode: 'AND', approvers: [leader] });
    if (fin && fin !== c.email && people[fin]) out.push({ label: '승인', mode: 'AND', approvers: [fin] });
    return out;
  }
  /** 지출결의서 고정 결재선 (Config expFixedLine=on): 재무(협조, 맨 앞 자동) → 부서장(일반 직원일 때 고정) → 추가한 결재자들 → 최정우 대표(고정, 맨 끝) */
  function expFixedOn() { return String(Db.cfg('expFixedLine', 'off')) === 'on'; }
  function expFixed(c) {
    var people = activePeople(c), t = Org.teamById(c.user.teamId);
    var fin = String(Db.cfg('finalApprover', '') || '');
    if (!fin) { var ceo = Db.rows('Users').filter(function (u) { return u.name === '최정우' && u.status === 'active'; })[0]; fin = ceo ? ceo.email : ''; }
    var leader = t && t.leaderEmail;
    if (!leader || leader === c.email || leader === fin || !people[leader]) leader = '';
    return { finance: financeUsers().map(function (u) { return u.email; }), leader: leader, final: (fin && fin !== c.email && people[fin]) ? fin : '', finLast: String(Db.cfg('financePosition', 'beforeLast')) === 'last' };
  }
  /** 재무(맨 앞 자동) → 부서장 → 추가 결재자들 → 협조(추가한 협조자 전원 동시 승인, 한 단계) → 최정우 대표. 한 사람은 한 번만 (결재 > 협조 순으로 남김) */
  function expLine(line, c, coop, formId) {
    var fx = expFixed(c), skip = {}, out = [], co = []; if (formId === 'DRF') fx.finance = []; // 기안서는 재무 협조 자동 없음
    skip[c.email] = 1; fx.finance.forEach(function (e) { skip[e] = 1; }); if (fx.leader) skip[fx.leader] = 1; if (fx.final) skip[fx.final] = 1;
    if (fx.leader) out.push({ label: '부서장', mode: 'AND', approvers: [fx.leader] });
    var cl = (coop || []).slice();
    (line || []).forEach(function (s) {
      if (String(s.label || '') === '협조') { (s.approvers || []).forEach(function (e) { cl.push(e); }); return; } // 저장된 임시저장 문서의 협조 단계
      (s.approvers || []).forEach(function (e) { if (!skip[e]) { skip[e] = 1; out.push({ label: '결재', mode: 'AND', approvers: [e] }); } });
    });
    cl.forEach(function (e) { if (e && !skip[e]) { skip[e] = 1; co.push(e); } });
    var after = coopAfterOn(); // v0.36 협조는 대표 뒤(맨 오른쪽), 결재 완료 후 확인
    if (co.length && !after) out.push({ label: '협조', mode: 'AND', approvers: co });
    if (fx.final) out.push({ label: '대표', mode: 'AND', approvers: [fx.final] });
    if (co.length && after) out.push({ label: '협조', mode: 'AND', approvers: co });
    return out;
  }
  /** 결재선 카드에 붙일 역할 표시: 내 부서장 = '부서장', 최종 결재자 = '대표' */
  function lineRoles(c) {
    var t = Org.teamById(c.user.teamId), o = {}, fin = String(Db.cfg('finalApprover', '') || '');
    if (t && t.leaderEmail) o[t.leaderEmail] = '부서장';
    if (fin) o[fin] = '대표';
    return o;
  }
  function boot(c) {
    var guest = isGuest(c.user);
    var forms = Db.rows('Forms').filter(function (f) { return truthy_(f.active) && formAllowed(f, c); })
      .sort(function (a, b) { return a.order - b.order; })
      .map(function (f) {
        return { formId: f.formId, name: f.name, kind: f.kind, financeCoop: !guest && truthy_(f.financeCoop), attach: f.attach, amountField: f.amountField, guide: guest ? '' : f.guide, fields: f.fields, defaultLine: guest ? [] : f.defaultLine };
      });
    var pm = activePeople(c);
    var people = Object.keys(pm).map(function (e) { var u = pm[e]; return { email: u.email, name: u.name, company: u.company, team: u.team, title: u.title, orgId: u.orgId, teamId: u.teamId, isLeader: truthy_(u.isLeader) }; });
    var lines = Db.rows('MyLines').filter(function (l) { return l.owner === c.email || (truthy_(l.shared) && l.owner && !!pm[l.owner]); })
      .sort(function (a, b) { return a.order - b.order; }).map(function (l) { var o = Db.strip(l); o.mine = l.owner === c.email; o.ownerName = pm[l.owner] ? pm[l.owner].name : ''; return o; });
    return {
      defaultLines: guest ? {} : { EXP: expDefaultLine(c), USR: typeof Usr !== 'undefined' ? Usr.line([], c) : [] }, lineRoles: guest ? {} : lineRoles(c), tripCc: guest ? [] : tripCcList(c), expFixed: (!guest && expFixedOn()) ? expFixed(c) : null,
      slot: guest ? null : slotBoot(c).slot, slotNames: guest ? {} : slotBoot(c).slotNames, // v0.44 담당 자리
      me: publicUser(c.user), canShare: !guest && !!Org.seesAll(c.user), canHr: !guest && typeof Cert !== 'undefined' && !!Cert.isHr(c), forms: forms, people: people, lines: lines,
      finance: guest ? [] : financeUsers().map(function (u) { return u.email; }), guest: guest,
      config: { appName: Db.cfg('appName', '라브 전자결재'), financeLabel: Db.cfg('financeLabel', '협조'), financePosition: Db.cfg('financePosition', 'beforeLast'), coopAfter: coopAfterOn() },
      counts: counts(c),
      guides: guides(c),
      addrs: guest ? { saved: [], recent: [] } : (function () { try { return Ship.addrs(c); } catch (e) { return { saved: [], recent: [] }; } })(),
      options: optionLists(), shipProducts: guest ? [] : (function () { try { return Ship.products(); } catch (e) { return []; } })(), frequent: frequentApprovers(c),
      requests: requestSummary(c),
      usr: typeof Usr !== 'undefined' ? Usr.bootInfo(c) : null, // v0.41 미국법인 입금 요청서: 미국법인·라브 입금 정보
      config2: { appVersion: Db.cfg('appVersion', '0.6.0') },
      reportable: !guest && !!Org.seesAll(c.user),
      adminPending: (!guest && Org.has(c.user, 'admin')) ? Db.rows('Users').filter(function (u) { return u.status === 'pending' && !Org.isGuest(u); }).length : 0,
      orgs: guest ? [] : Org.orgList().map(function (o) { return { orgId: o.orgId, name: o.name, fullName: o.fullName, kind: o.kind, defaultVisibility: o.defaultVisibility, channel: o.channel }; }),
      teams: guest ? [] : Org.teamList().map(function (t) { return { teamId: t.teamId, orgId: t.orgId, name: t.team, driveUrl: t.driveUrl || '' }; }),
      attachFolder: Db.cfg('attachFolderId', '') ? true : false,
      shipSteps: guest ? [] : (shipSeqOn() ? shipSeq(c) : shipLine(c)), shipSeq: !guest && shipSeqOn(), shipFixed: (!guest && shipSeqOn()) ? shipFixed(c) : null,
      payCeos: (!guest && payAllowed(c)) ? payCeos() : null,
      payMaster: guest ? null : (function () { try { return PayMaster.boot(); } catch (x) { return null; } })(),
      vis: Org.VIS, defaultVis: Org.defaultVisibility(guest ? 'GUEST' : c.user.orgId, c.user.teamId)
    };
  }

  // ---------- 드롭다운 선택지 ----------
  /** 목록별 선택지: 기본값 + 사람들이 직접 입력해 N번 이상 쓴 값, 많이 쓴 순 */
  function optionLists() {
    var learnAt = Number(Db.cfg('optionLearnAt', 3)), by = {};
    Db.rows('Options').forEach(function (o) {
      if (String(o.active) === 'N') return;
      if (truthy_(o.builtin) || Number(o.uses) >= learnAt) (by[o.list] = by[o.list] || []).push(o);
    });
    var out = {};
    Object.keys(by).forEach(function (k) {
      out[k] = by[k].sort(function (a, b) { return Number(b.uses) - Number(a.uses); }).slice(0, 40).map(function (o) { return o.value; });
    });
    return out;
  }
  /** 상신할 때 쓴 값을 세어 두면 다음부터 드롭다운 위쪽에 올라온다 (게스트는 제외) */
  function learnOptions(form, data, c) {
    if (isGuest(c.user)) return;
    var bump = function (list, v) {
      v = String(v == null ? '' : v).trim().slice(0, 40);
      if (!list || !v) return;
      var row = Db.rows('Options').filter(function (o) { return o.list === list && o.value === v; })[0];
      if (row) Db.update('Options', row, { uses: Number(row.uses || 0) + 1, updatedAt: nowIso_() });
      else Db.insert('Options', { list: list, value: v, uses: 1, builtin: '', active: 'Y', updatedAt: nowIso_() });
    };
    (form.fields || []).forEach(function (fd) {
      if (fd.type === 'combo' || fd.type === 'wdacct') { bump(fd.list, data[fd.key]); if (fd.byTeam && c.user.teamId) bump(fd.list + '@' + c.user.teamId, data[fd.key]); }
      if (fd.type === 'payees') (data[fd.key] || []).forEach(function (r) { bump(fd.list, r.payee); if (fd.byTeam && c.user.teamId) bump(fd.list + '@' + c.user.teamId, r.payee); });
      if (fd.type === 'table') (data[fd.key] || []).forEach(function (r) { (fd.columns || []).forEach(function (cl) { if (cl.list) bump(cl.list, r[cl.key]); }); });
      if (fd.type === 'recipients') (data[fd.key] || []).forEach(function (r) { (r.items || []).forEach(function (i) { bump('product', i.name); }); });
    });
  }
  /** 내가 자주 결재선에 넣는 사람 (없으면 같은 팀 팀장·전결 권한자) */
  function frequentApprovers(c) {
    var mine = {}, cnt = {}, ppl = activePeople(c);
    Db.rows('Docs').forEach(function (d) { if (d.author === c.email) mine[d.docId] = 1; });
    Db.rows('Steps').forEach(function (s) { if (mine[s.docId] && !truthy_(s.locked) && s.approver !== c.email) cnt[s.approver] = (cnt[s.approver] || 0) + 1; });
    var list = Object.keys(cnt).filter(function (e) { return ppl[e]; }).sort(function (a, b) { return cnt[b] - cnt[a]; });
    Object.keys(ppl).forEach(function (e) {
      var u = ppl[e];
      if (list.indexOf(e) < 0 && e !== c.email && ((truthy_(u.isLeader) && u.teamId && u.teamId === c.user.teamId) || has(u, 'decide'))) list.push(e);
    });
    return list.slice(0, 8);
  }

  function counts(c, byDoc) {
    byDoc = byDoc || groupSteps();
    var todo = 0, draft = 0;
    Db.rows('Docs').forEach(function (d) {
      if (d.status === 'draft' && d.author === c.email) draft++;
      if (d.status === 'progress' && (byDoc[d.docId] || []).some(function (r) { return r.approver === c.email && r.status === 'pending'; })) todo++;
      else if (d.status === 'done' && (byDoc[d.docId] || []).some(function (r) { return r.approver === c.email && r.status === 'pending' && isCoopRow(d, r); })) todo++; // v0.36 결재 완료 후 협조 대기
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
    var mineCoop = function (x, s) { return st(x).some(function (r) { return r.approver === e && isCoopRow(x, r) && (!s || s.indexOf(r.status) >= 0); }); }; // v0.36 사후 협조
    var filters = {
      todo: function (x) { return (x.status === 'progress' && mineActed(x, ['pending'])) || (x.status === 'done' && mineCoop(x, ['pending'])); },
      progress: function (x) { return x.status === 'progress' && (x.author === e || mineActed(x, ['approved']) || mineCoop(x)); },
      done: function (x) { return x.status === 'done' && (x.author === e || mineActed(x, ['approved', 'rejected']) || mineCoop(x)); },
      rejected: function (x) { return (x.status === 'rejected' || x.status === 'withdrawn') && (x.author === e || mineActed(x, ['rejected', 'approved'])); },
      cc: function (x) { return x.status !== 'draft' && (x.cc || []).indexOf(e) >= 0; },
      draft: function (x) { return x.status === 'draft' && x.author === e; },
      all: function (x) { return x.status !== 'draft' && x.source !== 'sample' && canView(x, st(x), c); }, // 예시 문서는 '예시 문서'함에서만
      sample: function (x) { return x.source === 'sample' && canView(x, st(x), c); },
      legacy: function (x) { return x.source === 'legacy' && canView(x, st(x), c); },
      // 내가 볼 수 있는 전체 문서 중 상태별 (다른 사람이 올린 문서 포함)
      alldone: function (x) { return x.status === 'done' && x.source !== 'sample' && canView(x, st(x), c); }, // 마이라이브 복사본도 같이 (사용자 요청 2026-12-04)
      allprogress: function (x) { return x.status === 'progress' && canView(x, st(x), c); },
      allrejected: function (x) { return (x.status === 'rejected' || x.status === 'withdrawn') && canView(x, st(x), c); }
    };
    // v0.44 '○○팀 업무 문서' = 내 담당 자리(재무팀·인사팀) 지난 문서 전부 (전임자가 처리한 것 포함, 열람 권한 안에서)
    if (box === 'team') {
      var tslot = slotOfUser(c.user), ever = tslot ? slotPeopleEver(tslot) : {};
      filters.team = function (x) { return !!tslot && x.status !== 'draft' && x.source !== 'sample' && slotDocMatch(tslot, ever, x, st(x)) && canView(x, st(x), c); };
    }
    if (!filters[box]) throw err_('invalid', '잘못된 문서함입니다');
    var q = String(d.q || '').trim().toLowerCase(), who = String(d.author || '').replace(/\s+/g, '').toLowerCase();
    var docs = Db.rows('Docs').filter(function (x) {
      if (x.status === 'deleted' || !filters[box](x)) return false;
      if (d.formId && x.formId !== d.formId) return false;
      if (d.status && x.status !== d.status) return false;
      if (d.orgId && x.orgId !== d.orgId) return false;
      if (d.teamId && x.teamId !== d.teamId) return false;
      if (d.biz && String((x.data || {}).biz || '') !== String(d.biz)) return false; // v0.13.0 결제 사업장
      var day = String(x.submittedAt || x.createdAt).slice(0, 10);
      if (d.from && day < d.from) return false;
      if (d.to && day > d.to) return false;
      if (who && String(x.authorName || '').replace(/\s+/g, '').toLowerCase().indexOf(who) < 0) return false;
      if (q) { var dt = x.data || {}; var hay = [x.title, x.docNo, x.authorName, x.formName, x.category, dt.payee, dt.acct, dt.biz, (dt.recipients || []).map(function (r) { return r.rname; }).join(' ')].join(' ').toLowerCase(); if (hay.indexOf(q) < 0) return false; }
      return true;
    }).sort(function (a, b) { return String(b.submittedAt || b.createdAt) > String(a.submittedAt || a.createdAt) ? 1 : -1; });
    var off = Number(d.offset || 0), lim = Math.min(Number(d.limit || 100), 500);
    return {
      total: docs.length,
      items: docs.slice(off, off + lim).map(function (x) {
        return {
          docId: x.docId, docNo: x.docNo, formId: x.formId, formName: x.formName, kind: x.kind, title: x.title, authorName: x.authorName, team: Org.teamName(x.teamId) || x.team, org: Org.orgName(x.orgId), visibility: x.visibility,
          sample: x.source === 'sample', legacy: x.source === 'legacy', biz: String((x.data || {}).biz || ''), amount: x.amount, category: x.category, status: x.status, submittedAt: x.submittedAt, createdAt: x.createdAt, doneAt: x.doneAt,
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
    var locked = afterLocked(st, c.email);
    var myDone = d.status === 'progress' && !locked && st.some(function (r) { return r.approver === c.email && r.status === 'approved' && !autoStep(r) && !isCoopRow(d, r); }); // v0.36 협조자는 반려·승인 풀기로 결재를 막지 않음
    var myUndo = d.status === 'progress' && !locked && st.some(function (r) { return r.approver === c.email && r.status === 'approved' && undoable(r) && !isCoopRow(d, r); });
    var myCoop = st.filter(function (r) { return r.approver === c.email && isCoopRow(d, r); }); // v0.36 사후 협조
    return {
      doc: Db.strip(d), coopAfter: coopAfterOn() && d.formId !== 'SHP',
      form: { formId: f.formId, name: f.name, kind: f.kind, fields: f.fields || [], attach: f.attach, financeCoop: truthy_(f.financeCoop) },
      steps: st.map(Db.strip),
      history: Db.find('History', 'docId', id).map(Db.strip),
      comments: Db.find('Comments', 'docId', id).map(Db.strip),
      can: {
        approve: myTurn, reject: myTurn || myDone, undo: myUndo,
        unreject: d.status === 'rejected' && d.source !== 'legacy' && d.source !== 'sample' && (st.some(function (r) { return r.approver === c.email && r.status === 'rejected'; }) || has(c.user, 'admin')), // 반려한 사람(또는 최고관리자)은 반려를 풀 수 있다
        decide: myTurn && (has(c.user, 'decide') || (d.formId === 'SHP' && !shipSeqOn())),
        withdraw: isAuthor && d.status === 'progress', // 최종 승인 전이면 결재가 시작됐어도 회수 가능
        edit: isAuthor && d.status === 'draft', remove: isAuthor && d.status === 'draft',
        addApprover: d.status === 'progress' && d.formId !== 'SHP' && (isAuthor || has(c.user, 'admin')), // 출고요청서는 결재선이 자동
        comment: d.status !== 'draft', copy: isAuthor || d.source === 'sample' || d.source === 'legacy',
        docEdit: d.source !== 'sample' && d.source !== 'legacy' && d.formId === 'SHP' && (isAuthor || has(c.user, 'admin')) && (d.status === 'progress' || d.status === 'done'),
        payMark: payTurn(d, st, c).length > 0 && Array.isArray((d.data || {}).payees) && d.data.payees.length > 0, // v0.24 업체별 이체 완료
        preEdit: preEditable(d, st, c), // v0.22 결재 시작 전 수정 (지출결의서·기안서·급여)
        lateAttach: lateCan(d, c), // v0.29 세금계산서 후발행 증빙 추가 (추가만, 기존 첨부 삭제 불가)
        shipResync: d.source !== 'sample' && d.source !== 'legacy' && d.formId === 'SHP' && has(c.user, 'admin') && !!d.docNo && d.status !== 'draft' && d.status !== 'withdrawn',
        share: d.status !== 'draft' && !!Org.seesAll(c.user),
        coop: d.status === 'done' && myCoop.some(function (r) { return r.status === 'pending'; }), // v0.36 결재 완료 후 협조 버튼
        coopWait: d.status === 'progress' && myCoop.some(function (r) { return OPEN[r.status]; }) // 협조자 = 진행 중에는 보기만
      },
      related: relatedDocs(d, c),
      usr: d.formId === 'USR' && typeof Usr !== 'undefined' ? Usr.docInfo(d, st, c) : undefined, // v0.41 미국법인 입금: 청구·입금·미수
      inb: d.formId === 'INB' && typeof Inb !== 'undefined' ? Inb.editInfo(d, c) : undefined, // v0.39 입고 품목 입력 (최성민·이재명)
      share: { visibility: d.visibility || Org.defaultVisibility(d.orgId, d.teamId), visLabel: Org.VIS[d.visibility || Org.defaultVisibility(d.orgId, d.teamId)], with: (d.shareWith || []).map(Org.shareLabel), org: Org.orgName(d.orgId), team: Org.teamName(d.teamId) }
    };
  }

  /** 출고요청서 결재선 설정: Config shipLine(결재, 기본 최형철·이재명·최정우) / shipCoop(협조, 기본 이정호). 이메일 JSON 배열 */
  function shipCfg(key, names) {
    var list = [];
    try { list = JSON.parse(Db.cfg(key, '[]')) || []; } catch (e) { list = []; }
    list = list.filter(function (e) { var u = Db.one('Users', 'email', e); return u && u.status === 'active'; }); // v0.19.2 퇴사자는 설정에 남아 있어도 빠짐
    if (!list.length) names.forEach(function (n) { var u = Db.rows('Users').filter(function (x) { return x.name === n && x.status === 'active' && !isGuest(x); })[0]; if (u) list.push(u.email); });
    return list;
  }
  /** v0.10.5 출고요청서 차례 결재 (Config shipMode=seq): 기안자 → 담당 부서장 → 이재명·최정우 대표(동시). v0.19.1(2026-12-11) 이정호 퇴사로 기본값에서 뺌 */
  function shipSeqOn() { return String(Db.cfg('shipMode', 'one')) === 'seq'; }
  function shipPeople() {
    if (shipSeqOn()) return { line: shipCfg('shipMid', ['이재명']).concat(shipCfg('shipFinal', ['최정우'])), coop: [] };
    return { line: shipCfg('shipLine', ['최형철', '이재명', '최정우']), coop: shipCfg('shipCoop', ['이정호']) };
  }
  function shipLeader(c) {
    var tm = Org.teamById(c.user.teamId), leaders = [];
    if (tm && tm.leaderEmail) { var lu = Db.one('Users', 'email', tm.leaderEmail); if (lu && lu.status === 'active') leaders.push(tm.leaderEmail); } // 퇴사한 부서장은 빼고
    Db.rows('Users').forEach(function (u) { if (u.status === 'active' && u.teamId === c.user.teamId && truthy_(u.isLeader) && leaders.indexOf(u.email) < 0) leaders.push(u.email); });
    return leaders;
  }
  /** 차례 결재: 1) 담당 부서장(기안자가 부서장이면 생략) 2) 이정호·이재명·최정우 한 단계(동시 알림, 순서 없이 누구나 먼저, 셋 다 승인하면 완료). 기안자 본인·부서장으로 이미 들어간 사람은 빠짐 */
  /** 작성 화면용 고정값: 부서장(고정) → [추가 결재자] → 이정호·이재명·최정우(고정, 동시) */
  function shipFixed(c) {
    var leaders = shipLeader(c), leader = leaders.filter(function (e) { return e !== c.email && !shipExcludedRaw(e); })[0];
    if (leaders.indexOf(c.email) >= 0) leader = '';
    var grp = [];
    shipCfg('shipMid', ['이재명']).concat(shipCfg('shipFinal', ['최정우'])).forEach(function (e) { if (e !== c.email && e !== leader && grp.indexOf(e) < 0) grp.push(e); });
    return { leader: leader || '', group: grp };
  }
  function shipSeq(c, extra) {
    var mid = shipCfg('shipMid', ['이재명']), fin = shipCfg('shipFinal', ['최정우']), seen = {}, out = [];
    seen[c.email] = 1;
    var leader = shipLeader(c).filter(function (e) { return e !== c.email && !shipExcludedRaw(e); })[0];
    if (leader && !shipLeader(c).some(function (e) { return e === c.email; })) { seen[leader] = 1; out.push({ label: '부서장', mode: 'AND', approvers: [leader] }); }
    // 기안자가 추가한 결재자: 부서장 다음, 고정 세 사람 앞에 한 명씩 차례로 (고정 인원·재무팀·인사팀은 빠짐)
    var fixed = {}; mid.concat(fin).forEach(function (e) { fixed[e] = 1; });
    var people = activePeople(c);
    (extra || []).forEach(function (st) { (st.approvers || []).forEach(function (e) { if (people[e] && !seen[e] && !fixed[e] && !shipExcludedRaw(e)) { seen[e] = 1; out.push({ label: '결재', mode: 'AND', approvers: [e] }); } }); });
    var ap = [], labels = [];
    mid.forEach(function (e) { if (!seen[e]) { seen[e] = 1; ap.push(e); labels.push('결재'); } });
    fin.forEach(function (e) { if (!seen[e]) { seen[e] = 1; ap.push(e); labels.push('대표'); } });
    if (ap.length) out.push({ label: '결재', mode: 'AND', approvers: ap, labels: labels });
    return out;
  }
  /** 출고요청서 결재선(자동, 사람별): 기안자의 부서장(결재) → 기본 결재(최형철·이재명·최정우) → 협조(이정호). 같은 사람은 한 번만, 협조로 정한 사람은 항상 협조 */
  function shipLine(c) {
    var sp = shipPeople(), coop = {}; sp.coop.forEach(function (e) { coop[e] = 1; });
    var tm = Org.teamById(c.user.teamId), leaders = [];
    if (tm && tm.leaderEmail) leaders.push(tm.leaderEmail);
    Db.rows('Users').forEach(function (u) { if (u.status === 'active' && u.teamId === c.user.teamId && truthy_(u.isLeader) && leaders.indexOf(u.email) < 0) leaders.push(u.email); });
    var seen = {}, steps = [];
    function add(label, e) { if (e && !seen[e]) { seen[e] = 1; steps.push({ label: label, mode: 'AND', approvers: [e] }); } }
    add('부서장', leaders.filter(function (e) { return e !== c.email && !coop[e] && !shipExcluded(e); })[0]);
    sp.line.forEach(function (e) { if (!coop[e]) add('결재', e); });
    sp.coop.forEach(function (e) { add('협조', e); });
    return steps;
  }
  /** 출고요청서는 순서 없이 한 단계: 줄에 걸린 누구든 먼저 승인·반려·전결할 수 있고, 전결이 없으면 전원 승인해야 완료. 사람별 표시(결재/협조)는 labels */
  function shipLineOne(c, extra) {
    if (shipSeqOn()) return shipSeq(c, extra);
    var ap = [], labels = [];
    shipLine(c).forEach(function (s) { s.approvers.forEach(function (e) { if (ap.indexOf(e) < 0) { ap.push(e); labels.push(s.label); } }); });
    return ap.length ? [{ label: '결재', mode: 'AND', approvers: ap, labels: labels }] : [];
  }
  /** 출고요청서에 넣지 않는 사람: 재무(finance 역할)·제외 부서(Config shipExcludeTeams, 기본 재무팀·인사팀). 단, 출고 결재선·협조로 정한 사람은 예외(예: 최정우 대표) */
  function shipExcludedRaw(email) {
    var u = Db.one('Users', 'email', email); if (!u) return false;
    var teams = String(Db.cfg('shipExcludeTeams', '재무팀,인사팀')).split(',').map(function (s) { return s.trim(); }).filter(String);
    return has(u, 'finance') || teams.indexOf(String(u.team || '').trim()) >= 0;
  }
  function shipExcluded(email) {
    var u = Db.one('Users', 'email', email); if (!u) return false;
    var sp = shipPeople(); if (sp.line.indexOf(email) >= 0 || sp.coop.indexOf(email) >= 0) return false;
    var teams = String(Db.cfg('shipExcludeTeams', '재무팀,인사팀')).split(',').map(function (s) { return s.trim(); }).filter(String);
    return has(u, 'finance') || teams.indexOf(String(u.team || '').trim()) >= 0;
  }
  /** 최고관리자: 출고요청서 결재·협조 사람 바꾸기 (이름 또는 이메일) */
  function shipLineSet(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    function emails(list) { return (list || []).map(function (v) { var u = Db.rows('Users').filter(function (x) { return (x.email === v || x.name === v) && x.status === 'active'; })[0]; if (!u) throw err_('invalid', '사용자를 찾을 수 없습니다: ' + v); return u.email; }); }
    if (d.line) Db.setCfg('shipLine', JSON.stringify(emails(d.line)), '출고요청서 결재(이메일 목록)');
    if (d.coop) Db.setCfg('shipCoop', JSON.stringify(emails(d.coop)), '출고요청서 협조(이메일 목록)');
    if (d.mid) Db.setCfg('shipMid', JSON.stringify(emails(d.mid)), '출고요청서 차례 결재 2단계(동시, 이메일 목록)');
    if (d.final) Db.setCfg('shipFinal', JSON.stringify(emails(d.final)), '출고요청서 차례 결재 마지막(이메일 목록)');
    if (d.excludeTeams != null) Db.setCfg('shipExcludeTeams', String(d.excludeTeams), '출고요청서에서 빼는 부서(쉼표)');
    shipGuideSync();
    return { steps: shipLine(c).map(function (s) { return { label: s.label, name: (Db.one('Users', 'email', s.approvers[0]) || {}).name }; }), excludeTeams: String(Db.cfg('shipExcludeTeams', '재무팀,인사팀')) };
  }
  /** v0.19.1 출고요청서 안내 문구의 결재자 이름을 지금 결재선(shipMid·shipFinal)에 맞춘다 (차례 결재일 때만) */
  function shipGuideSync() {
    if (!shipSeqOn()) return '';
    var f = Db.one('Forms', 'formId', 'SHP'); if (!f) return '';
    var nm = function (e) { var u = Db.one('Users', 'email', e); return u ? u.name : e; };
    var who = shipCfg('shipMid', ['이재명']).map(nm).concat(shipCfg('shipFinal', ['최정우']).map(function (e) { return nm(e) + ' 대표'; })).join('·');
    var g = String(f.guide || '').replace(/담당 부서장 → [^(]*\(동시, 누구나 먼저 결재\)/, '담당 부서장 → ' + who + '(동시, 누구나 먼저 결재)');
    if (g !== String(f.guide || '')) Db.update('Forms', f, { guide: g });
    return g;
  }
  /**
   * v0.19.1 최고관리자: 퇴사 등으로 결재선에서 빠진 사람의 '진행 중' 문서 결재 차례를 생략(고정) 처리하고 다음 차례로 넘긴다.
   * d.email 또는 d.name, d.formId(선택, 예 'SHP'), d.reason(기본 '퇴사'), d.dry(미리 보기만),
   * d.quiet(기본 true: 이 처리로 완료돼도 플로우 물류방 알림·완료 알림을 보내지 않음. 발송리스트 '승인'·PDF는 그대로)
   */
  function skipPerson(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var v = String(d.email || d.name || '').trim(); if (!v) throw err_('invalid', '사람을 지정해 주세요');
    var u = Db.rows('Users').filter(function (x) { return x.email === v || x.name === v; })[0];
    if (!u) throw err_('invalid', '사용자를 찾을 수 없습니다: ' + v);
    var quiet = d.quiet !== false, why = String(d.reason || '퇴사').slice(0, 30), out = [];
    Db.rows('Docs').filter(function (x) { return x.status === 'progress' && (!d.formId || x.formId === d.formId); }).forEach(function (x) {
      var mine = steps(x.docId).filter(function (r) { return r.approver === u.email && OPEN[r.status] && !(typeof d.keep === 'function' && d.keep(x, r)); }); // v0.44 keep = 새 담당자를 기다릴 자리(내부 호출 전용)
      if (!mine.length) return;
      var item = { docId: x.docId, docNo: x.docNo, title: x.title, steps: mine.length };
      if (!d.dry) {
        var t = nowIso_();
        mine.forEach(function (r) { Db.update('Steps', r, { status: 'skipped', locked: 'Y', actedAt: t, comment: '결재선에서 제외(' + why + ')' }); });
        log(x.docId, c.email, '결재자 제외', u.name + ' · ' + why);
        advance(doc(x.docId), { quiet: quiet });
        item.status = doc(x.docId).status;
      }
      out.push(item);
    });
    return { person: u.name, dry: !!d.dry, quiet: quiet, docs: out };
  }
  /**
   * v0.19.2 퇴사 자동 정리 (인원 관리에서 상태를 '퇴사'로 저장하면 Org.saveUser가 부른다).
   * 1) 사람이 들어가는 설정(출고 결재선·협조, 재무 지정, 최종 결재자, 상품 매핑·급여 담당, 외근 참조, 플로우 출고 멘션)에서 뺀다
   * 2) 그 사람이 부서장인 부서는 부서장을 비우고 경고 3) 모두의 '내 결재선'에서 뺀다
   * 4) 진행 중 문서의 그 사람 결재 차례는 '생략(퇴사)'로 넘긴다(보통 알림은 그대로). 여러 번 불러도 안전
   */
  function onLeave(email, c) {
    email = String(email || '').toLowerCase();
    var u = Db.one('Users', 'email', email); if (!u) return null;
    var name = u.name, out = { cfg: [], teams: [], lines: 0, docs: [], warn: [] };
    var hit = function (v) { v = String(v || '').trim(); return !!v && (v.toLowerCase() === email || v === name); };
    ['shipLine', 'shipCoop', 'shipMid', 'shipFinal'].forEach(function (k) {
      var raw = Db.cfg(k, ''), a; if (!raw) return;
      try { a = JSON.parse(raw) || []; } catch (e) { return; }
      var b = a.filter(function (e) { return !hit(e); });
      if (b.length !== a.length) { Db.setCfg(k, JSON.stringify(b)); out.cfg.push(k); }
    });
    ['financeLine', 'prodMapUsers', 'prodMapImporters', 'payUsers', 'tripCc', 'shipFlowMention'].forEach(function (k) {
      var raw = String(Db.cfg(k, '') || ''); if (!raw) return;
      var a = raw.split(/[,\n]+/).map(function (s) { return s.trim(); }).filter(String), b = a.filter(function (s) { return !hit(s); });
      if (b.length !== a.length) { Db.setCfg(k, b.join(',')); out.cfg.push(k); }
    });
    if (hit(Db.cfg('finalApprover', ''))) { Db.setCfg('finalApprover', ''); out.cfg.push('finalApprover'); out.warn.push('지출결의서 최종 결재자(finalApprover)가 비었습니다. 새로 지정해 주세요'); }
    Db.rows('Teams').forEach(function (t) {
      if (String(t.leaderEmail || '').toLowerCase() !== email) return;
      Db.update('Teams', t, { leaderEmail: '' }); out.teams.push(t.team);
      out.warn.push(t.team + ' 부서장이 비었습니다. 새 부서장을 지정해 주세요 (그전까지 그 부서 문서는 부서장 단계 없이 올라감)');
    });
    if (truthy_(u.isLeader)) Db.update('Users', u, { isLeader: '' });
    Db.rows('MyLines').forEach(function (l) {
      var before = JSON.stringify(l.steps || []) + JSON.stringify(l.cc || []);
      var st = (l.steps || []).map(function (s) {
        var ap = [], lb = [];
        (s.approvers || []).forEach(function (e, k) { if (e === email) return; ap.push(e); if (Array.isArray(s.labels)) lb.push(s.labels[k]); });
        var o = JSON.parse(JSON.stringify(s)); o.approvers = ap; if (Array.isArray(s.labels)) o.labels = lb; return o;
      }).filter(function (s) { return s.approvers.length; });
      var cc = (l.cc || []).filter(function (e) { return e !== email; });
      if (JSON.stringify(st) + JSON.stringify(cc) !== before) { Db.update('MyLines', l, { steps: st, cc: cc, updatedAt: nowIso_() }); out.lines++; }
    });
    // v0.44 담당 자리(재무팀·인사팀): 같은 부서 동료가 있으면 진행 문서의 그 사람 차례를 동료가 이어받고(인수),
    // 동료가 없고 hold인 자리(재무 협조·입금 확인)는 생략하지 않고 새 담당자를 기다린다(입사 등록 시 자동으로 넘어감)
    var sl = slotOfUser(u), keep = null;
    out.takeover = []; out.held = [];
    if (sl) {
      var others = slotTakers(sl, email);
      if (others.length) out.takeover = slotTakeover(sl, mapOf([u]), others, c, { why: '퇴사 인수' });
      else if (sl.hold) {
        keep = function (x, r) { return slotRow(sl, x, r); };
        Db.rows('Docs').forEach(function (x) { if (x.status === 'progress' && steps(x.docId).some(function (r) { return r.approver === email && OPEN[r.status] && slotRow(sl, x, r); })) out.held.push(x.docNo || x.docId); });
        if (out.held.length) out.warn.push(sl.team + ' 담당이 아무도 없어 진행 문서 ' + out.held.length + '건의 ' + sl.label + ' 차례가 새 담당자를 기다립니다. 새 ' + sl.team + '원을 인원 관리에 등록(승인)하면 자동으로 넘어갑니다');
      }
    }
    out.docs = skipPerson({ email: email, reason: '퇴사', quiet: false, keep: keep }, c).docs.map(function (x) { return x.docNo || x.docId; });
    removeFromFormLines(email, out);
    if (out.cfg.indexOf('shipMid') >= 0 || out.cfg.indexOf('shipFinal') >= 0) shipGuideSync();
    var parts = [];
    if (out.takeover.length) parts.push('진행 중 문서 ' + out.takeover.length + '건은 같은 부서 담당이 이어받음');
    if (out.held.length) parts.push('진행 중 문서 ' + out.held.length + '건은 새 담당자 대기');
    if (out.docs.length) parts.push('진행 중 문서 ' + out.docs.length + '건 결재 차례 생략');
    if (out.cfg.length) parts.push('설정에서 제외(' + out.cfg.join(', ') + ')');
    if (out.teams.length) parts.push('부서장 해제: ' + out.teams.join(', '));
    if (out.lines) parts.push('저장된 결재선 ' + out.lines + '개에서 제외');
    out.text = parts.length ? parts.join(' / ') : '정리할 연결 없음';
    return out;
  }
  /** v0.19.2 최고관리자: 이미 퇴사 처리된 사람 모두(또는 d.email 한 명)에 대해 퇴사 자동 정리를 다시 실행 */
  function leaveSync(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var want = String(d.email || '').toLowerCase();
    var people = Db.rows('Users').filter(function (u) { return u.status === 'left' && (!want || u.email === want); });
    return { people: people.map(function (u) { var r = onLeave(u.email, c); return { name: u.name, email: u.email, text: r.text, warn: r.warn }; }) };
  }

  // ---------- v0.44 담당 부서 자리 (재무팀·인사팀): 입사·부서 이동 = 자동 연결, 퇴사 = 인수 ----------
  /** 입퇴사가 잦은 부서는 사람이 아니라 '자리'로 결재선에 들어간다. 그 부서 실무자(대표 제외)가 되면 자동으로:
   *  roles = 주는 권한(재무 = finance: 지출결의서·급여·미국법인 입금의 재무 협조/입금 확인 자동 결재선)
   *  lists = 사람이 적힌 설정(값이 있을 때만 이어 붙임. 비어 있으면 이미 부서 기준으로 자동)
   *  formSteps = 서식 기본 결재선에서 그 부서 몫 단계 이름, rows = 진행 문서에서 그 부서 몫 차례(locked = 잠금 재무 단계만 / any = 그 사람 차례 전부)
   *  hold = 퇴사로 담당이 0명이 되면 그 차례를 생략하지 않고 새 담당자를 기다림(입사 등록 시 넘어감)
   *  forms = '○○팀 업무 문서'함에 모을 서식(서식ID 또는 서식ID:분류). 그 부서 전·현직 실무자가 기안·결재·참조한 문서도 포함
   *  Config teamSlots(JSON 배열)로 바꿀 수 있다. */
  var SLOT_DEF = [
    { key: 'finance', team: '재무팀', label: '재무', roles: ['finance'], lists: ['financeLine'], formSteps: {}, rows: 'locked', hold: true, forms: ['EXP', 'PAY', 'USR'] },
    { key: 'hr', team: '인사팀', label: '인사', roles: [], lists: ['tripCc', 'payUsers'], formSteps: { CRT: '인사' }, rows: 'any', hold: false, forms: ['PAY', 'CRT', 'DRF:근무변경·휴직·휴가', 'DRF:외근·출장·특근'] }
  ];
  function slots() {
    var raw = String(Db.cfg('teamSlots', '') || ''), a = null;
    if (raw) { try { a = JSON.parse(raw); } catch (e) { a = null; } }
    return (Array.isArray(a) && a.length ? a : SLOT_DEF).filter(function (s) { return s && s.key && s.team; }).map(function (s) {
      return { key: String(s.key), team: String(s.team).trim(), label: String(s.label || s.team), roles: s.roles || [], lists: s.lists || [], formSteps: s.formSteps || {}, rows: s.rows === 'locked' ? 'locked' : 'any', hold: !!s.hold, forms: s.forms || [] };
    });
  }
  function slotByKey(k) { return slots().filter(function (s) { return s.key === k; })[0] || null; }
  function slotOfTeam(tn) { tn = String(tn || '').trim(); return tn ? (slots().filter(function (s) { return s.team === tn; })[0] || null) : null; }
  function userTeam(u) { return String((u && (u.team || Org.teamName(u.teamId))) || '').trim(); }
  /** 실무자: 대표(ceo 역할·직급 대표)와 게스트는 자리에 들어가지 않는다 */
  function slotWorker(u) { return !!u && !isGuest(u) && !has(u, 'ceo') && String(u.title || '').trim() !== '대표'; }
  function slotOfUser(u) { return slotWorker(u) ? slotOfTeam(userTeam(u)) : null; }
  function slotMembers(s, except) { return Db.rows('Users').filter(function (u) { return u.status === 'active' && u.email !== except && slotWorker(u) && userTeam(u) === s.team; }); }
  /** 퇴사자 차례를 이어받을 사람: 재무 = 재무 협조 담당(financeUsers), 그 외 = 같은 부서 실무자 */
  function slotTakers(s, except) {
    var list = s.key === 'finance' ? financeUsers() : slotMembers(s, except);
    return list.filter(function (u) { return u.email !== except && u.status === 'active'; }).map(function (u) { return u.email; });
  }
  function slotRow(s, x, r) {
    if (s.rows === 'locked') return truthy_(r.locked) && (financeForm(x.formId) || x.formId === 'USR');
    return true;
  }
  function mapOf(users) { var m = {}; (users || []).forEach(function (u) { if (u && u.email) m[u.email] = u; }); return m; }
  /** 그 부서 전·현직 실무자 (퇴사 당시 부서 기준) */
  function slotPeopleEver(s) {
    var m = {};
    Db.rows('Users').forEach(function (u) {
      if (!slotWorker(u)) return;
      var tn = u.status === 'left' ? String(u.leftTeam || u.team || '').trim() : userTeam(u);
      if (tn === s.team) m[u.email] = u;
    });
    return m;
  }
  function slotLeft(s) { var m = {}, all = slotPeopleEver(s); Object.keys(all).forEach(function (e) { if (all[e].status === 'left') m[e] = all[e]; }); return m; }
  /** 진행 문서(결재 완료 후 협조 포함)에서 from 사람들에게 남아 있는 그 부서 몫 차례를 to 사람들에게 넘긴다.
   *  같은 단계에 이미 to 사람이 있으면 그 차례는 생략. opt.dry = 바꾸지 않고 문서 목록만, opt.why = 이력에 남길 사유 */
  function slotTakeover(s, from, to, c, opt) {
    opt = opt || {};
    var people = activePeople(null), out = [], by = (c && c.email) || 'system';
    to = (to || []).filter(function (e) { return !!people[e]; });
    if (!to.length || !Object.keys(from || {}).length) return out;
    Db.rows('Docs').forEach(function (x) {
      if (x.status !== 'progress' && x.status !== 'done') return;
      var st = steps(x.docId);
      var rows = st.filter(function (r) { return from[r.approver] && OPEN[r.status] && slotRow(s, x, r) && (x.status === 'progress' || isCoopRow(x, r)); });
      if (!rows.length) return;
      out.push(x.docNo || x.docId);
      if (opt.dry) return;
      var t = nowIso_(), moved = [], tell = [], skipped = false;
      rows.forEach(function (r) {
        var same = st.filter(function (q) { return Number(q.seq) === Number(r.seq) && q !== r; });
        var add = to.filter(function (e) { return !same.some(function (q) { return q.approver === e && q.status !== 'canceled'; }); });
        if (s.rows !== 'locked' && add.length > 1) add = add.slice(0, 1); // 재무 잠금 단계가 아니면 한 사람이 이어받는다 (AND 단계가 늘어나지 않게)
        if (!add.length) {
          Db.update('Steps', r, { status: 'skipped', locked: 'Y', actedAt: t, comment: '담당 인수(' + (opt.why || s.team) + '): 같은 단계에 ' + s.team + ' 담당이 있음' });
          moved.push(r.approverName + ' → 같은 단계 담당'); skipped = true; return;
        }
        var pend = r.status === 'pending', was = r.approverName;
        Db.update('Steps', r, { approver: add[0], approverName: people[add[0]].name, pendingAt: pend ? t : (r.pendingAt || ''), comment: '' });
        add.slice(1).forEach(function (e) {
          Db.insert('Steps', { docId: r.docId, seq: r.seq, label: r.label, mode: r.mode, approver: e, approverName: people[e].name, status: r.status, locked: r.locked || '', actedAt: '', comment: '', pendingAt: pend ? t : '' });
        });
        if (pend) add.forEach(function (e) { if (tell.indexOf(e) < 0) tell.push(e); });
        moved.push(was + ' → ' + add.map(function (e) { return people[e].name; }).join('·'));
      });
      log(x.docId, by, '담당 인수', s.team + ' ' + s.label + ' 차례 · ' + moved.join(', ') + (opt.why ? ' (' + opt.why + ')' : ''));
      var y = doc(x.docId);
      tell.forEach(function (e) { Out.notify(e, y, y.status === 'done' ? '협조 요청' : '결재 요청', s.team + ' 담당이 바뀌어 이 문서의 ' + s.label + ' 차례가 넘어왔어요 (' + moved.join(', ') + ').'); });
      if (skipped && y.status === 'progress') advance(y, { quiet: false });
    });
    return out;
  }
  /** 서식 기본 결재선(Forms.defaultLine)에서 빼기 (퇴사·부서 이동). 빈 단계는 지운다 */
  function removeFromFormLines(email, out) {
    Db.rows('Forms').forEach(function (f) {
      var dl = Array.isArray(f.defaultLine) ? f.defaultLine : [];
      if (!dl.some(function (s) { return (s.approvers || []).indexOf(email) >= 0; })) return;
      var nl = dl.map(function (s) { var o = JSON.parse(JSON.stringify(s)); o.approvers = (s.approvers || []).filter(function (e) { return e !== email; }); return o; }).filter(function (s) { return s.approvers.length; });
      Db.update('Forms', f, { defaultLine: nl });
      if (out) out.cfg.push('서식 ' + f.name + ' 기본 결재선');
    });
  }
  /** '○○팀 업무 문서'함에 들어갈 문서인가: 그 부서 서식(분류) 또는 그 부서 전·현직 실무자가 기안·결재·참조한 문서 */
  function slotDocMatch(s, ever, x, st) {
    var hitForm = s.forms.some(function (f) { var p = String(f).split(':'); return x.formId === p[0] && (p.length < 2 || String(x.category || '') === p.slice(1).join(':')); });
    if (hitForm) return true;
    if (ever[x.author]) return true;
    if ((x.cc || []).some(function (e) { return !!ever[e]; })) return true;
    return (st || []).some(function (r) { return !!ever[r.approver]; });
  }
  /** 새 담당자가 볼 수 있는 지난 문서 수 */
  function slotPastCount(s, u) {
    var cc = { user: u, email: u.email }, ever = slotPeopleEver(s), byDoc = groupSteps(), n = 0;
    Db.rows('Docs').forEach(function (x) { var st = byDoc[x.docId] || []; if (x.status !== 'draft' && x.status !== 'deleted' && x.source !== 'sample' && slotDocMatch(s, ever, x, st) && canView(x, st, cc)) n++; });
    return n;
  }
  /** 서식 기본 결재선의 그 부서 단계 = 지금 그 부서 실무자 전원 (퇴사자 빠짐) */
  function slotFormSteps(s, dry) {
    var changed = [], act = {};
    slotMembers(s).forEach(function (u) { act[u.email] = 1; });
    Object.keys(s.formSteps || {}).forEach(function (fid) {
      var f = Db.one('Forms', 'formId', fid); if (!f || !Array.isArray(f.defaultLine)) return;
      var lb = s.formSteps[fid], ch = false;
      var nl = f.defaultLine.map(function (st) {
        if (String(st.label || '') !== lb) return st;
        var o = JSON.parse(JSON.stringify(st)), keep = (st.approvers || []).filter(function (e) { return act[e]; });
        Object.keys(act).forEach(function (e) { if (keep.indexOf(e) < 0) keep.push(e); });
        o.approvers = keep; if (JSON.stringify(keep) !== JSON.stringify(st.approvers || [])) ch = true;
        return o;
      });
      if (ch) { if (!dry) Db.update('Forms', f, { defaultLine: nl }); changed.push(f.name); }
    });
    return changed;
  }
  /**
   * v0.44 입사·부서 이동 자동 연결 (인원 관리에서 승인·추가·부서 이동을 저장하면 Org.saveUser가 부른다).
   * 재무팀·인사팀(담당 자리) 실무자면: 권한 → 설정 목록 → 서식 기본 결재선 → 전임자(퇴사자) 차례로 기다리던 진행 문서 인수.
   * 지난 문서는 재무팀·인사팀 전체 열람(Config viewAllTeams)과 '○○팀 업무 문서'함(list box=team)으로 본다. 여러 번 불러도 안전.
   * opt.dry = 바꾸지 않고 할 일만, opt.quiet = 본인 안내 알림 안 보냄(대신 notice 문구를 돌려줌)
   */
  function onJoin(email, c, opt) {
    opt = opt || {};
    email = String(email || '').toLowerCase();
    var u = Db.one('Users', 'email', email);
    if (!u || u.status !== 'active') return null;
    var s = slotOfUser(u); if (!s) return null;
    var w = !opt.dry, out = { name: u.name, email: email, team: s.team, label: s.label, roles: [], cfg: [], forms: [], docs: [], warn: [] };
    var rs = roles(u), add = (s.roles || []).filter(function (r) { return rs.indexOf(r) < 0; });
    if (add.length) { if (w) Db.update('Users', u, { roles: rs.concat(add).join(','), updatedAt: nowIso_() }); out.roles = add; }
    (s.lists || []).forEach(function (k) {
      var raw = String(Db.cfg(k, '') || '').trim(); if (!raw) return; // 비어 있으면 부서 기준(자동)
      var a = raw.split(/[,\n]+/).map(function (v) { return v.trim(); }).filter(String);
      if (a.some(function (v) { return v.toLowerCase() === email || v === u.name; })) return;
      a.push(email); if (w) Db.setCfg(k, a.join(',')); out.cfg.push(k);
    });
    out.forms = slotFormSteps(s, !w);
    out.docs = slotTakeover(s, slotLeft(s), [email], c, { dry: !w, why: u.name + ' ' + s.team + ' 담당 연결' });
    var nu = Db.one('Users', 'email', email);
    if (!w && add.length) nu = (function () { var o = {}; Object.keys(nu).forEach(function (k) { o[k] = nu[k]; }); o.roles = rs.concat(add).join(','); return o; })();
    out.past = slotPastCount(s, nu);
    var NAMES = { finance: '재무 담당 권한' }, CFGN = { financeLine: '지출결의서 재무 협조 결재선', tripCc: '외근·출장·특근 기안 인사 참조', payUsers: '급여·인센티브 지결 작성자' };
    var parts = [];
    if (out.roles.length) parts.push(out.roles.map(function (r) { return NAMES[r] || r; }).join(', ') + ' 부여');
    if (out.cfg.length) parts.push(out.cfg.map(function (k) { return CFGN[k] || k; }).join(', ') + '에 추가');
    if (out.forms.length) parts.push('서식 기본 결재선(' + out.forms.join(', ') + ')에 추가');
    if (out.docs.length) parts.push('전임자 차례로 기다리던 진행 문서 ' + out.docs.length + '건 인수');
    parts.push('지난 ' + s.team + ' 업무 문서 ' + out.past + '건 열람 가능');
    out.text = s.team + ' 담당 자동 연결: ' + parts.join(' / ');
    var auto = s.key === 'finance' ? '지출결의서·급여·미국법인 입금 문서의 재무 협조(이체·입금 확인) 결재선에 자동으로 들어가요.' : '외근·출장·특근 기안 참조, 재직증명서 발급, 급여·인센티브 지결 작성에 자동으로 연결돼요.';
    out.notice = s.team + ' 담당으로 연결되었습니다. ' + auto + (out.docs.length ? ' 전임자 차례로 기다리던 진행 문서 ' + out.docs.length + '건이 넘어왔어요.' : '') + ' 지난 ' + s.team + ' 업무 문서 ' + out.past + '건은 왼쪽 메뉴 \'' + s.team + ' 업무 문서\'에서 모두 볼 수 있어요.';
    if (w && !opt.quiet) { try { Notify.send(email, s.team + ' 담당 연결 안내', out.notice, (prop_('APP_URL') || '') + '#/box/team', { skipPrefs: true }); } catch (e) { console.error('join notify', e); } }
    return out;
  }
  /** v0.44 담당 부서에서 다른 부서로 옮긴 사람(재직): 그 자리 권한·설정 목록·서식 기본 결재선에서 뺀다. 이미 들어간 진행 문서 차례는 그대로 */
  function onTeamOut(email, fromTeam, c) {
    email = String(email || '').toLowerCase();
    var s = slotOfTeam(fromTeam), u = Db.one('Users', 'email', email);
    if (!s || !u || userTeam(u) === s.team) return null;
    var out = { roles: [], cfg: [], warn: [] };
    var rs = roles(u), keep = rs.filter(function (r) { return (s.roles || []).indexOf(r) < 0; });
    if (keep.length !== rs.length) {
      if (s.roles.indexOf('finance') >= 0 && !Db.rows('Users').some(function (x) { return x.email !== email && x.status === 'active' && has(x, 'finance'); })) out.warn.push('재무 담당(finance)이 아무도 없어졌습니다. 새 재무팀원을 등록하기 전까지 지출결의서를 올릴 수 없어요');
      Db.update('Users', u, { roles: keep.join(','), updatedAt: nowIso_() }); out.roles = rs.filter(function (r) { return keep.indexOf(r) < 0; });
    }
    (s.lists || []).forEach(function (k) {
      var raw = String(Db.cfg(k, '') || ''); if (!raw) return;
      var a = raw.split(/[,\n]+/).map(function (v) { return v.trim(); }).filter(String), b = a.filter(function (v) { return !(v.toLowerCase() === email || v === u.name); });
      if (b.length !== a.length) { Db.setCfg(k, b.join(',')); out.cfg.push(k); }
    });
    Object.keys(s.formSteps || {}).forEach(function (fid) {
      var f = Db.one('Forms', 'formId', fid); if (!f || !Array.isArray(f.defaultLine)) return;
      var lb = s.formSteps[fid], ch = false;
      var nl = f.defaultLine.map(function (st) { if (String(st.label || '') !== lb || (st.approvers || []).indexOf(email) < 0) return st; ch = true; var o = JSON.parse(JSON.stringify(st)); o.approvers = st.approvers.filter(function (e) { return e !== email; }); return o; });
      if (ch) { Db.update('Forms', f, { defaultLine: nl }); out.cfg.push('서식 ' + f.name); }
    });
    var parts = [];
    if (out.roles.length) parts.push('권한 해제(' + out.roles.join(', ') + ')');
    if (out.cfg.length) parts.push('설정에서 제외(' + out.cfg.join(', ') + ')');
    out.text = parts.length ? s.team + ' 담당 해제: ' + parts.join(' / ') : '';
    return out;
  }
  /** v0.44 최고관리자: 지금 재무팀·인사팀 실무자 전원(또는 d.email 한 명)에 자동 연결을 다시 실행. d.dry = 미리보기(기본 true), d.notify = 본인 안내 알림 */
  function joinSync(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var want = String(d.email || '').toLowerCase(), dry = d.dry !== false;
    var people = Db.rows('Users').filter(function (u) { return u.status === 'active' && (!want || u.email === want) && !!slotOfUser(u); });
    return { dry: dry, slots: slots().map(function (s) { return { team: s.team, label: s.label, members: slotMembers(s).map(function (u) { return u.name; }) }; }),
      people: people.map(function (u) { var r = onJoin(u.email, c, { dry: dry, quiet: !d.notify }) || {}; return { name: u.name, team: r.team, text: r.text, roles: r.roles, cfg: r.cfg, forms: r.forms, docs: r.docs, past: r.past }; }) };
  }
  /** 화면용: 내 담당 자리 + 자리별 지금 담당자 이름 (규칙·매뉴얼의 {재무담당}·{인사담당} 표시) */
  function slotBoot(c) {
    var s = slotOfUser(c.user), names = {};
    slots().forEach(function (x) { names[x.label] = (x.key === 'finance' ? financeUsers() : slotMembers(x)).filter(function (u) { return slotWorker(u); }).map(function (u) { return u.name; }).join('·'); });
    return { slot: s ? { key: s.key, team: s.team, label: s.label } : null, slotNames: names };
  }
  /** 연관 문서: 이 문서가 참조한 문서 + 이 문서를 참조한 문서 (내가 볼 수 있는 것만) */
  function relatedDocs(d, c) {
    var out = [], seen = {};
    function add(x, dir) {
      if (!x || x.status === 'deleted' || x.status === 'draft' || seen[x.docId] || x.docId === d.docId) return;
      if (!canView(x, steps(x.docId), c)) return;
      seen[x.docId] = 1;
      out.push({ docId: x.docId, docNo: x.docNo, title: x.title, formName: x.formName, status: x.status, dir: dir });
    }
    (d.refs || []).forEach(function (r) { add(Db.one('Docs', 'docId', r.docId), '이 문서가 참조한 문서'); });
    Db.rows('Docs').forEach(function (x) { if ((x.refs || []).some(function (r) { return r.docId === d.docId; })) add(x, '이 문서를 참조한 문서'); });
    return out.slice(0, 12);
  }

  // ---------- 작성 / 임시저장 ----------
  function cleanLine(line, c) {
    var people = activePeople(c);
    return (line || []).map(function (s) {
      var seen = {}, ap = [], lb = [];
      (s.approvers || []).forEach(function (e, k) { if (!people[e] || seen[e]) return; seen[e] = 1; ap.push(e); lb.push(String((s.labels && s.labels[k]) || s.label || '승인').slice(0, 10)); });
      var o = { label: String(s.label || '승인').slice(0, 10), mode: s.mode === 'OR' ? 'OR' : 'AND', approvers: ap };
      if (Array.isArray(s.labels)) o.labels = lb;
      return o;
    }).filter(function (s) { return s.approvers.length; });
  }
  /** 지출결의서 제목을 비우면: [구분] 지급처 · 결제분류 · 금액원 */
  function autoTitle(f, data, c) {
    if (f.formId === 'DRF') return drfTitle(data, c);
    if (f.formId === 'PAY') return payTitle(data);
    if (f.formId === 'USR' && typeof Usr !== 'undefined') return Usr.title(data); // v0.41
    if (f.formId !== 'EXP') return '';
    var cat = String(data.category || ''), parts = [];
    if (data.payee) parts.push(String(data.payee).trim());
    if (data.acct) parts.push(String(data.acct).trim());
    var a = num(data.amount);
    if (data.currency === '외화' && num(data.fxAmount) !== '') parts.push(String(data.fxCur || 'USD') + ' ' + Number(num(data.fxAmount)).toLocaleString('en-US'));
    else if (a !== '' && a > 0) parts.push(Number(a).toLocaleString('ko-KR') + '원');
    if (!parts.length) return '';
    return (cat && cat !== '일반' ? '[' + cat + '] ' : '') + parts.join(' · ');
  }
  function wonTxt(v) { var a = num(v); return a !== '' && a > 0 ? Number(a).toLocaleString('ko-KR') + '원' : ''; }
  function mmdd(s) { s = String(s || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(5, 7) + '.' + s.slice(8, 10) : s; }
  /** v0.14 기안서 템플릿별 자동 제목 (자유 기안은 직접 입력) */
  function drfTitle(d, c) {
    var j = function (a) { return a.filter(function (x) { return x != null && String(x).trim() !== ''; }).map(function (x) { return String(x).trim(); }).join(' · '); };
    var cat = String(d.category || ''), team = (c && c.user && c.user.team) || '', me = (c && c.user && c.user.name) || '';
    var period = mmdd(d.startDate) + (d.endDate && d.endDate !== d.startDate ? '~' + mmdd(d.endDate) : '');
    switch (cat) {
      case '회식': return '[회식] ' + j([team, d.dinDate ? mmdd(d.dinDate) + ' ' + (d.dinPurpose || '회식') : d.dinPurpose, d.dinCount ? d.dinCount + '명' : '', wonTxt(d.amount)]);
      case '근무변경·휴직·휴가': return '[근무변경] ' + j([d.lvName || me, d.lvType, period]);
      case '자동이체 신청': return '[자동이체' + (d.atKind && d.atKind !== '신규 등록' ? ' ' + d.atKind : '') + '] ' + j([d.atBiz, d.atPayee, wonTxt(d.amount) ? '월 ' + wonTxt(d.amount) : '', d.atTarget]);
      case '정기결제 요청': return '[정기결제' + (d.subKind && d.subKind !== '신규' ? ' ' + d.subKind : '') + '] ' + j([d.subSvc, ((d.subCycle || '') + ' ' + (d.subCur === 'USD' && d.subFx ? '$' + d.subFx : wonTxt(d.amount))).trim(), d.subUsers ? d.subUsers + '명' : '']);
      case '구매·비품·시설': return '[구매] ' + j([d.buyItem, d.buyQty, wonTxt(d.amount)]);
      case '외근·출장·특근': return '[' + (d.tripType || '외근') + '] ' + j([d.tripPlace, period]);
      case '월말결산 보고': return '[월말결산] ' + j([d.clMonth, d.clBiz]);
      case '인감·서류 사용': return '[인감] ' + j([d.sealBiz, d.sealKind, d.sealUse]);
      case '홍보물품·제휴·기부': return '[홍보물품] ' + j([d.prOrg, d.prEvent, mmdd(d.startDate)]);
      case '광고·마케팅 집행': return '[광고] ' + j([d.adVendor, d.adChannel, wonTxt(d.amount)]);
    }
    return '';
  }
  // ---------- v0.14 급여·인센티브 지출결의서 (인사팀 담당자 전용, 대표별로 한 장) ----------
  var PAY_GROUPS = { '최정우 대표 (라브·강남점·강남기공소)': { ceo: '최정우', biz: ['라브', '강남점', '강남기공소'] }, '송은경 대표 (인천점·인천기공소)': { ceo: '송은경', biz: ['인천점', '인천기공소'] } };
  function payGroup(data) { return PAY_GROUPS[String((data || {}).ceoGroup || '')] || null; }
  /** 올릴 수 있는 사람: Config payUsers(이메일·이름, 쉼표)가 있으면 그 사람들, 없으면 Config payTeams(기본 인사팀) 부서원. 최고관리자는 늘 가능 */
  function payAllowed(c) {
    var u = c && c.user; if (!u || isGuest(u)) return false;
    if (has(u, 'admin')) return true;
    var list = String(Db.cfg('payUsers', '') || '').split(',').map(function (s) { return s.trim(); }).filter(String);
    if (list.length) return list.indexOf(u.email) >= 0 || list.indexOf(u.name) >= 0;
    var teams = String(Db.cfg('payTeams', '인사팀') || '').split(',').map(function (s) { return s.trim(); }).filter(String);
    var tn = String(u.team || Org.teamName(u.teamId) || '').trim();
    return teams.indexOf(tn) >= 0;
  }
  function formAllowed(f, c) { if (f.formId === 'B2B' || f.formId === 'INB') return !!(c && c.system); return f.formId !== 'PAY' || payAllowed(c); } // B2B = 접수함 자동 상신 전용(새 문서 목록에 안 보임)
  function payCeoEmail(name) { var u = Db.rows('Users').filter(function (x) { return x.name === name && x.status === 'active' && !isGuest(x); })[0]; return u ? u.email : ''; }
  function payCeos() { var o = {}; Object.keys(PAY_GROUPS).forEach(function (k) { o[k] = payCeoEmail(PAY_GROUPS[k].ceo); }); return o; }
  /** 지급 내역 줄 정리 + 사업장별 합계 */
  function normalizePay(data) {
    var rows = Array.isArray(data.payRows) ? data.payRows : [];
    var keys = ['biz', 'kind', 'name', 'detail', 'amount', 'bank', 'account', 'note'];
    rows = rows.map(function (r) { r = r || {}; var o = {}; keys.forEach(function (k) { o[k] = String(r[k] == null ? '' : r[k]).trim().slice(0, k === 'detail' || k === 'note' ? 200 : 60); }); o.amount = o.amount.replace(/[^\d-]/g, ''); return o; })
      .filter(function (r) { return keys.some(function (k) { return r[k]; }); });
    data.payRows = rows;
    var tot = {}, sum = 0;
    rows.forEach(function (r) { var n = Number(r.amount) || 0; sum += n; if (r.biz) tot[r.biz] = (tot[r.biz] || 0) + n; });
    data.bizTotals = tot; data.amount = sum ? String(sum) : '';
    data.biz = Object.keys(tot).join(', ');
    return data;
  }
  function payTitle(d) {
    var g = payGroup(d), m = String(d.payMonth || '').trim();
    var biz = Object.keys(d.bizTotals || {}).join('·') || (g ? g.biz.join('·') : '');
    return '[' + (d.payKind || '급여') + '] ' + [m ? m + ' 귀속' : '', biz, wonTxt(d.amount)].filter(String).join(' · ');
  }
  /** 결재선: (재무 협조는 서버가 자동) → 추가 결재자 → 묶음 대표 (맨 끝, 고정) */
  function payLine(line, c, data) {
    var g = payGroup(data), ceo = g ? payCeoEmail(g.ceo) : '', fin = {}, out = [], seen = {};
    financeUsers().forEach(function (u) { fin[u.email] = 1; });
    seen[c.email] = 1; if (ceo) seen[ceo] = 1;
    (line || []).forEach(function (s) { if (String(s.label || '') === '대표') return; (s.approvers || []).forEach(function (e) { if (!seen[e] && !fin[e]) { seen[e] = 1; out.push({ label: '결재', mode: 'AND', approvers: [e] }); } }); });
    if (ceo && ceo !== c.email) out.push({ label: '대표', mode: 'AND', approvers: [ceo] });
    return out;
  }
  /** 지출결의서 지급처 줄 정리: 예전 한 칸 입력(payee·amount…)도 한 줄로 바꾸고, 합계·대표값을 위 칸들(payee·amount·evidence·currency…)에 채운다 */
  var PAY_METHODS = ['계좌이체(국내)', '해외이체', '카드결제'];
  var OLD_METHODS = { '계좌이체': '계좌이체(국내)', '개인카드(환급)': '계좌이체(국내)', '법인카드': '카드결제' }; // v0.10.0~0.10.2 값
  function cardPrefix(card) { card = String(card || '').trim(); if (!card || /^(법인|개인) · /.test(card)) return card; return (/^(강남|인천|라이브)/.test(card) ? '개인 · ' : '법인 · ') + card; }
  var OVS_KEYS = { name: '수취인(예금주)', bank: '수취 은행명', acct: '계좌번호 / IBAN', swift: 'SWIFT Code', addr: '은행 주소', aba: 'ABA / Routing', inter: '중개은행 · SWIFT', note: '송금 참고', from: '출금계좌' };
  /** 예전 문서(결제방식이 문서 위에 하나만 있던 때)의 줄 기본 결제방식 */
  function legacyMethod(data, r) {
    var pm = String(data.payMethod || '');
    var m = /개인카드/.test(pm) ? '계좌이체(국내)' : /카드/.test(pm) ? '카드결제' : /해외|송금|T\/T/.test(pm) ? '해외이체' : '계좌이체(국내)';
    if (m === '계좌이체(국내)' && r.cur && r.cur !== '원화') m = '해외이체';
    var card = m === '카드결제' ? cardPrefix(String((pm.match(/(?:법인카드|카드결제)\s*-\s*(.+)$/) || [])[1] || '').trim()) : '';
    return { method: m, card: card };
  }
  function ovsText(o) {
    o = o || {}; var p = [];
    if (o.name) p.push('수취인 ' + o.name); if (o.bank) p.push('은행 ' + o.bank); if (o.addr) p.push('주소 ' + o.addr);
    if (o.acct) p.push('계좌/IBAN ' + o.acct); if (o.swift) p.push('SWIFT ' + o.swift); if (o.aba) p.push('ABA ' + o.aba);
    if (o.inter) p.push('중개은행 ' + o.inter); if (o.note) p.push('참고 ' + o.note); if (o.from) p.push('출금 ' + o.from);
    return p.join(' / ');
  }
  /** 지출결의서 지급처 줄 정리: 예전 한 칸 입력(payee·amount…)도 한 줄로 바꾸고, 줄마다 결제방식(계좌이체·해외이체·법인카드·개인카드)별로 필요한 칸만 남기며, 합계·대표값을 위 칸들(payee·amount·evidence·currency·payMethod…)에 채운다 */
  function normalizePayees(data) {
    if (data.biz != null) data.biz = String(data.biz).trim().slice(0, 20); // v0.13.0 결제 사업장 (문서마다 하나)
    var rows = Array.isArray(data.payees) ? data.payees : [];
    rows = rows.map(function (r) {
      r = r || {};
      var cur = String(r.cur || '원화'), method = PAY_METHODS.indexOf(r.method) >= 0 ? r.method : (OLD_METHODS[r.method] || ''), card = cardPrefix(String(r.card || '').trim().slice(0, 60));
      if (!method) { var lm = legacyMethod(data, { cur: cur }); method = lm.method; if (!card) card = lm.card; }
      var o = {}; if (method === '해외이체') { var src = r.ovs || {}; Object.keys(OVS_KEYS).forEach(function (k) { var v = String(src[k] == null ? '' : src[k]).trim().slice(0, 200); if (v) o[k] = v; }); }
      if (method === '계좌이체(국내)') cur = '원화';
      if (method === '해외이체' && cur === '원화') cur = 'USD';
      var bank = method === '계좌이체(국내)';
      var out = { payee: String(r.payee || '').trim().slice(0, 60), method: method, card: method === '카드결제' ? card : '', account: bank ? String(r.account || '').trim().slice(0, 60) : '', holder: bank ? String(r.holder || '').trim().slice(0, 40) : '', ovs: o,
        cur: cur, amount: r.amount == null ? '' : String(r.amount).replace(/[^\d.-]/g, ''), evidence: String(r.evidence || '').trim(), reason: String(r.evidence === '증빙없음' ? (r.reason || '') : '').trim().slice(0, 200), files: Array.isArray(r.files) ? r.files.slice(0, 10).map(String) : [] };
      // v0.14.1 출금계좌는 지급처 줄마다 (결제방식 → 출금계좌/카드 → 지급처 순서)
      out.wd = (method === '계좌이체(국내)' || method === '해외이체') ? String(r.wd == null ? (data.wdAcct || '') : r.wd).trim().slice(0, 80) : ''; // 예전 문서(줄에 wd 없음) = 위 칸 값
      out.detail = method === '계좌이체(국내)' ? [out.account, out.holder].filter(Boolean).join(' · ') : method === '카드결제' ? out.card : method === '해외이체' ? ovsText(o) : '';
      if (out.wd) out.detail = (out.detail ? out.detail + ' / ' : '') + '출금 ' + out.wd;
      // v0.29 세금계산서 후발행: 증빙 첨부 없이 상신 → 상신 뒤 '후발행 증빙 첨부'로 추가(삭제 불가), 첨부 전까지 오토봇 알림
      if (r.later && out.evidence && out.evidence !== '증빙없음') {
        out.later = true;
        if (r.lateDone && r.lateDone.at) out.lateDone = { at: String(r.lateDone.at), by: String(r.lateDone.by || ''), byName: String(r.lateDone.byName || '') };
      }
      return out;
    }).filter(function (r) { return r.payee || r.amount || r.account || r.evidence || r.card || Object.keys(r.ovs).length; });
    if (!rows.length && (data.payee || data.amount || data.fxAmount)) {
      var fx = data.currency === '외화', lm0 = legacyMethod(data, { cur: fx ? String(data.fxCur || 'USD') : '원화' });
      rows = [{ payee: String(data.payee || '').trim(), method: lm0.method, card: lm0.card, account: String(data.account || '').trim(), holder: String(data.holder || '').trim(), ovs: {}, detail: [String(data.account || '').trim(), String(data.holder || '').trim()].filter(Boolean).join(' · '), cur: fx ? String(data.fxCur || 'USD') : '원화', amount: String(fx ? (data.fxAmount || '') : (data.amount || '')).replace(/[^\d.-]/g, ''), evidence: String(data.evidence || ''), reason: String(data.noEvidenceReason || ''), files: [] }];
    }
    data.payees = rows;
    var xr = rows.filter(function (r) { return r.method === '계좌이체(국내)' || r.method === '해외이체'; });
    if (!xr.length) data.wdAcct = ''; // 카드만 있으면 출금계좌 없음
    else data.wdAcct = String((xr.filter(function (r) { return r.wd; })[0] || {}).wd || data.wdAcct || '').trim().slice(0, 80); // 예전 화면·비용 시트 호환 = 첫 출금계좌
    if (!rows.length) return data;
    var krw = 0, fxSum = 0, fxCur = '', ev = '', reasons = [], pms = [];
    rows.forEach(function (r) {
      var n = Number(r.amount) || 0;
      if (r.cur === '원화' || !r.cur) krw += n; else { if (!fxCur) fxCur = r.cur; if (r.cur === fxCur) fxSum += n; }
      if (!ev && r.evidence && r.evidence !== '증빙없음') ev = r.evidence;
      if (r.evidence === '증빙없음' && r.reason) reasons.push(r.reason);
      var pl = r.method === '카드결제' ? '카드결제' + (r.card ? ' - ' + r.card : '') : r.method;
      if (pms.indexOf(pl) < 0) pms.push(pl);
    });
    data.payee = rows[0].payee + (rows.length > 1 ? ' 외 ' + (rows.length - 1) + '곳' : '');
    var r0 = rows[0];
    data.account = r0.method === '해외이체' ? String((r0.ovs || {}).acct || '') : r0.account; data.holder = r0.method === '해외이체' ? String((r0.ovs || {}).name || '') : r0.holder;
    data.payMethod = pms.join(' + '); // 예전 화면·비용 시트 호환용 (줄마다 결제방식이 따로 있음)
    data.amount = krw > 0 ? String(krw) : '';
    data.currency = fxCur ? '외화' : '원화'; data.fxCur = fxCur; data.fxAmount = fxCur ? String(fxSum) : '';
    data.evidence = ev || (rows.some(function (r) { return r.evidence === '증빙없음'; }) ? '증빙없음' : '');
    data.noEvidenceReason = reasons.join(' / ');
    return data;
  }
  /** v0.18 외근·출장·특근 기안서 = 인사팀 실무자 참조 필수. Config tripCc = 이름(또는 이메일) 쉼표 목록, 비면 인사팀 실무자 전원(v0.44 담당 자리, 입퇴사 자동 반영). 기안자 본인은 뺀다 */
  function isTrip(formId, data) { return formId === 'DRF' && String((data || {}).category || '') === '외근·출장·특근'; }
  function tripCcList(c) {
    if (c && isGuest(c.user)) return [];
    var hrSlot = slotByKey('hr');
    var names = String(Db.cfg('tripCc', '') || '').split(/[,\n]+/).map(function (s) { return s.trim(); }).filter(String);
    if (!names.length) names = hrSlot ? slotMembers(hrSlot).map(function (u) { return u.email; }) : [];
    var pm = activePeople(c), out = [];
    names.forEach(function (n) {
      var hit = Object.keys(pm).filter(function (e) { return e === n || pm[e].name === n; });
      if (hit.length > 1) { var hr = hit.filter(function (e) { return /인사/.test(pm[e].team || ''); }); if (hr.length) hit = hr; } // 같은 이름이 여럿이면 인사팀 사람
      hit.forEach(function (e) { if (out.indexOf(e) < 0) out.push(e); });
    });
    return out;
  }
  function upsert(d, c) {
    var f = form(d.formId), data = d.data || {};
    if (!formAllowed(f, c)) throw err_('forbidden', '이 서식은 담당자만 올릴 수 있습니다');
    var prev = d.docId ? doc(d.docId) : null;
    if (prev && (prev.author !== c.email || prev.status !== 'draft')) throw err_('forbidden', '임시저장 문서만 수정할 수 있습니다');
    var people = activePeople(c);
    var shp = f.formId === 'SHP';
    if (shp) Ship.normalize(data);
    if ((f.fields || []).some(function (x) { return x.type === 'payees'; })) normalizePayees(data); // 받는 사람 ↔ 품목 줄 맞추기
    var pay = f.formId === 'PAY';
    if (pay) normalizePay(data);
    if (f.formId === 'USR') Usr.normalize(data, prev); // v0.41 미국법인 입금: 품목 USD 합계·미국법인 정보 복사
    var base = {
      formId: f.formId, formName: f.name, kind: f.kind, title: shp ? Ship.title(data) : (String(d.title || '').trim() || autoTitle(f, data, c)).slice(0, 200), data: data,
      files: Out.checkFiles(d.files || [], c, prev),
      cc: (d.cc || []).filter(function (e) { return people[e] && !(f.formId === 'SHP' && shipExcluded(e)); }), // 출고요청서는 재무팀 제외
      refs: (d.refs || []).slice(0, 10).map(function (r) { return { docId: r.docId, docNo: r.docNo, title: r.title }; }),
      line: shp ? cleanLine(c.system && c.fixedLine ? d.line : shipLineOne(c, d.line), c) : pay ? cleanLine(payLine(d.line, c, data), c) : f.formId === 'USR' ? cleanLine(Usr.line(d.line, c), c) : cleanLine((f.formId === 'EXP' || f.formId === 'DRF') && expFixedOn() && !isGuest(c.user) ? expLine(d.line, c, d.coop, f.formId) : d.line, c), amount: f.amountField ? num(data[f.amountField]) : '',
      category: String(data.category || ''), updatedAt: nowIso_()
    };
    if (isTrip(f.formId, data)) tripCcList(c).forEach(function (e) { if (e !== c.email && base.cc.indexOf(e) < 0) base.cc.push(e); }); // 외근·출장·특근 = 인사팀 참조 필수
    var canShare = !!Org.seesAll(c.user);
    if (!canShare && !isGuest(c.user)) { d.visibility = ''; d.shareWith = []; } // 공개 범위는 최고관리자·대표·인사팀·재무팀만 바꿈
    if (d.visibility !== undefined || !prev) base.visibility = Org.VIS[d.visibility] ? d.visibility : (isGuest(c.user) ? 'private' : ''); // 빈칸 = 부서·사업장 기본을 따름(나중에 기본을 바꾸면 같이 바뀜)
    if (d.shareWith !== undefined || !prev) base.shareWith = Org.cleanShare(d.shareWith || [], c);
    // v0.14 급여·인센티브 = 비공개(결재선·참조자 + 재무·인사·대표), 근무변경·휴직 기안 = 기본 비공개
    if (pay) { base.visibility = 'private'; base.shareWith = []; }
    else if (f.formId === 'DRF' && data.category === '근무변경·휴직·휴가' && !base.visibility && !(prev && prev.visibility)) base.visibility = 'private';
    if (prev) return Db.update('Docs', prev, base);
    var nd = {
      docId: newId('D'), docNo: '', company: c.user.company || '라브', team: c.user.team || '', author: c.email, authorName: c.user.name,
      status: 'draft', curSeq: '', pdfFileId: '', createdAt: nowIso_(), submittedAt: '', doneAt: '', source: 'native', legacyNo: '', legacyId: '', orgId: isGuest(c.user) ? 'GUEST' : (c.user.orgId || ''), teamId: c.user.teamId || ''
    };
    Object.keys(base).forEach(function (k) { nd[k] = base[k]; });
    Db.insert('Docs', nd);
    return Db.one('Docs', 'docId', nd.docId);
  }
  function save(d, c) { return getDoc(upsert(d, c).docId, c); }

  function visible(fd, data) { return fieldShown_(fd, data); }
  // 서식 필수 칸 검사 (v0.37 R-014). '■ 사용 내용 (무엇을 · 왜):' 줄의 ':' 뒤 + 다음 서식 머리줄(■ 관련 링크…) 전까지 아래 줄 전부를 그 칸 내용으로 본다.
  // 줄 바꿔 '- 고객: …' 목록으로 적어도 통과. 서식 위에 따로 적은 글도 인정. 머리줄을 지웠으면 안내 문구를 뺀 글이 있으면 통과. 화면(app.js tplFilled)과 같은 규칙.
  function tplFilled_(v, key, tpl) {
    var heads = [];
    String(tpl || '').split('\n').forEach(function (l) { var m = /^\s*■\s*([^(:：]+)/.exec(l); if (m && m[1].trim()) heads.push(m[1].trim()); });
    if (heads.indexOf(key) < 0) heads.push(key);
    var real = function (s) { return String(s || '').replace(/[\s\-–—·•*:：.,~_]/g, '') !== ''; };
    var guideOff = function (s) { return s.replace(/^\s*\([^)]*\)/, '').replace(/^\s*[:：]/, ''); };
    var lines = String(v || '').replace(/\r/g, '').split('\n'), cur = '', found = false, mine = '', free = '', other = '', pos = 0, caret = -1;
    lines.forEach(function (l) {
      var t = l.replace(/^\s*■?\s*/, ''), h = '';
      heads.forEach(function (x) { if (!h && t.indexOf(x) === 0) h = x; });
      if (h) {
        cur = h;
        if (h === key) { mine += ' ' + guideOff(t.slice(h.length)); if (!found) { found = true; caret = pos + l.length; } }
        else other += ' ' + guideOff(t.slice(h.length));
      } else if (cur === key) mine += ' ' + l;
      else if (!cur) free += ' ' + l;
      else other += ' ' + l;
      pos += l.length + 1;
    });
    return { ok: found ? (real(mine) || real(free)) : real(free + other), found: found, caret: caret };
  }
  function validate(f, d) {
    var errs = [], data = d.data || {};
    if (!d.title) errs.push('제목');
    (f.fields || []).forEach(function (fd) {
      if (!visible(fd, data)) return;
      var v = data[fd.key];
      var empty = v == null || String(v).trim() === '' ||
        (Array.isArray(v) && !v.some(function (r) { return r && Object.keys(r).some(function (k) { return String(r[k] || '').trim(); }); }));
      if (fieldReq_(fd, data) && empty) errs.push(fieldLabel_(fd, data));
      if (!empty && fd.templateReq && typeof v === 'string') {
        fd.templateReq.forEach(function (key) {
          if (!tplFilled_(v, key, fd.template).ok) errs.push(fd.label + ' - ' + key + '(■ ' + key + ' 줄 뒤나 아래 줄에 적어 주세요)');
        });
      }
      if (!empty && (fd.type === 'money' || fd.type === 'number') && num(v) === '') errs.push(fd.label + '(숫자)');
    });
    if (f.formId === 'SHP') (data.recipients || []).forEach(function (r, i) { if (!(r.items || []).length) errs.push('받는 사람 ' + (i + 1) + '의 제품'); });
    if (f.formId === 'SHP') Ship.validate(data).forEach(function (e) { errs.push(e); }); // v0.42 대량납품 송장 나누기
    if (f.formId === 'PAY') {
      var pg = payGroup(data);
      (data.payRows || []).forEach(function (r, i) {
        var miss = [];
        if (!r.biz) miss.push('사업장'); else if (pg && pg.biz.indexOf(r.biz) < 0) miss.push('사업장(' + r.biz + '는 이 대표 묶음이 아님)');
        if (!r.kind) miss.push('구분'); if (!(Number(r.amount) > 0)) miss.push('금액');
        if (miss.length) errs.push('지급 내역 ' + (i + 1) + '줄(' + miss.join('·') + ')');
      });
      if (pg && !payCeoEmail(pg.ceo)) errs.push(pg.ceo + ' 대표 계정(전자결재 사용자)');
    }
    if (f.formId === 'USR' && typeof Usr !== 'undefined') Usr.validate(data).forEach(function (e) { errs.push(e); }); // v0.41
    var wdOn = (f.fields || []).some(function (x) { return x.key === 'wdAcct'; }) && Db.rows('Options').some(function (o) { return o.list === 'wdAcct' && String(o.active) !== 'N'; });
    (f.fields || []).filter(function (x) { return x.type === 'payees'; }).forEach(function (fd) {
      (data[fd.key] || []).forEach(function (r, i) {
        var miss = [];
        if (wdOn && (r.method === '계좌이체(국내)' || r.method === '해외이체') && !String(r.wd || '').trim()) miss.push('출금계좌');
        if (!r.payee) miss.push('지급처'); if (!(Number(r.amount) > 0)) miss.push('금액'); if (!r.evidence) miss.push('증빙');
        if (r.method === '카드결제' && !r.card) miss.push('카드');
        if (r.method === '해외이체') { var o = r.ovs || {}; if (!o.name) miss.push('수취인'); if (!o.bank) miss.push('수취 은행명'); if (!o.acct) miss.push('계좌번호/IBAN'); if (!o.swift) miss.push('SWIFT'); }
        if (r.evidence === '증빙없음' && !r.reason) miss.push('증빙없음 사유');
        if (miss.length) errs.push('지급처 ' + (i + 1) + '줄(' + miss.join('·') + ')');
      });
    });
    if (f.formId === 'SHP' && d.orgId !== 'GUEST') {
      // 물품명은 발송리스트 '입력 가이드' B열 이름만 (원가 매칭용)
      var pn = {}, plist = []; try { plist = Ship.productNames(); } catch (e) { plist = []; }
      plist.forEach(function (n) { pn[n] = 1; });
      if (plist.length) {
        var bad = [];
        (data.recipients || []).forEach(function (r) { (r.items || []).forEach(function (it) { var n = String(it && it.name || '').replace(/\s+/g, ' ').trim(); if (n && !pn[n] && bad.indexOf(n) < 0) bad.push(n); }); });
        (data.items || []).forEach(function (it) { var n = String(it && it.name || '').replace(/\s+/g, ' ').trim(); if (n && !pn[n] && bad.indexOf(n) < 0) bad.push(n); });
        if (bad.length) throw err_('invalid', '목록에 없는 제품 이름이 있어요: ' + bad.join(', ') + ' (발송리스트 "입력 가이드" B열 이름에서 골라 주세요)');
      }
    }
    if (f.formId === 'SHP') (data.items || []).forEach(function (r, i) {
      if (!r || !Object.keys(r).some(function (k) { return String(r[k] || '').trim(); })) return;
      var miss = [];
      if (!String(r.name || '').trim()) miss.push('물품명');
      if (num(r.qty) === '' || num(r.qty) <= 0) miss.push('수량');
      if (!String(r.rname || '').trim()) miss.push('받는 분');
      if (!String(r.phone || '').trim()) miss.push('연락처');
      if (!String(r.addr || '').trim()) miss.push('주소');
      if (miss.length) errs.push('품목 ' + (i + 1) + '번째 줄(' + miss.join('·') + ')');
    });
    var a = String(f.attach || 'optional'), n = (d.files || []).length;
    var m = a.match(/^required_unless:(\w+)=(.+)$/);
    if (a === 'required' && !n) errs.push('첨부파일');
    var prow = (f.fields || []).filter(function (x) { return x.type === 'payees'; }).map(function (x) { return data[x.key]; }).filter(Array.isArray)[0] || [];
    if (m && !n) {
      if (prow.length) { if (prow.some(function (r) { return r && r.evidence && r.evidence !== '증빙없음' && !r.later; })) errs.push('첨부파일(증빙)'); } // v0.29 후발행 줄만 남으면 첨부 없이 상신 가능
      else if (String(data[m[1]] || '') !== m[2]) errs.push('첨부파일(증빙)');
    }
    if (errs.length) throw err_('invalid', '확인해 주세요: ' + errs.join(', '));
  }

  /** 결재선 → 단계 행. 재무 협조 잠금 단계 자동 추가 */
  function buildSteps(d, f, c) {
    var people = activePeople(c);
    var list = (d.line || []).map(function (s) { return { label: s.label, labels: s.labels, mode: s.mode, approvers: s.approvers, locked: f.formId === 'USR' && String(s.label || '') === '입금 확인' }; }); // v0.41 재무 입금 확인 = 잠금(전결로도 생략 안 됨)
    // v0.36 사후 협조: 협조 단계는 빼 두었다가 재무 단계까지 정한 뒤 맨 끝에 붙인다 (결재 완료 후 확인, 최종 승인을 막지 않음)
    var coops = [];
    if (coopAfterOn() && f.formId !== 'SHP') {
      coops = list.filter(function (s) { return !s.labels && String(s.label || '') === '협조' && (s.approvers || []).length; });
      list = list.filter(function (s) { return coops.indexOf(s) < 0; });
      if (coops.length && !list.length && !(truthy_(f.financeCoop) && !isGuest(c.user))) throw err_('invalid', '결재자를 한 명 이상 넣어 주세요 (협조자는 결재가 끝난 뒤 확인만 해요)');
    }
    if (truthy_(f.financeCoop) && !isGuest(c.user)) {
      var fin = financeUsers().map(function (u) { return u.email; });
      if (!fin.length) throw err_('no_finance', '재무 담당자(finance 역할)가 아직 등록되지 않았습니다. 관리자에게 문의해 주세요');
      var fmode = String(Db.cfg('financeMode', 'OR')) === 'AND' ? 'AND' : 'OR'; // v0.44.1 기본 = 재무 담당 중 한 명만 승인하면 통과(OR, 사용자 결정 2026-12-24)
      if (fmode === 'OR' && fin.length > 1 && fin.indexOf(d.author) >= 0) fin = fin.filter(function (e) { return e !== d.author; }); // 재무 담당이 올린 문서는 다른 재무 담당이 확인 (본인 자동 승인으로 통과 방지)
      var fs = { label: Db.cfg('financeLabel', '협조'), mode: fmode, approvers: fin, locked: true };
      var pos = Db.cfg('financePosition', 'beforeLast');
      if (pos === 'first') list.unshift(fs);
      else if (pos === 'last' || list.length === 0) list.push(fs);
      else list.splice(list.length - 1, 0, fs);
    }
    list = list.concat(coops);
    if (!list.length) throw err_('invalid', '결재선을 지정해 주세요');
    var out = [];
    list.forEach(function (s, i) {
      s.approvers.forEach(function (e, k) {
        out.push({ docId: d.docId, seq: i + 1, label: (s.labels && s.labels[k]) || s.label, mode: s.mode, approver: e, approverName: people[e] ? people[e].name : e, status: 'wait', locked: s.locked ? 'Y' : '', actedAt: '', comment: '', pendingAt: '' });
      });
    });
    return out;
  }

  function issueNo(d, c) {
    var day = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
    var prefix = (isGuest(c.user) ? 'GUEST' : Org.prefixOf(c.user)) + '-' + day + '-' + d.kind;
    var key = 'seq|' + prefix;
    var n = Number(Db.cfg(key, 0)) + 1;
    Db.setCfg(key, n, '문서번호 일련 (자동)');
    return prefix + '-' + ('00' + n).slice(-3);
  }

  function submit(d, c) {
    var x = upsert(d, c), f = form(x.formId);
    validate(f, x);
    if (!x.line.length && (!truthy_(f.financeCoop) || isGuest(c.user))) throw err_('invalid', '결재선을 지정해 주세요');
    learnOptions(f, x.data || {}, c);
    Db.insertMany('Steps', buildSteps(x, f, c));
    var t = nowIso_();
    Db.update('Docs', x, { status: 'progress', docNo: issueNo(x, c), submittedAt: t, updatedAt: t });
    log(x.docId, c.email, '상신', x.docNo);
    var lp0 = latePending(doc(x.docId));
    if (lp0.length) log(x.docId, c.email, '후발행', '증빙 나중에 첨부 · ' + lp0.map(function (i) { return '지급처 ' + (i + 1) + ' ' + String(x.data.payees[i].payee || ''); }).join(', '));
    Ship.onEvent(doc(x.docId), 'submit');
    advance(x);
    return getDoc(x.docId, c);
  }

  // ---------- 진행 ----------
  /** 재무팀 담당자(finance 역할)인지 */
  function isFinance(email) { var u = Db.one('Users', 'email', email); return !!(u && has(u, 'finance')); }
  /** 최고관리자: 출고요청서(예시 포함)에서 재무팀 협조 단계를 지운다 (출고 지결은 재무가 볼 필요 없음) */
  function shipFinanceClean(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var fin = {}; Db.rows('Users').forEach(function (u) { if (shipExcluded(u.email)) { fin[u.email] = 1; fin[u.name] = 1; } }); fin['재무 담당'] = 1;
    var shp = {}; Db.rows('Docs').forEach(function (x) { if (x.formId === 'SHP') shp[x.docId] = x; });
    var del = Db.rows('Steps').filter(function (r) { return shp[r.docId] && (fin[r.approver] || fin[r.approverName]) && r.status !== 'pending'; });
    var docs = {}; del.forEach(function (r) { docs[shp[r.docId].docNo] = (docs[shp[r.docId].docNo] || []).concat(r.approverName); });
    Db.remove('Steps', del);
    Object.keys(shp).forEach(function (id) { var x = shp[id]; if ((x.cc || []).some(function (e) { return fin[e]; })) Db.update('Docs', x, { cc: x.cc.filter(function (e) { return !fin[e]; }) }); });
    return { removed: del.length, docs: docs };
  }
  /** 사람이 직접 누른 승인이 아닌 것 (기안자 본인 자동, 자동 승인, 전결) */
  function undoable(r) { var m = String(r.comment || ''); return !/^자동 승인/.test(m) && !/^\[전결\]/.test(m); }
  /** v0.18.3: 내 승인 뒤에 윗선이 이미 승인했으면 내 승인은 잠긴다(승인 풀기·승인 후 반려 불가).
   *  윗선 = 내 단계보다 뒤 단계에서 직접 승인한 사람, 또는 같은 단계의 대표(단계 label '대표' 또는 ceo 역할) 승인(출고 동시 결재처럼 대표가 같은 단계에 있을 때). */
  function afterLocked(st, email) {
    var my = st.filter(function (r) { return r.approver === email && r.status === 'approved'; });
    if (!my.length) return false;
    var s0 = Math.min.apply(null, my.map(function (r) { return Number(r.seq); }));
    var ceo = {};
    return st.some(function (r) {
      if (r.approver === email || r.status !== 'approved' || autoStep(r)) return false;
      if (Number(r.seq) > s0) return true;
      if (Number(r.seq) < s0) return false;
      if (String(r.label || '') === '대표') return true; // 결재선의 대표 칸(최종 결재자)
      if (!(r.approver in ceo)) { var u = Db.one('Users', 'email', r.approver); ceo[r.approver] = !!(u && has(u, 'ceo')); }
      return ceo[r.approver];
    });
  }
  function autoStep(r) { var m = String(r.comment || ''); return m === '기안자 본인(자동)' || /^자동 승인/.test(m) || /^\[전결\]/.test(m); }
  function stepDone(rows) {
    var ok = function (r) { return r.status === 'approved' || r.status === 'skipped'; };
    if (rows[0].mode === 'OR') return rows.some(function (r) { return r.status === 'approved'; }) || rows.every(ok);
    return rows.every(ok);
  }
  function closeStep(rows) { rows.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'skipped' }); }); }

  /** 다음 결재 차례를 찾는다. 남은 단계가 없으면 완료 처리 */
  function advance(d, opt) {
    var st = steps(d.docId);
    var seqs = [];
    st.forEach(function (r) { if (OPEN[r.status] && !isCoopRow(d, r) && seqs.indexOf(r.seq) < 0) seqs.push(r.seq); }); // v0.36 사후 협조는 결재 차례에 안 낌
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
      if (d.formId === 'INB') Ship.onEvent(doc(d.docId), 'step'); // v0.39 입고: 이재명 승인 → 웹앱 '이카운트 입력 대기'
      return;
    }
    finish(d, opt);
  }

  function finish(d, opt) {
    var quiet = !!(opt && opt.quiet); // v0.19.1 결재자 제외로 완료될 때: 플로우 물류방·완료 알림 생략
    var t = nowIso_();
    Db.update('Docs', d, { status: 'done', doneAt: t, updatedAt: t, curSeq: '' });
    log(d.docId, 'system', '완료', '');
    // v0.36 결재가 끝났으니 사후 협조자 차례를 연다 (문서는 이미 완료. 협조는 확인 기록만)
    var coopTo = [];
    steps(d.docId).forEach(function (r) {
      if (!isCoopRow(d, r) || r.status !== 'wait') return;
      if (r.approver === d.author) Db.update('Steps', r, { status: 'approved', actedAt: t, comment: '기안자 본인(자동)' });
      else { Db.update('Steps', r, { status: 'pending', pendingAt: t }); coopTo.push(r.approver); }
    });
    Ship.onEvent(doc(d.docId), 'done', quiet ? { quiet: true } : undefined);
    try { Db.update('Docs', d, { pdfFileId: Out.pdf(d, steps(d.docId), Db.one('Forms', 'formId', d.formId) || {}) }); }
    catch (e) { console.error('pdf', e); log(d.docId, 'system', 'PDF 저장 실패', String(e && e.message || e)); }
    if (d.formId === 'CRT') { try { Cert.issue(d); } catch (e) { console.error('cert', e); log(d.docId, 'system', '증명서 발급 실패', String(e && e.message || e)); } }
    if (!quiet) {
      // v0.24.2 재무 협조(이체)까지 끝난 지결이면 '이체 완료(최종)'로, 업체별 이체일을 함께 알린다
      var fd = doc(d.docId), pr = (fd.data && Array.isArray(fd.data.payees)) ? fd.data.payees : [];
      var paidAll = pr.length > 0 && pr.every(function (r) { return r && r.paid && r.paid.date; });
      var what = paidAll ? '이체 완료(최종)' : '결재 완료';
      var extra = paidAll ? '재무 협조 완료 · 모든 업체 이체 완료 (' + pr.length + '곳)\n' + payLines(pr, pr.map(function (r, i) { return i; })) : '';
      [fd.author].concat(fd.cc || []).forEach(function (e) { Out.notify(e, fd, what, extra); });
    }
    if (coopTo.length) { var cd = doc(d.docId); coopTo.forEach(function (e) { Out.notify(e, cd, '협조 요청', '결재가 모두 끝났어요(최종 승인). 내용을 확인하고 문서에서 [협조]를 눌러 주세요.'); }); }
  }

  /** v0.36 사후 협조: 결재가 끝난(완료) 문서에서 협조자가 확인 = 협조 완료. 문서 상태는 바뀌지 않는다. */
  function coopAct(x, d, c) {
    var st = steps(x.docId), t = nowIso_(), cm = String(d.comment || '').trim().slice(0, 1000);
    var mine = st.filter(function (r) { return r.approver === c.email && isCoopRow(x, r) && OPEN[r.status]; });
    if (!mine.length) throw err_('not_your_turn', '협조할 차례가 아닙니다');
    if (x.status === 'progress') throw err_('not_your_turn', '결재가 모두 끝난 뒤에 협조할 수 있어요 (지금은 내용 확인만)');
    if (x.status !== 'done') throw err_('closed', '이미 처리된 문서입니다');
    mine.forEach(function (r) { Db.update('Steps', r, { status: 'approved', actedAt: t, comment: cm }); });
    log(x.docId, c.email, '협조', cm);
    var y = doc(x.docId);
    try { Db.update('Docs', y, { pdfFileId: Out.pdf(y, steps(y.docId), Db.one('Forms', 'formId', y.formId) || {}) }); } catch (e) { log(x.docId, 'system', 'PDF 다시 저장 실패', String(e && e.message || e)); }
    return getDoc(x.docId, c);
  }

  /** 승인(approve) / 반려(reject) / 전결(decide) */
  function act(d, c) {
    var x = doc(d.docId);
    if (d.op === 'unreject') return unreject(x, d, c);
    if (d.op === 'coop') return coopAct(x, d, c); // v0.36 결재 완료 후 협조
    if (x.status !== 'progress') throw err_('closed', '이미 처리된 문서입니다');
    var st = steps(x.docId), cur = Number(x.curSeq);
    var mine = st.filter(function (r) { return r.seq === cur && r.approver === c.email && r.status === 'pending'; });
    var locked = afterLocked(st, c.email); // 윗선(뒤 단계·대표)이 승인한 뒤에는 내 승인을 풀거나 승인 후 반려할 수 없음
    var myDone = locked ? [] : st.filter(function (r) { return r.approver === c.email && r.status === 'approved' && !autoStep(r) && !isCoopRow(x, r); });
    var myUndo = locked ? [] : st.filter(function (r) { return r.approver === c.email && r.status === 'approved' && undoable(r) && !isCoopRow(x, r); }); // 기안자 본인 자동 승인도 풀 수 있음 (v0.36 사후 협조는 제외)
    var t = nowIso_(), cm = String(d.comment || '').trim().slice(0, 1000);
    // 최종 승인 전이면 내가 한 승인을 되돌릴 수 있다 (내 단계는 다시 '결재 안 함', 뒤 단계로 넘어간 차례도 나에게로 돌아옴)
    if (d.op === 'undo') {
      if (locked) throw err_('forbidden', '다음 결재자(대표 포함)가 이미 승인해서 내 승인을 풀 수 없습니다');
      if (!myUndo.length) throw err_('forbidden', '풀 수 있는 내 승인이 없습니다 (전결·기한 자동 승인은 풀 수 없습니다)');
      var r0 = myUndo[0], back = Number(r0.seq) < cur;
      myUndo.forEach(function (r) { Db.update('Steps', r, { status: 'pending', actedAt: '', comment: '', pendingAt: t }); });
      st.forEach(function (r) {
        if (r.approver === c.email) return;
        if (r.seq === r0.seq && r.status === 'skipped' && !truthy_(r.locked)) Db.update('Steps', r, { status: 'pending', pendingAt: t }); // OR 단계에서 함께 닫혔던 사람
        else if (back && r.seq > r0.seq && r.status === 'pending') Db.update('Steps', r, { status: 'wait', pendingAt: '' });
      });
      Db.update('Docs', x, { curSeq: back ? r0.seq : cur, updatedAt: t });
      log(x.docId, c.email, '승인 취소', cm);
      if (x.author !== c.email) Out.notify(x.author, x, '승인 취소');
      return getDoc(x.docId, c);
    }
    if (d.op === 'reject' && !mine.length && myDone.length) mine = myDone; // 이미 승인했어도 최종 승인 전이면 반려 가능 (윗선이 승인했으면 불가)
    if (d.op === 'reject' && !mine.length && locked) throw err_('forbidden', '다음 결재자(대표 포함)가 이미 승인해서 반려할 수 없습니다');
    if (!mine.length) throw err_('not_your_turn', '지금 결재할 차례가 아닙니다');
    if (d.op === 'reject') {
      if (!cm) throw err_('invalid', '반려 사유를 입력해 주세요');
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'rejected', actedAt: t, comment: cm }); });
      st.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'canceled' }); });
      Db.update('Docs', x, { status: 'rejected', doneAt: t, updatedAt: t, curSeq: '' });
      log(x.docId, c.email, '반려', cm);
      Ship.onEvent(doc(x.docId), 'reject');
      Out.notify(x.author, x, '반려');
      return getDoc(x.docId, c);
    }
    if (x.formId === 'USR' && typeof Usr !== 'undefined' && (d.op === 'approve' || d.op === 'decide')) cm = Usr.beforeApprove(x, mine, d, c, cm); // v0.41 입금 확인 = 입금 기록 필수
    if (d.op === 'decide') {
      if (!has(c.user, 'decide') && !(x.formId === 'SHP' && !shipSeqOn())) throw err_('forbidden', '전결 권한이 없습니다'); // 출고요청서는 결재선에 있는 누구나 전결 가능
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'approved', actedAt: t, comment: ('[전결] ' + cm).trim() }); });
      // 남은 일반 단계는 생략, 재무 협조(잠금)는 그대로 진행, 사후 협조는 결재 완료 후 열림(v0.36)
      st.forEach(function (r) { if (OPEN[r.status] && !truthy_(r.locked) && !isCoopRow(x, r)) Db.update('Steps', r, { status: 'skipped' }); });
      log(x.docId, c.email, '전결', cm);
    } else {
      // v0.23 재무 협조가 맨 끝(대표 결재 뒤)이면 승인 = 이체 완료. 이체일을 꼭 받아 협조 칸에 남긴다
      var payStep = isPayStep(x, st, mine);
      if (payStep) {
        var pd = String(d.paidDate || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(pd)) throw err_('invalid', '이체일을 넣어 주세요 (재무 협조는 이체한 날짜로 승인해요)');
        // v0.24 아직 이체 표시 안 한 업체는 모두 이 날짜로 이체 완료 (협조 = 남은 업체 한 번에)
        var xd = x.data || {}, rows0 = Array.isArray(xd.payees) ? xd.payees : [];
        rows0.forEach(function (r) { if (r && !(r.paid && r.paid.date)) r.paid = { date: pd, by: c.email, byName: c.user.name, at: t }; });
        var ds = rows0.map(function (r) { return r && r.paid && r.paid.date; }).filter(Boolean).sort();
        if (!ds.length) ds = [pd];
        var lo = ds[0], hi = ds[ds.length - 1];
        cm = ('이체일 ' + (lo === hi ? lo : lo + ' ~ ' + hi) + (lo !== hi ? ' · 업체별 나눠 이체' : '') + (cm ? ' · ' + cm : '')).slice(0, 1000);
        xd.paidDate = hi; Db.update('Docs', x, { data: xd });
      }
      mine.forEach(function (r) { Db.update('Steps', r, { status: 'approved', actedAt: t, comment: cm }); });
      log(x.docId, c.email, payStep ? '협조(이체)' : '승인', cm);
    }
    var rows = steps(x.docId).filter(function (r) { return r.seq === cur; });
    if (stepDone(rows)) { closeStep(rows); advance(x); } else Db.update('Docs', x, { updatedAt: t });
    return getDoc(x.docId, c);
  }

  /** 반려 풀기: 반려한 사람(또는 최고관리자)이 반려를 취소하면 문서가 다시 진행 중이 된다.
   *  반려된 단계와 반려 때 취소된 단계를 모두 '대기'로 되돌린 뒤 advance로 차례를 다시 정한다 (= 반려한 사람의 차례로 돌아옴). */
  function unreject(x, d, c) {
    if (x.status !== 'rejected') throw err_('closed', '반려된 문서가 아닙니다');
    if (x.source === 'legacy' || x.source === 'sample') throw err_('invalid', '마이라이브 복사·예시 문서는 반려를 풀 수 없습니다');
    var st = steps(x.docId), t = nowIso_(), cm = String(d.comment || '').trim().slice(0, 1000);
    var rej = st.filter(function (r) { return r.status === 'rejected'; });
    var mineRej = rej.some(function (r) { return r.approver === c.email; });
    if (!mineRej && !has(c.user, 'admin')) throw err_('forbidden', '반려한 사람이나 최고관리자만 반려를 풀 수 있습니다');
    rej.concat(st.filter(function (r) { return r.status === 'canceled'; })).forEach(function (r) { Db.update('Steps', r, { status: 'wait', actedAt: '', comment: '', pendingAt: '' }); });
    Db.update('Docs', x, { status: 'progress', doneAt: '', updatedAt: t, curSeq: '' });
    log(x.docId, c.email, '반려 취소', cm);
    advance(doc(x.docId));
    Ship.onEvent(doc(x.docId), 'unreject');
    if (x.author !== c.email) Out.notify(x.author, x, '반려 취소');
    return getDoc(x.docId, c);
  }

  /** v0.24 재무 협조(맨 끝·잠금) 차례인지: 내 pending 행 중 잠금 단계이고 마지막 seq */
  function isPayStep(x, st, mine) {
    return !!(mine && mine.length) && financeForm(x.formId) && mine.some(function (r) { return truthy_(r.locked); }) && Number(mine[0].seq) === apprMax(x, st); // v0.36 사후 협조는 빼고 맨 끝
  }
  function payTurn(x, st, c) {
    if (x.status !== 'progress') return [];
    var cur = Number(x.curSeq), mine = st.filter(function (r) { return Number(r.seq) === cur && r.approver === c.email && r.status === 'pending'; });
    return isPayStep(x, st, mine) ? mine : [];
  }
  /** v0.24 재무: 업체(지급처 줄)별 이체 완료 표시. d.rows = 줄 번호 배열, d.paidDate, d.unmark=true면 표시 취소. 모든 업체가 이체되면 협조가 자동으로 완료된다 */
  function payMark(d, c) {
    var x = doc(d.docId), st = steps(x.docId);
    if (!payTurn(x, st, c).length) throw err_('not_your_turn', '대표 결재가 끝난 뒤 재무 협조 차례에만 이체 완료를 넣을 수 있어요');
    var data = x.data || {}, rows = Array.isArray(data.payees) ? data.payees : [];
    var idx = (d.rows || []).map(Number).filter(function (i, k, a) { return i >= 0 && i < rows.length && a.indexOf(i) === k; });
    if (!idx.length) throw err_('invalid', '이체한 업체를 골라 주세요');
    var t = nowIso_(), pd = String(d.paidDate || '').trim(), memo = String(d.memo || '').trim().slice(0, 200);
    if (!d.unmark && !/^\d{4}-\d{2}-\d{2}$/.test(pd)) throw err_('invalid', '이체일을 넣어 주세요');
    idx.forEach(function (i) { var r = rows[i] || (rows[i] = {}); if (d.unmark) delete r.paid; else r.paid = { date: pd, by: c.email, byName: c.user.name, at: t, memo: memo }; });
    data.payees = rows; Db.update('Docs', x, { data: data, updatedAt: t });
    var names = idx.map(function (i) { return String(rows[i].payee || ('지급처 ' + (i + 1))); });
    log(x.docId, c.email, d.unmark ? '이체 취소' : '이체 완료', (d.unmark ? '' : '이체일 ' + pd + ' · ') + names.join(', ') + (memo ? ' · ' + memo : ''));
    if (!d.unmark && rows.length && rows.every(function (r) { return r && r.paid && r.paid.date; })) return act({ docId: x.docId, op: 'approve', paidDate: pd, comment: '' }, c); // 모두 이체 = 협조 완료 (최종 알림은 finish)
    // v0.24.2 업체별 이체 완료·취소를 기안자·참조자에게 알림(메일 + 플로우 오토봇). 누른 본인은 제외
    try {
      var doneN = rows.filter(function (r) { return r && r.paid && r.paid.date; }).length;
      var left = rows.map(function (r, i) { return (r && r.paid && r.paid.date) ? '' : String((r && r.payee) || ('지급처 ' + (i + 1))); }).filter(Boolean);
      var extra = (d.unmark ? '이체 취소' : '이체 완료') + ' (처리 ' + c.user.name + ')\n' + payLines(rows, idx) + (memo ? '\n메모: ' + memo : '') +
        '\n진행: ' + rows.length + '곳 중 ' + doneN + '곳 이체 완료' + (left.length ? ' · 남은 업체: ' + left.join(', ') : '');
      var fx = doc(x.docId);
      [fx.author].concat(fx.cc || []).filter(function (e, k, a) { return e && e !== c.email && a.indexOf(e) === k; })
        .forEach(function (e) { Out.notify(e, fx, d.unmark ? '이체 취소(업체별)' : '이체 완료(업체별)', extra); });
    } catch (e) { console.error('payMark notify', e); }
    return getDoc(x.docId, c);
  }
  /** 지급처 줄 → '- 업체 · 금액 · 이체일' 여러 줄 (알림용) */
  function payLines(rows, idx) {
    return idx.map(function (i) {
      var r = rows[i] || {}, cur = String(r.cur || ''), amt = num(r.amount);
      var money = amt === '' ? '' : (cur && cur !== '원화' && cur !== 'KRW' ? cur + ' ' + Number(amt).toLocaleString('en-US') : Number(amt).toLocaleString('ko-KR') + '원');
      return '- ' + String(r.payee || ('지급처 ' + (i + 1))) + (money ? ' · ' + money : '') + ((r.paid && r.paid.date) ? ' · 이체일 ' + r.paid.date : ' · 미이체');
    }).join('\n');
  }
  /** v0.24.1 최고관리자: 재무 협조(맨 끝·잠금)까지 끝나 '완료'된 지출결의서를 재무 협조 차례로 되돌린다 (재무가 이체 완료를 잘못 눌렀을 때).
   *  d.docId 또는 d.docNo, d.rows = 이체 표시를 지울 지급처 줄 번호(0부터), d.reason, d.dry=true면 바꾸지 않고 대상만 보여 줌.
   *  d.notify = {title, text} 가 있으면 그 재무 담당자에게 플로우 오토봇 개인 알림을 보낸다(문서 링크 포함). */
  function payReopen(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var id = d.docId || ((Db.one('Docs', 'docNo', String(d.docNo || '').trim()) || {}).docId);
    var x = doc(id), st = steps(x.docId);
    if (!financeForm(x.formId)) throw err_('invalid', '재무 협조가 있는 서식이 아닙니다');
    if (x.status !== 'done') throw err_('closed', '완료된 문서만 재무 협조 차례로 되돌릴 수 있어요');
    var maxSeq = apprMax(x, st); // v0.36 사후 협조 제외
    var fin = st.filter(function (r) { return Number(r.seq) === maxSeq && truthy_(r.locked) && r.status === 'approved'; });
    if (!fin.length) throw err_('invalid', '맨 끝 재무 협조가 승인된 문서가 아닙니다');
    var data = x.data || {}, rows = Array.isArray(data.payees) ? data.payees : [];
    var idx = (d.rows || []).map(Number).filter(function (i, k, a) { return i >= 0 && i < rows.length && a.indexOf(i) === k; });
    var names = idx.map(function (i) { return String(rows[i].payee || ('지급처 ' + (i + 1))); });
    var why = String(d.reason || '').trim().slice(0, 200);
    if (d.dry === true) return { dry: true, docId: x.docId, docNo: x.docNo, finance: fin.map(function (r) { return r.approver; }), unmark: names, paid: rows.map(function (r) { return (r && r.paid && r.paid.date) || ''; }) };
    var t = nowIso_();
    idx.forEach(function (i) { if (rows[i]) delete rows[i].paid; });
    var ds = rows.map(function (r) { return r && r.paid && r.paid.date; }).filter(Boolean).sort();
    data.payees = rows; data.paidDate = ds.length ? ds[ds.length - 1] : '';
    fin.forEach(function (r) { Db.update('Steps', r, { status: 'pending', actedAt: '', comment: '', pendingAt: t }); });
    Db.update('Docs', x, { status: 'progress', doneAt: '', curSeq: maxSeq, data: data, updatedAt: t });
    log(x.docId, c.email, '재무 협조 되돌림', (names.length ? '이체 취소 · ' + names.join(', ') : '협조만 되돌림') + (why ? ' · ' + why : ''));
    var sent = [];
    if (d.notify && d.notify.text) {
      var url = (prop_('APP_URL') || '') + '#/doc/' + x.docId;
      fin.forEach(function (r) {
        var u = Db.one('Users', 'email', r.approver);
        var res = u ? Notify.flowSend(u, String(d.notify.title || '전자결재 안내'), String(d.notify.text), url) : { ok: false, info: '사용자 없음' };
        sent.push({ to: r.approver, ok: res.ok, info: res.info });
      });
    }
    return { docId: x.docId, docNo: x.docNo, unmark: names, sent: sent, doc: getDoc(x.docId, c) };
  }
  /** v0.23 최고관리자: 진행 중 지출결의서·급여 지결의 재무 협조 단계를 맨 끝(대표 결재 뒤)으로 옮긴다. 재무가 이미 승인한 문서는 그대로. dry=true면 대상만 보여 줌.
   *  apply 때 Config financePosition=last 도 함께 맞춘다(새로 올리는 문서부터 대표 → 재무 협조). */
  function finLastFix(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    if (d.coop) return coopLastFix(d, c); // v0.36 같은 관리 도구로 협조 맨 끝 정리
    var dry = d.dry !== false, out = [];
    Db.rows('Docs').filter(function (x) { return x.status === 'progress' && financeForm(x.formId); }).forEach(function (x) {
      var st = steps(x.docId), fin = st.filter(function (r) { return truthy_(r.locked); });
      if (!fin.length || fin.some(function (r) { return r.status === 'approved'; })) return;
      var mx = apprMax(x, st), fs = Number(fin[0].seq);
      if (fs === mx) return;
      out.push({ docNo: x.docNo, title: x.title, from: fs, to: mx + 1 });
      if (dry) return;
      st.forEach(function (r) { if (isCoopRow(x, r) && Number(r.seq) > mx) Db.update('Steps', r, { seq: Number(r.seq) + 1 }); }); // 사후 협조는 계속 맨 끝
      fin.forEach(function (r) { Db.update('Steps', r, { seq: mx + 1, status: 'wait', pendingAt: '' }); });
      log(x.docId, c.email, '결재선 순서 변경', '재무 협조를 대표 결재 뒤로 (협조 = 이체일)');
      if (Number(x.curSeq) === fs) advance(doc(x.docId));
    });
    if (!dry) Db.setCfg('financePosition', 'last', '재무 협조 위치 (v0.23 대표 결재 뒤, 협조 = 이체일)');
    return { dry: dry, count: out.length, docs: out };
  }
  /** v0.36 최고관리자: 진행 중 문서의 협조(기안자가 넣은 협조자) 단계를 결재선 맨 끝으로 옮기고 결재 차례에서 뺀다.
   *  협조 차례였던 문서는 다음 결재자(대표 등)에게 차례가 넘어가고(결재 요청 알림), 결재가 이미 다 끝났으면 완료 + 협조 요청.
   *  이미 협조(승인)한 칸은 그대로 둔다. d.dry(기본 true)면 대상만, d.docNo로 한 문서만. 호출: finLastFix {coop:true, dry:false} */
  function coopLastFix(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    if (!coopAfterOn()) throw err_('invalid', 'Config coopPosition이 inline이라 협조를 옮기지 않습니다');
    var dry = d.dry !== false, out = [], only = String(d.docNo || '').trim();
    Db.rows('Docs').filter(function (x) { return x.status === 'progress' && x.formId !== 'SHP' && (!only || x.docNo === only); }).forEach(function (x) {
      var st = steps(x.docId), co = st.filter(function (r) { return isCoopRow(x, r); });
      if (!co.length) return;
      var seqs = []; st.forEach(function (r) { var s = Number(r.seq); if (seqs.indexOf(s) < 0) seqs.push(s); }); seqs.sort(function (a, b) { return a - b; });
      var coopSeq = {}; co.forEach(function (r) { coopSeq[Number(r.seq)] = 1; });
      var main = seqs.filter(function (s) { return !coopSeq[s] || st.some(function (r) { return Number(r.seq) === s && !isCoopRow(x, r); }); });
      var tail = seqs.filter(function (s) { return main.indexOf(s) < 0; });
      var map = {}; main.concat(tail).forEach(function (s, i) { map[s] = i + 1; });
      var cur = Number(x.curSeq), turn = co.some(function (r) { return r.status === 'pending'; });
      var moved = seqs.some(function (s) { return map[s] !== s; });
      if (!moved && !turn) return;
      out.push({ docNo: x.docNo, title: x.title, coop: co.map(function (r) { return r.approverName + (r.status === 'approved' ? '(협조함)' : ''); }), wasTurn: turn, from: seqs.join(','), to: main.concat(tail).map(function (s) { return map[s]; }).join(',') });
      if (dry) return;
      st.forEach(function (r) {
        var p = {}; if (map[Number(r.seq)] !== Number(r.seq)) p.seq = map[Number(r.seq)];
        if (isCoopRow(x, r) && r.status === 'pending') { p.status = 'wait'; p.pendingAt = ''; }
        if (Object.keys(p).length) Db.update('Steps', r, p);
      });
      if (cur && map[cur]) Db.update('Docs', x, { curSeq: map[cur], updatedAt: nowIso_() });
      log(x.docId, c.email, '결재선 순서 변경', '협조(' + co.map(function (r) { return r.approverName; }).join(', ') + ')를 맨 뒤로: 결재(대표)가 끝난 뒤 확인, 최종 승인과 무관');
      advance(doc(x.docId));
    });
    return { dry: dry, count: out.length, docs: out };
  }
  function bulkApprove(d, c) {
    return (d.docIds || []).slice(0, 50).map(function (id) {
      try { act({ docId: id, op: 'approve', comment: '' }, c); return { docId: id, ok: true }; }
      catch (e) { return { docId: id, ok: false, message: e.message }; }
    });
  }

  /** 상신 후 출고요청서 내용 수정 (기안자·최고관리자). 발송리스트 시트도 같은 문서번호 줄을 함께 고친다 */
  /** v0.22 결재 시작 전 수정: 기안자 본인 + 진행 중 + 아직 아무도(기안자 본인·자동 승인 제외) 승인·반려하지 않은 지출결의서·기안서·급여 지결 */
  function humanActed(x, st) { return st.some(function (r) { return (r.status === 'approved' && r.approver !== x.author && !autoStep(r)) || r.status === 'rejected'; }); }
  function preEditable(x, st, c) {
    return x.formId !== 'SHP' && x.formId !== 'B2B' && x.formId !== 'INB' && x.source !== 'sample' && x.source !== 'legacy' && x.author === c.email && x.status === 'progress' && !humanActed(x, st);
  }
  function preEdit(d, c, x, f) {
    var st = steps(x.docId);
    if (x.author !== c.email) throw err_('forbidden', '기안자만 고칠 수 있습니다');
    if (x.status !== 'progress') throw err_('closed', '진행 중 문서만 고칠 수 있습니다');
    if (humanActed(x, st)) throw err_('closed', '이미 결재한 사람이 있어 고칠 수 없어요. 회수한 뒤 "복제해서 작성"으로 다시 올려 주세요');
    var data = d.data || {};
    if ((f.fields || []).some(function (q) { return q.type === 'payees'; })) normalizePayees(data);
    if (f.formId === 'PAY') normalizePay(data);
    if (f.formId === 'USR') Usr.normalize(data, x); // v0.41 재무 입금 기록은 그대로
    var title = (String(d.title || '').trim() || autoTitle(f, data, c)).slice(0, 200);
    var files = Out.checkFiles(d.files || x.files || [], c, x);
    validate(f, { title: title, data: data, files: files, orgId: x.orgId });
    var before = x.data || {}, changed = [];
    if (title !== x.title) changed.push('제목');
    (f.fields || []).forEach(function (fd) { if (JSON.stringify(before[fd.key] == null ? '' : before[fd.key]) !== JSON.stringify(data[fd.key] == null ? '' : data[fd.key])) changed.push(fd.label); });
    if (JSON.stringify((x.files || []).map(function (q) { return q.fileId || q.url; })) !== JSON.stringify(files.map(function (q) { return q.fileId || q.url; }))) changed.push('첨부');
    if (!changed.length) return getDoc(x.docId, c);
    Db.update('Docs', x, { title: title, data: data, files: files, amount: f.amountField ? num(data[f.amountField]) : '', category: String(data.category || ''), updatedAt: nowIso_() });
    var y = doc(x.docId);
    log(x.docId, c.email, '내용 수정', '결재 전 수정 · ' + changed.join(', '));
    learnOptions(f, data, c);
    var tell = {}; st.forEach(function (r) { if (r.status === 'pending') tell[r.approver] = 1; });
    delete tell[c.email];
    Object.keys(tell).forEach(function (e) { Out.notify(e, y, '기안자 내용 수정'); });
    return getDoc(x.docId, c);
  }
  function docEdit(d, c) {
    var x = doc(d.docId), f = form(x.formId);
    if (x.formId !== 'SHP' && x.formId !== 'B2B' && x.formId !== 'INB' && x.source !== 'sample' && x.source !== 'legacy') return preEdit(d, c, x, f);
    if (x.formId !== 'SHP' || x.source === 'sample' || x.source === 'legacy') throw err_('invalid', '출고요청서만 상신 후 내용을 고칠 수 있습니다 (예시 문서 제외)');
    if (x.author !== c.email && !has(c.user, 'admin')) throw err_('forbidden', '기안자나 최고관리자만 고칠 수 있습니다');
    if (x.status !== 'progress' && x.status !== 'done') throw err_('closed', '진행 중이거나 완료된 문서만 고칠 수 있습니다');
    var data = Ship.normalize(d.data || {}), title = Ship.title(data);
    validate(f, { title: title, data: data, files: x.files });
    var before = x.data || {}, changed = [];
    (f.fields || []).forEach(function (fd) { if (JSON.stringify(before[fd.key] == null ? '' : before[fd.key]) !== JSON.stringify(data[fd.key] == null ? '' : data[fd.key])) changed.push(fd.label); });
    if (title !== x.title) changed.unshift('제목');
    if (!changed.length) return getDoc(x.docId, c);
    Db.update('Docs', x, { title: title, data: data, amount: f.amountField ? num(data[f.amountField]) : '', category: String(data.category || ''), updatedAt: nowIso_() });
    var y = doc(x.docId);
    log(x.docId, c.email, '내용 수정', changed.join(', '));
    Ship.onEvent(y, 'edit');
    if (y.status === 'done') {
      try { Db.update('Docs', y, { pdfFileId: Out.pdf(y, steps(y.docId), f) }); } catch (e) { log(x.docId, 'system', 'PDF 다시 저장 실패', String(e && e.message || e)); }
    }
    var tell = {}; steps(x.docId).forEach(function (r) { if (r.status === 'pending') tell[r.approver] = 1; });
    tell[x.author] = 1; delete tell[c.email];
    Object.keys(tell).forEach(function (e) { Out.notify(e, y, '내용 수정'); });
    return getDoc(x.docId, c);
  }

  // ---------- v0.29 세금계산서 후발행 (2026-12-18, 개선 요청 R-012) ----------
  /** 후발행으로 표시한 지급처 줄 번호 */
  function lateRows(x) {
    var rows = ((x && x.data) || {}).payees;
    return Array.isArray(rows) ? rows.map(function (r, i) { return r && r.later ? i : -1; }).filter(function (i) { return i >= 0; }) : [];
  }
  /** 후발행인데 아직 증빙이 없는 줄 */
  function latePending(x) { var rows = ((x && x.data) || {}).payees || []; return lateRows(x).filter(function (i) { return !((rows[i].files || []).length); }); }
  /** 증빙 추가 가능: 후발행 줄이 있는 진행 중·완료 문서 + 기안자·재무·최고관리자 */
  function lateCan(x, c) {
    if (!x || x.source === 'sample' || x.source === 'legacy' || (x.status !== 'progress' && x.status !== 'done') || !lateRows(x).length) return false;
    return x.author === c.email || has(c.user, 'admin') || has(c.user, 'finance');
  }
  /**
   * 후발행 증빙 추가 {docId, row, files:[upload 결과·드라이브 링크], note}. 기존 첨부는 그대로 두고 뒤에 붙이기만 한다(삭제 API 없음).
   * 본문 첨부 + 그 지급처 줄 첨부 + 댓글('[후발행 증빙 첨부] …') + 처리 이력에 남고, 완료 문서면 보관 PDF를 다시 만든다.
   */
  function lateAttach(d, c) {
    var x = doc(d.docId);
    if (!lateCan(x, c)) throw err_('forbidden', '후발행 지급처가 있는 진행 중·완료 문서에 기안자·재무·최고관리자만 증빙을 추가할 수 있어요');
    var data = x.data || {}, rows = data.payees || [], i = Number(d.row);
    if (!(i >= 0 && i < rows.length) || !rows[i] || !rows[i].later) throw err_('invalid', '후발행으로 표시한 지급처를 골라 주세요');
    var add = Out.checkFiles((d.files || []).filter(function (q) { return q && (q.fileId || q.url); }), c, null);
    var have = {}; (x.files || []).forEach(function (q) { have[q.fileId || q.url] = 1; });
    add = add.filter(function (q) { return !have[q.fileId || q.url]; });
    if (!add.length) throw err_('invalid', '추가할 파일이나 링크를 넣어 주세요');
    var files = (x.files || []).concat(add);
    if (files.length > 40) throw err_('invalid', '첨부는 문서당 40개까지예요');
    var r = rows[i], t = nowIso_(), names = add.map(function (q) { return q.name; });
    r.files = (r.files || []).concat(names);
    if (!r.lateDone) r.lateDone = { at: t, by: c.email, byName: c.user.name };
    data.payees = rows;
    Db.update('Docs', x, { files: files, data: data, updatedAt: t });
    var note = String(d.note || '').trim().slice(0, 500), who = '지급처 ' + (i + 1) + ' ' + String(r.payee || '');
    log(x.docId, c.email, '후발행 첨부', who + ' · ' + names.join(', ') + (note ? ' · ' + note : ''));
    Db.insert('Comments', { docId: x.docId, at: t, author: c.email, authorName: c.user.name, text: '[후발행 증빙 첨부] ' + who + ' · ' + names.join(', ') + (note ? '\n' + note : '') });
    var y = doc(x.docId), st = steps(y.docId);
    if (y.status === 'done') {
      try { Db.update('Docs', y, { pdfFileId: Out.pdf(y, st, form(y.formId)) }); } catch (e) { log(x.docId, 'system', 'PDF 다시 저장 실패', String(e && e.message || e)); }
    }
    // 알림: 기안자 + 재무(잠금 단계) + 지금 결재 차례인 사람. 올린 본인 제외
    try {
      var left = latePending(y).length, tell = {};
      tell[y.author] = 1;
      st.forEach(function (s) { if (s.locked === 'Y' || s.status === 'pending') tell[s.approver] = 1; });
      delete tell[c.email];
      var extra = '후발행 증빙 첨부 (' + c.user.name + ')\n- ' + who + ' · ' + names.join(', ') + (note ? '\n메모: ' + note : '') + '\n' + (left ? '아직 증빙 없는 후발행 지급처 ' + left + '곳' : '후발행 증빙 모두 첨부됨');
      Object.keys(tell).forEach(function (e) { if (String(e).indexOf('@') > 0) Out.notify(e, y, '후발행 증빙 첨부', extra); });
    } catch (e) { console.error('lateAttach notify', e); }
    return getDoc(x.docId, c);
  }
  /** 알림 날(상신 후 며칠째): Config lateRemindDays 기본 '3,7'. 마지막 날 뒤로는 lateRemindEvery(기본 7)일마다, lateRemindMax(기본 60)일까지 */
  function lateDays_() {
    var a = String(Db.cfg('lateRemindDays', '3,7')).split(/[,\s]+/).map(Number).filter(function (n) { return n > 0; }).sort(function (p, q) { return p - q; });
    return a.length ? a : [3, 7];
  }
  /**
   * 매일(평일) daily()에서: 후발행 증빙이 아직 없는 문서의 기안자에게 플로우 오토봇으로 '후발행 증빙을 첨부해 주세요' 알림.
   * 날마다 한 번만, 같은 알림 날은 한 번만(data.lateRemind에 기록). 끄기: Config lateRemindOn=off. opts.dry = 보내지 않고 대상만
   */
  function lateRemind(now, opts) {
    opts = opts || {};
    if (String(Db.cfg('lateRemindOn', 'on')) === 'off' && !opts.force) return null;
    now = now || new Date();
    if (Number(Utilities.formatDate(now, 'Asia/Seoul', 'u')) > 5 && !opts.force) return null; // 주말 쉼 (월요일에 밀린 알림 한 번)
    var days = lateDays_(), every = Number(Db.cfg('lateRemindEvery', 7)) || 0, maxD = Number(Db.cfg('lateRemindMax', 60)) || 60;
    var last = days[days.length - 1], today = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd'), url0 = prop_('APP_URL') || '', out = [];
    Db.rows('Docs').forEach(function (x) {
      if ((x.status !== 'progress' && x.status !== 'done') || x.source === 'sample' || x.source === 'legacy' || !x.submittedAt) return;
      var pend = latePending(x); if (!pend.length) return;
      var sub = Utilities.formatDate(new Date(x.submittedAt), 'Asia/Seoul', 'yyyy-MM-dd');
      var age = Math.round((new Date(today + 'T00:00:00Z').getTime() - new Date(sub + 'T00:00:00Z').getTime()) / 86400000);
      if (age > maxD) return;
      var due = 0; days.forEach(function (n) { if (n <= age) due = n; });
      if (every > 0 && age > last) due = last + Math.floor((age - last) / every) * every;
      var data = x.data || {}, sent = Array.isArray(data.lateRemind) ? data.lateRemind.map(Number) : [];
      if (!due || sent.indexOf(due) >= 0) return;
      var u = Db.one('Users', 'email', x.author);
      if (!u || u.status !== 'active') return;
      var rows = data.payees || [];
      var lines = pend.map(function (i) { var r = rows[i] || {}, amt = num(r.amount), cur = String(r.cur || ''); return '- ' + String(r.payee || ('지급처 ' + (i + 1))) + (amt === '' ? '' : ' · ' + (cur && cur !== '원화' ? cur + ' ' + Number(amt).toLocaleString('en-US') : Number(amt).toLocaleString('ko-KR') + '원')) + (r.evidence ? ' · ' + r.evidence : ''); }).join('\n');
      var title = '후발행 증빙 첨부 요청 · ' + x.title;
      var text = (x.docNo || '') + ' ' + x.title + '\n상신 ' + age + '일째 · 증빙(세금계산서 등)이 아직 없는 후발행 지급처 ' + pend.length + '곳\n' + lines +
        '\n\n' + (age >= last ? '일주일이 지났어요. ' : '') + '후발행 내용을 첨부파일로 넣어 주세요. 문서를 열어 \'후발행 증빙\' 칸의 [파일]·[사진]·[링크] 또는 댓글 옆 [증빙 첨부]로 올리면 돼요 (기존 첨부는 지워지지 않아요).';
      var url = url0 + '#/doc/' + x.docId, res = { ok: false, info: 'dry' }, ch = 'flow';
      if (!opts.dry) {
        if (String(Db.cfg('notifyMute', '')) === '1') { ch = 'mute'; res = { ok: true, info: '알림 일시 중지 중' }; }
        else if (Notify.flowReachable(x.author)) { try { res = Notify.flowSend(u, title, text, url); } catch (e) { res = { ok: false, info: e && e.message }; } }
        else { ch = 'send'; Notify.send(x.author, title, text, url, { event: '후발행 알림', skipPrefs: true }); res = { ok: true, info: '플로우 미연결 → 메일' }; }
        if (ch !== 'send') try { Db.insert('NotifyLog', { at: nowIso_(), to: x.author, channel: ch, event: '후발행 알림', ok: res.ok ? 'Y' : 'N', info: String(res.info || '').slice(0, 200) }); } catch (e) { /* 로그 실패 무시 */ }
        data.lateRemind = sent.concat([due]);
        Db.update('Docs', x, { data: data });
        log(x.docId, 'system', '후발행 알림', '상신 ' + age + '일째 · ' + u.name + '에게 오토봇 알림 · 남은 ' + pend.length + '곳' + (res.ok ? '' : ' (실패: ' + res.info + ')'));
      }
      out.push({ docNo: x.docNo, title: x.title, author: u.name, age: age, due: due, pending: pend.length, ok: res.ok, info: res.info });
    });
    return out;
  }
  /** 관리자: 지금 후발행 알림 돌리기 {dry} (미리보기는 dry=true) */
  function lateRun(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 실행할 수 있습니다');
    return { sent: lateRemind(new Date(), { dry: d.dry !== false && d.dry !== 'false', force: true }) };
  }

  // ---------- 예시 문서 (테스트 오픈용. 마이라이브 실제 문서를 정리해 라오 부서별로 올려 둔 견본) ----------
  /** 최고관리자: d.docs = [{ formId, title, teamId, data, steps:[{label,name}], at }]. 완료 문서로 들어가며 결재·알림·시트·대시보드 집계에 영향 없음 */
  function sampleLoad(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var list = (d.docs || []).slice(0, 60), added = 0, seq = {};
    Db.rows('Docs').forEach(function (x) { if (x.source === 'sample' && x.docNo) { var k = x.docNo.replace(/-\d+$/, ''); seq[k] = Math.max(seq[k] || 0, Number(x.docNo.split('-').pop()) || 0); } });
    list.forEach(function (s) {
      var f = Db.one('Forms', 'formId', s.formId), tm = Org.teamById(s.teamId);
      if (!f || !tm || tm.orgId !== 'LAO') return;
      var data = s.data && typeof s.data === 'object' ? s.data : {};
      var key = '예시-' + (tm.code || tm.teamId), n = (seq[key] = (seq[key] || 0) + 1);
      var at = /^\d{4}-\d{2}-\d{2}/.test(String(s.at || '')) ? new Date(String(s.at).slice(0, 10) + 'T09:00:00+09:00').toISOString() : nowIso_();
      var id = newId('S');
      Db.insert('Docs', { docId: id, docNo: key + '-' + ('0' + n).slice(-2), formId: f.formId, formName: f.name, kind: f.kind, company: tm.company || '라오', team: tm.team, title: String(s.title || '').slice(0, 200),
        author: 'sample', authorName: '예시 문서', amount: f.amountField ? num(data[f.amountField]) : '', category: String(data.category || ''), status: 'done', curSeq: '', data: data, files: [], cc: [], refs: [], line: [],
        pdfFileId: '', createdAt: at, submittedAt: at, doneAt: at, updatedAt: at, source: 'sample', legacyNo: '', legacyId: '', orgId: 'LAO', teamId: tm.teamId, visibility: 'org', shareWith: [] });
      Db.insertMany('Steps', (s.steps || []).slice(0, 8).map(function (r, i) {
        return { docId: id, seq: i + 1, label: String(r.label || '승인').slice(0, 10), mode: 'AND', approver: 'sample', approverName: String(r.name || '').slice(0, 30), status: 'approved', locked: '', actedAt: at, comment: '', pendingAt: '' };
      }));
      log(id, 'system', '예시 문서', '마이라이브 실제 문서를 정리한 견본입니다 (개인정보는 가렸습니다)');
      added++;
    });
    return { added: added };
  }
  // ---------- 마이라이브에서 복사한 문서 ----------
  /** 이미 복사한 마이라이브 문서번호·idx 찾기 (중복 방지용, 읽기만) */
  function legacyCheck(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var nos = {}, ids = {};
    (d.items || []).forEach(function (s) { if (s.no) nos[String(s.no)] = 1; if (s.idx) ids[String(s.idx)] = 1; });
    var found = [];
    Db.rows('Docs').forEach(function (x) { if (x.status !== 'deleted' && x.source === 'legacy' && (nos[x.legacyNo] || ids[String(x.legacyId)])) found.push({ no: x.legacyNo, idx: x.legacyId, docNo: x.docNo }); });
    return { found: found };
  }
  /** 최고관리자: 마이라이브 문서를 '(복사)' 표시로 가져온다 (내용은 복사한 당시 그대로).
   *  같은 마이라이브 idx가 이미 있으면 내용은 두고 상태(진행·완료·반려)와 결재 표시만 마이라이브에 맞춘다.
   *  결재·알림·통계에는 영향이 없는 이전 기록(source=legacy). 완료가 되면 비용 시트(Cost)에 기록 대상이 된다.
   *  d.docs = [{ idx, no, formId, title, teamId, authorName, data, steps:[{label,name,status}], files, at, status:'done'|'progress'|'rejected'|'withdrawn' }] */
  var LEG_ST = { done: 'done', progress: 'progress', rejected: 'rejected', withdrawn: 'withdrawn' };
  var LEG_STEP = { approved: 'approved', pending: 'wait', wait: 'wait', rejected: 'rejected' };
  function legacyImport(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var byIdx = {}, haveNo = {};
    Db.rows('Docs').forEach(function (x) { if (x.status !== 'deleted' && x.source === 'legacy') { byIdx[String(x.legacyId)] = x; haveNo[x.legacyNo] = x; } });
    var added = 0, updated = 0, skipped = [], done = [];
    (d.docs || []).slice(0, 200).forEach(function (s) {
      var idx = String(s.idx || ''), no = String(s.no || ''), st = LEG_ST[s.status] || 'done';
      if (!idx || !no) { skipped.push({ no: no, why: '번호 없음' }); return; }
      var ex = byIdx[idx] || haveNo[no];
      var stepRows = (s.steps || []).slice(0, 10).map(function (r, i) { return { seq: i + 1, label: String(r.label || '승인').slice(0, 10), approverName: String(r.name || '').slice(0, 30), status: LEG_STEP[r.status] || 'approved' }; });
      if (ex) {
        var old = steps(ex.docId), chg = ex.status !== st;
        stepRows.forEach(function (r) { var o = old.filter(function (x) { return x.seq === r.seq; })[0]; if (o && o.status !== r.status) { Db.update('Steps', o, { status: r.status, actedAt: r.status === 'approved' ? nowIso_() : o.actedAt }); chg = true; } });
        if (ex.status !== st) {
          Db.update('Docs', ex, { status: st, doneAt: st === 'done' ? nowIso_() : '', updatedAt: nowIso_() });
          log(ex.docId, 'system', '상태 맞춤', '마이라이브 기준 ' + ({ done: '완료', progress: '진행', rejected: '반려', withdrawn: '회수' })[st]);
          if (st === 'done') done.push(ex.docId);
        }
        if (chg) updated++; else skipped.push({ no: no, why: '변경 없음' });
        return;
      }
      var f = Db.one('Forms', 'formId', s.formId), tm = Org.teamById(s.teamId);
      if (!f || !tm || tm.orgId !== 'LAO') { skipped.push({ no: no, why: '서식·부서 확인 필요' }); return; }
      var data = s.data && typeof s.data === 'object' ? s.data : {};
      var at = /^\d{4}-\d{2}-\d{2}/.test(String(s.at || '')) ? new Date(String(s.at).slice(0, 10) + 'T09:00:00+09:00').toISOString() : nowIso_();
      var id = newId('L'), title = String(s.title || '').replace(/^\(복사\)\s*/, '');
      Db.insert('Docs', { docId: id, docNo: no + ' (복사)', formId: f.formId, formName: f.name, kind: f.kind, company: tm.company || '라오', team: tm.team, title: ('(복사) ' + title).slice(0, 200),
        author: 'legacy', authorName: String(s.authorName || '').slice(0, 30), amount: f.amountField ? num(data[f.amountField]) : '', category: String(data.category || ''), status: st, curSeq: '', data: data,
        files: (s.files || []).slice(0, 20).map(function (x) { return { kind: 'link', url: String(x.url || '').slice(0, 300), name: String(x.name || '').slice(0, 120) }; }), cc: [], refs: [], line: [], pdfFileId: '',
        createdAt: at, submittedAt: at, doneAt: st === 'done' ? at : '', updatedAt: nowIso_(), source: 'legacy', legacyNo: no, legacyId: idx, orgId: 'LAO', teamId: tm.teamId, visibility: '', shareWith: [] });
      Db.insertMany('Steps', stepRows.map(function (r) {
        return { docId: id, seq: r.seq, label: r.label, mode: 'AND', approver: 'legacy', approverName: r.approverName, status: r.status, locked: '', actedAt: r.status === 'approved' ? at : '', comment: '', pendingAt: '' };
      }));
      log(id, 'system', '복사', '마이라이브 ' + no + ' 문서를 복사했습니다 (복사 당시 내용 그대로, 상태는 마이라이브 기준으로 맞춤)');
      byIdx[idx] = { docId: id }; haveNo[no] = byIdx[idx]; added++;
      if (st === 'done') done.push(id);
    });
    var cost = null;
    try { if (done.length || d.costAll) cost = Cost.sync({ dry: Cost.mode() !== 'on' }); } catch (e) { cost = { error: String(e && e.message || e) }; }
    return { added: added, updated: updated, skipped: skipped, cost: cost };
  }
  /** 최고관리자: 복사한 문서 모두 숨기기 */
  function legacyClear(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var n = 0;
    Db.rows('Docs').forEach(function (x) { if (x.source === 'legacy' && x.status !== 'deleted') { Db.update('Docs', x, { status: 'deleted', updatedAt: nowIso_() }); n++; } });
    return { removed: n };
  }
  /** 최고관리자: 예시 문서 모두 지우기 (숨김 처리) */
  function sampleClear(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var n = 0;
    Db.rows('Docs').forEach(function (x) { if (x.source === 'sample' && x.status !== 'deleted') { Db.update('Docs', x, { status: 'deleted', updatedAt: nowIso_() }); n++; } });
    return { removed: n };
  }

  function withdraw(d, c) {
    var x = doc(d.docId);
    if (x.author !== c.email) throw err_('forbidden', '기안자만 회수할 수 있습니다');
    if (x.status !== 'progress') throw err_('closed', '진행중 문서만 회수할 수 있습니다');
    var st = steps(x.docId);
    var acted = st.filter(function (r) { return r.status === 'approved' && r.approver !== x.author && r.approver !== 'sample'; });
    st.forEach(function (r) { if (OPEN[r.status]) Db.update('Steps', r, { status: 'canceled' }); });
    Db.update('Docs', x, { status: 'withdrawn', updatedAt: nowIso_(), curSeq: '' });
    log(x.docId, c.email, '회수', acted.length ? '승인한 ' + acted.map(function (r) { return r.approverName; }).join(', ') + ' 이후 회수' : '');
    Ship.onEvent(x, 'withdraw');
    acted.forEach(function (r) { Out.notify(r.approver, x, '기안자 회수'); });
    return getDoc(x.docId, c);
  }

  /** 진행 중 결재자 추가 (플렉스와 같이 추가만 가능, 삭제·교체 불가) */
  function addApprover(d, c) {
    var x = doc(d.docId);
    if (x.status !== 'progress') throw err_('closed', '진행중 문서만 가능합니다');
    if (x.author !== c.email && !has(c.user, 'admin')) throw err_('forbidden', '기안자나 관리자만 추가할 수 있습니다');
    var p = activePeople(c)[d.email];
    if (!p) throw err_('invalid', '사용자를 찾을 수 없습니다');
    if (x.formId === 'SHP') throw err_('invalid', '출고요청서는 결재선이 자동이라 결재자를 추가할 수 없습니다');
    var st = steps(x.docId), cur = Number(x.curSeq);
    var max = apprMax(x, st); // v0.36 사후 협조 앞에 넣음
    var seq = d.at === 'end' ? max + 1 : cur + 1;
    st.forEach(function (r) { if (r.seq >= seq) Db.update('Steps', r, { seq: r.seq + 1 }); });
    Db.insert('Steps', { docId: x.docId, seq: seq, label: String(d.label || '승인').slice(0, 10), mode: 'AND', approver: p.email, approverName: p.name, status: 'wait', locked: '', actedAt: '', comment: '', pendingAt: '' });
    log(x.docId, c.email, '결재자 추가', p.name + ' (' + (d.label || '승인') + ')');
    return getDoc(x.docId, c);
  }

  function comment(d, c) {
    var x = doc(d.docId), st = steps(x.docId);
    if (!canView(x, st, c)) throw err_('forbidden', '열람 권한이 없습니다');
    var text = String(d.text || '').trim().slice(0, 2000);
    if (!text) throw err_('invalid', '내용을 입력해 주세요');
    // v0.30 결재 차례인 사람 지정 → v0.33 인명부(사용 중인 사람) 누구나 지정 (d.to = 이메일 목록, 한 번에 10명까지)
    // 지정한 사람에게 플로우 오토봇으로 바로 알림. 결재 차례인 사람이면 '결재 요청 댓글', 아니면 '전자결재 댓글'.
    var cur = mentionable(x, st, c), ppl = activePeople(c), to = [];
    (Array.isArray(d.to) ? d.to : []).forEach(function (e) {
      e = String(e || '').trim();
      if (!e || to.indexOf(e) >= 0) return;
      if (e === c.email) throw err_('invalid', '본인은 지정할 수 없어요');
      if (!ppl[e]) throw err_('invalid', '인명부에 없는 사람은 지정할 수 없어요 (퇴사·승인 대기 등)');
      to.push(e);
    });
    if (to.length > 10) throw err_('invalid', '한 번에 10명까지 지정할 수 있어요');
    var stepOf = function (e) { return cur.filter(function (r) { return r.approver === e; })[0]; };
    var nameOf = function (e) { var r = stepOf(e); return (r && r.approverName) || (ppl[e] && ppl[e].name) || e; };
    // 문서를 못 보는 사람을 지정하면 그 사람에게 이 문서 열람 공유(u:이메일)를 더한다 → 알림의 '바로 열기'로 바로 열림
    var granted = to.filter(function (e) { return !canView(x, st, { email: e, user: ppl[e] }); });
    if (granted.length) {
      var sw = x.shareWith; if (typeof sw === 'string') { try { sw = JSON.parse(sw || '[]'); } catch (er) { sw = []; } }
      sw = Array.isArray(sw) ? sw.slice() : [];
      granted.forEach(function (e) { if (sw.indexOf('u:' + e) < 0) sw.push('u:' + e); });
      Db.update('Docs', x, { shareWith: sw, updatedAt: nowIso_() });
      log(x.docId, c.email, '열람 추가 (댓글 지정)', granted.map(nameOf).join(', '));
    }
    var saved = to.length ? to.map(function (e) { return '@' + nameOf(e); }).join(' ') + ' ' + text : text;
    Db.insert('Comments', { docId: x.docId, at: nowIso_(), author: c.email, authorName: c.user.name, text: saved });
    var who = {}; who[x.author] = 1; st.forEach(function (r) { who[r.approver] = 1; });
    delete who[c.email]; to.forEach(function (e) { delete who[e]; }); // 지정한 사람은 아래 오토봇 알림 하나만
    Object.keys(who).forEach(function (e) { Out.notify(e, x, '새 댓글 (' + c.user.name + '): ' + saved.slice(0, 80)); });
    var sent = to.map(function (e) { var m = mentionSend(e, x, stepOf(e), c, text, { name: nameOf(e), granted: granted.indexOf(e) >= 0, steps: st }); if (granted.indexOf(e) >= 0) m.granted = true; return m; });
    if (sent.length) log(x.docId, c.email, '댓글 지정 알림', sent.map(function (m) { return m.name + (m.via === 'flow' ? '(오토봇)' : m.via === 'mail' ? '(메일)' : '(' + m.info + ')'); }).join(', '));
    var g = getDoc(x.docId, c);
    if (sent.length) g.mentioned = sent;
    return g;
  }
  /** 지금 결재 차례(pending)인 사람 (본인 제외). v0.33부터 지정은 인명부 누구나, 이 목록은 '결재 요청 댓글' 문구·화면 빠른 선택용 */
  function mentionable(x, st, c) {
    if (x.status !== 'progress') return [];
    return st.filter(function (r) { return r.status === 'pending' && r.approver !== c.email && String(r.approver || '').indexOf('@') > 0; });
  }
  var DOC_ST = { progress: '결재 중', done: '결재 완료', rejected: '반려', withdrawn: '회수' };
  function mentionSend(e, x, r, c, text, o) {
    o = o || {};
    var name = (r && r.approverName) || o.name || e, ev = '댓글 지정';
    var url = (prop_('APP_URL') || '') + '#/doc/' + x.docId;
    var head = [(x.formName || '') + ' · 기안자 ' + (x.authorName || '') + (x.amount ? ' · ' + Number(x.amount).toLocaleString('ko-KR') + '원' : '')];
    var title, body;
    if (r) { // 지금 결재 차례인 사람
      var age = Math.floor((Date.now() - new Date(r.pendingAt || x.submittedAt || Date.now()).getTime()) / 86400000);
      title = '[결재 요청 댓글] ' + c.user.name + ' → ' + name;
      body = [name + '님, 결재 차례인 문서에 ' + c.user.name + '님이 댓글을 남겼어요.', '',
        '문서: ' + (x.docNo || '') + ' ' + x.title].concat(head, [
        '내 차례: ' + (r.label || '결재') + ' · ' + (age > 0 ? age + '일째 결재 안 함' : '오늘부터'), '',
        '댓글: ' + text, '',
        '문서를 열어 승인·반려하거나 댓글로 답해 주세요.']).join('\n');
    } else { // v0.33 결재선 밖 사람 (인명부 누구나)
      var now = (o.steps || []).filter(function (s) { return s.status === 'pending'; }).map(function (s) { return (s.approverName || s.approver) + '(' + (s.label || '결재') + ')'; });
      var stx = (DOC_ST[x.status] || x.status || '') + (x.status === 'progress' && now.length ? ' · 지금 차례: ' + now.join(', ') : '');
      title = '[전자결재 댓글] ' + c.user.name + ' → ' + name;
      body = [name + '님, ' + c.user.name + '님이 전자결재 문서 댓글에서 ' + name + '님을 지정했어요.', '',
        '문서: ' + (x.docNo || '') + ' ' + x.title].concat(head, [
        '상태: ' + stx].concat(o.granted ? ['(이 댓글로 문서 열람 권한이 추가됐어요)'] : [], ['',
        '댓글: ' + text, '',
        '문서를 열어 확인하고 댓글로 답해 주세요.'])).join('\n');
    }
    return mentionDeliver(e, name, ev, title, body, url);
  }
  /** v0.38 지정 알림 보내기 (문서 댓글·개선 요청 댓글 공용): 플로우 오토봇 → 못 보내면 메일 */
  function mentionDeliver(e, name, ev, title, body, url) {
    var nlog = function (ch, ok, info) { try { Db.insert('NotifyLog', { at: nowIso_(), to: e, channel: ch, event: ev, ok: ok ? 'Y' : 'N', info: String(info || '').slice(0, 200) }); } catch (er) { /* 무시 */ } };
    if (String(Db.cfg('notifyMute', '')) === '1') { nlog('mute', true, '알림 일시 중지 중'); return { email: e, name: name, ok: false, via: 'mute', info: '알림 일시 중지' }; }
    var info = '';
    try {
      var mu = Db.one('Users', 'email', e); // flowId가 없으면 이메일로 받는 사람 지정 (플로우 계정 이메일 = 회사 메일)
      if (prop_('FLOW_API_KEY') && prop_('FLOW_BOT_ID') && mu && mu.status === 'active') {
        var res = Notify.flowSend(mu, title, body, url);
        nlog('flow', res.ok, res.info);
        if (res.ok) return { email: e, name: name, ok: true, via: 'flow' };
        info = res.info;
      } else info = '플로우 미연결';
    } catch (er) { info = er && er.message; nlog('flow', false, info); }
    // 플로우로 못 보내면 메일(라이브는 구글챗)로 대신 보냄. 개인 설정과 상관없이.
    try { Notify.send(e, title, body, url, { skipPrefs: true, event: ev }); return { email: e, name: name, ok: true, via: 'mail', info: info }; }
    catch (er2) { return { email: e, name: name, ok: false, via: 'fail', info: er2 && er2.message }; }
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
    var patch = { name: name, formId: d.formId || '', steps: st, cc: cc, updatedAt: nowIso_(), shared: d.shared ? 'Y' : '' };
    if (d.lineId) {
      var l = Db.one('MyLines', 'lineId', d.lineId);
      if (!l || (l.owner !== c.email && !has(c.user, 'admin'))) throw err_('forbidden', '내 결재선만 수정할 수 있습니다');
      return Db.strip(Db.update('MyLines', l, patch));
    }
    var nl = { lineId: newId('L'), owner: c.email, order: Date.now() };
    Object.keys(patch).forEach(function (k) { nl[k] = patch[k]; });
    Db.insert('MyLines', nl);
    return nl;
  }
  function lineDelete(d, c) {
    var l = Db.one('MyLines', 'lineId', d.lineId);
    if (!l || (l.owner !== c.email && !has(c.user, 'admin'))) throw err_('forbidden', '내 결재선만 삭제할 수 있습니다');
    Db.update('MyLines', l, { owner: '', name: '(삭제) ' + l.name, updatedAt: nowIso_() });
    return true;
  }

  /** 공유 설정 변경: 공개 범위 + 추가 공유 대상 (기안자·최고관리자·대표) */
  function shareSet(d, c) {
    var x = doc(d.docId);
    if (x.status === 'draft') throw err_('invalid', '상신 후에 바꿀 수 있습니다. 임시저장 문서는 작성 화면에서 설정해 주세요');
    if (!Org.seesAll(c.user)) throw err_('forbidden', '공개 범위는 최고관리자·인사팀·재무팀만 바꿀 수 있습니다');
    var vis = Org.VIS[d.visibility] ? d.visibility : (x.visibility || Org.defaultVisibility(x.orgId, x.teamId));
    var sw = Org.cleanShare(d.shareWith || [], c);
    Db.update('Docs', x, { visibility: vis, shareWith: sw, updatedAt: nowIso_() });
    log(x.docId, c.email, '공유 설정', Org.VIS[vis] + (sw.length ? ' + ' + sw.map(function (k) { return Org.shareLabel(k).name; }).join(', ') : ''));
    return getDoc(x.docId, c);
  }

  /** 최고관리자: 몇 가지 설정값 바꾸기 (허용된 키만) */
  var CFG_KEYS = { coopPosition: /^(after|inline)$/, shipMode: /^(one|seq)$/, expFixedLine: /^(on|off)$/, financeLine: /^([^@\s,]+@[^@\s,]+)(,\s*[^@\s,]+@[^@\s,]+)*$|^$/, financePosition: /^(first|beforeLast|last)$/, finalApprover: /^[^@\s]+@[^@\s]+$/, costMode: /^(off|preview|on)$/, costFrom: /^\d{4}-\d{2}-\d{2}$/, appVersion: /^[\w.]{1,20}$/, b2bApprovers: /^[^<>"]{0,300}$/, hospOn: /^(on|off)$/, hospSheetId: /^[\w-]{20,80}$|^$/, hospTimes: /^\d{2}:\d{2}(,\s*\d{2}:\d{2})*$/, hospLine: /^[^<>"]{0,300}$/, inbLine: /^[^<"]{0,300}$/ }; // v0.26 hosp* = 라이브치과 병원 출고 자동 상신(Hosp.gs) // b2bApprovers = 공동구매 발주 결재자(이름·이메일 쉼표, 비면 오미리,장재권)
  function cfgSet(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var k = String(d.key || ''), v = String(d.value == null ? '' : d.value).trim();
    if (!CFG_KEYS[k] || !CFG_KEYS[k].test(v)) throw err_('invalid', '바꿀 수 없는 설정이거나 값이 맞지 않습니다');
    Db.setCfg(k, v);
    return { key: k, value: Db.cfg(k, '') };
  }
  /** 최고관리자: 드롭다운 목록 일괄 넣기 {lists:{ 'payee@T1': [[값, 횟수], ...], acct: [...] }, replace: true면 그 목록의 기존 학습값 횟수를 덮음} */
  function optionsImport(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var lists = d.lists || {}, t = nowIso_(), add = [], upd = 0;
    var have = {}; Db.rows('Options').forEach(function (o) { have[o.list + '\u0001' + o.value] = o; });
    Object.keys(lists).forEach(function (list) {
      (lists[list] || []).forEach(function (p) {
        var v = String(p[0] || '').trim().slice(0, 40), u = Number(p[1] || 0); if (!v) return;
        var o = have[list + '\u0001' + v];
        if (u < 0) { if (o && o !== 1) { Db.update('Options', o, { active: 'N', updatedAt: t }); upd++; } return; }
        if (o) { if (d.replace || Number(o.uses || 0) < u) { Db.update('Options', o, { uses: u, active: 'Y', builtin: 'Y', updatedAt: t }); upd++; } }
        else { add.push({ list: list, value: v, uses: u, builtin: 'Y', active: 'Y', updatedAt: t }); have[list + '\u0001' + v] = 1; }
      });
    });
    if (add.length) Db.insertMany('Options', add);
    return { added: add.length, updated: upd };
  }
  /** 최고관리자: 예전 기본값('사업장 전체')이 그대로 저장된 문서를 '기본 따름'(빈칸)으로 되돌린다. 예시 문서는 제외. dry=true면 세기만 */
  function visReset(d, c) {
    if (!has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var from = String(d.from || 'org'), n = 0, list = [];
    Db.rows('Docs').forEach(function (x) {
      if (x.source === 'sample' || x.status === 'deleted' || x.orgId === 'GUEST' || x.visibility !== from) return;
      var sw0 = x.shareWith; if (typeof sw0 === 'string') { try { sw0 = JSON.parse(sw0 || '[]'); } catch (e) { sw0 = []; } }
      if (sw0 && sw0.length) return; // 따로 공유 대상을 지정한 문서는 그대로
      n++; list.push(x.docNo);
      if (!d.dry) { Db.update('Docs', x, { visibility: '', updatedAt: nowIso_() }); log(x.docId, c.email, '공유 설정', '공개 범위를 부서 기본으로 (일괄 조정)'); }
    });
    return { count: n, docs: list, dry: !!d.dry };
  }

  // ---------- 규칙·매뉴얼 ----------
  var GUIDE_FIELDS = ['title', 'formId', 'expType', 'summary', 'body', 'checklist', 'template', 'titleFormat', 'evidence', 'calc', 'order', 'active'];
  function canEditGuide(u) { return has(u, 'admin') || has(u, 'finance') || has(u, 'editor'); }
  function guides(c) {
    var list = Db.rows('Guides').filter(function (g) { return truthy_(g.active); })
      .sort(function (a, b) { return a.order - b.order; }).map(Db.strip);
    var logs = Db.rows('GuideLog').slice(-30).reverse().map(function (l) { var o = Db.strip(l); delete o.prev; return o; });
    return { list: list, logs: logs, canEdit: canEditGuide(c.user) };
  }
  function guideSave(d, c) {
    if (!canEditGuide(c.user)) throw err_('forbidden', '규칙은 관리자·재무만 고칠 수 있습니다');
    var note = String(d.note || '').trim().slice(0, 300);
    if (!note) throw err_('invalid', '무엇이 바뀌었는지 한 줄 적어 주세요');
    var patch = {};
    GUIDE_FIELDS.forEach(function (k) { if (k in d) patch[k] = k === 'checklist' ? (d.checklist || []).map(String).filter(String).slice(0, 20) : d[k]; });
    if (patch.title != null && !String(patch.title).trim()) throw err_('invalid', '제목을 입력해 주세요');
    var t = nowIso_(), g = d.guideId ? Db.one('Guides', 'guideId', d.guideId) : null, prev = null;
    if (g) {
      prev = {}; GUIDE_FIELDS.forEach(function (k) { prev[k] = g[k]; });
      patch.version = Number(g.version || 1) + 1; patch.updatedAt = t; patch.updatedBy = c.user.name; patch.note = note;
      Db.update('Guides', g, patch);
    } else {
      g = { guideId: newId('G'), active: 'Y', order: 99, version: 1, updatedAt: t, updatedBy: c.user.name, note: note };
      Object.keys(patch).forEach(function (k) { g[k] = patch[k]; });
      Db.insert('Guides', g);
    }
    Db.insert('GuideLog', { guideId: g.guideId, version: g.version || 1, at: t, by: c.email, byName: c.user.name, note: note, prev: prev || {} });
    if (d.reqId) reflectRequest(d.reqId, g.guideId, note, c);
    return guides(c);
  }

  // ---------- 개선 요청 (전자결재 리뉴얼) ----------
  // 상태: 접수 → 검토중 → 반영예정 → 반영완료 (보류·반려·취하는 마감). 모든 변경은 RequestLog에 남는다.
  var REQ_STATUS = ['접수', '검토중', '반영예정', '반영완료', '보류', '반려', '취하'];
  var REQ_OPEN = { '접수': 1, '검토중': 1, '반영예정': 1 };
  function reqSpace(c) { return isGuest(c.user) ? 'guest' : 'company'; }
  function canManageReq(c) { return !isGuest(c.user) && canEditGuide(c.user); }
  function reqDoc(id, c) {
    var r = Db.one('Requests', 'reqId', id);
    if (!r || r.space !== reqSpace(c)) throw err_('no_doc', '요청을 찾을 수 없습니다');
    return r;
  }
  function reqLog(id, c, action, from, to, note) {
    Db.insert('RequestLog', { reqId: id, at: nowIso_(), by: c.email || 'system', byName: c.user ? c.user.name : '시스템', action: action, from: from || '', to: to || '', note: String(note || '').slice(0, 1000) });
  }
  function requestSummary(c) {
    var sp = reqSpace(c), open = 0, mine = 0, rel = [];
    Db.rows('Requests').forEach(function (r) {
      if (r.space !== sp) return;
      if (REQ_OPEN[r.status]) { open++; if (r.requester === c.email) mine++; }
      if (r.status === '반영완료' && r.resolvedAt) rel.push(r);
    });
    rel.sort(function (a, b) { return String(b.resolvedAt) > String(a.resolvedAt) ? 1 : -1; });
    var last = rel[0];
    return { open: open, mine: mine, last: last ? { reqId: last.reqId, title: last.title, release: last.release, at: last.resolvedAt } : null };
  }
  function requests(d, c) {
    var sp = reqSpace(c);
    var list = Db.rows('Requests').filter(function (r) { return r.space === sp; })
      .sort(function (a, b) { return String(b.updatedAt) > String(a.updatedAt) ? 1 : -1; }).slice(0, 400)
      .map(function (r) { var o = Db.strip(r); delete o.body; return o; });
    return { items: list, canManage: canManageReq(c), statuses: REQ_STATUS, summary: requestSummary(c) };
  }
  function reqGet(d, c) {
    var r = reqDoc(d.reqId, c);
    return {
      req: Db.strip(r), logs: Db.find('RequestLog', 'reqId', r.reqId).map(Db.strip),
      canManage: canManageReq(c), canEdit: r.requester === c.email && r.status === '접수',
      canWithdraw: r.requester === c.email && !!REQ_OPEN[r.status] && r.status !== '반영예정'
    };
  }
  function reqSave(d, c) {
    var title = String(d.title || '').trim().slice(0, 120), body = String(d.body || '').trim().slice(0, 4000);
    if (!title) throw err_('invalid', '제목을 입력해 주세요');
    if (!body) throw err_('invalid', '어떤 점이 불편한지 내용을 적어 주세요');
    var f = { title: title, body: body, type: String(d.type || '개선'), area: String(d.area || '기타'), priority: String(d.priority || '보통'), updatedAt: nowIso_() };
    if (d.reqId) {
      var r = reqDoc(d.reqId, c);
      if (r.requester !== c.email || r.status !== '접수') throw err_('forbidden', '접수 상태의 내 요청만 고칠 수 있습니다');
      var changed = ['title', 'type', 'area', 'priority', 'body'].filter(function (k) { return String(r[k]) !== String(f[k]); });
      Db.update('Requests', r, f);
      reqLog(r.reqId, c, '수정', '', '', '바뀐 항목: ' + (changed.join(', ') || '없음'));
      return reqGet({ reqId: r.reqId }, c);
    }
    var n = Number(Db.cfg('reqSeq', 0)) + 1; Db.setCfg('reqSeq', n, '개선 요청 일련번호 (자동)');
    var nr = { reqId: newId('Q'), no: 'R-' + ('00' + n).slice(-3), status: '접수', requester: c.email, requesterName: c.user.name, space: reqSpace(c), assignee: '', release: '', response: '', guideId: '', createdAt: nowIso_(), resolvedAt: '' };
    Object.keys(f).forEach(function (k) { nr[k] = f[k]; });
    Db.insert('Requests', nr);
    reqLog(nr.reqId, c, '등록', '', '접수', '');
    if (!isGuest(c.user)) Db.rows('Users').filter(function (u) { return u.status === 'active' && canEditGuide(u) && !isGuest(u); }).forEach(function (m) {
      if (m.email !== c.email) Notify.send(m.email, '새 개선 요청 ' + nr.no + ': ' + nr.title, c.user.name + '님이 개선 요청을 올렸습니다.\n' + nr.title, (prop_('APP_URL') || '') + '#/req/' + nr.reqId, { event: '새 개선 요청' });
    });
    return reqGet({ reqId: nr.reqId }, c);
  }
  // v0.38 개선 요청 댓글: 알릴 사람 지정(같은 공간 사용 중인 사람, 한 번에 10명) → 플로우 오토봇 (못 보내면 메일)
  function reqTo(list, c) {
    var ppl = activePeople(c), to = [];
    (Array.isArray(list) ? list : []).forEach(function (e) {
      e = String(e || '').trim();
      if (!e || to.indexOf(e) >= 0) return;
      if (e === c.email) throw err_('invalid', '본인은 지정할 수 없어요');
      if (!ppl[e]) throw err_('invalid', '인명부에 없는 사람은 지정할 수 없어요 (퇴사·승인 대기 등)');
      to.push(e);
    });
    if (to.length > 10) throw err_('invalid', '한 번에 10명까지 지정할 수 있어요');
    return to;
  }
  function reqMention(e, r, c, text, o) {
    o = o || {};
    var name = o.name || e, ev = o.done ? '개선완료 공유' : '개선 요청 댓글';
    var url = (prop_('APP_URL') || '') + '#/req/' + r.reqId;
    var title = '[' + (o.done ? '개선 완료' : '개선 요청 댓글') + ' ' + (r.no || '') + '] ' + c.user.name + ' → ' + name;
    var st = (r.status || '') + (r.status === '반영완료' && r.release ? ' (버전 ' + r.release + ')' : '');
    var lead = !o.done ? name + '님, ' + c.user.name + '님이 개선 요청 댓글에서 ' + name + '님을 지정했어요.'
      : (e === r.requester && o.flip ? name + '님, 올려 주신 개선 요청이 반영 완료됐어요. ' + c.user.name + '님이 반영 내용을 공유했어요.'
        : name + '님, ' + c.user.name + '님이 개선 요청의 ' + (o.flip ? '반영 완료' : '업데이트') + ' 내용을 공유했어요.');
    var body = [lead, '', '요청: ' + (r.no || '') + ' ' + (r.title || ''), '요청자: ' + (r.requesterName || '') + (r.assignee ? ' · 담당 ' + r.assignee : ''), '상태: ' + st, '',
      (o.done ? '업데이트 내용: ' : '댓글: ') + text, '',
      o.done ? '확인해 보고 더 필요한 점이 있으면 요청 화면에 댓글로 남겨 주세요.' : '요청 화면을 열어 확인하고 댓글로 답해 주세요.'].join('\n');
    return mentionDeliver(e, name, ev, title, body, url);
  }
  /** 상태 변경(관리자·재무) / 댓글(누구나) / 취하(요청자) */
  function reqAct(d, c) {
    var r = reqDoc(d.reqId, c), note = String(d.note || '').trim().slice(0, 1000), t = nowIso_();
    if (d.op === 'comment') {
      if (!note) throw err_('invalid', '내용을 입력해 주세요');
      // v0.38 d.to = 알릴 사람(이메일 목록), d.done = '개선완료로 공유'(관리자·재무): 아직 반영완료가 아니면 반영완료로 바꾸고 댓글이 반영 내용이 됨
      var to = reqTo(d.to, c), done = d.done === true || d.done === 'true' || d.done === 1;
      if (done && !canManageReq(c)) throw err_('forbidden', '개선완료 공유는 관리자·재무만 할 수 있습니다');
      var ppl = activePeople(c), nm = function (e) { return (ppl[e] && ppl[e].name) || e; };
      var prev = r.status, flip = done && prev !== '반영완료', patch = { updatedAt: t };
      if (flip) { patch.status = '반영완료'; patch.release = String(d.release || r.release || Db.cfg('appVersion', '0.5.0')).slice(0, 20); patch.response = note; patch.resolvedAt = t; }
      var saved = (to.length ? to.map(function (e) { return '@' + nm(e); }).join(' ') + ' ' : '') + note;
      reqLog(r.reqId, c, done ? '개선완료 공유' : '댓글', flip ? prev : '', flip ? '반영완료' : '', saved + (flip ? ' (' + patch.release + ')' : ''));
      Db.update('Requests', r, patch);
      var rr = Db.one('Requests', 'reqId', r.reqId) || r;
      var sent = to.map(function (e) { return reqMention(e, rr, c, note, { done: done, flip: flip, name: nm(e) }); });
      if (flip && to.indexOf(rr.requester) < 0) { try { Notify.reqResult(rr, '반영완료', note, rr.release, c); } catch (er) { console.error('reqResult', er); } } // 요청자를 안 골랐으면 예전처럼 결과 알림
      var gq = reqGet({ reqId: r.reqId }, c);
      if (sent.length) gq.mentioned = sent;
      return gq;
    }
    if (d.op === 'withdraw') {
      if (r.requester !== c.email || !REQ_OPEN[r.status] || r.status === '반영예정') throw err_('forbidden', '취하할 수 없는 상태입니다');
      reqLog(r.reqId, c, '상태 변경', r.status, '취하', note);
      Db.update('Requests', r, { status: '취하', updatedAt: t });
      return reqGet({ reqId: r.reqId }, c);
    }
    if (!canManageReq(c)) throw err_('forbidden', '상태는 관리자·재무만 바꿀 수 있습니다');
    var to = String(d.to || r.status);
    if (REQ_STATUS.indexOf(to) < 0) throw err_('invalid', '잘못된 상태입니다');
    if ((to === '보류' || to === '반려') && !note) throw err_('invalid', '사유를 적어 주세요');
    var patch = { updatedAt: t };
    if (d.assignee != null) patch.assignee = String(d.assignee).slice(0, 30);
    if (to === '반영완료') {
      patch.release = String(d.release || Db.cfg('appVersion', '0.5.0')).slice(0, 20);
      if (!note) throw err_('invalid', '무엇을 반영했는지 한 줄 적어 주세요');
      patch.response = note;
      patch.resolvedAt = t;
    } else if (note && d.op === 'status') patch.response = note;
    if (to !== '반영완료') patch.resolvedAt = '';
    if (to !== r.status) { patch.status = to; reqLog(r.reqId, c, '상태 변경', r.status, to, note + (patch.release ? ' (' + patch.release + ')' : '')); }
    else reqLog(r.reqId, c, '메모', '', '', note || '담당자 변경');
    var prevStatus = r.status;
    Db.update('Requests', r, patch);
    if (to !== prevStatus || patch.assignee) {
      var rq = Db.one('Users', 'email', r.requester);
      if (to !== prevStatus) { try { Notify.reqResult(r, to, note, patch.release, c); } catch (e) { console.error('reqResult', e); } } // 결과(반영완료·반려·보류)는 플로우로 요청자에게
      if (rq && rq.email !== c.email && to !== prevStatus && !({ '반영완료': 1, '반려': 1, '보류': 1 })[to]) Notify.send(rq.email, '개선 요청 ' + r.no + ' → ' + to, r.title + '\n상태: ' + to + (note ? '\n' + note : ''), (prop_('APP_URL') || '') + '#/req/' + r.reqId, { event: '개선 요청 상태' });
    }
    return reqGet({ reqId: r.reqId }, c);
  }
  /** 규칙·매뉴얼을 고칠 때 관련 요청을 고르면 자동으로 '반영완료' */
  function reflectRequest(reqId, guideId, note, c) {
    var r = Db.one('Requests', 'reqId', reqId);
    if (!r || r.space !== 'company' || r.status === '반영완료') return;
    var t = nowIso_(), rel = Db.cfg('appVersion', '0.5.0');
    reqLog(r.reqId, c, '상태 변경', r.status, '반영완료', '규칙·매뉴얼 수정으로 반영: ' + note + ' (' + rel + ')');
    Db.update('Requests', r, { status: '반영완료', release: rel, response: note, guideId: guideId, resolvedAt: t, updatedAt: t });
    try { Notify.reqResult(r, '반영완료', note, rel, c); } catch (e) { console.error('reqResult', e); }
  }

  // ---------- 매일 트리거: 리마인드, 자동 승인 ----------
  function daily() {
    var dow = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'u'));
    if (dow > 5) return; // 주말 제외
    var remindDays = Number(Db.cfg('remindDays', 2)), autoDays = Number(Db.cfg('autoApproveDays', 0));
    var DAY = 86400000, now = Date.now(), docs = {}, digest = {};
    Db.rows('Docs').forEach(function (x) { if (x.status === 'progress' && x.source !== 'legacy') docs[x.docId] = x; });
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
      Notify.send(to, '결재 대기 ' + digest[to].length + '건 (결재 안 함)', digest[to].map(function (it) { return '· ' + it.x.docNo + ' ' + it.x.title + ' (' + it.x.authorName + ', ' + it.days + '일째)'; }).join('\n'), url + '#/box/todo', { event: '리마인드' });
    });
    try { if (typeof Usr !== 'undefined') Usr.remind(new Date()); } catch (e) { console.error('usr remind', e); } // v0.41 미국법인 입금 기한 지남 알림
    try { lateRemind(new Date()); } catch (e) { console.error('lateRemind', e); } // v0.29 후발행 증빙 첨부 알림 (오토봇)
  }

  return {
    publicUser: publicUser, register: register, registerGuest: registerGuest, isGuest: isGuest, guides: guides, guideSave: guideSave, requests: requests, reqGet: reqGet, reqSave: reqSave, reqAct: reqAct, optionLists: optionLists, boot: boot, list: list, getDoc: getDoc, save: save, submit: submit, act: act,
    lateAttach: lateAttach, lateRemind: lateRemind, lateRun: lateRun, latePending: latePending,
    bulkApprove: bulkApprove, finLastFix: finLastFix, payMark: payMark, payReopen: payReopen, shipFinanceClean: shipFinanceClean, isFinance: isFinance, shipExcluded: shipExcluded, shipLineSet: shipLineSet, skipPerson: skipPerson, shipGuideSync: shipGuideSync, onLeave: onLeave, leaveSync: leaveSync, onJoin: onJoin, onTeamOut: onTeamOut, joinSync: joinSync, slots: slots, slotMembers: slotMembers, docEdit: docEdit, sampleLoad: sampleLoad, sampleClear: sampleClear, legacyCheck: legacyCheck, legacyImport: legacyImport, legacyClear: legacyClear, withdraw: withdraw, addApprover: addApprover, comment: comment, remove: remove,
    lineSave: lineSave, lineDelete: lineDelete, shareSet: shareSet, visReset: visReset, optionsImport: optionsImport, cfgSet: cfgSet, daily: daily,
    _has: has, financeUsers: financeUsers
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
  /** 첨부 저장 위치: Config attachFolderId(전자결재용 첨부파일 폴더)가 있으면 그 안의 부서별 폴더, 없으면 기존 _첨부 */
  function attachDir(c) {
    var tm = c.user && c.user.teamId ? Org.teamById(c.user.teamId) : null;
    if (tm && tm.driveId) { // 부서 공유 드라이브가 있으면 거기에 (최상위 폴더 = 드라이브 ID)
      try { return sub(DriveApp.getFolderById(tm.driveId), ym()); } catch (e) { /* 접근 불가 → 아래 기본 위치 */ }
    }
    var id = Db.cfg('attachFolderId', '');
    if (id) {
      try { return sub(sub(DriveApp.getFolderById(id), safeName((c.user && c.user.team) || '게스트')), ym()); } catch (e) { /* 폴더 접근 불가 → 기본 위치 */ }
    }
    return sub(sub(root(), '_첨부'), ym());
  }
  /** 구글 드라이브·문서 링크만 허용 */
  var LINK_HOSTS = ['drive.google.com', 'docs.google.com', 'sheets.google.com', 'slides.google.com', 'forms.google.com', 'script.google.com']; // script.google.com = 사내 웹앱(입고 등록 품번 확인 화면 등)
  function cleanLink(f) {
    var url = String(f.url || '').trim();
    var m = /^https:\/\/([a-z0-9.-]+)\/[^\s]*$/i.exec(url);
    if (!m || LINK_HOSTS.indexOf(m[1].toLowerCase()) < 0) throw err_('invalid', '구글 드라이브 링크(drive.google.com, docs.google.com)만 첨부할 수 있습니다');
    var name = String(f.name || '').trim().slice(0, 120) || '드라이브 링크';
    return { kind: 'link', url: url.slice(0, 500), name: name };
  }
  function sub(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
  function safeName(s) { return String(s || 'file').replace(/[\\/:*?"<>|#\r\n]/g, '_').slice(0, 120); }
  function ym() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM'); }

  function upload(d, c) {
    var bytes = Utilities.base64Decode(String(d.base64 || ''));
    if (!bytes.length) throw err_('invalid', '빈 파일입니다');
    if (bytes.length > MAX) throw err_('too_large', '파일은 15MB 이하만 올릴 수 있습니다');
    var name = safeName(d.name);
    var f = attachDir(c).createFile(Utilities.newBlob(bytes, d.mime || 'application/octet-stream', name));
    f.setDescription('owner:' + c.email);
    return { fileId: f.getId(), name: name, size: bytes.length, mime: d.mime || '' };
  }

  /** 문서에 붙일 파일 확인: 이미 붙어 있던 파일이거나, 본인이 올린 파일만 허용 */
  function checkFiles(files, c, prev) {
    var had = {};
    ((prev && prev.files) || []).forEach(function (f) { had[f.fileId] = f; });
    return files.slice(0, 20).map(function (f) {
      if (f.kind === 'link' || (!f.fileId && f.url)) return cleanLink(f);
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
    // v0.40 입고 확인: 창고가 올린 거래명세서 사진(드라이브 링크)을 본문에서 바로 보이게. 입고 문서의 링크 첨부에 그 파일 ID가 있을 때만
    if (!ok && g.doc.formId === 'INB') ok = /^[\w-]{20,}$/.test(String(d.fileId || '')) && (g.doc.files || []).some(function (f) { return f.kind === 'link' && String(f.url || '').indexOf('/d/' + d.fileId + '/') >= 0; });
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
      if (!fieldShown_(fd, data)) return '';
      if (fd.type === 'wdacct' && (data.payees || []).some(function (r) { return r && r.wd; })) return ''; // v0.14.1 출금계좌는 지급처 줄에
      var v = data[fd.key];
      if (fd.type === 'table' || fd.type === 'payees') {
        var cols = fd.columns || [];
        var cell = function (r, cl) { var t = r[cl.key]; if (Array.isArray(t)) t = t.join(', '); if (cl.key === 'files' && r.later) t = t ? t + ' (후발행)' : '후발행 · 첨부 대기'; if (cl.key === 'amount' && t !== '' && !isNaN(Number(t))) t = Number(t).toLocaleString('ko-KR') + (r.cur && r.cur !== '원화' ? ' ' + r.cur : '원'); return t; };
        var body = (v || []).map(function (r) { return '<tr>' + cols.map(function (cl) { return '<td>' + esc_(cell(r, cl)) + '</td>'; }).join('') + '</tr>'; }).join('');
        return '<tr><th>' + esc_(fieldLabel_(fd, data)) + '</th><td><table class="in"><tr>' + cols.map(function (cl) { return '<th>' + esc_(cl.label) + '</th>'; }).join('') + '</tr>' + body + '</table></td></tr>';
      }
      return '<tr><th>' + esc_(fieldLabel_(fd, data)) + '</th><td style="white-space:pre-wrap">' + esc_(fmt(fd, v)) + '</td></tr>';
    }).join('');
  }
  // 저장된 UTC ISO 시각 → 한국 시간 'yyyy-MM-dd HH:mm' (v0.18.3, 예전엔 UTC 날짜만 잘라 시간이 없었음)
  function kdt(s) {
    if (!s) return '';
    var t = s instanceof Date ? s : new Date(String(s));
    return isNaN(t.getTime()) ? String(s).slice(0, 16) : Utilities.formatDate(t, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  }
  function pdf(d, st, form) {
    var line = st.map(function (r) {
      return '<td><div class="lb">' + esc_(r.label) + (truthy_(r.locked) ? ' (고정)' : '') + '</div><div class="nm">' + esc_(r.approverName) + '</div><div class="ss">' +
        esc_(STEP_TXT[r.status] || r.status) + '<br>' + esc_(kdt(r.actedAt)) + '</div></td>';
    }).join('');
    var comments = st.filter(function (r) { return r.comment; }).map(function (r) { return '<li>' + esc_(r.approverName) + ': ' + esc_(r.comment) + '</li>'; }).join('');
    var html = '<html><head><meta charset="utf-8"><style>body{font-family:sans-serif;font-size:11px;color:#111}h1{font-size:18px;margin:0 0 4px}' +
      '.meta{color:#555;margin-bottom:10px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px;vertical-align:top;text-align:left}' +
      'th{background:#f2f4f7;width:22%}.line td{text-align:center;width:auto}.lb{font-size:10px;color:#555}.nm{font-weight:bold;margin:3px 0}.ss{font-size:10px}' +
      'table.in th{width:auto}</style></head><body>' +
      '<h1>' + esc_(form.name || d.formName) + '</h1><div class="meta">문서번호 ' + esc_(d.docNo) + ' · 기안자 ' + esc_(d.authorName) + ' (' + esc_(d.team) + ') · 상신 ' +
      esc_(kdt(d.submittedAt)) + ' · 완료 ' + esc_(kdt(d.doneAt)) + '</div>' +
      '<table class="line"><tr>' + line + '</tr></table><br><table><tr><th>제목</th><td>' + esc_(d.title) + '</td></tr>' + fieldsHtml(form, d.data || {}) +
      '<tr><th>첨부</th><td>' + (d.files || []).map(function (f) { return esc_(f.name); }).join('<br>') + '</td></tr></table>' +
      (comments ? '<p><b>결재 의견</b></p><ul>' + comments + '</ul>' : '') + '</body></html>';
    var blob = Utilities.newBlob(html, 'text/html', 'doc.html').getAs('application/pdf').setName(safeName(d.docNo + '_' + d.title) + '.pdf');
    var folder = sub(sub(root(), d.company || '라브'), kdt(d.submittedAt || nowIso_()).slice(0, 7));
    return folder.createFile(blob).getId();
  }

  // ---------- 메일 ----------
  function mail(to, subject, html) {
    if (String(Db.cfg('notifyMute', '')) === '1') return false;
    if (String(Db.cfg('mailOff', '')) === '1' && Notify.flowReachable(to)) return false; // 메일 알림 끔: 플로우로 받는 사람은 메일 안 보냄 (플로우 계정이 없는 사람만 메일)
    try { MailApp.sendEmail({ to: to, subject: '[라브 전자결재] ' + subject, htmlBody: html, name: '라브 전자결재' }); }
    catch (e) { console.error('mail fail', to, e); return false; }
    return true;
  }
  /** 문서 관련 알림: 메일 + 사업장 메신저(플로우/구글챗). 자세한 규칙은 Notify.gs */
  function notify(to, d, what, extra) { // extra = 본문 끝에 붙일 줄 (v0.24.2 업체별 이체 내역 등)
    if (d.formId === 'SHP' && Engine.shipExcluded(to)) return; // 출고요청서는 재무팀·인사팀에 알리지 않음
    var url = (prop_('APP_URL') || '') + '#/doc/' + d.docId;
    var text = (d.docNo || '') + ' ' + d.title + '\n' + d.formName + ' · 기안자 ' + d.authorName + (d.amount ? ' · ' + Number(d.amount).toLocaleString('ko-KR') + '원' : '') + (extra ? '\n\n' + extra : '');
    Notify.send(to, what + ' - ' + d.title, text, url, { event: what });
  }

  return { upload: upload, checkFiles: checkFiles, file: file, pdf: pdf, mail: mail, notify: notify };
})();

// ===== Guides.gs =====
/**
 * 규칙·매뉴얼 첫 내용 (설치할 때 한 번만 Guides 탭에 들어간다).
 * 이후 수정은 화면의 '규칙·매뉴얼'에서 하고, 고칠 때마다 GuideLog 탭에 이력이 남는다.
 * 근거: 마이라이브 라브 지출결의서 2025-11-25 ~ 2026-12-02 중 공동구매·인플루언서 172건과 반려·메모.
 * 본문 표기: '## 제목', '- 항목', '**굵게**'
 */
var SEED_GUIDES = [
  {
    guideId: 'G-COMMON', title: '지출결의서 공통 규칙', formId: 'EXP', expType: '',
    summary: '모든 지출결의서에 해당. 결재선, 지급일, 자주 반려되는 이유.',
    body: [
      '## 업체 vs 개인, 이것부터 구분',
      '- **업체** = 사업자등록증이 있음(개인사업자 포함). 세금계산서(간이과세자는 현금영수증)를 받고 VAT 포함 금액을 줌.',
      '- **개인** = 사업자가 없음(프리랜서). 사업소득 3.3%를 떼고 줌. 신분증·통장사본 필요.',
      '- 헷갈리면 사업자등록증 유무로 판단. 개인으로 올렸다가 사업자로 확인돼 다시 올린 사례가 있음.',
      '## 결재선',
      '- 재무 협조({재무담당})는 자동으로 붙음.',
      '- **개인(3.3%) 건은 인사팀 담당({인사담당})을 첫 결재자로**: 사업소득 신고를 인사팀이 함.',
      '- 그 다음 팀장, 마지막 최정우 원장님.',
      '## 지급일',
      '- 개인(3.3%) 건: **매월 5일·20일** 지급. 귀속월 기준이라 마감이 지나면 다음 회차로 넘어감. (예: 12월 귀속 → 12/20 또는 1/5)',
      '- 마감일은 인사팀 사업소득 시트 기입 기준. 늦으면 반려되거나 지급일이 밀림.',
      '## 자주 반려되는 이유 (실제 사례)',
      '- 지급 마감이 지남 (11/5 마감 지나 반려, 12월 귀속 건 반려)',
      '- 사업자가 있는데 개인으로 올림, 또는 그 반대',
      '- 정산내역(엑셀) 빠짐',
      '- 같은 건 중복 상신',
      '## 공통 주의',
      '- 예금주가 본인·업체명과 다르면 메모에 이유 (예: 배우자 명의, 사업자명 변경)',
      '- 주민등록번호는 본문에 쓰지 말고 신분증 사본으로 첨부',
      '- 관리시트 링크를 메모에 넣기',
      '- 출금 계좌: 하나은행 라브(재무팀 지정 계좌)'
    ].join('\n'),
    checklist: ['업체/개인 구분 확인 (사업자등록증 유무)', '개인이면 인사팀 담당({인사담당})을 첫 결재자로', '같은 건을 이미 올리지 않았는지 확인'],
    template: '', titleFormat: '', evidence: '', calc: ''
  },
  {
    guideId: 'G-GB-BIZ', title: '공동구매 정산 - 업체', formId: 'EXP', expType: '공동구매 정산 - 업체',
    summary: '공구 셀러가 사업자(개인사업자 포함)라 세금계산서를 받는 경우. 공구 정산의 대부분(1년 60건).',
    body: [
      '## 제목',
      '- {월}월 {셀러명} 공동구매 정산-{제품} ({공구기간}) / {업체명} / {금액}원',
      '## 증빙·첨부',
      '- 증빙방식: **전자세금계산서** (간이과세자는 현금영수증)',
      '- 필수 첨부: **정산내역 엑셀**(공구 기간, 판매 수량, 수수료), 세금계산서 또는 발행내역 캡처',
      '- 처음 거래하는 업체: 사업자등록증, 통장사본 추가',
      '## 결재선',
      '- 기안자 → 국내 영업팀장 → 최정우 원장님 (+ 재무 협조 자동)',
      '## 반려·확인 사례',
      '- 세금계산서만 붙이고 정산내역 엑셀을 빠뜨려 반려 → 엑셀 추가 후 통과',
      '- 사업자명이 바뀌어 통장 이름이 다를 때는 메모로 동일 사업자임을 설명'
    ].join('\n'),
    checklist: ['셀러가 사업자인지 확인 (사업자등록증)', '정산내역 엑셀 첨부', '세금계산서 첨부, 금액 = 정산내역 합계', '예금주 = 사업자명 (다르면 메모)', '제목에 공구 기간 표기', '메모에 관리시트 링크'],
    template: [
      '1. 결제분류 : 지급수수료 (공동구매 판매 수수료)',
      '2. 업체명 : {업체명} (셀러 {셀러명})',
      '3. 공구 기간 : {시작일} ~ {종료일} / 제품 : {제품}',
      '4. 결제금액 : {금액}원 (VAT 포함) - 정산내역 합계와 동일',
      '5. 결제방식 : 계좌이체',
      '6. 입금 : {은행} / 예금주 {예금주}',
      '7. 출금 : 하나은행 라브(재무)',
      '8. 증빙 : 전자세금계산서, 정산내역 엑셀',
      '9. 메모 : 관리시트 링크 {링크}'
    ].join('\n'),
    titleFormat: '{월}월 {셀러명} 공동구매 정산-{제품} ({기간}) / {업체명} / {금액}원',
    evidence: '전자세금계산서', calc: ''
  },
  {
    guideId: 'G-GB-IND', title: '공동구매 정산 - 개인', formId: 'EXP', expType: '공동구매 정산 - 개인',
    summary: '사업자가 없는 개인 셀러(프리랜서)에게 판매 수수료를 줄 때. 사업소득 3.3% 원천징수.',
    body: [
      '## 제목',
      '- {월}월 {셀러명} 공동구매 정산-{제품} ({기간}) / 개인 / 세전 {금액}원',
      '## 금액',
      '- 금액 칸에는 **세전** 금액. 본문에 소득세·지방소득세·세후 실지급액을 같이 적기.',
      '- 소득세 = 세전 × 3% (10원 미만 버림), 지방소득세 = 소득세 × 10% (10원 미만 버림)',
      '- 예: 세전 43,200원 → 소득세 1,290 + 지방소득세 120 → 실지급 41,790원 (재무 사업소득 시트와 같은 방식)',
      '## 증빙·첨부',
      '- 증빙방식: **기타** (세금계산서 아님. 실제로 7건 중 2건이 전자세금계산서로 잘못 선택됨)',
      '- 필수 첨부: 신분증 사본, 통장사본, 정산내역 엑셀',
      '## 결재선·지급일',
      '- 기안자 → **{인사담당}(인사팀 담당)** → 팀장/실장 → 최정우 원장님 (+ 재무 협조 자동)',
      '- 지급일 매월 5일·20일. 사업소득 시트 기입이 늦으면 다음 회차로 밀림'
    ].join('\n'),
    checklist: ['사업자등록증이 정말 없는지 확인 (있으면 업체 유형)', '신분증·통장사본·정산내역 첨부', '예금주 = 본인', '세전 금액 입력, 세후는 아래 계산기로 확인', '지급일(5일·20일) 마감 확인', '주민번호를 본문에 쓰지 않음'],
    template: [
      '1. 결제분류 : 지급수수료 (공동구매 판매 수수료, 사업소득)',
      '2. 받는 사람 : 개인(프리랜서) {이름} / 셀러 {셀러명}',
      '3. 공구 기간 : {시작일} ~ {종료일} / 제품 : {제품}',
      '4. 결제금액 : 세전 {세전}원 / 소득세 {소득세}원 / 지방소득세 {지방세}원 / 실지급 {세후}원',
      '5. 결제방식 : 계좌이체 (지급일 {5일 또는 20일})',
      '6. 입금 : {은행} / 예금주 {이름}',
      '7. 출금 : 하나은행 라브(재무)',
      '8. 증빙 : 신분증 사본, 통장사본, 정산내역 (3.3% 사업소득 신고)',
      '9. 메모 : 관리시트 링크 {링크}'
    ].join('\n'),
    titleFormat: '{월}월 {셀러명} 공동구매 정산-{제품} ({기간}) / 개인 / 세전 {금액}원',
    evidence: '기타', calc: 'withholding33'
  },
  {
    guideId: 'G-INF-IND', title: '인플루언서 - 개인', formId: 'EXP', expType: '인플루언서 - 개인',
    summary: '사업자 없는 인플루언서의 협찬·원고료·모델료. 반려가 가장 많은 유형(1년 38건 중 6건).',
    body: [
      '## 제목',
      "- 한 명: 인플루언서 '{이름}' 영상 협찬 대금 (세전 {금액}원 / 세후 {금액}원)",
      '- 여러 명: 인플루언서 영상 협찬 대금 ({N}명 / 세전 합계 {금액}원 / 세후 합계 {금액}원)',
      '## 금액',
      '- 금액 칸에는 **세전 합계**. 본문에 사람별 세전·세후와 합계를 적고, 사람별 합계 = 총액인지 확인.',
      '- 3.3% 계산은 공동구매 개인과 같음 (아래 계산기 사용)',
      '## 증빙·첨부',
      '- 증빙방식: **기타**',
      '- 필수 첨부: 사람별 신분증 사본, 통장사본',
      '- 서류가 덜 온 사람은 빼고 따로 올리기',
      '## 결재선·지급일',
      '- 기안자 → **{인사담당}(인사팀 담당)** → 최정우 원장님 (+ 재무 협조 자동)',
      '- 지급일 매월 5일·20일, 귀속월 기준. **반려 사유 1위가 지급 마감**',
      '## 반려 사례',
      '- 11/5 지급 마감 지나 반려',
      '- 12월 귀속 건을 12/5 지급으로 올려 반려 (12/20 또는 1/5 가능)',
      '- 사업자 있는 인플루언서를 개인으로 올려 반려 → 업체 유형으로 세금계산서 받아 다시 올림',
      '- 같은 묶음을 두 번 올려 중복결재로 반려'
    ].join('\n'),
    checklist: ['사업자등록증이 없는지 확인 (있으면 업체 유형)', '지급일 마감 확인 (5일·20일, 귀속월)', '사람별 신분증·통장사본 첨부', '사람별 세후 합계 = 총액', '예금주가 본인이 아니면 관계·사유 메모', '같은 사람·같은 건 중복 상신 아님'],
    template: [
      "1. 결제분류 : 광고선전비 (인플루언서 협찬, 사업소득)",
      '2. 받는 사람 : 개인(프리랜서) {N}명',
      '3. 콘텐츠 : {채널·계정} / 제품 {제품} / 업로드 {날짜·링크}',
      '4. 결제금액 : 세전 합계 {세전}원 / 소득세 {소득세}원 / 지방소득세 {지방세}원 / 세후 합계 {세후}원',
      '5. 결제방식 : 계좌이체 (지급일 {5일 또는 20일})',
      '6. 사람별 입금 : [1] {이름} ({계정}) 세전 {금액} / 세후 {금액} / {은행} 예금주 {이름}',
      '7. 출금 : 하나은행 라브(재무)',
      '8. 증빙 : 신분증 사본, 통장사본 (3.3% 사업소득 신고)',
      '9. 메모 : 관리시트 링크 {링크}'
    ].join('\n'),
    titleFormat: "인플루언서 '{이름}' 영상 협찬 대금 (세전 {금액}원 / 세후 {금액}원)",
    evidence: '기타', calc: 'withholding33'
  },
  {
    guideId: 'G-INF-BIZ', title: '인플루언서 - 업체', formId: 'EXP', expType: '인플루언서 - 업체',
    summary: '대행사·MCN·체험단·영상제작사, 또는 사업자 있는 인플루언서. 세금계산서를 받음.',
    body: [
      '## 제목',
      '- {업체명} {캠페인명} 협찬 대금 ({건수}건 / {금액}원, VAT 포함)',
      '## 금액',
      '- 금액 칸에는 VAT 포함 총액. 본문에 공급가액 + 세액 = 총액',
      '- 선금·잔금으로 나눠 주면 제목과 본문에 회차 표기 (예: 1차 선금 50%)',
      '## 증빙·첨부',
      '- 증빙방식: **전자세금계산서**. 발행 전이면 메모에 "발행 요청, 받으면 추가 첨부"',
      '- 필수 첨부: 견적서 또는 계약서, 세금계산서',
      '- 처음 거래: 사업자등록증, 통장사본',
      '## 결재선',
      '- 기안자 → 마케팅팀장 → 최정우 원장님 (+ 재무 협조 자동)',
      '## 본문에 꼭 넣을 것',
      '- 캠페인 목적, 제품별 건수, 2차 활용 조건(기간·매체), 업로드 링크 또는 성과',
      '- 원장님이 "어떤 콘텐츠였고 결과는?"을 물은 사례가 있음 → 결과를 미리 적기'
    ].join('\n'),
    checklist: ['견적서 또는 계약서 첨부', '세금계산서 첨부 (발행 전이면 메모)', '공급가액 + 세액 = 총액', '2차 활용 조건 적기', '선금·잔금이면 회차 표기', '업로드 링크·성과 적기'],
    template: [
      '1. 결제분류 : 광고선전비 (인플루언서 협찬)',
      '2. 업체명 : {업체명} (사업자등록번호 {번호})',
      '3. 캠페인 : {캠페인명} / 제품별 건수 {제품 N건}',
      '4. 결제금액 : 공급가액 {공급가}원 + 세액 {세액}원 = {총액}원 ({선금/잔금 회차})',
      '5. 결제방식 : 계좌이체',
      '6. 입금 : {은행} / 예금주 {업체명}',
      '7. 출금 : 하나은행 라브(재무)',
      '8. 증빙 : 전자세금계산서, 견적서·계약서',
      '9. 메모 : 2차 활용 {조건} / 업로드·성과 {링크} / 관리시트 {링크}'
    ].join('\n'),
    titleFormat: '{업체명} {캠페인명} 협찬 대금 ({건수}건 / {금액}원, VAT 포함)',
    evidence: '전자세금계산서', calc: ''
  }
];

/**
 * 드롭다운 시작 선택지 = [값, 시작 가중치]. 가중치는 마이라이브 라브 2026년 지결 1,212건·출고 283건에서 센 사용 횟수.
 * 화면에서는 많이 쓴 순서로 보이고, 사용할수록 숫자가 올라가 순서가 바뀐다. DB 시트 Options 탭에서 active=N 으로 숨길 수 있다.
 */
var SEED_OPTIONS = {
  acct: [['지급수수료', 184], ['광고선전비', 179], ['복리후생비', 138], ['운반비', 67], ['소모품비', 44], ['재료비', 29], ['잔고조정', 22], ['세금과공과', 16], ['대여금', 15],
    ['직원급여·사업소득·퇴직연금', 10], ['임차료', 9], ['지식재산권', 7], ['유지보수비', 7], ['미지급금', 6], ['예수금', 6]],
  payee: [['쿠팡', 46], ['강트럭', 40], ['우아한형제들(배민)', 25], ['Meta Platforms Ireland', 20], ['푸디스퀘어', 18], ['SY기획', 11], ['한울엠에스아이', 11], ['브림트러스', 11],
    ['카페24', 10], ['케어랩스', 10], ['CGETC, INC', 10], ['에이도스', 9], ['픽코라', 8], ['위펀', 8], ['위비아', 8], ['앤마들린', 8], ['내일마케팅', 7], ['미조', 7],
    ['덴탈타임마케팅', 7], ['콘텐츠랩코리아', 7], ['링크프라이스', 6], ['대호프린팅', 6], ['젤리픽', 6], ['플레이디', 6], ['예스톤', 5], ['프리랜서(개인)', 18]],
  payMethod: [['계좌이체', 484], ['법인카드 - 롯데', 72], ['법인카드 - 하나', 48], ['법인카드 - 김포 신용카드', 46], ['법인카드 - 신한', 28], ['법인카드 - 기업', 10]],
  bank: [['국민은행', 74], ['기업은행', 65], ['신한은행', 39], ['하나은행', 39], ['농협은행', 31], ['카카오뱅크', 26], ['우리은행', 22], ['SC제일은행', 4], ['iM뱅크', 3], ['토스뱅크', 3]],
  product: [['전동칫솔', 133], ['전동칫솔 교체 헤드', 80], ['칫솔', 60], ['치약', 60], ['미백치약 (퓨어다이아)', 64], ['치아미백제', 61], ['농축가글', 47], ['불소도포제', 41],
    ['유아개구기 (실리콘)', 58], ['구강스프레이', 21], ['구강세정기', 16], ['구강세정기 노즐', 10], ['오라젯', 15], ['치실', 12], ['퓨어브레스 구강유산균', 17], ['혀클리너', 8],
    ['어린이세트', 5], ['끝장세트', 10]]
};

/** 개선 요청 시작 목록: 이번 리뉴얼에서 나온 요청 (반영된 것은 반영완료로 표시) */
var SEED_REQUESTS = [
  { title: '입력 칸을 드롭다운 위주로 (마이라이브 많이 쓴 순)', type: '개선', area: '지출결의서', priority: '높음', status: '반영완료', release: 'v0.5.0',
    body: '클릭만으로 입력되게 결제분류·지급처·결제방식·입금은행·품목을 드롭다운으로. 선택지는 마이라이브에서 가장 많이 쓴 순서로.',
    response: '결제분류·지급처·결제방식·은행·품목 드롭다운 추가. 목록에 없는 값은 직접 입력하고 3번 이상 쓰이면 목록에 자동 추가. 결재자 선택 창에는 자주 쓰는 사람을 위에 표시.' },
  { title: '전자결재 개선 요청 게시판과 변경 이력', type: '신규 기능', area: '전체', priority: '높음', status: '반영완료', release: 'v0.5.0',
    body: '개정·수정 요청을 접수하고 검토→반영까지 상태와 이력이 남도록.',
    response: '개선 요청 게시판 추가: 접수→검토중→반영예정→반영완료(보류·반려·취하). 상태 변경·댓글이 모두 이력에 남고 반영된 요청은 업데이트 내역에 버전별로 표시.' },
  { title: '증빙(영수증) 먼저 쓰고 지출결의서에 불러오기', type: '신규 기능', area: '지출결의서', priority: '보통', status: '검토중', assignee: '이재명',
    body: 'flex처럼 증빙을 먼저 등록하고 결의서에서 선택하면 표가 자동으로 채워지고, 같은 증빙으로 두 번 청구하지 못하게.', response: '' },
  { title: '용도별 계정과목 연결과 전표 엑셀 내보내기', type: '신규 기능', area: '재무', priority: '보통', status: '접수',
    body: '완료된 지결을 더존·이카운트 형식으로 내보내기. 결제분류에 계정과목 코드와 공제 여부 연결.', response: '' },
  { title: '자동 검토 규칙 (확인 필요 표시)', type: '신규 기능', area: '재무', priority: '보통', status: '접수',
    body: '개인 유형인데 증빙이 기타가 아니면 경고, 지급 마감 지남 경고, 정산내역 미첨부 경고 등을 자동으로.', response: '' },
  { title: '금액별 전결 기준 반영', type: '규칙 변경', area: '결재선', priority: '높음', status: '보류',
    body: '금액 구간별로 누가 전결할 수 있는지 설정.', response: '사용자가 기준을 정리해서 전달 예정 (전달 후 반영)' }
];

// ===== Cost.gs =====
/**
 * 지출결의서 → [보안] 라브 부서별 사용비용 raw 시트 자동 기록.
 *
 * v0.25 (사용자 결정 2026-12-15) 로우데이터 기준 = 상신일
 *  - 2026-12-14까지 마이라이브에 상신된 지결 = 마이라이브 값 (Aside 루틴이 마이라이브를 읽어 costMylive로 보냄, 완료될 때까지 매일 확인)
 *  - 2026-12-15부터 상신된 지결 = 라브 전자결재 값 (Config costNewFrom, 매일 09:00 dailyJob이 Cost.sync 실행)
 *
 * 공통 규칙 (사용자 확정 2026-12-04)
 *  - 라오 부서(Config costTabs에 있는 부서)만, 금액 0원·빈칸 제외, 기안서·출고요청·급여 지결 제외.
 *  - 시점: 최종 완료(완료·전결)된 것만. 문서번호가 시트(모든 부서 탭 N열)·지결 제외 목록에 이미 있으면 넣지 않음(중복 방지).
 *    제외 목록 검수 열에 '복원'이라고 적은 문서는 다시 넣을 수 있음.
 *  - 손익항목: 같은 부서·같은 거래처 최다 → 다른 부서 기록 → 결제분류·제목으로 추정(비고 '자동분류·확인 필요').
 *  - 날짜: 사용일 = 지급일(전자결재는 재무 이체일, 카드는 지급 요청일). 세금계산서는 귀속월(제목 'N월 귀속·마감·분' 또는 기안월 + 비고 플래그).
 *  - 외화는 통화·외화금액, 지급액 비움(비고 '외화: 원화 지급액 입력 필요').
 *  - Config costMode: off / preview(시트에 안 씀) / on(기록, 기본).
 * 시트 열 (3행 머리글, 4행부터 데이터, 1건 1행 · 전자결재는 지급처 줄마다 1행)
 *  A 사용일 / B 귀속월 / C 손익항목 / D 채널·국가 / E 거래처 / F 사용내역(적요) / G 지급액 / H 과세구분 / I 결제수단 / J 카드·계좌 끝4자리
 *  K 통화 / L 외화금액 / M 증빙 / N 문서번호(마이라이브·전자결재) / O 기안자 / P 비고
 */
var Cost = (function () {
  var TABS = { T1: 1007117172, T2: 1389872792, T3: 1090375878, T101: 1618387744, T4: 2076804327, T5: 1408768344 };
  var EXCL_GID = 1303815616, RECON_GID = 2094321417;
  var TAX_EVID = ['전자세금계산서', '종이세금계산서', '계산서', '종이계산서'];
  var bookHook = null; // 자동 테스트용

  function mode() { var m = String(Db.cfg('costMode', 'on') || 'on'); return /^(off|preview|on)$/.test(m) ? m : 'on'; }
  function newFrom() { return String(Db.cfg('costNewFrom', '2026-12-15') || '2026-12-15'); }
  function myliveTo() { var f = newFrom(), d = new Date(f + 'T00:00:00+09:00'); d.setDate(d.getDate() - 1); return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd'); }
  function tabs() { try { var j = JSON.parse(String(Db.cfg('costTabs', '') || 'null')); if (j && typeof j === 'object') return j; } catch (e) { /* 기본값 */ } return TABS; }
  function book() { if (bookHook) return bookHook(); return SpreadsheetApp.openById(String(Db.cfg('costSheetId', '1JHTRG-vzh4V799aY4s1Z8yN9NdH2f60qhLz62Ix220g'))); }
  function tab(ss, gid) { var s = null; ss.getSheets().forEach(function (x) { if (x.getSheetId() === Number(gid)) s = x; }); return s; }
  function clean(v) { return String(v == null ? '' : v).replace(/[\u200b\u00a0]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function pkey(v) { return clean(v).toLowerCase().replace(/\(주\)|㈜|주식회사|\(.*?\)|\[.*?\]/g, '').replace(/[\s.,·_\-]/g, ''); }
  function noKey(v) { return clean(v).replace(/\s*\(복사\)$/, ''); }
  function ymd(v, fb) {
    var s = clean(v), m = s.match(/(20)?(\d{2})[.\-\/년 ]\s*(\d{1,2})[.\-\/월 ]\s*(\d{1,2})/);
    if (m) return '20' + m[2] + '-' + ('0' + m[3]).slice(-2) + '-' + ('0' + m[4]).slice(-2);
    return fb || '';
  }
  function kstDay(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d.getTime()) ? String(iso).slice(0, 10) : Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd'); }
  function num_(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? '' : n; }
  /** A열 기준 마지막 데이터 행 (서식·수식만 있는 아래 빈 행은 무시) */
  function lastA(s) { var n = s.getLastRow(); if (n < 1) return 0; var v = s.getRange(1, 1, n, 1).getDisplayValues(); for (var i = v.length - 1; i >= 0; i--) if (clean(v[i][0])) return i + 1; return 0; }
  function putRows(s, rows) {
    if (!rows.length) return;
    var at = Math.max(lastA(s), 3) + 1, need = at + rows.length - 1;
    if (need > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), need - s.getMaxRows());
    s.getRange(at, 1, rows.length, rows[0].length).setValues(rows);
  }

  /** 시트 읽기: 부서별 거래처 → 손익항목 기록, 이미 있는 문서번호, 제외 목록, 마이라이브 대조 목록 */
  function load(ss, more) {
    var T = tabs(), hist = {}, all = {}, nos = {}, sheets = {}, skip = {}, recon = {};
    Object.keys(T).forEach(function (tid) {
      var s = tab(ss, T[tid]); if (!s) return; sheets[tid] = s;
      var last = s.getLastRow(); if (last < 4) return;
      s.getRange(4, 1, last - 3, 16).getDisplayValues().forEach(function (r) {
        var no = noKey(r[13]); if (no) nos[no] = 1;
        var p = pkey(r[4]), it = clean(r[2]); if (!p || !it) return;
        hist[tid] = hist[tid] || {}; hist[tid][p] = hist[tid][p] || {}; hist[tid][p][it] = (hist[tid][p][it] || 0) + 1;
        all[p] = all[p] || {}; all[p][it] = (all[p][it] || 0) + 1;
      });
    });
    var L = { hist: hist, all: all, nos: nos, sheets: sheets, skip: skip, recon: recon };
    var ex = tab(ss, EXCL_GID);
    if (ex && ex.getLastRow() >= 4) ex.getRange(4, 1, ex.getLastRow() - 3, 10).getDisplayValues().forEach(function (r) { var no = noKey(r[1]); if (no && !/복원/.test(r[8])) skip[no] = clean(r[0]) || '제외'; });
    L.exSheet = ex;
    if (more) {
      var rc = tab(ss, RECON_GID); L.reconSheet = rc;
      if (rc && rc.getLastRow() >= 4) rc.getRange(4, 1, rc.getLastRow() - 3, 7).getDisplayValues().forEach(function (r, i) { var no = noKey(r[0]); if (no) recon[no] = { row: i + 4, status: clean(r[6]) }; });
    }
    return L;
  }
  function top(o) { var best = '', n = 0; Object.keys(o || {}).forEach(function (k) { if (o[k] > n) { best = k; n = o[k]; } }); return best; }

  /** 결제분류·제목으로 손익항목 추정 (기록이 없을 때) */
  function guess(tid, acct, title) {
    var a = clean(acct), t = clean(title), ov = tid === 'T101';
    if (/openai|chatgpt|claude|anthropic|notion|figma|canva|adobe|구독|정기결제/i.test(a + t)) return '기타 지출 > 공용 비용(유료툴)';
    if (/특허|상표|디자인권|IP|지식재산/.test(a + t)) return '연구개발비 > IP(특허·상표·디자인)';
    if (/금형/.test(a + t)) return '연구개발비 > 금형';
    if (/인플루언서|협찬|시딩|PPL/i.test(a + t)) return ov ? '해외광고비 > 인플루언서' : '국내광고비 > 국내 인플루언서';
    if (/공구|공동구매/.test(t) && /수수료|정산/.test(a + t)) return '국내수수료 > 공동구매';
    if (/식대|야근|복리후생|회식|간식/.test(a + t)) return '기타 지출 > 복리후생(식대 등)';
    if (/구독|subscription|툴|SaaS/i.test(a + t)) return '기타 지출 > 공용 비용(유료툴)';
    if (/교육/.test(a + t)) return '기타 지출 > 교육비';
    if (/보험/.test(a + t)) return '기타 지출 > 보험료';
    if (/운반|운송|퀵|용차|화물|택배/.test(a + t)) return tid === 'T5' ? '국내 물류비 > B2B 납품(용차·퀵)' : '기타 지출 > 기타';
    if (/소모품|비품/.test(a)) return tid === 'T5' ? '국내 물류비 > 물류소모품' : '기타 지출 > 소모품·비품';
    if (/환불/.test(t)) return '기타 지출 > 기타';
    if (/재료비|상품|원부자재|발주|납품|LOT|구매관리/i.test(a + t)) return '매출원가 > 재고 재료비(발주원가)';
    if (/광고/.test(a)) return ov ? '해외광고비 > 미국 아마존' : '국내광고비 > 메타';
    if (/지급수수료|수수료/.test(a)) return ov ? '지급수수료 등 > 해외' : '지급수수료 등 > 국내';
    return '기타 지출 > 기타';
  }
  /** 제목의 'N월 귀속 / N월 마감 / N월분' → YYYY-MM, 없고 세금계산서면 기안월 + 플래그 */
  function monthOf(title, regKst, tax, flags) {
    var gm = clean(title).match(/(?:(\d{2,4})\s*년\s*)?(\d{1,2})\s*월\s*(?:분\s*)?(?:귀속|마감)|(?:(\d{2,4})\s*년\s*)?(\d{1,2})\s*월분/);
    if (gm) {
      var y = gm[1] || gm[3], mo = gm[2] || gm[4];
      var gy = y ? (y.length === 2 ? '20' + y : y) : regKst.slice(0, 4);
      if (!y && Number(mo) > Number(regKst.slice(5, 7)) + 1) gy = String(Number(gy) - 1); // 1월에 올린 '12월 마감' = 작년 12월
      return gy + '-' + ('0' + mo).slice(-2);
    }
    var t = clean(title), am = /광고|메타|meta|페이스북/i.test(t) && t.match(/(?:(\d{2,4})\s*년\s*)?(\d{1,2})\s*월/); // 광고비 = 집행월 (사용자 규칙 2026-11-30)
    if (am && Number(am[2]) >= 1 && Number(am[2]) <= 12) { var ay = am[1] ? (am[1].length === 2 ? '20' + am[1] : am[1]) : regKst.slice(0, 4); if (!am[1] && Number(am[2]) > Number(regKst.slice(5, 7)) + 1) ay = String(Number(ay) - 1); return ay + '-' + ('0' + am[2]).slice(-2); }
    if (tax) { flags.push('세금계산서: 귀속월=기안월(작성월 다르면 수정)'); return regKst.slice(0, 7); }
    return '';
  }
  function itemOf(L, tid, payee, acct, title, flags) {
    var p = pkey(payee), item = top((L.hist[tid] || {})[p]);
    if (!item) item = top(L.all[p]);
    if (item === '연구개발비 > 금형' && !/금형/.test(clean(title))) item = '';
    if (item && /재료비|^상품/.test(clean(acct)) && !/^매출원가|^국내 물류비/.test(item)) item = '매출원가 > 재고 재료비(발주원가)'; // v0.25.2 결제분류가 재료비·상품이면 업체 기록(샘플·광고 등)보다 우선 // 같은 업체(예: 에이도스)라도 납품·수수료는 금형이 아님
    if (!item) { item = guess(tid, acct, title + ' ' + payee); flags.push('자동분류·확인 필요'); }
    return item;
  }

  /** 기안자의 지금 부서 (영업팀 분리처럼 부서가 바뀐 경우 대비). 마이라이브 문서는 보낸 쪽이 정한 부서(teamId)를 그대로 쓴다 */
  function teamNow(x) {
    if (x.fixedTeam) return x.teamId;
    if (x.author && x.author !== 'legacy' && x.author !== 'sample') { var ue = Db.one('Users', 'email', x.author); if (ue) return (ue.status === 'active' ? ue.teamId : (ue.leftTeamId || ue.teamId)) || x.teamId; }
    var n = clean(x.authorName), u = Db.rows('Users').filter(function (v) { return v.status === 'active' && v.orgId === 'LAO' && (v.name === n || v.name === n.replace(/[A-Z0-9]+$/, '')); })[0];
    return (u && u.teamId) || x.teamId;
  }
  function payeeName(v) { return clean(v).split(/\s+\/\s+|\s*사업자등록번호/)[0].slice(0, 60); }

  /** 마이라이브 문서(복사본 또는 직접 읽은 것) 1건 → 시트 1행 */
  function rowOf(x, L, tag) {
    var d = x.data || {}, tid = teamNow(x), flags = [];
    var item = itemOf(L, tid, payeeName(d.payee), d.acct, x.title, flags);
    var regKst = kstDay(x.submittedAt || x.createdAt);
    var pay = ymd(d.payDate, regKst), evid = clean(d.evidence), tax = TAX_EVID.indexOf(evid) >= 0;
    var month = monthOf(x.title, regKst, tax, flags);
    var amt = Number(num_(d.amount)) || '', cur = 'KRW', fxAmt = '';
    if (d.currency === '외화') { cur = clean(d.fxCur) || 'USD'; fxAmt = Number(num_(d.fxAmount)) || ''; if (!amt) flags.push('외화: 원화 지급액 입력 필요'); }
    else {
      var hay = clean(x.title) + ' ' + clean(d.amount) + ' ' + clean(d.body).slice(0, 300);
      var fc = /달러|USD|US\s?\$|\$/i.test(hay) ? 'USD' : /위안|CNY|RMB|元/i.test(hay) ? 'CNY' : /엔화|\d\s*엔\b|JPY|円/i.test(hay) ? 'JPY' : /유로|EUR|€/i.test(hay) ? 'EUR' : '';
      if (fc) { cur = fc; fxAmt = amt; amt = ''; flags.push('외화: 원화 지급액 입력 필요'); }
    }
    var pm = clean(d.payMethod), card = (pm.match(/(\d{4})(?!.*\d{4})/) || [])[1] || '';
    var method = /환급/.test(pm) ? '개인카드(환급)' : (/카드|신한|롯데|하나|기업|BC|국민|현대|삼성/.test(pm) && !/계좌|이체/.test(pm)) ? '법인카드' : '계좌이체';
    var taxKind = /전자세금계산서|종이세금계산서|카드영수증|현금영수증/.test(evid) ? '과세(VAT 10%)' : '면세·영세';
    return [pay, month, item, '공통', payeeName(d.payee), clean(x.title).replace(/^\(복사\)\s*/, ''), amt, taxKind, method, card, cur, fxAmt, evid,
      noKey(x.legacyNo || x.docNo), clean(x.authorName), [tag || '마이라이브 복사 자동'].concat(flags).join(' · ')];
  }

  /** 전자결재 지출결의서 1건 → 지급처 줄마다 1행 */
  function rowsNative(x, L) {
    var d = x.data || {}, tid = teamNow(x), regKst = kstDay(x.submittedAt || x.createdAt);
    var pays = Array.isArray(d.payees) && d.payees.length ? d.payees : [{ payee: d.payee, method: '', card: '', cur: d.currency === '외화' ? (d.fxCur || 'USD') : '원화', amount: d.currency === '외화' ? d.fxAmount : d.amount, evidence: d.evidence }];
    pays = pays.filter(function (r) { return Number(num_(r && r.amount)) > 0; });
    return pays.map(function (r) {
      var flags = [], payee = payeeName(r.payee), method = String(r.method || ''), evid = clean(r.evidence), tax = TAX_EVID.indexOf(evid) >= 0;
      var item = itemOf(L, tid, payee, d.acct, x.title, flags);
      var month = monthOf(x.title, regKst, tax, flags);
      var paid = ymd((r.paid && r.paid.date) || d.paidDate, '');
      var use = method === '카드결제' ? ymd(d.payDate, paid || regKst) : (paid || ymd(d.payDate, regKst));
      var fx = r.cur && r.cur !== '원화' && r.cur !== 'KRW';
      var n = Number(num_(r.amount)) || '';
      if (fx) flags.push('외화: 원화 지급액 입력 필요');
      var last4 = (((method === '카드결제' ? String(r.card || '') : String(r.wd || '')).match(/(\d+)\D*$/) || [])[1] || '').slice(-4);
      var pm = method === '카드결제' ? (/^개인/.test(String(r.card || '')) ? '개인사업장카드' : '법인카드') : '계좌이체';
      var taxKind = method === '해외이체' ? '해외결제(VAT 없음)' : /전자세금계산서|종이세금계산서|카드영수증|현금영수증/.test(evid) ? '과세(VAT 10%)' : '면세·영세';
      var memo = clean(x.title) + (pays.length > 1 ? ' · ' + payee : '');
      return [use, month, item, '공통', payee, memo.slice(0, 300), fx ? '' : n, taxKind, pm, last4, fx ? clean(r.cur) : 'KRW', fx ? n : '', evid,
        x.docNo, clean(x.authorName), ['전자결재 자동'].concat(flags).join(' · ')];
    });
  }

  function hasAmt(d) { d = d || {}; return Number(num_(d.amount)) > 0 || Number(num_(d.fxAmount)) > 0; }
  /** 기록 대상 ① 마이라이브 복사 문서(예전 방식, 남아 있으면) ② 전자결재 지출결의서 (costNewFrom 이후 상신, 완료) */
  function targets(L) {
    var T = tabs(), from = String(Db.cfg('costFrom', '2026-12-01')), nf = newFrom();
    return Db.rows('Docs').filter(function (x) {
      if (x.formId !== 'EXP' || x.status !== 'done' || !hasAmt(x.data) || !T[teamNow(x)]) return false;
      if (x.source === 'legacy') { var k = noKey(x.legacyNo || x.docNo); return !L.nos[k] && !L.skip[k] && String(x.submittedAt || x.createdAt || '').slice(0, 10) >= from; }
      if (x.source === 'sample' || !x.docNo || L.nos[x.docNo] || L.skip[x.docNo]) return false;
      var biz = clean((x.data || {}).biz);
      return x.orgId === 'LAO' && (!biz || biz === '라브') && kstDay(x.submittedAt) >= nf;
    });
  }

  /** d.dry = true면 시트에 쓰지 않고 넣을 줄만 돌려준다 */
  function sync(d) {
    d = d || {};
    if (mode() === 'off') return { mode: 'off', rows: [] };
    var dry = d.dry || mode() !== 'on';
    var ss = book(), L = load(ss), list = targets(L), out = [], byTab = {};
    list.forEach(function (x) {
      var tid = teamNow(x), native = x.source !== 'legacy';
      var rows = native ? rowsNative(x, L) : [rowOf(x, L)];
      rows.forEach(function (row) { out.push({ docNo: native ? x.docNo : x.legacyNo, team: Org.teamName(tid), row: row }); });
      if (dry || !L.sheets[tid]) return;
      (byTab[tid] = byTab[tid] || []).push.apply(byTab[tid], rows);
      L.nos[native ? x.docNo : noKey(x.legacyNo)] = 1;
    });
    Object.keys(byTab).forEach(function (tid) { putRows(L.sheets[tid], byTab[tid]); });
    if (!dry && out.length) { try { Db.insert('ShipLog', { at: nowIso_(), docNo: '', event: 'cost', ok: 'Y', info: '비용 시트 ' + out.length + '줄 기록 (전자결재)' }); } catch (e) { /* 무시 */ } }
    return { mode: mode(), dry: !!dry, from: newFrom(), count: out.length, rows: out };
  }

  /**
   * v0.25 마이라이브 상신분(costNewFrom 전날까지) 직접 기록. Aside 루틴(scripts/mylive_cost.js)이 마이라이브를 읽어 보낸다. 최고관리자만.
   * d.docs   = [{ no, title, authorName, teamId, at:'YYYY-MM-DD', status:'done'|'progress'|'rejected'|'withdrawn', data:{acct,payee,amount,payMethod,payDate,evidence,body} }] (라오 부서 지출결의서)
   * d.recon  = [[문서번호, 기안일, 기안자, 제목, 금액, 증빙, 상태]] 마이라이브 라브 지출 전체 → 대조_마이라이브 탭 (없으면 추가, '진행'이었으면 상태 갱신)
   * d.excluded = [{ group, no, at, author, team, title, amount, state }] → 지결 제외 목록 (검수용, 없을 때만)
   * d.dry = true면 쓰지 않고 결과만
   */
  function mylive(d, c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    d = d || {};
    var dry = !!d.dry || mode() !== 'on', to = myliveTo(), T = tabs();
    var ss = book(), L = load(ss, true), out = [], byTab = {}, skipped = [], pending = [];
    (d.docs || []).slice(0, 500).forEach(function (s) {
      var no = noKey(s.no), at = String(s.at || '').slice(0, 10);
      if (!no) return;
      if (at > to) { skipped.push({ no: no, why: newFrom() + ' 이후 상신 (전자결재 기준이라 제외)' }); return; }
      if (L.nos[no]) return;
      if (L.skip[no]) { skipped.push({ no: no, why: '제외 목록: ' + L.skip[no] }); return; }
      if (s.status !== 'done') { if (s.status === 'progress') pending.push(no); return; }
      if (!T[s.teamId]) { skipped.push({ no: no, why: '라오 기록 부서 아님' }); return; }
      if (!hasAmt(s.data)) { skipped.push({ no: no, why: '금액 없음' }); return; }
      var x = { fixedTeam: true, teamId: s.teamId, authorName: s.authorName, title: s.title, legacyNo: no, docNo: no, submittedAt: at + 'T09:00:00+09:00', data: s.data || {} };
      var row = rowOf(x, L, '마이라이브 자동');
      out.push({ docNo: no, team: Org.teamName(s.teamId), row: row });
      (byTab[s.teamId] = byTab[s.teamId] || []).push(row); L.nos[no] = 1;
    });
    // 대조_마이라이브
    var rcAdd = [], rcUpd = [];
    (d.recon || []).slice(0, 1500).forEach(function (r) {
      var no = noKey(r && r[0]); if (!no || String(r[1] || '').slice(0, 10) > to) return;
      var ex = L.recon[no], st = clean(r[6]);
      if (!ex) { rcAdd.push([no, String(r[1] || '').slice(0, 10), clean(r[2]), clean(r[3]).slice(0, 300), r[4] === '' || r[4] == null ? '' : Number(num_(r[4])) || '', clean(r[5]), st]); L.recon[no] = { status: st }; }
      else if (ex.row && /^진행/.test(ex.status) && st && !/^진행/.test(st)) rcUpd.push({ row: ex.row, st: st });
    });
    // 지결 제외 목록
    var exAdd = [];
    (d.excluded || []).slice(0, 300).forEach(function (e) {
      var no = noKey(e.no); if (!no || L.skip[no] || L.nos[no]) return;
      exAdd.push([clean(e.group) || '9. 기타', no, String(e.at || '').slice(0, 10), clean(e.author), clean(e.team), clean(e.title).slice(0, 300), e.amount || '', clean(e.state), '', '자동 (마이라이브 루틴 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd') + ')']);
      L.skip[no] = clean(e.group);
    });
    if (!dry) {
      Object.keys(byTab).forEach(function (tid) { if (L.sheets[tid]) putRows(L.sheets[tid], byTab[tid]); });
      if (L.reconSheet) { putRows(L.reconSheet, rcAdd); rcUpd.forEach(function (u) { L.reconSheet.getRange(u.row, 7).setValue(u.st); }); }
      if (L.exSheet) putRows(L.exSheet, exAdd);
      if (out.length) { try { Db.insert('ShipLog', { at: nowIso_(), docNo: '', event: 'cost', ok: 'Y', info: '비용 시트 ' + out.length + '줄 기록 (마이라이브)' }); } catch (e) { /* 무시 */ } }
    }
    return { mode: mode(), dry: dry, to: to, count: out.length, rows: out, pending: pending, skipped: skipped, recon: { added: rcAdd.length, updated: rcUpd.length }, excluded: exAdd.length };
  }
  /** 루틴이 본문을 덜 읽도록: 시트에 이미 있는 번호·제외 번호 */
  function known(d, c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다');
    var ss = book(), L = load(ss, true), rc = {}, T = tabs(), cnt = {}, authors = {};
    Object.keys(L.recon).forEach(function (k) { rc[k] = L.recon[k].status; });
    // 인원 관리에 없는 기안자(미등록·퇴사)도 부서를 알 수 있게: raw 탭 기안자(O열) → 가장 많이 나온 부서
    Object.keys(L.sheets).forEach(function (tid) { var s = L.sheets[tid], n = s.getLastRow(); if (n < 4) return; s.getRange(4, 15, n - 3, 1).getDisplayValues().forEach(function (r) { var a = clean(r[0]); if (!a) return; cnt[a] = cnt[a] || {}; cnt[a][tid] = (cnt[a][tid] || 0) + 1; }); });
    Object.keys(cnt).forEach(function (a) { var t = top(cnt[a]); if (T[t]) authors[a] = { teamId: t, team: Org.teamName(t) }; });
    return { nos: Object.keys(L.nos), skip: L.skip, recon: rc, authors: authors, to: myliveTo(), from: newFrom(), mode: mode() };
  }
  /** 매일 09:00 dailyJob에서 호출 */
  function daily() { try { return sync({}); } catch (e) { console.error('cost daily', e); try { Db.insert('ShipLog', { at: nowIso_(), docNo: '', event: 'cost', ok: 'N', info: String(e && e.message || e).slice(0, 200) }); } catch (e2) { /* 무시 */ } return { error: String(e && e.message || e) }; } }
  function preview(d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return sync({ dry: true }); }
  function run(d, c) { if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있습니다'); return sync({ dry: mode() !== 'on' }); }
  return { mode: mode, sync: sync, preview: preview, run: run, mylive: mylive, known: known, daily: daily, rowOf: rowOf, rowsNative: rowsNative, _hook: function (f) { bookHook = f; } };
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
  if (!root) { root = DriveApp.createFolder('라브 전자결재'); props.setProperty('ROOT_FOLDER_ID', root.getId()); }

  // 2) DB 시트
  var ss, id = props.getProperty('DB_ID');
  try { ss = id ? SpreadsheetApp.openById(id) : null; } catch (e) { ss = null; }
  if (!ss) {
    ss = SpreadsheetApp.create('라브 전자결재 DB');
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
  if (!Db.rows('Orgs').length) Db.insertMany('Orgs', SEED_ORGS);
  if (!Db.rows('Teams').length) Db.insertMany('Teams', SEED_TEAMS);
  if (!Db.rows('Forms').length) Db.insertMany('Forms', SEED_FORMS);

  // 4) 실행 계정을 관리자로
  var me = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!Db.one('Users', 'email', me)) {
    Db.insert('Users', { email: me, name: '최고관리자', company: '라오', team: '전략기획팀(개발팀)', title: '', isLeader: '', roles: 'admin', status: 'active', createdAt: nowIso_(), updatedAt: nowIso_(), orgId: 'LAO', teamId: 'T1', approvedBy: 'system', approvedAt: nowIso_(), notify: {}, flowId: me });
  }
  upgrade_();
  if (typeof Usr !== 'undefined') Usr.ensureForm(); // v0.41 미국법인 입금 요청서
  if (typeof Ship !== 'undefined' && Ship.ensureForm) Ship.ensureForm(); // v0.42 출고 목적 '대량납품(송장수량추가가능)'

  // 5) 매일 09:00 트리거 (리마인드, 자동 승인)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(9).inTimezone('Asia/Seoul').create();
  // 6) 10분마다: 모아 보내기(예: 최정우 대표 12시·16시 플로우 알림)
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'digestJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('digestJob').timeBased().everyMinutes(10).create();

  Db.flush(); // 설치·업그레이드로 시트를 직접 고쳤으니 캐시 비움
  Logger.log('DB 시트: ' + ss.getUrl());
  Logger.log('폴더: ' + root.getUrl());
  Logger.log('남은 일: 스크립트 속성에 CLIENT_ID, APP_URL 입력 → 웹 앱 배포');
}

/** 기존 DB를 새 버전에 맞춘다 (여러 번 실행해도 안전) */
function upgrade_() {
  // v0.6: 사업장·부서(플로우 조직도 기준), 로그인 정책, 문서 공개 범위
  if (!Db.rows('Orgs').length) Db.insertMany('Orgs', SEED_ORGS);
  if (!Db.rows('Teams').some(function (t) { return t.teamId; })) {
    Db.rows('Teams').forEach(function (t) { Db.update('Teams', t, { active: 'N' }); });
    Db.insertMany('Teams', SEED_TEAMS);
  }
  Db.rows('Users').forEach(function (u) {
    if (u.orgId) return;
    if (String(u.roles).indexOf('guest') >= 0) { Db.update('Users', u, { orgId: 'GUEST', flowId: u.email }); return; }
    var tid = OLD_TEAM_MAP[u.team] || '', tm = Db.one('Teams', 'teamId', tid), og = tm && Db.one('Orgs', 'orgId', tm.orgId);
    Db.update('Users', u, { orgId: og ? og.orgId : '', teamId: tid, team: tm ? tm.team : u.team, company: og ? og.name : u.company, flowId: u.email, approvedBy: u.status === 'active' ? 'system' : '', approvedAt: u.status === 'active' ? u.createdAt : '' });
  });
  Db.rows('Docs').forEach(function (d) {
    if (d.orgId) return;
    var au = Db.one('Users', 'email', d.author);
    var oid = au ? au.orgId : '', tid2 = au ? au.teamId : '';
    Db.update('Docs', d, { orgId: oid, teamId: tid2, visibility: Org.defaultVisibility(oid, tid2), shareWith: [] });
  });
  if (Number(Db.cfg('policyVersion', 0)) < 6) { Db.setCfg('guestMode', 'off', '지메일 처음 로그인: off=최고관리자 승인 후 사용, auto=게스트 자동 입장'); Db.setCfg('policyVersion', 6, '로그인·공개 범위 정책 버전 (자동)'); }
  if (typeof importRoster_ === 'function') importRoster_(); // Roster.gs (실제 인원 명단. 공개 저장소에는 올리지 않는다)
  // v0.4: 지출결의서에 '지출 유형' 항목 추가
  var exp = Db.one('Forms', 'formId', 'EXP');
  if (exp && Number(Db.cfg('formsVersion', 0)) < 10 && !(exp.fields || []).some(function (f) { return f.key === 'expType'; })) {
    Db.update('Forms', exp, { fields: [EXP_TYPE_FIELD].concat(exp.fields || []) });
  }
  if (exp) {
    var fs = exp.fields || [], amt = fs.filter(function (f) { return f.key === 'amount'; })[0];
    if (amt && amt.label !== AMOUNT_LABEL && Number(Db.cfg('formsVersion', 0)) < 10) { amt.label = AMOUNT_LABEL; Db.update('Forms', exp, { fields: fs }); }
  }
  // v0.5: 설정 값 추가 (없는 것만)
  SEED_CONFIG.forEach(function (cf) { if (!Db.one('Config', 'key', cf.key)) Db.insert('Config', cf); });
  // v0.5: 서식 항목을 드롭다운 중심으로 갱신 (한 번만. 이후 시트에서 직접 고친 내용은 덮지 않음)
  if (Number(Db.cfg('formsVersion', 0)) < 5) {
    SEED_FORMS.forEach(function (sf) {
      var f = Db.one('Forms', 'formId', sf.formId);
      if (f) Db.update('Forms', f, { fields: sf.fields, guide: sf.guide, attach: sf.attach, amountField: sf.amountField });
    });
    Db.setCfg('formsVersion', 5, '서식 항목 버전 (자동)');
  }
  // v0.5: 드롭다운 선택지 (마이라이브 빈도 순)
  if (!Db.rows('Options').length) {
    var ot = nowIso_(), orows = [];
    Object.keys(SEED_OPTIONS).forEach(function (list) {
      SEED_OPTIONS[list].forEach(function (p) { orows.push({ list: list, value: p[0], uses: p[1], builtin: 'Y', active: 'Y', updatedAt: ot }); });
    });
    Db.insertMany('Options', orows);
  }
  // v0.6.5: 출고요청서 -> 발송리스트 시트 (한 번만. 표에 받는 분·연락처·주소 칸이 생기고 물품명 목록을 시트 기준으로 보강)
  if (Number(Db.cfg('formsVersion', 0)) < 6) {
    var shp = Db.one('Forms', 'formId', 'SHP'), sf = SEED_FORMS.filter(function (x) { return x.formId === 'SHP'; })[0];
    if (shp && sf) Db.update('Forms', shp, { fields: sf.fields, guide: sf.guide });
    var haveP = {};
    Db.rows('Options').forEach(function (o) { if (o.list === 'product') haveP[String(o.value).replace(/\s+/g, ' ').trim()] = 1; });
    var pt = nowIso_(), prow = [];
    SHIP_PRODUCTS.forEach(function (n) { if (!haveP[n]) prow.push({ list: 'product', value: n, uses: 40, builtin: 'Y', active: 'Y', updatedAt: pt }); });
    if (prow.length) Db.insertMany('Options', prow);
    Db.setCfg('formsVersion', 6, '서식 항목 버전 (자동)');
  }
  // v0.7.7: 출고요청서 간소화 (제목·비용·첨부 삭제, 받는 사람별 제품 선택, 결재선 자동) — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 9) {
    var shp7 = Db.one('Forms', 'formId', 'SHP'), sf7 = SEED_FORMS.filter(function (x) { return x.formId === 'SHP'; })[0];
    if (shp7 && sf7) Db.update('Forms', shp7, { fields: sf7.fields, guide: sf7.guide, amountField: '' });
    Db.setCfg('formsVersion', 9, '서식 항목 버전 (자동)');
  }
  // v0.9: 지출결의서 쉽게 (지출 유형 삭제·구분 버튼·지급 요청일·내용 템플릿) — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 10) {
    var exp10 = Db.one('Forms', 'formId', 'EXP');
    if (exp10) Db.update('Forms', exp10, { fields: EXP_FIELDS, guide: '재무 협조(심미연·김민주3)는 자동으로 붙어요. 발주 건은 사전승인 기안을 참조 문서로 연결해 주세요. 제목은 비우면 자동으로 만들어져요.' });
    Db.setCfg('formsVersion', 10, '서식 항목 버전 (자동)');
  }
  // v0.9.2: 지출결의서 원화/외화 구분 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 11) {
    var exp11 = Db.one('Forms', 'formId', 'EXP');
    if (exp11) Db.update('Forms', exp11, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 11, '서식 항목 버전 (자동)');
  }
  // v0.9.3: 결제방식을 사업장별 카드 목록으로 (라오 = 라브 법인카드 끝 4자리) — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 12) {
    var exp12 = Db.one('Forms', 'formId', 'EXP');
    if (exp12) Db.update('Forms', exp12, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 12, '서식 항목 버전 (자동)');
  }
  // v0.9.5: 계좌번호·예금주 나눔, 내용 템플릿 간단히, 기본 결재선 = 재무(협조) → 부서장 → 최정우 대표 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 13) {
    var exp13 = Db.one('Forms', 'formId', 'EXP');
    if (exp13) Db.update('Forms', exp13, { fields: EXP_FIELDS });
    var ceo13 = Db.rows('Users').filter(function (u) { return u.name === '최정우' && u.status === 'active'; })[0];
    if (ceo13 && !Db.cfg('finalApprover', '')) Db.setCfg('finalApprover', ceo13.email, '지출결의서 기본 결재선의 마지막 결재자(이메일)');
    Db.setCfg('formsVersion', 13, '서식 항목 버전 (자동)');
  }
  // v0.9.9: 지출결의서 지급처 여러 줄 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 14) {
    var exp14 = Db.one('Forms', 'formId', 'EXP');
    if (exp14) Db.update('Forms', exp14, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 14, '서식 항목 버전 (자동)');
  }
  // v0.10: 지출결의서 결제방식을 지급처 줄로 옮김(계좌이체·해외이체·법인카드·개인카드), 협조 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 15) {
    var exp15 = Db.one('Forms', 'formId', 'EXP');
    if (exp15) Db.update('Forms', exp15, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 15, '서식 항목 버전 (자동)');
  }
  // v0.10.1: 출금계좌(부서별 우선순위) — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 16) {
    var exp16 = Db.one('Forms', 'formId', 'EXP');
    if (exp16) Db.update('Forms', exp16, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 16, '서식 항목 버전 (자동)');
  }
  // v0.10.5: 출고요청서 차례 결재 안내 문구 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 18) {
    var shp18 = Db.one('Forms', 'formId', 'SHP');
    if (shp18) Db.update('Forms', shp18, { guide: SHP_GUIDE_SEQ });
    Db.setCfg('formsVersion', 18, '서식 항목 버전 (자동)');
  }
  // v0.10.7: 출고요청서 안내 문구(이정호·이재명·최정우 동시) — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 19) {
    var shp19 = Db.one('Forms', 'formId', 'SHP');
    if (shp19) Db.update('Forms', shp19, { guide: SHP_GUIDE_SEQ });
    Db.setCfg('formsVersion', 19, '서식 항목 버전 (자동)');
  }
  // v0.10.8: 출고요청서 '구분 상세' 안내 문구 — 한 번만 (그 칸만 고침)
  if (Number(Db.cfg('formsVersion', 0)) < 20) {
    var shp20 = Db.one('Forms', 'formId', 'SHP');
    if (shp20) { var f20 = (shp20.fields || []).map(function (f) { if (f.key === 'reason') { f = JSON.parse(JSON.stringify(f)); f.ph = '공구명, B2B명, 출고처명 등'; } return f; }); Db.update('Forms', shp20, { fields: f20 }); }
    Db.setCfg('formsVersion', 20, '서식 항목 버전 (자동)');
  }
  // v0.10.3: 결제방식 3가지(계좌이체(국내)·해외이체·카드결제), 카드 = 법인/개인사업장 — 한 번만
  if (Number(Db.cfg('formsVersion', 0)) < 17) {
    var exp17 = Db.one('Forms', 'formId', 'EXP');
    if (exp17) Db.update('Forms', exp17, { fields: EXP_FIELDS });
    Db.setCfg('formsVersion', 17, '서식 항목 버전 (자동)');
  }
  upgradeForms14_(); // v0.14 기안서 템플릿 + 급여·인센티브 서식
  // v0.7.10: 출고요청서 결재 = 최형철·이재명·최정우, 협조 = 이정호 (사용자 요청 2026-12-04) — 한 번만
  if (!Db.cfg('shipCoop', '')) {
    var pick = function (names) { var out = []; names.forEach(function (n) { var u = Db.rows('Users').filter(function (x) { return x.name === n && x.status === 'active'; })[0]; if (u) out.push(u.email); }); return out; };
    var ln = pick(['최형철', '이재명', '최정우']), cp = pick(['이정호']);
    if (ln.length) Db.setCfg('shipLine', JSON.stringify(ln), '출고요청서 결재(이메일 목록)');
    if (cp.length) Db.setCfg('shipCoop', JSON.stringify(cp), '출고요청서 협조(이메일 목록)');
  }
  if (!Db.cfg('shipLine', '')) {
    var sl = [];
    ['이정호', '이재명', '최정우'].forEach(function (n) { var u = Db.rows('Users').filter(function (x) { return x.name === n && x.status === 'active'; })[0]; if (u) sl.push(u.email); });
    if (sl.length) Db.setCfg('shipLine', JSON.stringify(sl), '출고요청서 기본 결재선(이메일 목록, 부서장 다음에 순서대로)');
  }
  if (typeof SHIP_SHEET_ !== 'undefined' && !Db.cfg('shipSheetId', '')) { // Roster.gs (Apps Script 전용)
    Db.setCfg('shipSheetId', SHIP_SHEET_.id, '출고요청서가 입력되는 발송리스트 시트 ID');
    Db.setCfg('shipSheetGid', SHIP_SHEET_.gid, '발송 리스트 탭 gid');
  }
  // v0.5: 개선 요청 시작 목록 (이번 리뉴얼에서 나온 요청들)
  if (!Db.rows('Requests').length) {
    var admin = Db.rows('Users').filter(function (u) { return String(u.roles).indexOf('admin') >= 0 && u.status === 'active'; })[0];
    var who = { email: admin ? admin.email : 'system', user: { name: admin ? admin.name : '시스템' } };
    SEED_REQUESTS.forEach(function (q, i) {
      var at = new Date(Date.now() - (SEED_REQUESTS.length - i) * 60000).toISOString();
      var r = { reqId: 'Q-seed' + (i + 1), no: 'R-' + ('00' + (i + 1)).slice(-3), title: q.title, type: q.type, area: q.area, priority: q.priority, body: q.body, status: q.status,
        requester: who.email, requesterName: who.user.name, space: 'company', assignee: q.assignee || '', release: q.release || '', response: q.response || '', guideId: '',
        createdAt: at, updatedAt: at, resolvedAt: q.status === '반영완료' ? at : '' };
      Db.insert('Requests', r);
      Db.insert('RequestLog', { reqId: r.reqId, at: at, by: who.email, byName: who.user.name, action: '등록', from: '', to: '접수', note: '' });
      if (q.status !== '접수') Db.insert('RequestLog', { reqId: r.reqId, at: at, by: who.email, byName: who.user.name, action: '상태 변경', from: '접수', to: q.status, note: q.response || '' });
    });
    Db.setCfg('reqSeq', SEED_REQUESTS.length, '개선 요청 일련번호 (자동)');
  }
  // v0.4: 규칙·매뉴얼 기본 내용
  if (!Db.rows('Guides').length) {
    var t = nowIso_();
    Db.insertMany('Guides', SEED_GUIDES.map(function (g, i) {
      return { guideId: g.guideId, title: g.title, formId: g.formId || '', expType: g.expType || '', summary: g.summary, body: g.body, checklist: g.checklist || [],
        template: g.template || '', titleFormat: g.titleFormat || '', evidence: g.evidence || '', calc: g.calc || '', order: i + 1, active: 'Y', version: 1,
        updatedAt: t, updatedBy: '시스템', note: '초안: 마이라이브 라브 지결 172건 분석 (재무·인사 확인 필요)' };
    }));
    Db.insertMany('GuideLog', SEED_GUIDES.map(function (g) { return { guideId: g.guideId, version: 1, at: nowIso_(), by: 'system', byName: '시스템', note: '초안 등록', prev: {} }; }));
  }
}

/** 10분마다: 정해진 시각 모아 보내기 (setup이 트리거를 만든다) */
function digestJob() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    Notify.digestRun();
    try { Hosp.tick(); } catch (e) { console.error('hosp tick', e); } // v0.26 평일 09:45·13:45 라이브치과 병원 출고 자동 상신
  } finally { dbCommit_(true); lock.releaseLock(); }
  try { PayMaster.autoSync(); } catch (e) { console.error('payMaster auto', e); } // v0.15 결제수단 시트가 바뀌었으면 자동 반영
  dbCommit_(true);
}

function dailyJob() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { Engine.daily(); } finally { dbCommit_(true); lock.releaseLock(); }
  // v0.35 플로우 회사조직도에 없는 '사용 중' 인원 = 퇴사 자동 처리 (매일, Config flowRosterOn=off 면 안 함)
  var lk2 = LockService.getScriptLock();
  if (lk2.tryLock(30000)) { try { Org.flowRosterDaily(new Date()); } catch (e) { console.error('flow roster', e); } finally { dbCommit_(true); lk2.releaseLock(); } }
  try { if (Drives.ready() && Db.cfg('drivesSyncedAt', '')) Drives.syncAll(null); } catch (e) { console.error('drive sync', e); } // 매일 부서 공유 드라이브 권한 맞추기
  try { Cost.daily(); } catch (e) { console.error('cost daily', e); } // v0.25 완료된 전자결재 지출결의서 → 부서별 사용비용 raw 시트
  dbCommit_(true);
}

// ---------- v0.27 속도 1단계 (2026-12-17): 캐시 유지 트리거 + DB 시트 직접 수정 감지 ----------
/** 쓴 내용을 시트에 반영하고 캐시 버전 마무리 (잠금 풀기 전에 부른다). 실패해도 본 작업은 그대로 */
function dbCommit_(ok) { try { return Db.commit(ok); } catch (e) { console.error('db commit', e); return null; } }
/** 화면이 어느 탭을 읽는지 (boot·대시보드·목록·문서 열기). 쌓기만 하는 기록 탭(NotifyLog 등)은 뺀다 */
var WARM_TABS = ['Users', 'Forms', 'MyLines', 'Teams', 'Config', 'Steps', 'Docs', 'Guides', 'GuideLog', 'MyAddrs', 'Options', 'Requests', 'Orgs', 'History', 'Comments'];
/**
 * 5분마다 (07~23시): 캐시가 비어 있는 탭을 미리 읽어 둔다 → 오래 안 쓰다 들어와도 첫 화면이 빠름.
 * 매시 00~04분·30~34분 회차(또는 force)는 시트를 읽어 캐시와 대조하고 다르면 고친다(안전장치).
 */
function warmCache(force) {
  force = force === true;
  var now = new Date(), h = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H')), m = Number(Utilities.formatDate(now, 'Asia/Seoul', 'mm'));
  if (!force && (h < 7 || h >= 23)) return null;
  var t0 = Date.now(), verify = force || (m % 30) < 5, tabs = null;
  try { tabs = Db.warm(WARM_TABS, verify); } finally { Db.reset(); }
  var prod = null; try { prod = Ship.products().length; } catch (e) { prod = 'err'; }
  var out = { verify: verify, ms: Date.now() - t0, tabs: tabs, shipProducts: prod };
  if (verify) console.log('warmCache ' + JSON.stringify(out));
  return out;
}
/** DB 시트를 사람이 직접 고치면 (설치형 onChange 트리거) 모든 탭 캐시를 비운다. 서버가 쓰는 것은 이 트리거를 부르지 않는다 */
function dbSheetChanged(e) { Db.flush(); dbCommit_(false); }
/** 처음 한 번 (편집기 또는 API perfSetup): warmCache 5분 트리거 + DB 시트 onChange 트리거. 이미 있으면 그대로 */
function perfSetup() {
  var have = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { have[t.getHandlerFunction()] = (have[t.getHandlerFunction()] || 0) + 1; });
  var made = [];
  if (!have.warmCache) { ScriptApp.newTrigger('warmCache').timeBased().everyMinutes(5).create(); made.push('warmCache 5분'); }
  if (!have.dbSheetChanged) { ScriptApp.newTrigger('dbSheetChanged').forSpreadsheet(prop_('DB_ID')).onChange().create(); made.push('dbSheetChanged onChange'); }
  var w = warmCache(true);
  Logger.log('perfSetup: ' + JSON.stringify({ made: made, warm: w }));
  return { made: made, triggers: perfTriggers_(), warm: w };
}
function perfTriggers_() { return ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }); }

/** 편집기에서 직접 실행: 부서별 첨부 공유 드라이브 만들기 + 권한 맞추기 (결과는 실행 로그) */
function testDrives() {
  var r = Drives.syncAll(null);
  Logger.log('공유 드라이브: 만듦 ' + r.created + ', 권한 추가 ' + r.added + ', 변경 ' + r.changed + ', 제거 ' + r.removed + ', 오류 ' + r.errors.length);
  r.errors.forEach(function (e) { Logger.log('오류: ' + e); });
}
/** 편집기에서 직접 실행: 발송리스트 시트 연결 확인 (읽기만) */
function testShip() {
  var me = Db.one('Users', 'email', Session.getEffectiveUser().getEmail().toLowerCase());
  var r = Ship.check({ user: me, email: me.email });
  Logger.log(JSON.stringify({ ok: r.ok, info: r.info, name: r.name, tab: r.tab, rows: r.rows }));
}

/** 권한 승인 창을 다시 띄우거나 연결을 시험할 때 실행 */
function testSetup() {
  Logger.log('DB: ' + Db.ss().getName() + ' / 사용자 ' + Db.rows('Users').length + '명 / 서식 ' + Db.rows('Forms').length + '개');
  Logger.log('CLIENT_ID 설정: ' + (prop_('CLIENT_ID') ? '예' : '아니오') + ' / APP_URL: ' + (prop_('APP_URL') || '(없음)'));
}

var SEED_CONFIG = [
  { key: 'appName', value: '라브 전자결재', note: '화면 이름' },
  { key: 'docPrefix', value: '라브', note: '문서번호 앞자리 (라브-YYYYMMDD-지출-001)' },
  { key: 'financeLabel', value: '협조', note: '재무 자동 단계 이름' },
  { key: 'financePosition', value: 'beforeLast', note: '재무 협조 위치: first / beforeLast(최종결재 바로 앞) / last' },
  { key: 'viewAllTeams', value: '재무팀,인사팀', note: '모든 사업장·부서 문서를 보는 부서(쉼표 구분). 출고요청서(financeHideForms)는 제외' },
  { key: 'financeHideForms', value: 'SHP', note: '재무팀이 전체 열람에서 빼는 서식(쉼표 구분). 기본 SHP=출고요청서' },
  { key: 'financeMode', value: 'OR', note: '재무 협조: OR=재무 담당 중 1명만 승인하면 통과(기본), AND=재무 담당 전원' },
  { key: 'remindDays', value: 2, note: '결재 대기 N일째부터 매일 09:00 리마인드 메일 (0=끔)' },
  { key: 'autoApproveDays', value: 0, note: 'N일 지나면 자동 승인 (0=끔, 재무 협조는 제외)' },
  { key: 'decideRules', value: '', note: '금액별 전결 기준 (추후 입력 예정)' },
  { key: 'guestMode', value: 'off', note: '지메일 처음 로그인: off=최고관리자 승인 후 사용(기본), auto=승인 없이 게스트 공간으로 자동 입장' },
  { key: 'appVersion', value: '0.5.0', note: '현재 버전. 개선 요청을 반영완료로 바꿀 때 기본으로 붙는 버전 표시' },
  { key: 'optionLearnAt', value: 3, note: '드롭다운에 없는 값을 직접 입력해 이 횟수 이상 쓰이면 목록에 자동 추가' }
];

/**
 * 사업장 2개 (플로우 조직도 기준). 서로 분리되어 있고, 참조·협조·결재선은 서로 걸 수 있다.
 *  LAO  라오 = 라이브오랄스(주식회사 라브). 같은 사업장 문서는 서로 보이는 것이 기본, 알림 = 플로우 개인 채팅
 *  LIVE 라이브 = 라이브치과병원 관리부서. 강남점·인천점·주식회사 라브를 관리. 알림 = 구글챗
 */
var SEED_ORGS = [
  { orgId: 'LAO', name: '라오', fullName: '라이브오랄스 (주식회사 라브)', kind: 'business', prefix: '라브', defaultVisibility: 'org', channel: 'flow', managed: [], order: 1, active: 'Y', note: '' },
  { orgId: 'LIVE', name: '라이브', fullName: '라이브치과병원 관리부서', kind: 'admin', prefix: '라이브', defaultVisibility: 'team', channel: 'gchat', managed: ['라이브치과병원 강남점', '라이브치과병원 인천점', '주식회사 라브'], order: 2, active: 'Y', note: '' }
];
var SEED_TEAMS = [
  ['T1', 'LAO', '전략기획팀(개발팀)', 1], ['T2', 'LAO', '디자인팀', 2], ['T3', 'LAO', '영업팀(국내,해외)', 3], ['T4', 'LAO', '마케팅팀', 4], ['T5', 'LAO', '물류팀', 5],
  ['T6', 'LIVE', '인사팀', 6], ['T7', 'LIVE', '재무팀', 7], ['T8', 'LIVE', '시설팀', 8], ['T9', 'LIVE', '기획실', 9]
].map(function (r) { return { company: r[1] === 'LAO' ? '라오' : '라이브', team: r[2], parent: '', leaderEmail: '', order: r[3], teamId: r[0], orgId: r[1], code: String(r[3]), shareTeams: [], visibility: '', active: 'Y' }; });
// 예전 부서 이름 → 새 부서 (기존 사용자 연결용)
var OLD_TEAM_MAP = { '개발팀': 'T1', '디자인팀': 'T2', '국내 영업팀': 'T3', '해외 영업팀': 'T3', '마케팅팀': 'T4', '김포 물류팀': 'T5', '인사팀': 'T6', '재무팀': 'T7', '시설팀': 'T8', '대표': 'T6', '영업지원팀': 'T3' };

// 증빙방식: 마이라이브 라브 1년 사용 빈도 순 (전자세금계산서 404, 카드영수증 384, 증빙없음 214, 기타 192, ...)
var EVIDENCE = ['전자세금계산서', '카드영수증', '증빙없음', '기타', '현금영수증', '간이영수증', '계산서', '종이세금계산서', '사업자지출증빙', '기부영수증', '종이계산서'];

var AMOUNT_LABEL = '금액(원) - 업체: VAT 포함 총액 / 개인: 세전 금액';
/** v0.9 지출결의서 (사용자 요청 2026-12-04): 지출 유형 삭제, 구분은 버튼으로 모두 보이게, 지급처는 부서별 자주 쓰는 순 + '직접 입력' 맨 위,
 *  입금 은행은 직접 입력, '지급 예정일' → '지급 요청일', 내용은 필수 항목 템플릿 */
var EXP_MEMO_TEMPLATE = '■ 사용 내용 (무엇을 · 왜): \n■ 관련 링크 (예: 관리시트 · 플로우 티켓 · 구글챗 링크, 없으면 생략): ';
var EXP_FIELDS = [
  { key: 'category', label: '구분', type: 'select', display: 'chips', inline: true, options: ['일반', '사후보고', '당일', '월말결산', '부서운영비'], required: true, def: '일반' },
  { key: 'acct', label: '결제분류', type: 'combo', list: 'acct', required: true },
  { key: 'payDate', label: '지급 요청일', type: 'date', required: true },
  // v0.10.1: 출금계좌 = 마이라이브 '출금계좌 보기' 목록, 부서별 많이 쓰는 순 (계좌이체·해외이체 줄이 있을 때만 필요)
  { key: 'wdAcct', label: '출금계좌', type: 'wdacct', list: 'wdAcct', byTeam: true },
  // v0.9.9: 지급처 여러 곳 (같은 성격의 비용은 한 장에). 한 줄 = 지급처 · 계좌번호 · 예금주 · 통화 · 금액 · 증빙 · 첨부
  { key: 'payees', label: '지급처', type: 'payees', required: true, list: 'payee', byTeam: true, evidence: EVIDENCE, currencies: ['원화', 'USD', 'CNY', 'JPY', 'EUR'],
    methods: ['계좌이체(국내)', '해외이체', '카드결제'],
    // v0.10.3 카드결제 = 법인사업장카드 / 개인사업장카드 (마이라이브 2026-06~12 결제방식 기준). 값은 '법인 · 신한 6556' 처럼 저장
    cardGroups: { '법인사업장카드 (주식회사 라브)': ['신한 6556', '하나 4150 (김포물류)', '하나 9651', '하나 2111', '하나 3133', '하나 5850', '하나 3758', '기업 2960', '롯데 1411 (강남점)', '롯데 1126 (인천점)'],
      '개인사업장카드 (라이브치과병원 등)': ['강남 신한 6295', '강남 하나 3485', '강남 신한프리미엄 4658', '강남 롯데 1222', '강남 국민 5363', '강남리스 기업 6921', '강남기공소 신한 4490'] },
    columns: [{ key: 'payee', label: '지급처' }, { key: 'method', label: '결제방식' }, { key: 'detail', label: '계좌·카드 정보' }, { key: 'amount', label: '금액' }, { key: 'evidence', label: '증빙' }, { key: 'reason', label: '증빙없음 사유' }, { key: 'files', label: '첨부' }] },
  { key: 'body', label: '내용', type: 'textarea', required: true, template: EXP_MEMO_TEMPLATE, templateReq: ['사용 내용'] },
  { key: 'refs', label: '참조 문서 (발주 사전승인 기안 등)', type: 'docref' }
];
var EXP_TYPE_FIELD = { key: 'expType', label: '지출 유형 (업체 = 사업자등록증 있음·세금계산서 / 개인 = 사업자 없음·원천징수 3.3%)', type: 'select',
  options: ['일반 비용', '공동구매 정산 - 업체', '공동구매 정산 - 개인', '인플루언서 - 업체', '인플루언서 - 개인'], required: true };

/**
 * 입력 칸은 가능한 한 드롭다운으로. type 'combo' = 자주 쓰는 값 드롭다운 + '직접 입력'. list = Options 탭의 목록 이름.
 * def = 새 문서의 기본값, showIf = 조건부 표시.
 */
var SHP_GUIDE_SEQ = '출고 목적을 고르고, 받는 사람(이름·연락처·주소)을 한 줄로 적은 뒤 그 사람에게 보낼 제품을 고르세요. 사람을 추가하면 새 받는 곳, 같은 사람에게 제품을 더 보내려면 "제품 추가"를 누르세요. 결재선은 자동으로 정해져요: 담당 부서장 → 이재명·최정우 대표(동시, 누구나 먼저 결재) (기안자가 부서장이면 부서장 단계는 생략). 상신하면 발송리스트 시트에 "예정"으로 들어가고 최종 승인되면 "승인"으로 바뀝니다. 내용을 고칠 땐 시트가 아니라 이 문서의 "내용 수정"을 쓰세요.';
var SHP_FIELDS = [
  { key: 'category', label: '출고 목적', type: 'select', options: ['공구 샘플', '영업 샘플', '올리브영·쿠팡 납품', '대량납품(송장수량추가가능)', '해외 발송', 'AS 교환', '인플루언서', '기타'], required: true },
  { key: 'reason', label: '구분 상세 (생략 가능)', type: 'text', phBy: { '공구 샘플': '예: 공구 셀러·기간 (포도마미, 12/9~12/11)', '영업 샘플': '예: 영업 대상·내용 (○○몰 입점 제안용)', '올리브영·쿠팡 납품': '예: B2B 출고 내용 (올리브영 정기 발주, PO번호·수량)', '대량납품(송장수량추가가능)': '예: 납품처·PO번호 (○○몰 1,000개, 송장 나눠서 출고)', '해외 발송': '예: 발송 대상·내용 (에어포스트 입고분)', 'AS 교환': '예: 증상·접수 내용 (전동칫솔 방전불량)', '인플루언서': '예: 인스타 계정·협업 내용' }, ph: '공구명, B2B명, 출고처명 등' },
  { key: 'recipients', label: '받는 사람 · 연락처 · 주소 / 제품', type: 'recipients', required: true },
  { key: 'note', label: '배송 요청사항 (생략 가능)', type: 'text' },
  { key: 'method', label: '발송 방법', type: 'select', options: ['택배', '화물·차량', '퀵', '직접 전달'], required: true, def: '택배' },
  { key: 'shipDate', label: '출고 희망일', type: 'date', required: true },
  { key: 'body', label: '메모 (생략 가능)', type: 'textarea' }
];
// 발송리스트 시트 '입력 가이드'의 물품명 (드롭다운 선택지로 넣는다. 목록에 없는 이름도 입력할 수 있다)
var SHIP_PRODUCTS = ["퓨어다이아 치아미백제","퓨어다이아 치아미백제(소프트)","퓨어다이아 치아미백제 기획 세트","퓨어다이아 미백겔 단품","퓨어다이아 미백겔 리필","미백 끝장 세트(올리브영)","퓨어다이아 미백치약","퓨어다이아 미백치약 2개입","퓨어다이아 미백치약(20g)","퓨어다이아 미백치약(20g 5개입)","숨결치약 80g","숨결치약 100g","퓨어브레스 치약","레페티오 펌핑치약","제로워터 고체치약","제로워터 고체치약(120정)","농축가글액","퓨어브레스 오라케어가글","농축가글 키링 10ml","치카퐁(30정)","전동칫솔_그레이","전동칫솔_민트","전동칫솔 추가칫솔모_브라이트모 4개입","전동칫솔 추가칫솔모_데일리모 4개입","전동칫솔 추가칫솔모_딥클린모 4개입","전동칫솔 추가칫솔모_어린이모 4개입","초극세모 칫솔","초극세모 칫솔_민트","초극세모 칫솔_화이트","V컷팅 교정칫솔","V컷팅 교정칫솔_민트","V컷팅 교정칫솔_화이트","어린이 에듀 칫솔_민트","어린이 에듀 칫솔_화이트","어린이 에듀 칫솔 6개입","치간칫솔","오라젯 본체","오라젯 노즐팁 5개입","오라젯 거치대","브리스퍼퓸","키링 스프레이 10ml","퓨어브레스365 구강유산균","퓨어테라피 괄사 혀클리너","혀클리너+버블치약 세트","스펀지 치실","셀프 투스바니쉬(10개입)","셀프 투스바니쉬(5개입)","무타공 칫솔꽂이_그레이","무타공 칫솔꽂이_화이트"];

/**
 * v0.14 기안서 템플릿 (마이라이브 2년 기안 416건 + 부서별 지출 분석, 2026-12-06 사용자 결정).
 * 기안 종류를 고르면 그 종류에 필요한 칸만 보인다(showIf). 제목은 비우면 종류별로 자동(Engine.drfTitle), 자유 기안만 직접 입력.
 * 돈이 나가는 일(급여·세금·자금이동·채용공고 결제 등)은 지출결의서, 출고·샘플·CS 대체품은 출고요청서로 보낸다.
 * 부서별 노출 순서는 나중에 붙인다(사용자: '분석한 팀들은 나중에 다 갖다 붙일 것').
 */
var DRF_COMMON = ['회식', '근무변경·휴직·휴가', '자동이체 신청', '정기결제 요청', '구매·비품·시설', '외근·출장·특근'];
var DRF_DEPT = ['월말결산 보고', '인감·서류 사용', '홍보물품·제휴·기부', '광고·마케팅 집행'];
var DRF_FREE = '자유 기안';
var DRF_BIZ = ['라브', '강남점', '인천점', '강남기공소', '인천기공소', '강남리스', '인천리스', '라이드', '라이브팰리스', '라이유', '라라리스', '라이브바이오'];
function drfIf_(list) { return { field: 'category', eq: [].concat(list) }; }
var DRF_FIELDS = [
  { key: 'category', label: '기안 종류', type: 'select', display: 'chips', required: true, options: DRF_COMMON.concat(DRF_DEPT, [DRF_FREE]),
    groups: [{ label: '공통', options: DRF_COMMON }, { label: '부서 업무', options: DRF_DEPT }, { label: '', options: [DRF_FREE] }] },
  // 회식
  { key: 'dinDate', label: '회식 날짜', type: 'date', required: true, showIf: drfIf_('회식') },
  { key: 'dinPurpose', label: '목적', type: 'select', required: true, options: ['월 정기 회식', '신규 입사자 환영', '목표 달성', '송년·송별', '프로젝트 마무리', '기타'], showIf: drfIf_('회식') },
  { key: 'dinCount', label: '인원(명)', type: 'number', required: true, showIf: drfIf_('회식') },
  { key: 'dinPeople', label: '참석자', type: 'text', required: true, ph: '이름을 쉼표로 (예: 김민주, 장경선, 안준영)', showIf: drfIf_('회식') },
  { key: 'dinPer', label: '인당 예산(원)', type: 'money', showIf: drfIf_('회식') },
  { key: 'dinPlace', label: '장소 (생략 가능)', type: 'text', showIf: drfIf_('회식') },
  // 근무변경·휴직·휴가
  { key: 'lvType', label: '신청 종류', type: 'select', required: true, options: ['근무시간 변경', '근무일수 변경', '단축근무 (임신기·육아기)', '육아휴직', '출산휴가', '무급휴직·병가', '휴직 연장·일정 변경', '기타'], showIf: drfIf_('근무변경·휴직·휴가') },
  { key: 'lvName', label: '대상자 (본인이면 비움)', type: 'text', showIf: drfIf_('근무변경·휴직·휴가') },
  { key: 'lvBefore', label: '변경 전 근무 (요일·시간)', type: 'text', ph: '예: 월~금 09:00~18:00', showIf: drfIf_('근무변경·휴직·휴가') },
  { key: 'lvAfter', label: '변경 후 근무 (요일·시간)', type: 'text', ph: '예: 월~목 09:00~16:00 (휴직이면 비움)', showIf: drfIf_('근무변경·휴직·휴가') },
  // 자동이체 신청 (계좌에서 매달 빠져나가는 고정비 등록)
  { key: 'atKind', label: '신청 구분', type: 'select', display: 'chips', inline: true, required: true, def: '신규 등록', options: ['신규 등록', '금액 변경', '해지'], showIf: drfIf_('자동이체 신청') },
  { key: 'atBiz', label: '사업장', type: 'select', required: true, options: DRF_BIZ, showIf: drfIf_('자동이체 신청') },
  { key: 'atPayee', label: '받는 곳', type: 'text', required: true, ph: '예: 인천기숙사 스카이원, KT, 한울엠에스아이', showIf: drfIf_('자동이체 신청') },
  { key: 'atTarget', label: '대상 (호실·사용자 등)', type: 'text', ph: '예: 라온 510호 / 상담실 업무폰 송예은', showIf: drfIf_('자동이체 신청') },
  { key: 'atDay', label: '이체일', type: 'text', required: true, ph: '예: 매월 25일', showIf: drfIf_('자동이체 신청') },
  { key: 'atAcct', label: '받는 계좌 (은행·계좌번호·예금주)', type: 'text', showIf: drfIf_('자동이체 신청') },
  // 정기결제 요청 (카드로 매달·매년 결제하는 구독·렌탈 등록)
  { key: 'subKind', label: '신청 구분', type: 'select', display: 'chips', inline: true, required: true, def: '신규', options: ['신규', '플랜 변경', '해지'], showIf: drfIf_('정기결제 요청') },
  { key: 'subSvc', label: '서비스·업체', type: 'text', required: true, ph: '예: Claude 팀 플랜, 힉스필드, SK매직 정수기 렌탈', showIf: drfIf_('정기결제 요청') },
  { key: 'subBiz', label: '사업장', type: 'select', required: true, options: DRF_BIZ, showIf: drfIf_('정기결제 요청') },
  { key: 'subCycle', label: '결제 주기', type: 'select', display: 'chips', inline: true, required: true, def: '매월', options: ['매월', '매년', '한 번'], showIf: drfIf_('정기결제 요청') },
  { key: 'subCur', label: '통화', type: 'select', display: 'chips', inline: true, def: '원화', options: ['원화', 'USD'], showIf: drfIf_('정기결제 요청') },
  { key: 'subFx', label: '금액 ($)', type: 'number', reqIf: { field: 'subCur', eq: 'USD' }, showIf: { field: 'subCur', eq: 'USD' } },
  { key: 'subUsers', label: '사용 인원(명)', type: 'number', showIf: drfIf_('정기결제 요청') },
  { key: 'subCard', label: '결제 카드 (끝 4자리)', type: 'text', ph: '예: 하나 3485', showIf: drfIf_('정기결제 요청') },
  // 구매·비품·시설
  { key: 'buyWhy', label: '구매 사유', type: 'select', display: 'chips', inline: true, required: true, options: ['신규·추가', '고장·교체', '수리·공사', '기타'], showIf: drfIf_('구매·비품·시설') },
  { key: 'buyItem', label: '품목', type: 'text', required: true, ph: '예: 신규 입사자 PC, 렉 설치, 환풍기', showIf: drfIf_('구매·비품·시설') },
  { key: 'buyQty', label: '수량', type: 'text', showIf: drfIf_('구매·비품·시설') },
  { key: 'buyVendor', label: '구매처', type: 'text', showIf: drfIf_('구매·비품·시설') },
  // 외근·출장·특근
  { key: 'tripType', label: '구분', type: 'select', display: 'chips', inline: true, required: true, def: '외근', options: ['외근', '출장', '주말·특근'], showIf: drfIf_('외근·출장·특근') },
  { key: 'tripPlace', label: '방문처·장소', type: 'text', required: true, ph: '예: 바이오에스텍 생산 감리, CJ올리브영 본사', showIf: drfIf_('외근·출장·특근') },
  { key: 'tripWho', label: '동행자 (생략 가능)', type: 'text', showIf: drfIf_('외근·출장·특근') },
  { key: 'tripCard', label: '법인카드 반출', type: 'select', display: 'chips', inline: true, def: '불필요', options: ['불필요', '필요'], showIf: drfIf_('외근·출장·특근') },
  // 월말결산 보고 (재무)
  { key: 'clMonth', label: '결산 월', type: 'text', required: true, ph: '예: 2026-11', showIf: drfIf_('월말결산 보고') },
  { key: 'clBiz', label: '사업장', type: 'text', required: true, ph: '예: 라브, 강남점, 강남기공소', showIf: drfIf_('월말결산 보고') },
  // 인감·서류 사용 (예전 날인신청서)
  { key: 'sealKind', label: '사용할 것', type: 'select', required: true, options: ['법인인감', '법인명판', '대표 개인인감', '인감증명서 발급', '서류 반출'], showIf: drfIf_('인감·서류 사용') },
  { key: 'sealBiz', label: '사업장', type: 'select', required: true, options: DRF_BIZ, showIf: drfIf_('인감·서류 사용') },
  { key: 'sealUse', label: '용도·제출처', type: 'text', required: true, ph: '예: 기업은행 대출 연장 서류, 임대차 계약', showIf: drfIf_('인감·서류 사용') },
  { key: 'sealDate', label: '사용일', type: 'date', showIf: drfIf_('인감·서류 사용') },
  // 홍보물품·제휴·기부 (기획실)
  { key: 'prOrg', label: '기관·단체', type: 'text', required: true, ph: '예: 부평구 주민자치회', showIf: drfIf_('홍보물품·제휴·기부') },
  { key: 'prEvent', label: '행사명', type: 'text', showIf: drfIf_('홍보물품·제휴·기부') },
  { key: 'prItems', label: '물품·수량', type: 'text', required: true, ph: '예: 여행용 칫솔치약세트 800개', showIf: drfIf_('홍보물품·제휴·기부') },
  { key: 'prReceipt', label: '기부금 영수증', type: 'select', display: 'chips', inline: true, def: '불필요', options: ['불필요', '필요'], showIf: drfIf_('홍보물품·제휴·기부') },
  // 광고·마케팅 집행 (라브·기획실)
  { key: 'adVendor', label: '업체·인플루언서', type: 'text', required: true, ph: '예: 글로브(대행사), @계정명', showIf: drfIf_('광고·마케팅 집행') },
  { key: 'adChannel', label: '채널', type: 'select', required: true, options: ['인스타그램', '유튜브', '네이버', '메타 광고', '구글 광고', '틱톡', '올리브영', '블로그·체험단', '오프라인 행사', '기타'], showIf: drfIf_('광고·마케팅 집행') },
  { key: 'adDeliver', label: '결과물', type: 'text', ph: '예: 릴스 1편 + 2차 활용 3개월', showIf: drfIf_('광고·마케팅 집행') },
  // 공통 칸 (종류마다 이름·필수가 다름)
  { key: 'startDate', label: '시작일', type: 'date', showIf: drfIf_(['근무변경·휴직·휴가', '외근·출장·특근', '홍보물품·제휴·기부', '광고·마케팅 집행', DRF_FREE]), reqIf: drfIf_(['근무변경·휴직·휴가', '외근·출장·특근']),
    labelMap: { field: 'category', map: { '외근·출장·특근': '날짜', '홍보물품·제휴·기부': '행사일', '광고·마케팅 집행': '집행 시작일' } } },
  { key: 'endDate', label: '종료일', type: 'date', showIf: drfIf_(['근무변경·휴직·휴가', '외근·출장·특근', '광고·마케팅 집행', DRF_FREE]),
    labelMap: { field: 'category', map: { '외근·출장·특근': '끝나는 날 (하루면 비움)', '광고·마케팅 집행': '집행 종료일' } } },
  { key: 'amount', label: '예상 금액(원)', type: 'money', showIf: drfIf_(['회식', '자동이체 신청', '정기결제 요청', '구매·비품·시설', '외근·출장·특근', '홍보물품·제휴·기부', '광고·마케팅 집행', DRF_FREE]),
    reqIf: drfIf_(['회식', '자동이체 신청', '구매·비품·시설', '광고·마케팅 집행']),
    labelMap: { field: 'category', map: { '회식': '총 예산(원)', '자동이체 신청': '월 금액(원)', '정기결제 요청': '금액(원) (달러면 원화 환산, 생략 가능)', '외근·출장·특근': '예상 경비(원) (생략 가능)', '홍보물품·제휴·기부': '물품 금액(원) (생략 가능)', '광고·마케팅 집행': '집행 금액(원)' } } },
  { key: 'body', label: '추가 설명 (생략 가능)', type: 'textarea', reqIf: drfIf_(DRF_FREE), labelMap: { field: 'category', map: { '자유 기안': '내용' } },
    templateBy: { field: 'category', map: { '자유 기안': '■ 목적: \n■ 내용: \n■ 기대 효과: ', '광고·마케팅 집행': '■ 집행 목적·기대 효과: \n■ 진행 방식·일정: ', '월말결산 보고': '■ 결산 요약: \n■ 특이사항: ', '근무변경·휴직·휴가': '■ 사유: ' } } }
];
var DRF_GUIDE = '기안 종류를 고르면 필요한 칸만 나와요. 제목은 비우면 종류별로 자동으로 만들어져요(자유 기안만 직접). 돈이 나가는 일(급여·세금·자금이동·구매 대금)은 지출결의서, 제품 출고·샘플·CS 대체품은 출고요청서로 올려 주세요.';

/** v0.14 급여·인센티브 지출결의서: 인사팀 담당자 전용. 대표 묶음마다 한 장(최정우 = 라브·강남점·강남기공소 / 송은경 = 인천점·인천기공소) */
var PAY_FIELDS = [
  { key: 'payKind', label: '지급 구분', type: 'select', display: 'chips', required: true, options: ['급여·퇴직연금', '인센티브', '상여', '사업소득'] },
  { key: 'ceoGroup', label: '대표 묶음', type: 'select', display: 'chips', required: true, options: ['최정우 대표 (라브·강남점·강남기공소)', '송은경 대표 (인천점·인천기공소)'] },
  { key: 'payMonth', label: '귀속 월', type: 'text', required: true, ph: '예: 2026-11' },
  { key: 'payDate', label: '지급일', type: 'date', required: true },
  { key: 'payRows', label: '지급 내역 (사업장별로 한 줄씩, 개인별 인센티브·사업소득은 사람마다 한 줄)', type: 'table', required: true,
    columns: [
      { key: 'biz', label: '사업장', optionsBy: { field: 'ceoGroup', map: { '최정우 대표 (라브·강남점·강남기공소)': ['라브', '강남점', '강남기공소'], '송은경 대표 (인천점·인천기공소)': ['인천점', '인천기공소'] } } },
      { key: 'kind', label: '구분', options: ['급여', '퇴직연금', '사업소득', '인센티브', '상여', '연말정산 환급'] },
      { key: 'name', label: '받는 사람 (합계면 비움)' },
      { key: 'detail', label: '내용 (예: 고객만족실 인센·TF)' },
      { key: 'amount', label: '금액(원)', money: true },
      { key: 'account', label: '입금 계좌 (은행 · 계좌번호)' },
      { key: 'note', label: '비고' }
    ] },
  { key: 'wdRows', label: '사업장별 출금 통장 (생략 가능)', type: 'table', columns: [{ key: 'biz', label: '사업장', optionsBy: { field: 'ceoGroup', map: { '최정우 대표 (라브·강남점·강남기공소)': ['라브', '강남점', '강남기공소'], '송은경 대표 (인천점·인천기공소)': ['인천점', '인천기공소'] } } }, { key: 'acct', label: '출금 통장 (은행·통장 이름)' }] },
  { key: 'evidence', label: '증빙', type: 'select', display: 'chips', inline: true, def: '원천세', options: ['원천세', '기타'] },
  { key: 'payWay', label: '지급 방식', type: 'select', display: 'chips', inline: true, def: '계좌이체', options: ['계좌이체', '세전 지급 후 급여에서 정산'] },
  { key: 'body', label: '메모 (생략 가능)', type: 'textarea', template: '■ 내용: \n■ 관리시트 링크 (없으면 생략): ' }
];
var PAY_GUIDE = '인사팀 담당자 전용 서식이에요. 대표 묶음(최정우: 라브·강남점·강남기공소 / 송은경: 인천점·인천기공소)을 고르고, 그 묶음의 사업장 지급 내역을 한 장에 모두 넣어 한 번에 올려요. 결재선은 재무 협조 → 대표가 자동으로 들어가고, 문서는 결재선·참조자와 재무·인사만 볼 수 있어요. 제목은 비우면 "[구분] 귀속 월 · 사업장 · 합계"로 자동.';

/** v0.16 재직증명서(국문). 결재 = 인사팀 한 단계(OR): 장경선 대리 · 안준영 팀장 중 먼저 승인하는 사람 */
var CRT_FIELDS = [
  { key: 'purpose', label: '용도', type: 'text', required: true, ph: '예: 은행 대출 신청용' },
  { key: 'recipient', label: '제출처', type: 'text', required: true, ph: '예: 국민은행 강남지점' }
];
var CRT_SEED = {
  formId: 'CRT', name: '재직증명서', kind: '증명', active: 'Y', order: 7, financeCoop: '', attach: 'optional', amountField: '',
  guide: '승인이 끝나면 직인이 찍힌 PDF가 자동으로 만들어져 신청자에게 메일로 갑니다. 인사팀(장경선 대리 · 안준영 팀장) 두 분 중 누구든 먼저 승인하면 바로 내려받을 수 있어요.',
  fields: CRT_FIELDS,
  defaultLine: [{ label: '인사', mode: 'OR', approvers: ['olive@liveliveh.com', 'junyoung4788@liveliveh.com'] }]
};
var SEED_FORMS = [
  {
    formId: 'EXP', name: '지출결의서', kind: '지출', active: 'Y', order: 1, financeCoop: 'Y', attach: 'required_unless:evidence=증빙없음', amountField: 'amount',
    guide: '재무 협조(심미연·김민주3)는 자동으로 붙고 뺄 수 없습니다. 발주 건은 사전승인 기안을 참조 문서로 연결해 주세요.',
    fields: EXP_FIELDS,
    defaultLine: []
  },
  {
    formId: 'DRF', name: '기안서', kind: '기안', active: 'Y', order: 2, financeCoop: '', attach: 'optional', amountField: 'amount',
    guide: DRF_GUIDE,
    fields: DRF_FIELDS,
    defaultLine: []
  },
  {
    formId: 'PAY', name: '급여·인센티브 지출결의서', kind: '지출', active: 'Y', order: 4, financeCoop: 'Y', attach: 'optional', amountField: 'amount',
    guide: PAY_GUIDE,
    fields: PAY_FIELDS,
    defaultLine: []
  },
  {
    formId: 'SHP', name: '출고요청서', kind: '출고', active: 'Y', order: 3, financeCoop: '', attach: 'optional', amountField: '',
    guide: '출고 목적을 고르고, 받는 사람(이름·연락처·주소)을 한 줄로 적은 뒤 그 사람에게 보낼 제품을 고르세요. 사람을 추가하면 새 받는 곳, 같은 사람에게 제품을 더 보내려면 "제품 추가"를 누르세요. 결재선(담당 부서장·최형철·이재명·최정우 결재, 이정호 협조)은 자동 지정되고, 순서 없이 누구든 먼저 결재·전결할 수 있어요. 상신하면 발송리스트 시트에 "예정"으로 들어가고 최종 승인되면 "승인"으로 바뀝니다. 내용을 고칠 땐 시트가 아니라 이 문서의 "내용 수정"을 쓰세요.',
    fields: SHP_FIELDS,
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

/** v0.16 (formsVersion 22): 재직증명서(CRT) 서식 추가. 여러 번 실행해도 안전 */
function upgradeForms22_() {
  if (Number(Db.cfg('formsVersion', 0)) >= 22) return { done: false, version: Number(Db.cfg('formsVersion', 0)) };
  if (!Db.one('Forms', 'formId', 'CRT')) Db.insert('Forms', CRT_SEED);
  Db.setCfg('formsVersion', 22, '서식 항목 버전 (자동)');
  return { done: true, version: 22 };
}

/** v0.17 (formsVersion 23): 재직증명서은 승인 문서가 아니라 '신청 접수·발급'로 바꿈다. 서식 CRT는 비활성화해 대시보드에서 숨긴다 */
function upgradeCert23_() {
  if (Number(Db.cfg('formsVersion', 0)) >= 23) return { done: false, version: Number(Db.cfg('formsVersion', 0)) };
  var crt = Db.one('Forms', 'formId', 'CRT');
  if (crt) Db.update('Forms', crt, { active: 'N' });
  Db.setCfg('formsVersion', 23, '서식 항목 버전 (자동)');
  return { done: true, version: 23 };
}


/** v0.14 (formsVersion 21): 기안서 템플릿 + 인사팀 '급여·인센티브 지출결의서'. 여러 번 실행해도 안전 (웹앱 관리자 API formsUpgrade 로도 실행) */
function upgradeForms14_() {
  if (Number(Db.cfg('formsVersion', 0)) >= 21) return { done: false, version: Number(Db.cfg('formsVersion', 0)) };
  var drf = Db.one('Forms', 'formId', 'DRF');
  if (drf) Db.update('Forms', drf, { fields: DRF_FIELDS, guide: DRF_GUIDE });
  var pay = Db.one('Forms', 'formId', 'PAY'), sp = SEED_FORMS.filter(function (x) { return x.formId === 'PAY'; })[0];
  if (!pay && sp) Db.insert('Forms', sp);
  else if (pay) Db.update('Forms', pay, { fields: PAY_FIELDS, guide: PAY_GUIDE });
  Db.setCfg('formsVersion', 21, '서식 항목 버전 (자동)');
  return { done: true, version: 21 };
}


/**
 * v0.15 사업장별 결제수단(출금계좌·카드) = 구글시트에서 읽어 온다 (2026-12-06 사용자 요청: 재무 담당자가 시트에 입력 → 전자결재에 자동 매칭).
 * 시트 탭: '출금계좌' (사업장 · 통장 이름 · 은행 · 계좌번호 · 예금주 · 메모 · 순서 · 사용) / '카드' (사업장 · 카드사 · 끝 4자리 · 구분 · 사용 부서·사람 · 메모 · 순서 · 사용) / '안내'.
 * 저장: Config payMaster(JSON), payMasterSheetId, payMasterSyncedAt. 출금계좌는 Options wdAcct 목록도 맞춘다(시트에 없는 계좌는 숨김).
 * 10분마다(digestJob) 시트 수정 시각이 마지막 반영보다 뒤면 자동으로 다시 읽는다. 관리자 모드 '사업장 결제수단' 탭에서 바로 불러오기도 됨.
 */
var PayMaster = (function () {
  var ACC_HEAD = ['사업장', '통장 이름', '은행', '계좌번호', '예금주', '메모', '순서', '사용 (Y/N)'];
  var CARD_HEAD = ['사업장', '카드사', '끝 4자리', '구분 (법인/개인사업장)', '사용 부서·사람', '메모', '순서', '사용 (Y/N)'];
  var BIZ_LIST = ['라브', '강남점', '인천점', '강남기공소', '인천기공소', '강남리스', '인천리스', '라이드', '라이브팰리스', '라이유', '라라리스', '라이브바이오', '라이스'];
  function need(c, finOk) { var u = c.user; if (Org.has(u, 'admin') || (finOk && Org.has(u, 'finance'))) return; throw err_('forbidden', '최고관리자' + (finOk ? '·재무' : '') + '만 할 수 있습니다'); }
  function str(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function yes(v) { var t = str(v).toUpperCase(); return t === '' || t === 'Y' || t === 'O' || t === '사용' || t === 'TRUE'; }
  function data() { try { return JSON.parse(Db.cfg('payMaster', '') || 'null'); } catch (e) { return null; } }
  function sheetId() { return String(Db.cfg('payMasterSheetId', '') || ''); }
  function acctLabel(a) { return (a.name + ' (' + [a.bank, a.no].filter(String).join(' ') + ')').slice(0, 60); }
  function cardLabel(k) { return [k.company, k.last4].filter(String).join(' ') + (k.memo ? ' (' + k.memo + ')' : ''); }
  function cardValue(k) { return (k.kind === '법인' ? '법인' : '개인') + ' · ' + (k.biz === '라브' ? '' : k.biz + ' ') + [k.company, k.last4].filter(String).join(' ') + (k.memo ? ' (' + k.memo + ')' : ''); }
  /** 시트 행(머리줄 제외) → 계좌·카드 목록. 오류는 행 번호와 함께 */
  function parse(accRows, cardRows) {
    var errs = [], accounts = [], cards = [], seenA = {}, seenC = {};
    (accRows || []).forEach(function (r, i) {
      var a = { biz: str(r[0]), name: str(r[1]), bank: str(r[2]), no: str(r[3]), holder: str(r[4]), memo: str(r[5]), order: Number(str(r[6])) || 999, on: yes(r[7]) };
      if (!a.biz && !a.name && !a.no) return;
      var n = '출금계좌 ' + (i + 2) + '행';
      if (!a.on) return;
      if (!a.biz) { errs.push(n + ': 사업장이 비었어요'); return; }
      if (!a.no) { errs.push(n + ': 계좌번호가 비었어요'); return; }
      if (!a.name) a.name = a.biz + ' 계좌';
      if (BIZ_LIST.indexOf(a.biz) < 0) errs.push(n + ': 처음 보는 사업장 "' + a.biz + '" (그대로 추가했어요)');
      a.label = acctLabel(a);
      if (seenA[a.label]) { errs.push(n + ': 같은 계좌가 두 번 있어요 (' + a.label + ')'); return; }
      seenA[a.label] = 1; delete a.on; accounts.push(a);
    });
    (cardRows || []).forEach(function (r, i) {
      var k = { biz: str(r[0]), company: str(r[1]), last4: str(r[2]).replace(/\D/g, ''), kind: /법인/.test(str(r[3])) ? '법인' : (str(r[3]) ? '개인사업장' : ''), who: str(r[4]), memo: str(r[5]), order: Number(str(r[6])) || 999, on: yes(r[7]) };
      if (!k.biz && !k.company && !k.last4) return;
      var n = '카드 ' + (i + 2) + '행';
      if (!k.on) return;
      if (!k.biz) { errs.push(n + ': 사업장이 비었어요'); return; }
      if (k.last4.length !== 4) { errs.push(n + ': 끝 4자리를 숫자 4개로 넣어 주세요'); return; }
      if (!k.kind) k.kind = k.biz === '라브' ? '법인' : '개인사업장';
      if (BIZ_LIST.indexOf(k.biz) < 0) errs.push(n + ': 처음 보는 사업장 "' + k.biz + '" (그대로 추가했어요)');
      k.label = cardLabel(k); k.value = cardValue(k);
      if (seenC[k.value]) { errs.push(n + ': 같은 카드가 두 번 있어요 (' + k.label + ')'); return; }
      seenC[k.value] = 1; delete k.on; cards.push(k);
    });
    var byOrder = function (a, b) { return (BIZ_LIST.indexOf(a.biz) + 1 || 99) - (BIZ_LIST.indexOf(b.biz) + 1 || 99) || a.order - b.order; };
    accounts.sort(byOrder); cards.sort(byOrder);
    return { accounts: accounts, cards: cards, errors: errs };
  }
  /** 읽은 결과 저장 + 출금계좌 드롭다운(Options wdAcct) 맞추기 */
  function apply(p, by) {
    if (!p.accounts.length && !p.cards.length) throw err_('invalid', '시트에 계좌·카드가 하나도 없어요. 시트를 채운 뒤 다시 불러와 주세요');
    var t = nowIso_(), have = {}, keep = {}, maxU = 0, add = [];
    Db.rows('Options').forEach(function (o) { if (o.list === 'wdAcct') { have[o.value] = o; maxU = Math.max(maxU, Number(o.uses) || 0); } });
    if (p.accounts.length) {
      p.accounts.forEach(function (a, i) {
        keep[a.label] = 1; var o = have[a.label];
        if (o) { if (String(o.active) === 'N' || !truthy_(o.builtin)) Db.update('Options', o, { active: 'Y', builtin: 'Y', updatedAt: t }); }
        else add.push({ list: 'wdAcct', value: a.label, uses: Math.max(1, maxU - i), builtin: 'Y', active: 'Y', updatedAt: t });
      });
      if (add.length) Db.insertMany('Options', add);
      Object.keys(have).forEach(function (v) { if (!keep[v] && String(have[v].active) !== 'N') Db.update('Options', have[v], { active: 'N', updatedAt: t }); });
    }
    var out = { accounts: p.accounts, cards: p.cards, errors: p.errors, syncedAt: t, by: by || 'system' };
    Db.setCfg('payMaster', JSON.stringify(out), '사업장별 출금계좌·카드 (결제수단 시트에서 자동, 직접 고치지 말 것)');
    Db.setCfg('payMasterSyncedAt', t, '결제수단 시트 마지막 반영 시각');
    return out;
  }
  function readSheet(id) {
    var ss = SpreadsheetApp.openById(id), a = ss.getSheetByName('출금계좌'), k = ss.getSheetByName('카드');
    if (!a && !k) throw err_('invalid', "시트에 '출금계좌'·'카드' 탭이 없어요");
    var rows = function (sh, n) { if (!sh || sh.getLastRow() < 2) return []; return sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues(); };
    return parse(rows(a, ACC_HEAD.length), rows(k, CARD_HEAD.length));
  }
  function sync(d, c) {
    if (c) need(c, true);
    var id = sheetId(); if (!id) throw err_('invalid', '연결된 결제수단 시트가 없어요');
    var r = apply(readSheet(id), c ? c.user.name : 'system');
    return status(r);
  }
  function autoSync() {
    var id = sheetId(); if (!id) return null;
    var last = String(Db.cfg('payMasterSyncedAt', '') || ''), upd = '';
    try { upd = DriveApp.getFileById(id).getLastUpdated().toISOString(); } catch (e) { return null; }
    if (last && upd && upd <= last) return null;
    try { return apply(readSheet(id), 'system'); } catch (e) { Db.setCfg('payMasterError', String(e && e.message || e).slice(0, 300), '결제수단 시트 자동 반영 오류'); return null; }
  }
  function status(r) {
    var id = sheetId(), p = r || data();
    return { sheetId: id, url: id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '', data: p, error: String(Db.cfg('payMasterError', '') || ''),
      finance: Db.rows('Users').filter(function (u) { return u.status === 'active' && Org.has(u, 'finance'); }).map(function (u) { return { email: u.email, name: u.name }; }) };
  }
  function get(d, c) { need(c, true); return status(); }
  /** 시트 만들기: 지금 화면에 있는 계좌·카드로 미리 채워 둔다 (재무 담당자는 고치기만) */
  function create(d, c) {
    need(c);
    if (sheetId() && !d.force) throw err_('invalid', '이미 연결된 시트가 있어요');
    var ss = SpreadsheetApp.create('라브 전자결재 · 사업장 결제수단 (출금계좌·카드)');
    var mk = function (name, head, rows, widths) {
      var sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, head.length).setValues([head]);
      try { sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#eef2ff'); sh.setFrozenRows(1); } catch (e) { /* 서식은 없어도 됨 */ }
      if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows.map(function (r) { var o = head.map(function (_, i) { return r[i] == null ? '' : r[i]; }); return o; }));
      try { (widths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); }); } catch (e) { /* 무시 */ }
      return sh;
    };
    var acc = (d.accounts || []).slice(0, 200).map(function (a, i) { return [str(a.biz), str(a.name), str(a.bank), "'" + str(a.no), '', str(a.memo), i + 1, 'Y']; });
    var cards = (d.cards || []).slice(0, 300).map(function (k, i) { return [str(k.biz), str(k.company), "'" + str(k.last4), str(k.kind) || (str(k.biz) === '라브' ? '법인' : '개인사업장'), '', str(k.memo), i + 1, 'Y']; });
    var guide = [['라브 전자결재 · 사업장 결제수단 시트'], [''], ['1. "출금계좌" 탭: 사업장마다 출금할 통장을 한 줄씩 (통장 이름은 전자결재 목록에 보이는 이름, 예: 라브재무)'], ['2. "카드" 탭: 사업장마다 쓰는 카드를 한 줄씩 (끝 4자리만, 구분 = 법인 또는 개인사업장)'],
      ['3. 안 쓰는 계좌·카드는 지우지 말고 "사용"을 N으로'], ['4. 순서 = 전자결재 드롭다운에서 위에 보일 순서 (작을수록 위)'], ['5. 고치면 10분 안에 전자결재에 자동 반영돼요 (관리자 모드 > 사업장 결제수단 > 지금 불러오기로 바로 반영도 가능)'], [''],
      ['사업장 이름 (이대로 써 주세요): ' + BIZ_LIST.join(', ')]];
    var g = ss.insertSheet('안내'); g.getRange(1, 1, guide.length, 1).setValues(guide);
    mk('출금계좌', ACC_HEAD, acc, [110, 160, 90, 190, 160, 200, 60, 80]);
    mk('카드', CARD_HEAD, cards, [110, 90, 90, 160, 160, 200, 60, 80]);
    try {
      var bizRule = SpreadsheetApp.newDataValidation().requireValueInList(BIZ_LIST, true).setAllowInvalid(true).build(), yn = SpreadsheetApp.newDataValidation().requireValueInList(['Y', 'N'], true).build();
      ['출금계좌', '카드'].forEach(function (n) { var sh = ss.getSheetByName(n); sh.getRange(2, 1, 300, 1).setDataValidation(bizRule); sh.getRange(2, 8, 300, 1).setDataValidation(yn); });
      ss.getSheetByName('카드').getRange(2, 4, 300, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['법인', '개인사업장'], true).build());
      ['출금계좌', '카드'].forEach(function (n) { ss.getSheetByName(n).getRange(2, 3, 300, 1).setNumberFormat('@'); });
      ss.getSheetByName('출금계좌').getRange(2, 4, 300, 1).setNumberFormat('@');
    } catch (e) { /* 드롭다운은 없어도 됨 */ }
    var s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1'); if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
    try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(prop_('ROOT_FOLDER_ID'))); } catch (e) { /* 폴더 없으면 내 드라이브 */ }
    Db.setCfg('payMasterSheetId', ss.getId(), '사업장 결제수단 구글시트 ID');
    try { apply(readSheet(ss.getId()), c.user.name); } catch (e) { /* 비어 있으면 나중에 */ }
    return status();
  }
  /** 이미 있는 시트 주소를 연결 */
  function link(d, c) {
    need(c);
    var m = String(d.url || '').match(/[-\w]{25,}/); if (!m) throw err_('invalid', '구글시트 주소를 붙여 넣어 주세요');
    readSheet(m[0]); // 열 수 있는지·탭 이름 확인
    Db.setCfg('payMasterSheetId', m[0], '사업장 결제수단 구글시트 ID');
    Db.setCfg('payMasterSyncedAt', '', '결제수단 시트 마지막 반영 시각');
    return sync({}, c);
  }
  /** 재무 담당자(finance 역할)에게 편집 권한 */
  function share(d, c) {
    need(c);
    var id = sheetId(); if (!id) throw err_('invalid', '연결된 시트가 없어요');
    var emails = (d.emails && d.emails.length ? d.emails : status().finance.map(function (u) { return u.email; })).filter(function (e) { return /@/.test(e); });
    if (!emails.length) throw err_('invalid', '재무 담당자가 없어요');
    DriveApp.getFileById(id).addEditors(emails);
    return { shared: emails };
  }
  /** 화면용 (boot): 계좌 이름·사업장, 카드 이름·값·사업장 */
  function boot() {
    var p = data(); if (!p) return null;
    return { accounts: (p.accounts || []).map(function (a) { return { biz: a.biz, label: a.label }; }), cards: (p.cards || []).map(function (k) { return { biz: k.biz, label: k.label, value: k.value, kind: k.kind }; }), syncedAt: p.syncedAt };
  }
  return { parse: parse, apply: apply, sync: sync, autoSync: autoSync, get: get, create: create, link: link, share: share, boot: boot, BIZ_LIST: BIZ_LIST };
})();

// ===== ProdMap.gs =====
/**
 * v0.19 상품 매핑 (이카운트 품목 ↔ 이지어드민 상품 ↔ 판매처 매칭) · 2026-12-11
 *
 * 왜: 신규 상품은 "이카운트 품목명 그대로 → 이지어드민 신상품 등록(공급처 자사) → 판매처별 매칭"으로 이어지는데,
 *     매칭이 빠지거나(구성 누락) 이지어드민 상품이 이카운트 품목과 연결이 안 되면 출고·재고가 틀어진다.
 *     세 곳의 데이터를 한 표로 모아 보고, 오류를 찾아 고치고, 새 매칭을 등록 요청하는 화면(#/map)의 서버 쪽.
 *
 * 데이터 = 별도 구글시트 '상품 매핑 DB' (Config prodMapSheetId). 결재 DB(Db SCHEMA)에 넣지 않는다:
 *   매칭이 수천 줄이라 모든 요청의 DB 캐시를 무겁게 만들기 때문. 이 파일이 시트를 직접 읽고 쓴다.
 * 원본 데이터(이카운트 품목·이지어드민 상품·이지어드민 매칭)는 Apps Script가 직접 못 가져온다(두 사이트 모두 로그인 필요).
 *   → 어사이드(브라우저)가 두 사이트에서 읽어 mapImport 로 통째로 바꿔 넣는다 (최고관리자 또는 Config prodMapImporters).
 * 사람이 고치는 것(연결·신규 매칭 요청·오류 예외)은 따로 탭에 쌓이므로 불러오기를 다시 해도 지워지지 않는다.
 */
var ProdMap = (function () {
  var TAB = {
    ec: { name: '이카운트품목', head: ['품목코드', '품목명', '구분', '품목그룹1', '품목그룹2', '품목그룹3', '바코드', '사용'] },
    ez: { name: '이지어드민상품', head: ['상품코드', '상품명', '공급처', '바코드', '연동코드', '등록일', '품절'] },
    mt: { name: '이지어드민매칭', head: ['매칭번호', '판매처', '판매처 상품코드', '판매처 상품명', '판매처 옵션', '상품코드', '상품명', '수량', '등록일', '등록자'] },
    link: { name: '연결', head: ['이지어드민 상품코드', '이카운트 품목코드', '메모', '고친 사람', '고친 시각'] },
    req: { name: '신규매칭', head: ['요청번호', '상태', '판매처', '판매처 상품코드', '판매처 상품명', '판매처 옵션', '구성', '메모', '요청자', '요청 시각', '처리자', '처리 시각'] },
    ign: { name: '오류예외', head: ['오류키', '규칙', '메모', '처리자', '시각', '사용'] },
    log: { name: '불러오기기록', head: ['시각', '처리자', '종류', '건수', '메모'] }
  };
  var REQ_ST = ['대기', '등록완료', '취소'];
  var ss_ = null;

  function str(v) { return String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }
  function sheetId() { return String(Db.cfg('prodMapSheetId', '') || ''); }
  function teamsOk() { return String(Db.cfg('prodMapTeams', '') || ''); }
  /** 볼 수 있는 사람: 최고관리자, 라오(LAO) 사업장 직원, Config prodMapUsers(이메일·이름 쉼표) */
  function ok(c) {
    var u = c && c.user; if (!u || Org.isGuest(u)) return false;
    if (Org.has(u, 'admin')) return true;
    var extra = String(Db.cfg('prodMapUsers', '') || '').split(/[,\s]+/).filter(String);
    if (extra.indexOf(u.email) >= 0 || extra.indexOf(u.name) >= 0) return true;
    var t = teamsOk(); if (t) return t.split(',').map(str).indexOf(str(u.team)) >= 0;
    return u.orgId === 'LAO';
  }
  /** 원본 불러오기(통째로 바꾸기): 최고관리자 또는 Config prodMapImporters */
  function canImport(c) {
    var u = c && c.user; if (!u) return false;
    if (Org.has(u, 'admin')) return true;
    var list = String(Db.cfg('prodMapImporters', '') || '').split(/[,\s]+/).filter(String);
    return list.indexOf(u.email) >= 0 || list.indexOf(u.name) >= 0;
  }
  function need(c) { if (!ok(c)) throw err_('forbidden', '상품 매핑은 라이브오랄스(라오) 직원만 볼 수 있어요'); }

  function book(create) {
    if (ss_) return ss_;
    var id = sheetId();
    if (id) { ss_ = SpreadsheetApp.openById(id); return ss_; }
    if (!create) return null;
    var ss = SpreadsheetApp.create('라브 전자결재 · 상품 매핑 DB (이카운트·이지어드민·판매처 매칭)');
    Object.keys(TAB).forEach(function (k) {
      var sh = ss.insertSheet(TAB[k].name);
      sh.getRange(1, 1, 1, TAB[k].head.length).setValues([TAB[k].head]);
      try { sh.getRange(1, 1, 1, TAB[k].head.length).setFontWeight('bold').setBackground('#eef2ff'); sh.setFrozenRows(1); } catch (e) { /* 서식은 없어도 됨 */ }
    });
    var s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1'); if (s1 && ss.getSheets().length > 1) ss.deleteSheet(s1);
    // 폴더: Config prodMapFolderId (AI TF 폴더) → 없으면 앱 루트 폴더
    var fid = String(Db.cfg('prodMapFolderId', '') || '') || prop_('ROOT_FOLDER_ID');
    try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(fid)); }
    catch (e) { try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(prop_('ROOT_FOLDER_ID'))); } catch (e2) { /* 내 드라이브 */ } }
    Db.setCfg('prodMapSheetId', ss.getId(), '상품 매핑 DB 구글시트 ID (이카운트·이지어드민·판매처 매칭)');
    ss_ = ss; return ss;
  }
  function tab(k) {
    var ss = book(true), sh = ss.getSheetByName(TAB[k].name);
    if (!sh) { sh = ss.insertSheet(TAB[k].name); sh.getRange(1, 1, 1, TAB[k].head.length).setValues([TAB[k].head]); }
    return sh;
  }
  function read(k) {
    var sh = tab(k), n = sh.getLastRow() - 1, w = TAB[k].head.length;
    if (n < 1) return [];
    return sh.getRange(2, 1, n, w).getValues().map(function (r) { return r.map(function (v) { return v instanceof Date ? v.toISOString() : (typeof v === 'string' ? v : (v === '' || v == null ? '' : String(v))); }); });
  }
  /** 탭 전체 바꾸기 (머리줄 유지) */
  function replace(k, rows) {
    var sh = tab(k), w = TAB[k].head.length, old = sh.getLastRow() - 1;
    var vals = rows.map(function (r) { var o = []; for (var i = 0; i < w; i++) { var v = r[i] == null ? '' : r[i]; o.push(cell(v)); } return o; });
    if (vals.length) sh.getRange(2, 1, vals.length, w).setValues(vals);
    if (old > vals.length) {
      var blank = []; for (var i = 0; i < old - vals.length; i++) { var b = []; for (var j = 0; j < w; j++) b.push(''); blank.push(b); }
      sh.getRange(2 + vals.length, 1, blank.length, w).setValues(blank);
    }
  }
  // 시트가 숫자·날짜로 바꾸지 않게 글자로 저장 (00419, 8809…, 2026-12-11 16:02 등)
  function cell(v) { v = v == null ? '' : v; return typeof v === 'string' && (/^[=+\-@]/.test(v) || /^0\d+$/.test(v) || /^\d{9,}$/.test(v) || /^\d{4}-\d{2}-\d{2}/.test(v) || /^\d+(\.\d+)?$/.test(v)) ? "'" + v : v; }
  function append(k, row) { var sh = tab(k); sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row.map(cell)]); }
  /** 첫 칸(키)이 같은 줄을 고치거나 없으면 추가 */
  function upsert(k, key, row) {
    var sh = tab(k), rows = read(k);
    for (var i = 0; i < rows.length; i++) if (str(rows[i][0]) === key) { sh.getRange(i + 2, 1, 1, row.length).setValues([row.map(cell)]); return; }
    append(k, row);
  }
  function blankRows(rows) { return rows.filter(function (r) { return r.some(function (v) { return str(v) !== ''; }); }); }
  function code(v) { v = str(v); return /^\d{1,4}$/.test(v) ? ('00000' + v).slice(-5) : v; } // 시트가 00419를 419로 바꾼 경우 되돌림

  /** 화면 데이터 한 번에 (행 = 배열, 머리줄은 heads) */
  function get(d, c) {
    need(c);
    var id = sheetId();
    var base = { ok: true, canImport: canImport(c), sheetUrl: id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : '', heads: {}, reqStatus: REQ_ST };
    Object.keys(TAB).forEach(function (k) { base.heads[k] = TAB[k].head; });
    if (!id) { base.empty = true; base.ec = []; base.ez = []; base.mt = []; base.link = []; base.req = []; base.ign = []; base.log = []; return base; }
    base.ec = blankRows(read('ec'));
    base.ez = blankRows(read('ez')).map(function (r) { r[0] = code(r[0]); return r; });
    base.mt = blankRows(read('mt')).map(function (r) { r[5] = code(r[5]); return r; });
    base.link = blankRows(read('link')).map(function (r) { r[0] = code(r[0]); return r; });
    base.req = blankRows(read('req'));
    base.ign = blankRows(read('ign')).filter(function (r) { return str(r[5]) !== 'N'; });
    base.log = blankRows(read('log')).slice(-30).reverse();
    return base;
  }

  /** 원본 통째로 바꾸기: d.ec / d.ez / d.mt (있는 것만). 실수로 비우지 않게 최소 건수 확인 */
  function importAll(d, c) {
    if (!canImport(c)) throw err_('forbidden', '원본 불러오기는 최고관리자(또는 지정한 사람)만 할 수 있어요');
    var t = nowIso_(), by = c.user.name, done = {};
    var min = { ec: 20, ez: 20, mt: 50 };
    ['ec', 'ez', 'mt'].forEach(function (k) {
      if (!Array.isArray(d[k])) return;
      var rows = d[k].map(function (r) { return (r || []).map(function (v) { return typeof v === 'number' ? v : str(v); }); }).filter(function (r) { return str(r[0]) || str(r[1]); });
      if (rows.length < min[k] && !d.force) throw err_('invalid', TAB[k].name + ' ' + rows.length + '줄: 너무 적어요(실수 방지). 정말이면 force');
      if (k === 'ez') rows.forEach(function (r) { r[0] = code(r[0]); });
      if (k === 'mt') rows.forEach(function (r) { r[5] = code(r[5]); r[7] = Number(r[7]) || 0; });
      replace(k, rows); done[k] = rows.length;
      append('log', [t, by, TAB[k].name, rows.length, str(d.note || '')]);
    });
    if (Array.isArray(d.links)) { // 처음 한 번: 기존 점검 시트 등에서 가져온 연결 (이미 있는 연결은 그대로 둠)
      var have = {}; read('link').forEach(function (r) { have[code(r[0])] = 1; });
      var add = 0;
      d.links.forEach(function (l) { var ez = code(l.ez), ec = str(l.ec); if (!ez || !ec || have[ez]) return; append('link', [ez, ec, str(l.memo || '불러오기'), by, t]); have[ez] = 1; add++; });
      done.links = add; if (add) append('log', [t, by, '연결(초기)', add, str(d.note || '')]);
    }
    if (!Object.keys(done).length) throw err_('invalid', '불러올 데이터가 없어요');
    return { done: done, sheetUrl: 'https://docs.google.com/spreadsheets/d/' + sheetId() + '/edit' };
  }

  /** 연결 고치기: items [{ez, ec, memo}] (ec 빈칸 = 연결 끊기) */
  function link(d, c) {
    need(c);
    var items = Array.isArray(d.items) ? d.items : [d];
    if (!items.length || items.length > 300) throw err_('invalid', '연결할 항목이 없어요');
    var ec = {}; read('ec').forEach(function (r) { ec[str(r[0])] = 1; });
    var t = nowIso_(), n = 0;
    items.forEach(function (it) {
      var ez = code(it.ez), e = str(it.ec);
      if (!ez) throw err_('invalid', '이지어드민 상품코드가 없어요');
      if (e && !ec[e]) throw err_('invalid', '이카운트에 없는 품목코드예요: ' + e);
      upsert('link', ez, [ez, e, str(it.memo || ''), c.user.name, t]); n++;
    });
    return { saved: n, link: blankRows(read('link')).map(function (r) { r[0] = code(r[0]); return r; }) };
  }

  /** 신규 매칭 등록 요청: {reqId?, shop, shopCode, shopName, shopOpt, items:[{ez, ec, qty}], memo} */
  function reqSave(d, c) {
    need(c);
    var shop = str(d.shop), sc = str(d.shopCode), items = Array.isArray(d.items) ? d.items : [];
    if (!shop) throw err_('invalid', '판매처를 골라 주세요');
    if (!sc && !str(d.shopName)) throw err_('invalid', '판매처 상품코드나 상품명을 넣어 주세요');
    var ezSet = {}; read('ez').forEach(function (r) { ezSet[code(r[0])] = str(r[1]); });
    var clean = [];
    items.forEach(function (it, i) {
      var ez = code(it.ez), q = Number(it.qty);
      if (!ez && !str(it.ec)) return;
      if (!ez) throw err_('invalid', (i + 1) + '번째 구성: 이지어드민 상품코드가 없어요. 이 품목을 먼저 이지어드민에 신상품 등록하고 연결해 주세요');
      if (!ezSet[ez]) throw err_('invalid', (i + 1) + '번째 구성: 이지어드민에 없는 상품코드예요 (' + ez + ')');
      if (!(q > 0) || Math.floor(q) !== q) throw err_('invalid', (i + 1) + '번째 구성: 수량은 1 이상 정수로');
      clean.push({ ez: ez, ec: str(it.ec), qty: q, name: ezSet[ez] });
    });
    if (!clean.length) throw err_('invalid', '구성 품목을 하나 이상 넣어 주세요');
    var t = nowIso_(), id = str(d.reqId);
    var rows = read('req'), old = null, i;
    for (i = 0; i < rows.length; i++) if (str(rows[i][0]) === id) old = rows[i];
    if (id && !old) throw err_('invalid', '요청을 찾을 수 없어요');
    if (old && str(old[1]) !== '대기') throw err_('invalid', '대기 중인 요청만 고칠 수 있어요');
    if (!id) id = 'M' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd').slice(2) + '-' + ('000' + (rows.length + 1)).slice(-3);
    var row = [id, '대기', shop, sc, str(d.shopName), str(d.shopOpt), JSON.stringify(clean), str(d.memo), old ? old[8] : c.user.name, old ? old[9] : t, '', ''];
    upsert('req', id, row);
    return { reqId: id, req: blankRows(read('req')) };
  }
  /** 요청 상태 바꾸기: {ids:[], status} — 이지어드민에 올린 뒤 '등록완료' */
  function reqSet(d, c) {
    need(c);
    var st = str(d.status); if (REQ_ST.indexOf(st) < 0) throw err_('invalid', '상태가 올바르지 않아요');
    var ids = (d.ids || []).map(str), sh = tab('req'), rows = read('req'), t = nowIso_(), n = 0;
    rows.forEach(function (r, i) { if (ids.indexOf(str(r[0])) >= 0) { r[1] = st; r[10] = st === '대기' ? '' : c.user.name; r[11] = st === '대기' ? '' : t; sh.getRange(i + 2, 1, 1, r.length).setValues([r.map(cell)]); n++; } });
    if (!n) throw err_('invalid', '고를 요청이 없어요');
    return { changed: n, req: blankRows(read('req')) };
  }
  /** 오류 예외(문제 아님으로 표시)·되돌리기: {key, rule, memo, on} */
  function ignore(d, c) {
    need(c);
    var key = str(d.key); if (!key) throw err_('invalid', '오류키가 없어요');
    if (d.on !== false && !str(d.memo)) throw err_('invalid', '예외로 두는 이유를 적어 주세요');
    upsert('ign', key, [key, str(d.rule), str(d.memo), c.user.name, nowIso_(), d.on === false ? 'N' : 'Y']);
    return { ign: blankRows(read('ign')).filter(function (r) { return str(r[5]) !== 'N'; }) };
  }
  /** 시트 만들기·연결 (최고관리자) */
  function setup(d, c) {
    if (!Org.has(c.user, 'admin')) throw err_('forbidden', '최고관리자만 할 수 있어요');
    if (d.url) {
      var m = String(d.url).match(/[-\w]{25,}/); if (!m) throw err_('invalid', '구글시트 주소를 붙여 넣어 주세요');
      SpreadsheetApp.openById(m[0]); Db.setCfg('prodMapSheetId', m[0], '상품 매핑 DB 구글시트 ID'); ss_ = null;
    }
    if (d.folderId) Db.setCfg('prodMapFolderId', str(d.folderId), '상품 매핑 DB를 만들 드라이브 폴더 ID');
    book(true); Object.keys(TAB).forEach(tab);
    return { sheetUrl: 'https://docs.google.com/spreadsheets/d/' + sheetId() + '/edit' };
  }
  /** 처음 화면용 (시트 안 읽음) */
  function bootInfo(c) { try { return ok(c) ? { on: true, imp: canImport(c) } : null; } catch (e) { return null; } }

  return { ok: ok, get: get, importAll: importAll, link: link, reqSave: reqSave, reqSet: reqSet, ignore: ignore, setup: setup, bootInfo: bootInfo, TAB: TAB };
})();

// ===== B2b.gs =====
/**
 * B2B 발주 접수함(거래처 업로드, 별도 Apps Script) <-> 전자결재 '공동구매 발주' 문서 (v0.20, 2026-12-11)
 *
 * - 거래처가 접수함에 발주서를 올리면 접수함이 b2bIntake로 이 서버를 불러 문서를 자동 상신한다.
 *   기안자 = 시스템('b2b-intake', 사람 아님). 그래서 결재자가 기안자 본인 자동 승인으로 넘어가지 않는다.
 * - 결재선 = 한 단계 OR: Config b2bApprovers(이름 또는 이메일, 쉼표) 중 누구든 한 명이 승인하면 완료.
 *   비어 있으면 '오미리,장재권'.
 * - 승인·반려·반려 취소는 처리 이력(History)과 결재 칸(Steps)에 남고, 접수함 웹앱(Script Property B2B_PORTAL_URL)으로 바로 알린다.
 *   알림이 실패해도 접수함이 10분마다 b2bStatus로 다시 맞춘다.
 * - 서버 간 호출은 Script Property B2B_SECRET(공유 비밀값)으로 확인한다. 구글 로그인 없음.
 * - 화면의 '새 문서' 서식 목록에는 나오지 않는다(Engine.formAllowed: 시스템만 작성).
 * - 발주 내역에 개인정보(받는 분·연락처·주소)가 있어 문서는 비공개(결재자 + 전체 열람 권한자만).
 */
var B2b = (function () {
  var AUTHOR = 'b2b-intake', FORM = 'B2B', MAX_JSON = 40000;
  var FIELDS = [
    { key: 'partner', label: '거래처', type: 'text', required: true },
    { key: 'receipt', label: '접수번호', type: 'text', required: true },
    { key: 'summary', label: '요약', type: 'text' },
    { key: 'warn', label: '확인 필요', type: 'textarea' },
    { key: 'lines', label: '발주 내역', type: 'table', required: true, columns: [
      { key: 'no', label: '줄' }, { key: 'date', label: '출고 요청일' }, { key: 'seller', label: '하위판매처' },
      { key: 'name', label: '받는 분' }, { key: 'phone', label: '연락처' }, { key: 'addr', label: '주소' },
      { key: 'item', label: '품목' }, { key: 'qty', label: '수량' }, { key: 'price', label: '납품가', money: true },
      { key: 'amount', label: '판매 금액', money: true }, { key: 'note', label: '비고·메모' }, { key: 'warn', label: '확인' }
    ] }
  ];
  var GUIDE = '거래처가 B2B 발주 접수함에 올린 발주서로 자동 작성되는 문서입니다. 결재자 중 누구든 한 명이 확인하고 승인하면 완료되고(접수함 상태 = 승인), 반려하면 접수함도 반려로 바뀝니다. 원본 엑셀은 첨부 링크에 있습니다.';
  var SEED = { formId: FORM, name: '공동구매 발주', kind: '발주', active: 'Y', order: 90, financeCoop: '', attach: 'optional', amountField: '', guide: GUIDE, fields: FIELDS, defaultLine: [] };

  /** 서식 행이 없으면 만들고, 있으면 칸·안내만 맞춘다 */
  function ensureForm() {
    var f = Db.one('Forms', 'formId', FORM);
    if (!f) { Db.insert('Forms', SEED); return 'created'; }
    if (JSON.stringify(f.fields) !== JSON.stringify(FIELDS) || f.guide !== GUIDE || !truthy_(f.active)) {
      Db.update('Forms', f, { fields: FIELDS, guide: GUIDE, active: 'Y', name: SEED.name, kind: SEED.kind });
      return 'updated';
    }
    return 'ok';
  }

  /** 결재자 이메일 목록 (사용 중인 회사 사람만) */
  function approvers() {
    var want = String(Db.cfg('b2bApprovers', '') || '오미리,장재권').split(/[,\n]+/).map(function (s) { return s.trim(); }).filter(String);
    var users = Db.rows('Users').filter(function (u) { return u.status === 'active' && !Org.isGuest(u); }), out = [];
    want.forEach(function (w) {
      var hit = users.filter(function (u) { return String(u.email).toLowerCase() === w.toLowerCase() || u.name === w; });
      if (hit.length > 1) { var sales = hit.filter(function (u) { return /영업/.test(u.team || ''); }); if (sales.length) hit = sales; }
      hit.forEach(function (u) { if (out.indexOf(u.email) < 0) out.push(u.email); });
    });
    return out;
  }

  /** 시스템 기안자 실행 정보. 사업장·부서는 첫 결재자를 따른다(문서번호 머리말·열람 범위) */
  function sysCtx(aps) {
    var u0 = Db.one('Users', 'email', aps[0]) || {};
    var user = { email: AUTHOR, name: 'B2B 발주 접수함', company: u0.company || '', team: u0.team || '', title: '', isLeader: '', roles: '', status: 'active', orgId: u0.orgId || '', teamId: u0.teamId || '', notify: {} };
    return { email: AUTHOR, name: user.name, user: user, system: true };
  }

  function checkSecret(req) {
    var s = prop_('B2B_SECRET');
    if (!s || String(req.secret || '') !== s) throw err_('forbidden', '접수함 연결 키가 맞지 않습니다');
  }

  function findByReceipt(receipt) {
    return Db.rows('Docs').filter(function (x) { return x.formId === FORM && x.status !== 'deleted' && (x.data || {}).receipt === receipt; })[0] || null;
  }

  function cut(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }

  /** 접수함 → 문서 자동 상신. 같은 접수번호로 다시 오면 새로 만들지 않고 기존 문서를 돌려준다(재시도 안전) */
  function intake(req) {
    var d = req.data || {}, receipt = cut(d.receipt, 60);
    if (!receipt) throw err_('invalid', '접수번호가 없습니다');
    ensureForm();
    var old = findByReceipt(receipt);
    if (old) return info(old);
    var aps = approvers();
    if (!aps.length) throw err_('invalid', '결재자(Config b2bApprovers)가 전자결재 사용자에 없습니다');
    var lines = (Array.isArray(d.lines) ? d.lines : []).map(function (r) {
      r = r || {};
      return { no: cut(r.no, 6), date: cut(r.date, 20), seller: cut(r.seller, 40), name: cut(r.name, 40), phone: cut(r.phone, 30), addr: cut(r.addr, 200),
        item: cut(r.item, 120), qty: cut(r.qty, 10), price: cut(r.price, 15).replace(/[^\d.-]/g, ''), amount: cut(r.amount, 15).replace(/[^\d.-]/g, ''), note: cut(r.note, 200), warn: cut(r.warn, 200) };
    });
    if (!lines.length) throw err_('invalid', '발주 줄이 없습니다');
    var total = lines.length, more = '';
    while (lines.length > 1 && JSON.stringify(lines).length > MAX_JSON) lines.pop(); // 시트 한 칸 한도(5만 자) 안으로
    if (lines.length < total) more = '\n문서에는 ' + lines.length + '줄까지만 넣었습니다. 나머지 ' + (total - lines.length) + '줄은 원본 파일과 접수함 시트에서 확인해 주세요.';
    var partner = cut(d.partner, 40);
    var data = { partner: partner, receipt: receipt, summary: cut(d.summary, 300), warn: (cut(d.warn, 3000) + more).trim(), lines: lines, sheetUrl: cut(d.sheetUrl, 300) };
    var files = [];
    if (/^https:\/\/(drive|docs)\.google\.com\//.test(String(d.fileUrl || ''))) files.push({ kind: 'link', url: String(d.fileUrl), name: cut(d.fileName, 120) || '발주서 원본' });
    if (/^https:\/\/(drive|docs)\.google\.com\//.test(data.sheetUrl)) files.push({ kind: 'link', url: data.sheetUrl, name: 'B2B 발주 접수함 시트' });
    var title = '[공동구매 발주] ' + partner + ' ' + total + '줄 · ' + receipt;
    var c = sysCtx(aps);
    var g = Engine.submit({ formId: FORM, title: title, data: data, files: files, cc: [], line: [{ label: '확인', mode: 'OR', approvers: aps }] }, c);
    var x = Db.one('Docs', 'docId', g.doc.docId);
    Db.update('Docs', x, { visibility: 'private', shareWith: [] });
    return info(Db.one('Docs', 'docId', x.docId));
  }

  /** 문서 결과 요약 (접수함에 넘기는 값) */
  function info(x) {
    var st = Db.find('Steps', 'docId', x.docId);
    var by = st.filter(function (r) { return r.status === 'approved' && r.approver !== x.author; })[0];
    var rej = st.filter(function (r) { return r.status === 'rejected'; })[0];
    var r = x.status === 'rejected' ? rej : x.status === 'done' ? by : null;
    var url = prop_('APP_URL') ? prop_('APP_URL') + '#/doc/' + x.docId : '';
    return { receipt: (x.data || {}).receipt || '', docId: x.docId, docNo: x.docNo, url: url, status: x.status,
      byName: r ? r.approverName : '', by: r ? r.approver : '', at: r ? (r.actedAt || x.doneAt || '') : '', comment: r ? String(r.comment || '') : '' };
  }

  /** 접수함이 상태를 물을 때: receipts 또는 docIds */
  function status(req) {
    var d = req.data || {}, want = {}, out = [];
    (d.receipts || []).forEach(function (k) { want['r:' + k] = 1; });
    (d.docIds || []).forEach(function (k) { want['d:' + k] = 1; });
    Db.rows('Docs').forEach(function (x) {
      if (x.formId !== FORM) return;
      if (want['d:' + x.docId] || want['r:' + (x.data || {}).receipt]) out.push(info(x));
    });
    return { items: out };
  }

  /** 서버 간 호출 입구 (Code.gs doPost가 로그인 확인 전에 넘김) */
  function serve(req) {
    checkSecret(req);
    if (req.action === 'b2bIntake') return intake(req);
    if (req.action === 'b2bStatus') return status(req);
    throw err_('unknown_action', '알 수 없는 요청입니다');
  }

  /** 결재 결과를 접수함에 바로 알림 (Ship.onEvent에서 부름). 실패해도 결재는 그대로, 접수함이 10분마다 다시 맞춤 */
  function onEvent(d, ev) {
    if (!d || d.formId !== FORM) return;
    if (['done', 'reject', 'unreject', 'withdraw'].indexOf(ev) < 0) return;
    var url = prop_('B2B_PORTAL_URL');
    if (!url) return;
    try {
      UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        payload: JSON.stringify({ action: 'b2bDecision', secret: prop_('B2B_SECRET'), items: [info(d)] }) });
    } catch (e) { console.error('b2b push', e); }
  }

  return { ensureForm: ensureForm, approvers: approvers, serve: serve, onEvent: onEvent, info: info, AUTHOR: AUTHOR, FORM: FORM };
})();

// ===== Hosp.gs =====
/**
 * v0.26 라이브치과병원(강남점·인천점) 출고요청 자동 상신 (2026-12-16)
 *
 * 흐름
 *  병원 자체 전자결재(송원장 구현)가 입력 시트(Config hospSheetId)의 지점 탭('강남점'·'인천점')에 줄을 쓴다.
 *  → 평일 13:45(Config hospTimes, 2026-12-16 사용자 결정: 하루 1번) 이후 첫 digestJob(10분마다)에서 지점별로 새 줄을 모아 출고요청서(SHP) 1건씩 자동 상신
 *  → 상신과 동시에 기존 발송리스트에 '예정'으로 들어감(Ship.sync, I열 구분 = '병원 출고(라이브치과 강남점)')
 *  → 결재선 = Config hospLine(기본 '이재명,최정우') 차례 결재. 최종 승인되면 발송리스트 '승인'
 *  → 이지어드민 송장생성 루틴(Aside, 평일 10·14시)이 '라이브치과' 판매처로 올린다(병원 건은 최종 승인된 것만).
 *  → 결과(상신·승인·반려·회수)는 입력 시트의 X·Y·Z열에 되돌려 쓴다.
 *
 * 입력 시트 지점 탭 열 (발송리스트와 같은 A~Q + 금액 R~W + 라브 처리 X~Z)
 *  병원이 쓰는 칸: A 물품명 · B 수량 · D 이름(요청 직원) · E 연락처 · H 요청사항 · J 병원 결재 상태 · N 병원 전자결재 문서번호 · P 품번(선택)
 *  라브(이 서버)가 쓰는 칸: G 주소·I 구분(비어 있으면 지점 고정값) · X 라브 출고요청서 번호 · Y 라브 처리 상태 · Z 라브 처리 시각
 *  가져가는 줄: A·B가 있고, Y가 비었고, J가 예정·반려·취소·회수·보류가 아닌 줄. Y를 지우면 다음 회차에 다시 가져간다.
 *
 * 받는 곳 = 지점 고정 주소. '지점 정보' 탭(지점 | 구분 | 받는 분 | 연락처 | 주소 | 탭 이름)이 있으면 그 값, 없으면 아래 기본값.
 * 기안자 = 시스템 'hosp-intake'(사람 아님, 알림 없음). 기안자 본인 자동 승인이 생기지 않는다.
 */
var Hosp = (function () {
  var AUTHOR = 'hosp-intake', AUTHOR_NAME = '라이브치과 발주';
  var C = { name: 1, qty: 2, rname: 4, phone: 5, addr: 7, note: 8, gubun: 9, hstat: 10, hno: 14, code: 16, docNo: 24, state: 25, at: 26 };
  var WIDTH = 26;
  var HEAD = { 24: '라브 출고요청서', 25: '라브 처리 상태', 26: '라브 처리 시각' };
  var DEF_SITES = [
    { site: '강남점', label: '라이브치과 강남점', rname: '라이브치과병원 강남점', phone: '02-508-2279', addr: '서울특별시 강남구 논현로105길 48 라이브빌딩 1,2층', tab: '강남점' },
    { site: '인천점', label: '라이브치과 인천점', rname: '라이브치과병원 인천점', phone: '032-502-2279', addr: '인천광역시 부평구 부평대로 52 라이브빌딩 2,3층', tab: '인천점' }
  ];
  var SKIP_J = /^(예정|반려|취소|회수|보류)/;
  var bookHook = null; // 자동 테스트용

  function s(v) { return String(v == null ? '' : v).trim(); }
  function kst(fmt, d) { return Utilities.formatDate(d || new Date(), 'Asia/Seoul', fmt); }
  function on() { return truthy_(Db.cfg('hospOn', '')) || Db.cfg('hospOn', '') === 'on'; }
  function book() {
    if (bookHook) return bookHook();
    var id = s(Db.cfg('hospSheetId', ''));
    if (!id) throw err_('invalid', '병원 입력 시트(Config hospSheetId)가 지정되지 않았습니다');
    return SpreadsheetApp.openById(id);
  }
  function sheetUrl() { var id = s(Db.cfg('hospSheetId', '')); return id ? 'https://docs.google.com/spreadsheets/d/' + id + '/edit' : ''; }

  /** 지점 목록: 기본값 + '지점 정보' 탭 덮어쓰기 */
  function sites(ss) {
    var out = DEF_SITES.map(function (x) { return JSON.parse(JSON.stringify(x)); });
    try {
      var t = ss.getSheetByName('지점 정보');
      if (t && t.getLastRow() > 1) {
        t.getRange(2, 1, t.getLastRow() - 1, 6).getValues().forEach(function (r) {
          var k = s(r[0]); if (!k) return;
          var o = out.filter(function (x) { return x.site === k; })[0];
          if (!o) { o = { site: k, label: '라이브치과 ' + k, rname: '라이브치과병원 ' + k, phone: '', addr: '', tab: k }; out.push(o); }
          if (s(r[1])) o.label = s(r[1]); if (s(r[2])) o.rname = s(r[2]); if (s(r[3])) o.phone = s(r[3]);
          if (s(r[4])) o.addr = s(r[4]); if (s(r[5])) o.tab = s(r[5]);
        });
      }
    } catch (e) { /* 기본값 사용 */ }
    return out.filter(function (x) { return x.addr; });
  }

  /** 결재자: Config hospLine (이름 또는 이메일, 쉼표, 적힌 순서대로 차례 결재) */
  function approvers() {
    var want = String(Db.cfg('hospLine', '') || '이재명,최정우').split(/[,\n]+/).map(s).filter(String);
    var users = Db.rows('Users').filter(function (u) { return u.status === 'active' && !Org.isGuest(u); }), out = [];
    want.forEach(function (w) {
      var hit = users.filter(function (u) { return String(u.email).toLowerCase() === w.toLowerCase() || u.name === w; })[0];
      if (hit && out.indexOf(hit.email) < 0) out.push(hit.email);
    });
    return out;
  }
  function line(aps) {
    return aps.map(function (e, i) { return { label: i === aps.length - 1 && aps.length > 1 ? '대표' : '결재', mode: 'AND', approvers: [e] }; });
  }
  /** 시스템 기안자. 사업장·부서는 첫 결재자를 따른다(문서번호 머리말 = 라브) */
  function sysCtx(aps) {
    var u0 = Db.one('Users', 'email', aps[0]) || {};
    var user = { email: AUTHOR, name: AUTHOR_NAME, company: u0.company || '', team: u0.team || '', title: '', isLeader: '', roles: '', status: 'active', orgId: u0.orgId || '', teamId: u0.teamId || '', notify: {} };
    return { email: AUTHOR, name: AUTHOR_NAME, user: user, system: true, fixedLine: true };
  }

  function qtyOf(v) { var n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return n > 0 ? n : 0; }
  function ensureCols(t) {
    if (t.getMaxColumns && t.getMaxColumns() < WIDTH && t.insertColumnsAfter) t.insertColumnsAfter(t.getMaxColumns(), WIDTH - t.getMaxColumns());
    var h = t.getRange(1, C.docNo, 1, 3).getValues()[0];
    if (!s(h[0]) || !s(h[1]) || !s(h[2])) t.getRange(1, C.docNo, 1, 3).setValues([[HEAD[24], HEAD[25], HEAD[26]]]);
  }
  function readRows(t) {
    var last = t.getLastRow();
    if (last < 2) return [];
    return t.getRange(2, 1, last - 1, WIDTH).getValues().map(function (v, i) { return { row: i + 2, v: v }; });
  }
  function marked(t, mark) { return readRows(t).filter(function (r) { return s(r.v[C.state - 1]) === mark; }).map(function (r) { return r.row; }); }

  /** 한 지점 탭에서 새 줄 고르기 */
  function pick(t, st, names) {
    var ok = [], bad = [];
    readRows(t).forEach(function (r) {
      var v = r.v, name = s(v[C.name - 1]).replace(/\s+/g, ' ');
      if (!name && !s(v[C.qty - 1])) return;             // 빈 줄
      if (s(v[C.state - 1])) return;                       // 이미 처리(또는 오류 표시)
      if (SKIP_J.test(s(v[C.hstat - 1]))) return;          // 병원 결재가 아직이거나 취소
      var qty = qtyOf(v[C.qty - 1]), miss = [];
      if (!name) miss.push('물품명 없음');
      if (!qty) miss.push('수량 없음');
      if (name && names && !names[name]) miss.push('목록에 없는 물품명(' + name + ')');
      var rname = s(v[C.rname - 1]), phone = telOf(v[C.phone - 1]);
      if (!rname) miss.push('이름(작성자) 없음');
      if (!s(v[C.phone - 1])) miss.push('연락처 없음'); else if (!phone) miss.push('연락처 형식 오류(' + s(v[C.phone - 1]) + ')');
      if (miss.length) { bad.push({ row: r.row, why: miss.join(', ') }); return; }
      ok.push({ row: r.row, name: name, qty: qty, rname: rname, phone: phone, note: s(v[C.note - 1]), hno: s(v[C.hno - 1]),
        fillAddr: !s(v[C.addr - 1]), fillGubun: !s(v[C.gubun - 1]) });
    });
    return { ok: ok, bad: bad };
  }
  /** 연락처: 숫자 9~11자리, 0으로 시작(시트가 앞 0을 지운 숫자면 붙임) → 010-1234-5678 꼴. 아니면 '' */
  function telOf(v) {
    var d = String(v == null ? '' : v).replace(/\D/g, '');
    if (/^1\d{8,9}$/.test(d)) d = '0' + d;
    if (!/^0\d{8,10}$/.test(d)) return '';
    if (/^02/.test(d)) return d.length === 9 ? d.replace(/^(02)(\d{3})(\d{4})$/, '$1-$2-$3') : d.replace(/^(02)(\d{4})(\d{4})$/, '$1-$2-$3');
    return d.length === 10 ? d.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3') : d.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3');
  }
  /** Config hospTimes: '13:45'가 시트에서 시간(Date)으로 바뀌어도 HH:mm으로 읽음. 기본 13:45 하루 1번 */
  function times() {
    var v = Db.cfg('hospTimes', '');
    if (v instanceof Date) return [Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm')];
    return uniq(String(v || '13:45').split(',').map(s).filter(String).map(function (x) { return x.length === 4 ? '0' + x : x; })).sort();
  }
  /** 최고관리자: 지점 탭 입력 규칙 - D 이름·E 연락처 필수(머리글 표시·비면 빨간 칸), E 연락처 형식 검사(틀리면 거부), E 텍스트 서식 */
  function format() {
    var ss = book(), out = [];
    sites(ss).forEach(function (st) {
      var t = ss.getSheetByName(st.tab); if (!t || !t.setConditionalFormatRules) { out.push({ tab: st.tab, ok: false }); return; }
      var n = Math.max(t.getMaxRows() - 1, 1);
      t.getRange(1, C.rname).setValue('이름 (필수)').setNote('병원 발주 담당자(작성자) 이름. 비우면 라브 자동 상신에서 오류 처리됩니다.');
      t.getRange(1, C.phone).setValue('연락처 (필수)').setNote('작성자 연락처. 예: 010-1234-5678 / 02-508-2279. 형식이 틀리면 입력이 거부됩니다.');
      var e = t.getRange(2, C.phone, n, 1);
      e.setNumberFormat('@');
      e.setDataValidation(SpreadsheetApp.newDataValidation().requireFormulaSatisfied('=OR(E2="",REGEXMATCH(TO_TEXT(E2),"^0[0-9]{1,2}-?[0-9]{3,4}-?[0-9]{4}$"))').setAllowInvalid(false).setHelpText('연락처 형식: 010-1234-5678 / 02-508-2279').build());
      var rules = (t.getConditionalFormatRules() || []).filter(function (r) { var f = r.getBooleanCondition && r.getBooleanCondition(); var v0 = f ? String((f.getCriteriaValues() || [])[0] || '') : ''; return !/^=AND\(\$A2<>"",[DE]2=""\)$/.test(v0); });
      rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($A2<>"",D2="")').setBackground('#f4c7c3').setRanges([t.getRange(2, C.rname, n, 1)]).build());
      rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($A2<>"",E2="")').setBackground('#f4c7c3').setRanges([t.getRange(2, C.phone, n, 1)]).build());
      t.setConditionalFormatRules(rules);
      out.push({ tab: st.tab, ok: true, rows: n });
    });
    return { sites: out };
  }
  function uniq(a) { var o = []; a.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; }

  function submitDoc(st, rows, aps) {
    var refs = uniq(rows.map(function (p) { return p.hno; })), notes = uniq(rows.map(function (p) { return p.note; }));
    var items = rows.map(function (p) { return { name: p.name, qty: String(p.qty), rname: p.rname, phone: p.phone, addr: st.addr }; });
    var url = sheetUrl();
    var data = {
      category: '병원 출고', reason: st.label, items: items, note: notes.join(' / ').slice(0, 300), method: '택배', shipDate: kst('yyyy-MM-dd'),
      body: '라이브치과병원 ' + st.site + ' 출고 요청 (병원 전자결재 → 입력 시트 → 자동 상신, ' + rows.length + '줄)\n병원 결재 문서번호: ' + (refs.join(', ') || '-') + (url ? '\n입력 시트: ' + url : ''),
      hosp: { site: st.site, tab: st.tab, refs: refs, rows: rows.length }
    };
    var files = url ? [{ kind: 'link', url: url, name: '라이브치과 발주 입력 시트' }] : [];
    var g = Engine.submit({ formId: 'SHP', title: '', data: data, files: files, cc: [], line: line(aps) }, sysCtx(aps));
    return Db.one('Docs', 'docId', g.doc.docId);
  }

  /**
   * 지점별로 새 줄을 모아 출고요청서 상신. opt.dry = 고르기만(시트·문서 안 바꿈), opt.site = 그 지점만
   * 돌려줌: { at, sites:[{ site, tab, picked, bad:[{row,why}], docNo, docId, error }] }
   */
  function run(opt) {
    opt = opt || {};
    var out = { at: kst('yyyy-MM-dd HH:mm'), dry: !!opt.dry, sites: [] };
    var ss = book(), aps = approvers();
    if (aps.length < 1) throw err_('invalid', '결재자(Config hospLine)가 전자결재 사용자에 없습니다');
    var names = null; try { var pl = Ship.productNames(); if (pl.length) { names = {}; pl.forEach(function (n) { names[n] = 1; }); } } catch (e) { names = null; }
    sites(ss).forEach(function (st) {
      if (opt.site && opt.site !== st.site) return;
      var r = { site: st.site, tab: st.tab, picked: 0, bad: [], docNo: '', docId: '', error: '' };
      out.sites.push(r);
      var t = ss.getSheetByName(st.tab);
      if (!t) { r.error = '탭 없음: ' + st.tab; return; }
      var p = pick(t, st, names);
      r.picked = p.ok.length; r.bad = p.bad;
      if (opt.dry) { r.rows = p.ok.map(function (x) { return { row: x.row, name: x.name, qty: x.qty, rname: x.rname, hno: x.hno }; }); return; }
      ensureCols(t);
      var stamp = kst('yyyy-MM-dd HH:mm');
      p.bad.forEach(function (b) { t.getRange(b.row, C.state, 1, 2).setValues([['오류: ' + b.why, stamp]]); });
      if (!p.ok.length) return;
      var mark = '처리 중 ' + kst('MMddHHmm') + '-' + st.site;
      p.ok.forEach(function (x) {
        t.getRange(x.row, C.state, 1, 1).setValue(mark);
        if (x.fillAddr) t.getRange(x.row, C.addr, 1, 1).setValue(st.addr);
        if (x.fillGubun) t.getRange(x.row, C.gubun, 1, 1).setValue(st.label);
      });
      try {
        var d = submitDoc(st, p.ok, aps);
        r.docNo = d.docNo; r.docId = d.docId;
        marked(t, mark).forEach(function (row) { t.getRange(row, C.docNo, 1, 3).setValues([[d.docNo, '상신(결재 중)', stamp]]); });
      } catch (e) {
        r.error = String(e && e.message || e).slice(0, 200);
        marked(t, mark).forEach(function (row) { t.getRange(row, C.state, 1, 2).setValues([['오류: ' + r.error, stamp]]); });
      }
    });
    if (!opt.dry) Db.setCfg('hospLastRun', JSON.stringify(out.sites.map(function (x) { return { site: x.site, picked: x.picked, bad: x.bad.length, docNo: x.docNo, error: x.error }; })).slice(0, 480) + ' @' + out.at, '병원 출고 자동 상신 마지막 결과 (자동)');
    return out;
  }

  /** digestJob(10분마다)이 부름: 평일, 정해진 시각이 지났고 그 회차를 아직 안 돌렸으면 한 번 실행 */
  function tick(now) {
    if (!on() || !s(Db.cfg('hospSheetId', '')) && !bookHook) return null;
    now = now || new Date();
    var dow = new Date(now.getTime() + 9 * 3600000).getUTCDay(); // 0=일 … 6=토 (한국 시간)
    if (dow === 0 || dow === 6) return null;                      // 주말은 입력만, 처리는 평일
    var hm = kst('HH:mm', now), day = kst('yyyyMMdd', now), slot = '';
    times().forEach(function (x) { if (hm >= x) slot = x; });
    if (!slot) return null;
    var key = day + ' ' + slot;
    if (s(Db.cfg('hospLastSlot', '')) >= key) return null;
    Db.setCfg('hospLastSlot', key, '병원 출고 자동 상신 마지막 회차 (자동)');
    return run({});
  }

  /** 결재 결과 → 입력 시트 Y·Z (Ship.onEvent가 부름) */
  function onEvent(d, ev) {
    var h = d && d.formId === 'SHP' && d.data && d.data.hosp;
    if (!h || ev === 'submit' || ev === 'edit') return;
    var st = ({ done: '승인', reject: '반려', unreject: '상신(결재 중)', withdraw: '회수' })[ev];
    if (!st) return;
    if (ev === 'reject') {
      var rj = Db.find('Steps', 'docId', d.docId).filter(function (r) { return r.status === 'rejected'; })[0];
      if (rj) st = ('반려 (' + rj.approverName + (s(rj.comment) ? ': ' + s(rj.comment) : '') + ')').slice(0, 200);
    }
    try {
      var t = book().getSheetByName(h.tab); if (!t) return;
      var stamp = kst('yyyy-MM-dd HH:mm');
      readRows(t).forEach(function (r) { if (s(r.v[C.docNo - 1]) === d.docNo) t.getRange(r.row, C.state, 1, 2).setValues([[st, stamp]]); });
    } catch (e) { console.error('hosp onEvent', e); }
  }

  /** 최고관리자: 연결 확인 (읽기만) */
  function check() {
    var r = { on: on(), sheetUrl: sheetUrl(), times: times().join(','), lastSlot: Db.cfg('hospLastSlot', ''), lastRun: Db.cfg('hospLastRun', ''), approvers: approvers().map(function (e) { var u = Db.one('Users', 'email', e); return u ? u.name : e; }), sites: [] };
    try {
      var ss = book();
      sites(ss).forEach(function (st) { var t = ss.getSheetByName(st.tab); r.sites.push({ site: st.site, tab: st.tab, ok: !!t, rows: t ? Math.max(0, t.getLastRow() - 1) : 0, addr: st.addr, rname: st.rname, phone: st.phone, label: st.label }); });
    } catch (e) { r.error = String(e && e.message || e); }
    return r;
  }

  return { run: run, tick: tick, onEvent: onEvent, check: check, format: format, telOf: telOf, sites: sites, approvers: approvers, AUTHOR: AUTHOR, _hook: function (f) { bookHook = f; } };
})();

// ===== Inb.gs =====
/**
 * 입고 확인 (물류창고 거래명세서 사진 → 입고 등록 웹앱 → 전자결재 자동 상신) (v0.31, 2026-12-18 · v0.40 사진 본문 표시 2026-12-22)
 *
 * - 창고 담당자가 입고 등록 웹앱(별도 Apps Script, 스킬 inbound-photo-intake)에서 이름·날짜·검수 결과를 고르고
 *   거래명세서를 찍어 올리면, 웹앱이 사진을 읽고 이카운트 품번을 검증한 뒤 inbIntake로 이 서버를 부른다.
 * - 기안자 = 시스템('inbound-intake', 사람 아님). 결재선 = Config inbLine (비면 '최성민>이재명>최정우').
 *   '>' = 다음 단계(차례대로), ',' = 같은 단계 안에서 누구든 한 명(OR). 이름 또는 이메일.
 *   이재명은 전결(decide) 권한이 있어 자기 차례에 전결하면 대표 단계는 생략되고 완료된다(Engine.act).
 * - inbUpdate: 진행 중 문서의 품목표·검증 결과를 웹앱의 '품번 확인' 화면이 고칠 때. 처리 이력 '품번 확인'.
 * - 완료·반려·반려 취소·회수는 웹앱(Script Property INB_PORTAL_URL)에 바로 알린다. 실패해도 웹앱이 10분마다 inbStatus로 맞춘다.
 * - 서버 간 호출은 Script Property INB_SECRET(공유 비밀값). 구글 로그인 없음.
 * - '새 문서' 서식 목록에는 나오지 않는다(Engine.formAllowed: 시스템만 작성).
 * - v0.34 (2026-12-21): 소비기한. 문서 칸 expiry(창고가 폰에서 넣은 값: 날짜·품목 또는 '소비기한 없음') + 품목표 열 expiry(YYYY-MM-DD 또는 '없음').
 * - v0.39 (2026-12-22): 문서 안 '입고 품목 입력'. 최성민·이재명(Config inbEditors)이 자기 결재 전에 카테고리 → 제품(이카운트 품번) → 수량·소비기한을 넣는다(inbLines).
 *   카테고리·제품 목록 = 입고 등록 웹앱 '입고 품목' 탭(사용자 지정 카테고리) + 품번표(이카운트 품목 전체) + 발주잔량 → 웹앱이 inbCatalog로 보내 Config inbCatalog에 저장.
 *   이재명(Config inbEcountAfter) 승인 = ready → 웹앱 '이카운트 입력 대기' → 매일 17:00 어사이드 루틴이 이카운트 구매입력(발주 연결) → inbNote로 결과 기록.
 *   '입고 현황'(inbBoard) = 발주 대비 입고 문서·품명·품번·수량·이카운트 입력 상태를 한 화면에.
 */
var Inb = (function () {
  var AUTHOR = 'inbound-intake', FORM = 'INB', MAX_JSON = 40000;
  var DEFAULT_LINE = '최성민>이재명>최정우';
  var FIELDS = [
    { key: 'inDate', label: '입고일', type: 'text', required: true },
    { key: 'partner', label: '거래처 (명세서 공급자)', type: 'text' },
    { key: 'checker', label: '검수자 (물류창고)', type: 'text', required: true },
    { key: 'result', label: '검수 결과', type: 'text', required: true },
    { key: 'memo', label: '이상 내용', type: 'textarea' },
    { key: 'expiry', label: '소비기한 (창고 확인)', type: 'text' },
    { key: 'total', label: '명세서 합계', type: 'money' },
    { key: 'summary', label: '입고 품목 확인', type: 'text' },
    { key: 'warn', label: '확인 필요', type: 'textarea' },
    { key: 'ecount', label: '이카운트 입력', type: 'text' },
    { key: 'lines', label: '입고 품목 (카테고리 · 이카운트 품명 · 품번 · 수량)', type: 'table', columns: [
      { key: 'no', label: '줄' }, { key: 'cat', label: '카테고리' }, { key: 'name', label: '품명 (이카운트)' }, { key: 'code', label: '품번' }, { key: 'qty', label: '수량' },
      { key: 'expiry', label: '소비기한' }, { key: 'po', label: '발주' }, { key: 'item', label: '명세서 품명' }, { key: 'check', label: '확인' }
    ] },
    { key: 'receipt', label: '접수번호', type: 'text', required: true },
    { key: 'fixUrl', label: '품번 확인·수정 화면', type: 'text' }
  ];
  var GUIDE = '물류창고 담당자가 거래명세서를 찍어 올리면 자동으로 작성되는 입고 확인 문서입니다. 거래명세서 사진은 본문에 바로 보입니다(누르면 크게). 최성민·이재명은 자기 결재 전에 문서 안 [입고 품목 입력]에서 카테고리 → 제품(이카운트 품번) → 수량·소비기한을 넣고 저장한 뒤 승인해 주세요. 이재명 승인이 끝난 문서는 매일 17:00에 이카운트 구매입력(발주 연결)으로 들어갑니다.';
  var EDITORS_DEFAULT = '최성민,이재명', ECOUNT_AFTER_DEFAULT = '이재명', CAT_MAX = 48000;
  var SEED = { formId: FORM, name: '입고 확인', kind: '입고', active: 'Y', order: 91, financeCoop: '', attach: 'optional', amountField: 'total', guide: GUIDE, fields: FIELDS, defaultLine: [] };

  function cut(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
  function money(v) { var s = String(v == null ? '' : v).replace(/[^\d.-]/g, ''); return s === '' || isNaN(Number(s)) ? '' : s; }

  /** 서식 행이 없으면 만들고, 있으면 칸·안내만 맞춘다 */
  function ensureForm() {
    var f = Db.one('Forms', 'formId', FORM);
    if (!f) { Db.insert('Forms', SEED); return 'created'; }
    if (JSON.stringify(f.fields) !== JSON.stringify(FIELDS) || f.guide !== GUIDE || !truthy_(f.active) || f.amountField !== SEED.amountField) {
      Db.update('Forms', f, { fields: FIELDS, guide: GUIDE, active: 'Y', name: SEED.name, kind: SEED.kind, amountField: SEED.amountField });
      return 'updated';
    }
    return 'ok';
  }

  /** 결재선: Config inbLine '최성민>이재명>최정우' → [{label, mode, approvers}] (사용 중인 회사 사람만, 같은 사람은 앞 단계 한 번만) */
  function lineCfg() {
    var raw = String(Db.cfg('inbLine', '') || DEFAULT_LINE);
    var users = Db.rows('Users').filter(function (u) { return u.status === 'active' && !Org.isGuest(u); });
    var seen = {}, out = [], missing = [];
    var groups = raw.split('>').map(function (s) { return s.split(/[,\n]+/).map(function (w) { return w.trim(); }).filter(String); }).filter(function (g) { return g.length; });
    groups.forEach(function (names) {
      var ap = [];
      names.forEach(function (w) {
        var hit = users.filter(function (u) { return String(u.email).toLowerCase() === w.toLowerCase() || u.name === w; });
        if (!hit.length) { missing.push(w); return; }
        hit.forEach(function (u) { if (!seen[u.email]) { seen[u.email] = 1; ap.push(u.email); } });
      });
      if (ap.length) out.push({ approvers: ap });
    });
    out.forEach(function (s, i) {
      var ceo = s.approvers.some(function (e) { var u = Db.one('Users', 'email', e) || {}; return Engine._has(u, 'ceo') || String(u.title || '') === '대표'; });
      s.label = i === 0 && out.length > 1 ? '확인' : (ceo ? '대표' : '결재');
      s.mode = s.approvers.length > 1 ? 'OR' : 'AND';
    });
    return { line: out, missing: missing, raw: raw };
  }

  /** 시스템 기안자 실행 정보. 사업장·부서는 첫 결재자를 따른다(문서번호 머리말·열람 범위) */
  function sysCtx(first) {
    var u0 = Db.one('Users', 'email', first) || {};
    var user = { email: AUTHOR, name: '입고 등록 (물류창고)', company: u0.company || '', team: u0.team || '', title: '', isLeader: '', roles: '', status: 'active', orgId: u0.orgId || '', teamId: u0.teamId || '', notify: {} };
    return { email: AUTHOR, name: user.name, user: user, system: true };
  }

  function checkSecret(req) {
    var s = prop_('INB_SECRET');
    if (!s || String(req.secret || '') !== s) throw err_('forbidden', '입고 등록 연결 키가 맞지 않습니다');
  }

  function findByReceipt(receipt) {
    if (!receipt) return null;
    return Db.rows('Docs').filter(function (x) { return x.formId === FORM && x.status !== 'deleted' && (x.data || {}).receipt === receipt; })[0] || null;
  }

  function normLines(arr) {
    return (Array.isArray(arr) ? arr : []).slice(0, 200).map(function (r, i) {
      r = r || {};
      return { no: cut(r.no || (i + 1), 6), cat: cut(r.cat, 30), item: cut(r.item, 120), spec: cut(r.spec, 60), qty: cut(r.qty, 14).replace(/[^\d.,-]/g, '').replace(/,/g, ''),
        expiry: cut(r.expiry, 20), price: money(r.price), amount: money(r.amount), code: cut(r.code, 40), name: cut(r.name, 120), po: cut(r.po, 60), check: cut(r.check, 80) };
    }).filter(function (r) { return r.item || r.code || r.qty; });
  }
  /** 품번이 없거나 '확인 필요'인 줄 수 (v0.39: 사람이 고른 줄은 '입력: 이름'이라 '일치'가 아니어도 확인된 것) */
  function needCount(lines) { return lines.filter(function (r) { return !r.code || /확인 필요/.test(r.check || ''); }).length; }
  function mmdd(s) { s = String(s || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)) : s; }
  function titleOf(data) {
    var n = (data.lines || []).length, need = needCount(data.lines || []);
    var parts = [data.partner || '거래처 확인 필요', mmdd(data.inDate), n ? n + '품목' : '품목 인식 안 됨'];
    if (data.result && data.result !== '이상없음') parts.push(data.result);
    if (n && need) parts.push('품번 확인 ' + need);
    return ('[입고] ' + parts.filter(String).join(' · ')).slice(0, 200);
  }
  function fitLines(data) {
    var total = data.lines.length, more = '';
    while (data.lines.length > 1 && JSON.stringify(data.lines).length > MAX_JSON) data.lines.pop(); // 시트 한 칸 한도(5만 자) 안으로
    if (data.lines.length < total) more = '문서에는 ' + data.lines.length + '줄까지만 넣었습니다. 나머지 ' + (total - data.lines.length) + '줄은 입고 등록 시트에서 확인해 주세요.';
    if (more) data.warn = (data.warn ? data.warn + '\n' : '') + more;
  }

  /** 입고 등록 웹앱 → 문서 자동 상신. 같은 접수번호로 다시 오면 새로 만들지 않고 기존 문서를 돌려준다(재시도 안전) */
  function intake(req) {
    var d = req.data || {}, receipt = cut(d.receipt, 60);
    if (!receipt) throw err_('invalid', '접수번호가 없습니다');
    ensureForm();
    var old = findByReceipt(receipt);
    if (old) return info(old);
    var lc = lineCfg();
    if (!lc.line.length) throw err_('invalid', '결재자(Config inbLine)가 전자결재 사용자에 없습니다: ' + lc.raw);
    var result = /있음|이상/.test(String(d.result || '')) && !/없음/.test(String(d.result || '')) ? '이상있음' : '이상없음';
    var data = { inDate: cut(d.inDate, 10) || Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), partner: cut(d.partner, 60), checker: cut(d.checker, 40) || '물류창고',
      result: result, memo: cut(d.memo, 2000), expiry: cut(d.expiry, 300), total: money(d.total), summary: cut(d.summary, 300), warn: cut(d.warn, 3000), lines: normLines(d.lines), receipt: receipt, fixUrl: cut(d.fixUrl, 500) };
    data.warn = data.warn.split('\n').filter(function (l) { return !/^사진 자동 읽기/.test(l); }).join('\n'); // v0.40 자동 읽기는 쓰지 않음(사진을 본문에 띄우고 사람이 입력)
    if (!data.lines.length) data.warn = ('품목은 본문의 거래명세서 사진을 보고 [입고 품목 입력]에서 넣어 주세요 (최성민·이재명, 자기 결재 전).\n' + data.warn).trim();
    fitLines(data);
    var files = [];
    (Array.isArray(d.files) ? d.files : []).slice(0, 15).forEach(function (f) {
      if (f && /^https:\/\/(drive|docs)\.google\.com\//.test(String(f.url || ''))) files.push({ kind: 'link', url: String(f.url), name: cut(f.name, 120) || '거래명세서 사진' });
    });
    if (/^https:\/\/script\.google\.com\//.test(data.fixUrl)) files.push({ kind: 'link', url: data.fixUrl, name: '품번 확인·수정 화면 (입고 등록)' });
    var c = sysCtx(lc.line[0].approvers[0]);
    var g = Engine.submit({ formId: FORM, title: titleOf(data), data: data, files: files, cc: [], line: lc.line }, c);
    return info(Db.one('Docs', 'docId', g.doc.docId));
  }

  /** 품번 확인 화면에서 고친 품목표·검증 결과를 문서에 반영 (진행 중 문서만) */
  function update(req) {
    var d = req.data || {};
    var x = findByReceipt(cut(d.receipt, 60)) || (d.docId ? Db.one('Docs', 'docId', d.docId) : null);
    if (!x || x.formId !== FORM) throw err_('not_found', '입고 확인 문서를 찾을 수 없습니다');
    if (x.status !== 'progress') throw err_('closed', '결재가 끝난 문서는 고칠 수 없습니다 (' + x.status + ')');
    ensureForm(); // 칸이 늘었으면(예: 소비기한) 서식도 맞춤
    var data = JSON.parse(JSON.stringify(x.data || {})), changed = [];
    if (d.lines) { data.lines = normLines(d.lines); changed.push('품목 ' + data.lines.length + '줄'); }
    ['partner', 'summary', 'warn', 'expiry'].forEach(function (k) { if (d[k] !== undefined) { var v = cut(d[k], k === 'warn' ? 3000 : 300); if (v !== (data[k] || '')) { data[k] = v; changed.push(k); } } });
    if (d.total !== undefined) data.total = money(d.total);
    if (data.lines && data.lines.length && data.warn) { // 품목을 사람이 넣었으면 '품목을 읽지 못했다'·'자동 읽기 연결 전' 안내는 지운다
      var w2 = String(data.warn).split('\n').filter(function (l) { return !/^사진에서 품목을 읽지 못했습니다|^품목은 본문의 거래명세서 사진을|^사진 자동 읽기/.test(l); }).join('\n');
      if (w2 !== data.warn) { data.warn = w2; changed.push('warn'); }
    }
    fitLines(data);
    var t = nowIso_();
    Db.update('Docs', x, { data: data, title: titleOf(data), amount: data.total === '' ? '' : Number(data.total), updatedAt: t });
    Db.insert('History', { docId: x.docId, at: t, actor: AUTHOR, action: '품번 확인', detail: (cut(d.by, 40) || '입고 등록') + ' · ' + (data.summary || changed.join(', ')) });
    return info(Db.one('Docs', 'docId', x.docId));
  }

  // ---------------------------------------------------------------- v0.39 문서 안 입고 품목 입력 · 이카운트 입력 대기 · 입고 현황
  /** '최성민,이재명' 같은 이름·이메일 목록 → 사용 중인 회사 사람 이메일 */
  function namesToEmails(raw) {
    var users = Db.rows('Users').filter(function (u) { return u.status === 'active' && !Org.isGuest(u); }), out = [];
    String(raw || '').split(/[,>\n]+/).map(function (w) { return w.trim(); }).filter(String).forEach(function (w) {
      users.forEach(function (u) { if ((String(u.email).toLowerCase() === w.toLowerCase() || u.name === w) && out.indexOf(u.email) < 0) out.push(u.email); });
    });
    return out;
  }
  function editorEmails() { return namesToEmails(Db.cfg('inbEditors', '') || EDITORS_DEFAULT); }
  function afterEmails() { return namesToEmails(Db.cfg('inbEcountAfter', '') || ECOUNT_AFTER_DEFAULT); }
  /** 이카운트에 넣어도 되는 상태: 결재 완료(전결 포함) 또는 이재명(inbEcountAfter)이 승인한 진행 중 문서 */
  function readyOf(x, st) {
    if (x.status === 'done') return true;
    if (x.status !== 'progress') return false;
    var af = afterEmails();
    return (st || Db.find('Steps', 'docId', x.docId)).some(function (r) { return r.status === 'approved' && af.indexOf(r.approver) >= 0; });
  }
  /** 문서 화면용: 내가 품목을 입력할 수 있는지 (입력자 목록에 있고, 이 문서 결재선에 있고, 내 칸을 아직 승인 안 함) */
  function editInfo(x, c) {
    var st = Db.find('Steps', 'docId', x.docId), me = c.email, eds = editorEmails();
    var mine = st.filter(function (r) { return r.approver === me; });
    var can = x.status === 'progress' && eds.indexOf(me) >= 0 && mine.length > 0 && mine.every(function (r) { return r.status === 'pending' || r.status === 'wait'; });
    return { canEdit: can, ready: readyOf(x, st), ecount: (x.data || {}).ecount || '',
      editors: eds.map(function (e) { return (Db.one('Users', 'email', e) || {}).name || e; }) };
  }
  function catalog() {
    var raw = Db.cfg('inbCatalog', '');
    if (!raw) return { cats: [], all: [], po: [], at: '' };
    try { var o = typeof raw === 'string' ? JSON.parse(raw) : raw; o.cats = o.cats || []; o.all = o.all || []; o.po = o.po || []; return o; } catch (e) { return { cats: [], all: [], po: [], at: '' }; }
  }
  /** 로그인한 회사 사람용: 카테고리·제품·발주 잔량 목록 */
  function catalogGet(d, c) {
    if (Org.isGuest(c.user)) throw err_('forbidden', '회사 사용자만 볼 수 있습니다');
    return catalog();
  }
  /** 웹앱 → 저장 (서버 간 호출) */
  function storeCatalog(req) {
    var d = req.data || {};
    var cat = { at: cut(d.at, 30) || nowIso_(), cats: [], all: [], po: [] };
    (Array.isArray(d.cats) ? d.cats : []).slice(0, 40).forEach(function (g) {
      var items = (Array.isArray(g.items) ? g.items : []).slice(0, 200).map(function (i) { return { code: cut(i.code, 40), label: cut(i.label, 100), name: cut(i.name, 120), bar: cut(i.bar, 20), note: cut(i.note, 120), use: i.use === 'N' ? 'N' : 'Y' }; }).filter(function (i) { return i.label || i.code; });
      if (cut(g.name, 40) && items.length) cat.cats.push({ name: cut(g.name, 40), items: items });
    });
    cat.all = (Array.isArray(d.all) ? d.all : []).slice(0, 800).map(function (i) { return { code: cut(i.code, 40), name: cut(i.name, 120), type: cut(i.type, 10), group: cut(i.group, 20) }; }).filter(function (i) { return i.code; });
    cat.po = (Array.isArray(d.po) ? d.po : []).slice(0, 300).map(function (p) { return { partner: cut(p.partner, 60), code: cut(p.code, 40), name: cut(p.name, 120), no: cut(p.no, 30), due: cut(p.due, 12), qty: cut(p.qty, 14), remain: cut(p.remain, 14) }; }).filter(function (p) { return p.name || p.code; });
    var s = JSON.stringify(cat);
    while (s.length > CAT_MAX && cat.all.length) { cat.all.pop(); s = JSON.stringify(cat); } // 시트 한 칸 한도 안으로 (전체 목록부터 줄임)
    if (s.length > CAT_MAX) throw err_('invalid', '목록이 너무 큽니다 (' + s.length + '자)');
    Db.setCfg('inbCatalog', s, '입고 품목 카테고리·제품·발주 잔량 (입고 등록 웹앱이 보냄, 직접 고치지 말 것)');
    return { cats: cat.cats.length, items: cat.cats.reduce(function (a, g) { return a + g.items.length; }, 0), all: cat.all.length, po: cat.po.length, size: s.length };
  }
  function pushPortal(payload) {
    var url = prop_('INB_PORTAL_URL');
    if (!url) return false;
    try {
      var r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(Object.assign({ secret: prop_('INB_SECRET') }, payload)) });
      return r.getResponseCode() === 200 && /"ok"\s*:\s*true/.test(r.getContentText());
    } catch (e) { console.error('inb push', e); return false; }
  }
  function numQ(v) { var s = String(v == null ? '' : v).replace(/[^\d.-]/g, ''); return s === '' || isNaN(Number(s)) ? NaN : Number(s); }
  /** 최성민·이재명: 문서 안에서 카테고리 → 제품 → 수량·소비기한 저장 */
  function saveLines(d, c) {
    var x = Db.one('Docs', 'docId', d.docId);
    if (!x || x.formId !== FORM) throw err_('not_found', '입고 확인 문서를 찾을 수 없습니다');
    if (!editInfo(x, c).canEdit) throw err_('forbidden', x.status !== 'progress' ? '결재가 끝난 문서는 고칠 수 없습니다' : '입고 품목은 자기 결재 전인 입력자(' + editorEmails().map(function (e) { return (Db.one('Users', 'email', e) || {}).name || e; }).join('·') + ')만 넣을 수 있습니다');
    ensureForm();
    var cat = catalog(), byCode = {};
    cat.all.forEach(function (i) { byCode[String(i.code).toUpperCase()] = { name: i.name, cat: '' }; });
    cat.cats.forEach(function (g) { g.items.forEach(function (i) { if (i.code && i.use !== 'N') byCode[String(i.code).toUpperCase()] = { name: i.name || i.label, cat: g.name }; }); });
    var src = (Array.isArray(d.lines) ? d.lines : []).filter(function (l) { return l && (String(l.code || '').trim() || String(l.qty || '').trim()); });
    if (!src.length) throw err_('invalid', '품목을 한 줄 이상 넣어 주세요');
    if (src.length > 100) throw err_('invalid', '한 문서에 100줄까지 넣을 수 있습니다');
    var who = (c.user && c.user.name) || c.email, lines = [];
    src.forEach(function (l, i) {
      var code = cut(l.code, 40).toUpperCase(), m = byCode[code], q = numQ(l.qty), exp = cut(l.expiry, 20);
      if (!code || !m) throw err_('invalid', (i + 1) + '번 줄: 제품을 목록에서 골라 주세요' + (code ? ' (' + code + '는 품목 목록에 없음)' : ''));
      if (!(q > 0)) throw err_('invalid', (i + 1) + '번 줄: 수량을 넣어 주세요');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(exp) && exp !== '없음') throw err_('invalid', (i + 1) + '번 줄: 소비기한 날짜를 넣거나 \'없음\'을 골라 주세요');
      lines.push({ no: String(i + 1), cat: cut(l.cat, 30) || m.cat || '기타', item: cut(l.item, 120), spec: '', qty: String(q), expiry: exp, price: '', amount: '', code: code, name: m.name, po: cut(l.po, 60), check: '입력: ' + who });
    });
    var data = JSON.parse(JSON.stringify(x.data || {}));
    var before = (data.lines || []).map(function (r) { return r.code + 'x' + r.qty; }).join(',');
    data.lines = lines;
    if (d.partner !== undefined && cut(d.partner, 60)) data.partner = cut(d.partner, 60);
    var sum = lines.reduce(function (a, r) { return a + Number(r.qty); }, 0);
    data.summary = lines.length + '품목 · 총 ' + sum.toLocaleString('en-US') + '개 (입력: ' + who + ' ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'M/d HH:mm') + ')';
    if (data.warn) data.warn = String(data.warn).split('\n').filter(function (l) { return !/^사진에서 품목을 읽지 못했습니다|^품목은 본문의 거래명세서 사진을|^사진 자동 읽기|^발주 잔량 대조는/.test(l); }).join('\n');
    fitLines(data);
    var t = nowIso_();
    Db.update('Docs', x, { data: data, title: titleOf(data), updatedAt: t });
    Db.insert('History', { docId: x.docId, at: t, actor: c.email, action: '입고 품목 입력', detail: (before ? '고침 · ' : '') + lines.map(function (r) { return r.name + ' ' + Number(r.qty).toLocaleString('en-US'); }).join(', ').slice(0, 300) });
    var pushed = pushPortal({ action: 'inbLines', receipt: data.receipt || '', partner: data.partner || '', by: who, summary: data.summary, lines: lines });
    var g = Engine.getDoc(x.docId, c);
    g.inbPushed = pushed;
    return g;
  }
  /** 웹앱(17:00 루틴 결과) → 문서 '이카운트 입력' 칸·처리 이력 (완료 문서에도 기록) */
  function note(req) {
    var d = req.data || {}, x = findByReceipt(cut(d.receipt, 60));
    if (!x) throw err_('not_found', '입고 확인 문서를 찾을 수 없습니다');
    var data = JSON.parse(JSON.stringify(x.data || {})), t = nowIso_();
    data.ecount = cut(d.ecount, 300);
    Db.update('Docs', x, { data: data, updatedAt: t });
    Db.insert('History', { docId: x.docId, at: t, actor: AUTHOR, action: '이카운트 입력', detail: cut(d.detail || d.ecount, 300) });
    return info(Db.one('Docs', 'docId', x.docId));
  }
  /** 17:00 루틴(이재명 계정)·관리자: 이카운트 구매입력 결과 기록 → 문서 '이카운트 입력' 칸 + 웹앱 시트 */
  function ecountSet(d, c) {
    if (!c || !c.user || !(Org.has(c.user, 'admin') || editorEmails().indexOf(c.email) >= 0)) throw err_('forbidden', '입고 담당자·관리자만 기록할 수 있습니다');
    var x = Db.one('Docs', 'docId', (d || {}).docId);
    if (!x || x.formId !== FORM) throw err_('not_found', '입고 확인 문서를 찾을 수 없습니다');
    if (!readyOf(x) && !d.force) throw err_('invalid', '아직 이카운트 입력 대기 문서가 아닙니다 (이재명 승인 전)');
    var data = JSON.parse(JSON.stringify(x.data || {})), t = nowIso_();
    data.ecount = cut(d.ecount, 300);
    Db.update('Docs', x, { data: data, updatedAt: t });
    Db.insert('History', { docId: x.docId, at: t, actor: c.email, action: '이카운트 입력', detail: cut(d.detail || d.ecount, 300) });
    var pushed = pushPortal({ action: 'inbEcount', receipt: data.receipt || '', ecount: data.ecount });
    return { docId: x.docId, docNo: x.docNo, ecount: data.ecount, pushed: pushed };
  }
  /** 입고 현황 메뉴를 볼 수 있는 사람: 입력자 + 최고관리자 + Config inbViewers */
  function canBoard(c) {
    if (!c || !c.user || Org.isGuest(c.user)) return false;
    if (Org.has(c.user, 'admin')) return true;
    return editorEmails().concat(namesToEmails(Db.cfg('inbViewers', ''))).indexOf(c.email) >= 0;
  }
  /** 입고 현황: 발주(이카운트 미구매 잔량) 대비 입고 문서 품명·품번·수량·결재·이카운트 입력 상태 */
  function board(d, c) {
    if (!canBoard(c)) throw err_('forbidden', '입고 현황은 입고 담당자와 관리자만 볼 수 있습니다');
    var days = Math.min(Math.max(Number((d || {}).days) || 90, 7), 400);
    var from = Utilities.formatDate(new Date(Date.now() - days * 864e5), 'Asia/Seoul', 'yyyy-MM-dd');
    var docs = Db.rows('Docs').filter(function (x) { return x.formId === FORM && x.status !== 'deleted' && x.status !== 'draft' && (x.status === 'progress' || String((x.data || {}).inDate || '') >= from); })
      .map(function (x) {
        var dt = x.data || {}, inf = info(x);
        return { docId: x.docId, docNo: x.docNo, status: x.status, title: x.title, inDate: dt.inDate || '', partner: dt.partner || '', checker: dt.checker || '', result: dt.result || '', expiry: dt.expiry || '',
          receipt: dt.receipt || '', ecount: dt.ecount || '', ready: inf.ready, pending: inf.pending, byName: inf.byName,
          lines: (dt.lines || []).map(function (r) { return { no: r.no, cat: r.cat || '', code: r.code || '', name: r.name || '', item: r.item || '', qty: r.qty || '', expiry: r.expiry || '', po: r.po || '', check: r.check || '' }; }) };
      }).sort(function (a, b) { return String(b.inDate).localeCompare(String(a.inDate)) || String(b.docNo).localeCompare(String(a.docNo)); });
    var cat = catalog();
    return { docs: docs, po: cat.po, at: cat.at, days: days };
  }

  /** 문서 결과 요약 (웹앱에 넘기는 값) */
  function info(x) {
    var st = Db.find('Steps', 'docId', x.docId);
    var acted = st.filter(function (r) { return (r.status === 'approved' || r.status === 'rejected') && r.approver !== x.author; })
      .sort(function (a, b) { return String(a.actedAt || '').localeCompare(String(b.actedAt || '')); });
    var last = acted[acted.length - 1];
    var pend = st.filter(function (r) { return r.status === 'pending'; }).map(function (r) { return r.approverName; });
    var url = prop_('APP_URL') ? prop_('APP_URL') + '#/doc/' + x.docId : '';
    var decided = st.some(function (r) { return /^\[전결\]/.test(String(r.comment || '')); });
    return { receipt: (x.data || {}).receipt || '', docId: x.docId, docNo: x.docNo, url: url, status: x.status, decided: decided,
      byName: last ? last.approverName : '', by: last ? last.approver : '', at: last ? (last.actedAt || '') : '', comment: last ? String(last.comment || '') : '',
      pending: pend, doneAt: x.doneAt || '', ready: readyOf(x, st), ecount: (x.data || {}).ecount || '' };
  }

  /** 웹앱이 상태를 물을 때: receipts 또는 docIds */
  function status(req) {
    var d = req.data || {}, want = {}, out = [];
    (d.receipts || []).forEach(function (k) { want['r:' + k] = 1; });
    (d.docIds || []).forEach(function (k) { want['d:' + k] = 1; });
    Db.rows('Docs').forEach(function (x) {
      if (x.formId !== FORM) return;
      if (want['d:' + x.docId] || want['r:' + (x.data || {}).receipt]) out.push(info(x));
    });
    return { items: out };
  }

  /** 서버 간 호출 입구 (Code.gs doPost가 로그인 확인 전에 넘김) */
  function serve(req) {
    checkSecret(req);
    if (req.action === 'inbIntake') return intake(req);
    if (req.action === 'inbUpdate') return update(req);
    if (req.action === 'inbStatus') return status(req);
    if (req.action === 'inbCatalog') return storeCatalog(req); // v0.39 카테고리·제품·발주 잔량
    if (req.action === 'inbNote') return note(req); // v0.39 이카운트 구매입력 결과
    throw err_('unknown_action', '알 수 없는 요청입니다');
  }

  /** 결재 결과를 웹앱에 바로 알림 (Ship.onEvent에서 부름). 실패해도 결재는 그대로, 웹앱이 10분마다 다시 맞춤 */
  function onEvent(d, ev) {
    if (!d || d.formId !== FORM) return;
    if (['done', 'reject', 'unreject', 'withdraw', 'step'].indexOf(ev) < 0) return;
    if (ev === 'step' && !readyOf(d)) return; // v0.39 중간 승인은 이재명(inbEcountAfter) 승인일 때만 바로 알림 (이카운트 입력 대기)
    var url = prop_('INB_PORTAL_URL');
    if (!url) return;
    try {
      UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        payload: JSON.stringify({ action: 'inbDecision', secret: prop_('INB_SECRET'), items: [info(d)] }) });
    } catch (e) { console.error('inb push', e); }
  }

  /** 최고관리자 설정·점검: {secret?, portalUrl?} 를 주면 스크립트 속성에 저장(값은 돌려주지 않음) */
  function setup(d) {
    d = d || {};
    var P = PropertiesService.getScriptProperties();
    if (d.secret) { if (String(d.secret).length < 24) throw err_('invalid', '연결 키는 24자 이상'); P.setProperty('INB_SECRET', String(d.secret)); }
    if (d.portalUrl) { if (!/^https:\/\/script\.google\.com\/\S+\/exec$/.test(String(d.portalUrl))) throw err_('invalid', '웹앱 주소(/exec) 형식이 아닙니다'); P.setProperty('INB_PORTAL_URL', String(d.portalUrl)); }
    var lc = lineCfg();
    return { form: ensureForm(), line: lc.line.map(function (s) { return { label: s.label, mode: s.mode, names: s.approvers.map(function (e) { return (Db.one('Users', 'email', e) || {}).name || e; }) }; }), missing: lc.missing,
      secret: !!prop_('INB_SECRET'), portal: !!prop_('INB_PORTAL_URL') };
  }

  return { ensureForm: ensureForm, lineCfg: lineCfg, serve: serve, onEvent: onEvent, info: info, setup: setup, AUTHOR: AUTHOR, FORM: FORM,
    editInfo: editInfo, catalogGet: catalogGet, saveLines: saveLines, board: board, canBoard: canBoard, readyOf: readyOf, ecountSet: ecountSet };
})();

// ===== Usr.gs =====
/**
 * 미국법인 입금 요청서 (v0.41, 2026-12-23)
 *
 * 구조: 주식회사 라브(한국) → LIVEORALS CORP.(미국 라이브오랄스)에 제품 공급(수출) → 미국법인이 올리브영 US(블루밍턴 DC)에 입고.
 *       미국법인이 라브에 물품 대금을 보내는 것(라브 입장 = 수출 대금 입금)을 결재로 남긴다.
 *
 * - 서식 USR '미국법인 입금 요청서' (kind 입금 → 문서번호 라브-YYYYMMDD-입금-NNN). 누구나 작성(회사 사용자).
 * - 미국법인 정보(법인명·주소·대표·올리브영 US 협력사코드·미국 계좌)와 라브 입금 계좌는 Config usEntity / usPayee (JSON).
 *   작성 화면·문서 위에 카드로 보이고, 상신할 때 문서에 그대로 복사된다(나중에 정보가 바뀌어도 예전 문서는 그때 값).
 *   고치기 = 재무·최고관리자 (usSetup).
 * - 결재선(자동): 부서장 → [추가 결재] → 대표(최정우, 라브 대표 겸 미국법인 대표 = 청구·지급 승인) → 재무 '입금 확인'(잠금, 1명).
 *   '입금 확인'은 전결로도 생략되지 않고, 입금 내역(입금일·USD·환율·원화·수수료)을 기록해야 승인된다. 청구액과 다르면 차액 사유 필수.
 *   분할 입금은 문서 안 '입금 기록'으로 여러 번 남긴다(usRecv). 입금 확인 승인 = 문서 완료.
 * - 입금 기한이 지났는데 미수가 남으면 평일 09시(daily) 기안자·재무에게 알림 (기한 다음 날, 그 뒤 Config usRemindEvery(7)일마다).
 * - 대장 시트(Config usLedgerSheetId, 탭 '미국법인 입금 대장'): 문서마다 한 줄(청구·입금·미수) 자동 갱신. 없으면 건너뜀(usSetup {ledger:true}로 만듦).
 */
var Usr = (function () {
  var FORM = 'USR', STEP = '입금 확인', TAB = '미국법인 입금 대장';
  var TRADES = ['상품 공급 (올리브영 US 입고)', '샘플·테스터', '물류비·기타 재청구'];
  var FIELDS = [
    { key: 'usTrade', label: '거래 구분', type: 'select', display: 'chips', required: true, def: TRADES[0], options: TRADES },
    { key: 'usCheck', label: '미국법인 정보 확인 (위 카드의 법인명·주소·대표·입금 계좌가 인보이스와 같아요)', type: 'select', display: 'chips', required: true, options: ['확인했어요'] },
    { key: 'invNo', label: '인보이스 번호 (비우면 상신할 때 자동)', type: 'text', ph: '예: LAV-US-2612-01' },
    { key: 'invDate', label: '인보이스 발행일', type: 'date', required: true },
    { key: 'dueDate', label: '입금 기한', type: 'date', required: true },
    { key: 'oyPo', label: '올리브영 US PO · 전표 번호 (생략 가능)', type: 'text', ph: '예: UCPO2612162215430001' },
    { key: 'shipRef', label: '출고 · 선적 정보 (생략 가능)', type: 'text', ph: '예: 출고요청서 라브-20261216-출고-003 · DHL 6044329583 · 수출신고 12345-26-1234567' },
    { key: 'lines', label: '청구 품목 (USD)', type: 'table', required: true, columns: [
      { key: 'name', label: '품명' }, { key: 'code', label: '품번 · GTIN' }, { key: 'qty', label: '수량' },
      { key: 'price', label: '단가 (USD)' }, { key: 'amt', label: '금액 USD (비우면 수량×단가)' }
    ] },
    { key: 'usdTotal', label: '청구 합계 (USD, 자동)', type: 'text', auto: true },
    { key: 'fxRate', label: '예상 환율 (원/USD, 생략 가능)', type: 'number', placeholder: '예: 1,450' },
    { key: 'amount', label: '원화 환산 예상액 (비우면 환율로 자동)', type: 'money' },
    { key: 'body', label: '내용', type: 'textarea', template: '■ 거래 내용: \n■ 단가 근거 (이전가격 · 올리브영 US 공급가 등): \n■ 특이사항: ' },
    { key: 'recv', label: '입금 내역 (재무 기록)', type: 'table', showIf: { field: 'recvOn', eq: 'Y' }, columns: [
      { key: 'date', label: '입금일' }, { key: 'usd', label: '입금 USD' }, { key: 'rate', label: '환율' }, { key: 'krw', label: '원화 입금액', money: true },
      { key: 'fee', label: '수수료 (원)', money: true }, { key: 'byName', label: '기록' }, { key: 'memo', label: '메모' }
    ] },
    { key: 'recvSum', label: '입금 합계 · 미수', type: 'text', showIf: { field: 'recvOn', eq: 'Y' } }
  ];
  var GUIDE = '라브가 미국 라이브오랄스(LIVEORALS CORP.)에 공급한 제품 대금을 미국법인에서 라브로 받기 위한 문서예요. 위 미국법인 정보를 인보이스와 맞춰 보고 [확인했어요]를 누르고, 청구 품목은 USD로 적어 주세요(금액을 비우면 수량×단가로 계산). Commercial Invoice(필수)와 Packing List·수출신고필증을 첨부해 주세요. 결재선은 부서장 → 최정우 대표(라브·미국법인 대표, 청구·지급 승인) → 재무 입금 확인 순서로 자동으로 들어가요. 재무가 라브 통장에 들어온 금액(입금일·USD·환율·원화·수수료)을 기록하고 입금 확인을 누르면 완료돼요.';
  var SEED = { formId: FORM, name: '미국법인 입금 요청서', kind: '입금', active: 'Y', order: 5, financeCoop: '', attach: 'required', amountField: 'amount', guide: GUIDE, fields: FIELDS, defaultLine: [] };
  // 2026-12-23 메일에서 확인한 값 (올리브영 US 연간계약 수신자 회신 11/30 이재연 과장, 블루밍턴 DC 발주 안내 12/16, 미국계좌 라우팅 9/10)
  var ENTITY0 = {
    name: 'LIVEORALS CORP.', nameKo: '미국 라이브오랄스', addr: '3 E Evergreen Rd, Suite 101, New City, NY 10956, United States',
    ceo: 'Jeongwoo Choi (최정우)', email: 'lav@liveorals.com', vendor: '올리브영 US 협력사코드 USGP0286',
    bank: '미국 계좌 ABA 021000089 (계좌번호는 재무 보관)', ein: '', note: '라브 → 미국법인 공급 → 올리브영 US 블루밍턴 DC 입고'
  };
  var PAYEE0 = {
    name: '주식회사 라브 (LAV Co., Ltd.)', bizNo: '387-88-00448', addr: '서울특별시 강남구 논현로 105길 48, LIVE BD.3층',
    bank: '', acct: '', swift: '', note: '외화(USD) 입금 계좌는 재무팀이 입력'
  };
  var E_KEYS = ['name', 'nameKo', 'addr', 'ceo', 'email', 'vendor', 'bank', 'ein', 'note'];
  var P_KEYS = ['name', 'bizNo', 'addr', 'bank', 'acct', 'swift', 'note'];

  function cut(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
  function numv(v) { var s = String(v == null ? '' : v).replace(/[^\d.-]/g, ''); if (s === '' || isNaN(Number(s))) return NaN; return Number(s); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function usd(n) { return 'USD ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function today() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
  function isFin(u) { return !!u && (Org.has(u, 'finance') || Org.has(u, 'admin')) && !Org.isGuest(u); }

  function ensureForm() {
    var f = Db.one('Forms', 'formId', FORM);
    if (!f) { Db.insert('Forms', SEED); return 'created'; }
    if (JSON.stringify(f.fields) !== JSON.stringify(FIELDS) || f.guide !== GUIDE || f.attach !== SEED.attach || f.amountField !== SEED.amountField || f.kind !== SEED.kind) {
      Db.update('Forms', f, { fields: FIELDS, guide: GUIDE, name: SEED.name, kind: SEED.kind, attach: SEED.attach, amountField: SEED.amountField });
      return 'updated';
    }
    return 'ok';
  }
  function cfgObj(key, def, keys) {
    var o = {}; try { o = JSON.parse(Db.cfg(key, '') || '{}') || {}; } catch (e) { o = {}; }
    var out = {}; keys.forEach(function (k) { out[k] = o[k] != null && String(o[k]) !== '' ? String(o[k]) : (def[k] || ''); });
    return out;
  }
  function entity() { return cfgObj('usEntity', ENTITY0, E_KEYS); }
  function payee() { return cfgObj('usPayee', PAYEE0, P_KEYS); }

  /** 결재선: 부서장 → (기안자가 넣은 결재자) → 대표 → 재무 입금 확인(1명). 같은 사람은 한 번만 */
  function line(userLine, c) {
    var act = {}; Db.rows('Users').forEach(function (u) { if (u.status === 'active' && !Org.isGuest(u)) act[u.email] = u; });
    var ceo = String(Db.cfg('finalApprover', '') || '');
    if (!ceo || !act[ceo]) { var cu = Db.rows('Users').filter(function (u) { return u.name === '최정우' && u.status === 'active' && !Org.isGuest(u); })[0]; ceo = cu ? cu.email : ''; }
    var fin = Engine.financeUsers().map(function (u) { return u.email; }).filter(function (e) { return e !== c.email && act[e]; });
    if (!fin.length) fin = Object.keys(act).filter(function (e) { return e !== c.email && Org.has(act[e], 'admin'); }); // 기안자가 유일한 재무면 최고관리자가 입금 확인 (본인 자동 승인 방지)
    var t = Org.teamById(c.user.teamId), leader = t && t.leaderEmail, seen = {}, out = [];
    seen[c.email] = 1; if (ceo) seen[ceo] = 1; fin.forEach(function (e) { seen[e] = 1; });
    if (leader && !seen[leader] && act[leader]) { seen[leader] = 1; out.push({ label: '부서장', mode: 'AND', approvers: [leader] }); }
    (userLine || []).forEach(function (s) {
      if (/^(부서장|대표|입금 확인)$/.test(String(s.label || ''))) return;
      (s.approvers || []).forEach(function (e) { if (!seen[e] && act[e]) { seen[e] = 1; out.push({ label: '결재', mode: 'AND', approvers: [e] }); } });
    });
    if (ceo && ceo !== c.email) out.push({ label: '대표', mode: 'AND', approvers: [ceo] });
    if (fin.length) out.push({ label: STEP, mode: 'OR', approvers: fin });
    return out;
  }
  function isStepRow(r) { return String(r.label || '') === STEP && truthy_(r.locked); }

  /** 품목 줄 정리 + 합계. prev = 이미 상신된 문서(결재 전 수정)면 재무 입금 기록은 그대로 둔다 */
  function normalize(data, prev) {
    var rows = Array.isArray(data.lines) ? data.lines : [];
    rows = rows.map(function (r) {
      r = r || {};
      var o = { name: cut(r.name, 120), code: cut(r.code, 40), qty: cut(r.qty, 14).replace(/[^\d.]/g, ''), price: cut(r.price, 14).replace(/[^\d.]/g, ''), amt: cut(r.amt, 16).replace(/[^\d.]/g, '') };
      var q = numv(o.qty), p = numv(o.price), a = numv(o.amt);
      if (!(a > 0) && q > 0 && p > 0) o.amt = r2(q * p).toFixed(2);
      else if (a > 0) o.amt = r2(a).toFixed(2);
      return o;
    }).filter(function (o) { return o.name || o.code || o.qty || o.price || o.amt; });
    data.lines = rows;
    var tot = r2(rows.reduce(function (s, o) { var a = numv(o.amt); return s + (a > 0 ? a : 0); }, 0));
    data.usdTotal = tot > 0 ? usd(tot) : '';
    data.usdTotalNum = tot > 0 ? tot.toFixed(2) : '';
    var fx = numv(data.fxRate);
    data.fxRate = fx > 0 ? String(fx) : '';
    if (!(numv(data.amount) > 0) && fx > 0 && tot > 0) data.amount = String(Math.round(tot * fx));
    data.amount = numv(data.amount) > 0 ? String(Math.round(numv(data.amount))) : '';
    data.invNo = cut(data.invNo, 40); data.oyPo = cut(data.oyPo, 60); data.shipRef = cut(data.shipRef, 300);
    var pd = prev && prev.data || {};
    data.recv = Array.isArray(pd.recv) ? pd.recv : [];
    fixRecv(data);
    if (!prev || prev.status === 'draft' || !pd.entity) { data.entity = entity(); data.payee = payee(); }
    else { data.entity = pd.entity; data.payee = pd.payee; }
    return data;
  }
  /** 입금 합계·미수 칸 다시 계산 */
  function fixRecv(data) {
    var rs = Array.isArray(data.recv) ? data.recv : [];
    var got = r2(rs.reduce(function (s, r) { var n = numv(r.usd); return s + (n > 0 ? n : 0); }, 0));
    var krw = rs.reduce(function (s, r) { var n = numv(r.krw); return s + (n > 0 ? n : 0); }, 0);
    var fee = rs.reduce(function (s, r) { var n = numv(r.fee); return s + (n > 0 ? n : 0); }, 0);
    var tot = numv(data.usdTotalNum) > 0 ? numv(data.usdTotalNum) : 0, bal = r2(tot - got);
    data.recvUsd = got ? got.toFixed(2) : '';
    data.recvOn = rs.length ? 'Y' : '';
    data.recvSum = rs.length ? (usd(got) + ' 입금 (' + rs.length + '건' + (krw ? ' · 원화 ' + krw.toLocaleString('ko-KR') + '원' : '') + (fee ? ' · 수수료 ' + fee.toLocaleString('ko-KR') + '원' : '') + ') · ' + (Math.abs(bal) < 0.01 ? '미수 없음' : bal > 0 ? '미수 ' + usd(bal) : '초과 입금 ' + usd(-bal))) : '';
    return { got: got, tot: tot, bal: bal, krw: krw, fee: fee };
  }
  function title(data) {
    var parts = [];
    if (data.invNo) parts.push(data.invNo);
    if (data.usdTotal) parts.push(data.usdTotal);
    if (data.dueDate) parts.push('기한 ' + String(data.dueDate).slice(5).replace('-', '.'));
    var tr = String(data.usTrade || ''), tag = /샘플/.test(tr) ? '샘플' : /물류|재청구/.test(tr) ? '재청구' : '';
    return parts.length ? '[미국법인 입금' + (tag ? '·' + tag : '') + '] LIVEORALS CORP. · ' + parts.join(' · ') : '';
  }
  function validate(data) {
    var errs = [];
    (data.lines || []).forEach(function (o, i) {
      var miss = [];
      if (!o.name) miss.push('품명');
      if (!(numv(o.qty) > 0)) miss.push('수량');
      if (!(numv(o.amt) > 0)) miss.push('단가 또는 금액');
      if (miss.length) errs.push('청구 품목 ' + (i + 1) + '줄(' + miss.join('·') + ')');
    });
    if ((data.lines || []).length && !(numv(data.usdTotalNum) > 0)) errs.push('청구 합계(USD)');
    if (data.invDate && data.dueDate && String(data.dueDate) < String(data.invDate)) errs.push('입금 기한(인보이스 발행일보다 뒤)');
    if (!data.usCheck) errs.push('미국법인 정보 확인');
    return errs;
  }

  // ---------- 입금 기록 ----------
  function recvRow(d, c) {
    var date = cut(d.date, 10), u = numv(d.usd), rate = numv(d.rate), krw = numv(d.krw), fee = numv(d.fee);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err_('invalid', '입금일을 넣어 주세요');
    if (!(u > 0)) throw err_('invalid', '입금액(USD)을 넣어 주세요');
    if (!(krw > 0) && rate > 0) krw = Math.round(u * rate);
    if (!(rate > 0) && krw > 0) rate = Math.round(krw / u * 100) / 100;
    return { date: date, usd: r2(u).toFixed(2), rate: rate > 0 ? String(rate) : '', krw: krw > 0 ? String(Math.round(krw)) : '', fee: fee > 0 ? String(Math.round(fee)) : '',
      memo: cut(d.memo, 200), by: c.email, byName: (c.user && c.user.name) || c.email, at: nowIso_() };
  }
  function canRecv(x, c) {
    if (!x || x.formId !== FORM || !c || !c.user || !isFin(c.user)) return false;
    if (x.status === 'progress') return true;
    return x.status === 'done' && Org.has(c.user, 'admin');
  }
  function addRecv(x, row, c) {
    var data = JSON.parse(JSON.stringify(x.data || {}));
    data.recv = (Array.isArray(data.recv) ? data.recv : []).concat([row]);
    if (data.recv.length > 30) throw err_('invalid', '입금 기록은 30건까지 넣을 수 있어요');
    var s = fixRecv(data);
    Db.update('Docs', x, { data: data, updatedAt: nowIso_() });
    Db.insert('History', { docId: x.docId, at: nowIso_(), actor: c.email, action: '입금 기록', detail: row.date + ' · ' + usd(row.usd) + (row.krw ? ' · ' + Number(row.krw).toLocaleString('ko-KR') + '원' : '') + (row.rate ? ' · 환율 ' + row.rate : '') + (row.fee ? ' · 수수료 ' + Number(row.fee).toLocaleString('ko-KR') + '원' : '') + (row.memo ? ' · ' + row.memo : '') });
    return s;
  }
  /** 재무: 입금 기록 추가(op add) / 지우기(op del, i = 줄 번호). 입금 확인 차례가 아니어도 진행 중이면 기록 가능(분할 입금) */
  function recvApi(d, c) {
    var x = Db.one('Docs', 'docId', (d || {}).docId);
    if (!x || x.formId !== FORM || x.status === 'deleted') throw err_('no_doc', '미국법인 입금 요청서를 찾을 수 없습니다');
    if (!canRecv(x, c)) throw err_('forbidden', x.status === 'done' ? '완료된 문서는 최고관리자만 입금 기록을 고칠 수 있어요' : x.status !== 'progress' ? '진행 중인 문서만 입금을 기록할 수 있어요' : '입금 기록은 재무·최고관리자만 할 수 있어요');
    if (d.op === 'del') {
      var data = JSON.parse(JSON.stringify(x.data || {})), rs = Array.isArray(data.recv) ? data.recv : [], i = Number(d.i);
      if (!(i >= 0 && i < rs.length)) throw err_('invalid', '지울 입금 기록을 찾을 수 없어요');
      var gone = rs.splice(i, 1)[0]; data.recv = rs; fixRecv(data);
      Db.update('Docs', x, { data: data, updatedAt: nowIso_() });
      Db.insert('History', { docId: x.docId, at: nowIso_(), actor: c.email, action: '입금 기록 삭제', detail: gone.date + ' · ' + usd(gone.usd) });
    } else {
      var s = addRecv(x, recvRow(d, c), c);
      var y = Db.one('Docs', 'docId', x.docId);
      if (y.author !== c.email) { try { Out.notify(y.author, y, '입금 기록', '입금 ' + usd(s.got) + ' / 청구 ' + usd(s.tot) + (Math.abs(s.bal) < 0.01 ? ' · 미수 없음' : s.bal > 0 ? ' · 미수 ' + usd(s.bal) : '')); } catch (e) { /* 알림 실패는 무시 */ } }
    }
    ledger(Db.one('Docs', 'docId', x.docId));
    return Engine.getDoc(x.docId, c);
  }
  /** Engine.act에서 부름: 내가 승인하려는 칸이 '입금 확인'이면 입금 기록을 확인(같이 보낸 입금 d.recv가 있으면 먼저 기록)하고 결재 의견을 만든다 */
  function beforeApprove(x, mine, d, c, cm) {
    if (!mine.some(isStepRow)) return cm;
    var row = d.recv && (d.recv.usd || d.recv.date) ? recvRow(d.recv, c) : null; // 검사를 다 통과한 뒤에만 기록한다
    var data = JSON.parse(JSON.stringify(x.data || {}));
    if (row) data.recv = (Array.isArray(data.recv) ? data.recv : []).concat([row]);
    var s = fixRecv(data);
    if (!(data.recv || []).length) throw err_('invalid', '입금 내역(입금일·USD)을 먼저 기록해 주세요');
    if (Math.abs(s.bal) >= 0.01 && !cm) throw err_('invalid', '청구 ' + usd(s.tot) + ', 입금 ' + usd(s.got) + ' (차이 ' + usd(Math.abs(s.bal)) + '). 차액 사유(송금 수수료·분할 입금 등)를 의견에 적어 주세요');
    if (row) addRecv(x, row, c);
    var last = data.recv.map(function (r) { return r.date; }).sort().pop();
    return ('입금 확인 · ' + usd(s.got) + ' (' + data.recv.length + '건, 마지막 ' + last + ')' + (cm ? ' · ' + cm : '')).slice(0, 1000);
  }

  // ---------- 화면 정보 ----------
  function bootInfo(c) {
    if (!c || !c.user || Org.isGuest(c.user)) return null;
    return { entity: entity(), payee: payee(), canEdit: isFin(c.user), ledger: Db.cfg('usLedgerSheetId', '') ? 'https://docs.google.com/spreadsheets/d/' + Db.cfg('usLedgerSheetId', '') + '/edit' : '' };
  }
  function docInfo(x, st, c) {
    var data = JSON.parse(JSON.stringify(x.data || {})), s = fixRecv(data);
    var cur = Number(x.curSeq), turn = x.status === 'progress' && st.some(function (r) { return Number(r.seq) === cur && r.approver === c.email && r.status === 'pending' && isStepRow(r); });
    var atStep = x.status === 'progress' && st.some(function (r) { return Number(r.seq) === cur && isStepRow(r); });
    return { entity: data.entity || entity(), payee: data.payee || payee(), total: s.tot, got: s.got, bal: s.bal, krw: s.krw, fee: s.fee, recv: data.recv || [],
      canRecv: canRecv(x, c), turn: turn, atStep: atStep, overdue: x.status === 'progress' && s.bal >= 0.01 && !!data.dueDate && String(data.dueDate) < today() };
  }

  // ---------- 이벤트 · 대장 시트 · 기한 알림 ----------
  function onEvent(d, ev) {
    if (ev === 'submit') {
      var data = JSON.parse(JSON.stringify(d.data || {}));
      if (!data.invNo && d.docNo) {
        data.invNo = 'LAV-US-' + String(d.docNo).replace(/^.*?-(\d{8})-.*?-(\d+)$/, '$1-$2');
        Db.update('Docs', d, { data: data, title: title(data) || d.title });
        d = Db.one('Docs', 'docId', d.docId);
      }
    }
    ledger(d);
  }
  var HEAD = ['문서번호', '상태', '거래 구분', '인보이스 번호', '인보이스일', '입금 기한', '청구 USD', '입금 USD', '미수 USD', '최근 입금일', '원화 입금액', '수수료(원)', '평균 환율', '올리브영 US PO', '출고·선적', '기안자', '상신', '완료', '바로가기'];
  var ST = { progress: '진행 중', done: '완료(입금 확인)', rejected: '반려', withdrawn: '회수', draft: '임시저장' };
  function ledgerSheet(create) {
    var id = String(Db.cfg('usLedgerSheetId', '') || '');
    if (id === 'off') return null;
    var ss;
    if (id) ss = SpreadsheetApp.openById(id);
    else if (create) {
      ss = SpreadsheetApp.create('[재무] 미국법인(LIVEORALS CORP.) 입금 대장 (전자결재 자동)');
      Db.setCfg('usLedgerSheetId', ss.getId(), '미국법인 입금 대장 시트 (전자결재가 씀, off = 끔)');
      try { var fd = String(Db.cfg('usLedgerFolderId', '') || ''); if (fd) DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(fd)); } catch (e) { /* 폴더 이동 실패는 무시 */ }
    } else return null;
    var sh = ss.getSheetByName(TAB);
    if (!sh) { sh = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 ? ss.getSheets()[0].setName(TAB) : ss.insertSheet(TAB); }
    if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#eef2ff'); sh.setFrozenRows(1); }
    return sh;
  }
  function ledgerRow(x) {
    var data = JSON.parse(JSON.stringify(x.data || {})), s = fixRecv(data), rs = data.recv || [];
    var last = rs.map(function (r) { return r.date; }).sort().pop() || '';
    var avg = s.got > 0 && s.krw > 0 ? Math.round(s.krw / s.got * 100) / 100 : '';
    var url = (prop_('APP_URL') || 'https://livedent.github.io/live-approval/') + '#/doc/' + x.docId;
    var day = function (v) { return String(v || '').slice(0, 10); };
    return [x.docNo, ST[x.status] || x.status, data.usTrade || '', data.invNo || '', data.invDate || '', data.dueDate || '', s.tot || '', s.got || '', s.tot ? r2(s.bal) : '', last, s.krw || '', s.fee || '', avg, data.oyPo || '', data.shipRef || '', x.authorName || '', day(x.submittedAt), day(x.doneAt), url]
      .map(function (v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; });
  }
  function ledger(x) {
    if (!x || x.formId !== FORM || !x.docNo || x.orgId === 'GUEST') return 0;
    try {
      var sh = ledgerSheet(false); if (!sh) return 0;
      var n = sh.getLastRow(), keys = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
      var at = keys.indexOf(x.docNo), row = ledgerRow(x);
      if (at >= 0) sh.getRange(at + 2, 1, 1, row.length).setValues([row]);
      else sh.getRange(n + 1, 1, 1, row.length).setValues([row]);
      return 1;
    } catch (e) { console.error('usr ledger', e); return -1; }
  }
  /** 평일 09시 daily: 입금 기한이 지났는데 미수가 남은 진행 중 문서 → 기안자 + 재무 입금 확인 담당 알림 */
  function remind(now) {
    var td = Utilities.formatDate(now || new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), every = Math.max(1, Number(Db.cfg('usRemindEvery', 7)) || 7), sent = 0;
    if (String(Db.cfg('usRemindOn', 'on')) === 'off') return 0;
    Db.rows('Docs').filter(function (x) { return x.formId === FORM && x.status === 'progress' && x.orgId !== 'GUEST'; }).forEach(function (x) {
      var data = JSON.parse(JSON.stringify(x.data || {})), s = fixRecv(data);
      if (!data.dueDate || String(data.dueDate) >= td || s.bal < 0.01) return;
      var lastR = String(data.remindAt || '');
      if (lastR && (new Date(td) - new Date(lastR)) / 86400000 < every) return;
      var late = Math.round((new Date(td) - new Date(String(data.dueDate))) / 86400000);
      var to = {}; to[x.author] = 1;
      Db.find('Steps', 'docId', x.docId).forEach(function (r) { if (isStepRow(r) && OPENS[r.status]) to[r.approver] = 1; });
      var extra = '입금 기한 ' + data.dueDate + ' (' + late + '일 지남) · 청구 ' + usd(s.tot) + ' · 입금 ' + usd(s.got) + ' · 미수 ' + usd(s.bal) + '\n미국법인(LIVEORALS CORP.) 송금 여부를 확인하고, 들어왔으면 재무가 문서에서 입금을 기록해 주세요.';
      Object.keys(to).forEach(function (e) { try { Out.notify(e, x, '입금 기한 지남', extra); } catch (err) { /* 무시 */ } });
      data.remindAt = td;
      Db.update('Docs', x, { data: data });
      Db.insert('History', { docId: x.docId, at: nowIso_(), actor: 'system', action: '입금 기한 알림', detail: late + '일 지남 · 미수 ' + usd(s.bal) });
      sent++;
    });
    return sent;
  }
  var OPENS = { wait: 1, pending: 1 };

  /** 재무·최고관리자: 미국법인·라브 입금 정보 고치기 (entity / payee), 최고관리자: 대장 시트 만들기(ledger) */
  function setup(d, c) {
    if (!c || !c.user || !isFin(c.user)) throw err_('forbidden', '재무·최고관리자만 할 수 있습니다');
    var out = { form: ensureForm() };
    if (d.entity) { var e = entity(); E_KEYS.forEach(function (k) { if (d.entity[k] !== undefined) e[k] = cut(d.entity[k], 200); }); if (!e.name) throw err_('invalid', '미국법인 이름을 넣어 주세요'); Db.setCfg('usEntity', JSON.stringify(e), '미국법인(LIVEORALS CORP.) 정보 (재무·관리자가 화면에서 고침)'); out.entity = e; }
    if (d.payee) { var p = payee(); P_KEYS.forEach(function (k) { if (d.payee[k] !== undefined) p[k] = cut(d.payee[k], 200); }); Db.setCfg('usPayee', JSON.stringify(p), '라브 입금 받을 계좌 (재무·관리자가 화면에서 고침)'); out.payee = p; }
    if (d.ledger) {
      if (!Org.has(c.user, 'admin')) throw err_('forbidden', '대장 시트는 최고관리자만 만들 수 있습니다');
      if (d.folderId) Db.setCfg('usLedgerFolderId', cut(d.folderId, 80), '미국법인 입금 대장 시트를 만들 폴더');
      var sh = ledgerSheet(true), n = 0;
      Db.rows('Docs').filter(function (x) { return x.formId === FORM && x.docNo && x.status !== 'deleted' && x.status !== 'draft'; }).forEach(function (x) { if (ledger(x) === 1) n++; });
      out.ledger = sh ? 'https://docs.google.com/spreadsheets/d/' + Db.cfg('usLedgerSheetId', '') + '/edit' : ''; out.synced = n;
    }
    out.info = bootInfo(c);
    return out;
  }

  return { FORM: FORM, STEP: STEP, ensureForm: ensureForm, line: line, normalize: normalize, title: title, validate: validate, recvApi: recvApi, beforeApprove: beforeApprove,
    bootInfo: bootInfo, docInfo: docInfo, onEvent: onEvent, remind: remind, setup: setup, ledger: ledger, entity: entity, payee: payee, isStepRow: isStepRow };
})();
