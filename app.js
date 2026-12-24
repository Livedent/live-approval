/* 라브 전자결재 v0.3 화면 (빌드 도구 없는 순수 JS)
 * 구성: 공통 도구 → API/로그인 → 틀(사이드·탭바) → 목록 → 문서 보기 → 작성 → 내 결재선·관리 → 클릭 처리
 * 서버 동작 이름은 server/Code.gs 의 ROUTES 와 같다.
 */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const DEMO = !CFG.API_URL || new URLSearchParams(location.search).has('demo');
  // 운영 주소에서는 '로그인 없이 체험(게스트 입장)'을 막는다 (개발용 localhost에서만 ?demo=1 동작)
  if (DEMO && CFG.API_URL && /\.github\.io$/.test(location.hostname)) { location.replace(location.pathname); return; }
  const app = document.getElementById('app');
  const TKEY = DEMO ? 'la_demo_t' : 'la_t'; // 게스트(체험)와 실제 로그인을 섞지 않음

  // ---------- 공통 도구 ----------
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => (n === '' || n == null || isNaN(Number(n))) ? '' : Number(n).toLocaleString('ko-KR') + '원';
  // 서버 시각은 UTC ISO(…Z)로 저장됨 → 한국 시간으로 바꿔 보여 준다 (v0.18.3, 2026-12-08: 예전엔 UTC 날짜만 잘라서 오전 9시 전 상신이 전날로 보이고 시간이 없었음)
const kst = s => { const v = String(s || ''); if (!/T\d{2}:\d{2}/.test(v) || !/(Z|[+-]\d{2}:?\d{2})$/.test(v)) return ''; const t = Date.parse(v); return isNaN(t) ? '' : new Date(t + 9 * 3600e3).toISOString(); };
const day = s => { const k = kst(s); return k ? k.slice(0, 10) : String(s || '').slice(0, 10); };
const dtm = s => { const k = kst(s); return k ? k.slice(0, 10) + ' ' + k.slice(11, 16) : String(s || '').slice(0, 16).replace('T', ' '); };
const isCopy = d => !!(d && (d.legacy || d.sample || d.source === 'legacy' || d.source === 'sample'));
  const clone = o => JSON.parse(JSON.stringify(o));
  const ST = { draft: '임시저장', progress: '진행중', done: '완료', rejected: '반려', withdrawn: '회수' };
  const SS = { wait: '대기', pending: '결재 안 함', approved: '승인', rejected: '반려', skipped: '생략', canceled: '취소' };
  const BOXES = [['todo', '결재 대기'], ['progress', '진행중'], ['done', '완료'], ['rejected', '반려·회수'], ['cc', '참조'], ['draft', '임시저장']];
  const MYBOX = ['progress', 'done', 'rejected', 'draft']; // 폰 하단 탭 '내 문서'에 묶이는 문서함
  const LABELS = ['승인', '합의', '협조', '확인'];
  const TITLES = ['사원', '주임', '대리', '과장', '차장', '부장', '팀장', '부팀장', '실장', '소장', '반장', '대표', '원장'];
  const ROLE_DEFS = [['admin', '최고관리자', '로그인 승인·인원·부서 관리'], ['ceo', '대표', '모든 문서 열람'], ['finance', '재무', '모든 문서 열람, 규칙 편집, 지결 재무 협조'], ['decide', '전결', '결재 차례에 전결 버튼'], ['viewAll', '전체 열람', '모든 문서 열람'], ['editor', '규칙 편집', '규칙·매뉴얼 수정']];
  const VISS = { org: '사업장 전체', team: '우리 부서만', 'private': '비공개 (결재선·참조자만)' };
  const dleft = iso => { const t = new Date(iso).getTime(); return isNaN(t) ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000)); };
  const man = n => { n = Number(n) || 0; return n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : n >= 1e4 ? Math.round(n / 1e4).toLocaleString('ko-KR') + '만' : n.toLocaleString('ko-KR'); };
  const P = {
    check: 'M5 12l5 5L20 7', clock: 'M12 7v5l3 2M12 21a9 9 0 110-18 9 9 0 010 18z', done: 'M4 6h16M4 12h16M4 18h10', menu: 'M4 7h16M4 12h16M4 17h16',
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', search: 'M11 18a7 7 0 110-14 7 7 0 010 14zM20 20l-4-4', lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z',
    clip: 'M8 12l6-6a3 3 0 014 4l-8 8a5 5 0 01-7-7l7-7', link: 'M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1', cam: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z', cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', down: 'M12 4v12M7 11l5 5 5-5M5 20h14', up: 'M12 19V7M7 12l5-5 5 5', dn: 'M12 5v12M7 12l5 5 5-5',
    inbox: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5', file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7M8 11h7',
    msg: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
    home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
    org: 'M12 4v4M5 20v-5h14v5M12 8v7M8 8h8M3 15h4v5H3zM17 15h4v5h-4zM10 15h4v5h-4z',
    shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
    bell: 'M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7zM10 20h4'
  };
  const icon = (n, cls) => `<svg class="ico ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;

  const S = { org: { tab: 'chart', f: { q: '', org: '', team: '', st: '' }, chart: null, users: [], ns: null }, shr: null, dash: null, fo: '', ft: '', rq: { items: [], f: { tab: 'board', type: '', st: '', q: '' }, loaded: false, canManage: false }, req: null, token: loadToken(), boot: null, box: 'todo', list: [], total: 0, sel: new Set(), q: '', formId: '', doc: null, cmp: null, view: '', refCands: null };
  const isMe = r => S.boot && S.boot.me.roles.includes(r);
  // ---------- 규칙·매뉴얼 도구 ----------
  const DAY = 86400000;
  const isNew = (at, days) => at && (Date.now() - new Date(at).getTime()) < (days || 14) * DAY;
  const G = () => (S.boot && S.boot.guides) || { list: [], logs: [], canEdit: false };
  /** v0.44 규칙·매뉴얼의 {재무담당}·{인사담당} = 지금 그 부서 담당자 이름 (입퇴사하면 자동으로 바뀜, 화면 표시만) */
  const tk = s => String(s == null ? '' : s).replace(/\{(\S{1,6})담당\}/g, (m, k) => { const n = ((S.boot && S.boot.slotNames) || {})[k]; return n ? n : k + '팀 담당'; });
  function md(s) {
    const out = []; let ul = false;
    tk(s).split('\n').forEach(line => {
      let h = esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      if (/^- /.test(line)) { if (!ul) { out.push('<ul>'); ul = true; } out.push('<li>' + h.slice(2) + '</li>'); return; }
      if (ul) { out.push('</ul>'); ul = false; }
      if (/^## /.test(line)) out.push('<h5>' + h.slice(3) + '</h5>'); else if (line.trim()) out.push('<p>' + h + '</p>');
    });
    if (ul) out.push('</ul>');
    return out.join('');
  }
  /** 사업소득 3.3%: 소득세 3%(10원 미만 버림), 지방소득세 = 소득세의 10%(10원 미만 버림) */
  function w33(gross) { const g = Math.floor(Number(gross) || 0); const tax = Math.floor(g * 0.03 / 10) * 10; const loc = Math.floor(tax * 0.1 / 10) * 10; return { g, tax, loc, net: g - tax - loc }; }
  const guideFor = (formId, expType) => G().list.find(x => x.formId === formId && (x.expType || '') === (expType || ''));
  const person = e => (S.boot.people.find(p => p.email === e) || { name: e, team: '' });

  let toastT;
  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, bad ? 4200 : 2400);
  }

  // ---------- API ----------
  // ---------- 처리 중 표시 (모래시계) ----------
  const READS = new Set(['inbCatalogGet', 'inbBoard', 'mapGet', 'userLog', 'drivesStatus', 'me', 'boot', 'list', 'get', 'dashboard', 'teams', 'orgChart', 'adminUsers', 'notifyStatus', 'requests', 'req', 'guides', 'file', 'guideLog']);
  const HOURGLASS = '<svg class="hg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12M6 22h12M7 2v4.5a5 5 0 0 0 2 4L12 12l-3 1.5a5 5 0 0 0-2 4V22M17 2v4.5a5 5 0 0 1-2 4L12 12l3 1.5a5 5 0 0 1 2 4V22"/></svg>';
  const ACT_MSG = { usRecv: '입금을 기록하는 중입니다', usSetup: '미국법인 정보를 저장하는 중입니다', flowRoster: '플로우 회사조직도와 비교하는 중입니다', lateAttach: '후발행 증빙을 첨부하는 중입니다', upload: '파일을 올리는 중입니다', file: '파일을 받는 중입니다', submit: '상신하는 중입니다', save: '임시저장하는 중입니다', act: '결재 처리 중입니다', bulkApprove: '일괄 승인 중입니다',
    withdraw: '회수하는 중입니다', remove: '삭제하는 중입니다', comment: '댓글을 올리는 중입니다', addApprover: '결재자를 추가하는 중입니다', shareSet: '공개 범위를 바꾸는 중입니다',
    docEdit: '문서를 고치는 중입니다', shipResync: '발송리스트에 다시 쓰는 중입니다', shipCheck: '발송리스트 연결을 확인하는 중입니다',
    drivesSync: '공유 드라이브를 만들고 권한을 맞추는 중입니다. 1~3분 걸릴 수 있어요', adminBulk: '승인 처리 중입니다 (공유 드라이브 권한 포함)', adminUpdateUser: '저장하는 중입니다 (공유 드라이브 권한 포함)', mapLink: '연결을 저장하는 중입니다', mapReqSave: '매칭 요청을 저장하는 중입니다', mapReqSet: '처리 중입니다', mapIgnore: '저장하는 중입니다', adminUpdateUsers: '인원 정보를 저장하는 중입니다 (공유 드라이브 권한 포함)',
    teamSave: '부서를 저장하는 중입니다 (공유 드라이브 포함)', orgSave: '저장하는 중입니다', attachFolderSave: '폴더를 지정하는 중입니다', notifyTest: '테스트 알림을 보내는 중입니다', prefsSave: '저장하는 중입니다', lineSave: '결재선을 저장하는 중입니다', guideSave: '규칙을 저장하는 중입니다' };
  const READ_MSG = { mapGet: '상품 매핑 데이터를 불러오는 중…', dashboard: '대시보드를 불러오는 중…', list: '문서 목록을 불러오는 중…', get: '문서를 불러오는 중…', orgChart: '조직도를 불러오는 중…', adminUsers: '인원 목록을 불러오는 중…', file: '파일을 불러오는 중…', boot: '불러오는 중…', me: '로그인 확인 중…' };
  let busyN = 0, busyW = 0, busyT = null, busyAct = '', busySince = 0;
  function busyShow(msg, block) {
    let el = document.getElementById('busy');
    if (!el) { el = document.createElement('div'); el.id = 'busy'; document.body.appendChild(el); }
    el.className = 'on' + (block ? ' block' : '');
    el.innerHTML = '<div class="bx">' + HOURGLASS + '<span>' + esc(msg) + '</span></div>';
  }
  function busyHide() { const el = document.getElementById('busy'); if (el) el.className = ''; document.body.classList.remove('wait'); }
  function busyUpdate() {
    clearTimeout(busyT);
    if (!busyN) return busyHide();
    busyT = setTimeout(function tick() {
      if (!busyN) return;
      document.body.classList.add('wait');
      const long = Date.now() - busySince > 8000;
      const base = busyW ? (ACT_MSG[busyAct] || '처리 중입니다') : (READ_MSG[busyAct] || '불러오는 중…');
      busyShow(base + (busyW ? '. 잠시만 기다려 주세요' : '') + (long ? ' (조금 더 걸리고 있어요)' : ''), busyW > 0);
      busyT = setTimeout(tick, 2000);
    }, 250);
  }
  async function api(action, data, retried) {
    const w = !READS.has(action) && !DEMO;
    if (!busyN) busySince = Date.now();
    busyN++; if (w) { busyW++; busyAct = action; } else if (!busyW) busyAct = action; busyUpdate();
    try { return await apiRun(action, data, retried); }
    finally { busyN--; if (w) busyW--; busyUpdate(); }
  }
  async function apiRun(action, data, retried) {
    let j;
    if (DEMO) { await new Promise(r => setTimeout(r, 60)); j = window.MockApi(S.token, action, clone(data || {})); }
    else {
      let res;
      try { res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify({ token: S.token, action, data: data || {} }) }); }
      catch (e) { throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요'); }
      j = await res.json();
    }
    if (!j.ok) {
      if (/^auth_/.test(j.error) && !DEMO) {
        setToken(''); clearSnap();
        // 로그인 키가 끝났으면(보통 30일 안 쓴 경우) 구글에 조용히 다녀와 같은 화면으로 돌아온다
        if (!retried && (j.error === 'auth_expired' || j.error === 'auth_required') && canSilent()) { busy('로그인 중…'); googleGo({ silent: true }); }
        else renderLogin(j.message);
      }
      const er = new Error(j.message || j.error); er.code = j.error; throw er;
    }
    if (j.sess && !DEMO) setToken(j.sess); // 서버가 연장한 새 로그인 키
    return j.data;
  }
  async function run(fn, btn) {
    if (btn) btn.disabled = true;
    try { return await fn(); } catch (e) { toast(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
  }
  // ---------- 로그인 (v1.19.0, 2026-12-12): MCP 연결처럼 '구글에서 한 번 허용 → 계속 로그인' ----------
  // 1) 구글 로그인 페이지로 갔다 온다(팝업·원탭·FedCM 없음). 처음 한 번만 계정 선택·허용.
  // 2) 돌아오면 서버(login)가 구글 확인 후 30일 로그인 키(las.…)를 준다. 쓰는 동안 서버가 하루마다 새 키(sess)로 연장.
  // 3) 키가 끝났으면 예전에 로그인한 계정으로 구글에 조용히(prompt=none) 다녀온다. 안 되면 로그인 버튼 화면.
  const OKEY = 'la_oauth', LKEY = 'la_last', NOAUTO = 'la_noauto', SILENT = 'la_silent_at';
  function tokPayload(t) { try { return JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return null; } }
  function jwtExp(t) { const p = tokPayload(t); return p && p.exp ? p.exp * 1000 : 0; }
  function loadToken() {
    if (DEMO) return sessionStorage.getItem(TKEY) || '';
    const t = localStorage.getItem(TKEY) || '';
    return t && jwtExp(t) > Date.now() + 120000 ? t : '';
  }
  function setToken(t) {
    S.token = t;
    const st = DEMO ? sessionStorage : localStorage;
    if (t) st.setItem(TKEY, t); else { st.removeItem(TKEY); sessionStorage.removeItem(TKEY); }
    if (t && !DEMO) { const p = tokPayload(t); if (p && p.email) localStorage.setItem(LKEY, p.email); }
  }
  function lastEmail() {
    const e = localStorage.getItem(LKEY); if (e) return e;
    try { const o = JSON.parse(localStorage.getItem('la_snap1') || 'null'); return (o && o.email) || ''; } catch (x) { return ''; }
  }
  function redirectUri() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
  function rnd() { const a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  /** 구글 로그인 페이지로 이동. silent = 화면 없이 확인만(안 되면 error로 돌아옴), pick = 계정 고르기 */
  function googleGo(opt) {
    opt = opt || {};
    const st = { state: rnd(), nonce: rnd(), back: /^#\//.test(location.hash) ? location.hash : '', silent: !!opt.silent };
    sessionStorage.setItem(OKEY, JSON.stringify(st));
    if (opt.silent) sessionStorage.setItem(SILENT, String(Date.now()));
    const q = { client_id: CFG.CLIENT_ID, redirect_uri: redirectUri(), response_type: 'id_token', scope: 'openid email profile', state: st.state, nonce: st.nonce };
    const last = lastEmail();
    if (opt.pick) q.prompt = 'select_account';
    else { if (opt.silent) q.prompt = 'none'; if (last) q.login_hint = last; }
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(q).toString());
  }
  /** 구글에서 돌아온 주소(#id_token=… 또는 #error=…)를 읽고 주소창을 원래 화면으로 되돌린다. 해당 없으면 null */
  function oauthReturn() {
    const h = location.hash || '';
    if (!/^#(.*&)?(id_token|error|state)=/.test(h)) return null;
    const p = new URLSearchParams(h.slice(1));
    let st = null; try { st = JSON.parse(sessionStorage.getItem(OKEY) || 'null'); } catch (e) { /* 무시 */ }
    sessionStorage.removeItem(OKEY);
    history.replaceState(null, '', location.pathname + location.search + ((st && st.back) || ''));
    if (!st || p.get('state') !== st.state) return { err: '로그인 확인값이 맞지 않아요. 아래 버튼을 다시 눌러 주세요' };
    if (p.get('error')) return { err: st.silent ? '' : (p.get('error') === 'access_denied' ? '구글에서 허용하지 않아 로그인이 취소됐어요' : '구글 로그인에 실패했어요 (' + p.get('error') + ')') };
    const t = p.get('id_token') || '', pl = tokPayload(t);
    if (!pl || pl.nonce !== st.nonce) return { err: '로그인 확인값이 맞지 않아요. 아래 버튼을 다시 눌러 주세요' };
    return { idToken: t, email: pl.email || '' };
  }
  /** 구글 확인 토큰 → 서버 로그인 키로 바꾸고 시작 */
  async function finishLogin(r) {
    busy('로그인 중…');
    S.token = r.idToken; // 이번 한 번만 구글 토큰으로 서버에 확인
    try {
      const o = await apiRun('login', {}, true);
      localStorage.removeItem(NOAUTO);
      setToken(o.token); start();
    } catch (e) { if (!/^auth_/.test(e.code || '')) { setToken(''); renderLogin(e.message); } }
  }
  /** 예전에 로그인했던 브라우저면 조용히 다시 로그인해 본다 (1분 안에 이미 해 봤으면 안 함 = 무한 반복 방지, 로그아웃했으면 안 함) */
  function canSilent() {
    return !DEMO && !!CFG.CLIENT_ID && !!lastEmail() && !localStorage.getItem(NOAUTO) && Date.now() - Number(sessionStorage.getItem(SILENT) || 0) > 60000;
  }
  const busy = msg => { app.innerHTML = `<div class="center"><div class="card login"><div class="logo">LAV</div><div class="hgbig">${HOURGLASS}</div><p class="sub">${esc(msg || '로그인 중…')}<br>잠시만 기다려 주세요. 버튼을 다시 누르지 않아도 됩니다.</p></div></div>`; };

  // ---------- 로그인, 가입 ----------
  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }

  function renderLogin(msg) {
    const name = CFG.APP_NAME || '라브 전자결재';
    app.innerHTML = `<div class="center"><div class="card login"><div class="logo">LAV</div><h1>${esc(name)}</h1>
      <p class="sub">회사 구글 계정(@liveorals.com, @liveliveh.com) 또는 지메일로 로그인하세요.<br>처음 로그인하면 최고관리자 승인 후 사용할 수 있어요.</p>
      ${DEMO ? demoWho() : `<div id="gbtn"><button class="btn pri" data-a="g-login">구글 계정으로 로그인</button></div>
      <p class="sub">처음 한 번만 구글에서 '허용'을 누르면 30일 동안 로그인이 유지돼요.<br><button class="link" data-a="g-pick">다른 구글 계정으로 로그인</button></p>`}${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      ${DEMO ? (CFG.API_URL ? '<p><a href="./">회사 계정 로그인으로 돌아가기</a></p>' : '') : ''}</div></div>`;
  }
  function demoWho() {
    return `<p><span class="demo">게스트 체험</span> 실제 회사 데이터가 아닌 가짜 데이터이고, 이 브라우저에만 저장됩니다. 누구로 들어갈까요? (들어간 뒤 로그아웃하면 다른 사람으로 바꿔 결재 흐름을 볼 수 있어요)</p>
      <div class="who">${window.DEMO_PEOPLE.map(p => `<button data-a="demo-as" data-e="${esc(p[0])}"><b>${esc(p[1])}</b><small>${esc(p[3])}</small></button>`).join('')}</div>
      <p><button class="link" data-a="demo-reset">체험 데이터 처음으로</button></p>`;
  }

  async function renderRegister(me) {
    const tm = await run(() => api('teams')) || { orgs: [], teams: [] };
    app.innerHTML = `<div class="center"><form class="card" id="regf"><h3>처음 오셨네요</h3><p class="sub">${esc(me.email)}</p>
      <label class="fl req"><span>이름</span><input name="name" required value="${esc(me.name)}"></label>
      <label class="fl req"><span>사업장</span><select name="org" id="reg-org">${tm.orgs.map(o => `<option value="${esc(o.orgId)}">${esc(o.name)} · ${esc(o.fullName)}</option>`).join('')}</select></label>
      <label class="fl req"><span>부서</span><select name="team" id="reg-team"></select></label>
      <label class="fl"><span>직급</span><select name="title">${['', ...TITLES].map(t => `<option value="${t}">${t || '선택'}</option>`).join('')}</select></label>
      <button class="btn pri wide">가입 요청</button><p class="sub">최고관리자가 승인하면 메일로 알려 드립니다.</p></form></div>`;
    const fill = () => { $('#reg-team').innerHTML = tm.teams.filter(t => t.orgId === $('#reg-org').value).map(t => `<option value="${esc(t.teamId)}">${esc(t.name)}</option>`).join(''); };
    $('#reg-org').onchange = fill; fill();
    $('#regf').onsubmit = async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      const u = await run(() => api('register', { name: fd.name, teamId: fd.team, title: fd.title }), $('#regf button'));
      if (u) renderPending(u);
    };
  }
  function renderPending(u) {
    app.innerHTML = `<div class="center"><div class="card login"><div class="logo">LAV</div><h1>승인 대기 중</h1>
      <p class="sub">${esc(u.name)}님, 최고관리자 승인 후 사용할 수 있습니다.<br>승인되면 메일로 알려 드려요.</p><button class="btn" data-a="reload">다시 확인</button>
      <p><button class="link" data-a="logout">다른 계정으로 로그인</button></p></div></div>`;
  }

  // ---------- 빠른 시작: 지난번 화면을 먼저 보여 주고, 서버 응답(boot+대시보드 한 번)으로 바로 바꾼다 ----------
  const SNAP = 'la_snap1';
  function tokenEmail() { try { return JSON.parse(atob(String(S.token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch (e) { return DEMO ? 'demo' : ''; } }
  function loadSnap() { if (DEMO) return null; try { const o = JSON.parse(localStorage.getItem(SNAP) || 'null'); return o && o.email === tokenEmail() && o.boot ? o : null; } catch (e) { return null; } }
  function saveSnap() { if (DEMO || !S.boot) return; try { localStorage.setItem(SNAP, JSON.stringify({ email: tokenEmail(), at: Date.now(), boot: S.boot, dash: S.dash || null })); } catch (e) { /* 용량 초과 등은 무시 */ } }
  function clearSnap() { try { localStorage.removeItem(SNAP); } catch (e) { /* 무시 */ } }
  function firstHash() { if (!/^#\/(doc|req|rules|report|org|map)\b/.test(location.hash) && location.hash !== '#/dashboard') history.replaceState(null, '', '#/dashboard'); }
  async function start() {
    const snap = loadSnap();
    if (snap) { S.boot = snap.boot; S.dash = snap.dash; S.fromSnap = true; renderShell(); firstHash(); route(); }
    else busy('로그인 중…');
    let b = null;
    try { b = await (snap ? apiRun : api)('boot', { withDash: true }); }
    catch (e) {
      if (e.code === 'not_active') { clearSnap(); const me = await run(() => api('me')); if (!me) return; if (!me.user) return renderRegister(me); return renderPending(me.user); }
      if (!snap) toast(e.message, true);
      return;
    }
    S.boot = b; S.fromSnap = false;
    if (b.dash) { S.dash = b.dash; S.dashPre = b.dash; delete b.dash; }
    saveSnap();
    const view = S.view;
    renderShell(); if (!snap) firstHash();
    // v1.19.1 지난 화면(스냅샷)으로 먼저 열었어도 틀을 새로 그렸으니 지금 주소 화면을 다시 그린다 (플로우 알림 '바로 열기'로 문서를 열면 빈 화면이던 문제)
    if (snap && view) { S.view = null; S.listed = false; }
    route();
  }

  // ---------- 틀 ----------
  function renderShell() {
    const b = S.boot;
    document.title = b.config.appName;
    app.innerHTML = `
      <header class="top"><button class="ic" data-a="menu" aria-label="메뉴">${icon('menu')}</button><b>${esc(b.config.appName)}</b>${DEMO ? '<span class="demo">체험</span>' : ''}<span class="grow"></span><button class="ic" data-a="focus-q" aria-label="검색">${icon('search')}</button></header>
      <div class="shell">
        <aside class="side" id="side">
          <div class="brand"><span class="logo sm">LAV</span>${esc(b.config.appName)}${DEMO ? '<span class="demo">체험</span>' : ''}${b.guest ? '<span class="demo">게스트</span>' : ''}</div>
          <button class="btn pri wide" data-a="new">${icon('plus')} 새 문서 고르기</button>
          <a class="dashbtn" href="#/dashboard" data-v="dashboard">${icon('home')}<span>대시보드<small>오늘 할 일 · 내가 올린 문서</small></span><em id="db-todo"></em></a>
          <a class="rulebtn" href="#/rules" data-v="rules">${icon('book')}<span>규칙·매뉴얼<small>지결 작성 기준, 바뀐 규칙</small></span>${(() => { const n = G().list.filter(g => isNew(g.updatedAt)).length; return n ? `<em>NEW ${n}</em>` : ''; })()}</a>
          <a class="reqbtn" href="#/requests" data-v="requests">${icon('msg')}<span>개선 요청<small>불편·수정 요청을 올려 주세요</small></span>${(b.requests && b.requests.open) ? `<em>${b.requests.open}</em>` : ''}</a>
          <nav id="boxes" style="margin-top:6px"></nav>
          <div class="sep"></div>
          <nav><a href="#/box/all" data-box="all">${icon('inbox')}전체 문서<small class="nb">공유받은 문서 포함</small></a>
            ${b.slot ? `<a href="#/box/team" data-box="team">${icon('inbox')}${esc(b.slot.team)} 업무 문서<small class="nb">전임자 처리 문서까지 전부</small></a>` : ''}
            ${b.guest ? '' : `<a href="#/box/sample" data-box="sample">${icon('book')}예시 문서<small class="nb">작성 참고용</small></a><a href="#/box/legacy" data-box="legacy">${icon('inbox')}복사 문서<small class="nb">마이라이브에서 복사</small></a>`}
                        <a href="#/lines" data-v="lines">${icon('check')}내 결재선</a>
            ${b.prodMap ? `<a href="#/map" data-v="map">${icon('link')}상품 매핑<small class="nb">이카운트·이지어드민 매칭</small></a>` : ''}
            ${b.inbBoard ? `<a href="#/inbound" data-v="inbound">${icon('inbox')}입고 현황<small class="nb">발주 대비 입고·이카운트 입력</small></a>` : ''}
            ${b.guest ? '' : `<a href="#/org" data-v="org">${icon('org')}조직도</a>`}</nav>
          ${(isMe('admin') || S.boot.canHr) ? `<a class="adminbtn" href="#/admin" data-v="admin">${icon('shield')}<span>관리자 모드<small>최고관리자만 보여요</small></span>${b.adminPending ? `<em>${b.adminPending}</em>` : ''}</a>` : ''}
          <div class="me"><b>${esc(b.me.name)}</b><span>${esc(b.me.company)} · ${esc(b.me.team)} ${esc(b.me.title)}</span><span><button class="link" data-a="logout">로그아웃</button></span></div>
        </aside>
        <main class="main" id="main"></main>
        <section class="panel" id="panel"><div class="placeholder">${icon('file')}<p>문서를 선택하세요</p></div></section>
        <section class="panel2" id="panel2"></section>
      </div>
      <section class="sheet" id="sheet"></section>
      <nav class="tabbar">
        <a href="#/dashboard" data-v="dashboard">${icon('home')}홈</a>
        <a href="#/box/todo" data-tab="todo">${icon('check')}결재<em id="tb-todo"></em></a>
        <button data-a="new" class="fab" aria-label="새 문서 고르기"><span>${icon('plus')}</span></button>
        <a href="#/box/progress" data-tab="${MYBOX.join(',')}">${icon('file')}내 문서</a>
        <button data-a="menu">${icon('menu')}메뉴</button>
      </nav>
      <div class="scrim" data-a="scrim"></div>`;
    renderBoxes();
  }
  function renderBoxes() {
    const c = S.boot.counts || {};
    $('#boxes').innerHTML = BOXES.map(([k, n]) => `<a href="#/box/${k}" data-box="${k}">${n}${k === 'todo' && c.todo ? `<em>${c.todo}</em>` : ''}${k === 'draft' && c.draft ? `<em class="g">${c.draft}</em>` : ''}</a>`).join('');
    const tb = $('#tb-todo'); if (tb) tb.textContent = c.todo || '';
    const dt = $('#db-todo'); if (dt) dt.textContent = c.todo || '';
    markNav();
  }
  function markNav() {
    $$('[data-box]').forEach(a => a.classList.toggle('on', S.view === 'list' && a.dataset.box === S.box));
    $$('[data-v]').forEach(a => a.classList.toggle('on', S.view === a.dataset.v));
    $$('[data-tab]').forEach(a => a.classList.toggle('on', S.view === 'list' && a.dataset.tab.split(',').includes(S.box)));
  }
  function closeDrawer() { document.body.classList.remove('drawer'); }

  // v0.19 상품 매핑 화면(prodmap.js)에 공통 도구를 넘긴다
  window.LA = { api, run, esc, toast, ask, icon, $, $$, S, isMe };

  // ---------- 화면 이동 ----------
  function route() {
    if (!S.boot) return;
    if (document.body.classList.contains('sheet-open')) hideSheet();
    const h = location.hash.replace(/^#\/?/, '').split('/');
    closeDrawer();
    if (h[0] === 'doc' && h[1]) { if (S.view !== 'list') loadList(); return openDoc(h[1]); }
    if (h[0] === '' || h[0] === 'dashboard') return renderDashboard();
    if (h[0] === 'report') return S.boot.reportable ? renderReport() : (location.replace('#/dashboard'), null);
    if (h[0] === 'org') return renderOrg(h[1], false);
    if (h[0] === 'admin') return isMe('admin') ? renderOrg(h[1] || 'people', true) : (location.replace('#/org'), null);
    if (h[0] === 'rules') return renderRules(h[1]);
    if (h[0] === 'requests') return renderRequests();
    if (h[0] === 'req' && h[1]) { if (S.view === 'requests' && S.rq.loaded) return openReq(h[1]); return renderRequests(h[1]); }
    if (h[0] === 'lines') return renderLines();
    if (h[0] === 'inbound') return renderInbound(); // v0.39 입고 현황
    if (h[0] === 'map') { if (!(S.boot.prodMap && window.ProdMapUI)) return location.replace('#/dashboard'); S.view = 'map'; markNav(); closePanel(); return window.ProdMapUI.render(h[1]); }
    const box = h[0] === 'box' && h[1] ? h[1] : 'todo';
    closePanel();
    if (S.view === 'list' && S.box === box && S.listed) return;
    S.box = box;
    if (S.keepF) S.keepF = false; else resetF();
    loadList();
  }

  // ---------- 목록 ----------
  /** 문서 찾기 필터: 검색어(제목·번호·기안자·지급처·받는 사람) · 기안자 · 기간 · 서식 · 사업장 · 부서 · 상태 */
  const kday = (n) => new Date(Date.now() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
  const PERIODS = [['', '전체 기간'], ['7', '최근 1주'], ['30', '최근 1개월'], ['90', '최근 3개월'], ['y', '올해'], ['ly', '작년'], ['c', '직접 선택']];
  function resetF() { S.q = ''; S.formId = ''; S.fo = ''; S.ft = ''; S.who = ''; S.per = ''; S.from = ''; S.to = ''; S.fst = ''; S.fb = ''; }
  // v0.13.1 결제 사업장 필터 (지출결의서 data.biz, 서버 배포 59부터)
  const bizSelect = (attr, cur) => `<select ${attr} title="지출결의서의 결제 사업장"><option value="">모든 결제 사업장</option>${BIZ.map(b => `<option value="${esc(b.id)}" ${cur === b.id ? 'selected' : ''}>${esc(b.id)}</option>`).join('')}</select>`;
  function applyPeriod(p) {
    S.per = p; const y = kday(0).slice(0, 4);
    if (p === '') { S.from = ''; S.to = ''; }
    else if (p === 'y') { S.from = y + '-01-01'; S.to = ''; }
    else if (p === 'ly') { S.from = (y - 1) + '-01-01'; S.to = (y - 1) + '-12-31'; }
    else if (p !== 'c') { S.from = kday(Number(p)); S.to = ''; }
  }
  const fActive = () => !!(S.q || S.who || S.from || S.to || S.formId || S.fo || S.ft || S.fst || S.fb);
  const ALLBOX = ['all', 'alldone', 'allprogress', 'allrejected', 'legacy', 'sample', 'team'];
  function filterChips() {
    const ch = [];
    if (S.q) ch.push(['q', '검색: ' + S.q]);
    if (S.who) ch.push(['who', '기안자: ' + S.who]);
    if (S.from || S.to) ch.push(['per', '기간: ' + (S.from || '처음') + ' ~ ' + (S.to || '오늘')]);
    if (S.formId) ch.push(['formId', '서식: ' + ((formOf(S.formId) || {}).name || S.formId)]);
    if (S.fo) ch.push(['fo', '사업장: ' + ((S.boot.orgs.find(o => o.orgId === S.fo) || {}).name || '')]);
    if (S.ft) ch.push(['ft', '부서: ' + ((S.boot.teams.find(t => t.teamId === S.ft) || {}).name || '')]);
    if (S.fst) ch.push(['fst', '상태: ' + (ST[S.fst] || S.fst)]);
    if (S.fb) ch.push(['fb', '결제 사업장: ' + S.fb]);
    return ch.length ? `<div class="fchips">${ch.map(([k, l]) => `<span class="fchip">${esc(l)}<button type="button" data-a="flt-del" data-k="${k}" aria-label="빼기">${icon('x')}</button></span>`).join('')}<button type="button" class="link" data-a="f-reset">필터 모두 지우기</button></div>` : '';
  }
  /** 대시보드 위 '문서 찾기' 바 */
  // 문서 찾기 부서 목록: 전체 열람(최고관리자·대표·재무·인사)은 모든 사업장, 그 외는 내 사업장 부서만. 결과는 서버 canView 로 한 번 더 거른다
  const seeAll = () => !!S.boot.canShare;
  const seeOrgs = () => (S.boot.orgs || []).filter(o => seeAll() || o.orgId === S.boot.me.orgId);
  const seeTeams = () => (S.boot.teams || []).filter(t => seeAll() || t.orgId === S.boot.me.orgId);
  const allTeamLabel = () => seeAll() ? '모든 부서 (전체 열람)' : '모든 부서 (내 열람 범위)';
  function dashSearch() {
    return `<form class="dsearch" id="dsearch" autocomplete="off"><div class="q">${icon('search')}<input name="q" type="search" placeholder="문서 찾기 · 제목, 문서번호, 기안자, 지급처"></div>
      <input name="who" placeholder="기안자 이름" class="ds-who">
      <select name="per">${PERIODS.filter(p => p[0] !== 'c').map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <select name="ft" title="내가 열람할 수 있는 문서 안에서만 찾아요"><option value="">${allTeamLabel()}</option>${seeOrgs().map(o => `<optgroup label="${esc(o.name)}">${seeTeams().filter(t => t.orgId === o.orgId).map(t => `<option value="${t.teamId}">${esc(t.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      ${bizSelect('name="fb"', '')}
      <button class="btn pri" type="submit">찾기</button><p class="ds-scope">${seeAll() ? '전체 열람 권한: 모든 사업장 문서를 찾을 수 있어요' : '내가 볼 수 있는 문서만 찾아요 · 내 사업장 공개 문서, 내가 올렸거나 결재·참조·공유받은 문서'}</p></form>`;
  }
  async function loadList() {
    S.view = 'list'; S.listed = false; markNav();
    const name = ({ sample: '예시 문서', legacy: '복사 문서 (마이라이브에서 복사)', alldone: '전체 결재 완료', allprogress: '전체 진행 중', allrejected: '전체 반려·회수', team: (S.boot.slot ? S.boot.slot.team : '부서') + ' 업무 문서 (전임자 처리 문서 포함)' })[S.box] || (BOXES.find(b => b[0] === S.box) || ['all', '전체 문서'])[1];
    const recent = G().logs.find(l => isNew(l.at, 7));
    const rg = recent && G().list.find(g => g.guideId === recent.guideId);
    $('#main').innerHTML = `${rg ? `<a class="rulebar" href="#/rules/${esc(rg.guideId)}">${icon('book')}<span><b>최근 바뀐 규칙</b> ${day(recent.at)} · ${esc(rg.title)}: ${esc(recent.note)}</span><i>보기 ›</i></a>` : ''}
      ${(() => { const l = (S.boot.requests || {}).last; return l && isNew(l.at, 7) ? `<a class="rulebar rb-req" href="#/req/${esc(l.reqId)}">${icon('msg')}<span><b>개선 반영</b> ${esc(l.release)} · ${esc(l.title)}</span><i>보기 ›</i></a>` : ''; })()}
      <div class="tb"><h2>${esc(name)}<small id="cnt"></small></h2><span class="grow"></span>
        ${S.box === 'todo' ? '<button class="btn sm pri" data-a="bulk" id="bulkBtn" disabled>선택 승인</button>' : ''}
        <button class="btn sm b-csv" data-a="csv">${icon('down')} CSV</button></div>
      ${MYBOX.includes(S.box) ? `<nav class="mseg">${MYBOX.map(k => `<a href="#/box/${k}" class="${k === S.box ? 'on' : ''}">${esc((BOXES.find(b => b[0] === k) || [k, k])[1])}</a>`).join('')}</nav>` : ''}
      ${S.boot.guest ? '<p class="hint">게스트 공간입니다. 회사 문서·직원은 보이지 않고, 결재선에는 게스트끼리만 넣을 수 있어요. 혼자 써 보려면 결재선에 본인을 넣으면 자동 승인돼요.</p>' : ''}
      <div class="tools"><div class="q">${icon('search')}<input id="q" type="search" placeholder="제목, 문서번호, 기안자, 지급처 검색" value="${esc(S.q)}"></div><button type="button" class="btn sm mfilt" data-a="mfilt">필터${fActive() ? ' ●' : ''}</button>
        <input id="fw" class="f-who" placeholder="기안자 이름" value="${esc(S.who || '')}">
        <select id="fp">${PERIODS.map(([v, l]) => `<option value="${v}" ${(S.per || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span class="f-dates${S.per === 'c' ? ' on' : ''}"><input type="date" id="fd1" value="${esc(S.from || '')}"><i>~</i><input type="date" id="fd2" value="${esc(S.to || '')}"></span>
        <select id="ff"><option value="">모든 서식</option>${S.boot.forms.map(f => `<option value="${f.formId}" ${S.formId === f.formId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
        ${seeOrgs().length > 1 ? `<select id="fo"><option value="">모든 사업장</option>${seeOrgs().map(o => `<option value="${o.orgId}" ${S.fo === o.orgId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
        ` : ''}${seeTeams().length ? `<select id="ft"><option value="">${allTeamLabel()}</option>${seeTeams().filter(t => !S.fo || t.orgId === S.fo).map(t => `<option value="${t.teamId}" ${S.ft === t.teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : ''}
        ${bizSelect('id="fb"', S.fb || '')}
        ${ALLBOX.includes(S.box) ? `<select id="fs"><option value="">모든 상태</option>${['progress', 'done', 'rejected', 'withdrawn'].map(k => `<option value="${k}" ${S.fst === k ? 'selected' : ''}>${ST[k] || k}</option>`).join('')}</select>` : ''}</div>
      ${filterChips()}
      <div id="rows" class="rows${S.box === 'todo' ? ' ck' : ''}"><div class="empty"><div class="spin" style="margin:auto"></div></div></div>`;
    let t;
    $('#q').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value.trim(); fetchList(); refreshChips(); }, 300); };
    $('#ff').onchange = e => { S.formId = e.target.value; fetchList(); };
    if ($('#fo')) $('#fo').onchange = e => { S.fo = e.target.value; S.ft = ''; loadList(); };
    if ($('#ft')) $('#ft').onchange = e => { S.ft = e.target.value; loadList(); };
    let tw; $('#fw').oninput = e => { clearTimeout(tw); tw = setTimeout(() => { S.who = e.target.value.trim(); fetchList(); refreshChips(); }, 300); };
    $('#fp').onchange = e => { applyPeriod(e.target.value); loadList(); };
    $('#fd1').onchange = e => { S.per = 'c'; S.from = e.target.value; fetchList(); refreshChips(); };
    $('#fd2').onchange = e => { S.per = 'c'; S.to = e.target.value; fetchList(); refreshChips(); };
    if ($('#fs')) $('#fs').onchange = e => { S.fst = e.target.value; loadList(); };
    if ($('#fb')) $('#fb').onchange = e => { S.fb = e.target.value; loadList(); };
    await fetchList();
  }
  function refreshChips() { const t = $('.tools'); if (!t) return; const old = $('.fchips'); const html = filterChips(); if (old) old.outerHTML = html || '<span class="fchips-x"></span>'; else { const x = $('.fchips-x'); if (x) x.outerHTML = html; else t.insertAdjacentHTML('afterend', html); } const mf = $('.mfilt'); if (mf) mf.textContent = '필터' + (fActive() ? ' ●' : ''); }
  async function fetchList() {
    const r = await run(() => api('list', { box: S.box, q: S.q, author: S.who, from: S.from, to: S.to, status: S.fst, formId: S.formId, orgId: S.fo, teamId: S.ft, biz: S.fb, limit: 300 }));
    if (!r) return;
    if (S.who) { const w = S.who.replace(/\s+/g, '').toLowerCase(), small = r.total <= r.items.length; r.items = r.items.filter(i => String(i.authorName || '').replace(/\s+/g, '').toLowerCase().includes(w)); if (small) r.total = r.items.length; } // 서버가 기안자 필터를 아직 모르면 화면에서 거름
    S.list = r.items; S.total = r.total; S.sel.clear(); S.listed = true;
    S.boot.counts = r.counts; renderBoxes(); renderRows();
  }
  function renderRows() {
    const el = $('#rows'); if (!el) return;
    $('#cnt').textContent = ` ${S.total}건`;
    const ck = S.box === 'todo';
    const head = `<div class="rh">${ck ? '<span></span>' : ''}<span>서식 · 번호</span><span>제목</span><span>기안자</span><span style="text-align:right">금액</span><span class="c-line">결재선</span><span style="text-align:right">상태</span></div>`;
    el.innerHTML = S.list.length ? head + S.list.map(x => rowHtml(x, ck)).join('') : `<div class="empty">${fActive() ? '조건에 맞는 문서가 없어요. 위 필터를 바꾸거나 지워 보세요' : S.box === 'todo' ? '결재할 문서가 없습니다' : '문서가 없습니다'}</div>`;
    updateBulk();
  }
  function rowHtml(x, ck) {
    const line = x.line.map(s => `<span class="dot s-${s.s}${s.k ? ' lk' : ''}" title="${esc(s.l + ' · ' + (SS[s.s] || ''))}">${esc(s.n)}${s.s === 'pending' ? '<i class="nd">' + (s.l === '협조' && !s.k ? '협조 안 함' : '결재 안 함') + '</i>' : ''}</span>`).join('<i class="arr">›</i>');
    const on = S.doc && S.doc.doc.docId === x.docId ? ' on' : '';
    return `<div class="row${on}" data-doc="${esc(x.docId)}">
      ${ck && x.status === 'done' ? '<span title="결재 완료 · 협조 대기"></span>' : ck ? `<label class="ck" data-stop><input type="checkbox" data-sel="${esc(x.docId)}" ${S.sel.has(x.docId) ? 'checked' : ''} aria-label="선택"></label>` : ''}
      <div class="c-form"><span class="chip k-${esc(x.kind)}">${esc(x.formName)}</span><small>${esc(x.docNo || '번호 없음')}</small></div>
      <div class="c-title"><b>${x.biz ? bizBadge(x.biz) + ' ' : ''}${x.sample ? '<span class="chip smp">예시</span> ' : ''}${x.legacy ? '<span class="chip cpy">복사</span> ' : ''}${esc(x.title || '(제목 없음)')}</b>${x.category ? `<small>${esc(x.category)}</small>` : ''}</div>
      <div class="c-who">${esc(x.authorName)}<small>${esc(x.org ? x.org + ' · ' : '')}${esc(x.team)}</small></div>
      <div class="c-amt">${won(x.amount)}</div>
      <div class="c-line">${line}</div>
      <div class="c-st"><span class="badge b-${x.status}">${ST[x.status] || x.status}</span><small>${isCopy(x) ? day(x.submittedAt || x.createdAt) : dtm(x.submittedAt || x.createdAt)}</small></div></div>`;
  }
  function updateBulk() { const b = $('#bulkBtn'); if (b) { b.disabled = !S.sel.size; b.textContent = S.sel.size ? `선택 승인 (${S.sel.size})` : '선택 승인'; } }
  function markRow() { $$('.row').forEach(r => r.classList.toggle('on', !!S.doc && r.dataset.doc === S.doc.doc.docId)); }

  // ---------- 문서 보기 ----------
  // 문서 미리 받기: 목록에서 마우스를 올리면 서버에서 먼저 받아 두고, 열 때는 받아 둔 것을 바로 보여 준 뒤 최신으로 바꾼다
  const docCache = {}, docWait = {};
  function prefetchDoc(id) {
    if (!id || DEMO || docWait[id] || (docCache[id] && Date.now() - docCache[id].t < 60000)) return;
    docWait[id] = apiRun('get', { docId: id }).then(g => { docCache[id] = { g, t: Date.now() }; return g; }).catch(() => null).finally(() => { delete docWait[id]; });
  }
  async function openDoc(id) {
    const p = $('#panel'); p.classList.add('open'); document.body.classList.add('doc-open');
    const hit = docCache[id] && Date.now() - docCache[id].t < 300000 ? docCache[id].g : null;
    if (hit) { S.doc = hit; renderDoc(); markRow(); }
    else p.innerHTML = '<div class="placeholder"><div class="spin"></div></div>';
    let g = null;
    if (!hit && docWait[id]) g = await docWait[id];
    if (!g) g = hit ? await apiRun('get', { docId: id }).catch(() => null) : await run(() => api('get', { docId: id }));
    if (!g) { if (!hit) closePanel(); return; }
    docCache[id] = { g, t: Date.now() };
    if (hit && location.hash !== '#/doc/' + id) return; // 그 사이 다른 화면으로 옮겼으면 그대로 둔다
    S.doc = g; renderDoc(); markRow();
  }
  function closePanel() {
    closeDoc2();
    S.doc = null; S.req = null;
    const p = $('#panel'); if (!p) return;
    p.classList.remove('open'); document.body.classList.remove('doc-open');
    p.innerHTML = `<div class="placeholder">${icon('file')}<p>문서를 선택하세요</p></div>`;
    markRow();
  }
  // v0.14 서식 칸 조건 (서버 condOk_ 와 같음): showIf / reqIf / optionalIf = { field, eq: 값|[값] } 또는 { field, ne: 값|[값] }, labelMap = { field, map }
  const condOk = (c, data) => { if (!c) return true; const v = String((data || {})[c.field] == null ? '' : data[c.field]); if (c.eq !== undefined) return [].concat(c.eq).map(String).includes(v); if (c.ne !== undefined) return ![].concat(c.ne).map(String).includes(v); return true; };
  const visible = (fd, data) => condOk(fd.showIf, data);
  const fReq = (fd, data) => fd.reqIf ? condOk(fd.reqIf, data) : !!fd.required && !(fd.optionalIf && condOk(fd.optionalIf, data));
  const fLabel = (fd, data) => { const m = fd.labelMap; return (m && m.map && m.map[String((data || {})[m.field] || '')]) || fd.label; };
  function fieldView(fd, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '<span class="sub">-</span>';
    if (fd.type === 'money') return '<b>' + won(v) + '</b>';
    if (fd.type === 'payees') {
      fixPayeeRows({ payees: v, payMethod: '' });
      const detail = r => detail0(r) + (r.wd ? `<div><small class="sub">출금</small> ${esc(r.wd)}</div>` : '');
      const detail0 = r => r.method === '해외이체' ? OVS_FIELDS.concat([['from', '출금계좌']]).filter(o => (r.ovs || {})[o[0]]).map(o => `<div><small class="sub">${esc(o[1])}</small> ${esc(r.ovs[o[0]])}</div>`).join('') : (r.method === '카드결제' || r.method === '법인카드') ? esc(r.card) : /^계좌이체/.test(r.method) ? esc([r.account, r.holder].filter(Boolean).join(' · ')) : '';
      const cell = (r, k) => k === 'amount' ? ((r.cur || '원화') === '원화' ? won(r.amount) : esc(r.cur + ' ' + Number(r.amount || 0).toLocaleString('en-US'))) : k === 'evidence' ? esc(r.evidence) + (r.reason ? `<br><small class="sub">${esc(r.reason)}</small>` : '') : k === 'files' ? esc((r.files || []).join(', ')) + (r.later ? ((r.files || []).length ? ' <small class="chip">후발행</small>' : '<b style="color:#b45309">후발행 · 첨부 대기</b>') : '') : k === 'paid' ? (r.paid && r.paid.date ? `<b class="paid-d">✓ ${esc(r.paid.date)}</b>` : '<span class="sub">미이체</span>') : k === 'detail' ? detail(r) : esc(r[k]);
      const ks = [['payee', '지급처'], ['method', '결제방식'], ['detail', '계좌·카드 정보'], ['amount', '금액'], ['evidence', '증빙'], ['files', '첨부']].concat(v.some(r => r && r.paid) ? [['paid', '이체']] : []); // v0.24 업체별 이체 표시
      // 모바일(1099px 이하)은 표 대신 지급처마다 카드 한 장 (금액이 옆으로 잘리지 않게)
      const card = r => `<div class="pyc-i"><div class="pyc-h"><b>${esc(r.payee || '-')}</b><b class="pyc-a">${cell(r, 'amount')}</b></div>${r.paid && r.paid.date ? `<div><b class="paid-d">✓ 이체 완료 · ${esc(r.paid.date)}</b></div>` : ''}<div class="pyc-m">${esc(r.method || '')}${detail(r) ? ' · ' + detail(r) : ''}</div>${r.evidence || (r.files || []).length ? `<div class="pyc-e">${r.evidence ? '증빙 ' + esc(r.evidence) : ''}${r.reason ? ' (' + esc(r.reason) + ')' : ''}${(r.files || []).length ? `<span>${icon('clip')} ${esc(r.files.join(', '))}</span>` : ''}${r.later ? ((r.files || []).length ? ' <small class="chip">후발행</small>' : ' <b style="color:#b45309">후발행 · 첨부 대기</b>') : ''}</div>` : ''}</div>`;
      return `<table class="mini pyv"><tr>${ks.map(k => `<th>${k[1]}</th>`).join('')}</tr>${v.map(r => `<tr>${ks.map(k => `<td>${cell(r, k[0])}</td>`).join('')}</tr>`).join('')}</table><div class="pyc">${v.map(card).join('')}</div>`;
    }
    if (fd.type === 'table') {
      const cols = fd.columns || [];
      return `<table class="mini"><tr>${cols.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr>${v.map(r => `<tr>${cols.map(c => `<td>${c.money && r[c.key] ? won(r[c.key]) : esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</table>`;
    }
    if (fd.type === 'docref') return v.map(r => `<a href="#/doc/${esc(r.docId)}" data-a="open-rel" data-id="${esc(r.docId)}">${esc(r.docNo)} ${esc(r.title)}</a>`).join('<br>');
    return esc(v);
  }
  /** 출고요청서: 받는 사람별 제품 목록 (예전 문서는 품목 줄을 사람별로 묶어서) */
  function shpRecips(data) {
    data = data || {};
    if (Array.isArray(data.recipients) && data.recipients.length) return data.recipients;
    const by = {}, list = [];
    (data.items || []).forEach(i => { const key = [i.rname, i.phone, i.addr].join('|'); if (!by[key]) { by[key] = { rname: i.rname || '', phone: i.phone || '', addr: i.addr || '', items: [] }; list.push(by[key]); } if (i.name) by[key].items.push({ name: i.name, qty: i.qty || '1' }); });
    return list;
  }
  const rcpView = rc => rc.length ? `<div class="rv">${rc.map(r => `<div class="rvb"><div><b>${esc(r.rname)}</b> <span class="sub">${esc(r.phone)}</span></div><div class="sub">${esc(r.addr)}</div><ul>${(r.items || []).map(i => `<li>${esc(i.name)} <b>× ${esc(i.qty)}</b></li>`).join('')}</ul>${boxView(r)}</div>`).join('')}</div>` : '<span class="sub">-</span>';
  // ---------- v0.42 대량납품(송장수량추가가능): 받는 사람마다 송장 수 + 송장별 수량 ----------
  const isBulkCat = d => /^대량납품/.test(String((d || {}).category || '').trim());
  const intQ = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d]/g, '')); return isNaN(n) ? 0 : n; };
  const BOX_MAX = 100;
  /** 제품마다 송장 n개에 고르게 (나머지는 이어서 돌아가며 → 송장끼리 총수량 차이 최대 1). 서버 Ship.splitEven과 같은 규칙 */
  function boxSplitEven(items, n) {
    const out = Array.from({ length: n }, () => items.map(() => 0)); let off = 0;
    items.forEach((it, j) => { const q = intQ(it.qty), base = Math.floor(q / n), rem = q % n; for (let k = 0; k < n; k++) out[k][j] = base; for (let k = 0; k < rem; k++) out[(off + k) % n][j] += 1; off = (off + rem) % n; });
    return out;
  }
  /** 송장 수·제품이 바뀌면 고르게 다시 나눈다 (reset = 직접 고친 값도 버림) */
  function boxFix(r, reset) {
    const n = intQ(r.boxes), its = r.items || [];
    if (n <= 1 || n > BOX_MAX) { r.boxQty = null; r.boxEdited = false; return; }
    const ok = Array.isArray(r.boxQty) && r.boxQty.length === n && r.boxQty.every(row => Array.isArray(row) && row.length === its.length);
    if (reset || !ok) { r.boxQty = boxSplitEven(its, n); r.boxEdited = false; }
  }
  /** 문제가 있으면 이유, 없으면 '' */
  function boxErr(r) {
    const n = intQ(r.boxes), its = r.items || [], tot = its.reduce((a, i) => a + intQ(i.qty), 0);
    if (n <= 1) return '';
    if (n > BOX_MAX) return '송장은 ' + BOX_MAX + '개까지';
    if (n > tot) return '송장 수가 제품 총수량(' + tot + '개)보다 많아요';
    const bq = r.boxQty || [];
    if (its.some((it, j) => bq.reduce((a, row) => a + intQ(row[j]), 0) !== intQ(it.qty))) return '제품별 송장 합계가 수량과 달라요';
    if (bq.some(row => !row.reduce((a, x) => a + intQ(x), 0))) return '제품이 없는 송장이 있어요';
    return '';
  }
  /** 문서 보기: 같은 내용 송장은 묶어서 '송장 1~3 (각)' */
  function boxView(r) {
    const n = intQ(r.boxes), bq = r.boxQty;
    if (n <= 1 || !Array.isArray(bq) || !bq.length) return '';
    const txt = row => (r.items || []).map((it, j) => intQ(row[j]) ? esc(it.name) + ' ' + intQ(row[j]).toLocaleString('ko-KR') : '').filter(Boolean).join(', ');
    const grp = []; bq.forEach((row, k) => { const t = txt(row), g = grp[grp.length - 1]; if (g && g.t === t) g.to = k + 1; else grp.push({ from: k + 1, to: k + 1, t }); });
    return `<div class="rv-bx"><b>송장 ${n}개로 나눠 출고</b>${grp.map(g => `<div>송장 ${g.from}${g.to > g.from ? '~' + g.to : ''}/${n}${g.to > g.from ? ' (각)' : ''}: ${g.t}</div>`).join('')}</div>`;
  }
  /** 작성 화면: 받는 사람 제품 아래 '송장 수량' 칸 + 송장별 수량 표 */
  function boxHtml(r, ri) {
    const its = r.items || [], tot = its.reduce((a, i) => a + intQ(i.qty), 0), n = Math.max(1, intQ(r.boxes) || 1);
    const head = `<div class="rcp-bx-h"><b>송장 수량</b><span class="bx-n"><button type="button" class="btn sm" data-a="bx-n" data-ri="${ri}" data-d="-1" aria-label="송장 하나 빼기">−</button><input data-bn="${ri}" inputmode="numeric" value="${n}" aria-label="송장 수"><button type="button" class="btn sm" data-a="bx-n" data-ri="${ri}" data-d="1" aria-label="송장 하나 더">＋</button> 개</span>
      <small class="sub">제품 총 ${tot.toLocaleString('ko-KR')}개 → 송장 ${n}개${n > 1 ? ` · 받는 사람 이름 뒤에 (1/${n})처럼 붙여 송장이 따로 나와요 (택배만)` : ' · 송장을 더 뽑으려면 숫자를 올리세요'}</small></div>`;
    if (n <= 1) return `<div class="rcp-bx" data-ri="${ri}">${head}</div>`;
    boxFix(r);
    const bq = r.boxQty || [], e = boxErr(r);
    if (!bq.length) return `<div class="rcp-bx" data-ri="${ri}">${head}<div class="bad">${esc(e || '송장 수를 확인해 주세요')}</div></div>`;
    const nm = it => esc(String(it.name || '').trim() || '(제품 선택)');
    const sums = its.map((it, j) => bq.reduce((a, row) => a + intQ(row[j]), 0));
    return `<div class="rcp-bx" data-ri="${ri}">${head}
      <div class="bx-wrap"><table><thead><tr><th>송장</th>${its.map(it => `<th>${nm(it)}</th>`).join('')}<th>합계</th></tr></thead><tbody>
      ${bq.map((row, k) => { const s = row.reduce((a, x) => a + intQ(x), 0); return `<tr><td>${k + 1}/${n}</td>${its.map((it, j) => `<td><input data-bq="${k}" data-bj="${j}" inputmode="numeric" value="${intQ(row[j])}"></td>`).join('')}<td class="${s ? '' : 'bad'}">${s.toLocaleString('ko-KR')}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><th>합계</th>${its.map((it, j) => `<th class="${sums[j] === intQ(it.qty) ? '' : 'bad'}">${sums[j].toLocaleString('ko-KR')} / ${intQ(it.qty).toLocaleString('ko-KR')}</th>`).join('')}<th>${tot.toLocaleString('ko-KR')}</th></tr></tfoot></table></div>
      <div class="bx-foot">${e ? `<span class="bad">${esc(e)}</span>` : '<span class="sub">송장마다 수량을 직접 고칠 수 있어요</span>'}<span class="grow"></span><button type="button" class="btn sm" data-a="bx-even" data-ri="${ri}">고르게 다시 나누기</button></div></div>`;
  }
  /** 송장 칸만 다시 그린다 (입력 중인 제품 칸은 그대로) */
  function rcpBoxDraw(ri) {
    const el = $(`.rcp-bx[data-ri="${ri}"]`), r = S.cmp && S.cmp.data.recipients[ri];
    if (!el || !r) return;
    el.outerHTML = boxHtml(r, ri);
    boxBind($(`.rcp-bx[data-ri="${ri}"]`));
    drawGuide();
  }
  function boxBind(scope) {
    if (!scope) return;
    $$('[data-bn]', scope).forEach(el => { el.onchange = () => { const ri = +el.dataset.bn, r = S.cmp.data.recipients[ri]; r.boxes = String(Math.min(BOX_MAX, Math.max(1, intQ(el.value) || 1))); boxFix(r, true); rcpBoxDraw(ri); }; });
    $$('[data-bq]', scope).forEach(el => { el.onchange = () => { const ri = +el.closest('.rcp-bx').dataset.ri, r = S.cmp.data.recipients[ri]; boxFix(r); r.boxQty[+el.dataset.bq][+el.dataset.bj] = intQ(el.value); r.boxEdited = true; rcpBoxDraw(ri); }; });
  }
  /** v0.36 사후 협조: 결재가 다 끝난 뒤 확인만 하는 협조 칸(잠금 아닌 '협조', 출고요청서 제외) */
  const coopRow = (g, r) => !!g.coopAfter && r.label === '협조' && r.locked !== 'Y';
  const coopG = (g, rows) => rows.length > 0 && rows.every(r => coopRow(g, r));
  const apprMx = g => Math.max(0, ...g.steps.filter(r => !coopRow(g, r)).map(r => Number(r.seq)));
  function groupSteps(steps) {
    const m = new Map();
    steps.forEach(s => { if (!m.has(s.seq)) m.set(s.seq, []); m.get(s.seq).push(s); });
    return Array.from(m.values());
  }
  const PVOK = /\.(png|jpe?g|gif|webp|bmp|pdf|txt)$/i;
  /** 모바일 문서 맨 위 요약 카드: 무엇을 · 얼마에 · 언제 (결재자가 스크롤 없이 판단하도록) */
  function docSummary(g) {
    const d = g.doc, dt = d.data || {}, c = g.can || {}, rows = [];
    let top = '', topSub = '';
    const mine = !!c.approve || !!c.coop;
    if (d.formId === 'EXP') {
      const ps = Array.isArray(dt.payees) ? dt.payees : [];
      const fx = ps.filter(r => r.cur && r.cur !== '원화' && Number(r.amount)).map(r => r.cur + ' ' + Number(r.amount).toLocaleString('en-US'));
      top = Number(d.amount) ? won(d.amount) : fx.length ? fx.join(' + ') : '';
      if (Number(d.amount) && fx.length) topSub = '외화 ' + fx.join(' + ');
      if (ps.length) rows.push(['지급처', ps.slice(0, 3).map(r => `<div>${esc(r.payee || '-')} <small class="sub">${esc(r.method || '')}${ps.length > 1 ? ' · ' + ((r.cur || '원화') === '원화' ? won(r.amount) : esc(r.cur + ' ' + Number(r.amount || 0).toLocaleString('en-US'))) : ''}</small></div>`).join('') + (ps.length > 3 ? `<div class="sub">외 ${ps.length - 3}곳</div>` : '')]);
      if (dt.biz) rows.push(['결제 사업장', bizBadge(dt.biz)]);
      if (dt.payDate) rows.push(['지급 요청일', esc(dt.payDate)]);
      if (dt.acct || dt.category) rows.push(['분류', esc([dt.acct, dt.category].filter(Boolean).join(' · '))]);
    } else if (d.formId === 'SHP') {
      const rc = shpRecips(dt), n = rc.reduce((a, r) => a + (r.items || []).length, 0), q = rc.reduce((a, r) => a + (r.items || []).reduce((b, i) => b + (Number(i.qty) || 0), 0), 0);
      top = `받는 사람 ${rc.length}명 · 제품 ${n}종`; if (q) topSub = '총 ' + q + '개';
      if (dt.category) rows.push(['출고 목적', esc([dt.category, dt.reason].filter(Boolean).join(' · '))]);
      if (rc.length) rows.push(['받는 사람', esc(rc.slice(0, 3).map(r => r.rname).filter(Boolean).join(', ')) + (rc.length > 3 ? ` 외 ${rc.length - 3}명` : '')]);
      if (dt.shipDate || dt.method) rows.push(['출고', esc([dt.shipDate ? dt.shipDate + ' 희망' : '', dt.method].filter(Boolean).join(' · '))]);
    } else if (d.formId === 'USR') {
      top = dt.usdTotal || ''; if (Number(d.amount)) topSub = '원화 예상 ' + won(d.amount);
      const u = g.usr || {};
      if (dt.invNo || dt.invDate) rows.push(['인보이스', esc([dt.invNo, dt.invDate].filter(Boolean).join(' · '))]);
      if (dt.dueDate) rows.push(['입금 기한', esc(dt.dueDate) + (u.overdue ? ' <b style="color:#b91c1c">기한 지남</b>' : '')]);
      rows.push(['입금', u.got ? esc(usdF(u.got)) + (Math.abs(u.bal) < 0.01 ? ' · 미수 없음' : u.bal > 0 ? ' · 미수 ' + esc(usdF(u.bal)) : ' · 초과 ' + esc(usdF(-u.bal))) : '<span class="sub">아직 없음</span>']);
    } else if (d.formId === 'PAY') {
      if (Number(d.amount)) top = won(d.amount);
      if (dt.payKind || dt.payMonth) rows.push(['지급', esc([dt.payKind, dt.payMonth ? dt.payMonth + ' 귀속' : '', dt.payDate ? dt.payDate + ' 지급' : ''].filter(Boolean).join(' · '))]);
      if (dt.ceoGroup) rows.push(['대표 묶음', esc(dt.ceoGroup)]);
      const bt = dt.bizTotals || {}; if (Object.keys(bt).length) rows.push(['사업장별', Object.keys(bt).map(b => `<div>${esc(b)} <b>${won(bt[b])}</b></div>`).join('')]);
    } else {
      if (Number(d.amount)) top = won(d.amount);
      if (dt.category) rows.push(['구분', esc(dt.category)]);
      if (dt.startDate || dt.endDate) rows.push(['기간', esc([dt.startDate, dt.endDate].filter(Boolean).join(' ~ '))]);
    }
    const body = String(dt.body || '').replace(/■[^:\n]*:[ \t]*/g, '').replace(/\s+/g, ' ').trim();
    if (body) rows.push(['내용', `<span class="ms-body">${esc(body.length > 90 ? body.slice(0, 90) + '…' : body)}</span>`]);
    if (!top && !rows.length && !mine) return '';
    return `<div class="msum${mine ? ' mine' : ''}">${mine ? '<div class="ms-turn">' + (c.approve ? '내 결재 차례예요 · 아래에서 승인/반려' : '결재 완료 · 내용 확인 후 아래에서 협조') + '</div>' : ''}${top ? `<div class="ms-top"><b>${top}</b>${topSub ? `<small>${esc(topSub)}</small>` : ''}</div>` : ''}${rows.map(r => `<div class="ms-r"><span>${r[0]}</span><div>${r[1]}</div></div>`).join('')}</div>`;
  }
  const PAIDRX = /^이체일 \d{4}-\d{2}-\d{2}/; // v0.23 재무 협조 = 이체일
  const paidSplit = cm => { const m = /^이체일 (\d{4}-\d{2}-\d{2}(?: ~ \d{4}-\d{2}-\d{2})?)(.*)$/.exec(cm || ''); return m ? { date: m[1], rest: m[2].replace(/^\s*·\s*/, '') } : { date: '', rest: cm || '' }; };
  // v0.24 재무: 업체별 이체 처리 상자 (대표 결재 뒤 재무 협조 차례에만)
  /** v0.29 세금계산서 후발행: 상신 뒤 지급처별로 증빙 추가 (추가만, 기존 첨부 삭제 없음) */
  function lateBox(g) {
    const rows = (g.doc.data || {}).payees || [], idx = rows.map((r, i) => r && r.later ? i : -1).filter(i => i >= 0);
    if (!idx.length) return '';
    const pend = idx.filter(i => !(rows[i].files || []).length);
    return `<section class="hint late-box" style="border-left:4px solid ${pend.length ? '#f59e0b' : '#16a34a'};margin:10px 0"><b>${pend.length ? `세금계산서 후발행 · 증빙 첨부 대기 ${pend.length}곳` : '세금계산서 후발행 · 증빙 모두 첨부됨'}</b>
      <small class="sub" style="display:block;margin:2px 0 6px">받은 증빙을 지급처별로 추가하세요. 본문 첨부·댓글에 함께 남고, 이미 붙은 파일은 지워지지 않아요.${pend.length ? ' 첨부할 때까지 기안자에게 오토봇 알림이 가요 (상신 3일·7일째).' : ''}</small>
      ${idx.map(i => { const r = rows[i], n = (r.files || []).length; return `<div class="late-r" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0"><span>${i + 1}. <b>${esc(r.payee || '')}</b> · ${esc(r.evidence || '')} · ${n ? `<span style="color:#15803d">✓ 첨부 ${n}개</span>` : '<span style="color:#b45309">첨부 대기</span>'}</span><span class="grow"></span>
        <label class="btn sm" title="파일 추가">${icon('clip')} 파일<input type="file" multiple hidden data-lf="${i}"></label><label class="btn sm" title="사진 촬영">${icon('cam')} 사진<input type="file" accept="image/*" capture="environment" hidden data-lf="${i}"></label><button class="btn sm" data-a="late-link" data-i="${i}">${icon('link')} 링크</button></div>`; }).join('')}</section>`;
  }
  async function lateSend(row, list, links, note, b) {
    const docId = S.doc && S.doc.doc.docId, files = [];
    if (!docId) return;
    for (const file of list || []) {
      if (file.size > 15 * 1024 * 1024) { toast(file.name + ': 15MB를 넘습니다', true); continue; }
      const r = await run(async () => api('upload', { name: file.name, mime: file.type, base64: await toB64(file) }), b);
      if (r) files.push(r);
    }
    files.push(...(links || []));
    if (!files.length) return;
    afterAct(await run(() => api('lateAttach', { docId, row, files, note: note || '' }), b), '후발행 증빙을 첨부했어요');
  }
  function payBox(g) {
    const rows = (g.doc.data || {}).payees || [], td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const done = rows.filter(r => r.paid && r.paid.date), sum = a => a.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    return `<section class="paybox"><div class="pbx-h"><b>업체별 이체 처리</b><small>${rows.length}곳 중 ${done.length}곳 이체 완료 · ${won(sum(done))} / ${won(sum(rows))}</small><span class="grow"></span><label class="pbx-d">이체일 <input type="date" id="pm-date" value="${td}"></label></div>`+
      `<div class="pbx-l">${rows.map((r, i) => `<div class="pbx-r${r.paid ? ' ok' : ''}">${r.paid ? '<span class="pbx-ck">✓</span>' : `<input type="checkbox" class="pm-ck" data-i="${i}" aria-label="${esc(r.payee)} 선택">`}<b>${esc(r.payee || '지급처 ' + (i + 1))}</b><span class="pbx-a">${won(r.amount)}</span>${r.paid ? `<span class="pbx-s">이체 완료 · ${esc(r.paid.date)}</span><button class="btn sm" data-a="pm-undo" data-i="${i}">취소</button>` : `<span class="pbx-s no">미이체</span><button class="btn sm" data-a="pm-one" data-i="${i}">이체 완료</button>`}</div>`).join('')}</div>`+
      `<div class="pbx-f"><button class="btn" data-a="pm-all">전체 선택</button><button class="btn pri" data-a="pm-sel">선택한 업체 이체 완료</button><span class="sub">업체마다 따로 이체했으면 하나씩, 같은 날 여러 곳이면 골라서 한 번에 넣어요. 모든 업체가 이체되면 협조가 자동으로 끝나요. '협조 · 이체 완료' 버튼은 남은 업체 전부를 한 번에 이체 완료로 처리해요.</span></div></section>`;
  }
  // ---------- v0.41 미국법인 입금 요청서 (LIVEORALS CORP. → 주식회사 라브) ----------
  const usdF = n => 'USD ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usdN = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; };
  const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  /** 작성 화면: 청구 품목 합계를 바로 계산해 '청구 합계' 칸에 */
  function usrTot() {
    const c = S.cmp; if (!c || c.formId !== 'USR') return;
    const t = (c.data.lines || []).reduce((s, r) => { const a = usdN(r.amt), q = usdN(r.qty), p = usdN(r.price); return s + (a > 0 ? a : q > 0 && p > 0 ? q * p : 0); }, 0);
    c.data.usdTotal = t > 0 ? usdF(Math.round(t * 100) / 100) : '';
    const el = $('#auto-usdTotal'); if (el) el.value = c.data.usdTotal;
  }
  /** 미국법인·라브 입금 정보 카드 (작성 화면 = 지금 설정값, 문서 = 상신 때 복사한 값) */
  function usrCard(info, compose) {
    const u = S.boot.usr || {}, e = (info && info.entity) || u.entity || {}, p = (info && info.payee) || u.payee || {};
    const row = (k, v, miss) => `<div class="usr-kv"><span>${esc(k)}</span><b>${v ? esc(v) : `<i class="sub">${esc(miss || '-')}</i>`}</b></div>`;
    return `<section class="usr-card"><div class="usr-col"><h5>보내는 곳 · 미국법인</h5>${row('법인명', e.name + (e.nameKo ? ' (' + e.nameKo + ')' : ''))}${row('주소', e.addr)}${row('대표', e.ceo)}${row('연락 메일', e.email)}${row('올리브영 US', e.vendor)}${row('미국 계좌', e.bank, '재무 확인 필요')}${e.ein ? row('EIN', e.ein) : ''}</div>
      <div class="usr-col"><h5>받는 곳 · 라브 입금 계좌</h5>${row('법인명', p.name)}${row('사업자번호', p.bizNo)}${row('주소', p.addr)}${row('은행', p.bank, '재무팀 입력 필요')}${row('계좌번호', p.acct, '재무팀 입력 필요')}${row('SWIFT', p.swift, '재무팀 입력 필요')}</div>
      <div class="usr-f"><small class="sub">${compose ? '인보이스의 Bill to · 송금 받을 계좌와 같은지 확인하고 아래 [확인했어요]를 눌러 주세요.' : '상신할 때의 정보예요.'}${e.note ? ' ' + esc(e.note) : ''}</small>${compose && u.canEdit ? '<button type="button" class="btn sm" data-a="usr-edit">정보 고치기 (재무)</button>' : ''}${u.ledger ? `<a class="btn sm" href="${esc(u.ledger)}" target="_blank" rel="noopener">입금 대장 시트</a>` : ''}</div></section>`;
  }
  /** 문서 화면: 청구·입금·미수 + 입금 기록(재무) */
  function usrBox(g, ro) {
    const u = g.usr, rs = u.recv || [], bal = Math.round(u.bal * 100) / 100;
    const st = Math.abs(bal) < 0.01 && rs.length ? ['입금 완료', '#16a34a'] : rs.length ? ['일부 입금', '#f59e0b'] : u.overdue ? ['입금 기한 지남', '#dc2626'] : ['입금 대기', '#6366f1'];
    return `<section class="hint usr-box" style="border-left:4px solid ${st[1]};margin:10px 0"><div class="usr-h"><b>${st[0]}</b><span>청구 <b>${usdF(u.total)}</b></span><span>입금 <b>${usdF(u.got)}</b></span><span>${bal >= 0 ? '미수' : '초과'} <b style="color:${bal >= 0.01 ? '#b45309' : '#15803d'}">${usdF(Math.abs(bal))}</b></span>${u.krw ? `<span>원화 <b>${won(u.krw)}</b>${u.fee ? ' · 수수료 ' + won(u.fee) : ''}</span>` : ''}</div>
      ${rs.length ? `<table class="mini"><tr><th>입금일</th><th>USD</th><th>환율</th><th>원화</th><th>수수료</th><th>기록</th><th>메모</th>${!ro && u.canRecv ? '<th></th>' : ''}</tr>${rs.map((r, i) => `<tr><td>${esc(r.date)}</td><td>${esc(usdF(r.usd))}</td><td>${esc(r.rate || '')}</td><td>${r.krw ? won(r.krw) : ''}</td><td>${r.fee ? won(r.fee) : ''}</td><td>${esc(r.byName || '')}</td><td>${esc(r.memo || '')}</td>${!ro && u.canRecv ? `<td><button class="btn sm" data-a="usr-del" data-i="${i}">지우기</button></td>` : ''}</tr>`).join('')}</table>` : ''}
      ${!ro && u.canRecv ? `<div class="usr-a"><button class="btn sm" data-a="usr-recv">＋ 입금 기록</button><small class="sub">${u.turn ? '입금 내역을 기록하고 [입금 확인]을 누르면 완료돼요. 나눠 들어오면 들어올 때마다 기록하세요.' : '라브 통장에 들어온 금액을 기록해요 (나눠 들어오면 여러 번). 대표 결재가 끝나면 재무 [입금 확인]으로 완료돼요.'}</small></div>` : u.atStep && !ro ? '<small class="sub">재무가 라브 통장 입금을 확인하면 완료돼요.</small>' : ''}
      <details class="usr-d"><summary>미국법인 · 라브 입금 정보</summary>${usrCard(u, false)}</details></section>`;
  }
  const usrRecvHtml = (u, withCmt) => `<label class="fl req"><span>입금일 (라브 통장)</span><input name="date" type="date" required value="${kstDay()}"></label>
    <label class="fl req"><span>입금액 (USD)</span><input name="usd" inputmode="decimal" required value="${u.bal > 0 ? (Math.round(u.bal * 100) / 100).toFixed(2) : ''}" placeholder="예: 2604.00"></label>
    <label class="fl"><span>적용 환율 (원/USD)</span><input name="rate" inputmode="decimal" placeholder="예: 1452.30"></label>
    <label class="fl"><span>원화 입금액 (원, 비우면 환율로 계산)</span><input name="krw" inputmode="numeric"></label>
    <label class="fl"><span>은행 수수료 (원)</span><input name="fee" inputmode="numeric"></label>
    <label class="fl"><span>메모</span><input name="memo" maxlength="200" placeholder="예: 하나은행 외화통장, 송금인 LIVEORALS CORP."></label>
    ${withCmt ? '<label class="fl"><span>의견 (청구액과 다르면 차액 사유 필수)</span><input name="cm" maxlength="300" placeholder="예: 송금 수수료 USD 25 차감"></label>' : ''}`;
  async function usrRecv(b) {
    const g = S.doc; if (!g || !g.usr) return;
    const f = await formDialog('입금 기록 · ' + (g.doc.data.invNo || g.doc.docNo), '<p class="sub">청구 ' + esc(usdF(g.usr.total)) + ' · 지금까지 입금 ' + esc(usdF(g.usr.got)) + '</p>' + usrRecvHtml(g.usr, false), '기록');
    if (!f) return;
    afterAct(await run(() => api('usRecv', { docId: g.doc.docId, op: 'add', date: f.date, usd: f.usd, rate: f.rate, krw: f.krw, fee: f.fee, memo: f.memo }), b), '입금을 기록했어요');
  }
  async function usrDel(b) {
    const g = S.doc, r = ((g.usr || {}).recv || [])[+b.dataset.i]; if (!r) return;
    if (await ask('입금 기록을 지울까요?', { input: false, ok: '지우기', bad: true, text: r.date + ' · ' + usdF(r.usd) + ' (처리 이력에 남아요)' }) === null) return;
    afterAct(await run(() => api('usRecv', { docId: g.doc.docId, op: 'del', i: +b.dataset.i }), b), '입금 기록을 지웠어요');
  }
  /** 재무 '입금 확인' 승인: 기록이 없으면 입금 내역을 같이 받는다 */
  async function usrConfirm(b) {
    const g = S.doc, u = g.usr;
    if (!(u.recv || []).length) {
      const f = await formDialog('입금 확인', '<p class="sub">라브 통장에 들어온 금액을 넣으면 기록하고 바로 입금 확인(완료)해요. 청구 ' + esc(usdF(u.total)) + '</p>' + usrRecvHtml(u, true), '입금 확인');
      if (!f) return;
      afterAct(await run(() => api('act', { docId: g.doc.docId, op: 'approve', comment: (f.cm || '').trim(), recv: { date: f.date, usd: f.usd, rate: f.rate, krw: f.krw, fee: f.fee, memo: f.memo } }), b), '입금 확인했어요', true);
      return;
    }
    const diff = Math.abs(u.bal) >= 0.01;
    const v = await ask('입금 확인할까요?', { text: '청구 ' + usdF(u.total) + ' · 입금 ' + usdF(u.got) + (diff ? ' · 차이 ' + usdF(Math.abs(u.bal)) + ' (사유를 적어 주세요)' : ' · 미수 없음'), placeholder: diff ? '차액 사유 (예: 송금 수수료 차감)' : '의견 (선택)', ok: '입금 확인', required: diff });
    if (v === null) return;
    afterAct(await run(() => api('act', { docId: g.doc.docId, op: 'approve', comment: v }), b), '입금 확인했어요', true);
  }
  /** 재무·관리자: 미국법인·라브 입금 정보 고치기 */
  async function usrEdit(b) {
    const u = S.boot.usr || {}, e = u.entity || {}, p = u.payee || {};
    const inp = (n, l, v, ph) => `<label class="fl"><span>${esc(l)}</span><input name="${n}" value="${esc(v || '')}" maxlength="200"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`;
    const f = await formDialog('미국법인 · 라브 입금 정보', '<h5 style="margin:4px 0">미국법인</h5>' + inp('e_name', '법인명', e.name) + inp('e_nameKo', '한글 이름', e.nameKo) + inp('e_addr', '주소', e.addr) + inp('e_ceo', '대표', e.ceo) + inp('e_email', '연락 메일', e.email) + inp('e_vendor', '올리브영 US', e.vendor) + inp('e_bank', '미국 계좌 (은행·ABA, 계좌번호 전체는 넣지 마세요)', e.bank) + inp('e_ein', 'EIN (선택)', e.ein) + inp('e_note', '메모', e.note) +
      '<h5 style="margin:10px 0 4px">라브 입금 계좌 (외화)</h5>' + inp('p_name', '법인명', p.name) + inp('p_bizNo', '사업자번호', p.bizNo) + inp('p_addr', '주소', p.addr) + inp('p_bank', '은행', p.bank, '예: 하나은행 강남금융센터') + inp('p_acct', '계좌번호', p.acct) + inp('p_swift', 'SWIFT', p.swift, '예: KOEXKRSE') + inp('p_note', '메모', p.note), '저장');
    if (!f) return;
    const pick = pre => Object.fromEntries(Object.keys(f).filter(k => k.startsWith(pre)).map(k => [k.slice(2), f[k].trim()]));
    const r = await run(() => api('usSetup', { entity: pick('e_'), payee: pick('p_') }), b);
    if (!r) return;
    S.boot.usr = r.info; toast('미국법인 · 라브 입금 정보를 저장했어요');
    if (S.cmp && S.cmp.formId === 'USR') renderCompose();
  }
  async function payMarkRun(ids, b) {
    const pd = ($('#pm-date') || {}).value || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pd)) return toast('이체일을 넣어 주세요', true);
    const g = await run(() => api('payMark', { docId: S.doc.doc.docId, rows: ids, paidDate: pd }), b);
    if (!g) return;
    afterAct(g, g.doc.status === 'done' ? '모든 업체 이체 완료 · 협조까지 끝났어요' : ids.length + '곳 이체 완료 (' + pd + ')');
  }
  // v0.43 상신한 문서의 첨부 삭제 안내 (기안자에게만): 결재 전이면 [수정]으로, 아니면 왜 못 지우는지와 다시 올리는 방법
  function attLockHint(d, c) {
    if (!c || !S.boot || !S.boot.me || d.author !== S.boot.me.email || d.status === 'draft' || d.source === 'sample' || d.source === 'legacy') return '';
    const m = c.preEdit ? '첨부를 지우거나 바꾸려면 위 [수정 (결재 전)]을 누르세요. 첨부의 X로 바로 지우고 [수정 저장]하면 됩니다. 아무도 결재하기 전까지만 가능해요.'
      : d.status === 'progress' ? (/^(SHP|B2B|INB)$/.test(d.formId) ? '상신한 이 서식은 첨부를 지울 수 없어요. 잘못 올린 파일이 있으면 [더보기 → 회수] 후 [복제해서 작성]으로 다시 올려 주세요.' : '이미 결재한 사람이 있어 첨부를 지울 수 없어요 (결재한 내용을 바꾸지 않도록 막아 둠). 잘못 올린 파일이 있으면 [더보기 → 회수] 후 [복제해서 작성]으로 다시 올려 주세요.')
      : '결재가 끝난(완료·반려·회수) 문서라 첨부를 지울 수 없어요 (결재 기록 보존). 다시 올리려면 [더보기 → 복제해서 작성]을 쓰세요.';
    return `<p class="hint att-lock">${esc(m)}</p>`;
  }
  function docHtml(g, ro) {
    const d = g.doc, c = ro ? {} : g.can, f = g.form;
    if (d.formId === 'INB' && d.data && d.data.warn) d.data.warn = inbWarn(d.data.warn); // v0.40 예전 안내(품번 확인 화면·자동 읽기) 문구 정리
    const lineSteps = groupSteps(g.steps).map(rows => { const hl = rows.every(r => r.label === rows[0].label) ? rows[0].label : '결재'; const co = coopG(g, rows); return `<div class="stp${co ? ' coop' : ''}${rows.some(r => r.status === 'pending') ? ' now' : ''}${rows.length > 2 ? ' wide' : ''}">
        <div class="sl">${esc(hl)}${rows[0].locked === 'Y' ? icon('lock') : ''}${co ? '<span>· 결재 완료 후</span>' : rows.length > 1 ? `<span>· ${rows[0].mode === 'OR' ? '1명' : '전원'}</span>` : ''}</div>
        ${rows.map(r => `<div class="sp s-${r.status}"><b>${esc(r.approverName)}${r.label !== hl ? ` <i class="slb">${esc(r.label)}</i>` : ''}</b><small>${PAIDRX.test(r.comment || '') && r.status === 'approved' ? '<b class="paid-d">협조 완료 · 이체일 ' + esc(paidSplit(r.comment).date) + '</b>' : co && r.status === 'wait' ? '결재 완료 후 협조' : co && r.status === 'approved' ? '협조 완료' + (r.actedAt ? ' · ' + dtm(r.actedAt) : '') : (r.status === 'pending' ? (co ? '협조 안 함 · ' : '결재 안 함 · ') + (dleft(r.pendingAt) > 0 ? dleft(r.pendingAt) + '일째' : '오늘부터') : (SS[r.status] || r.status)) + (r.actedAt ? ' · ' + (isCopy(d) ? day(r.actedAt) : dtm(r.actedAt)) : '')}</small>${r.comment ? (PAIDRX.test(r.comment) ? (paidSplit(r.comment).rest ? `<q>${esc(paidSplit(r.comment).rest)}</q>` : '') : `<q>${esc(r.comment)}</q>`) : ''}${!ro && c.undo && d.status === 'progress' && r.status === 'approved' && r.approver === S.boot.me.email && !/^(\[전결\]|자동 승인)/.test(r.comment || '') ? `<button class="btn sm undo-b" data-a="undo">승인 풀기</button>` : ''}</div>`).join('')}</div>`; }).join('');
    // v0.27 결재선 맨 앞에 기안자(올린 사람) 칸: 결재자가 누가 올렸는지 바로 보이게
    const drafter = d.status !== 'draft' && d.authorName ? `<div class="stp me"><div class="sl">기안</div><div class="sp s-drafted"><b>${esc(d.authorName)}</b><small>${esc(d.team ? d.team + ' · ' : '')}상신${d.submittedAt ? ' · ' + (isCopy(d) ? day(d.submittedAt) : dtm(d.submittedAt)) : ''}</small></div></div>` : '';
    const line = drafter + lineSteps;
    const fields = (d.formId === 'EXP' && (d.data || {}).biz ? `<div class="fv"><dt>결제 사업장</dt><dd>${bizBadge(d.data.biz)}</dd></div>` : '') + (f.fields || []).filter(fd => visible(fd, d.data || {}) && !(fd.type === 'wdacct' && ((d.data || {}).payees || []).some(r => r && r.wd))).map(fd => `<div class="fv"><dt>${esc(fLabel(fd, d.data || {}))}</dt><dd>${fd.type === 'recipients' ? rcpView(shpRecips(d.data)) : fieldView(fd, (d.data || {})[fd.key])}</dd></div>`).join('');
    const files = (d.files || []).map(x => x.kind === 'link' ? `<div class="file">${icon('clip')}<span>${esc(x.name)} <small>(드라이브 링크)</small></span><a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">열기</a></div>` : `<div class="file">${icon('clip')}<span>${esc(x.name)}</span>${PVOK.test(x.name) ? `<button class="btn sm" data-a="pv" data-f="${esc(x.fileId)}" data-doc="${esc(d.docId)}">미리보기</button>` : ''}<button class="btn sm" data-a="dl" data-f="${esc(x.fileId)}" data-doc="${esc(d.docId)}">받기</button></div>`).join('');
    const acts = [], more = [];
    if (c.edit) acts.push(`<button class="btn bad" data-a="remove">삭제</button>`, `<button class="btn pri" data-a="edit">이어서 작성</button>`);
    if (c.copy && d.status !== 'draft' && d.source === 'sample') acts.push(`<button class="btn pri" data-a="copy">이 예시로 새 문서 작성</button>`);
    // 자주 쓰지 않는 기능은 더보기 안으로
    if (c.withdraw) more.push(`<button class="mi" data-a="withdraw">회수 <small>최종 승인 전 기안 취소</small></button>`);
    if (c.preEdit) acts.push(`<button class="btn" data-a="pre-edit" title="아무도 결재하기 전에만 고칠 수 있어요">수정 <small>결재 전</small></button>`); // v0.22 결재 시작 전 수정
    if (c.docEdit) more.push(`<button class="mi" data-a="doc-edit">내용 수정 <small>받는 사람·제품 고치기 (시트도 함께)</small></button>`);
    if (c.copy && d.status !== 'draft' && d.source !== 'sample') more.push(`<button class="mi" data-a="copy">복제해서 작성 <small>같은 내용으로 새 문서</small></button>`);
    if (c.addApprover) more.push(`<button class="mi" data-a="add-approver">결재자 추가</button>`);
    if (c.shipResync) more.push(`<button class="mi" data-a="ship-resync">발송리스트에 다시 쓰기 <small>관리자: 시트가 어긋났을 때</small></button>`);
    // 결재 버튼은 결재라인 바로 아래 (직관적으로)
    const decide = [];
    if (c.reject) decide.push(`<button class="btn bad" data-a="reject">반려</button>`);
    if (c.unreject) decide.push(`<button class="btn" data-a="unreject">반려 풀기</button>`);
    if (c.decide) decide.push(`<button class="btn" data-a="decide">전결</button>`);
    const payTurn = c.approve && f.financeCoop && (() => { const mx = apprMx(g); return g.steps.some(r => r.approver === S.boot.me.email && r.status === 'pending' && r.locked === 'Y' && Number(r.seq) === mx); })();
    if (c.approve) decide.push(`<button class="btn pri" data-a="approve">${icon('check')} ${payTurn ? '협조 · 이체 완료' : g.usr && g.usr.turn ? '입금 확인' : '승인'}</button>`);
    if (c.coop) decide.push(`<button class="btn pri" data-a="coop">${icon('check')} 협조</button>`); // v0.36 결재 완료 후 협조
    if (more.length) acts.push(`<div class="more-w"><button class="btn" data-a="more-toggle">더보기 ▾</button><div class="more-m">${more.join('')}</div></div>`);
    // 모바일은 결재 버튼을 화면 아래 고정 막대에 (PC는 결재라인 아래 파란 띠 그대로)
    const mdec = !ro && decide.length ? decide.map(b => b.replace('class="btn', 'class="m-dec btn')).join('') : '';
    const paHtml = ro || (!acts.length && !mdec) ? '' : `<div class="pa${mdec ? ' has-dec' : ''}${acts.length ? '' : ' pa-monly'}">${acts.join('')}${mdec}</div>`;
    return `
      <div class="ph"><button class="ic" data-a="${ro ? 'close-doc2' : 'close-doc'}" aria-label="닫기">${icon('x')}</button><span class="chip k-${esc(d.kind)}">${esc(d.formName)}</span>
        <span class="badge b-${d.status}">${ST[d.status] || d.status}</span><span class="grow"></span><small>${esc(d.docNo)}</small></div>
      <div class="pb">
        <h2>${esc(d.title || '(제목 없음)')}</h2>
        <div class="meta">${esc(d.authorName)} · ${esc(d.team)} · ${isCopy(d) ? day(d.submittedAt || d.createdAt) : d.submittedAt ? '상신 ' + dtm(d.submittedAt) : '작성 ' + dtm(d.createdAt)}${d.amount !== '' && d.amount != null ? ' · <b>' + won(d.amount) + '</b>' : ''}</div>
        ${ro || d.status === 'draft' ? '' : docSummary(g)}
        ${g.share ? `<div class="shr"><span class="chip">${icon('shield')} ${esc(g.share.org || '')} · ${esc(g.share.visLabel)}</span>${g.share.with.map(w => `<span class="chip">${esc(w.kind)}: ${esc(w.name)}</span>`).join('')}${c.share ? '<button class="btn sm" data-a="share-edit">공유 설정</button>' : ''}</div>` : ''}
        ${line ? `<div class="line">${line}</div>` : ''}
        ${!ro && decide.length ? `<div class="decide-bar">${c.coop ? '<span class="dz-t">결재가 끝났어요 · 내용을 확인하고 협조를 눌러 주세요</span>' : c.approve ? '<span class="dz-t">내 결재 차례예요</span>' : c.unreject ? '<span class="dz-t">반려를 풀면 다시 결재할 수 있어요</span>' : '<span class="dz-t">최종 승인 전이라 반려할 수 있어요</span>'}<span class="grow"></span>${decide.join('')}</div>` : ''}
        ${!ro && c.coopWait ? '<p class="hint coop-hint">협조자예요. 지금은 내용만 볼 수 있고, 결재(대표)가 모두 끝나면 [협조]를 누를 수 있어요. 협조는 최종 승인을 막지 않아요.</p>' : ''}
        ${!ro && c.payMark ? payBox(g) : ''}
        ${!ro && c.lateAttach ? lateBox(g) : ''}
        ${d.formId === 'USR' && g.usr ? usrBox(g, ro) : ''}
        ${d.formId === 'INB' ? inbPhotoHtml(d) : ''}
        ${!ro && g.inb ? inbHtml(g) : ''}
        <dl class="fields">${fields}</dl>
        ${(g.related || []).length ? `<h4>연관 문서 ${g.related.length}</h4><div class="rel">${g.related.map(x => `<a href="#/doc/${esc(x.docId)}" data-a="open-rel" data-id="${esc(x.docId)}"><div><b>${esc(x.title || '(제목 없음)')}</b><small>${esc(x.dir)} · ${esc(x.formName)} · ${esc(x.docNo)}</small></div><span class="badge b-${x.status}">${ST[x.status] || x.status}</span></a>`).join('')}</div>${ro ? '' : '<p class="sub" style="font-size:12px;margin:6px 0 0">누르면 오른쪽에 나란히 열려요 (PC)</p>'}` : ''}
        ${d.source === 'legacy' ? `<p class="hint">마이라이브에서 <b>복사</b>한 문서입니다 (원본 번호 ${esc(d.legacyNo)}). 이전 기록이라 결재·알림·대시보드 통계에는 포함되지 않아요. 원본 첨부파일은 마이라이브에 있습니다.</p>` : ''}
        ${d.source === 'sample' ? '<p class="hint">작성 참고용 예시 문서입니다. 마이라이브 실제 문서를 정리했고 개인정보(연락처·주소·계좌 등)는 가렸어요. 위 "이 예시로 새 문서 작성"을 누르면 내용이 복사된 새 문서가 열려요.</p>' : ''}
        ${d.formId === 'SHP' && d.docNo && d.source !== 'sample' ? '<p class="hint">발송리스트 시트에 이 문서번호로 입력됩니다 (상신 = 예정, 최종 승인 = 승인). 내용을 고칠 때는 위 "내용 수정"을 쓰세요.</p>' : ''}
        ${files ? `<h4>첨부 ${d.files.length}</h4><div class="files">${files}</div>${attLockHint(d, ro ? null : c)}` : ''}
        ${d.pdfFileId ? `<h4>보관 문서</h4><div class="file">${icon('file')}<span>${esc(d.docNo)}.pdf</span><button class="btn sm" data-a="pv" data-f="${esc(d.pdfFileId)}" data-doc="${esc(d.docId)}">미리보기</button><button class="btn sm" data-a="dl" data-f="${esc(d.pdfFileId)}" data-doc="${esc(d.docId)}">받기</button></div>` : ''}
        ${d.status !== 'draft' ? `<h4>댓글 ${g.comments.length}</h4>${g.comments.map(x => `<div class="cmt"><b>${esc(x.authorName)}</b><small>${dtm(x.at)}</small><div>${cmtText(x.text)}</div></div>`).join('')}
          ${c.comment && !ro ? cmtToHtml(g) : ''}${c.comment ? `<div class="cmt-in"><textarea id="cmt" rows="1" placeholder="댓글 입력"></textarea>${c.lateAttach ? `<button class="btn sm" data-a="late-cmt" title="후발행 증빙(세금계산서 등)을 댓글과 함께 첨부">${icon('clip')} 증빙 첨부</button>` : ''}<button class="btn sm" data-a="comment">등록</button></div>` : ''}` : ''}
        ${g.history.length ? `<details><summary>처리 이력 ${g.history.length}</summary><ul>${g.history.map(h => `<li>${dtm(h.at)} · ${esc(h.actor === 'system' ? '시스템' : person(h.actor).name)} · ${esc(h.action)} ${esc(h.detail)}</li>`).join('')}</ul></details>` : ''}
      </div>
      ${paHtml}`;
  }
  // v0.30 댓글 지정 알림: 지금 결재 차례인 사람(본인 제외)을 골라 댓글 → 오토봇 알림
  // v0.33 인명부 누구나: 결재 차례인 사람은 바로 고르고, 다른 사람은 [＋ 사람 지정] 또는 댓글 칸에 '@'를 쳐서 인명부에서 찾기 (모든 상태의 문서)
  function cmtWho(g) { const me = S.boot.me.email; return g.doc.status === 'progress' ? g.steps.filter(r => r.status === 'pending' && r.approver !== me && String(r.approver).includes('@')) : []; }
  function cmtToHtml(g) {
    const w = cmtWho(g);
    return `<div class="cmt-to" id="cmt-to"><span class="cmt-to-h">${icon('bell')} 댓글로 알릴 사람 (플로우 오토봇)</span>${w.map(r => { const n = dleft(r.pendingAt); return `<label class="cmt-tg"><input type="checkbox" name="cmt-to" value="${esc(r.approver)}"><b>@${esc(r.approverName)}</b><small>${esc(r.label)} · ${n > 0 ? n + '일째' : '오늘부터'}</small></label>`; }).join('')}<button type="button" class="btn sm cmt-add" data-a="cmt-pick">＋ 사람 지정</button><small class="sub">${w.length ? '결재 차례인 사람은 바로 고르고, ' : ''}누구든 [＋ 사람 지정]이나 댓글 칸에 @를 쳐서 인명부에서 찾아요. 고른 사람에게 이 댓글이 오토봇 메시지로 바로 가고, 문서를 못 보는 사람은 열람 권한이 함께 추가돼요.</small></div>`;
  }
  /** 인명부에서 고른 사람을 댓글 지정 칩으로 (이미 있으면 체크만) */
  function cmtAddTo(e) {
    const box = document.querySelector('#panel #cmt-to'); if (!box || !e) return;
    const have = [...box.querySelectorAll('input[name="cmt-to"]')].find(x => x.value === e);
    if (have) { have.checked = true; return; }
    const p = person(e), l = document.createElement('label'); l.className = 'cmt-tg';
    l.innerHTML = `<input type="checkbox" name="cmt-to" value="${esc(e)}" checked><b>@${esc(p.name)}</b><small class="tm">${esc([p.team, p.title].filter(Boolean).join(' '))}</small>`;
    box.insertBefore(l, box.querySelector('.cmt-add'));
  }
  async function cmtPick() {
    const me = S.boot.me.email, on = [...document.querySelectorAll('#panel input[name="cmt-to"]:checked')].map(x => x.value);
    const e = await pickPerson('댓글로 알릴 사람 (인명부)', [me, ...on]);
    if (e) cmtAddTo(e);
    return e;
  }
  function cmtText(t) { return esc(t).replace(/^((?:@[^\s@]+ )+)/, m => `<b class="mtn">${m.trim()}</b> `); }
  function renderDoc() { $('#panel').innerHTML = docHtml(S.doc, false); inbMount(S.doc); inbPhotosMount($('#panel')); }

  // v0.40 입고 확인: 창고가 찍은 거래명세서 사진을 본문에 바로 띄운다 (사진 자동 읽기 대신 사람이 보고 입력)
  const INB_PH = /\/d\/([\w-]{20,})\//;
  function inbWarn(w) {
    return String(w || '').split('\n').filter(l => !/^사진 자동 읽기/.test(l))
      .map(l => /^사진에서 품목을 읽지 못했습니다/.test(l) ? '품목은 본문의 거래명세서 사진을 보고 [입고 품목 입력]에서 넣어 주세요 (최성민·이재명, 자기 결재 전).' : l).join('\n');
  }
  function inbPhotoList(d) {
    return (d.files || []).filter(x => x.kind === 'link' && INB_PH.test(x.url || '') && !/script\.google\.com/.test(x.url || '')).map(x => ({ id: x.url.match(INB_PH)[1], name: x.name || '사진', url: x.url }));
  }
  function inbPhotoHtml(d) {
    const ps = inbPhotoList(d);
    if (!ps.length) return '';
    return `<section class="inb-ph" data-ph-doc="${esc(d.docId)}"><h4>거래명세서 사진 ${ps.length}장 <small class="sub">누르면 크게 보고 확대·회전할 수 있어요</small></h4><div class="inb-ph-s">${ps.map(p => `<figure class="inb-ph-i" data-a="inb-ph" data-ph="${esc(p.id)}" data-url="${esc(p.url)}" title="크게 보기"><div class="spin"></div><figcaption>${esc(p.name)}</figcaption></figure>`).join('')}</div></section>`;
  }
  function inbB64(b64, mime) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: /^image\//.test(mime || '') ? mime : 'image/jpeg' });
  }
  async function inbPhotosMount(root) {
    const sec = root && root.querySelector('.inb-ph');
    if (!sec) return;
    S.inbPh = S.inbPh || {};
    const docId = sec.dataset.phDoc;
    await Promise.all([...sec.querySelectorAll('[data-ph]')].map(async fig => {
      const id = fig.dataset.ph, sp = () => fig.querySelector('.spin');
      try {
        if (!S.inbPh[id]) { const r = await apiRun('file', { docId, fileId: id }); S.inbPh[id] = URL.createObjectURL(inbB64(r.base64, r.mime)); }
        if (sp()) { const im = document.createElement('img'); im.src = S.inbPh[id]; im.alt = fig.querySelector('figcaption').textContent; sp().replaceWith(im); }
      } catch (e) {
        fig.removeAttribute('data-a'); fig.style.cursor = 'default';
        if (sp()) sp().outerHTML = `<p class="inb-ph-err">사진을 불러오지 못했어요<br><a href="${esc(fig.dataset.url)}" target="_blank" rel="noopener" data-stop>드라이브에서 열기</a></p>`;
      }
    }));
  }
  function inbPhotoView(fig) {
    const ids = [...fig.closest('.inb-ph').querySelectorAll('[data-ph]')].map(x => ({ id: x.dataset.ph, url: x.dataset.url, name: x.querySelector('figcaption').textContent }));
    let k = Math.max(0, ids.findIndex(x => x.id === fig.dataset.ph)), rot = 0, z = 1;
    const d = $('#dlg'); d.onclick = null;
    const draw = () => {
      const p = ids[k], u = S.inbPh && S.inbPh[p.id];
      const st = z === 1 ? `max-width:100%;max-height:100%;transform:rotate(${rot}deg)` : `width:${z * 100}%;max-width:none;max-height:none;transform:rotate(${rot}deg)`;
      d.innerHTML = `<div class="dlg pvbox"><div class="pvh"><b>${esc(p.name)}${ids.length > 1 ? ` <small class="sub">${k + 1}/${ids.length}</small>` : ''}</b><span class="grow"></span>${ids.length > 1 ? '<button class="btn sm" data-pv="prev">이전</button><button class="btn sm" data-pv="next">다음</button>' : ''}<button class="btn sm" data-pv="zo" title="축소">－</button><button class="btn sm" data-pv="zi" title="확대">＋</button><button class="btn sm" data-pv="rot">회전</button><a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener">드라이브</a><button class="btn sm" data-pv="x">닫기</button></div><div class="pvb inb-pvb${z > 1 ? ' zoomed' : ''}">${u ? `<img src="${u}" alt="${esc(p.name)}" style="${st}">` : '<div class="spin"></div>'}</div></div>`;
    };
    draw();
    d.onclick = e => {
      const a = e.target.closest('[data-pv]');
      if (!a) { if (e.target === d) d.close(); return; }
      const v = a.dataset.pv;
      if (v === 'x') return d.close();
      if (v === 'prev') { k = (k + ids.length - 1) % ids.length; rot = 0; z = 1; }
      if (v === 'next') { k = (k + 1) % ids.length; rot = 0; z = 1; }
      if (v === 'zi') z = Math.min(4, z + 0.5);
      if (v === 'zo') z = Math.max(1, z - 0.5);
      if (v === 'rot') rot = (rot + 90) % 360;
      draw();
    };
    d.onclose = () => { d.classList.remove('pvd'); d.innerHTML = ''; d.onclick = null; };
    d.classList.add('pvd'); d.showModal();
  }
  // ---------- v0.39 입고 확인: 문서 안 입고 품목 입력 (최성민·이재명, 자기 결재 전) ----------
  // 카테고리 → 제품(이카운트 품번) → 수량 → 소비기한 → 발주 연결. 목록은 입고 등록 웹앱이 보낸 것(inbCatalogGet).
  const INB_ETC = '기타 (전체 품목)';
  const inbPn = s => String(s || '').replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|거래처 확인 필요/g, '').replace(/[\s.\-_,·()\[\]]/g, '').toLowerCase();
  const inbPm = (a, b) => { a = inbPn(a); b = inbPn(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
  const inbNum = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; };
  const inbFmt = v => String(v) === '' || v == null ? '' : inbNum(v).toLocaleString('ko-KR');
  async function inbCat() {
    if (S.inbCat && Date.now() - S.inbCat.t < 600000) return S.inbCat.c;
    const c = await apiRun('inbCatalogGet', {});
    S.inbCat = { c, t: Date.now() };
    return c;
  }
  function inbItemsOf(cat, cname) {
    if (cname === INB_ETC) return cat.all.map(i => ({ code: i.code, label: i.name, sub: [i.type, i.group].filter(Boolean).join(' · '), use: 'Y' }));
    const g = cat.cats.find(x => x.name === cname);
    return g ? g.items.map(i => ({ code: i.code, label: i.label, sub: i.name && i.name !== i.label ? i.name : '', use: i.use, note: i.note })) : [];
  }
  function inbCatOf(cat, code) { if (!code) return ''; const g = cat.cats.find(x => x.items.some(i => i.code === code && i.use !== 'N')); return g ? g.name : INB_ETC; }
  function inbPos(cat, code, partner) {
    return cat.po.filter(p => p.code === code).sort((a, b) => (inbPm(b.partner, partner) - inbPm(a.partner, partner)) || String(a.no).localeCompare(String(b.no)));
  }
  const inbBlank = cat => ({ cat: cat || '', code: '', qty: '', expiry: '', po: '', item: '' });
  function inbHtml(g) {
    const i = g.inb;
    const ec = i.ecount ? `<span class="badge b-done">${esc(i.ecount)}</span>` : i.ready ? '<span class="badge b-progress">이카운트 입력 대기 · 매일 17:00</span>' : '';
    if (!i.canEdit) return ec ? `<div class="inb-st">${icon('inbox')} <b>이카운트 구매입력</b> ${ec}</div>` : '';
    return `<div class="inb-box" id="inb-box"><div class="inb-h"><b>${icon('inbox')} 입고 품목 입력</b><small>${esc(i.editors.join('·'))}이 자기 결재 전에 넣어요 · 카테고리 → 제품 → 수량 → 소비기한</small>${ec}</div><div class="inb-body"><div class="spin"></div></div></div>`;
  }
  async function inbMount(g) {
    const box = document.querySelector('#panel #inb-box');
    if (!box || !g || !g.inb || !g.inb.canEdit) return;
    let cat;
    try { cat = await inbCat(); } catch (e) { box.querySelector('.inb-body').innerHTML = `<p class="hint">품목 목록을 불러오지 못했어요: ${esc(e.message)}</p>`; return; }
    if (!document.body.contains(box)) return;
    if (!cat.cats.length && !cat.all.length) { box.querySelector('.inb-body').innerHTML = '<p class="hint">아직 품목 목록이 없어요. 입고 등록 웹앱에서 품목 목록을 먼저 보내 주세요.</p>'; return; }
    const id = g.doc.docId;
    if (!S.inbEd || S.inbEd.docId !== id) {
      const d = g.doc.data || {};
      const rows = (d.lines || []).filter(r => r.code || r.item || r.qty).map(r => ({ cat: r.cat === '기타' ? INB_ETC : (r.cat || inbCatOf(cat, r.code)), code: r.code || '', qty: String(r.qty || '').replace(/[^\d]/g, ''), expiry: r.expiry || '', po: r.po || '', item: r.item || '' }));
      S.inbEd = { docId: id, partner: /확인 필요/.test(d.partner || '') ? '' : (d.partner || ''), rows: rows.length ? rows : [inbBlank()], dirty: false };
    }
    inbDraw(box, cat);
    box.addEventListener('change', e => inbOnChange(e, box, cat));
    box.addEventListener('input', e => inbOnInput(e, box));
    box.addEventListener('click', e => inbOnClick(e, box, cat));
  }
  function inbSumText() {
    const rows = S.inbEd.rows.filter(r => r.code), q = rows.reduce((a, r) => a + inbNum(r.qty), 0);
    return `${rows.length}품목 · 총 ${q.toLocaleString('ko-KR')}개${S.inbEd.dirty ? ' · <b class="inb-dirty">저장 안 함</b>' : ''}`;
  }
  function inbDraw(box, cat) {
    const ed = S.inbEd, poCodes = new Set(cat.po.filter(p => inbPm(p.partner, ed.partner)).map(p => p.code));
    const catOpts = sel => ['<option value="">카테고리 선택</option>'].concat(cat.cats.map(x => x.name), cat.all.length ? [INB_ETC] : []).map(n => n.startsWith('<') ? n : `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
    const rowHtml = (r, i) => {
      const items = r.cat ? inbItemsOf(cat, r.cat).slice().sort((a, b) => (poCodes.has(b.code) && b.use !== 'N') - (poCodes.has(a.code) && a.use !== 'N')) : [];
      const prodOpts = `<option value="">${r.cat ? '제품 선택' : '카테고리부터 골라 주세요'}</option>` + items.map(it => it.use === 'N' || !it.code
        ? `<option disabled>${esc(it.label)} · 입력 불가${it.note ? ' (' + esc(it.note) + ')' : ''}</option>`
        : `<option value="${esc(it.code)}"${it.code === r.code ? ' selected' : ''}>${poCodes.has(it.code) ? '★ ' : ''}${esc(it.label)} · ${esc(it.code)}${it.sub ? ' · ' + esc(it.sub) : ''}</option>`).join('')
        + (r.code && !items.some(it => it.code === r.code) ? `<option value="${esc(r.code)}" selected>${esc(r.code)} (목록에 없음)</option>` : '');
      const pos = r.code ? inbPos(cat, r.code, ed.partner) : [];
      // 같은 품번 발주 먼저, 그다음 이 거래처의 다른 발주(발주 품명이 이카운트 품명과 달라 품번을 못 맞춘 경우)
      const others = r.code && ed.partner ? cat.po.filter(p => p.code !== r.code && inbPm(p.partner, ed.partner)) : [];
      const inList = r.po && (pos.some(p => p.no === r.po) || others.some(p => p.no === r.po));
      const poOpts = `<option value="">${pos.length || others.length ? '발주 연결 안 함' : r.code ? '이 품목 발주 잔량 없음' : '-'}</option>` + pos.map(p => `<option value="${esc(p.no)}"${p.no === r.po ? ' selected' : ''}>${esc(p.no)} · ${esc(p.partner)} · 잔량 ${inbFmt(p.remain)}${p.due ? ' · 납기 ' + esc(p.due) : ''}</option>`).join('')
        + (others.length ? `<optgroup label="이 거래처의 다른 발주 (품명 확인)">${others.map(p => `<option value="${esc(p.no)}"${p.no === r.po && !pos.some(q => q.no === r.po) ? ' selected' : ''}>${esc(p.no)} · ${esc(p.name)} · 잔량 ${inbFmt(p.remain)}</option>`).join('')}</optgroup>` : '')
        + (r.po && !inList ? `<option value="${esc(r.po)}" selected>${esc(r.po)}</option>` : '');
      const none = r.expiry === '없음', dv = /^\d{4}-\d{2}-\d{2}$/.test(r.expiry) ? r.expiry : '';
      return `<div class="inb-row" data-i="${i}"><div class="inb-n">${i + 1}</div>
        <div class="inb-f ia-cat"><span>카테고리</span><select data-k="cat">${catOpts(r.cat)}</select></div>
        <div class="inb-f ia-code"><span>제품 (이카운트 품번)</span><select data-k="code"${r.cat ? '' : ' disabled'}>${prodOpts}</select></div>
        <div class="inb-f ia-qty"><span>수량</span><input data-k="qty" inputmode="numeric" placeholder="0" value="${esc(inbFmt(r.qty))}"></div>
        <div class="inb-f ia-exp"><span>소비기한</span><div class="inb-exp"><input type="date" data-k="expiry" value="${dv}"${none ? ' disabled' : ''}><label class="inb-no"><input type="checkbox" data-k="noexp"${none ? ' checked' : ''}>없음</label></div></div>
        <div class="inb-f ia-po"><span>발주 연결</span><select data-k="po"${r.code ? '' : ' disabled'}>${poOpts}</select></div>
        ${r.item ? `<small class="inb-src">명세서: ${esc(r.item)}</small>` : ''}
        <button type="button" class="ic inb-del" data-inb="del" title="이 줄 삭제" aria-label="이 줄 삭제">${icon('x')}</button></div>`;
    };
    box.querySelector('.inb-body').innerHTML = `
      <div class="inb-top"><div class="inb-f"><span>거래처 (발주 거래처에서 고르면 ★ 표시)</span><input data-k="partner" list="inb-partners" value="${esc(ed.partner)}" placeholder="예: ㈜바이오에스텍"><datalist id="inb-partners">${[...new Set(cat.po.map(p => p.partner).filter(Boolean))].map(p => `<option value="${esc(p)}">`).join('')}</datalist></div><div class="inb-sum" id="inb-sum">${inbSumText()}</div></div>
      ${ed.rows.map(rowHtml).join('')}
      <div class="inb-act"><button type="button" class="btn sm" data-inb="add">＋ 품목 추가</button><span class="grow"></span><button type="button" class="btn pri" data-inb="save">${icon('check')} 입고 품목 저장</button></div>
      <p class="hint inb-hint">★ = 이 거래처 발주 잔량이 있는 제품. 저장한 뒤 승인을 눌러 주세요. 이재명 승인이 끝나면 매일 17:00에 이카운트 구매입력(발주 연결)으로 들어가요.${cat.at ? ' · 목록 갱신 ' + esc(cat.at) : ''}</p>`;
  }
  function inbOnChange(e, box, cat) {
    const t = e.target, k = t.dataset && t.dataset.k; if (!k) return;
    const ed = S.inbEd; ed.dirty = true;
    if (k === 'partner') { ed.partner = t.value.trim(); return inbDraw(box, cat); }
    const row = t.closest('[data-i]'); if (!row) return;
    const r = ed.rows[+row.dataset.i]; if (!r) return;
    if (k === 'cat') { r.cat = t.value; r.code = ''; r.po = ''; }
    else if (k === 'code') { r.code = t.value; const pos = r.code ? inbPos(cat, r.code, ed.partner).filter(p => inbPm(p.partner, ed.partner)) : []; r.po = pos.length ? pos[0].no : ''; }
    else if (k === 'noexp') r.expiry = t.checked ? '없음' : '';
    else if (k === 'expiry') { r.expiry = t.value; return inbSum(); }
    else if (k === 'po') { r.po = t.value; return inbSum(); }
    else if (k === 'qty') { t.value = inbFmt(r.qty); return inbSum(); }
    inbDraw(box, cat);
  }
  function inbSum() { const s = document.querySelector('#panel #inb-sum'); if (s) s.innerHTML = inbSumText(); }
  function inbOnInput(e) {
    const t = e.target, k = t.dataset && t.dataset.k; if (!k) return;
    const ed = S.inbEd; ed.dirty = true;
    if (k === 'partner') { ed.partner = t.value.trim(); return; }
    const row = t.closest('[data-i]'), r = row && ed.rows[+row.dataset.i]; if (!r) return;
    if (k === 'qty') { r.qty = t.value.replace(/[^\d]/g, ''); inbSum(); }
    else if (k === 'expiry') r.expiry = t.value;
  }
  async function inbOnClick(e, box, cat) {
    const b = e.target.closest('[data-inb]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const ed = S.inbEd;
    if (b.dataset.inb === 'add') { const last = ed.rows[ed.rows.length - 1]; ed.rows.push(inbBlank(last ? last.cat : '')); ed.dirty = true; return inbDraw(box, cat); }
    if (b.dataset.inb === 'del') { const i = +b.closest('[data-i]').dataset.i; ed.rows.splice(i, 1); if (!ed.rows.length) ed.rows.push(inbBlank()); ed.dirty = true; return inbDraw(box, cat); }
    if (b.dataset.inb !== 'save') return;
    const rows = ed.rows.filter(r => r.code || r.qty);
    if (!rows.length) return toast('품목을 한 줄 이상 넣어 주세요', true);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.code) return toast(`${i + 1}번 줄: 제품을 골라 주세요`, true);
      if (!(inbNum(r.qty) > 0)) return toast(`${i + 1}번 줄: 수량을 넣어 주세요`, true);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(r.expiry) && r.expiry !== '없음') return toast(`${i + 1}번 줄: 소비기한 날짜를 넣거나 '없음'을 체크해 주세요`, true);
    }
    const g = await run(() => api('inbLines', { docId: ed.docId, partner: ed.partner, lines: rows.map(r => ({ cat: r.cat === INB_ETC ? '기타' : r.cat, code: r.code, qty: r.qty, expiry: r.expiry, po: r.po, item: r.item })) }), b);
    if (!g) return;
    S.inbEd = null;
    afterAct(g, g.inbPushed === false ? '입고 품목을 저장했어요 (입고 웹앱 표시는 다음에 맞춰져요)' : '입고 품목을 저장했어요. 확인하고 승인을 눌러 주세요');
  }
  /** 승인 전에: 저장 안 한 입고 품목이나 빈 품목표면 한 번 묻는다 */
  async function inbBeforeApprove(g) {
    if (!g || !g.inb || !g.inb.canEdit) return true;
    if (S.inbEd && S.inbEd.docId === g.doc.docId && S.inbEd.dirty) return (await ask('저장하지 않은 입고 품목이 있어요', { text: '그대로 승인하면 방금 고친 품목·수량은 빠져요. 먼저 [입고 품목 저장]을 눌러 주세요.', input: false, ok: '저장 안 하고 승인', bad: true })) !== null;
    if (!((g.doc.data || {}).lines || []).some(r => r.code)) return (await ask('입고 품목이 비어 있어요', { text: '제품·수량을 넣지 않고 승인하면 이카운트에 넣을 품목이 없어요. 그래도 승인할까요?', input: false, ok: '그래도 승인', bad: true })) !== null;
    return true;
  }

  // ---------- v0.39 입고 현황: 발주 대비 입고 문서·품명·품번·수량·이카운트 입력 ----------
  const inbStOf = x => x.status === 'rejected' ? ['반려', 'bad'] : x.status === 'withdrawn' ? ['회수', 'gray'] : /입력 완료/.test(x.ecount) ? ['이카운트 입력 완료', 'ok'] : x.ready ? ['이카운트 입력 대기', 'pri'] : ['결재 중' + (x.pending && x.pending.length ? ' · ' + x.pending.join('·') : ''), 'warn'];
  async function renderInbound() {
    if (!S.boot.inbBoard) return location.replace('#/dashboard');
    const again = S.view === 'inbound' && document.querySelector('#inb-board');
    S.view = 'inbound'; markNav();
    if (again) return; // 로그인 정보 새로고침 등으로 다시 불려도 열린 문서·표는 그대로
    closePanel();
    S.inbF = S.inbF || { q: '', st: '' };
    $('#main').innerHTML = `<div class="tb"><h2>입고 현황</h2><span class="grow"></span><button class="btn sm" data-a="inb-reload">새로고침</button></div>
      <div class="inb-fl"><input data-inbf="q" placeholder="거래처·품명·품번·문서번호 찾기" value="${esc(S.inbF.q)}"><select data-inbf="st">${['', '결재 중', '이카운트 입력 대기', '이카운트 입력 완료', '품목 미입력'].map(v => `<option value="${v}"${v === S.inbF.st ? ' selected' : ''}>${v || '전체 상태'}</option>`).join('')}</select></div>
      <div id="inb-board"><div class="placeholder"><div class="spin"></div></div></div>`;
    const fl = $('#main .inb-fl');
    fl.addEventListener('input', e => { if (e.target.dataset.inbf === 'q') { S.inbF.q = e.target.value.trim(); drawInbound(); } });
    fl.addEventListener('change', e => { if (e.target.dataset.inbf === 'st') { S.inbF.st = e.target.value; drawInbound(); } });
    const r = await run(() => api('inbBoard', { days: 120 }));
    if (!r || S.view !== 'inbound') return;
    S.inbB = r; drawInbound();
  }
  function drawInbound() {
    const r = S.inbB, el = $('#inb-board'); if (!r || !el) return;
    const f = S.inbF, q = f.q.toLowerCase(), live = x => x.status !== 'rejected' && x.status !== 'withdrawn';
    const noItem = x => !x.lines.length || x.lines.some(l => !l.code);
    const docs = r.docs.filter(x => (!f.st || (f.st === '품목 미입력' ? live(x) && noItem(x) : inbStOf(x)[0].startsWith(f.st)))
      && (!q || [x.docNo, x.partner, x.title].concat(x.lines.map(l => l.name + ' ' + l.code + ' ' + l.item)).join(' ').toLowerCase().includes(q)));
    const cnt = k => r.docs.filter(x => inbStOf(x)[0].startsWith(k)).length;
    const kpi = `<div class="inb-kpi"><div><small>결재 중</small><b>${cnt('결재 중')}</b></div><div class="k-pri"><small>이카운트 입력 대기</small><b>${cnt('이카운트 입력 대기')}</b></div><div class="k-ok"><small>이카운트 입력 완료</small><b>${cnt('이카운트 입력 완료')}</b></div><div class="k-warn"><small>품목 미입력</small><b>${r.docs.filter(x => live(x) && noItem(x)).length}</b></div></div>`;
    const rows = docs.map(x => {
      const st = inbStOf(x), ls = x.lines.length ? x.lines : [null], n = ls.length;
      const head = `<td rowspan="${n}">${esc(x.inDate)}</td><td rowspan="${n}"><a href="#" data-a="inb-open" data-id="${esc(x.docId)}">${esc(x.docNo)}</a></td><td rowspan="${n}">${esc(x.partner)}</td>`;
      const tail = `<td rowspan="${n}"><span class="inb-chip c-${st[1]}">${esc(st[0])}</span></td><td rowspan="${n}" class="inb-ec">${esc(x.ecount || '')}</td>`;
      return ls.map((l, i) => `<tr${x.status === 'rejected' || x.status === 'withdrawn' ? ' class="inb-off"' : ''}>${i ? '' : head}${l ? `<td>${esc(l.cat)}</td><td>${esc(l.name || l.item)}${!l.code ? ' <span class="inb-chip c-warn">품번 없음</span>' : ''}</td><td class="mono">${esc(l.code)}</td><td class="num">${inbFmt(l.qty)}</td><td>${esc(l.expiry)}</td><td class="mono">${esc(l.po)}</td>` : '<td colspan="6" class="sub">품목 미입력 (최성민·이재명이 문서에서 입력)</td>'}${i ? '' : tail}</tr>`).join('');
    }).join('');
    // 발주 대비: 이카운트 미구매 잔량 - 아직 이카운트에 안 들어간 입고 문서 수량 = 입고 후 예상 잔량
    const open = r.docs.filter(x => live(x) && !/입력 완료/.test(x.ecount));
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const poRows = r.po.filter(p => !q || [p.partner, p.name, p.code, p.no].join(' ').toLowerCase().includes(q)).map(p => {
      const hit = []; open.forEach(x => x.lines.forEach(l => { if (l.code === p.code && l.po === p.no) hit.push({ x, l }); }));
      const inQ = hit.reduce((a, h) => a + inbNum(h.l.qty), 0), rem = inbNum(p.remain), late = p.due && p.due < today;
      return `<tr><td>${esc(p.partner)}</td><td class="mono">${esc(p.no)}</td><td${late ? ' class="inb-late"' : ''}>${esc(p.due)}${late ? ' · 납기 지남' : ''}</td><td>${esc(p.name)}</td><td class="mono">${esc(p.code)}</td><td class="num">${inbFmt(p.qty)}</td><td class="num">${inbFmt(p.remain)}</td>
        <td class="num">${inQ ? `<b>${inQ.toLocaleString('ko-KR')}</b> <small class="sub">${hit.map(h => esc(h.x.docNo.replace(/^.*-(\d+)$/, '$1번'))).join(', ')}</small>` : ''}</td><td class="num${inQ && rem - inQ < 0 ? ' inb-late' : ''}">${inQ ? (rem - inQ).toLocaleString('ko-KR') : ''}</td></tr>`;
    }).join('');
    const loose = []; open.forEach(x => x.lines.forEach(l => { if (l.code && !l.po) loose.push(`${esc(x.docNo)} · ${esc(l.name)} ${inbFmt(l.qty)}`); }));
    el.innerHTML = `${kpi}
      <h4>입고 문서별 품목 <small class="sub">최근 ${r.days}일 + 진행 중 · ${docs.length}건</small></h4>
      <div class="inb-scroll"><table class="mini inb-t"><tr><th>입고일</th><th>문서</th><th>거래처</th><th>카테고리</th><th>품명 (이카운트)</th><th>품번</th><th>수량</th><th>소비기한</th><th>발주</th><th>결재</th><th>이카운트</th></tr>${rows || '<tr><td colspan="11" class="sub">해당하는 입고 문서가 없어요</td></tr>'}</table></div>
      <h4>발주 대비 입고 <small class="sub">이카운트 미구매 잔량 기준${r.at ? ' · 갱신 ' + esc(r.at) : ''}</small></h4>
      <div class="inb-scroll"><table class="mini inb-t"><tr><th>거래처</th><th>발주번호</th><th>납기</th><th>품명</th><th>품번</th><th>발주 수량</th><th>잔량</th><th>이번 입고 (이카운트 전)</th><th>입고 후 잔량</th></tr>${poRows || '<tr><td colspan="9" class="sub">발주 잔량 목록이 없어요 (입고 등록 웹앱에서 보내면 보여요)</td></tr>'}</table></div>
      ${loose.length ? `<p class="hint">발주 연결 없이 들어온 품목 ${loose.length}줄: ${loose.join(' / ')}</p>` : ''}`;
  }
  /** 연관 문서를 오른쪽에 나란히 (PC). 목록은 잠시 접히고 문서 2개가 반반 */
  async function openDoc2(id) {
    document.body.classList.add('doc2-open');
    $('#panel2').innerHTML = '<div class="placeholder"><div class="spin"></div></div>';
    const g = await run(() => api('get', { docId: id }));
    if (!g) return closeDoc2();
    S.doc2 = g; renderDoc2();
  }
  function renderDoc2() { $('#panel2').innerHTML = docHtml(S.doc2, true); inbPhotosMount($('#panel2')); }
  function closeDoc2() { S.doc2 = null; document.body.classList.remove('doc2-open'); const p = $('#panel2'); if (p) p.innerHTML = ''; }
  async function afterAct(g, msg, next) {
    if (!g) return;
    S.doc = g; if (g.doc) docCache[g.doc.docId] = { g, t: Date.now() }; renderDoc(); toast(msg);
    // 모바일: 어디서 열었든 결재하고 나면 다음 결재 문서로 바로 (없으면 다 끝났다고 알림)
    if (next && window.innerWidth < 1100 && !(S.view === 'list' && S.box === 'todo')) {
      const r = await apiRun('list', { box: 'todo', limit: 50 }).catch(() => null);
      if (!r) return;
      S.boot.counts = r.counts; renderBoxes();
      const rest = (r.items || []).filter(x => x.docId !== g.doc.docId);
      if (!rest.length) {
        toast(msg + ' · 결재할 문서를 모두 처리했어요');
        if (S.view === 'dashboard') apiRun('dashboard').then(dd => { if (dd && S.view === 'dashboard') { S.dash = dd; S.dsel = new Set(); drawDash(); } }).catch(() => null);
        else if (S.view === 'list') fetchList();
        return;
      }
      S.box = 'todo'; S.listed = false; S.q = ''; S.formId = '';
      if (S.view === 'list') loadList();
      location.hash = '#/doc/' + rest[0].docId;
      return toast(msg + ' · 다음 문서 (남은 ' + rest.length + '건)');
    }
    if (S.view !== 'list') return;
    await fetchList();
    // 결재했으면 결재 대기함의 다음 문서를 바로 연다
    if (next && S.box === 'todo') { const nx = S.list.find(x => x.docId !== g.doc.docId); if (nx) { location.hash = '#/doc/' + nx.docId; toast(msg + ' · 다음 문서 (남은 ' + S.list.length + '건)'); } }
  }

  // ---------- 대화상자 ----------
  function ask(title, o) {
    o = o || {};
    return new Promise(res => {
      const d = $('#dlg');
      d.onclick = null;
      d.innerHTML = `<form method="dialog" class="dlg"><h3>${esc(title)}</h3>${o.text ? `<p class="sub">${esc(o.text)}</p>` : ''}
        ${o.input === false ? '' : o.line ? `<input class="ask-in" maxlength="40" placeholder="${esc(o.placeholder || '')}" value="${esc(o.value || '')}" autofocus>` : `<textarea rows="3" placeholder="${esc(o.placeholder || '')}">${esc(o.value || '')}</textarea>`}
        ${o.check ? `<label class="ckl"><input type="checkbox" id="ask-ck"> ${esc(o.check)}</label>` : ''}
        <div class="row-btn"><button value="" class="btn" formnovalidate>취소</button><button value="ok" class="btn ${o.bad ? 'bad' : 'pri'}">${esc(o.ok || '확인')}</button></div></form>`;
      d.onclose = () => {
        if (d.returnValue !== 'ok') return res(null);
        const v = o.input === false ? '' : ($('textarea', d) || $('.ask-in', d)).value.trim();
        if (o.required && !v) { toast('내용을 입력해 주세요', true); return res(null); }
        ask.checked = !!($('#ask-ck', d) && $('#ask-ck', d).checked);
        res(v);
      };
      d.returnValue = '';
      d.showModal();
      if (o.input !== false) ($('textarea', d) || $('.ask-in', d)).focus();
    });
  }
  // v0.18.4 출고요청서 내 주소록: 자주 보내는 곳(저장) + 최근 보낸 곳(내가 올린 출고요청서)
  function addrPicker(ri) {
    const a = S.boot.addrs || {}, sv = a.saved || [], rc = a.recent || [];
    if (!sv.length && !rc.length) return '';
    const cut = s => { s = String(s || ''); return s.length > 24 ? s.slice(0, 24) + '…' : s; };
    return `<select class="rcp-pick" data-ri="${ri}" style="max-width:260px" aria-label="주소록에서 불러오기"><option value="">주소록에서 불러오기</option>`
      + (sv.length ? `<optgroup label="★ 자주 보내는 곳">${sv.map((x, i) => `<option value="s${i}">${esc(x.label)}${x.label !== x.rname ? ' · ' + esc(x.rname) : ''} · ${esc(cut(x.addr))}</option>`).join('')}</optgroup>` : '')
      + (rc.length ? `<optgroup label="최근 보낸 곳">${rc.map((x, i) => `<option value="r${i}">${esc(x.rname)} · ${esc(cut(x.addr))}</option>`).join('')}</optgroup>` : '')
      + (sv.length ? '<option value="m">자주 보내는 곳 관리 (이름 바꾸기·지우기)</option>' : '') + '</select>';
  }
  function addrManage() {
    const d = $('#dlg');
    const sv = (S.boot.addrs || {}).saved || [];
    d.innerHTML = `<div class="dlg"><h3>자주 보내는 곳</h3><p class="sub">나만 보이는 주소록이에요. 많이 보낸 곳이 위로 올라와요.</p>
      <div class="plist">${sv.length ? sv.map(x => `<div style="display:flex;gap:6px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)"><div style="flex:1;min-width:0"><b>${esc(x.label)}</b><div class="sub">${esc(x.rname)}${x.phone ? ' · ' + esc(x.phone) : ''}</div><div class="sub">${esc(x.addr)}</div></div><button type="button" class="btn sm" data-ren="${esc(x.addrId)}">이름 바꾸기</button><button type="button" class="btn sm bad" data-del="${esc(x.addrId)}">지우기</button></div>`).join('') : '<div class="empty">저장한 곳이 없어요</div>'}</div>
      <div class="row-btn"><button type="button" class="btn" data-x="1">닫기</button></div></div>`;
    d.onclose = null;
    d.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.x) { d.close(); if (S.cmp) drawFields(); return; }
      const x = sv.find(z => z.addrId === (t.dataset.ren || t.dataset.del)); if (!x) return;
      if (t.dataset.del) { const a = await run(() => api('addrDelete', { addrId: x.addrId }), t); if (a) { S.boot.addrs = a; toast(x.label + ' 을(를) 지웠어요'); addrManage(); } return; }
      d.close();
      const v = await ask('이름 바꾸기', { line: true, value: x.label, placeholder: '예: 강남 사무실', ok: '저장' });
      if (v !== null && v !== x.label) { const a = await run(() => api('addrSave', { addrId: x.addrId, label: v, rname: x.rname, phone: x.phone, addr: x.addr })); if (a) S.boot.addrs = a; }
      addrManage();
    };
    if (!d.open) d.showModal();
  }
  function pickPerson(title, exclude) {
    return new Promise(res => {
      const d = $('#dlg'), ex = exclude || [];
      const people = S.boot.people.filter(p => !ex.includes(p.email));
      d.innerHTML = `<div class="dlg"><h3>${esc(title)}</h3><input id="pq" placeholder="이름 또는 팀 검색" autocomplete="off"><div id="pl" class="plist"></div>
        <div class="row-btn"><button class="btn" data-x="1">닫기</button></div></div>`;
      const draw = q => {
        const list = people.filter(p => !q || (p.name + p.team + p.title + p.company).includes(q));
        const btn = p => `<button type="button" class="pi" data-pe="${esc(p.email)}"><b>${esc(p.name)}</b><span>${esc(p.company)} · ${esc(p.team)} ${esc(p.title)}</span></button>`;
        const fq = q ? [] : (S.boot.frequent || []).map(e => people.find(p => p.email === e)).filter(Boolean);
        $('#pl', d).innerHTML = (fq.length ? '<div class="ph2">자주 쓰는 사람</div>' + fq.map(btn).join('') + '<div class="ph2">전체</div>' : '') + (list.map(btn).join('') || '<div class="empty">찾는 사람이 없습니다</div>');
      };
      draw('');
      $('#pq', d).oninput = e => draw(e.target.value.trim());
      let done = false;
      d.onclick = e => {
        const b = e.target.closest('[data-pe]');
        if (b) { done = true; d.close(); res(b.dataset.pe); }
        else if (e.target.closest('[data-x]')) d.close();
      };
      d.onclose = () => { if (!done) res(null); };
      d.showModal();
      setTimeout(() => $('#pq', d).focus(), 30);
    });
  }

  // ---------- 작성 ----------
  // 작성창(시트)을 열면 브라우저 기록에 한 칸을 넣어, '뒤로 가기'가 페이지 이동 대신 작성창 닫기가 되게 한다
  function openSheet(html) {
    const s = $('#sheet'); s.innerHTML = html; s.classList.add('open'); document.body.classList.add('sheet-open');
    if (!(history.state && history.state.sheet)) history.pushState({ sheet: 1 }, '', location.href);
  }
  /** 작성창에 손댄 내용이 있나 (처음 기본값 그대로면 false) */
  // v0.12.0: 예전엔 _init(데이터|결재선|협조)과 비교값(데이터|결재선)의 모양이 달라 빈 작성창도 늘 '닫을까요?'가 떴음 → 같은 함수로 비교
  const cmpSnap = c => JSON.stringify(c.data) + '|' + JSON.stringify(c.line || []) + '|' + JSON.stringify(c.coop || []) + '|' + JSON.stringify(c.cc || []);
  function cmpDirty() { const c = S.cmp; if (!c || c.docId) return false; return !!(c.title.trim() || c.files.length || cmpSnap(c) !== c._init); }
  function hideSheet() { $('#sheet').classList.remove('open', 'editing', 'shpform', 'wideform', 'expform', 'shpx', 'drfx', 'picker', 'stepper'); document.body.classList.remove('sheet-open'); S.cmp = null; }
  // byUser = X·바탕 클릭으로 직접 닫음 → 넣어 둔 기록 한 칸을 되돌림. 저장·상신 뒤 닫을 때는 기록만 정리(그 뒤 화면 이동과 충돌하지 않게)
  function closeSheet(byUser) { const had = history.state && history.state.sheet; hideSheet(); if (!had) return; if (byUser) history.back(); else history.replaceState(null, '', location.href); }
  window.addEventListener('popstate', async () => {
    if (!document.body.classList.contains('sheet-open') || (history.state && history.state.sheet)) return;
    const d = $('#dlg'); if (d && d.open) d.close();
    if (cmpDirty()) {
      history.pushState({ sheet: 1 }, '', location.href); // 일단 작성창 유지
      const ok = await ask('작성 중인 내용을 닫을까요?', { input: false, ok: '닫기', text: '임시저장하지 않은 내용은 사라집니다.' });
      if (ok === null) return;
      return closeSheet(true);
    }
    hideSheet();
  });
  // v0.12 폰: 서식 고르기는 아래에서 올라오는 짧은 창 (긴 설명 대신 한 줄)
  const FORM_SHORT = { EXP: '비용 지급 요청 · 영수증은 사진으로 바로 첨부', DRF: '사전승인 · 외근·출장 · 추가근무 · 회식 등', SHP: '제품 출고 · PC에서 쓰는 걸 추천해요' };
  const isPhone = () => window.innerWidth <= 760;
  function formPicker() {
    const fs = S.boot.forms.slice().sort((a, b) => isPhone() ? (a.formId === 'SHP') - (b.formId === 'SHP') : 0);
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet">${icon('x')}</button><b>어떤 문서를 쓸까요?</b></div>
      <div class="pb"><div class="forms">${fs.map(f => `<button class="fcard" data-a="pick-form" data-f="${f.formId}"><span class="chip k-${esc(f.kind)}">${esc(f.kind)}</span><b>${esc(f.name)}</b><small class="fg-l">${esc(f.guide || '')}</small><small class="fg-s">${esc(FORM_SHORT[f.formId] || f.guide || '')}</small></button>`).join('')}</div></div>`);
    $('#sheet').classList.add('picker');
  }
  const formOf = id => S.boot.forms.find(f => f.formId === id);
  /** 드롭다운 선택지: 서버 목록(많이 쓴 순) 우선, 없으면 서식에 적힌 options */
  const PAY_METHODS = ['계좌이체(국내)', '해외이체', '카드결제'];
  const OLD_METHODS = { '계좌이체': '계좌이체(국내)', '개인카드(환급)': '계좌이체(국내)', '법인카드': '카드결제' };
  const cardPrefix = c => { c = String(c || '').trim(); if (!c || /^(법인|개인) · /.test(c)) return c; return (/^(강남|인천|라이브)/.test(c) ? '개인 · ' : '법인 · ') + c; };
  const OVS_FIELDS = [['name', '수취인(예금주)', 'Account holder name', 1], ['bank', '수취 은행명', 'Bank name', 1], ['acct', '계좌번호 / IBAN', 'Account no. / IBAN', 1], ['swift', 'SWIFT Code', 'SWIFT / BIC', 1], ['addr', '은행 주소', 'Bank address'], ['aba', 'ABA / Routing (미국)', '미국 은행일 때'], ['inter', '중개은행 · SWIFT', 'Intermediary bank (있을 때)'], ['note', '송금 참고사항', '예: 인보이스 번호 307447']];
  const newPayee = () => ({ payee: '', method: '', wd: '', card: '', account: '', holder: '', cur: '원화', amount: '', evidence: '', reason: '', ovs: {} });
  /** 지급처 입력 도우미: 우리 부서 자주 쓰는 곳을 맨 위에 (부서별 사용 횟수 순), 그다음 전체 */
  function paySug(el) {
    const fd = (formOf(S.cmp.formId).fields || []).find(f => f.type === 'payees') || {};
    const mine = S.boot.options[(fd.list || 'payee') + '@' + ((S.boot.me || {}).teamId || '')] || [], all = S.boot.options[fd.list || 'payee'] || [];
    const q = el.value.trim().toLowerCase(), hit = x => !q || x.toLowerCase().includes(q);
    const a = mine.filter(hit).slice(0, 12), b = all.filter(x => !mine.includes(x) && hit(x)).slice(0, 20);
    let p = el.parentNode.querySelector('.sug');
    if (!a.length && !b.length) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.className = 'sug'; el.parentNode.appendChild(p); }
    const it = (x, i, mineRow) => `<button type="button" class="sug-i${mineRow ? ' mine' : ''}" data-v="${esc(x)}">${mineRow && i < 3 ? icon('star') : ''}<span>${esc(x)}</span></button>`;
    p.innerHTML = (a.length ? `<div class="sug-h">우리 부서 자주 쓰는 곳</div>${a.map((x, i) => it(x, i, true)).join('')}` : '') + (b.length ? `<div class="sug-h">전체</div>${b.map((x, i) => it(x, i, false)).join('')}` : '');
    p.onmousedown = e => { const t = e.target.closest('[data-v]'); if (!t) return; e.preventDefault(); el.value = t.dataset.v; el.dispatchEvent(new Event('input', { bubbles: true })); p.remove(); };
  }
  function paySugKey(el, e) {
    const p = el.parentNode.querySelector('.sug'); if (!p) return;
    const items = [...p.querySelectorAll('.sug-i')]; let k = items.findIndex(x => x.classList.contains('on'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (k >= 0) items[k].classList.remove('on'); k = e.key === 'ArrowDown' ? Math.min(items.length - 1, k + 1) : Math.max(0, k - 1); items[k].classList.add('on'); items[k].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && k >= 0) { e.preventDefault(); el.value = items[k].dataset.v; el.dispatchEvent(new Event('input', { bubbles: true })); p.remove(); }
    else if (e.key === 'Escape') p.remove();
  }
  /** 예전 문서(결제방식이 문서 위에 하나만 있던 때)의 줄에 결제방식 채우기 */
  function fixPayeeRows(data) {
    if (!data || !Array.isArray(data.payees)) return;
    const pm = String(data.payMethod || '');
    data.payees.forEach(r => {
      if (!r.method && !r.payee && !r.amount && !r.account && !r.card && !r.evidence) { if (!r.ovs || typeof r.ovs !== 'object') r.ovs = {}; return; } // v0.14.1 결제방식을 아직 안 고른 새 줄
      if (OLD_METHODS[r.method]) r.method = OLD_METHODS[r.method];
      if (!PAY_METHODS.includes(r.method)) {
        r.method = /개인카드/.test(pm) ? '계좌이체(국내)' : /카드/.test(pm) ? '카드결제' : (/해외|송금|T\/T/.test(pm) || (r.cur && r.cur !== '원화')) ? '해외이체' : '계좌이체(국내)';
        if (r.method === '카드결제' && !r.card) r.card = ((pm.match(/(?:법인카드|카드결제)\s*-\s*(.+)$/) || [])[1] || '').trim();
      }
      if (r.method === '카드결제') r.card = cardPrefix(r.card);
      if (!r.ovs || typeof r.ovs !== 'object') r.ovs = {};
      if (/^계좌이체|해외이체/.test(r.method) && r.wd == null && data.wdAcct) r.wd = data.wdAcct; // v0.14.1 예전 문서의 위 칸 출금계좌
    });
  }
  const comboOpts = fd => {
    const all = (fd.list && S.boot.options[fd.list]) || fd.options || [];
    if (fd.byOrg) { const og = S.boot.options[fd.list + '@' + ((S.boot.me || {}).orgId || '')]; if (og && og.length) return og; } // 사업장별 목록이 있으면 그것만 (예: 라오 = 라브 법인카드)
    if (!fd.byTeam) return all;
    const mine = (S.boot.options[fd.list + '@' + ((S.boot.me || {}).teamId || '')] || []);
    return mine.concat(all.filter(x => !mine.includes(x)));
  };
  const teamOptCount = fd => fd.byTeam ? (S.boot.options[fd.list + '@' + ((S.boot.me || {}).teamId || '')] || []).length : 0;
  function newCmp(formId, from) {
    // v0.17.1 재직증명서: 결재 문서가 아니라 용도·제출처만 적는 신청 창 (제목·발급 부수·첨부·결재선 없음, 인사팀 누구나 발급)
    if (formId === 'CRT' && !from) { certDialog(); return; }
    const f = formOf(formId);
    if (!f) return toast('서식을 찾을 수 없습니다', true);
    const saved = S.boot.lines.find(l => l.formId === formId);
    const defs = {}; (f.fields || []).forEach(fd => { if (fd.def != null) defs[fd.key] = fd.def; if (fd.template) defs[fd.key] = fd.template; if (fd.type === 'payees') defs[fd.key] = [newPayee()]; if (fd.type === 'wdacct') defs[fd.key] = comboOpts(fd)[0] || ''; });
    S.cmp = from || { docId: '', formId, title: '', data: defs, files: [], cc: [], visibility: '', shareWith: [], line: (((formId === 'EXP' || formId === 'DRF') && S.boot.expFixed) || (formId === 'SHP' && S.boot.shipFixed)) ? [] : clone(((S.boot.defaultLines || {})[formId] || []).length ? S.boot.defaultLines[formId] : saved ? saved.steps : (f.defaultLine || [])) };
    S.cmp.other = {};
    if (formId === 'EXP') {
      if (!S.cmp.data.biz && isLao()) S.cmp.data.biz = '라브'; // v0.13.0 라오 = 라브 고정(기타 사업장으로 바꿀 수 있음), 라이브 = 직접 고름
      fixPayeeRows(S.cmp.data);
      if (!Array.isArray(S.cmp.coop)) {
        const cs = []; (S.cmp.line || []).forEach(s => { if (s.label === '협조') (s.approvers || []).forEach(e => cs.push(e)); });
        S.cmp.coop = [...new Set(cs)]; S.cmp.line = (S.cmp.line || []).filter(s => s.label !== '협조');
      }
    }
    if (formId === 'SHP' && S.cmp.data) { const rr = shpRecips(S.cmp.data); if (rr.length) S.cmp.data.recipients = clone(rr); }
    if (!from && saved) S.cmp.cc = clone(saved.cc || []);
    renderCompose();
    // 화면을 그리면서 채워지는 기본값(빈 받는 사람 줄 등)까지 포함해서 '처음 상태'로 기억
    if (S.cmp) S.cmp._init = cmpSnap(S.cmp);
  }
  function renderCompose() {
    const c = S.cmp, f = formOf(c.formId);
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet" aria-label="닫기">${icon('x')}</button><span class="chip k-${esc(f.kind)}">${esc(f.kind)}</span><b>${esc(f.name)}</b>${c.preEdit ? '<small>결재 전 내용 수정 · 문서번호·결재선은 그대로</small>' : c.editing ? '<small>상신된 문서 내용 수정</small>' : c.docId ? '<small>임시저장 문서</small>' : ''}<span class="grow"></span>${c.docId ? '' : '<button class="btn sm" data-a="new">서식 바꾸기</button>'}</div>
      <div class="pb">
        ${c.formId === 'DRF' && !c.docId ? '<button type="button" class="btn sm g-shp" data-a="drf-to-shp">제품 출고 · 샘플 · CS 대체품이면 → 출고요청서로 작성</button>' : ''}
        ${c.formId === 'USR' ? usrCard(null, true) : ''}
        ${f.guide ? `<div class="guide">${esc(c.formId === 'EXP' && S.boot.expFixed ? (S.boot.expFixed.finLast ? '결재선은 ' + (S.boot.expFixed.leader ? '부서장 → ' : '') + '최정우 대표 → 재무(' + (S.boot.expFixed.finance || []).map(e => person(e).name).join('·') + ') 협조 순서로 자동으로 들어가요. 재무는 대표 결재가 끝난 뒤 이체하고, 이체한 날짜로 협조해요.' : '결재선은 재무(' + (S.boot.expFixed.finance || []).map(e => person(e).name).join('·') + ') → ' + (S.boot.expFixed.leader ? '부서장 → ' : '') + '최정우 대표가 자동으로 들어가요.') + ' 필요하면 가운데에 결재자를, 협조가 필요하면 협조란에 추가하세요(' + (coopAfter() ? '협조자는 결재가 다 끝난 뒤 확인만 해요' : '협조자는 대표 결재 전에 함께 승인해요') + '). 발주 건은 사전승인 기안을 참조 문서로 연결하고, 제목은 비우면 자동으로 만들어져요.' : f.guide)}</div>` : ''}
        <div class="cmp-l"><label class="fl${/^(EXP|PAY|DRF|USR)$/.test(c.formId) ? '' : ' req'} shp-hide a-title"><span>제목${c.formId === 'EXP' ? ' <small class="sub">(비우면 "지급처 · 결제분류 · 금액"으로 자동)</small>' : c.formId === 'DRF' ? ' <small class="sub">(비우면 종류별로 자동 · 자유 기안은 직접 입력)</small>' : c.formId === 'PAY' ? ' <small class="sub">(비우면 "[구분] 귀속 월 · 사업장 · 합계"로 자동)</small>' : c.formId === 'USR' ? ' <small class="sub">(비우면 "[미국법인 입금] 인보이스 · USD 합계 · 기한"으로 자동)</small>' : ''}</span><input id="c-title" value="${esc(c.title)}" maxlength="200" placeholder="${c.formId === 'EXP' || c.formId === 'USR' ? '비워 두면 자동으로 만들어져요' : '예: 거래처 / 내용 / 금액'}"></label>
        <div id="c-fields" class="a-fields"></div></div><div class="cmp-r">
        ${c.formId === 'EXP' ? '' : `<section class="blk ${c.preEdit ? '' : 'ed-hide '}shp-hide a-files"><h4>${c.formId === 'EXP' ? '기타 첨부 <small class="sub">지급처 줄의 [첨부]로 올린 파일도 여기 모여요 · 드라이브 링크</small>' : '첨부'}${f.attach === 'required' ? ' (필수)' : /^required_unless/.test(f.attach) ? ' (증빙 필수, 증빙없음은 제외)' : ''}</h4><div id="c-files" class="files"></div>
          <div style="display:flex;gap:8px;margin-top:8px"><label class="btn sm">${icon('clip')} 파일 추가<input type="file" multiple hidden id="c-file"></label>
          <label class="btn sm">사진 촬영<input type="file" accept="image/*" capture="environment" hidden id="c-cam"></label>
          <button type="button" class="btn sm" data-a="link-add">${icon('clip')} 드라이브 링크 추가</button>${myTeamDrive() ? `<a class="btn sm" href="${esc(myTeamDrive())}" target="_blank" rel="noopener">우리 부서 폴더 열기</a>` : ''}</div>
          <p class="sub" style="margin:6px 0 0;font-size:12px">큰 파일은 부서 폴더에 올린 뒤 링크를 붙여 넣으세요. 링크는 드라이브 공유 설정대로 열려요(결재자에게 공유되어 있어야 함).</p></section>`}
        <section class="blk ed-hide shp-only${S.boot.shipFixed ? ' shpx-hide' : ''}"><h4>결재선 (자동${S.boot.shipSeq ? ' · 차례대로' : ' · 순서 없음'})</h4><div class="autoline${S.boot.shipSeq ? ' seq' : ''}">${S.boot.shipSeq ? '<span class="al me"><small>기안</small><b>' + esc(S.boot.me.name) + '</b></span><span class="al-ar">→</span>' : ''}${(S.boot.shipSteps || []).map(st => `<span class="al"><small>${st.approvers.length > 1 ? '동시 · 누구나 먼저' : esc(st.label)}</small><b>${st.approvers.map(e => esc(person(e).name)).join(' · ')}</b></span>`).join(S.boot.shipSeq ? '<span class="al-ar">→</span>' : '')}</div><p class="sub" style="margin:6px 0 0;font-size:12px">${S.boot.shipSeq ? '자동으로 지정돼요. 부서장이 승인하면 이재명·최정우 대표에게 동시에 알림이 가고, 두 사람은 순서 없이 누구나 먼저 결재할 수 있어요(모두 승인하면 완료). 기안자가 부서장이면 부서장 단계는 생략돼요.' : '자동으로 지정돼요. 순서 없이 누구든 먼저 결재할 수 있고, 누구나 전결도 할 수 있어요. (전결이 없으면 협조 포함 전원 승인)'}</p></section>
        <section class="blk ed-hide ${c.formId === 'SHP' && S.boot.shipFixed ? '' : 'shp-hide '}a-line"><h4><span class="stepn">1</span>결재선 확인 <em class="opt">자동 · 필요할 때만 추가</em>${c.formId === 'SHP' && S.boot.shipFixed ? ' <small class="sub">부서장 → 추가 결재자 → 이재명·최정우(동시)</small>' : ''}${c.formId === 'USR' ? ' <small class="sub">부서장 → 최정우 대표 → 재무 입금 확인 (자동 · 가운데 결재자만 추가)</small>' : ''}${c.formId === 'EXP' ? (S.boot.expFixed ? ' <small class="sub">순서대로 결재 · 중간에 결재자를 추가할 수 있어요</small>' : ' <small class="sub">기본: 재무 협조 → 부서장 → 최정우 대표 · 누구나 바꿀 수 있어요</small>') : ''}</h4>
          <div class="lr"${((c.formId === 'EXP' || c.formId === 'DRF') && S.boot.expFixed) || (c.formId === 'SHP' && S.boot.shipFixed) ? ' style="display:none"' : ''}><select id="c-lines"><option value="">내 결재선 불러오기</option>${S.boot.lines.map(l => `<option value="${esc(l.lineId)}">${esc(l.name)}${l.shared ? ' · 공용' + (l.mine ? '' : ' (' + esc(l.ownerName) + ')') : ''}</option>`).join('')}${((S.boot.defaultLines || {})[c.formId] || []).length || (f.defaultLine || []).length ? '<option value="_default">↺ 기본 결재선으로 되돌리기</option>' : ''}</select>
            <button class="btn sm" data-a="line-save">이 결재선 저장</button></div>
          <div id="c-line"></div></section>
        ${(c.formId === 'EXP' || c.formId === 'DRF') && S.boot.expFixed ? '<section class="blk ed-hide shp-hide a-coop"><h4>협조 <em class="opt">선택</em> <small class="sub">' + coopTip() + '</small></h4><div class="chips" id="c-coop"></div></section>' : ''}
        <section class="blk ed-hide a-cc"><h4>참조자 <em class="opt">선택</em></h4><div class="chips" id="c-cc"></div></section>
        ${S.boot.canShare && c.formId !== 'PAY' ? '<section class="blk ed-hide a-share"><h4>공개 범위·공유</h4><div class="chips" id="c-share"></div></section>' : c.formId === 'PAY' ? '<section class="blk ed-hide a-share"><h4>공개 범위</h4><p class="sub" style="margin:0">비공개 고정 · 결재선·참조자와 재무·인사·대표만 봐요</p></section>' : ''}
      </div></div>
      <div id="c-check" class="cchk"></div>
      <div class="pa">${c.editing ? '<button class="btn" data-a="close-sheet">취소</button><button class="btn pri" data-a="c-edit-save">수정 저장</button>' : '<button class="btn" data-a="c-save">임시저장</button><button class="btn pri" data-a="c-submit">상신</button>'}</div>`);
    $('#sheet').classList.toggle('editing', !!c.editing);
    $('#sheet').classList.remove('picker');
    $('#c-title').oninput = e => { c.title = e.target.value; };
    $('#sheet').classList.toggle('shpform', c.formId === 'SHP');
    $('#sheet').classList.toggle('wideform', c.formId !== 'SHP');
    $('#sheet').classList.toggle('expform', c.formId === 'EXP' || (c.formId === 'DRF' && !!S.boot.expFixed) || (c.formId === 'SHP' && !!S.boot.shipFixed));
    $('#sheet').classList.toggle('shpx', c.formId === 'SHP' && !!S.boot.shipFixed);
    $('#sheet').classList.toggle('drfx', c.formId === 'DRF' && !!S.boot.expFixed);
    $('#c-lines').onchange = e => {
      const v = e.target.value; if (!v) return;
      const l = v === '_default' ? { steps: ((S.boot.defaultLines || {})[c.formId] || []).length ? S.boot.defaultLines[c.formId] : f.defaultLine, cc: [] } : S.boot.lines.find(x => x.lineId === v);
      c.line = clone(l.steps || []); if (l.cc && l.cc.length) c.cc = clone(l.cc);
      drawLine(); drawCc(); e.target.value = '';
    };
    const onFiles = e => { addFiles(Array.from(e.target.files)); e.target.value = ''; };
    if ($('#c-file')) { $('#c-file').onchange = onFiles; $('#c-cam').onchange = onFiles; }
    drawFields(); drawFiles(); drawLine(); drawCc(); drawCmpShare(); drawChecklist();
    stepTag();
  }
  /**
   * v0.12 폰 작성 화면 = 한 화면에 한 단계 (지출결의서·기안서). PC·태블릿은 예전처럼 한 장.
   * 칸마다 data-st(단계 번호)를 붙이고 지금 단계가 아닌 것은 숨긴다. 입력값은 그대로 남아 있어 앞뒤로 자유롭게 오갈 수 있다.
   */
  const STEPPER = { EXP: ['기본 정보', '지급처', '내용', '결재선·상신'], DRF: ['기본 정보', '내용·첨부', '결재선·상신'] };
  function stepTag() {
    const c = S.cmp, sh = $('#sheet'); if (!c || !sh || !sh.classList.contains('open')) return;
    const names = STEPPER[c.formId], on = !!names && isPhone() && !c.editing;
    const pa = $('#sheet > .pa'), sb = pa && $('[data-a=c-submit]', pa);
    sh.classList.toggle('stepper', on);
    if (!on) {
      $$('#sheet .st-hide').forEach(e => e.classList.remove('st-hide'));
      const n = $('#c-steps'); if (n) n.remove();
      if (pa) $$('.st-b', pa).forEach(b => b.remove());
      if (sb) sb.style.display = '';
      return;
    }
    const last = names.length; c.step = Math.min(Math.max(c.step || 1, 1), last);
    const tag = (el, n) => { if (el && !el.dataset.st) el.dataset.st = n; };
    tag($('#sheet .pb > .guide'), 1);
    if (c.formId === 'EXP') {
      const map = { 2: 1, 3: 2, 4: 3, 5: 3 }; let cur = 1;
      $$('#c-fields > *').forEach(el => { if (el.dataset.step) cur = map[el.dataset.step] || cur; tag(el, cur); });
      tag($('#sheet .a-title'), last);
    } else {
      tag($('#sheet .a-title'), 1); tag($('#sheet .a-files'), 2);
      $$('#c-fields > *').forEach(el => tag(el, el.matches('[data-k=body]') || el.querySelector('[data-k=body]') ? 2 : 1));
    }
    $$('#sheet .cmp-r > section').forEach(el => tag(el, last));
    $$('#sheet [data-st]').forEach(el => el.classList.toggle('st-hide', +el.dataset.st !== c.step));
    const ck = $('#c-check'); if (ck) ck.classList.toggle('st-hide', c.step !== last);
    const gd = $('#sheet .pb > .guide'); if (gd && !gd.onclick) gd.onclick = () => gd.classList.toggle('open');
    // 위쪽 단계 표시: 빈 필수 칸이 남은 단계는 주황 점
    const miss = {}, has = {};
    cmpChecks().forEach(x => { if (!x.sel) return; const e = $(x.sel), s = e && e.closest('[data-st]'); const n = s ? +s.dataset.st : last; has[n] = 1; if (!x.ok) miss[n] = (miss[n] || 0) + 1; });
    let nav = $('#c-steps');
    if (!nav) { nav = document.createElement('div'); nav.id = 'c-steps'; nav.className = 'stepnav'; $('#sheet > .ph').after(nav); }
    nav.innerHTML = names.map((n, i) => { const k = i + 1, ok = k < c.step && has[k] && !miss[k]; return `<button type="button" class="sn${k === c.step ? ' on' : ''}${ok ? ' done' : ''}${miss[k] && k !== c.step ? ' miss' : ''}" data-a="st-go" data-n="${k}"><span>${ok ? '✓' : k}</span>${esc(n)}</button>`; }).join('<i></i>');
    if (pa) {
      if (!$('[data-a=st-prev]', pa)) { pa.insertAdjacentHTML('afterbegin', '<button type="button" class="btn st-b" data-a="st-prev">‹ 이전</button>'); pa.insertAdjacentHTML('beforeend', '<button type="button" class="btn pri st-b" data-a="st-next"></button>'); }
      const pv = $('[data-a=st-prev]', pa), nx = $('[data-a=st-next]', pa);
      pv.style.display = c.step > 1 ? '' : 'none';
      nx.style.display = c.step < last ? '' : 'none'; nx.textContent = c.step < last ? '다음: ' + names[c.step] + ' ›' : '';
      if (sb) sb.style.display = c.step === last ? '' : 'none';
    }
  }
  function stepGo(n) { if (!S.cmp) return; S.cmp.step = n; stepTag(); const pb = $('#sheet .pb'); if (pb) pb.scrollTop = 0; }
  window.addEventListener('resize', () => { if (S.cmp) stepTag(); });
  /** 작성 화면 단계 머리말 (어디부터 채우면 되는지 한눈에) */
  const STEP_HEADS = {
    EXP: { category: [2, '기본 정보', '결제 사업장 · 구분 · 결제분류 · 지급 요청일'], payees: [3, '지급처 · 결제', '줄마다 ① 결제방식 → ② 출금계좌 또는 카드 → ③ 지급처 · 금액 · 증빙 · 첨부'], body: [4, '내용', '■ 사용 내용 줄 뒤나 아래 줄에 무엇을 · 왜를 적어 주세요 (목록으로 적어도 돼요)'], refs: [5, '참조 문서', '선택 · 발주 사전승인 기안 등'] },
    SHP: { category: [2, '출고 정보', '출고 목적 · 구분 상세'], recipients: [3, '받는 사람 · 제품', '사람마다 이름·연락처·주소 → 제품·수량'], note: [4, '배송 · 메모', '발송 방법 · 출고 희망일'] }
  };
  const stepHead = (fid, key) => { const h = (STEP_HEADS[fid] || {})[key]; return h ? `<div class="stephd full" data-step="${h[0]}"><span class="stepn">${h[0]}</span><b>${esc(h[1])}</b><small>${esc(h[2])}</small></div>` : ''; };
  /** v0.13.0 결제 사업장 (사용자 확정 2026-12-06): 지출결의서 문서마다 하나. 마이라이브 '사업장' 12곳 + 라이스(계좌만 있음).
   *  라오 소속 = 라브 고정, '기타 사업장'을 누르면 다른 사업장 선택(라브 비용을 다른 사업장에서 내는 경우). 라이브 소속 = 라브·강남점·인천점 버튼 + 그 외 드롭다운(필수).
   *  출금계좌 = 계좌 이름 앞부분으로 사업장 판별, 카드 = 사업장별 목록(마이라이브 2년 사용 많은 순). 카드 값은 예전과 같은 '법인 · …'(라브) / '개인 · …'(그 외) */
  const BIZ = [
    { id: '라브', acct: /^라브/, cards: ['하나 9651', '하나 5850', '하나 3133', '신한 6556', '롯데 1411 (강남점)', '롯데 1126 (인천점)', '하나 2111', '하나 4150 (김포물류)', '기업 2960', '하나 3758'] },
    { id: '강남점', acct: /^강남(?!리스)/, cards: ['강남 하나 3485', '강남 6628', '강남 국민 5363', '강남 신한 6295', '강남 8348', '강남 0036', '강남 2611', '강남 신한프리미엄 4658', '강남 롯데 1222'] },
    { id: '인천점', acct: /^인천(?!리스|기공)/, cards: ['인천 0752', '인천 9499', '인천 8895', '인천 4902', '인천 0025', '인천 9424', '인천 6112', '인천 4942'] },
    { id: '강남기공소', acct: /^기공소/, cards: ['강남기공소 9519', '강남기공소 신한 4490', '강남기공소 9851'] },
    { id: '인천기공소', acct: /^인천기공/, cards: ['인천기공소 1673', '인천기공소 3934', '인천기공소 3926'] },
    { id: '강남리스', acct: /^강남리스/, cards: ['강남리스 기업 6921'] },
    { id: '인천리스', acct: /^인천리스/, cards: ['인천리스 2962'] },
    { id: '라이드', acct: /^라이드/, cards: ['라이드 9724'] },
    { id: '라이브팰리스', acct: /^라팰/, cards: [] },
    { id: '라이유', acct: /^라이유/, cards: ['라이유 1298', '라이유 9506'] },
    { id: '라라리스', acct: /^라라리스/, cards: [] },
    { id: '라이브바이오', acct: /^라이브바이오/, cards: [] },
    { id: '라이스', acct: /^라이스/, cards: [] }
  ];
  const BIZ_MAIN = ['라브', '강남점', '인천점'];
  // v0.15 결제수단 시트(관리자 모드 > 사업장 결제수단)에서 읽은 값. 계좌·카드 각각 하나라도 있으면 그쪽을 씀
  const BIZ0 = BIZ.map(b => ({ id: b.id, cards: b.cards.slice() })); // 시트 만들 때 미리 채울 예전 고정 목록
  const PM = () => (S.boot && S.boot.payMaster) || null;
  const pmAccts = () => { const p = PM(); return p && (p.accounts || []).length ? p.accounts : null; };
  const pmCards = () => { const p = PM(); return p && (p.cards || []).length ? p.cards : null; };
  let pmSynced = null;
  function syncBizPM() {
    const p = PM(); if (p === pmSynced) return; pmSynced = p;
    const pc = pmCards(), pa = pmAccts();
    BIZ.forEach(b => { const o = BIZ0.find(x => x.id === b.id); b.cards = pc ? pc.filter(k => k.biz === b.id).map(k => k.label) : (o ? o.cards.slice() : b.cards); });
    [...(pc || []), ...(pa || [])].forEach(x => { if (!BIZ.some(b => b.id === x.biz)) BIZ.push({ id: x.biz, acct: /^\uFFFF/, cards: pc ? pc.filter(k => k.biz === x.biz).map(k => k.label) : [] }); });
  }
  const isLao = () => (((S.boot || {}).me || {}).orgId || '') !== 'LIVE';
  const bizCls = id => id === '라브' ? 'bz-lab' : /^강남/.test(id) ? 'bz-gn' : /^인천/.test(id) ? 'bz-ic' : 'bz-etc';
  const bizBadge = id => id ? `<span class="bz ${bizCls(id)}">${esc(id)}</span>` : '';
  const cardVal = (b, c) => { const pc = pmCards(), k = pc && pc.find(x => x.biz === b.id && x.label === c); return k ? k.value : (b.id === '라브' ? '법인 · ' : '개인 · ') + c; };
  const acctBiz = a => { const s = String(a || '').trim(), pa = pmAccts(), x = pa && pa.find(y => y.label === s); if (x) return x.biz; const b = BIZ.find(y => y.acct.test(s)); return b ? b.id : ''; };
  const wdList = () => { const pa = pmAccts(); return pa ? pa.map(x => x.label) : (S.boot.options.wdAcct || []); };
  const bizAccts = id => wdList().filter(a => acctBiz(a) === id);
  function cardBiz(v) {
    syncBizPM();
    const s = String(v || ''); if (!s) return '';
    const b = BIZ.find(x => x.cards.some(c => cardVal(x, c) === s)); if (b) return b.id;
    if (/^법인 · /.test(s)) return '라브';
    const m = s.replace(/^개인 · /, ''), k = BIZ.filter(x => x.id !== '라브').sort((p, q) => q.id.length - p.id.length).find(x => m.startsWith(x.id) || m.startsWith(x.id.replace(/점$/, '')));
    return k ? k.id : '';
  }
  /** 사업장을 바꾸면 출금계좌를 그 사업장 1순위로, 다른 사업장 카드는 비움(다시 고르게) */
  function setBiz(id) {
    const c = S.cmp; if (!c) return;
    c.data.biz = id || ''; c.bizOpen = false;
    if (id) {
      if (acctBiz(c.data.wdAcct) !== id) c.data.wdAcct = bizAccts(id)[0] || '';
      (c.data.payees || []).forEach(r => { r.wdAll = false; r.cardAll = false; if (/^계좌이체|해외이체/.test(r.method) && r.wd && acctBiz(r.wd) !== id) r.wd = bizAccts(id)[0] || ''; });
      (c.data.payees || []).forEach(r => { if (r.method === '카드결제' && r.card && cardBiz(r.card) !== id) r.card = ''; });
    }
    drawFields();
  }
  function bizField() {
    syncBizPM();
    const c = S.cmp, cur = c.data.biz || '';
    const opt = list => list.map(x => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''}>${esc(x.id)}</option>`).join('');
    let row;
    if (isLao()) {
      const away = !!cur && cur !== '라브', open = away || c.bizOpen;
      row = `<span class="bz-pill bz-lab${away ? '' : ' on'}">${icon('lock')}라브 <small>주식회사 라브 · 고정</small></span>`
        + (open ? `<select id="c-biz-sel" class="${away ? 'on' : ''}"><option value="">기타 사업장 선택 ▾</option>${opt(BIZ.filter(x => x.id !== '라브'))}</select>${away ? '<button type="button" class="btn sm" data-a="biz-set" data-v="라브">라브로 되돌리기</button>' : ''}`
          : '<button type="button" class="btn sm bz-more" data-a="biz-open">기타 사업장 ▾</button>')
        + `<small class="sub bz-tip">${away ? `라브 비용을 <b>${esc(cur)}</b>에서 내는 경우예요 · 출금계좌·카드가 ${esc(cur)} 것으로 먼저 보여요` : '라브 비용인데 다른 사업장에서 나가는 경우(관리를 같이 할 때)만 바꾸세요'}</small>`;
    } else {
      const etc = BIZ.filter(x => !BIZ_MAIN.includes(x.id)), inEtc = etc.some(x => x.id === cur);
      row = BIZ_MAIN.map(id => `<button type="button" class="bz-pill ${bizCls(id)}${id === cur ? ' on' : ''}" data-a="biz-set" data-v="${esc(id)}">${esc(id)}</button>`).join('')
        + `<select id="c-biz-sel" class="${inEtc ? 'on' : ''}"><option value="">그 외 사업장 ▾</option>${opt(etc)}</select>`
        + `<small class="sub bz-tip">${cur ? `출금계좌·카드가 <b>${esc(cur)}</b> 것으로 먼저 보여요` : '이 문서의 돈이 어느 사업장에서 나가는지 골라 주세요'}</small>`;
    }
    return `<div class="fl full req bz-f"><span>결제 사업장</span><div class="bz-row">${row}</div></div>`;
  }
  // 서식 필수 칸 검사 (v0.37 R-014). '■ 사용 내용 (무엇을 · 왜):' 줄의 ':' 뒤 + 다음 서식 머리줄(■ 관련 링크…) 전까지 아래 줄 전부를 그 칸 내용으로 본다.
  // 줄 바꿔 '- 고객: …' 목록으로 적어도 통과. 서식 위에 따로 적은 글도 인정. 머리줄을 지웠으면 안내 문구를 뺀 글이 있으면 통과. 서버(Engine.gs tplFilled_)와 같은 규칙.
  function tplFilled(v, key, tpl) {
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
  } // tplFilled end
  /** 상신 전 체크리스트: 필수 칸이 채워졌는지 한눈에, 누르면 그 칸으로 이동 */
  function cmpChecks() {
    const c = S.cmp; if (!c) return [];
    const d = c.data || {}, out = [], has = v => v != null && String(v).trim() !== '';
    const add = (label, ok, sel) => out.push({ label, ok: !!ok, sel });
    if (c.formId === 'EXP') {
      add('결제 사업장', has(d.biz), '.bz-f .bz-row');
      add('결제분류', has(d.acct), '[data-k=acct]');
      add('지급 요청일', has(d.payDate), '[data-k=payDate]');
      const rows = d.payees || [];
      rows.forEach((r, i) => {
        const n = rows.length > 1 ? ' ' + (i + 1) : '', miss = [];
        if (!has(r.method)) miss.push('method');
        if (/^계좌이체|해외이체/.test(r.method) && (S.boot.options.wdAcct || []).length && !has(r.wd)) miss.push('wd');
        if (r.method === '카드결제' && !has(r.card)) miss.push('card');
        if (!has(r.payee)) miss.push('payee'); if (!(Number(String(r.amount || '').replace(/[^\d.]/g, '')) > 0)) miss.push('amount'); if (!has(r.evidence)) miss.push('evidence');
        if (r.method === '해외이체') ['name', 'bank', 'acct', 'swift'].forEach(k => { if (!has((r.ovs || {})[k])) miss.push('ovs-' + k); });
        if (r.evidence === '증빙없음' && !has(r.reason)) miss.push('reason');
        const first = miss[0];
        add('지급처' + n + (miss.length ? ' (' + miss.length + '칸 남음)' : ''), !miss.length, first ? `[data-pi="${i}"] ${/^ovs-/.test(first) ? '[data-ok=' + first.slice(4) + ']' : '[data-pk=' + first + ']'}` : '');
        const needFile = r.evidence && r.evidence !== '증빙없음', hasF = c.files.some(x => x.row === i && (x.fileId || x.url));
        if (needFile) add('증빙 첨부' + n + (r.later && !hasF ? ' (후발행)' : ''), hasF || r.later, `[data-pi="${i}"] .py-att`); // v0.29 후발행 = 나중에 첨부
      });
      const bfd = ((formOf('EXP') || {}).fields || []).find(f => f.key === 'body') || {};
      (bfd.templateReq || ['사용 내용']).forEach(key => { // v0.37 R-014: 줄 바꿔 아래에 적어도 인정, 비었으면 이유 표시
        const tf = tplFilled(d.body, key, bfd.template);
        out.push({ label: key + (tf.ok ? '' : tf.found ? ' (■ ' + key + ' 줄 뒤나 아래 줄에 적어 주세요)' : ' (무엇을 · 왜를 적어 주세요)'), ok: !!tf.ok, sel: '[data-k=body]', caret: tf.ok ? -1 : tf.caret });
      });
    } else if (c.formId === 'SHP') {
      add('출고 목적', has(d.category), '[data-k=category]');
      (d.recipients || []).forEach((r, i) => {
        const n = (d.recipients || []).length > 1 ? ' ' + (i + 1) : '';
        add('받는 사람' + n, has(r.rname) && has(r.phone) && has(r.addr), `.rcp[data-ri="${i}"] [data-rp=${!has(r.rname) ? 'rname' : !has(r.phone) ? 'phone' : 'addr'}]`);
        add('제품' + n, (r.items || []).some(it => has(it.name)), `.rcp[data-ri="${i}"] [data-ip=name]`);
        if (isBulkCat(d) && intQ(r.boxes) > 1) { const be = boxErr(r); add('송장 ' + intQ(r.boxes) + '개 나누기' + n + (be ? ' (' + be + ')' : ''), !be, `.rcp-bx[data-ri="${i}"]`); } // v0.42
      });
      add('출고 희망일', has(d.shipDate), '[data-k=shipDate]');
    } else {
      const f = formOf(c.formId); if (!f) return [];
      (f.fields || []).filter(fd => visible(fd, d) && fReq(fd, d)).forEach(fd => {
        const v = d[fd.key], okv = Array.isArray(v) ? v.some(r => r && Object.values(r).some(x => has(x))) : has(v);
        add(fLabel(fd, d).replace(/\s*\(.*\)$/, ''), okv, fd.display === 'chips' ? `[data-chip=${fd.key}]` : `[data-k=${fd.key}]`);
      });
      if (c.formId === 'DRF' && d.category === '자유 기안') add('제목', has(c.title), '#c-title');
      if (c.formId === 'PAY') (d.payRows || []).forEach((r, i) => { if (Object.values(r || {}).some(x => has(x)) && !(has(r.biz) && has(r.kind) && Number(String(r.amount || '').replace(/[^\d]/g, '')) > 0)) add('지급 내역 ' + (i + 1) + '줄 (사업장·구분·금액)', false, `[data-k=payRows][data-i="${i}"]`); });
    }
    return out;
  }
  let chkTimer = 0;
  function drawChecklist() {
    const box = $('#c-check'); if (!box || !S.cmp) return;
    const list = cmpChecks();
    if (!list.length) { box.innerHTML = ''; return; }
    const left = list.filter(x => !x.ok).length;
    box.innerHTML = `<div class="cchk-h">${left ? `<b>남은 항목 ${left}개</b> <small>눌러서 바로 채우세요</small>` : '<b class="ok">모두 채웠어요 · ' + (S.cmp && S.cmp.editing ? '수정 저장할 수 있어요' : '상신할 수 있어요') + '</b>'}</div>
      <div class="cchk-l">${list.map((x, i) => `<button type="button" class="ck-i ${x.ok ? 'ok' : 'no'}" data-a="ck-go" data-i="${i}">${x.ok ? icon('check') : '<span class="dot"></span>'}${esc(x.label)}</button>`).join('')}</div>`;
    box._list = list;
    const sb = $('[data-a=c-submit]'); if (sb) sb.textContent = left ? '상신 (남은 항목 ' + left + ')' : '상신';
    stepTag();
    // 비어 있는 필수 칸 표시
    $$('#sheet .need').forEach(e => e.classList.remove('need'));
    list.filter(x => !x.ok && x.sel).forEach(x => { const e = $(x.sel); if (e) e.classList.add('need'); });
  }
  document.addEventListener('input', e => { if (S.cmp && e.target.closest && e.target.closest('#sheet')) { clearTimeout(chkTimer); chkTimer = setTimeout(drawChecklist, 120); } });
  document.addEventListener('change', e => { if (S.cmp && e.target.closest && e.target.closest('#sheet')) { clearTimeout(chkTimer); chkTimer = setTimeout(drawChecklist, 150); } });
  document.addEventListener('submit', e => {
    if (e.target && e.target.id === 'dsearch') {
      e.preventDefault(); const f = new FormData(e.target);
      resetF(); S.q = String(f.get('q') || '').trim(); S.who = String(f.get('who') || '').trim(); applyPeriod(String(f.get('per') || ''));
      S.ft = String(f.get('ft') || ''); const tm = S.boot.teams.find(t => t.teamId === S.ft); S.fo = tm ? tm.orgId : ''; S.fb = String(f.get('fb') || '');
      S.keepF = true; S.listed = false; if (location.hash === '#/box/all') { S.box = 'all'; S.keepF = false; loadList(); } else location.hash = '#/box/all';
    }
  });
  function drawFields() {
    setTimeout(drawChecklist, 30);
    const c = S.cmp, f = formOf(c.formId), box = $('#c-fields');
    const hasType = (f.fields || []).some(fd => fd.key === 'expType');
    const guideLast = c.formId === 'EXP';
    const hasXfer = (c.data.payees || []).some(r => !r.method || r.method === '계좌이체(국내)' || r.method === '계좌이체' || r.method === '해외이체');
    box.innerHTML = (hasType || guideLast ? '' : '<div id="c-guide" class="full"></div>') + (f.fields || []).filter(fd => visible(fd, c.data) && fd.type !== 'wdacct')
      .map(fd => stepHead(c.formId, fd.key) + (c.formId === 'EXP' && fd.key === 'category' ? bizField() : '') + fieldInput(fd, c.data[fd.key]) + (fd.key === 'payRows' ? '<div id="pay-tot" class="full paytot"></div>' : '') + (fd.key === 'expType' ? '<div id="c-guide" class="full"></div>' : '')).join('') + (guideLast ? '<div id="c-guide" class="full"></div>' : '');
    $$('[data-chip]', box).forEach(b => { b.onclick = () => { const pv = c.data[b.dataset.chip]; c.data[b.dataset.chip] = b.dataset.v; chipHook(c, f, b.dataset.chip, pv); drawFields(); if (b.dataset.chip === 'category') drawCc(); }; });
    $$('[data-qc]', box).forEach(b => { b.onclick = () => { c.other = c.other || {}; c.other[b.dataset.qc] = false; c.data[b.dataset.qc] = b.dataset.v; drawFields(); }; });
    $$('[data-qmore]', box).forEach(b => { b.onclick = () => { S.cmp.qmore = !S.cmp.qmore; drawFields(); }; });
    const bsel = $('#c-biz-sel', box); if (bsel) bsel.onchange = () => setBiz(bsel.value || (isLao() ? '라브' : ''));
    $$('[data-pk]', box).forEach(el => {
      const row = () => c.data.payees[+el.closest('[data-pi]').dataset.pi];
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const r = row();
        if (/^__(all|own)c?$/.test(el.value)) { if (el.dataset.pk === 'wd') r.wdAll = el.value === '__all'; else r.cardAll = el.value === '__allc'; drawFields(); return; }
        r[el.dataset.pk] = el.dataset.pk === 'amount' ? el.value.replace(/[^\d.]/g, '') : el.value;
        if (el.dataset.pk === 'method' && /^계좌이체|해외이체/.test(r.method) && !r.wd) { const pi = +el.closest('[data-pi]').dataset.pi, prev = (c.data.payees || []).slice(0, pi).reverse().find(x => x.wd); r.wd = prev ? prev.wd : (c.data.biz ? bizAccts(c.data.biz)[0] || '' : (c.data.wdAcct || '')); }
        if (el.dataset.pk === 'method') { if (r.method === '계좌이체(국내)') r.cur = '원화'; else if (r.method === '해외이체' && (!r.cur || r.cur === '원화')) r.cur = 'USD'; if (r.method !== '카드결제') r.card = ''; }
        if (el.tagName === 'SELECT') drawFields();
      });
      if (el.dataset.pk === 'amount') el.addEventListener('blur', () => drawFields());
    });
    // v0.22.1 내용 칸은 글 길이만큼 자동으로 늘어나 한눈에 보이게 (작성·결재 전 수정 공통)
    $$('textarea', box).forEach(el => { const fit = () => { el.style.height = 'auto'; el.style.height = Math.max(el.scrollHeight + 2, S.cmp && S.cmp.editing ? 160 : 84) + 'px'; }; el.addEventListener('input', fit); el.addEventListener('focus', fit); requestAnimationFrame(fit); });
    $$('.date-w input[type=date]', box).forEach(el => { el.addEventListener('click', () => { try { el.showPicker(); } catch (e) { /* 무시 */ } }); });
    $$('[data-sug=payee]', box).forEach(el => { el.addEventListener('focus', () => paySug(el)); el.addEventListener('input', () => paySug(el)); el.addEventListener('blur', () => setTimeout(() => { const p = el.parentNode.querySelector('.sug'); if (p) p.remove(); }, 160)); el.addEventListener('keydown', e => paySugKey(el, e)); });
    $$('[data-ok]', box).forEach(el => { el.addEventListener('input', () => { const r = c.data.payees[+el.closest('[data-pi]').dataset.pi]; (r.ovs = r.ovs || {})[el.dataset.ok] = el.value; }); });
    $$('[data-pf]', box).forEach(el => { el.onchange = e => { addFiles(Array.from(e.target.files), +el.dataset.pf); e.target.value = ''; }; });
    $$('[data-k]', box).forEach(el => {
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const fd = f.fields.find(x => x.key === el.dataset.k);
        if (el.dataset.i != null) { c.data[fd.key][+el.dataset.i][el.dataset.c] = el.dataset.tmoney ? el.value.replace(/[^\d]/g, '') : el.value; if (fd.key === 'payRows') drawPayTotal(); if (fd.key === 'lines' && c.formId === 'USR') usrTot(); return; }
        if (el.dataset.combo) {
          c.other = c.other || {};
          if (el.value === '__other') { c.other[fd.key] = true; c.data[fd.key] = ''; drawFields(); const ci = $(`[data-combo-in][data-k="${fd.key}"]`); if (ci) ci.focus(); return; }
          c.other[fd.key] = false; c.data[fd.key] = el.value; drawFields(); return;
        }
        c.data[fd.key] = el.value;
        if (fd.key === 'expType') {
          c.checks = {};
          const g = guideFor(c.formId, el.value);
          if (g && g.evidence && !c.data.evidence) c.data.evidence = g.evidence;
          drawFields(); return;
        }
        if (fd.key === 'category' && f.fields.some(x => x.phBy)) drawFields();
        if (fd.key === f.amountField) drawCalc();
        if (f.fields.some(x => x.showIf && x.showIf.field === fd.key)) drawFields();
        if (fd.key === 'category') drawCc(); // 외근·출장·특근 = 인사팀 참조 필수
      });
      if (el.dataset.tmoney) el.addEventListener('blur', () => { const n = Number(el.value.replace(/[^\d]/g, '')); if (el.value) el.value = n.toLocaleString('ko-KR'); });
      if (el.dataset.money) el.addEventListener('blur', () => { const n = Number(String(el.value).replace(/[^\d.-]/g, '')); if (el.value && !isNaN(n)) el.value = n.toLocaleString('ko-KR'); });
    });
    $$('[data-rp]', box).forEach(el => { el.oninput = () => { S.cmp.data.recipients[+el.closest('.rcp').dataset.ri][el.dataset.rp] = el.value; }; });
    // v0.18.4 내 주소록에서 고르면 이름·연락처·주소를 채운다
    $$('.rcp-pick', box).forEach(el => { el.onchange = () => { const v = el.value, ri = +el.dataset.ri; el.value = ''; if (!v) return; if (v === 'm') return addrManage(); const a = S.boot.addrs || {}, x = v[0] === 's' ? (a.saved || [])[+v.slice(1)] : (a.recent || [])[+v.slice(1)]; if (!x) return; Object.assign(S.cmp.data.recipients[ri], { rname: x.rname, phone: x.phone, addr: x.addr }); drawFields(); toast((x.label || x.rname) + ' 주소를 넣었어요'); }; });
    $$('[data-ip]', box).forEach(el => { el.oninput = el.onchange = () => { const ri = +el.closest('.rcp').dataset.ri, r = S.cmp.data.recipients[ri]; r.items[+el.closest('.rcp-it').dataset.ii][el.dataset.ip] = el.value; const sig = JSON.stringify((r.items || []).map(i => [i.name, i.qty])); if (isBulkCat(S.cmp.data) && intQ(r.boxes) > 1 && r._sig !== sig) { r._sig = sig; boxFix(r, true); rcpBoxDraw(ri); } }; }); // 값이 그대로면(입력 뒤 change) 다시 그리지 않음 = 송장 칸 클릭이 안 끊김
    $$('.rcp-bx', box).forEach(boxBind); // v0.42 대량납품 송장 수량
    drawGuide();
    drawPayTotal();
    usrTot();
    stepTag();
  }
  /** 작성 화면 위쪽 가이드: 선택한 지출 유형의 규칙, 체크리스트, 3.3% 계산기, 본문 양식 */
  function drawGuide() {
    const c = S.cmp, box = $('#c-guide'); if (!box) return;
    const common = guideFor(c.formId, ''), g = c.data.expType ? guideFor(c.formId, c.data.expType) : null;
    c.checks = c.checks || {};
    let h = '';
    if (common) h += `<a class="rulebar sm" href="#/rules/${esc(common.guideId)}" target="_blank">${icon('book')}<span>${esc(common.title)}: ${esc(tk(common.summary))}</span><i>열기 ›</i></a>`;
    if (g) {
      h += `<div class="gpanel"><div class="gh">${icon('book')}<b>${esc(g.title)} 작성 가이드</b>${isNew(g.updatedAt) ? `<span class="newb">바뀜 ${day(g.updatedAt)}</span>` : ''}<span class="grow"></span><a href="#/rules/${esc(g.guideId)}" target="_blank">전체 보기</a></div>
        <p class="sub">${esc(tk(g.summary))}</p>
        ${g.titleFormat ? `<div class="gk"><span>제목 형식</span><code>${esc(g.titleFormat)}</code></div>` : ''}
        ${g.evidence ? `<div class="gk"><span>증빙방식</span><b>${esc(g.evidence)}</b></div>` : ''}
        ${g.calc === 'withholding33' ? '<div class="gk" id="c-calc"></div>' : ''}
        ${(g.checklist || []).length ? `<div class="gchk">${g.checklist.map((t, i) => `<label><input type="checkbox" data-chk="${i}" ${c.checks[i] ? 'checked' : ''}> ${esc(tk(t))}</label>`).join('')}</div>` : ''}
        ${g.template ? '<button type="button" class="btn sm" data-a="g-template">본문 양식 넣기</button>' : ''}</div>`;
    }
    box.innerHTML = h;
    $$('[data-chk]', box).forEach(el => { el.onchange = () => { c.checks[el.dataset.chk] = el.checked; }; });
    drawCalc();
  }
  function drawCalc() {
    const el = $('#c-calc'); if (!el) return;
    const f = formOf(S.cmp.formId), v = String(S.cmp.data[f.amountField] || '').replace(/[^\d]/g, '');
    if (!v) { el.innerHTML = '<span>3.3% 계산</span><small>금액 칸에 세전 금액을 넣으면 자동 계산돼요</small>'; return; }
    const r = w33(v);
    el.innerHTML = `<span>3.3% 계산</span><b>세전 ${won(r.g)} → 소득세 ${won(r.tax)} + 지방소득세 ${won(r.loc)} → 실지급 ${won(r.net)}</b>`;
  }
  /** v0.14 표 칸: 선택지가 있으면 드롭다운(optionsBy = 다른 칸 값에 따라), money = 금액 */
  function colOpts(c) { if (c.optionsBy) { const m = c.optionsBy.map || {}; return m[String((S.cmp.data || {})[c.optionsBy.field] || '')] || [].concat(...Object.values(m)); } return c.options || null; }
  function tCell(fd, c, r, i) {
    const k = esc(fd.key), v = r[c.key] == null ? '' : String(r[c.key]), o = colOpts(c);
    if (o) return `<select data-k="${k}" data-i="${i}" data-c="${esc(c.key)}"><option value="">${esc(c.label)}</option>${o.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}${v && !o.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`;
    const shown = c.money && v && !isNaN(Number(v.replace(/,/g, ''))) ? Number(v.replace(/,/g, '')).toLocaleString('ko-KR') : v;
    return `<input data-k="${k}" data-i="${i}" data-c="${esc(c.key)}" value="${esc(shown)}" placeholder="${esc(c.label)}${c.list ? ' ▾' : ''}"${c.list ? ` list="dl-${esc(c.list)}"` : ''}${c.money ? ' inputmode="numeric" data-tmoney="1"' : ''}>`;
  }
  /** v0.14 급여·인센티브: 사업장별 합계 */
  function drawPayTotal() {
    const el = $('#pay-tot'); if (!el || !S.cmp) return;
    const by = {}; let sum = 0;
    (S.cmp.data.payRows || []).forEach(r => { const n = Number(String(r.amount || '').replace(/[^\d]/g, '')) || 0; if (!n) return; sum += n; const b = r.biz || '(사업장 미선택)'; by[b] = (by[b] || 0) + n; });
    S.cmp.data.amount = sum ? String(sum) : '';
    el.innerHTML = Object.keys(by).length ? Object.keys(by).map(b => `<span>${esc(b)} <b>${won(by[b])}</b></span>`).join('') + `<span class="pt-sum">합계 <b>${won(sum)}</b></span>` : '<span class="sub">금액을 넣으면 사업장별 합계가 여기 나와요</span>';
  }
  /** v0.14 칩을 바꿀 때: 종류별 본문 양식(templateBy) 바꾸기, 급여 서식은 대표 묶음에 맞춰 결재선 */
  function chipHook(c, f, key, prev) {
    (f.fields || []).filter(x => x.templateBy && x.templateBy.field === key).forEach(x => {
      const m = x.templateBy.map || {}, cur = String(c.data[x.key] || '');
      if (!cur.trim() || cur === (m[prev] || '') || Object.values(m).includes(cur)) c.data[x.key] = m[c.data[key]] || '';
    });
    if (c.formId === 'PAY' && key === 'ceoGroup') {
      const ceo = (S.boot.payCeos || {})[c.data.ceoGroup];
      c.line = (c.line || []).filter(s => s.label !== '대표'); if (ceo) c.line.push({ label: '대표', mode: 'AND', approvers: [ceo] });
      try { drawLine(); } catch (e) { /* 결재선 칸이 없으면 무시 */ }
    }
  }
  function fieldInput(fd, v) {
    if (fd.labelBy && String(S.cmp.data[fd.labelBy.field] || '') === String(fd.labelBy.eq)) fd = Object.assign({}, fd, { label: fd.labelBy.label });
    if (fd.labelMap) fd = Object.assign({}, fd, { label: fLabel(fd, S.cmp.data) });
    if (fd.auto) return `<label class="fl"><span>${esc(fd.label)}</span><input id="auto-${esc(fd.key)}" value="${esc(v || '')}" readonly tabindex="-1" placeholder="자동 계산"></label>`; // v0.41 자동 칸 (읽기 전용)
    const req = (fReq(fd, S.cmp.data) ? ' req' : '') + (/^(textarea|table)$/.test(fd.type) || (fd.type === 'docref' && S.cmp.formId !== 'EXP') || fd.key === 'expType' ? ' full' : ''), k = esc(fd.key);
    if (fd.type === 'combo' && fd.key === 'acct') {
      // 결제분류: 자주 쓰는 5개는 버튼, 나머지는 '더 보기'(드롭다운·직접 입력)
      const opts = comboOpts(fd), cur = v == null ? '' : String(v), other = !!(S.cmp.other && S.cmp.other[fd.key]) || (cur !== '' && !opts.includes(cur));
      const top = opts.slice(0, 5), open = !!S.cmp.qmore || other || (cur !== '' && !top.includes(cur));
      const qb = o => { const on = o === cur && !other; return `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-qc="${k}" data-v="${esc(o)}">${esc(o)}</button>`; };
      return `<div class="fl${req} full"><span>${esc(fd.label)}</span>
        <div class="chipsel qc" role="radiogroup">${top.map(qb).join('')}<button type="button" class="qc-more" data-qmore="1" aria-expanded="${open}">${open ? '접기 ▴' : '더 보기 ▾'}</button></div>
        ${open ? `<select class="qc-sel" data-k="${k}" data-combo="1"><option value="">선택</option>${opts.map(o => `<option ${o === cur && !other ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="__other" ${other ? 'selected' : ''}>✎ 직접 입력</option></select>` : ''}
        ${other ? `<input class="combo-in" data-k="${k}" data-combo-in="1" value="${esc(cur)}" placeholder="직접 입력 (자주 쓰면 목록에 자동으로 올라가요)">` : ''}</div>`;
    }
    if (fd.type === 'combo') {
      const opts = comboOpts(fd), cur = v == null ? '' : String(v), other = !!(S.cmp.other && S.cmp.other[fd.key]) || (cur !== '' && !opts.includes(cur));
      const tn = teamOptCount(fd), ot = `<option value="__other" ${other ? 'selected' : ''}>✎ 직접 입력</option>`, op = o => `<option ${o === cur && !other ? 'selected' : ''}>${esc(o)}</option>`;
      const body = tn ? `<optgroup label="우리 부서 자주 쓰는 곳">${opts.slice(0, tn).map(op).join('')}</optgroup><optgroup label="전체">${opts.slice(tn).map(op).join('')}</optgroup>` : opts.map(op).join('');
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><select data-k="${k}" data-combo="1"><option value="">선택</option>${fd.otherFirst ? ot : ''}${body}${fd.otherFirst ? '' : ot}</select>
        ${other ? `<input class="combo-in" data-k="${k}" data-combo-in="1" value="${esc(cur)}" placeholder="직접 입력 (자주 쓰면 목록에 자동으로 올라가요)">` : ''}</div>`;
    }
    if (fd.type === 'select' && fd.display === 'chips') {
      const btn = o => `<button type="button" role="radio" aria-checked="${o === v}" class="${o === v ? 'on' : ''}" data-chip="${k}" data-v="${esc(o)}">${esc(o)}</button>`;
      const inner = fd.groups ? fd.groups.map(g => `<div class="chipgrp">${g.label ? `<small>${esc(g.label)}</small>` : ''}<div>${(g.options || []).map(btn).join('')}</div></div>`).join('') : (fd.options || []).map(btn).join('');
      return `<div class="fl${req}${fd.inline ? '' : ' full'}"><span>${esc(fd.label)}</span><div class="chipsel${fd.groups ? ' grp' : ''}" role="radiogroup">${inner}</div></div>`;
    }
    if (fd.type === 'select') return `<label class="fl${req}"><span>${esc(fd.label)}</span><select data-k="${k}"><option value="">선택</option>${(fd.options || []).map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (fd.type === 'textarea') return `<label class="fl${req}"><span>${esc(fd.label)}${fd.templateReq ? ` <small class="sub">(${fd.templateReq.map(esc).join(' · ')} 필수 · 줄 바꿔 아래에 적어도 돼요)</small>` : ''}</span><textarea data-k="${k}" rows="${fd.template ? 5 : 4}">${esc(v)}</textarea></label>`;
    if (fd.type === 'date') return `<label class="fl${req}"><span>${esc(fd.label)}</span><div class="date-w"><button type="button" class="date-ic" data-a="date-pick" aria-label="달력 열기" tabindex="-1">${icon('cal')}</button><input type="date" data-k="${k}" value="${esc(v)}" max="9999-12-31"></div></label>`;
    if (fd.type === 'money' || fd.type === 'number') return `<label class="fl${req}"><span>${esc(fd.label)}</span><input inputmode="numeric" data-k="${k}" ${fd.type === 'money' ? 'data-money="1"' : ''}${fd.placeholder ? ` placeholder="${esc(fd.placeholder)}"` : ''} value="${esc(v != null && v !== '' && !isNaN(Number(v)) ? Number(v).toLocaleString('ko-KR') : v)}"></label>`;
    if (fd.type === 'table') {
      const cols = fd.columns || [];
      if (!Array.isArray(S.cmp.data[fd.key]) || !S.cmp.data[fd.key].length) S.cmp.data[fd.key] = [{}];
      const rows = S.cmp.data[fd.key];
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><div class="tbl" data-tk="${k}" style="--n:${cols.length}">
        <div class="trow h">${cols.map(c => `<span>${esc(c.label)}</span>`).join('')}<span></span></div>
        ${cols.filter(c => c.list).map(c => `<datalist id="dl-${esc(c.list)}">${(S.boot.options[c.list] || []).map(o => `<option value="${esc(o)}">`).join('')}</datalist>`).join('')}
        ${rows.map((r, i) => `<div class="trow">${cols.map(c => tCell(fd, c, r, i)).join('')}<button type="button" class="ic" data-a="t-del" data-k="${k}" data-i="${i}" aria-label="줄 삭제">${icon('x')}</button></div>`).join('')}
        <button type="button" class="btn sm" data-a="t-add" data-k="${k}">+ 줄 추가</button></div></div>`;
    }
    if (fd.type === 'wdacct') {
      const all = (S.boot.options[fd.list] || []), mine = (S.boot.options[fd.list + '@' + ((S.boot.me || {}).teamId || '')] || []);
      const rest = all.filter(x => !mine.includes(x)), cur = String(v || '');
      const og = (lab, list) => list.length ? `<optgroup label="${esc(lab)}">${list.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</optgroup>` : '';
      const biz = S.cmp && S.cmp.formId === 'EXP' ? (S.cmp.data.biz || '') : '';
      if (biz) { // v0.13.0 결제 사업장 계좌 먼저, 다른 사업장 계좌는 아래 묶음 + 경고
        const own = all.filter(a => acctBiz(a) === biz), oth = all.filter(a => acctBiz(a) !== biz), ab = acctBiz(cur);
        return `<label class="fl req wd-f"><span>${esc(fd.label)} <small class="sub">${esc(biz)} 계좌 · 계좌이체 · 해외이체 출금</small></span><select data-k="${k}"><option value="">출금계좌 선택</option>${cur && !all.includes(cur) ? `<option selected>${esc(cur)}</option>` : ''}${og(biz + ' 계좌', own)}${og('다른 사업장 계좌 (관리를 같이 할 때만)', oth)}</select>${cur && ab && ab !== biz ? `<small class="bz-warn">${esc(biz)} 문서인데 ${esc(ab)} 계좌예요</small>` : ''}</label>`;
      }
      return `<label class="fl req wd-f"><span>${esc(fd.label)} <small class="sub">계좌이체 · 해외이체 출금</small></span><select data-k="${k}"><option value="">출금계좌 선택</option>${cur && !all.includes(cur) ? `<option selected>${esc(cur)}</option>` : ''}${og('우리 부서 자주 쓰는 계좌', mine)}${og(mine.length ? '전체 계좌' : '출금계좌', rest)}</select></label>`;
    }
    if (fd.type === 'payees') {
      if (!Array.isArray(S.cmp.data[fd.key]) || !S.cmp.data[fd.key].length) S.cmp.data[fd.key] = [newPayee()];
      fixPayeeRows(S.cmp.data);
      const rows = S.cmp.data[fd.key], opts = comboOpts(fd), curs = fd.currencies || ['원화'], evs = fd.evidence || [], methods = (fd.methods || PAY_METHODS).filter(m => PAY_METHODS.includes(m)), groups = fd.cardGroups || {};
      const orgLive = (S.boot.me || {}).orgId === 'LIVE', gkeys = Object.keys(groups).sort((a, b) => orgLive ? (/개인/.test(a) ? -1 : 1) : 0);
      const fcount = i => S.cmp.files.filter(x => x.row === i).length;
      const tot = {}; rows.forEach(r => { const n = Number(String(r.amount || '').replace(/[^\d.-]/g, '')) || 0; if (n) tot[r.cur || '원화'] = (tot[r.cur || '원화'] || 0) + n; });
      const totTxt = Object.keys(tot).map(k => k === '원화' ? won(tot[k]) : k + ' ' + tot[k].toLocaleString('en-US')).join(' · ');
      const fileChips = pred => { const fl = S.cmp.files.map((x, fi) => [x, fi]).filter(p => pred(p[0])); return fl.length ? `<div class="py-files">${fl.map(([x, fi]) => `<span class="py-fc${x.kind === 'link' ? ' lk' : ''}">${icon(x.kind === 'link' ? 'link' : 'clip')}${x.kind === 'link' ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>` : esc(x.name)}${x.uploading ? ' <small>올리는 중…</small>' : `<button type="button" class="ic" data-a="f-del" data-i="${fi}" aria-label="삭제">${icon('x')}</button>`}</span>`).join('')}</div>` : ''; };
      const lab = (cls, t, inner, star) => `<label class="py-c ${cls}"><small>${t}${star ? ' <i>*</i>' : ''}</small>${inner}</label>`;
      syncBizPM();
      const wdAll = wdList(), wdMine = S.boot.options['wdAcct@' + ((S.boot.me || {}).teamId || '')] || [], bizNow = S.cmp.data.biz || '';
      const wdSel = r => {
        const cur = String(r.wd || ''), og = (l, list) => list.length ? `<optgroup label="${esc(l)}">${list.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</optgroup>` : '';
        // v0.14.2 결제 사업장을 고르면 그 사업장 계좌만 보임 (관리를 같이 할 때만 '다른 사업장 계좌 보기')
        const own = bizNow ? wdAll.filter(x => acctBiz(x) === bizNow) : [], oth = bizNow ? wdAll.filter(x => acctBiz(x) !== bizNow) : [];
        const curOth = cur && oth.includes(cur);
        let body;
        if (bizNow && own.length && !r.wdAll) body = own.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('') + (curOth ? og('다른 사업장 계좌 (지금 선택)', [cur]) : '') + (oth.length ? `<option value="__all">＋ 다른 사업장 계좌 보기 (관리를 같이 할 때만)</option>` : '');
        else if (bizNow) body = og(bizNow + ' 계좌', own) + og('다른 사업장 계좌 (관리를 같이 할 때만)', oth) + (own.length ? `<option value="__own">← ${esc(bizNow)} 계좌만 보기</option>` : '');
        else body = og('우리 부서 자주 쓰는 계좌', wdMine) + og(wdMine.length ? '전체 계좌' : '출금계좌', wdAll.filter(x => !wdMine.includes(x)));
        return `<select data-pk="wd"><option value="">${bizNow ? (own.length ? esc(bizNow) + ' 계좌 선택' : esc(bizNow) + ' 등록 계좌 없음 · 아래에서 선택') : '출금계좌 선택'}</option>${cur && !wdAll.includes(cur) ? `<option selected>${esc(cur)}</option>` : ''}${body}</select>`;
      };
      const rowHtml = (r, i) => {
        const m = methods.includes(r.method) ? r.method : '', fx = m === '해외이체', bank = m === '계좌이체(국내)', corp = m === '카드결제', xfer = bank || fx;
        const cl = fx ? curs.filter(c => c !== '원화') : curs, cur = (bank || !m) ? '원화' : (cl.includes(r.cur) ? r.cur : cl[0]);
        r.method = m; r.cur = cur; if (!corp) r.card = ''; if (!xfer) r.wd = '';
        if (fx) r.ovs = r.ovs || {};
        // v0.13.0 카드 = 결제 사업장 카드 먼저, 다른 사업장 카드는 아래 묶음 (사업장 안 골랐으면 사업장별 묶음)
        const biz = S.cmp.data.biz || '', ownB = biz ? BIZ.find(b => b.id === biz) : null, cb = corp && r.card && biz ? cardBiz(r.card) : '';
        const allCards = BIZ.flatMap(b => b.cards.map(c => cardVal(b, c)));
        const cOpt = (b, c, other) => { const cv = cardVal(b, c); return `<option value="${esc(cv)}" ${cv === r.card ? 'selected' : ''}>${esc(other && b.id === '라브' ? '[라브] ' + c : c)}</option>`; };
        const othCards = ownB ? BIZ.filter(b => b !== ownB).flatMap(b => b.cards.map(c => cOpt(b, c, true))).join('') : '';
        const cardOnlyOwn = ownB && ownB.cards.length && !r.cardAll, curOthCard = cardOnlyOwn && r.card && allCards.includes(r.card) && cardBiz(r.card) !== biz;
        const cardSel = `<select data-pk="card"><option value="">${ownB ? (ownB.cards.length ? esc(biz) + ' 카드 선택' : esc(biz) + ' 등록 카드 없음 · 아래에서 선택') : '카드 선택 (사업장별)'}</option>${r.card && !allCards.includes(r.card) ? `<option selected>${esc(r.card)}</option>` : ''}${
          cardOnlyOwn ? ownB.cards.map(c => cOpt(ownB, c)).join('') + (curOthCard ? `<optgroup label="다른 사업장 카드 (지금 선택)"><option selected value="${esc(r.card)}">${esc(r.card)}</option></optgroup>` : '') + '<option value="__allc">＋ 다른 사업장 카드 보기 (관리를 같이 할 때만)</option>'
          : ownB ? (ownB.cards.length ? `<optgroup label="${esc(biz)} 카드">${ownB.cards.map(c => cOpt(ownB, c)).join('')}</optgroup>` : '') + `<optgroup label="다른 사업장 카드 (관리를 같이 할 때만)">${othCards}</optgroup>` + (ownB.cards.length ? `<option value="__ownc">← ${esc(biz)} 카드만 보기</option>` : '')
          : BIZ.filter(b => b.cards.length).map(b => `<optgroup label="${esc(b.id)}${b.id === '라브' ? ' (법인)' : ''}">${b.cards.map(c => cOpt(b, c)).join('')}</optgroup>`).join('')}</select>`;
        const needWd = xfer && wdAll.length > 0, ready = !!m && (corp ? !!r.card : needWd ? !!r.wd : true), wb = needWd && r.wd && bizNow ? acctBiz(r.wd) : '';
        const hint = !m ? '① 결제방식을 먼저 고르세요 · 고르면 다음 칸이 나와요' : !ready ? (corp ? '② 카드를 고르면 지급처 · 금액 칸이 나와요' : '② 출금계좌를 고르면 지급처 · 금액 칸이 나와요') : '';
        return `<div class="py-r v141 ${bank ? 'm-bank' : corp ? 'm-card' : m ? 'm-plain' : 'm-none'}${needWd || corp ? ' has2' : ''}" data-pi="${i}">
          <div class="py-s1"><span class="py-no">${i + 1}</span>
            ${lab('pc-method', '결제방식', `<select data-pk="method"><option value="">결제방식 선택</option>${methods.map(x => `<option ${x === m ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`, 1)}
            ${needWd ? lab('pc-wd', '출금계좌' + (bizNow ? ' · ' + esc(bizNow) + ' 계좌' : ''), wdSel(r), 1) : ''}
            ${corp ? lab('pc-card', '카드', cardSel, 1) : ''}
            ${hint ? `<span class="py-hint">${hint}</span>` : '<span class="py-ok">' + icon('check') + ' 아래에 지급처 · 금액을 넣으세요</span>'}
            <button type="button" class="ic py-x" data-a="py-del" data-i="${i}" aria-label="지급처 삭제" ${rows.length < 2 ? 'disabled' : ''}>${icon('x')}</button>
          </div>
          ${ready ? `<div class="py-s2">
          ${lab('pc-payee', '지급처', `<input data-pk="payee" data-sug="payee" autocomplete="off" placeholder="지급처 ▾ (직접 입력 가능)" value="${esc(r.payee)}">`, 1)}
          ${bank ? lab('pc-acct', '계좌번호 (은행 포함)', `<input data-pk="account" placeholder="예: 국민 123-456-789012" value="${esc(r.account)}">`) + lab('pc-holder', '예금주', `<input data-pk="holder" placeholder="예금주" value="${esc(r.holder)}">`) : ''}
          ${lab('pc-cur', '통화', bank ? '<div class="py-fixed">원화</div>' : `<select data-pk="cur">${cl.map(c => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`)}
          ${lab('pc-amt', '금액', `<input data-pk="amount" inputmode="decimal" placeholder="${cur === '원화' ? '원 (VAT 포함)' : (cur + ' 금액')}" value="${esc(r.amount != null && r.amount !== '' && !isNaN(Number(r.amount)) ? Number(r.amount).toLocaleString(cur === '원화' ? 'ko-KR' : 'en-US') : r.amount)}">`, 1)}
          ${lab('pc-ev', '증빙', `<select data-pk="evidence"><option value="">증빙 선택</option>${evs.map(e => `<option ${e === r.evidence ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select>`, 1)}
          <div class="py-c pc-file"><small>첨부${fcount(i) ? ` <b class="py-n">${fcount(i)}</b>` : ''}</small><div class="py-att">
            <label class="pa-b pa-file" title="파일 추가" aria-label="파일 추가">${icon('clip')}<i>파일</i><input type="file" multiple hidden data-pf="${i}"></label>
            <button type="button" class="pa-b pa-link" data-a="link-add" data-i="${i}" title="드라이브 링크 추가" aria-label="드라이브 링크 추가">${icon('link')}<i>링크</i></button>
            <label class="pa-b pa-cam" title="사진 촬영" aria-label="사진 촬영">${icon('cam')}<i>사진</i><input type="file" accept="image/*" capture="environment" hidden data-pf="${i}"></label>
            ${r.evidence && r.evidence !== '증빙없음' && (!fcount(i) || r.lateDone) ? `<button type="button" class="pa-b pa-late${r.later ? ' on' : ''}" data-a="py-later" data-i="${i}" title="세금계산서를 나중에 받아 상신 뒤 첨부" aria-pressed="${r.later ? 'true' : 'false'}" style="flex:0 0 auto;padding:0 6px;white-space:nowrap;${r.later ? 'background:#fff4e5;border-color:#f59e0b;color:#b45309' : ''}">${r.later ? '✓' : '○'}<i>후발행</i></button>` : ''}</div></div>
          </div>` : ''}
          ${ready && fx ? `<div class="py-ovs"><div class="py-ovs-h">해외계좌 정보 <small>송금 받는 곳 · 은행에서 받은 영문 그대로 입력 (* 필수)</small></div>${OVS_FIELDS.map(o => lab('o-' + o[0], o[1], `<input data-ok="${o[0]}" placeholder="${esc(o[2])}" value="${esc(r.ovs[o[0]])}">`, o[3])).join('')}</div>` : ''}
          ${r.evidence === '증빙없음' ? `<input class="py-why" data-pk="reason" placeholder="증빙없음 사유 (필수)" value="${esc(r.reason)}">` : ''}
          ${ready && r.later && r.evidence && r.evidence !== '증빙없음' && !fcount(i) ? `<small class="sub py-late" style="display:block;color:#b45309;margin-top:4px">후발행: 첨부 없이 상신돼요. 세금계산서를 받으면 문서의 '후발행 증빙' 칸(또는 댓글 옆 [증빙 첨부])으로 넣어 주세요. 일주일 안에 오토봇이 알려 드려요.</small>` : ''}
          ${cb && cb !== biz ? `<small class="bz-warn py-bzw">${esc(biz)} 문서인데 ${esc(cb)} 카드예요 · 관리를 같이 하는 경우만 그대로 두세요</small>` : ''}
          ${wb && wb !== bizNow ? `<small class="bz-warn py-bzw">${esc(bizNow)} 문서인데 ${esc(wb)} 계좌예요 · 관리를 같이 하는 경우만 그대로 두세요</small>` : ''}
          ${fileChips(x => x.row === i)}
        </div>`;
      };
      return `<div class="fl${req} full py"><span>${esc(fd.label)}</span>

        <div class="py-t">${rows.map(rowHtml).join('')}</div>
        ${S.cmp.files.some(x => x.row == null || x.row >= rows.length) ? `<div class="py-other"><small class="sub">기타 첨부 (지급처 지정 없음)</small>${fileChips(x => x.row == null || x.row >= rows.length)}</div>` : ''}
        <div class="py-foot"><button type="button" class="btn sm" data-a="py-add">+ 지급처 추가</button><small class="sub py-note">같은 성격의 비용은 한 장에 여러 곳을 올릴 수 있어요</small><span class="grow"></span>${totTxt ? `<b>합계 ${esc(totTxt)}</b>` : ''}</div></div>`;
    }
    if (fd.type === 'recipients') {
      const rc = Array.isArray(S.cmp.data[fd.key]) && S.cmp.data[fd.key].length ? S.cmp.data[fd.key] : (S.cmp.data[fd.key] = [{ rname: '', phone: '', addr: '', items: [{ name: '', qty: '1' }] }]);
      return `<div class="fl full req"><span>${esc(fd.label)}</span><datalist id="dl-product">${(S.boot.options.product || []).map(o => `<option value="${esc(o)}">`).join('')}</datalist>
        ${rc.map((r, ri) => `<div class="rcp" data-ri="${ri}"><div class="rcp-h"><b>받는 사람 ${ri + 1}</b><span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end">${addrPicker(ri)}<button type="button" class="btn sm" data-a="addr-save" data-ri="${ri}" title="이 받는 사람을 자주 보내는 곳에 저장 (나만 보임)">☆ 자주 보내는 곳 저장</button>${rc.length > 1 ? `<button type="button" class="ic" data-a="rcp-del" data-ri="${ri}" aria-label="받는 사람 삭제">${icon('x')}</button>` : ''}</span></div>
          <div class="rcp-line"><input data-rp="rname" placeholder="받는 사람" value="${esc(r.rname)}"><input data-rp="phone" inputmode="tel" placeholder="연락처 (010-0000-0000)" value="${esc(r.phone)}"><input data-rp="addr" placeholder="주소 (상세주소까지)" value="${esc(r.addr)}"></div>
          <div class="rcp-items">${(r.items || []).map((it, ii) => `<div class="rcp-it" data-ii="${ii}">${shipProdPicker(it.name)}<input data-ip="qty" class="q" inputmode="numeric" placeholder="수량" value="${esc(it.qty)}"><button type="button" class="ic" data-a="rcp-item-del" data-ri="${ri}" data-ii="${ii}" aria-label="제품 삭제">${icon('x')}</button></div>`).join('')}
            <button type="button" class="btn sm rcp-item-add" data-a="rcp-item-add" data-ri="${ri}">+ ${esc(r.rname || '이 사람')}에게 제품 추가</button></div>${isBulkCat(S.cmp.data) ? boxHtml(r, ri) : ''}</div>`).join('')}
        <button type="button" class="btn" data-a="rcp-add">+ 새로운 받는 사람 추가</button></div>`;
    }
    if (fd.type === 'docref') {
      const refs = Array.isArray(v) ? v : [];
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><div class="chips">${refs.map((r, i) => `<span class="pchip">${esc(r.docNo)} ${esc(r.title).slice(0, 24)}<button type="button" data-a="ref-del" data-k="${k}" data-i="${i}">${icon('x')}</button></span>`).join('')}
        <button type="button" class="pchip add" data-a="ref-add" data-k="${k}">+ 완료 문서 연결</button></div></div>`;
    }
    const ph = (fd.phBy && fd.phBy[S.cmp.data.category]) || fd.ph || fd.placeholder || '';
    return `<label class="fl${req}"><span>${esc(fd.label)}</span><input data-k="${k}" value="${esc(v)}"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`;
  }
  const myTeamDrive = () => { const t = (S.boot.teams || []).find(x => x.teamId === S.boot.me.teamId); return t && t.driveUrl || ''; };
  function drawFiles() {
    setTimeout(drawChecklist, 0);
    if (!$('#c-files')) { if (S.cmp && S.cmp.formId === 'EXP') drawFields(); return; }
    $('#c-files').innerHTML = S.cmp.files.map((x, i) => `<div class="file">${icon('clip')}<span>${x.row != null && S.cmp.data.payees ? `<small class="chip">지급처 ${x.row + 1}</small> ` : ''}${esc(x.name)}${x.kind === 'link' ? ' <small>(드라이브 링크)</small>' : ''}</span>${x.uploading ? '<small>올리는 중…</small>' : `<button type="button" class="ic" data-a="f-del" data-i="${i}" aria-label="삭제">${icon('x')}</button>`}</div>`).join('');
  }
  const toB64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); });
  async function addFiles(list, row) {
    for (const file of list) {
      if (file.size > 15 * 1024 * 1024) { toast(file.name + ': 15MB를 넘습니다', true); continue; }
      const tmp = { name: file.name, uploading: true, row: row == null ? undefined : row };
      S.cmp.files.push(tmp); drawFiles(); if (row != null && $('#c-files')) drawFields();
      const r = await run(async () => api('upload', { name: file.name, mime: file.type, base64: await toB64(file) }));
      if (!S.cmp) return;
      const i = S.cmp.files.indexOf(tmp);
      if (r) { if (row != null) r.row = row; S.cmp.files[i] = r; } else S.cmp.files.splice(i, 1);
      drawFiles(); if (row != null && $('#c-files')) drawFields();
    }
  }
  /** 재무 협조 자동 고정은 지출결의서만 (기안서는 없음) */
  const finOf = () => (S.cmp && S.cmp.formId === 'EXP' && S.boot.expFixed && S.boot.expFixed.finance) || [];
  /** v0.36 협조 = 결재 완료 후 확인 (서버 Config coopPosition=inline이면 예전처럼 대표 앞) */
  const coopAfter = () => !(S.boot && S.boot.config && S.boot.config.coopAfter === false);
  const coopTip = () => coopAfter() ? '결재(대표)가 다 끝난 뒤 확인만 해요 · 최종 승인을 막지 않아요' : '대표 결재 바로 앞에서 함께 승인해요';
  const xFixed = () => S.cmp && (((S.cmp.formId === 'EXP' || S.cmp.formId === 'DRF') && S.boot.expFixed) || (S.cmp.formId === 'SHP' && S.boot.shipFixed));
  /** 지금 서식의 고정 인원(빼거나 다시 넣을 수 없는 사람) */
  const fixedPeople = () => { if (!S.cmp) return []; if (S.cmp.formId === 'SHP') { const f = S.boot.shipFixed || {}; return [f.leader].concat(f.group || []).filter(Boolean); } const f = S.boot.expFixed || {}; return [...finOf(), f.leader, f.final].filter(Boolean); };
  /** 지출결의서 결재선: 왼쪽 → 오른쪽. 재무(고정) → 부서장(고정) → 추가한 결재자 → [+ 결재자 추가] → 최정우 대표(고정) */
  function drawLineFixed() {
    const c = S.cmp, shp = c.formId === 'SHP', fx = (shp ? S.boot.shipFixed : S.boot.expFixed) || {}, fixedSet = new Set(fixedPeople());
    c.line = (c.line || []).filter(s => (s.approvers || []).some(e => !fixedSet.has(e))).map(s => ({ label: '결재', mode: 'AND', approvers: s.approvers.filter(e => !fixedSet.has(e)).slice(0, 1) })).filter(s => s.approvers.length);
    const ttl = es => [...new Set((Array.isArray(es) ? es : [es]).map(e => person(e).title).filter(Boolean))].join(' · ');
    const node = (tag, names, opt, es) => `<div class="xl-n${opt && opt.fixed ? ' fixed' : ''}"><small>${opt && opt.fixed ? icon('lock') : ''}${esc(tag)}</small><b>${names}</b>${ttl(es) ? `<em>${esc(ttl(es))}</em>` : ''}${opt && opt.del != null ? `<button type="button" class="ic" data-a="xl-del" data-i="${opt.del}" aria-label="빼기">${icon('x')}</button>` : ''}</div>`;
    const parts = [];
    const finNode = () => node(fx.finLast ? '재무 협조 · 이체일' : '재무', finOf().map(e => esc(person(e).name)).join(', '), { fixed: true }, finOf());
    if (!shp && finOf().length && !fx.finLast) parts.push(finNode());
    if (fx.leader) parts.push(node('부서장', esc(person(fx.leader).name), { fixed: true }, fx.leader));
    c.line.forEach((s, i) => parts.push(node('결재' + (c.line.length > 1 ? ' ' + (i + 1) : ''), esc(person(s.approvers[0]).name), { del: i }, s.approvers[0])));
    parts.push('<button type="button" class="xl-add" data-a="xl-add" title="결재자 추가">+ 결재자</button>');
    if (!shp && fx.final) parts.push(node('대표', esc(person(fx.final).name), { fixed: true }, fx.final));
    if (!shp && finOf().length && fx.finLast) parts.push(finNode()); // v0.23 대표 결재 뒤 재무 협조(이체일)
    const coL = shp ? [] : (c.coop || []).filter(e => !fixedSet.has(e) && e !== S.boot.me.email && !c.line.some(s => s.approvers[0] === e));
    if (coopAfter() && coL.length) parts.push(node('협조 · 결재 완료 후', coL.map(e => esc(person(e).name)).join(', '), null, coL)); // v0.36 맨 오른쪽
    if (shp && (fx.group || []).length) parts.push(`<div class="xl-g"><small>${icon('lock')}동시 · 누구나 먼저</small><div class="xl-gi">${fx.group.map(e => node(e === (fx.group[fx.group.length - 1]) ? '대표' : '결재', esc(person(e).name), { fixed: true }, e)).join('')}</div></div>`);
    const myLines = (S.boot.lines || []).filter(l => l.mine && (!l.formId || l.formId === c.formId));
    $('#c-line').innerHTML = `<div class="xl-tools"><select id="xl-lines"><option value="">★ 내 결재선 불러오기${myLines.length ? ' (' + myLines.length + ')' : ''}</option>${myLines.map(l => `<option value="${esc(l.lineId)}">${esc(l.name)}</option>`).join('')}</select><button type="button" class="btn sm" data-a="xl-save">${icon('save')} 지금 결재선 저장</button></div>
      <div class="xl">${parts.join('<span class="xl-ar">→</span>')}</div><p class="sub xl-tip">🔒 표시는 고정이에요. 결재자를 추가하지 않으면 고정된 사람만으로 올라가요.${shp ? ' 고정 세 사람은 순서 없이 누구나 먼저 결재할 수 있어요.' : ''}</p>`;
    $('#xl-lines').onchange = e => {
      const l = (S.boot.lines || []).find(x => x.lineId === e.target.value); if (!l) return;
      c.line = (l.steps || []).filter(st => st.label !== '협조').flatMap(st => st.approvers.map(a => ({ label: '결재', mode: 'AND', approvers: [a] })));
      c.coop = [...new Set((l.steps || []).filter(st => st.label === '협조').flatMap(st => st.approvers))];
      if (l.cc && l.cc.length) c.cc = clone(l.cc);
      drawLine(); drawCc(); toast('"' + l.name + '" 결재선을 불러왔어요');
    };
    drawCoop();
  }
  /** 협조: 결재선 사람과 겹치지 않게, 대표 결재 바로 앞 한 단계에서 전원 동시 승인 */
  function drawCoop() {
    const box = $('#c-coop'); if (!box) return;
    const fx = S.boot.expFixed || {}, fixedSet = new Set([...finOf(), fx.leader, fx.final, S.boot.me.email].filter(Boolean));
    const lineSet = new Set((S.cmp.line || []).map(s => s.approvers[0]));
    S.cmp.coop = (S.cmp.coop || []).filter(e => !fixedSet.has(e) && !lineSet.has(e));
    box.innerHTML = S.cmp.coop.map(e => `<span class="pchip co-chip"><b>${esc(person(e).name)}</b>${person(e).title ? `<em>${esc(person(e).title)}</em>` : ''}<button type="button" data-a="co-del" data-e="${esc(e)}">${icon('x')}</button></span>`).join('') + '<button type="button" class="pchip add" data-a="co-add">+ 협조자</button>';
  }
  function drawLine() {
    if (xFixed()) return drawLineFixed();
    const c = S.cmp, f = formOf(c.formId), steps = c.line;
    const fin = f.financeCoop ? `<div class="stc lock"><div class="sth">${icon('lock')}<b>${esc(S.boot.config.financeLabel)}</b><small>재무 담당 자동 · 뺄 수 없음</small></div>
        <div class="chips">${S.boot.finance.map(e => `<span class="pchip">${esc(person(e).name)}</span>`).join('') || '<small>재무 담당자 미지정 (관리자 문의)</small>'}</div></div>` : '';
    const pos = S.boot.config.financePosition;
    const cards = steps.map((s, i) => `<div class="stc"><div class="sth"><span class="no">${i + 1}</span>
        <select data-sl="${i}">${LABELS.map(l => `<option ${l === s.label ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${s.approvers.length > 1 ? `<div class="seg"><button type="button" class="${s.mode !== 'OR' ? 'on' : ''}" data-a="mode" data-i="${i}" data-m="AND">전원</button><button type="button" class="${s.mode === 'OR' ? 'on' : ''}" data-a="mode" data-i="${i}" data-m="OR">1명</button></div>` : ''}
        <span class="grow"></span>
        <button type="button" class="ic" data-a="st-up" data-i="${i}" aria-label="위로">${icon('up')}</button><button type="button" class="ic" data-a="st-down" data-i="${i}" aria-label="아래로">${icon('dn')}</button><button type="button" class="ic" data-a="st-del" data-i="${i}" aria-label="단계 삭제">${icon('x')}</button></div>
        <div class="chips">${s.approvers.map(e => `<span class="pchip">${esc(person(e).name)}${(S.boot.lineRoles || {})[e] ? ` <em class="role">${esc(S.boot.lineRoles[e])}</em>` : ''}<button type="button" data-a="ap-del" data-i="${i}" data-e="${esc(e)}" aria-label="빼기">${icon('x')}</button></span>`).join('')}
        <button type="button" class="pchip add" data-a="ap-add" data-i="${i}">+ 사람</button></div></div>`);
    if (fin) { const at = pos === 'first' ? 0 : (pos === 'last' || !cards.length) ? cards.length : cards.length - 1; cards.splice(at, 0, fin); }
    $('#c-line').innerHTML = cards.join('') + `<button type="button" class="btn sm" data-a="st-add">+ 결재 단계 추가</button>`;
    $$('[data-sl]', $('#c-line')).forEach(el => { el.onchange = () => { steps[+el.dataset.sl].label = el.value; }; });
  }
  // v0.18 외근·출장·특근 기안 = 인사팀 실무자 참조 필수 (서버 boot.tripCc, 서버가 다시 붙임)
  function tripCcFixed() {
    const c = S.cmp; if (!c || c.formId !== 'DRF' || (c.data || {}).category !== '외근·출장·특근') return [];
    const me = S.boot && S.boot.me && S.boot.me.email;
    return ((S.boot && S.boot.tripCc) || []).filter(e => e !== me);
  }
  function drawCc() {
    const box = $('#c-cc'); if (!box || !S.cmp) return;
    const c = S.cmp, fx = tripCcFixed();
    c.cc = c.cc || [];
    c.ccAuto = (c.ccAuto || []).filter(e => { if (fx.includes(e)) return true; c.cc = c.cc.filter(x => x !== e); return false; }); // 외근에서 다른 종류로 바꾸면 자동으로 넣은 참조자는 뺀다
    fx.forEach(e => { if (!c.cc.includes(e)) { c.cc.push(e); c.ccAuto.push(e); } });
    box.innerHTML = c.cc.map(e => fx.includes(e)
      ? `<span class="pchip fixed" title="외근·출장·특근 기안은 인사팀 참조 필수">${esc(person(e).name)}<i class="role">필수</i></span>`
      : `<span class="pchip">${esc(person(e).name)}<button type="button" data-a="cc-del" data-e="${esc(e)}">${icon('x')}</button></span>`).join('')
      + '<button type="button" class="pchip add" data-a="cc-add">+ 참조자</button>'
      + (fx.length ? '<div class="cc-hint">외근·출장·특근 기안은 인사팀 참조가 자동으로 들어가요 (뺄 수 없음)</div>' : '');
  }
  function cmpPayload() {
    const c = S.cmp, f = formOf(c.formId), data = clone(c.data);
    (f.fields || []).forEach(fd => {
      if ((fd.type === 'money' || fd.type === 'number') && data[fd.key] != null) data[fd.key] = String(data[fd.key]).replace(/[^\d.-]/g, '');
      if (fd.type === 'table' && Array.isArray(data[fd.key])) data[fd.key] = data[fd.key].filter(r => Object.values(r).some(v => String(v || '').trim()));
      if (fd.type === 'payees' && Array.isArray(data[fd.key])) data[fd.key] = data[fd.key].map((r, i) => Object.assign({}, r, { wdAll: undefined, cardAll: undefined, amount: String(r.amount || '').replace(/[^\d.]/g, ''), files: S.cmp.files.filter(x => x.row === i && (x.fileId || x.url)).map(x => x.name),
        later: r.later && r.evidence && r.evidence !== '증빙없음' && (r.lateDone || !S.cmp.files.some(x => x.row === i && (x.fileId || x.url))) ? true : undefined })); // v0.29 후발행 (첨부를 올렸으면 자동으로 해제)
      if (fd.type === 'recipients' && Array.isArray(data[fd.key])) { const bulk = isBulkCat(data); data[fd.key] = data[fd.key].map(r => { const keep = (r.items || []).map((i, j) => String(i.name || '').trim() ? j : -1).filter(j => j >= 0); const o = { rname: String(r.rname || '').trim(), phone: String(r.phone || '').trim(), addr: String(r.addr || '').trim(), items: keep.map(j => ({ name: String(r.items[j].name).trim(), qty: String(r.items[j].qty || '1').replace(/[^\d]/g, '') || '1' })) }; const nb = intQ(r.boxes); if (bulk && nb > 1) { o.boxes = String(nb); if (Array.isArray(r.boxQty)) o.boxQty = r.boxQty.map(row => keep.map(j => intQ(row[j]))); } return o; }).filter(r => r.rname || r.phone || r.addr || r.items.length); } // v0.42 송장 나누기 유지
    });
    // v0.14.1 위 칸 출금계좌 = 첫 계좌이체·해외이체 줄의 출금계좌 (서버·비용 시트 호환)
    if (Array.isArray(data.payees) && 'wdAcct' in data) { const xr = data.payees.find(r => /^계좌이체|해외이체/.test(r.method) && r.wd); data.wdAcct = xr ? xr.wd : ''; }
    const ref = (f.fields || []).find(fd => fd.type === 'docref');
    return { docId: c.docId, formId: c.formId, title: c.title.trim(), data, files: c.files.filter(x => x.fileId || x.url), cc: c.cc, line: c.line, coop: (c.formId === 'EXP' || c.formId === 'DRF') ? (c.coop || []) : [], refs: ref ? (data[ref.key] || []) : [], visibility: c.visibility || '', shareWith: c.shareWith || [] };
  }
  async function pickRefDoc(key) {
    if (!S.refCands) { const r = await run(() => api('list', { box: 'done', limit: 200 })); S.refCands = r ? r.items : []; }
    const d = $('#dlg'), have = (S.cmp.data[key] || []).map(r => r.docId);
    d.innerHTML = `<div class="dlg ref-dlg"><h3>완료 문서 연결</h3><input id="rq" placeholder="제목, 문서번호 검색"><div id="rl" class="plist"></div><div class="row-btn"><button class="btn" data-x="1">닫기</button></div></div>`;
    const draw = q => { $('#rl', d).innerHTML = S.refCands.filter(x => !have.includes(x.docId) && (!q || (x.title + x.docNo).includes(q))).map(x => `<button type="button" class="pi ref-pi" data-rd="${esc(x.docId)}"><small>기안 ${esc(day(x.submittedAt || x.createdAt) || '-')}${x.formName ? ' · ' + esc(x.formName) : ''}</small><b>${esc(x.docNo)}</b><span>${esc(x.title)}</span></button>`).join('') || '<div class="empty">완료된 문서가 없습니다</div>'; };
    draw('');
    $('#rq', d).oninput = e => draw(e.target.value.trim());
    d.onclose = null;
    d.onclick = e => {
      const b = e.target.closest('[data-rd]');
      if (b) { const x = S.refCands.find(r => r.docId === b.dataset.rd); (S.cmp.data[key] = S.cmp.data[key] || []).push({ docId: x.docId, docNo: x.docNo, title: x.title }); d.close(); drawFields(); }
      else if (e.target.closest('[data-x]')) d.close();
    };
    d.showModal();
  }

  // ---------- 내 결재선, 관리 ----------
  function renderLines() {
    S.view = 'lines'; markNav(); closePanel();
    const lines = S.boot.lines;
    $('#main').innerHTML = `<div class="tb"><h2>내 결재선</h2></div>
      <p class="hint">자주 쓰는 결재선을 저장해 두고 작성 화면에서 불러 씁니다. 새 결재선은 문서 작성 화면의 결재선 칸에서 사람을 넣은 뒤 "이 결재선 저장"을 누르면 됩니다.</p>
      ${lines.length ? lines.map(l => `<div class="lcard"><div class="grow"><b>${esc(l.name)}</b>${l.formId && formOf(l.formId) ? ` <span class="chip">${esc(formOf(l.formId).name)}</span>` : ''}
        <div class="sub">${l.steps.map(s => esc(s.label) + ' ' + s.approvers.map(e => esc(person(e).name)).join(s.mode === 'OR' ? '/' : '+')).join(' → ')}${l.cc && l.cc.length ? ' · 참조 ' + l.cc.map(e => esc(person(e).name)).join(', ') : ''}</div></div>
        <button class="btn sm bad" data-a="line-del" data-l="${esc(l.lineId)}">삭제</button></div>`).join('') : '<div class="empty">저장된 결재선이 없습니다</div>'}`;
  }
  // ---------- 개선 요청 (전자결재 리뉴얼) ----------
  const RQ_TYPES = ['개선', '오류', '규칙 변경', '서식 추가', '신규 기능', '문의'];
  const RQ_AREAS = ['지출결의서', '기안서', '출고요청서', '결재선', '규칙·매뉴얼', '재무', '화면·모바일', '전체', '기타'];
  const RQ_ST = ['접수', '검토중', '반영예정', '반영완료', '보류', '반려', '취하'];
  const RQ_OPEN = ['접수', '검토중', '반영예정'];
  const rsBadge = st => `<span class="rs rs${RQ_ST.indexOf(st)}">${esc(st)}</span>`;
  async function renderRequests(focusId) {
    S.view = 'requests'; markNav(); closePanel();
    $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div></div>';
    const r = await run(() => api('requests'));
    if (!r) return;
    S.rq.items = r.items; S.rq.canManage = r.canManage; S.rq.loaded = true; S.boot.requests = r.summary; refreshReqBadge();
    const ver = (S.boot.config2 && S.boot.config2.appVersion) || '';
    $('#main').innerHTML = `<div class="tb"><h2>개선 요청<small> 전자결재 리뉴얼</small></h2><span class="grow"></span><button class="btn sm pri" data-a="rq-new">+ 새 요청</button></div>
      <p class="hint">불편한 점·고칠 점·추가하고 싶은 기능을 올려 주세요. 검토해서 반영하고, 상태·댓글·반영 내용이 모두 이력으로 남아요. 현재 버전 <b>v${esc(ver)}</b></p>
      <div id="rq-sum" class="rq-sum"></div>
      <div class="tools"><div class="seg" id="rq-tabs"></div><div class="q">${icon('search')}<input data-rqf="q" type="search" placeholder="제목·번호 검색" value="${esc(S.rq.f.q)}"></div>
        <select data-rqf="type"><option value="">모든 유형</option>${RQ_TYPES.map(t => `<option ${S.rq.f.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <select data-rqf="st"><option value="">모든 상태</option>${RQ_ST.map(t => `<option ${S.rq.f.st === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div id="rq-list"></div>`;
    drawReqs();
    if (focusId) openReq(focusId);
  }
  function refreshReqBadge() { const a = $('.reqbtn'); if (!a) return; const n = (S.boot.requests || {}).open || 0; let em = $('em', a); if (!n) { if (em) em.remove(); return; } if (!em) { em = document.createElement('em'); a.appendChild(em); } em.textContent = n; }
  function drawReqs() {
    const f = S.rq.f, all = S.rq.items;
    const cnt = st => all.filter(r => r.status === st).length;
    const sum = $('#rq-sum'); if (!sum) return;
    sum.innerHTML = RQ_OPEN.concat(['반영완료']).map(st => `<div class="sc"><b>${cnt(st)}</b><span>${st}</span></div>`).join('');
    $('#rq-tabs').innerHTML = [['board', '접수 · 완료'], ['done', '업데이트 내역'], ['all', '전체']].map(([k, n]) => `<button class="${f.tab === k ? 'on' : ''}" data-a="rq-tab" data-t="${k}">${n}</button>`).join('');
    const q = f.q.toLowerCase();
    let list = all.filter(r => (!f.type || r.type === f.type) && (!f.st || r.status === f.st) && (!q || (r.title + r.no).toLowerCase().includes(q)));
    if ((f.tab === 'open' || f.tab === 'board') && false && !f.st) list = list.filter(r => RQ_OPEN.includes(r.status));
    const box = $('#rq-list');
    const rqRow = r => `<div class="rq${S.req && S.req.req.reqId === r.reqId ? ' on' : ''}" data-req="${esc(r.reqId)}">
        <div class="rq-h"><b>${esc(r.no)}</b><span class="chip">${esc(r.type)}</span><span class="chip">${esc(r.area)}</span>${r.priority === '높음' ? '<span class="chip hi">높음</span>' : ''}<span class="grow"></span>${rsBadge(r.status)}</div>
        <div class="rq-t">${esc(r.title)}</div>
        ${r.status === '반영완료' && r.response ? `<div class="rq-res">${esc(r.response)}</div>` : ''}
        <small>${esc(r.requesterName)} · ${day(r.createdAt)} 접수${r.status === '반영완료' && r.resolvedAt ? ' · ' + day(r.resolvedAt) + ' 완료' : ''}${r.assignee ? ' · 담당 ' + esc(r.assignee) : ''}${r.release ? ' · ' + esc(r.release) : ''}</small></div>`;
    if (f.tab === 'board') {
      // 접수된 것(진행 중) | 완료된 것 을 나란히 바로 보여 준다
      const open = list.filter(r => RQ_OPEN.includes(r.status)).sort((a, b) => String(b.createdAt) > String(a.createdAt) ? 1 : -1);
      const done = list.filter(r => r.status === '반영완료').sort((a, b) => String(b.resolvedAt) > String(a.resolvedAt) ? 1 : -1);
      const closed = list.filter(r => r.status === '보류' || r.status === '반려' || r.status === '취하');
      box.innerHTML = `<div class="rq-two">
          <section><h3 class="rq-col">접수된 요청 <em>${open.length}</em><small>접수 · 검토중 · 반영예정</small></h3>${open.length ? open.map(rqRow).join('') : '<div class="empty sm">진행 중인 요청이 없어요</div>'}</section>
          <section><h3 class="rq-col done">완료된 요청 <em>${done.length}</em><small>반영완료 · 최신순</small></h3>${done.length ? done.map(rqRow).join('') : '<div class="empty sm">아직 완료된 요청이 없어요</div>'}</section>
        </div>${closed.length ? `<details class="rq-closed"><summary>보류 · 반려 · 취하 ${closed.length}건</summary>${closed.map(rqRow).join('')}</details>` : ''}`;
      return;
    }
    if (f.tab === 'done') {
      const done = list.filter(r => r.status === '반영완료').sort((a, b) => String(b.resolvedAt) > String(a.resolvedAt) ? 1 : -1);
      const groups = {}; done.forEach(r => { (groups[r.release || '버전 미지정'] = groups[r.release || '버전 미지정'] || []).push(r); });
      box.innerHTML = done.length ? Object.keys(groups).map(v => `<div class="rel"><h3>${esc(v)}<small>${day(groups[v][0].resolvedAt)}</small></h3>${groups[v].map(r => `<div class="relrow" data-req="${esc(r.reqId)}"><span class="chip">${esc(r.area)}</span><div><b>${esc(r.title)}</b><small>${esc(r.response || '')}</small></div></div>`).join('')}</div>`).join('') : '<div class="empty">아직 반영된 요청이 없습니다</div>';
      return;
    }
    box.innerHTML = list.length ? list.map(r => `<div class="rq${S.req && S.req.req.reqId === r.reqId ? ' on' : ''}" data-req="${esc(r.reqId)}">
        <div class="rq-h"><b>${esc(r.no)}</b><span class="chip">${esc(r.type)}</span><span class="chip">${esc(r.area)}</span>${r.priority === '높음' ? '<span class="chip hi">높음</span>' : ''}<span class="grow"></span>${rsBadge(r.status)}</div>
        <div class="rq-t">${esc(r.title)}</div>
        <small>${esc(r.requesterName)} · ${day(r.createdAt)}${r.assignee ? ' · 담당 ' + esc(r.assignee) : ''}${r.release ? ' · ' + esc(r.release) : ''}</small></div>`).join('') : '<div class="empty">해당하는 요청이 없습니다</div>';
  }
  async function openReq(id) {
    const p = $('#panel'); p.classList.add('open'); document.body.classList.add('doc-open');
    p.innerHTML = '<div class="placeholder"><div class="spin"></div></div>';
    const g = await run(() => api('reqGet', { reqId: id }));
    if (!g) return closeReq();
    S.req = g; renderReq(); drawReqs();
  }
  function closeReq() { S.req = null; closePanel(); if (S.view === 'requests') drawReqs(); }
  function renderReq() {
    const g = S.req, r = g.req, ver = (S.boot.config2 && S.boot.config2.appVersion) || '';
    const tl = g.logs.map(l => `<li class="tl-${l.action === '댓글' ? 'c' : l.action === '개선완료 공유' ? 'd' : 's'}"><div><b>${esc(l.byName)}</b> <span>${esc(l.action)}</span>${l.to ? ` ${l.from ? rsBadge(l.from) + ' → ' : ''}${rsBadge(l.to)}` : ''}<small>${dtm(l.at)}</small></div>${l.note ? `<p>${cmtText(l.note)}</p>` : ''}</li>`).join('');
    const people = S.boot.people.filter(p => p.company !== '게스트');
    const mgr = g.canManage ? `<h4>처리 (관리자·재무)</h4><div class="mgr">
        <div class="two"><label class="fl"><span>상태</span><select id="rq-st">${RQ_ST.map(t => `<option ${t === r.status ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="fl"><span>담당자</span><select id="rq-as"><option value="">미지정</option>${people.map(p => `<option ${p.name === r.assignee ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
        <label class="fl" id="rq-relw" style="display:${r.status === '반영완료' ? 'block' : 'none'}"><span>반영 버전</span><input id="rq-rel" value="${esc(r.release || 'v' + ver)}"></label>
        <label class="fl"><span>처리 메모 (반영완료일 때는 무엇을 반영했는지, 보류·반려일 때는 사유)</span><textarea id="rq-note" rows="2"></textarea></label>
        <button class="btn pri wide" data-a="rq-status">저장 (이력에 남아요)</button></div>` : '';
    $('#panel').innerHTML = `<div class="ph"><button class="ic" data-a="close-req" aria-label="닫기">${icon('x')}</button><b>${esc(r.no)}</b><span class="chip">${esc(r.type)}</span>${rsBadge(r.status)}<span class="grow"></span><small>${esc(r.area)}</small></div>
      <div class="pb"><h2>${esc(r.title)}</h2><div class="meta">${esc(r.requesterName)} · ${day(r.createdAt)} · 우선순위 ${esc(r.priority)}${r.assignee ? ' · 담당 ' + esc(r.assignee) : ''}</div>
        <div class="rbody">${esc(r.body)}</div>
        ${r.status === '반영완료' ? `<div class="rdone"><b>반영 완료 · ${esc(r.release)} · ${day(r.resolvedAt)}</b><p>${esc(r.response)}</p>${r.guideId ? `<a href="#/rules/${esc(r.guideId)}">규칙·매뉴얼에서 보기 ›</a>` : ''}</div>` : (r.response ? `<div class="rnote"><b>답변</b><p>${esc(r.response)}</p></div>` : '')}
        ${mgr}
        <h4>처리 이력 ${g.logs.length}</h4><ul class="tl">${tl}</ul>
        ${rqToHtml(g)}<div class="cmt-in"><textarea id="rq-cmt" rows="2" placeholder="댓글 입력 (@를 치면 알릴 사람 고르기)"></textarea><button class="btn sm" data-a="rq-comment">등록</button></div></div>
      <div class="pa">${g.canWithdraw ? '<button class="btn bad" data-a="rq-withdraw">요청 취하</button>' : ''}${g.canEdit ? '<button class="btn" data-a="rq-edit">수정</button>' : ''}</div>`;
    const sel = $('#rq-st'); if (sel) sel.onchange = () => { $('#rq-relw').style.display = sel.value === '반영완료' ? 'block' : 'none'; };
    const dn = $('#rq-done'); if (dn) dn.onchange = () => {
      if (dn.checked) { const q = [...document.querySelectorAll('#panel input[name="cmt-to"]')].find(x => x.value === r.requester); if (q) q.checked = true; }
      $('#rq-cmt').placeholder = dn.checked ? '반영한 내용·업데이트 사항 (알릴 사람에게 개선 완료 알림)' : '댓글 입력 (@를 치면 알릴 사람 고르기)';
      const bt = $('#panel [data-a="rq-comment"]'); if (bt) bt.textContent = dn.checked ? '완료 공유' : '등록';
    };
  }
  // v0.38 개선 요청 댓글: 알릴 사람(요청자·담당·댓글 쓴 사람 바로 고르기 + 인명부 @) → 오토봇, 관리자·재무는 '개선완료로 공유'
  function rqWho(g) {
    const me = S.boot.me.email, r = g.req, out = [], seen = {};
    const add = (e, tag) => { if (!e || e === me || seen[e] || !S.boot.people.some(p => p.email === e)) return; seen[e] = 1; out.push({ e, tag }); };
    add(r.requester, '요청자');
    const as = r.assignee && S.boot.people.find(p => p.name === r.assignee); if (as) add(as.email, '담당');
    g.logs.forEach(l => { if (l.action === '댓글' || l.action === '개선완료 공유') add(l.by, '댓글'); });
    g.logs.forEach(l => { const m = String(l.note || '').match(/^((?:@[^\s@]+ )+)/); if (m) m[1].trim().split(/\s+/).forEach(x => { const p = S.boot.people.find(q => '@' + q.name === x); if (p) add(p.email, '지정했던 사람'); }); });
    return out.slice(0, 8);
  }
  function rqToHtml(g) {
    const r = g.req, w = rqWho(g);
    return `<div class="cmt-to" id="cmt-to"><span class="cmt-to-h">${icon('bell')} 댓글로 알릴 사람 (플로우 오토봇)</span>${w.map(x => `<label class="cmt-tg"><input type="checkbox" name="cmt-to" value="${esc(x.e)}"><b>@${esc(person(x.e).name)}</b><small class="tm">${esc(x.tag)}</small></label>`).join('')}<button type="button" class="btn sm cmt-add" data-a="cmt-pick">＋ 사람 지정</button><small class="sub">고른 사람에게 이 댓글이 오토봇 메시지로 바로 가요. 다른 사람은 [＋ 사람 지정]이나 댓글 칸에 @를 쳐서 인명부에서 찾아요.</small>${g.canManage ? `<label class="rq-done"><input type="checkbox" id="rq-done"><b>개선완료로 공유</b><small>${r.status === '반영완료' ? "업데이트 내용을 '개선 완료' 알림으로 보내요" : '상태가 반영완료로 바뀌고 이 댓글이 반영 내용이 돼요 (요청자에게도 알림)'}</small></label>` : ''}</div>`;
  }
  function reqSheet(x) {
    x = x || { reqId: '', title: '', type: '개선', area: '지출결의서', priority: '보통', body: '' };
    const opt = (list, v) => list.map(t => `<option ${t === v ? 'selected' : ''}>${t}</option>`).join('');
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet">${icon('x')}</button><b>${x.reqId ? '요청 수정' : '새 개선 요청'}</b></div>
      <div class="pb" id="rqed"><label class="fl req"><span>제목</span><input name="title" maxlength="120" value="${esc(x.title)}" placeholder="예: 지출결의서 지급일을 달력으로 고르고 싶어요"></label>
        <div class="two"><label class="fl"><span>유형</span><select name="type">${opt(RQ_TYPES, x.type)}</select></label><label class="fl"><span>어느 부분</span><select name="area">${opt(RQ_AREAS, x.area)}</select></label></div>
        <label class="fl"><span>우선순위</span><select name="priority">${opt(['높음', '보통', '낮음'], x.priority)}</select></label>
        <label class="fl req"><span>내용 (어떤 점이 불편한지, 어떻게 바뀌면 좋을지)</span><textarea name="body" rows="8">${esc(x.body)}</textarea></label></div>
      <div class="pa"><button class="btn" data-a="close-sheet">취소</button><button class="btn pri" data-a="rq-save" data-q="${esc(x.reqId)}">${x.reqId ? '저장' : '등록'}</button></div>`);
  }

  // ---------- 규칙·매뉴얼 화면 ----------
  async function renderRules(focusId) {
    S.view = 'rules'; markNav(); closePanel();
    const fresh = await run(() => api('guides'));
    if (fresh) S.boot.guides = fresh;
    const g = G(), byId = id => g.list.find(x => x.guideId === id);
    const logs = g.logs.slice(0, 8).map(l => { const x = byId(l.guideId); return `<li><b>${day(l.at)}</b> ${esc(x ? x.title : l.guideId)} · ${esc(l.note)} <small>${esc(l.byName)}</small></li>`; }).join('');
    $('#main').innerHTML = `<div class="tb"><h2>규칙·매뉴얼</h2><span class="grow"></span>${g.canEdit ? '<button class="btn sm pri" data-a="g-new">+ 새 규칙</button>' : ''}</div>
      <p class="hint">지출결의서 작성 기준입니다. 규칙이 바뀌면 여기서 바로 고치고, 작성 화면에도 자동으로 반영돼요. ${g.canEdit ? '(관리자·재무는 각 규칙의 ‘고치기’로 수정, 변경 이력이 남아요)' : ''}</p>
      ${logs ? `<div class="rlog"><h4>최근 바뀐 규칙</h4><ul>${logs}</ul></div>` : ''}
      <div class="rules">${g.list.map(x => `<details class="rcard" id="r-${esc(x.guideId)}" ${focusId === x.guideId || (!focusId && !x.expType) ? 'open' : ''}>
        <summary><span class="rt">${esc(x.title)}${isNew(x.updatedAt) ? '<span class="newb">NEW</span>' : ''}</span><small>${esc(tk(x.summary))}</small><small class="rv">v${esc(x.version)} · ${day(x.updatedAt)} · ${esc(x.updatedBy)}</small></summary>
        <div class="rb">${md(x.body)}
          ${(x.checklist || []).length ? `<h5>상신 전 체크</h5><ul class="ck">${x.checklist.map(t => `<li>${esc(tk(t))}</li>`).join('')}</ul>` : ''}
          ${x.template ? `<h5>본문 양식</h5><pre>${esc(tk(x.template))}</pre>` : ''}
          <div class="ra">${x.template ? `<button class="btn sm" data-a="g-copy" data-g="${esc(x.guideId)}">양식 복사</button>` : ''}${g.canEdit ? `<button class="btn sm" data-a="g-edit" data-g="${esc(x.guideId)}">고치기</button>` : ''}</div></div></details>`).join('')}</div>`;
    if (focusId) { const el = $('#r-' + focusId); if (el) el.scrollIntoView({ block: 'start' }); }
  }
  async function loadReqs() { if (!S.rq.loaded) { const r = await run(() => api('requests')); if (r) { S.rq.items = r.items; S.rq.loaded = true; } } }
  function guideEditor(x) {
    x = x || { guideId: '', title: '', summary: '', body: '', checklist: [], template: '', titleFormat: '', evidence: '', formId: 'EXP', expType: '' };
    const types = ((formOf('EXP') || { fields: [] }).fields.find(f => f.key === 'expType') || { options: [] }).options;
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet">${icon('x')}</button><b>${x.guideId ? '규칙 고치기' : '새 규칙'}</b></div>
      <div class="pb" id="ged">
        <label class="fl req"><span>제목</span><input name="title" value="${esc(x.title)}"></label>
        <label class="fl"><span>적용 대상 (지출 유형)</span><select name="expType"><option value="">공통 (모든 지출결의서)</option>${types.map(t => `<option ${t === x.expType ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="fl"><span>한 줄 요약</span><input name="summary" value="${esc(x.summary)}"></label>
        <label class="fl"><span>본문 (## 제목, - 항목, **굵게**)</span><textarea name="body" rows="14">${esc(x.body)}</textarea></label>
        <label class="fl"><span>상신 전 체크 (한 줄에 하나)</span><textarea name="checklist" rows="5">${esc((x.checklist || []).join('\n'))}</textarea></label>
        <div class="two"><label class="fl"><span>제목 형식</span><input name="titleFormat" value="${esc(x.titleFormat)}"></label>
          <label class="fl"><span>추천 증빙방식</span><input name="evidence" value="${esc(x.evidence)}"></label></div>
        <label class="fl"><span>본문 양식 ({ } 부분을 작성자가 채움)</span><textarea name="template" rows="8">${esc(x.template)}</textarea></label>
        <label class="fl"><span>관련 개선 요청 (고르면 저장할 때 자동으로 ‘반영완료’)</span><select name="reqId"><option value="">없음</option>${(S.rq.items || []).filter(r => RQ_OPEN.includes(r.status)).map(r => `<option value="${esc(r.reqId)}">${esc(r.no)} ${esc(r.title)}</option>`).join('')}</select></label>
        <label class="fl req"><span>무엇이 바뀌었나요? (변경 이력에 남고 모두에게 보여요)</span><input name="note" placeholder="예: 개인 지급일 5일·20일 → 10일·25일로 변경"></label>
      </div>
      <div class="pa"><button class="btn" data-a="close-sheet">취소</button><button class="btn pri" data-a="g-save" data-g="${esc(x.guideId)}">저장</button></div>`);
  }

  // ---------- 공개 범위·공유 ----------
  const keyName = k => {
    const t = k.slice(0, 1), v = k.slice(2);
    if (t === 'u') return person(v).name;
    if (t === 't') { const x = (S.boot.teams || []).find(y => y.teamId === v); return x ? x.name : v; }
    const o = (S.boot.orgs || []).find(y => y.orgId === v); return o ? o.name + ' 전체' : v;
  };
  const keyKind = k => ({ u: '사람', t: '부서', o: '사업장' }[k.slice(0, 1)]);
  const defVisLabel = () => VISS[S.boot.defaultVis] || '';
  function shareChips(list) { return list.length ? list.map(k => `<span class="pchip">${esc(keyKind(k))} · ${esc(keyName(k))}<button type="button" data-sx="${esc(k)}">${icon('x')}</button></span>`).join('') : '<small>추가로 공유한 대상이 없습니다</small>'; }
  function shareDialog(cur) {
    return new Promise(res => {
      const d = $('#dlg'), st = { v: cur.visibility || '', w: (cur.shareWith || []).slice() };
      d.onclick = null;
      d.innerHTML = `<div class="dlg"><h3>공개 범위·공유</h3>
        <label class="fl"><span>누가 볼 수 있나요</span><select id="sv"><option value="">기본 (${esc(defVisLabel())})</option>${Object.keys(VISS).map(k => `<option value="${k}">${esc(VISS[k])}</option>`).join('')}</select></label>
        <p class="sub" style="margin:4px 0 0">결재선·참조자, 대표·재무·최고관리자는 항상 볼 수 있어요.</p>
        <h4>추가로 공유할 대상</h4><div class="chips" id="sc"></div>
        <input id="sq" placeholder="사업장, 부서, 사람 이름으로 찾기" autocomplete="off" style="margin-top:8px"><div id="sl" class="plist" style="max-height:30vh"></div>
        <div class="row-btn"><button class="btn" data-x="1">취소</button><button class="btn pri" data-ok="1">적용</button></div></div>`;
      $('#sv', d).value = st.v;
      const draw = () => {
        $('#sc', d).innerHTML = shareChips(st.w);
        const q = $('#sq', d).value.trim();
        const items = [];
        (S.boot.orgs || []).forEach(o => items.push(['o:' + o.orgId, o.name + ' 전체', '사업장']));
        (S.boot.teams || []).forEach(t => items.push(['t:' + t.teamId, t.name, (S.boot.orgs.find(o => o.orgId === t.orgId) || {}).name || '']));
        S.boot.people.forEach(p => items.push(['u:' + p.email, p.name, (p.company || '') + ' · ' + (p.team || '') + ' ' + (p.title || '')]));
        const list = items.filter(x => !st.w.includes(x[0]) && (!q || (x[1] + x[2]).includes(q))).slice(0, 40);
        $('#sl', d).innerHTML = list.map(x => `<button type="button" class="pi" data-sa="${esc(x[0])}"><b>${esc(x[1])}</b><span>${esc(x[2])}</span></button>`).join('') || '<div class="empty">찾는 대상이 없습니다</div>';
      };
      draw();
      $('#sq', d).oninput = draw;
      let done = false;
      d.onclick = e => {
        const x = e.target.closest('[data-sx]'), ad = e.target.closest('[data-sa]');
        if (x) { st.w = st.w.filter(k => k !== x.dataset.sx); draw(); }
        else if (ad) { st.w.push(ad.dataset.sa); draw(); }
        else if (e.target.closest('[data-ok]')) { done = true; d.close(); res({ visibility: $('#sv', d).value, shareWith: st.w }); }
        else if (e.target.closest('[data-x]')) d.close();
      };
      d.onclose = () => { if (!done) res(null); };
      d.showModal();
    });
  }
  function drawCmpShare() {
    const el = $('#c-share'); if (!el) return;
    const c = S.cmp;
    el.innerHTML = `<span class="chip">${icon('shield')} ${esc(c.visibility ? VISS[c.visibility] : '기본 · ' + defVisLabel())}</span>${(c.shareWith || []).map(k => `<span class="chip">${esc(keyKind(k))} · ${esc(keyName(k))}</span>`).join('')}<button type="button" class="btn sm" data-a="c-share">바꾸기</button>`;
  }
  function formDialog(title, html, ok) {
    return new Promise(res => {
      const d = $('#dlg'); d.onclick = null;
      d.innerHTML = `<form method="dialog" class="dlg"><h3>${esc(title)}</h3>${html}<div class="row-btn"><button value="" class="btn" formnovalidate>취소</button><button value="ok" class="btn pri">${esc(ok || '저장')}</button></div></form>`;
      d.onclose = () => res(d.returnValue === 'ok' ? Object.fromEntries(new FormData($('form', d))) : null);
      d.returnValue = ''; d.showModal();
    });
  }
  const teamOpts = (sel, only) => (S.boot.orgs || []).map(o => `<optgroup label="${esc(o.name)}">${S.boot.teams.filter(t => t.orgId === o.orgId && (!only || only === t.orgId)).map(t => `<option value="${esc(t.teamId)}" ${t.teamId === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');

  // ---------- 대시보드 ----------
  const bar = (v, max, cls) => `<span class="dh-bar"><i class="${cls || ''}" style="width:${max ? Math.max(3, Math.round(v / max * 100)) : 0}%"></i></span>`;
  const nd = n => n >= 7 ? 'bad' : n >= 3 ? 'warn' : '';
  const dn = n => n > 0 ? n + '일째' : '오늘부터';
  // ---------- 대시보드: 내 할 일만 (회사 통계는 결재 현황 리포트) ----------
  async function renderDashboard() {
    S.view = 'dashboard'; markNav(); closePanel();
    if (S.dashPre) { S.dash = S.dashPre; S.dashPre = null; S.dsel = new Set(); drawDash(); return; } // 방금 boot 와 같이 받은 것
    if (S.dash) { S.dsel = new Set(); drawDash(); } // 지난번 화면을 먼저 보여 주고
    else $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div></div>';
    if (S.fromSnap) return; // 시작할 때는 boot 응답이 곧 새 값을 준다
    let d = null;
    try { d = S.dash ? await apiRun('dashboard') : await api('dashboard'); } catch (e) { if (!S.dash) toast(e.message, true); return; }
    if (!d || S.view !== 'dashboard') return;
    S.dash = d; S.dsel = new Set(); drawDash(); saveSnap();
  }
  const isShp = x => x.formId === 'SHP';
  function drawDash() {
    const d = S.dash, m = d.me;
    if (S.dtab !== 'cc') S.dtab = 'mine'; // 아래 상자는 내가 올린 문서 / 참조
    const tab = S.dtab;
    // 순서: 지출결의서 → 기안서 → 출고요청서 (사용자 요청 2026-12-06)
    const fRank = f => f.formId === 'EXP' ? 0 : f.formId === 'SHP' ? 2 : 1;
    const forms = (S.boot.forms || []).slice().sort((a, b) => fRank(a) - fRank(b));
    const newBtns0 = forms.map((f, i) => `<button class="btn sm ${i === 0 ? 'pri' : ''}" data-a="dash-new" data-f="${esc(f.formId)}">+ ${esc(f.name)}</button>`).join('');
    const newBtns = newBtns0;
    const k = (key, label, n, sub, cls, short) => `<button type="button" class="dk ${cls || ''}" data-a="dash-tab" data-t="${key}"><small><span class="lg">${label}</span><span class="sh">${short || label}</span></small><b>${n}<i>건</i></b><span>${sub}</span></button>`;
    const rejN = d.myDocs.filter(x => x.status === 'rejected').length;
    const late = n => n >= 2 ? `<span class="dl-late">대기 ${n}일</span>` : (n === 1 ? '<span class="dl-wait">어제부터</span>' : '<span class="dl-wait">오늘</span>');
    const amt = x => x.amount ? ` · ${won(x.amount)}` : '';
    const chip = x => `<span class="chip k-${esc(x.formId === 'SHP' ? '출고' : x.formId === 'EXP' ? '지출' : '기안')}">${esc(x.formName)}</span>`;
    // 왼쪽: 결재할 문서
    const shp = d.todo.filter(isShp);
    const bulk = shp.length ? `<div class="dl-bulk"><label class="ck"><input type="checkbox" data-a="dash-ckall" ${S.dsel.size && S.dsel.size === shp.length ? 'checked' : ''}> 출고요청서 ${shp.length}건 전체 선택</label><span class="grow"></span><button class="btn sm pri" data-a="dash-bulk" ${S.dsel.size ? '' : 'disabled'}>선택 ${S.dsel.size}건 승인</button></div>` : '';
    const todoRows = d.todo.length ? d.todo.map(x => `<div class="dl-row">
        ${isShp(x) ? `<label class="ck"><input type="checkbox" data-a="dash-ck" data-id="${esc(x.docId)}" ${S.dsel.has(x.docId) ? 'checked' : ''}></label>` : '<span></span>'}
        <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
          <div class="dl-meta">${chip(x)}<span class="dl-role">${esc(x.role)}</span><span>기안 ${esc(x.authorName)}${amt(x)}</span>${late(x.days)}${x.others.length ? `<span>함께 결재: ${x.others.map(esc).join(', ')}</span>` : ''}${x.approved.length ? `<span>승인함: ${x.approved.map(esc).join(', ')}</span>` : ''}</div></a>
        <div class="dl-act">${isShp(x) ? `<button class="btn sm bad" data-a="dash-reject" data-id="${esc(x.docId)}">반려</button><button class="btn sm pri" data-a="dash-approve" data-id="${esc(x.docId)}">${icon('check')} 승인</button>` : `<a class="btn sm" href="#/doc/${esc(x.docId)}">${x.coop ? '열어서 협조' : '열어서 결재'}</a>`}</div></div>`).join('')
      : '<div class="dl-empty">결재할 문서가 없어요</div>';
    // 오른쪽: 결재 완료된 문서 (최근 2주)
    const doneRows = (d.done || []).length ? d.done.map(x => `<div class="dl-row dl-row2">
        <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
          <div class="dl-meta">${chip(x)}${x.mine ? '<span class="dl-role">내가 올림</span>' : ''}${x.iApproved ? '<span class="dl-ok">내가 결재</span>' : ''}<span>기안 ${esc(x.authorName)}${amt(x)}</span><span class="dl-done">${day(x.doneAt)} 완료</span></div></a></div>`).join('')
      : '<div class="dl-empty">최근 2주 동안 결재 완료된 문서가 없어요</div>';
    // 맨 위: 결재 승인 전 문서 전체 (내가 볼 수 있는 진행 중 문서, 사용자 요청 2026-12-07)
    const wl = d.waiting || [];
    const waitRows = wl.length ? wl.map(x => `<div class="dl-row"><span></span>
        <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
          <div class="dl-meta">${chip(x)}${x.myTurn ? '<span class="dl-role">내 차례</span>' : ''}${x.mine ? '<span class="dl-role">내가 올림</span>' : ''}<span>기안 ${esc(x.authorName)}${x.team ? ' · ' + esc(x.team) : ''}${amt(x)}</span><span>남은 결재: <b class="dl-pn">${(x.pending || []).map(p => esc(p.name) + (p.label && p.label !== '결재' && p.label !== '승인' ? '(' + esc(p.label) + ')' : '')).join(', ') || '-'}</b></span>${late(x.days)}${(x.approved || []).length ? `<span class="dl-ok">승인함: ${x.approved.map(esc).join(', ')}</span>` : ''}${x.submittedAt ? `<span>${dtm(x.submittedAt)} 상신</span>` : ''}</div></a>
        <div class="dl-act">${x.myTurn ? `<a class="btn sm pri" href="#/doc/${esc(x.docId)}">결재하기</a>` : ''}</div></div>`).join('')
      : '<div class="dl-empty">결재 승인 전인 문서가 없어요</div>';
    // 아래: 내가 올린 문서 / 참조
    let body = '';
    if (tab === 'mine') {
      body = d.myDocs.length ? d.myDocs.map(x => x.status === 'rejected' ? `<div class="dl-row"><span></span>
          <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
            <div class="dl-meta">${chip(x)}<span class="dl-late">반려</span><span>${esc(x.rejectBy)}${x.rejectNote ? ': "' + esc(x.rejectNote) + '"' : ''}</span><span>${day(x.at)}</span></div></a>
          <div class="dl-act"><button class="btn sm pri" data-a="dash-recopy" data-id="${esc(x.docId)}">고쳐서 다시 올리기</button></div></div>`
        : `<div class="dl-row"><span></span>
          <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
            <div class="dl-meta">${chip(x)}<span>남은 결재: ${x.pending.map(p => esc(p.name) + (p.label && p.label !== '결재' && p.label !== '승인' ? '(' + esc(p.label) + ')' : '')).join(', ') || '-'}</span>${late(Math.max(0, ...x.pending.map(p => p.days)))}${x.digest ? '<span>최정우 대표님은 12시·16시에 모아서 알림</span>' : ''}</div></a>
          <div class="dl-act"></div></div>`).join('')
        : '<div class="dl-empty">진행 중이거나 반려된 내 문서가 없어요</div>';
    } else {
      body = d.cc.length ? d.cc.map(x => `<div class="dl-row"><span></span>
          <a class="dl-main" href="#/doc/${esc(x.docId)}"><b>${esc(x.title || '(제목 없음)')}</b>
            <div class="dl-meta">${chip(x)}<span class="badge b-${x.status}">${ST[x.status] || x.status}</span><span>기안 ${esc(x.authorName)}${amt(x)}</span><span>${day(x.at)}</span></div></a>
          <div class="dl-act"></div></div>`).join('')
        : '<div class="dl-empty">최근 30일 참조된 문서가 없어요</div>';
    }
    $('#main').innerHTML = `<div class="tb dash-tb"><h2>${esc(S.boot.me.name)}님, 오늘 할 일<small>${d.reportable ? '회사 전체 현황은 <a href="#/report">결재 현황 리포트</a>에서' : '내 결재 · 내가 올린 문서'}</small></h2><div class="dash-new">${newBtns}</div></div>
      ${dashSearch()}
      <div class="dk-row">
        ${k('todo', '결재할 문서', m.todo, m.todo ? (m.oldest >= 2 ? '가장 오래된 것 ' + m.oldest + '일째' : '오늘 처리하면 돼요') : '밀린 결재가 없어요', m.todo ? 'hot' : '')}
        ${k('mine', '내가 올려서 진행 중', m.progress, '누가 남았는지 아래에서 확인', '', '내 문서 진행')}
        ${k('mine', '반려 · 다시 올릴 것', rejN, '최근 30일', rejN ? 'warn' : '', '반려됨')}
      </div>
      <section class="dl-box" id="dash-wait"><h3 class="dl-h">결재 승인 전 문서 <small>진행 중 전체 · 오래 기다린 순</small><em>${d.waitingTotal != null ? d.waitingTotal : wl.length}</em><a href="#/box/allprogress">전체 진행 중 ›</a></h3><div class="dl-scroll">${waitRows}</div></section>
      <div class="dl-two">
        <section class="dl-box" id="dash-todo"><h3 class="dl-h">결재할 문서 <em>${d.todo.length}</em><a href="#/box/todo">결재 대기함 ›</a></h3>${bulk}${todoRows}</section>
        <section class="dl-box" id="dash-done"><h3 class="dl-h">결재 완료된 문서 <small>최근 2주</small><em class="g">${(d.done || []).length}</em><a href="#/box/alldone">전체 보기 ›</a></h3>${doneRows}</section>
      </div>
      <section class="dl-box" id="dash-mine">
        <div class="dl-tabs"><button class="${tab === 'mine' ? 'on' : ''}" data-a="dash-tab" data-t="mine">내가 올린 문서 <em>${d.myDocs.length}</em></button><button class="${tab === 'cc' ? 'on' : ''}" data-a="dash-tab" data-t="cc">참조 <em>${d.cc.length}</em></button></div>
        ${body}
      </section>`;
  }
  async function dashAfter(msg) { toast(msg); const d = await run(() => api('dashboard')); if (d) { S.dash = d; S.dsel = new Set(); drawDash(); saveSnap(); const c = await api('list', { box: 'todo', limit: 1 }).catch(() => null); if (c && c.counts) { S.boot.counts = c.counts; renderBoxes(); } } }

  // ---------- 결재 현황 리포트 (대표·재무·최고관리자) ----------
  async function renderReport() {
    S.view = 'report'; markNav(); closePanel();
    $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div></div>';
    const d = await run(() => api('report'));
    if (!d) return;
    const mx = Math.max(1, ...d.months.map(x => x.done)), px = Math.max(1, ...d.people.map(p => p.maxDays)), tx = Math.max(1, ...d.types.map(t => t.amount));
    const who = p => `<em class="${nd(p.days)}">${esc(p.name)} ${dn(p.days)}</em>`;
    $('#main').innerHTML = `<div class="tb"><h2>결재 현황 리포트<small>대표 · 재무 · 최고관리자만 · ${d.scope === 'all' ? '전체 문서' : '볼 수 있는 문서'} ${d.total}건 기준 (예시·복사 문서 제외)</small></h2></div>
      <div class="dh-kpi">
        <a href="#/box/alldone" class="dh-k"><small>완료 (누적)</small><b>${d.all.done}<i>건</i></b><span>전체 기간</span></a>
        <a href="#/box/alldone" class="dh-k"><small>이번 달 완료</small><b>${d.all.doneMonth}<i>건</i></b><span>이번 달 최종 승인</span></a>
        <a href="#/box/allprogress" class="dh-k"><small>지금 진행 중</small><b>${d.all.progress}<i>건</i></b><span>결재 중인 문서</span></a>
        <a href="#/box/allrejected" class="dh-k"><small>반려 · 회수 (누적)</small><b>${d.all.rejected}<i>건</i></b><span>전체 기간</span></a>
      </div>
      <div class="dh-grid">
        <section class="dh-card wide"><h3>결재가 밀린 문서 <small>진행 중 ${d.waitingTotal}건 · 오래된 순</small></h3>${d.waiting.length ? d.waiting.map(x => `<a class="dh-row" href="#/doc/${esc(x.docId)}"><div><b>${esc(x.title || '(제목 없음)')}</b><small>${esc(x.docNo)} · ${esc(x.authorName)} · ${esc(x.formName)}</small></div><span class="dh-who">${x.pending.map(who).join('')}</span></a>`).join('') : '<div class="empty sm">진행 중인 문서가 없습니다</div>'}</section>
        <section class="dh-card"><h3>결재 안 한 사람 <small>막대 = 가장 오래 기다린 일수</small></h3>${d.people.length ? d.people.map(p => `<div class="dh-line"><b>${esc(p.name)}</b>${bar(p.maxDays, px, nd(p.maxDays))}<span>${p.pending}건 · 최대 ${p.maxDays}일</span></div>`).join('') : '<div class="empty sm">미결이 없습니다</div>'}</section>
        <section class="dh-card"><h3>사업장별</h3><div class="dh-orgs">${d.orgs.map(o => `<div><b>${esc(o.name)}</b><small>진행 ${o.progress} · 완료 ${o.done} · 반려 ${o.rejected}</small><span>이번 달 완료 금액 ${man(o.amountMonth)}원</span></div>`).join('') || '<div class="empty sm">자료 없음</div>'}</div>
          <h4>부서별</h4>${d.teams.map(t => `<div class="dh-line"><b>${esc(t.name)}<small>${esc(t.org)}</small></b><span>진행 ${t.progress} · 완료 ${t.done}${t.rejected ? ' · 반려 ' + t.rejected : ''}</span></div>`).join('')}</section>
        <section class="dh-card"><h3>월별 완료 건수 <small>최근 6개월</small></h3>${d.months.map(x => `<div class="dh-line"><b>${esc(x.ym.slice(2).replace('-', '.'))}</b>${bar(x.done, mx)}<span>${x.done}건 · ${man(x.amount)}원</span></div>`).join('')}</section>
        <section class="dh-card"><h3>이번 달 유형별 금액</h3>${d.types.length ? d.types.map(t => `<div class="dh-line"><b>${esc(t.type)}</b>${bar(t.amount, tx, 'ok')}<span>${t.n}건 · ${man(t.amount)}원</span></div>`).join('') : '<div class="empty sm">이번 달 완료 문서가 없습니다</div>'}</section>
        <section class="dh-card wide"><h3>최근 완료된 문서 <a href="#/box/alldone">전체 보기 ›</a></h3>${d.doneRecent.length ? d.doneRecent.map(x => `<a class="dh-row" href="#/doc/${esc(x.docId)}"><div><b>${esc(x.title || '(제목 없음)')}</b><small>${esc(x.formName)} · ${esc(x.authorName)} · ${esc(x.org)} ${esc(x.team)}${x.amount ? ' · ' + won(x.amount) : ''}</small></div><span class="dh-days ok">${day(x.doneAt)} 완료</span></a>`).join('') : '<div class="empty sm">아직 완료된 문서가 없습니다</div>'}</section>
      </div>`;
  }

  // ---------- 조직·인원 ----------
  // 관리자의 '조직도'는 곧 인원 편집 화면 (드롭다운으로 고르고 전체 저장). 일반 사용자는 보기만.
  /** 일반 화면: 조직도(읽기 전용) · 내 알림 / 관리자 모드(최고관리자만): 인원 관리 · 부서·공유 설정 · 퇴사자·인원 이력 · 알림 연결 상태 */
  const ORG_TABS = [['chart', '조직도'], ['notify', '내 알림']];
  const ADMIN_TABS = [['people', '인원 관리 · 승인'], ['settings', '부서·공유 설정'], ['pay', '사업장 결제수단'], ['hr', '인사 정보 · 직인'], ['history', '퇴사자 · 인원 이력'], ['notify', '알림 연결 상태']];
  const HR_TABS = [['hr', '인사 정보 · 직인']];
  async function renderOrg(tab, admin) {
    if (admin === undefined) admin = !!S.org.admin;
    const hrOnly = !isMe('admin') && !!(S.boot && S.boot.canHr);
    const adm = admin && (isMe('admin') || hrOnly);
    if (admin && !adm) { location.replace('#/org'); return; }
    S.org.admin = adm;
    const TABS = adm ? (hrOnly ? HR_TABS : ADMIN_TABS) : ORG_TABS;
    if (!adm && tab === 'people') tab = 'chart';
    tab = TABS.some(t => t[0] === tab) ? tab : TABS[0][0];
    if (adm && location.hash !== '#/admin/' + tab) history.replaceState(null, '', '#/admin/' + tab);
    S.view = adm ? 'admin' : 'org'; S.org.tab = tab; markNav(); closePanel();
    $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div></div>';
    const ch = await run(() => api('orgChart'));
    if (!ch) return;
    S.org.chart = ch;
    if (adm && (tab === 'people' || tab === 'history')) { const u = await run(() => api('adminUsers')); if (!u) return; S.org.users = u; S.org.edits = {}; S.org.sel = new Set(); }
    S.org.ns = null;
    if (adm && tab === 'notify') S.org.ns = await run(() => api('notifyStatus'));
    if (adm && tab === 'settings') S.org.ds = await run(() => api('drivesStatus'));
    if (adm && tab === 'pay') S.org.pm = await run(() => api('payMasterGet'));
    if (adm && tab === 'hr') { S.org.hr = await run(() => api('hrList')); S.org.cq = await run(() => api('certQueue')); }
    const pend = ch.pending || 0;
    $('#main').innerHTML = `<div class="tb"><h2>${adm ? icon('shield') + ' 관리자 모드' : '조직도'}<small>${adm ? '최고관리자만 들어올 수 있어요' + (pend ? ' · 승인 대기 ' + pend + '명' : '') : '우리 회사 사업장 · 부서 · 구성원'}</small></h2></div>
      <div class="tabs${adm ? ' admintabs' : ''}">${TABS.map(t => `<a href="#/${adm ? 'admin' : 'org'}/${t[0]}" class="${t[0] === tab ? 'on' : ''}">${t[1]}${t[0] === 'people' && pend ? `<em>${pend}</em>` : ''}</a>`).join('')}</div>
      <div id="orgbody"></div>`;
    (adm ? ({ people: drawPeople, settings: drawOrgSettings, pay: drawPay, hr: drawHr, history: drawHistory, notify: drawNotify })[tab] : ({ chart: drawOrgChart, notify: drawNotify })[tab])();
  }
  /** 사업장(위) → 팀(아래, 가지처럼 수평 연결) 조직도. memberFn으로 구성원 한 줄을 그린다 */
  /** 팀 안에서 직급 높은 사람이 위로: 대표·원장 > 실장·소장 > 부장 > 팀장 > 차장 > 부팀장 > 과장 > 반장 > 대리 > 주임 > 사원, 같으면 부서장 먼저, 퇴사자는 맨 아래 */
  const TITLE_RANK = { '대표': 100, '원장': 100, '실장': 90, '소장': 90, '부장': 80, '팀장': 75, '차장': 70, '부팀장': 65, '과장': 60, '반장': 55, '대리': 40, '주임': 30, '사원': 20 };
  const sortMembers = list => list.slice().sort((a, b) => ((a.status === 'left') - (b.status === 'left')) || ((TITLE_RANK[b.title] || 0) - (TITLE_RANK[a.title] || 0)) || ((b.isLeader ? 1 : 0) - (a.isLeader ? 1 : 0)) || String(a.name || '').localeCompare(String(b.name || ''), 'ko'));
  function orgTreeHtml(o, memberFn, byTeam, filtered) {
    const teams = o.teams.filter(t => !filtered || (byTeam[t.teamId] || []).length);
    if (!teams.length) return '';
    const total = teams.reduce((n, t) => n + (byTeam[t.teamId] || []).filter(m => m.status !== 'left').length, 0);
    return `<section class="otree-box"><div class="oscroll"><div class="otree">
      <div class="otn root"><b>${esc(o.name)}</b><small>${esc(o.fullName)} · 문서 기본 공개: ${esc(VISS[o.defaultVisibility] || '')}</small>${o.managed && o.managed.length ? `<small>관리 대상: ${o.managed.map(esc).join(' · ')}</small>` : ''}<em>${total}명</em></div>
      <ul>${teams.map(t => { const ms = sortMembers(byTeam[t.teamId] || []); return `<li><div class="otn team"><div class="th"><b>${esc(t.name)}</b><small>${ms.filter(m => m.status !== 'left').length}명</small></div>${ms.map(memberFn).join('') || '<small class="none">구성원 없음</small>'}</div></li>`; }).join('')}</ul></div></div></section>`;
  }
  function drawOrgChart() {
    const ch = S.org.chart;
    const mem = m => `<div class="oc-m ${m.status === 'pending' ? 'pend' : ''}"><span>${esc(m.name)}${m.isLeader ? ' <i>부서장</i>' : ''}</span><small>${esc(m.title || '')}${m.status === 'pending' ? ' · 승인 대기' : ''}</small></div>`;
    $('#orgbody').innerHTML = ch.orgs.map(o => { const by = {}; o.teams.forEach(t => { by[t.teamId] = t.members; }); return orgTreeHtml(o, mem, by, false); }).join('');
  }
  /** v0.16 관리자 모드 '인사 정보 · 직인': 직인 이미지(최고관리자가 직접 올림) + 사람별 입사일·증명서 회사 (재직증명서에 찍힘) */
  /** v0.17 인사팀 '재직증명서 신청' 접수함: 접수된 것 먼저. 발급 승인 한 번이면 PDF 생성 + 신청자에게 메일 */
  function certQueueHtml() {
    const q = S.org.cq;
    if (!q) return '';
    const waiting = q.list.filter(r => r.status === '접수').length;
    const rows = q.list.map(r => `<tr><td>${esc(r.requesterName)}</td><td>${esc(r.company || '')} ${esc(r.team || '')}</td><td>${esc(r.purpose)}</td><td>${esc(r.recipient)}</td><td>${esc(String(r.createdAt || '').slice(0, 10))}</td><td>${r.status === '접수' ? `<button class="btn pri sm" data-a="cert-issue" data-id="${esc(r.reqId)}">발급 승인</button>` : `<small>발급 · ${esc(r.issuedByName)} · ${esc(String(r.issuedAt || '').slice(0, 10))}</small>`}</td></tr>`).join('');
    return `<section class="card" style="padding:14px;margin-bottom:14px">
      <h3>재직증명서 신청 접수 ${waiting ? `<small style="color:#c50">${waiting}건 대기</small>` : '<small>대기 없음</small>'}</h3>
      <p class="hint">신청 내용만 보여요. 발급 승인을 누르면 직인이 찍힌 PDF가 만들어지고 신청자에게 메일이 가요.</p>
      ${q.list.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>신청자</th><th>소속</th><th>용도</th><th>제출처</th><th>신청일</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="hint">접수된 신청이 없어요.</p>'}
    </section>`;
  }

  /** v0.17 재직증명서 신청 창: 용도·제출처만 적는다. 내 신청에서 발급된 PDF를 받는다 */
  async function certDialog() {
    const mine = await run(() => api('certMine'));
    if (!mine) return;
    const st = r => r.status === '발급완료' ? `<span class="badge ok">발급 완료</span> <button class="btn sm" data-a="cert-dl" data-id="${esc(r.reqId)}">PDF 받기</button>` : '<span class="badge">접수됨 · 발급 대기</span>';
    const list = mine.list.length ? '<ul style="list-style:none;padding:0;margin:0">' + mine.list.map(r => `<li style="padding:8px 0;border-top:1px solid #eee"><b>${esc(r.purpose)}</b> · ${esc(r.recipient)}<br><small>${esc(String(r.createdAt || '').slice(0, 10))} 신청</small> ${st(r)}</li>`).join('') + '</ul>' : '<p class="hint">아직 신청한 내역이 없어요.</p>';
    const dlg = $('#dlg');
    if (dlg.open && dlg.close) dlg.close();
    dlg.innerHTML = `<div style="width:100%;box-sizing:border-box;padding:4px">
      <h3 style="margin:0 0 4px">재직증명서 신청</h3>
      <p class="hint" style="margin:0 0 12px">용도와 제출처만 적으면 인사팀에 접수돼요. 결재선은 없고, 인사팀 누구나 먼저 승인하면 직인이 찍힌 PDF가 메일로 가고 여기서도 받을 수 있어요.</p>
      <label style="display:block;margin-bottom:8px">용도<br><input id="cert-purpose" maxlength="100" placeholder="예: 은행 대출 신청용" style="width:100%"></label>
      <label style="display:block;margin-bottom:8px">제출처<br><input id="cert-recipient" maxlength="100" placeholder="예: 국민은행 강남지점" style="width:100%"></label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin:12px 0"><button type="button" class="btn" id="cert-close">닫기</button><button type="button" class="btn pri" id="cert-go">신청하기</button></div>
      <h4 style="margin:12px 0 6px">내 신청</h4>
      ${list}
    </div>`;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    $('#cert-close').onclick = () => dlg.close ? dlg.close() : dlg.removeAttribute('open');
    $('#cert-go').onclick = async () => {
      const p = $('#cert-purpose').value.trim(), rc = $('#cert-recipient').value.trim();
      if (!p || !rc) { alert('용도와 제출처를 적어 주세요'); return; }
      const ok = await run(() => api('certRequest', { purpose: p, recipient: rc }));
      if (ok) { toast('신청했어요. 인사팀이 발급하면 여기서 받을 수 있어요'); certDialog(); }
    };
  }

  function drawHr() {
    const d = S.org.hr;
    if (!d) { $('#orgbody').innerHTML = '<div class="empty">불러오지 못했어요</div>'; return; }
    const rows = d.people.filter(p => p.status !== 'left').map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.team || '')}</td><td>${esc(p.title || '')}</td><td><input type="date" class="hr-d" value="${esc(p.hireDate)}"></td><td><select class="hr-c"><option value="">(회사 선택)</option>${(d.companies || []).map(x => `<option value="${esc(x.name)}" ${x.name === p.certCompany ? 'selected' : ''}>${esc(x.name)} (대표 ${esc(x.ceo)})</option>`).join('')}</select></td><td><button class="btn sm hr-save" data-em="${esc(p.email)}">저장</button></td></tr>`).join('');
    const sealBox = isMe('admin') ? `<section class="card" style="padding:14px;margin-bottom:14px">
        <h3>직인 이미지 ${d.sealReady ? '<small style="color:#0a7">등록됨</small>' : '<small style="color:#c50">아직 없음</small>'}</h3>
        <p class="hint">PNG 또는 JPG, 2MB 이하. 배경이 투명한 PNG를 권장해요. 재직증명서 승인 뒤 자동으로 찍혀요.</p>
        <input type="file" id="seal-file" accept="image/png,image/jpeg"> <button class="btn pri sm" id="seal-up">직인 올리기</button>
      </section>` : '';
    const cqBox = certQueueHtml();
    $('#orgbody').innerHTML = `${cqBox}${sealBox}
      <section class="card" style="padding:14px">
        <h3>인사 정보 · 입사일</h3>
        <p class="hint">입사일이 없으면 재직증명서에 '미입력'으로 찍혀요. 값을 지우고 저장하면 비워져요.</p>
        <div class="tblwrap"><table class="tbl"><thead><tr><th>이름</th><th>부서</th><th>직급</th><th>입사일</th><th>증명서 회사</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      </section>`;
    const sb = $('#seal-up');
    if (sb) sb.onclick = async () => {
      const f = $('#seal-file').files[0];
      if (!f) { alert('파일을 고른 뒤 올려 주세요'); return; }
      if (f.size > 2 * 1024 * 1024) { alert('2MB 이하 이미지만 올릴 수 있어요'); return; }
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
      const ok = await run(() => api('sealUpload', { dataUrl }));
      if (ok) { S.org.hr.sealReady = true; drawHr(); }
    };
    document.querySelectorAll('.hr-save').forEach(b => b.onclick = async () => {
      const tr = b.closest('tr');
      const hd = tr.querySelector('.hr-d').value;
      const cc = tr.querySelector('.hr-c').value;
      const ok = await run(() => api('hrSet', { email: b.dataset.em, hireDate: hd, certCompany: cc }));
      if (ok) { b.textContent = '저장됨'; setTimeout(() => { b.textContent = '저장'; }, 1200); }
    });
  }
  // 권한은 자주 쓰는 조합을 드롭다운 하나로 고른다 (여러 개를 따로 체크하지 않음)
  const roleKey = r => (Array.isArray(r) ? r : String(r || '').split(',')).map(x => String(x).trim()).filter(Boolean).sort().join(',');
  const ROLE_PRESETS = [['', '일반 사용자'], ['admin', '최고관리자'], ['admin,decide', '최고관리자 + 전결'], ['ceo', '대표'], ['ceo,decide', '대표 + 전결'], ['finance', '재무'], ['finance,decide', '재무 + 전결'], ['decide', '전결 권한자'], ['viewAll', '전체 열람'], ['editor', '규칙 편집']].map(p => [roleKey(p[0]), p[1]]);
  const roleLabel = k => k ? k.split(',').map(x => (ROLE_DEFS.find(d => d[0] === x) || [x, x])[1]).join(' + ') : '일반 사용자';
  const origOf = u => ({ teamId: u.teamId || '', title: u.title || '', roles: roleKey(u.roles), leader: !!u.isLeader, status: u.status });
  const curOf = u => Object.assign(origOf(u), S.org.edits[u.email] || {});
  const sameV = (a, b) => ['teamId', 'title', 'roles', 'leader', 'status'].every(k => a[k] === b[k]);
  const STATUS_OPTS = [['pending', '승인 대기'], ['active', '사용'], ['left', '퇴사']];
  function peopleRows() {
    const fl = S.org.f, q = fl.q.trim();
    const rank = { pending: 0, active: 1, left: 2 };
    return S.org.users.filter(u => (!q || (u.name + u.email + u.title).includes(q)) && (!fl.org || u.orgId === fl.org) && (!fl.team || u.teamId === fl.team) && (!fl.st || u.status === fl.st))
      .sort((a, b) => (rank[a.status] - rank[b.status]) || String(a.orgId + a.teamId).localeCompare(b.orgId + b.teamId) || a.name.localeCompare(b.name));
  }
  const titleOpts = (t, none) => [['', none || '직급'], ...TITLES.map(x => [x, x]), ...(TITLES.includes(t) || !t ? [] : [[t, t]])].map(([v, l]) => `<option value="${esc(v)}" ${v === t ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const roleOpts = (k, none) => (none ? `<option value="__keep">${none}</option>` : '') + [...ROLE_PRESETS, ...(ROLE_PRESETS.some(p => p[0] === k) || none ? [] : [[k, roleLabel(k) + ' (현재)']])].map(([v, l]) => `<option value="${esc(v)}" ${!none && v === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  function drawPeople() {
    const fl = S.org.f, pend = S.org.users.filter(u => u.status === 'pending').length;
    $('#orgbody').innerHTML = `<p class="hint">조직도에서 바로 고칠 수 있어요. 부서·직급·권한·상태를 줄에서 드롭다운으로 고르면 <b>파란색</b>으로 표시되고, 맨 아래 <b>전체 저장</b> 한 번으로 모두 저장됩니다. 여러 명은 체크한 뒤 "선택에 일괄 적용"으로 한꺼번에 바꿀 수 있어요. 처음 로그인한 사람은 상태가 <b>승인 대기</b>이고, 상태를 "사용"으로 바꿔 저장하면 승인됩니다.</p>
      <div class="tools"><div class="q">${icon('search')}<input id="pf-q" type="search" placeholder="이름, 이메일 검색" value="${esc(fl.q)}"></div>
        <select id="pf-o"><option value="">모든 사업장</option>${S.boot.orgs.map(o => `<option value="${o.orgId}" ${fl.org === o.orgId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
        <select id="pf-t"><option value="">모든 부서</option>${S.boot.teams.filter(t => !fl.org || t.orgId === fl.org).map(t => `<option value="${t.teamId}" ${fl.team === t.teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        <select id="pf-s"><option value="">모든 상태</option>${STATUS_OPTS.map(([v, l]) => `<option value="${v}" ${fl.st === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="bulkbar"><b><span id="selN">0</span>명 선택</b><button class="btn sm" data-a="u-sel-all">보이는 사람 전체 선택/해제</button>
        <select id="bk-team"><option value="__keep">부서: 변경 안 함</option>${teamOpts('')}</select>
        <select id="bk-title">${'<option value="__keep">직급: 변경 안 함</option>' + TITLES.map(x => `<option>${x}</option>`).join('')}</select>
        <select id="bk-roles">${roleOpts('', '권한: 변경 안 함')}</select>
        <select id="bk-leader"><option value="__keep">부서장: 변경 안 함</option><option value="1">부서장으로</option><option value="0">부서장 해제</option></select>
        <select id="bk-status"><option value="__keep">상태: 변경 안 함</option>${STATUS_OPTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        <button class="btn sm pri" data-a="u-apply">선택에 일괄 적용</button><span class="grow"></span>${pend ? `<button class="btn sm" data-a="u-approve-all">대기 ${pend}명 전체 승인</button>` : ''}<button class="btn sm" data-a="u-add">+ 인원 추가</button></div>
      <div class="ulist" id="ulist"></div><div id="savebar"></div>`;
    $('#pf-q').oninput = () => { fl.q = $('#pf-q').value; drawPeopleList(); };
    $('#pf-o').onchange = e => { fl.org = e.target.value; fl.team = ''; drawPeople(); };
    $('#pf-t').onchange = e => { fl.team = e.target.value; drawPeopleList(); };
    $('#pf-s').onchange = e => { fl.st = e.target.value; drawPeopleList(); };
    drawPeopleList();
  }
  /** 퇴사자 기록: 퇴사 처리 때의 사업장·부서·직급·날짜 + 인원 변경 이력 */
  function leftBlock() {
    const left = (S.org.users || []).filter(u => u.status === 'left' && (u.leftAt || u.approvedAt)).sort((a, b) => String(b.leftAt || '').localeCompare(String(a.leftAt || '')));
    const d = s => { const t = Date.parse(s); return isNaN(t) ? '' : new Date(t + 9 * 3600e3).toISOString().slice(0, 10); };
    return `<details class="leftbox" id="leftbox" open><summary><b>퇴사자 기록</b> <small class="sub">${left.length}명 · 퇴사 처리 때의 부서가 그대로 남아요</small></summary>
      ${left.length ? `<table class="mini lefttbl"><tr><th>이름</th><th>퇴사 당시 사업장 · 부서</th><th>직급</th><th>퇴사 처리일</th><th>처리한 사람</th><th></th></tr>${left.map(u => `<tr><td><b>${esc(u.name)}</b><br><small class="sub">${esc(u.email)}</small></td><td>${esc(u.leftCompany || u.company || '')} · ${esc(u.leftTeam || u.team || '-')}</td><td>${esc(u.leftTitle || u.title || '')}</td><td>${esc(d(u.leftAt) || '(기록 전 퇴사)')}</td><td>${esc(u.leftBy === 'system' ? '플로우 조직도 (자동)' : u.leftBy ? person(u.leftBy).name : '')}</td><td><button type="button" class="btn sm" data-a="ulog" data-e="${esc(u.email)}">이력</button></td></tr>`).join('')}</table>` : '<p class="sub">아직 퇴사 처리된 사람이 없어요.</p>'}
      <div class="ulog-h"><b>인원 변경 이력</b> <small class="sub">승인 · 부서 이동 · 직급 변경 · 퇴사 · 복귀</small> <button type="button" class="btn sm" data-a="ulog" data-e="">최근 이력 보기</button></div><div id="ulogbox"></div></details>`;
  }
  // v0.35 플로우 회사조직도 대조 (개선 요청 R-013): 플로우 조직도에 없는 '사용 중' 인원 = 퇴사 처리 → 사람 고르기·댓글로 알릴 사람·결재선에서 빠짐
  function frBlock() {
    return `<section class="oc frbox" id="frbox"><h3>플로우 회사조직도 대조 <small>플로우 조직도에 없는 사람은 퇴사 처리돼 사람 고르기 · 댓글로 알릴 사람 · 결재선에서 빠져요</small></h3>
      <div class="ns" id="frstat"><span>불러오는 중…</span></div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:6px 0"><button type="button" class="btn sm" data-a="fr-check">지금 플로우와 비교</button><label class="sw"><input type="checkbox" data-a="fr-on" id="fr-on"> 매일 09:00 자동 퇴사 처리</label></div>
      <p class="sub">플로우 구성원(회사조직도)과 이메일 또는 이름으로 맞춰 봐요. 가입 7일 이내 신규·게스트는 빼고, 한 번에 5명 넘게 빠지거나 플로우 응답이 이상하면 자동 처리를 멈추고 알려 드려요. 잘못 빠진 사람은 인원 관리에서 '사용 중'으로 되돌리면 돼요.</p>
      <div id="frres"></div></section>`;
  }
  function frDt(s) { const t = Date.parse(s); return isNaN(t) ? '' : new Date(t + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16); }
  function frStat(r) {
    S.org.fr = Object.assign(S.org.fr || {}, r); const l = r.last, box = $('#frstat'); if (!box) return;
    const on = $('#fr-on'); if (on) on.checked = r.on !== false;
    box.innerHTML = `<span class="${r.on !== false ? 'ok' : ''}">매일 자동 처리 ${r.on !== false ? '켜짐' : '꺼짐'}</span>${r.key === false ? '<span class="bad">플로우 API 키 없음</span>' : ''}`
      + (l ? `<span>마지막 대조 ${esc(frDt(l.at))} (${l.mode === 'auto' ? '자동' : '수동'})${l.flowCount != null ? ' · 플로우 ' + l.flowCount + '명' : ''}</span>${(l.applied || []).length ? `<span class="ok">퇴사 처리 ${l.applied.length}명: ${esc(l.applied.join(', '))}</span>` : ''}${l.blocked ? `<span class="bad">${esc(l.blocked)}</span>` : ''}${l.error ? `<span class="bad">실패: ${esc(l.error)}</span>` : ''}` : '<span>아직 대조한 기록이 없어요</span>')
      + (r.keep && r.keep.length ? `<span>예외: ${esc(r.keep.join(', '))}</span>` : '');
  }
  async function frLoad() { try { const r = await api('flowRoster', { lastOnly: true }); frStat(r); } catch (e) { const b = $('#frstat'); if (b) b.innerHTML = `<span class="bad">${esc(e.message)}</span>`; } }
  function frRes(r) {
    const row = (x, ck) => `<tr><td>${ck ? `<input type="checkbox" name="fr-pick" value="${esc(x.email)}" checked>` : ''}</td><td><b>${esc(x.name)}</b><br><small class="sub">${esc(x.email)}</small></td><td>${esc([x.company, x.team].filter(Boolean).join(' · '))} ${esc(x.title || '')}${x.admin ? ' <small class="sub">(최고관리자)</small>' : ''}</td><td>${x.docs ? x.docs + '건' : '-'}</td></tr>`;
    const tbl = (list, ck) => `<table class="mini lefttbl"><tr><th></th><th>이름</th><th>사업장 · 부서 · 직급</th><th>진행 중 결재 차례</th></tr>${list.map(x => row(x, ck)).join('')}</table>`;
    $('#frres').innerHTML = `<div class="ns"><span>플로우 ${r.flowCount}명</span><span>전자결재 사용 중 ${r.active}명</span><span class="ok">맞음 ${r.matched}명</span><span class="${r.leave.length ? 'bad' : 'ok'}">플로우에 없음 ${r.leave.length}명</span></div>
      ${r.blocked ? `<p class="sub" style="color:var(--bad);font-weight:600">${esc(r.blocked)}</p>` : ''}
      ${r.leave.length ? `<h4>플로우 조직도에 없는 사람 (퇴사 처리 대상)</h4>${tbl(r.leave, true)}<p class="sub">퇴사 처리하면 인원 관리에서 '퇴사' 저장과 같아요: 결재선·설정·내 결재선에서 빠지고, 진행 중 문서의 그 사람 차례는 생략돼요.</p>${r.blocked ? '' : '<button type="button" class="btn sm bad" data-a="fr-apply">고른 사람 퇴사 처리</button>'}` : '<p class="sub">플로우 조직도와 모두 맞아요. 퇴사 처리할 사람이 없어요.</p>'}
      ${r.fresh && r.fresh.length ? `<h4>신규라 아직 그대로 둠 (가입 ${r.grace}일 이내)</h4>${tbl(r.fresh, false)}` : ''}
      ${r.kept && r.kept.length ? `<h4>예외로 지정해 그대로 둠</h4>${tbl(r.kept, false)}` : ''}
      ${r.back && r.back.length ? `<h4>퇴사 처리됐지만 플로우에 있음</h4><p class="sub">${esc(r.back.map(x => x.name).join(', '))} · 복귀시키려면 인원 관리에서 '사용 중'으로 바꿔 주세요 (자동 복귀는 안 해요).</p>` : ''}`;
  }
  function drawHistory() { $('#orgbody').innerHTML = frBlock() + leftBlock(); const bx = $('#leftbox'); if (bx) bx.open = true; drawUserLog(''); frLoad(); }
  async function drawUserLog(email) {
    const rows = await run(() => api('userLog', { email, limit: 100 })); if (!rows) return;
    const d = s => { const t = Date.parse(s); return isNaN(t) ? '' : new Date(t + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16); };
    $('#ulogbox').innerHTML = rows.length ? `<table class="mini lefttbl"><tr><th>일시</th><th>이름</th><th>변경</th><th>이전 부서 · 직급</th><th>이후 부서 · 직급</th><th>처리</th></tr>${rows.map(r => `<tr><td>${esc(d(r.at))}</td><td>${esc(r.name)}</td><td><b>${esc(r.event)}</b>${r.note ? `<br><small class="sub">${esc(r.note)}</small>` : ''}</td><td>${esc([r.fromCompany, r.fromTeam].filter(Boolean).join(' · '))}${r.fromTitle ? ' (' + esc(r.fromTitle) + ')' : ''}</td><td>${esc([r.toCompany, r.toTeam].filter(Boolean).join(' · '))}${r.toTitle ? ' (' + esc(r.toTitle) + ')' : ''}</td><td>${esc(r.byName)}</td></tr>`).join('')}</table>` : '<p class="sub">기록된 이력이 없어요. (이 기능을 넣은 뒤의 변경부터 쌓여요)</p>';
  }
  function drawSaveBar() {
    const n = Object.keys(S.org.edits).length, bar = $('#savebar'); if (!bar) return;
    const appr = Object.keys(S.org.edits).filter(e => { const u = S.org.users.find(x => x.email === e); return u && u.status === 'pending' && S.org.edits[e].status === 'active'; }).length;
    bar.innerHTML = n ? `<div class="savebar"><span><b>${n}명</b> 변경됨${appr ? ` · 승인 ${appr}명 포함` : ''}</span><span class="grow"></span><button class="btn sm" data-a="u-undo">모두 되돌리기</button><button class="btn pri" data-a="u-save-all">전체 저장 (${n}명)</button></div>` : '';
    $('#selN').textContent = S.org.sel.size;
  }
  function drawPeopleList() {
    const list = peopleRows();
    const mH = u => { const v = curOf(u), o = origOf(u), dirty = !sameV(v, o), open = v.teamId !== o.teamId || v.leader !== o.leader; return `<div class="mrow ${esc(u.status)}${dirty ? ' dirty' : ''}${open ? ' open' : ''}" data-u="${esc(u.email)}" title="${esc(u.email)}">
        <div class="m1"><label class="ck"><input type="checkbox" data-usel="${esc(u.email)}" ${S.org.sel.has(u.email) ? 'checked' : ''}></label><b>${esc(u.name)}</b>${u.status === 'pending' ? '<span class="badge b-pending">대기</span>' : ''}${v.leader ? '<i class="ldr" title="부서장">★</i>' : ''}<span class="grow"></span><button type="button" class="mx" data-a="m-more" title="부서 이동 · 부서장">⋯</button></div>
        <div class="m2"><select data-f="title" class="s-title">${titleOpts(v.title)}</select><select data-f="status" class="s-st">${STATUS_OPTS.map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="m2b"><select data-f="roles">${roleOpts(v.roles)}</select></div>
        <div class="m3"><select data-f="teamId">${teamOpts(v.teamId)}</select><select data-f="leader" class="s-st"><option value="0" ${v.leader ? '' : 'selected'}>구성원</option><option value="1" ${v.leader ? 'selected' : ''}>부서장</option></select></div></div>`; };
    const byTeam = {}; list.forEach(u => { (byTeam[u.teamId || '_'] = byTeam[u.teamId || '_'] || []).push(u); });
    const fl = S.org.f, filtered = !!(fl.q.trim() || fl.org || fl.team || fl.st);
    let html = S.org.chart.orgs.filter(o => !fl.org || o.orgId === fl.org).map(o => orgTreeHtml(o, mH, byTeam, filtered)).join('');
    if (byTeam._) html += `<section class="otree-box"><div class="otn team" style="max-width:280px"><div class="th"><b>부서 미지정</b><small>${byTeam._.length}명</small></div>${byTeam._.map(mH).join('')}</div></section>`;
    $('#ulist').innerHTML = html || '<div class="empty">조건에 맞는 사람이 없습니다</div>';
    $$('[data-usel]').forEach(c => c.onchange = () => { if (c.checked) S.org.sel.add(c.dataset.usel); else S.org.sel.delete(c.dataset.usel); drawSaveBar(); });
    $$('.mrow select').forEach(el => el.onchange = () => {
      const row = el.closest('[data-u]'), u = S.org.users.find(x => x.email === row.dataset.u);
      const v = { teamId: $('[data-f=teamId]', row).value, title: $('[data-f=title]', row).value, roles: $('[data-f=roles]', row).value, leader: $('[data-f=leader]', row).value === '1', status: $('[data-f=status]', row).value };
      if (sameV(v, origOf(u))) delete S.org.edits[u.email]; else S.org.edits[u.email] = v;
      row.classList.toggle('dirty', !!S.org.edits[u.email]); drawSaveBar();
    });
    drawSaveBar();
  }
  // 부서·공유 설정: 딱 두 가지(부서장, 문서를 누가 보나)만 표로. 바꾸면 파랗게, 맨 아래 '전체 저장' 한 번.
  const VIS_PLAIN = { org: '사업장 사람 모두', team: '우리 부서 사람만', 'private': '결재선·참조자만' };
  function visResult(o, t, vis) {
    const all = o.teams.reduce((n, x) => n + x.members.filter(m => m.status === 'active').length, 0);
    const mine = t.members.filter(m => m.status === 'active').length;
    const v = vis || o.defaultVisibility;
    if (v === 'org') return `${esc(o.name)} ${all}명 모두 볼 수 있어요`;
    if (v === 'team') return `${esc(t.name)} ${mine}명 + 결재선·참조자만`;
    return '결재선에 들어간 사람과 참조자만';
  }
  // 출고 제품: 발송리스트 '입력 가이드' B열 이름만 고르게 (분류별 묶음). 목록이 없으면 예전처럼 직접 입력
  // 출고 제품 드롭다운: 카테고리별 묶음(optgroup) 한 개 목록에서 바로 고르기
  function shipProdPicker(cur) {
    const pl = (S.boot && S.boot.shipProducts) || [];
    if (!pl.length) return `<input data-ip="name" list="dl-product" placeholder="제품 선택 ▾" value="${esc(cur)}">`;
    const cats = []; pl.forEach(p => { let g = cats.find(x => x.cat === p.cat); if (!g) cats.push(g = { cat: p.cat, items: [] }); g.items.push(p.name); });
    const known = pl.some(p => p.name === cur);
    return `<select data-ip="name" class="${cur && !known ? 'bad' : ''}"><option value="">제품 선택</option>${cur && !known ? `<option value="${esc(cur)}" selected>${esc(cur)} (목록에 없음, 다시 골라 주세요)</option>` : ''}${cats.map(g => `<optgroup label="${esc(g.cat)}">${g.items.map(n => `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  }
  function drawOrgSettings() {
    const ch = S.org.chart, allTeams = S.boot.teams || [];
    const orgName = id => (S.boot.orgs.find(z => z.orgId === id) || {}).name || '';
    $('#orgbody').innerHTML = `<div class="os-intro"><b>부서마다 두 가지만 정하면 돼요.</b> ① 부서장(결재선에 자동으로 들어가는 사람) ② 그 부서가 올린 문서를 누가 볼 수 있는지.
        <span><b>최정우 대표 · 최고관리자(이재명 등)</b>는 모든 문서, <b>재무팀 · 인사팀</b>은 라오 · 라이브 모든 사업장 문서를 봐요(출고요청서만 빠져요). 결재선 · 참조에 들어간 사람은 설정과 상관없이 그 문서를 봐요. 바꾼 칸은 파랗게 표시되고, 맨 아래 <b>전체 저장</b>을 눌러야 저장돼요.</span></div>
      ${ch.orgs.map(o => `<section class="oc os-org" data-org="${esc(o.orgId)}">
        <div class="os-head"><h3>${esc(o.name)} <small>${esc(o.fullName)}</small></h3>
          <label class="os-def">이 사업장 문서는 기본으로
            <select data-of="defaultVisibility" data-orig="${esc(o.defaultVisibility)}">${['org', 'team'].map(k => `<option value="${k}" ${o.defaultVisibility === k ? 'selected' : ''}>${k === 'org' ? '사업장 사람 모두가 봐요' : '각 부서 사람만 봐요'}</option>`).join('')}</select></label></div>
        <div class="os-tbl">
          <div class="os-tr os-th"><span>부서</span><span>부서장</span><span>이 부서 문서를 볼 수 있는 사람</span><span>추가로 볼 수 있는 부서</span><span>첨부 폴더</span></div>
          ${o.teams.map(t => `<div class="os-tr" data-t="${esc(t.teamId)}" data-o="${esc(o.orgId)}">
            <span><input data-tf="name" data-orig="${esc(t.name)}" value="${esc(t.name)}" aria-label="부서 이름"><small>${t.members.filter(m => m.status === 'active').length}명</small></span>
            <span><select data-tf="leader" data-orig="${esc(t.leaderEmail || '')}"><option value="">(없음)</option>${t.leaderEmail && !t.members.some(m => m.status === 'active' && m.email === t.leaderEmail) ? `<option value="${esc(t.leaderEmail)}" selected>${esc((t.members.find(m => m.email === t.leaderEmail) || {}).name || t.leaderEmail)} (승인 전·퇴사)</option>` : ''}${t.members.filter(m => m.status === 'active').map(m => `<option value="${esc(m.email)}" ${m.email === t.leaderEmail ? 'selected' : ''}>${esc(m.name)} ${esc(m.title || '')}</option>`).join('')}</select></span>
            <span><select data-tf="visibility" data-orig="${esc(t.visibility || '')}"><option value="" ${!t.visibility ? 'selected' : ''}>사업장 기본대로 (${esc(VIS_PLAIN[o.defaultVisibility])})</option>${Object.keys(VIS_PLAIN).map(k => `<option value="${k}" ${t.visibility === k ? 'selected' : ''}>${esc(VIS_PLAIN[k])}</option>`).join('')}</select><small class="os-res">→ ${visResult(o, t, t.visibility)}</small></span>
            <span><details class="os-share"><summary>${t.shareTeams.length ? t.shareTeams.map(id => esc((allTeams.find(x => x.teamId === id) || {}).name || id)).join(', ') : '<i>없음</i>'} <em>바꾸기</em></summary><div>${allTeams.filter(x => x.teamId !== t.teamId).map(x => `<label><input type="checkbox" data-ts="${esc(x.teamId)}" ${t.shareTeams.includes(x.teamId) ? 'checked' : ''}>${esc(x.name)}<small> ${esc(orgName(x.orgId))}</small></label>`).join('')}</div></details><small class="os-res">${(t.visibility || o.defaultVisibility) === 'org' ? '사업장 모두가 이미 볼 수 있어 필요 없어요' : '고른 부서 사람도 이 부서 문서를 봐요'}</small></span>
            <span>${t.driveUrl ? `<a class="btn sm" href="${esc(t.driveUrl)}" target="_blank" rel="noopener">열기</a>` : '<small>자동 생성 예정</small>'}</span>
          </div>`).join('')}
        </div>
        <button class="btn sm" data-a="team-add" data-o="${esc(o.orgId)}">+ 부서 추가</button>
      </section>`).join('')}
      <details class="oc os-more"><summary>사업장 기타 설정 <small>알림 방법 · 문서번호 앞자리</small></summary>
        ${ch.orgs.map(o => `<div class="os-org2" data-org="${esc(o.orgId)}"><b>${esc(o.name)}</b>
          <label>알림은 <select data-of="channel" data-orig="${esc(o.channel)}">${[['flow', '플로우 개인 메시지'], ['gchat', '구글챗 공간'], ['mail', '메일만']].map(([k, l]) => `<option value="${k}" ${o.channel === k ? 'selected' : ''}>${l}</option>`).join('')}</select> 로 보내요</label>
          <label>문서번호 앞자리 <input data-of="prefix" data-orig="${esc(o.prefix)}" value="${esc(o.prefix)}" maxlength="10" style="width:90px"> <small>예: ${esc(o.prefix)}-20261204-출고-001</small></label></div>`).join('')}
      </details>
      <details class="oc os-more"><summary>자동 연결 상태 <small>손댈 필요 없어요 · 문제가 있을 때만</small></summary>
        <div class="os-auto"><div><b>첨부 폴더</b><p class="sub">부서별 첨부파일은 공유 드라이브 "● 보안(하위 폴더 인원들만 접근가능)" 안의 "[지결] 부서명 첨부" 폴더에 저장돼요. 그 부서 사람은 보기만, 최고관리자만 편집. 인원 승인·부서 이동·퇴사 때와 매일 아침 권한이 자동으로 맞춰져요.</p>
          <button class="btn sm" data-a="drives-sync">폴더 권한 지금 다시 맞추기</button> <small class="sub">${S.org.ds && S.org.ds.syncedAt ? '마지막 ' + day(S.org.ds.syncedAt) : ''}</small><div id="ds-res">${S.org.dres || ''}</div></div>
          <div><b>출고요청 → 발송리스트 시트</b><p class="sub">상신하면 시트 맨 위에 "예정", 최종 승인되면 "승인", 반려·회수하면 줄이 지워져요.</p>
          <button class="btn sm" data-a="ship-check">연결 확인</button><div id="ship-res">${S.org.ship || ''}</div></div></div>
      </details>
      <div class="os-bar" id="os-bar"><span id="os-cnt">바뀐 내용 없음</span><span class="grow"></span><button class="btn" data-a="os-reset">되돌리기</button><button class="btn pri" data-a="os-save" disabled>전체 저장</button></div>`;
    const box = $('#orgbody');
    box.oninput = box.onchange = e => { if (e.target.matches('[data-tf],[data-of],[data-ts]')) osMark(); };
    osMark();
  }
  function osDirtyRows() {
    const rows = [];
    $$('#orgbody .os-tr[data-t]').forEach(r => {
      const ch = $$('[data-tf]', r).some(x => x.value !== x.dataset.orig);
      const t = S.org.chart.orgs.flatMap(o => o.teams).find(x => x.teamId === r.dataset.t);
      const sh = $$('[data-ts]:checked', r).map(x => x.dataset.ts).sort().join(',') !== (t ? t.shareTeams.slice().sort().join(',') : '');
      $$('[data-tf]', r).forEach(x => x.classList.toggle('chg', x.value !== x.dataset.orig));
      $('.os-share summary', r) && $('.os-share summary', r).classList.toggle('chg', sh);
      r.classList.toggle('dirty', ch || sh);
      if (ch || sh) rows.push(r);
    });
    return rows;
  }
  function osDirtyOrgs() {
    const ids = new Set();
    $$('#orgbody [data-of]').forEach(x => { const d = x.value !== x.dataset.orig; x.classList.toggle('chg', d); if (d) ids.add(x.closest('[data-org]').dataset.org); });
    return [...ids];
  }
  function osMark() {
    const n = osDirtyRows().length + osDirtyOrgs().length;
    const c = $('#os-cnt'), b = $('[data-a=os-save]');
    if (c) c.innerHTML = n ? `<b>${n}곳</b> 바뀌었어요. 저장해야 적용돼요` : '바뀐 내용 없음';
    if (b) b.disabled = !n;
    $('#os-bar') && $('#os-bar').classList.toggle('on', !!n);
    // 결과 문장 바로 갱신
    $$('#orgbody .os-tr[data-t]').forEach(r => {
      const o = S.org.chart.orgs.find(x => x.orgId === r.dataset.o), t = o && o.teams.find(x => x.teamId === r.dataset.t); if (!t) return;
      const def = $(`[data-org="${o.orgId}"] [data-of=defaultVisibility]`);
      const oo = Object.assign({}, o, { defaultVisibility: def ? def.value : o.defaultVisibility });
      const v = $('[data-tf=visibility]', r).value, res = $$('.os-res', r);
      if (res[0]) res[0].innerHTML = '→ ' + visResult(oo, t, v);
      if (res[1]) res[1].textContent = (v || oo.defaultVisibility) === 'org' ? '사업장 모두가 이미 볼 수 있어 필요 없어요' : '고른 부서 사람도 이 부서 문서를 봐요';
      const sm = $('.os-share summary', r); if (sm) { const nm = $$('[data-ts]:checked', r).map(c => c.parentNode.childNodes[1].textContent); sm.innerHTML = (nm.length ? nm.map(esc).join(', ') : '<i>없음</i>') + ' <em>바꾸기</em>'; }
      const opt = $('[data-tf=visibility] option[value=""]', r); if (opt) opt.textContent = '사업장 기본대로 (' + VIS_PLAIN[oo.defaultVisibility] + ')';
    });
  }
  /** v0.15 사업장 결제수단: 구글시트(재무 담당자 입력) → 사업장별 출금계좌·카드 */
  function drawPay() {
    const st = S.org.pm || {}, p = st.data, fin = (st.finance || []).map(u => u.name).join('·');
    const when = p && p.syncedAt ? String(p.syncedAt).replace('T', ' ').slice(0, 16) : '';
    const byBiz = {};
    if (p) { (p.accounts || []).forEach(x => (byBiz[x.biz] = byBiz[x.biz] || { a: [], c: [] }).a.push(x)); (p.cards || []).forEach(x => (byBiz[x.biz] = byBiz[x.biz] || { a: [], c: [] }).c.push(x)); }
    const order = Object.keys(byBiz).sort((x, y) => ((BIZ.findIndex(b => b.id === x) + 1) || 99) - ((BIZ.findIndex(b => b.id === y) + 1) || 99));
    $('#orgbody').innerHTML = `<p class="hint">사업장마다 쓰는 <b>출금계좌</b>와 <b>카드</b>를 구글시트 하나로 관리해요. 재무 담당자가 시트에 입력하면 <b>10분 안에 자동으로</b> 지출결의서에 반영되고, 결제 사업장을 고르면 그 사업장 계좌·카드만 보여요. 바로 반영하려면 "지금 불러오기"를 누르세요.</p>
      ${st.sheetId ? `<section class="pm-box"><div class="pm-row"><a class="btn pri" href="${esc(st.url)}" target="_blank" rel="noopener">${icon('link')} 결제수단 시트 열기</a>
          <button class="btn" data-a="pm-sync">지금 불러오기</button>
          <button class="btn" data-a="pm-share">재무 담당자에게 편집 권한 주기${fin ? ' (' + esc(fin) + ')' : ''}</button><span class="grow"></span>
          <small class="sub">${when ? '마지막 반영 ' + esc(when) + ' · ' + esc(p.by || '') : '아직 반영 안 됨'} · 시트를 고치면 10분 안에 자동 반영</small></div>
          ${st.error ? `<div class="pm-err">자동 반영 오류: ${esc(st.error)}</div>` : ''}
          ${p && (p.errors || []).length ? `<div class="pm-err"><b>시트에서 고칠 곳 ${p.errors.length}개</b>${p.errors.map(x => `<div>· ${esc(x)}</div>`).join('')}</div>` : ''}</section>`
        : `<section class="pm-box"><b>아직 연결된 결제수단 시트가 없어요</b>
          <div class="pm-row"><button class="btn pri" data-a="pm-create">결제수단 시트 만들기</button><small class="sub">지금 전자결재에 있는 계좌·카드로 미리 채워 둬요. 재무 담당자는 고치기·추가만 하면 돼요.</small></div>
          <div class="pm-row"><input id="pm-url" placeholder="이미 만든 구글시트 주소 붙여 넣기 (탭 이름: 출금계좌, 카드)"><button class="btn" data-a="pm-link">기존 시트 연결</button></div></section>`}
      ${order.length ? `<table class="mini pm-t"><tr><th>사업장</th><th>출금계좌 (${(p.accounts || []).length})</th><th>카드 (${(p.cards || []).length})</th></tr>${order.map(b => `<tr><td>${bizBadge(b)}</td><td>${byBiz[b].a.map(x => `<div>${esc(x.label)}${x.memo ? ` <small class="sub">${esc(x.memo)}</small>` : ''}</div>`).join('') || '<small class="sub">없음</small>'}</td><td>${byBiz[b].c.map(x => `<div>${esc(x.label)} <small class="sub">${esc(x.kind)}${x.who ? ' · ' + esc(x.who) : ''}</small></div>`).join('') || '<small class="sub">없음</small>'}</td></tr>`).join('')}</table>` : ''}`;
  }
  /** 시트를 처음 만들 때 미리 채울 값 = 지금 화면의 출금계좌 목록 + 사업장별 카드 */
  function pmPrefill() {
    const accounts = (S.boot.options.wdAcct || []).map(v => { const m = String(v).match(/^(.*?)\s*\((\S+)\s+(.+)\)\s*$/); return m ? { biz: acctBiz(v), name: m[1].trim(), bank: m[2], no: m[3].trim() } : { biz: acctBiz(v), name: String(v), bank: '', no: '' }; }).filter(x => x.biz && x.no);
    const cards = [];
    BIZ0.forEach(b => b.cards.forEach(c => {
      let s = c; [b.id, b.id.replace(/점$/, '')].forEach(p => { if (s.startsWith(p + ' ')) s = s.slice(p.length + 1); });
      const m = s.match(/^(.*?)\s*(\d{4})\s*(?:\((.*)\))?$/); if (!m) return;
      cards.push({ biz: b.id, company: m[1].trim(), last4: m[2], memo: (m[3] || '').trim(), kind: b.id === '라브' ? '법인' : '개인사업장' });
    }));
    return { accounts, cards };
  }
  async function pmDone(r, msg) { if (!r) return; S.org.pm = r; toast(msg); await orgBoot(); pmSynced = null; drawPay(); }
  function drawNotify() {
    const me = S.boot.me, n = me.notify || {}, o = S.boot.orgs.find(x => x.orgId === me.orgId) || {}, ns = S.org.ns;
    const chn = { flow: ['flow', '플로우 개인 메시지'], gchat: ['gchat', '구글챗 (공간에서 @멘션)'] }[o.channel];
    $('#orgbody').innerHTML = `${S.org.admin ? '' : `<section class="oc"><h3>내 알림 <small>결재 차례, 결과, 댓글(문의)이 오면 알려 드려요</small></h3>
        <label class="sw"><input type="checkbox" data-a="n-toggle" data-k="mail" ${n.mail !== false ? 'checked' : ''}> 메일</label>
        ${chn ? `<label class="sw"><input type="checkbox" data-a="n-toggle" data-k="${chn[0]}" ${n[chn[0]] !== false ? 'checked' : ''}> ${chn[1]} <small>(${esc(o.name || '')})</small></label>` : ''}
        <div style="margin-top:10px"><button class="btn sm" data-a="n-test">나에게 테스트 알림 보내기</button></div></section>`}
      ${ns ? `<section class="oc"><h3>알림 연결 상태 <small>최고관리자만 보여요</small></h3>
        <div class="ns"><span class="${ns.flow.key && ns.flow.bot ? 'ok' : 'bad'}">플로우 알림봇 ${ns.flow.key && ns.flow.bot ? '연결됨' : '연결 안 됨'}</span>
          ${ns.gchat.map(g => `<span class="${g.hook ? 'ok' : (g.channel === 'gchat' ? 'bad' : '')}">${esc(g.name)} 구글챗 ${g.hook ? '연결됨' : (g.channel === 'gchat' ? '연결 안 됨' : '사용 안 함')}</span>`).join('')}
          <span class="${ns.failed ? 'bad' : 'ok'}">최근 실패 ${ns.failed}건</span></div>
        <p class="sub">연결 값(플로우 API 키·알림봇, 구글챗 웹훅 주소)은 Apps Script의 스크립트 속성에 넣습니다. 화면에는 표시하지 않아요.</p>
        <h4>최근 발송 기록</h4><div class="nlog">${ns.recent.length ? ns.recent.map(r => `<div class="${r.ok === 'Y' ? '' : 'bad'}"><small>${day(r.at)}</small> ${esc(r.channel)} · ${esc(person(r.to).name)} · ${esc(r.event)}${r.ok === 'Y' ? '' : ' · 실패 ' + esc(r.info || '')}</div>`).join('') : '<small>기록이 없습니다</small>'}</div></section>` : ''}`;
  }
  async function orgBoot() { const nb = await run(() => api('boot')); if (nb) S.boot = nb; }

  // ---------- 클릭 처리 ----------
  const ACT = {
    'demo-as': b => { setToken(b.dataset.e); start(); },
    'demo-reset': () => { window.DemoReset(); location.reload(); },
    reload: () => start(),
    logout: () => { if (!DEMO) localStorage.setItem(NOAUTO, '1'); setToken(''); clearSnap(); S.boot = null; S.dash = null; location.hash = ''; renderLogin(); },
    'g-login': () => googleGo(),
    'g-pick': () => googleGo({ pick: true }),
    menu: () => document.body.classList.toggle('drawer'),
    scrim: () => { if (document.body.classList.contains('drawer')) closeDrawer(); else if (document.body.classList.contains('sheet-open')) closeSheet(true); },
    'focus-q': () => { const q = $('#q'); if (q) q.focus(); },
    'open-rel': (b) => { if (window.innerWidth >= 1100) openDoc2(b.dataset.id); else location.hash = '#/doc/' + b.dataset.id; },
    'close-doc2': () => closeDoc2(),
    'close-doc': () => { closePanel(); if (/^#\/doc\//.test(location.hash)) history.replaceState(null, '', '#/box/' + S.box); },
    'close-sheet': async () => {
      if (cmpDirty()) {
        const ok = await ask('작성 중인 내용을 닫을까요?', { input: false, ok: '닫기', text: '임시저장하지 않은 내용은 사라집니다.' });
        if (ok === null) return;
      }
      closeSheet(true);
    },
    new: () => { closeDrawer(); formPicker(); },
    'pick-form': b => newCmp(b.dataset.f),
    'pm-create': async b => { const pf = pmPrefill(); await pmDone(await run(() => api('payMasterCreate', pf), b), '시트를 만들었어요 · 계좌 ' + pf.accounts.length + '개, 카드 ' + pf.cards.length + '개를 미리 채웠어요'); },
    'pm-link': async b => { const u = ($('#pm-url') || {}).value || ''; if (!u.trim()) return toast('시트 주소를 붙여 넣어 주세요', true); await pmDone(await run(() => api('payMasterLink', { url: u.trim() }), b), '시트를 연결하고 불러왔어요'); },
    'pm-sync': async b => { await pmDone(await run(() => api('payMasterSync', {}), b), '시트에서 불러왔어요'); },
    'pm-share': async b => { const r = await run(() => api('payMasterShare', {}), b); if (r) toast(r.shared.length + '명에게 편집 권한을 줬어요'); },
    'drf-to-shp': () => { if (formOf('SHP')) newCmp('SHP'); },
    csv: () => {
      const head = ['문서번호', '서식', '제목', '기안자', '팀', '금액', '상태', '상신일', '완료일', '결재선'];
      const rows = S.list.map(x => [x.docNo, x.formName, x.title, x.authorName, x.team, x.amount, ST[x.status], dtm(x.submittedAt), dtm(x.doneAt), x.line.map(s => s.n + '(' + (SS[s.s] || '') + ')').join(' > ')]);
      const csv = '\ufeff' + [head].concat(rows).map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `전자결재_${S.box}_${new Date().toISOString().slice(0, 10)}.csv`);
    },
    bulk: async b => {
      const ok = await ask(`${S.sel.size}건을 승인할까요?`, { input: false, ok: '승인' });
      if (ok === null) return;
      const r = await run(() => api('bulkApprove', { docIds: Array.from(S.sel) }), b);
      if (!r) return;
      const n = r.filter(x => x.ok).length, f = r.length - n;
      toast(`${n}건 승인${f ? `, ${f}건 실패` : ''}`, !!f);
      fetchList();
    },
    coop: async b => { const v = await ask('협조할까요?', { text: '결재(최종 승인)는 이미 끝났어요. 내용을 확인했다는 협조 완료가 결재선 맨 끝에 남아요.', placeholder: '의견 (선택)', ok: '협조' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'coop', comment: v }), b), '협조했습니다', true); }, // v0.36
    'inb-reload': () => { S.inbCat = null; renderInbound(); },
    'inb-open': b => { delete docCache[b.dataset.id]; $('#panel').classList.add('open'); openDoc(b.dataset.id); },
    approve: async b => {
      if (S.doc && S.doc.usr && S.doc.usr.turn) return usrConfirm(b); // v0.41 미국법인 입금 확인
      if (!(await inbBeforeApprove(S.doc))) return; // v0.39 입고 품목 저장 전 승인 막기
      // v0.23 재무 협조가 맨 끝(대표 결재 뒤)이면 승인 = 이체 완료 → 이체일을 받는다
      const g = S.doc, me = S.boot.me.email, mx = apprMx(g), mine = g.steps.find(r => r.approver === me && r.status === 'pending');
      if (mine && mine.locked === 'Y' && Number(mine.seq) === mx && g.form.financeCoop) {
        const td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
        const left = ((g.doc.data || {}).payees || []).filter(r => !(r.paid && r.paid.date)).length;
        const f = await formDialog('협조 · 이체 완료', `<p class="sub">이체한 날짜가 협조 날짜로 협조 칸에 남아요.${left ? ' 아직 이체 표시 안 한 업체 ' + left + '곳도 이 날짜로 모두 이체 완료 처리돼요.' : ''}</p><label class="fl req"><span>이체일</span><input name="paid" type="date" required value="${td}"></label><label class="fl"><span>메모 (선택)</span><input name="memo" maxlength="200" placeholder="예: 7건 이체 완료"></label>`, '협조 완료');
        if (!f) return;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.paid)) return toast('이체일을 넣어 주세요', true);
        afterAct(await run(() => api('act', { docId: g.doc.docId, op: 'approve', paidDate: f.paid, comment: f.memo.trim() }), b), '협조했습니다 · 이체일 ' + f.paid, true);
        return;
      }
      const v = await ask('승인할까요?', { placeholder: '의견 (선택)', ok: '승인' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'approve', comment: v }), b), '승인했습니다', true);
    },
    'dash-new': b => newCmp(b.dataset.f),
    'cert-dl': async b => { const r = await run(() => api('certDownload', { reqId: b.dataset.id }), b); if (!r) return; const a = document.createElement('a'); a.href = 'data:application/pdf;base64,' + r.base64; a.download = r.name; document.body.appendChild(a); a.click(); a.remove(); },
    'cert-issue': async b => { if (!confirm('발급 승인하면 PDF가 만들어지고 신청자에게 메일이 가요. 승인할까요?')) return; const r = await run(() => api('certIssue', { reqId: b.dataset.id }), b); if (r) { toast('발급했어요' + (r.hireMissing ? ' (입사일 미입력)' : '')); renderOrg('hr', true); } },
    'dash-tab': b => { const t = b.dataset.t; if (t === 'todo') { const el = $('#dash-todo'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } S.dtab = t; drawDash(); const el = $('#dash-mine'); if (el && b.classList.contains('dk')) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    'dash-ck': b => { const id = b.dataset.id; if (b.checked) S.dsel.add(id); else S.dsel.delete(id); drawDash(); },
    'dash-ckall': b => { const shp = S.dash.todo.filter(isShp); S.dsel = new Set(b.checked ? shp.map(x => x.docId) : []); drawDash(); },
    'dash-approve': async b => { const r = await run(() => api('act', { docId: b.dataset.id, op: 'approve', comment: '' }), b); if (r) dashAfter('승인했습니다'); },
    'dash-reject': async b => { const v = await ask('반려 사유', { required: true, placeholder: '기안자가 고칠 수 있게 구체적으로 적어 주세요', ok: '반려', bad: true }); if (v === null) return; const r = await run(() => api('act', { docId: b.dataset.id, op: 'reject', comment: v }), b); if (r) dashAfter('반려했습니다'); },
    'dash-bulk': async b => { const ids = [...S.dsel]; if (!ids.length) return; const v = await ask('선택한 ' + ids.length + '건을 승인할까요?', { input: false, ok: '승인' }); if (v === null) return; const r = await run(() => api('bulkApprove', { docIds: ids }), b); if (r) { const ok = r.filter(x => x.ok).length; dashAfter(ok + '건 승인했습니다' + (ok < ids.length ? ' (' + (ids.length - ok) + '건 실패)' : '')); } },
    'dash-recopy': async b => { const g = await run(() => api('get', { docId: b.dataset.id }), b); if (!g) return; S.doc = g; ACT.copy(); },
    'more-toggle': b => { const w = b.closest('.more-w'); document.querySelectorAll('.more-w.open').forEach(x => { if (x !== w) x.classList.remove('open'); }); w.classList.toggle('open'); },
    undo: async b => { document.querySelectorAll('.more-w.open').forEach(x => x.classList.remove('open')); const v = await ask('내 승인을 풀까요?', { text: '최종 승인 전이라 되돌릴 수 있어요. 내 결재가 다시 "결재 안 함"으로 바뀌고, 다음 차례로 넘어갔던 결재는 나에게 돌아옵니다.', placeholder: '사유 (선택)', ok: '승인 풀기', bad: true }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'undo', comment: v }), b), '승인을 풀었습니다'); },
    unreject: async b => { const v = await ask('반려를 풀까요?', { text: '문서가 다시 진행 중으로 바뀌고, 반려했던 결재 차례가 다시 나에게 돌아옵니다. 이미 승인한 앞 단계는 그대로입니다.', placeholder: '사유 (선택)', ok: '반려 풀기' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'unreject', comment: v }), b), '반려를 풀었습니다'); },
    reject: async b => { const v = await ask('반려 사유', { required: true, placeholder: '기안자가 고칠 수 있게 구체적으로 적어 주세요', ok: '반려', bad: true }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'reject', comment: v }), b), '반려했습니다', true); },
    decide: async b => { if (!(await inbBeforeApprove(S.doc))) return; const v = await ask('전결할까요?', { text: '남은 결재 단계는 생략됩니다. 재무 협조는 그대로 진행됩니다.', placeholder: '의견 (선택)', ok: '전결' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'decide', comment: v }), b), '전결했습니다', true); },
    withdraw: async b => { const v = await ask('회수할까요?', { input: false, ok: '회수', bad: true, text: '최종 승인 전이면 이미 승인한 사람이 있어도 회수할 수 있어요. 회수한 문서는 "복제해서 작성"으로 다시 올릴 수 있습니다.' }); if (v === null) return; afterAct(await run(() => api('withdraw', { docId: S.doc.doc.docId }), b), '회수했습니다'); },
    'add-approver': async () => {
      const e = await pickPerson('추가할 결재자', S.doc.steps.map(s => s.approver));
      if (!e) return;
      afterAct(await run(() => api('addApprover', { docId: S.doc.doc.docId, email: e, label: '승인', at: 'next' })), '결재자를 추가했습니다');
    },
    comment: async b => {
      const t = $('#cmt').value.trim(), to = [...new Set([...document.querySelectorAll('#panel input[name="cmt-to"]:checked')].map(x => x.value))];
      if (!t) { if (to.length) toast('알릴 내용을 댓글 칸에 적어 주세요'); return; }
      if (to.length > 10) return toast('한 번에 10명까지 지정할 수 있어요', true);
      // 비공개 문서에 결재선·참조·공유 밖 사람을 지정하면 열람 권한이 추가된다는 것을 한 번 확인
      const g = S.doc, d = g.doc, sh = g.share || {};
      if (sh.visibility === 'private') {
        const known = new Set([d.author, ...g.steps.map(r => r.approver), ...(d.cc || []), ...(sh.with || []).filter(w => String(w.key).startsWith('u:')).map(w => w.key.slice(2))]);
        const out = to.filter(e => !known.has(e));
        if (out.length && await ask('비공개 문서예요', { input: false, ok: '열람 추가하고 보내기', text: out.map(e => person(e).name).join(', ') + '님이 이 문서를 못 볼 수 있어요. 보내면 열람 권한이 함께 추가돼요 (처리 이력에 남아요).' }) === null) return;
      }
      const r = await run(() => api('comment', { docId: d.docId, text: t, to }), b); const m = (r && r.mentioned) || [];
      afterAct(r, m.length ? '댓글 등록 · ' + m.map(x => x.name + (x.via === 'flow' ? ' 오토봇 알림 보냄' : x.via === 'mail' ? ' 메일 알림 보냄(플로우 미연결)' : ' 알림 실패') + (x.granted ? '(열람 추가)' : '')).join(', ') : '댓글을 등록했습니다');
    },
    'cmt-pick': () => cmtPick(),
    // v0.29 후발행 증빙: 작성 화면 토글 / 문서의 링크 추가 / 댓글 옆 [증빙 첨부]
    'py-later': b => { const r = S.cmp && S.cmp.data.payees[+b.dataset.i]; if (!r) return; r.later = !r.later; drawFields(); if (r.later) toast('후발행: 첨부 없이 상신할 수 있어요. 상신 뒤 문서에서 증빙을 추가하세요'); },
    'late-link': async b => {
      const i = +b.dataset.i, r = ((S.doc.doc.data || {}).payees || [])[i] || {};
      const f = await formDialog('지급처 ' + (i + 1) + ' ' + (r.payee || '') + ' · 증빙 드라이브 링크', `<label class="fl req"><span>링크</span><input name="url" type="url" required placeholder="https://drive.google.com/..."></label>
        <label class="fl"><span>이름 (선택)</span><input name="name" maxlength="120" placeholder="예: 12월 세금계산서"></label>
        <label class="fl"><span>메모 (댓글로 남아요, 선택)</span><input name="note" maxlength="300"></label>`, '첨부');
      if (!f) return;
      if (!/^https:\/\/(drive|docs|sheets|slides|forms)\.google\.com\//i.test(f.url.trim())) return toast('구글 드라이브·문서 링크만 붙일 수 있어요', true);
      await lateSend(i, [], [{ kind: 'link', url: f.url.trim(), name: f.name.trim() || '증빙 링크' }], f.note, b);
    },
    'late-cmt': async b => {
      const rows = (S.doc.doc.data || {}).payees || [], idx = rows.map((r, i) => r && r.later ? i : -1).filter(i => i >= 0);
      if (!idx.length) return;
      const pend = idx.filter(i => !(rows[i].files || []).length), def = pend.length ? pend[0] : idx[0], t = ($('#cmt') || {}).value || '';
      const f = await formDialog('후발행 증빙 첨부', `<label class="fl req"><span>지급처</span><select name="row">${idx.map(i => `<option value="${i}" ${i === def ? 'selected' : ''}>${i + 1}. ${esc(rows[i].payee || '')} · ${esc(rows[i].evidence || '')}${(rows[i].files || []).length ? ' (첨부 ' + rows[i].files.length + '개)' : ' (첨부 대기)'}</option>`).join('')}</select></label>
        <label class="fl req"><span>파일 (여러 개 가능)</span><input type="file" name="f" multiple required></label>
        <label class="fl"><span>메모 (댓글로 남아요)</span><textarea name="note" rows="2">${esc(t)}</textarea></label>
        <p class="sub">본문 첨부·지급처 줄·댓글에 함께 남고, 이미 붙은 파일은 지워지지 않아요. 드라이브 링크는 위 '후발행 증빙' 칸의 [링크]로 넣어 주세요.</p>`, '첨부');
      if (!f) return;
      const inp = $('#dlg input[type=file]'), list = inp ? Array.from(inp.files || []) : [];
      if (!list.length) return toast('파일을 골라 주세요', true);
      if ($('#cmt')) $('#cmt').value = '';
      await lateSend(+f.row, list, [], f.note, b);
    },
    remove: async b => {
      const v = await ask('임시저장 문서를 삭제할까요?', { input: false, ok: '삭제', bad: true }); if (v === null) return;
      if (await run(() => api('remove', { docId: S.doc.doc.docId }), b)) { toast('삭제했습니다'); closePanel(); fetchList(); }
    },
    edit: () => { const d = S.doc.doc; newCmp(d.formId, { docId: d.docId, formId: d.formId, title: d.title, data: clone(d.data || {}), files: clone(d.files || []), cc: clone(d.cc || []), line: clone(d.line || []), visibility: d.visibility || '', shareWith: clone(d.shareWith || []) }); },
    copy: () => { const d = S.doc.doc; newCmp(d.formId, { docId: '', formId: d.formId, title: d.title, data: clone(d.data || {}), files: clone(d.files || []), cc: clone(d.cc || []), line: clone(d.line || []), visibility: d.visibility || '', shareWith: clone(d.shareWith || []) }); },
    // 파일 미리보기 (이미지·PDF·텍스트). 받기는 dl
    'inb-ph': b => inbPhotoView(b), // v0.40 입고 사진 크게 보기
    'usr-recv': b => usrRecv(b), 'usr-del': b => usrDel(b), 'usr-edit': b => usrEdit(b), // v0.41 미국법인 입금
    pv: async b => {
      const r = await run(() => api('file', { docId: b.dataset.doc || S.doc.doc.docId, fileId: b.dataset.f }), b);
      if (!r) return;
      const bin = atob(r.base64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const ext = (r.name.split('.').pop() || '').toLowerCase();
      const mime = /^(png|jpe?g|gif|webp|bmp)$/.test(ext) ? 'image/' + (ext === 'jpg' ? 'jpeg' : ext) : ext === 'pdf' ? 'application/pdf' : ext === 'txt' ? 'text/plain;charset=utf-8' : r.mime;
      const blob = new Blob([u], { type: mime }), url = URL.createObjectURL(blob);
      const view = /^image\//.test(mime) ? `<img src="${url}" alt="${esc(r.name)}">` : `<iframe src="${url}" title="${esc(r.name)}"></iframe>`;
      const d = $('#dlg'); d.onclick = null;
      d.innerHTML = `<div class="dlg pvbox"><div class="pvh"><b>${esc(r.name)}</b><span class="grow"></span><button class="btn sm pri" data-pv="dl">받기</button><button class="btn sm" data-pv="x">닫기</button></div><div class="pvb">${view}</div></div>`;
      d.onclick = e => {
        const a = e.target.closest('[data-pv]');
        if (a && a.dataset.pv === 'dl') saveBlob(blob, r.name);
        else if ((a && a.dataset.pv === 'x') || e.target === d) d.close();
      };
      d.onclose = () => { URL.revokeObjectURL(url); d.classList.remove('pvd'); d.innerHTML = ''; d.onclick = null; };
      d.classList.add('pvd'); d.showModal();
    },
    dl: async b => {
      const r = await run(() => api('file', { docId: b.dataset.doc || S.doc.doc.docId, fileId: b.dataset.f }), b);
      if (!r) return;
      const bin = atob(r.base64), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      saveBlob(new Blob([u], { type: r.mime }), r.name);
    },
    // 작성 화면
    't-add': b => { S.cmp.data[b.dataset.k].push({}); drawFields(); },
    't-del': b => { const a = S.cmp.data[b.dataset.k]; a.splice(+b.dataset.i, 1); drawFields(); },
    'ref-add': b => pickRefDoc(b.dataset.k),
    'ref-del': b => { S.cmp.data[b.dataset.k].splice(+b.dataset.i, 1); drawFields(); },
    'link-add': async b => {
      const row = b && b.dataset && b.dataset.i != null ? +b.dataset.i : undefined;
      const f = await formDialog(row != null ? '지급처 ' + (row + 1) + ' · 드라이브 링크 첨부' : '구글 드라이브 링크 첨부', `<label class="fl req"><span>링크</span><input name="url" type="url" required placeholder="https://drive.google.com/..."></label>
        <label class="fl"><span>이름 (선택)</span><input name="name" maxlength="120" placeholder="예: 12월 정산내역 엑셀"></label>
        <p class="sub">drive.google.com, docs.google.com 링크만 붙일 수 있어요. 결재자·참조자가 열 수 있게 드라이브에서 공유해 두세요. 큰 파일은 부서 폴더에 올린 뒤 링크를 붙여 넣으세요.${myTeamDrive() ? ` <a href="${esc(myTeamDrive())}" target="_blank" rel="noopener">우리 부서 폴더 열기</a>` : ''}</p>`, '추가');
      if (!f) return;
      if (!/^https:\/\/(drive|docs|sheets|slides|forms)\.google\.com\//i.test(f.url.trim())) return toast('구글 드라이브·문서 링크만 붙일 수 있어요', true);
      S.cmp.files.push({ kind: 'link', url: f.url.trim(), name: f.name.trim() || '드라이브 링크', row }); drawFiles();
    },
    'drives-sync': async b => {
      const v = await ask('공유 드라이브를 만들고 권한을 맞출까요?', { input: false, ok: '실행', text: '부서마다 "[지결] 부서명 첨부" 공유 드라이브가 없으면 만들고, 부서 인원을 뷰어로 등록합니다(알림 메일은 가지 않아요). 처음에는 1~3분 걸려요.' });
      if (v === null) return;
      const r = await run(() => api('drivesSync', {}), b);
      if (!r) return;
      S.org.dres = '<div class="hint">만든 드라이브 ' + r.created + '개 · 권한 추가 ' + r.added + ' · 변경 ' + r.changed + ' · 제거 ' + r.removed + (r.errors.length ? '<br><b>오류 ' + r.errors.length + '건</b><br>' + r.errors.map(esc).join('<br>') : '') + '</div>';
      toast('공유 드라이브를 맞췄습니다' + (r.errors.length ? ' (오류 ' + r.errors.length + '건)' : ''), !!r.errors.length);
      await orgBoot(); renderOrg('settings');
    },
    'ship-check': async b => {
      const r = await run(() => api('shipCheck', {}), b);
      if (!r) return;
      S.org.ship = '<div class="hint ' + (r.ok ? '' : 'warn') + '">' + (r.ok ? '연결 정상 · ' + esc(r.name) + ' / ' + esc(r.tab) + ' (' + r.rows + '줄) · <a href="' + esc(r.url) + '" target="_blank" rel="noopener">시트 열기</a>' : esc(r.info)) + '</div>'
        + ((r.recent || []).length ? '<div class="nlog">' + r.recent.map(x => '<div class="' + (x.ok === 'Y' ? '' : 'bad') + '"><small>' + day(x.at) + '</small> ' + esc(x.event) + (x.docNo ? ' · ' + esc(x.docNo) : '') + ' · ' + esc(x.info) + '</div>').join('') + '</div>' : '');
      const el = $('#ship-res'); if (el) el.innerHTML = S.org.ship;
    },
    'doc-edit': () => {
      const d = S.doc.doc;
      newCmp(d.formId, { editing: true, docId: d.docId, formId: d.formId, title: d.title, data: clone(d.data || {}), files: clone(d.files || []), cc: [], line: [], visibility: '', shareWith: [] });
    },
    // v0.22 결재 시작 전 수정: 작성 화면을 그대로 열고(결재선·참조자는 숨김) 제목·내용·지급처·첨부를 고친다
    'pre-edit': () => {
      const d = S.doc.doc, files = clone(d.files || []), pay = (d.data || {}).payees;
      if (Array.isArray(pay)) { const used = new Set(); files.forEach((x, k) => { const i = pay.findIndex((r, j) => (r.files || []).includes(x.name) && !used.has(j + '|' + x.name)); if (i >= 0) { x.row = i; used.add(i + '|' + x.name); } }); }
      newCmp(d.formId, { editing: true, preEdit: true, docId: d.docId, formId: d.formId, title: d.title, data: clone(d.data || {}), files, cc: [], line: [], coop: [], visibility: '', shareWith: [] });
    },
    // v0.24 재무 업체별 이체 완료
    'pm-one': b => payMarkRun([+b.dataset.i], b),
    'pm-sel': b => { const ids = $$('.pm-ck').filter(x => x.checked).map(x => +x.dataset.i); if (!ids.length) return toast('이체한 업체를 골라 주세요', true); payMarkRun(ids, b); },
    'pm-all': () => { const cks = $$('.pm-ck'), on = !cks.every(x => x.checked); cks.forEach(x => { x.checked = on; }); },
    'pm-undo': async b => { const v = await ask('이 업체의 이체 완료를 취소할까요?', { input: false, ok: '취소하기', bad: true }); if (v === null) return; afterAct(await run(() => api('payMark', { docId: S.doc.doc.docId, rows: [+b.dataset.i], unmark: true }), b), '이체 완료를 취소했습니다'); },
    'c-edit-save': async b => {
      const c = S.cmp;
      if (c.preEdit) {
        if (c.files.some(x => x.uploading)) return toast('파일을 올리는 중입니다', true);
        if (!c.title.trim() && c.formId !== 'EXP' && c.formId !== 'PAY' && c.formId !== 'USR' && !(c.formId === 'DRF' && c.data.category && c.data.category !== '자유 기안')) return toast('제목을 입력해 주세요', true);
        const p = cmpPayload();
        const g = await run(() => api('docEdit', { docId: c.docId, title: c.title.trim(), data: p.data, files: p.files }), b);
        if (!g) return;
        closeSheet(); afterAct(g, '수정했습니다. 지금 결재할 차례인 사람에게 알림이 갔어요');
        return;
      }
      if (!c.title.trim() && c.formId !== 'SHP') return toast('제목을 입력해 주세요', true);
      const p = cmpPayload();
      const g = await run(() => api('docEdit', { docId: c.docId, title: c.title.trim(), data: p.data }), b);
      if (!g) return;
      closeSheet(); afterAct(g, '수정했습니다. 발송리스트 시트도 함께 고쳐졌어요');
    },
    'ship-resync': async b => {
      const r = await run(() => api('shipResync', { docId: S.doc.doc.docId }), b);
      if (r) toast('발송리스트에 ' + r.rows + '줄을 다시 썼습니다');
    },
    'attach-folder': async b => {
      const f = $('#af-url').value.trim(); if (!f) return toast('폴더 링크를 넣어 주세요', true);
      const r = await run(() => api('attachFolderSave', { folder: f }), b);
      if (r) { toast('"' + r.name + '" 폴더로 지정했습니다. 부서 폴더 ' + r.made + '개를 새로 만들었어요'); await orgBoot(); renderOrg('settings'); }
    },
    // v0.43 첨부 X = 바로 삭제 (새 작성·임시저장 이어서 작성·결재 전 수정). 전에는 목록 필터 칩 버튼도 'f-del'이라 이 동작이 덮어써져 X가 안 먹었음 (12/24 오미리 과장 제보) → 필터 칩은 'flt-del'
    'f-del': b => {
      const c = S.cmp, i = +b.dataset.i, x = c && c.files[i];
      if (!x) return;
      if (x.uploading) return toast('파일을 올리는 중이라 아직 지울 수 없어요. 다 올라간 뒤 X를 눌러 주세요', true);
      c.files.splice(i, 1); drawFiles(); if (x.row != null && $('#c-files')) drawFields();
      toast('첨부에서 뺐어요: ' + x.name + (c.editing ? ' · [수정 저장]을 눌러야 문서에 반영돼요' : c.docId ? ' · 임시저장하거나 상신하면 반영돼요' : ''));
    },
    'py-add': () => { S.cmp.data.payees.push(newPayee()); drawFields(); const e = $$('[data-pk=method]'); if (e.length) e[e.length - 1].focus(); },
    'biz-set': b => setBiz(b.dataset.v),
    'biz-open': () => { S.cmp.bizOpen = true; drawFields(); const s = $('#c-biz-sel'); if (s) { s.focus(); try { s.showPicker(); } catch (e) { /* 무시 */ } } },
    'py-del': b => { const i = +b.dataset.i, rows = S.cmp.data.payees; if (rows.length < 2) return; rows.splice(i, 1); S.cmp.files.forEach(x => { if (x.row === i) x.row = undefined; else if (x.row > i) x.row--; }); drawFields(); drawFiles(); },
    'st-go': b => stepGo(+b.dataset.n),
    'st-prev': () => stepGo((S.cmp.step || 1) - 1),
    'st-next': () => stepGo((S.cmp.step || 1) + 1),
    mfilt: b => b.closest('.tools').classList.toggle('open'),
    'flt-del': b => { const k = b.dataset.k; if (k === 'per') { S.per = ''; S.from = ''; S.to = ''; } else if (k === 'fo') { S.fo = ''; S.ft = ''; } else S[k] = ''; loadList(); },
    'f-reset': () => { resetF(); loadList(); },
    'ck-go': b => { const it = ($('#c-check')._list || [])[+b.dataset.i]; if (!it || !it.sel) return; const e = $(it.sel); if (!e) return; const es = e.closest('[data-st]'); if (es && S.cmp && $('#sheet').classList.contains('stepper') && +es.dataset.st !== S.cmp.step) { S.cmp.step = +es.dataset.st; stepTag(); } e.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => { if (e.focus) e.focus(); if (it.caret >= 0 && e.setSelectionRange) try { e.setSelectionRange(it.caret, it.caret); } catch (_) {} e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1200); }, 250); },
    'xl-save': async () => {
      const c = S.cmp, steps = (c.line || []).map(st => ({ label: '결재', mode: 'AND', approvers: st.approvers })).concat((c.coop || []).length ? [{ label: '협조', mode: 'AND', approvers: c.coop }] : []);
      if (!steps.length && !(c.cc || []).length) return toast('추가한 결재자·협조자·참조자가 없어요. 먼저 넣은 뒤 저장해 주세요', true);
      const name = await ask('내 결재선 이름', { line: true, required: true, placeholder: '예: 마케팅 광고비, 해외 송금', ok: '저장', text: '지금 넣은 결재자 · 협조자 · 참조자를 저장해요. (고정된 사람은 자동이라 저장하지 않아요)' });
      if (!name) return;
      const l = await run(() => api('lineSave', { name, formId: c.formId, steps, cc: c.cc || [] }));
      if (l) { l.mine = true; S.boot.lines.push(l); toast('"' + name + '" 결재선을 저장했어요'); drawLine(); }
    },
    'date-pick': b => { const i = b.parentNode.querySelector('input[type=date]'); if (i) { try { i.showPicker(); } catch (e) { i.focus(); } } },
    'co-add': async () => { const fx = S.boot.expFixed || {}; const e = await pickPerson('협조자 추가', [...finOf(), fx.leader, fx.final, S.boot.me.email].filter(Boolean).concat(S.cmp.line.map(s => s.approvers[0]), S.cmp.coop || [])); if (!e) return; (S.cmp.coop = S.cmp.coop || []).push(e); drawLine(); },
    'co-del': b => { S.cmp.coop = (S.cmp.coop || []).filter(x => x !== b.dataset.e); drawLine(); },
    'xl-add': async () => { const e = await pickPerson('결재자 추가', fixedPeople().concat([S.boot.me.email], S.cmp.line.map(s => s.approvers[0]), S.cmp.coop || [])); if (!e) return; S.cmp.line.push({ label: '결재', mode: 'AND', approvers: [e] }); drawLine(); },
    'xl-del': b => { S.cmp.line.splice(+b.dataset.i, 1); drawLine(); },
    'st-add': async () => { const e = await pickPerson('결재자 선택', []); if (!e) return; S.cmp.line.push({ label: '승인', mode: 'AND', approvers: [e] }); drawLine(); },
    'st-del': b => { S.cmp.line.splice(+b.dataset.i, 1); drawLine(); },
    'st-up': b => { const i = +b.dataset.i, l = S.cmp.line; if (i > 0) { [l[i - 1], l[i]] = [l[i], l[i - 1]]; drawLine(); } },
    'st-down': b => { const i = +b.dataset.i, l = S.cmp.line; if (i < l.length - 1) { [l[i + 1], l[i]] = [l[i], l[i + 1]]; drawLine(); } },
    mode: b => { S.cmp.line[+b.dataset.i].mode = b.dataset.m; drawLine(); },
    'ap-add': async b => { const s = S.cmp.line[+b.dataset.i]; const e = await pickPerson('이 단계에 추가', s.approvers); if (e) { s.approvers.push(e); drawLine(); } },
    'ap-del': b => { const s = S.cmp.line[+b.dataset.i]; s.approvers = s.approvers.filter(x => x !== b.dataset.e); if (!s.approvers.length) S.cmp.line.splice(+b.dataset.i, 1); drawLine(); },
    'cc-add': async () => { const e = await pickPerson('참조자 추가', S.cmp.cc); if (e) { S.cmp.cc.push(e); drawCc(); } },
    'cc-del': b => { S.cmp.cc = S.cmp.cc.filter(x => x !== b.dataset.e); drawCc(); },
    'line-save': async () => {
      if (!S.cmp.line.length) return toast('결재자를 먼저 넣어 주세요', true);
      const name = await ask('결재선 이름', { line: true, required: true, placeholder: '예: 출고 기본, 마케팅 지출', ok: '저장', check: '다른 사람·사업장도 쓸 수 있게 공유 (공용 결재선)' });
      if (!name) return;
      const l = await run(() => api('lineSave', { name, formId: S.cmp.formId, steps: S.cmp.line, cc: S.cmp.cc, shared: ask.checked }));
      if (l) l.mine = true;
      if (l) { S.boot.lines.push(l); toast('결재선을 저장했습니다'); renderComposeKeep(); }
    },
    'line-del': async b => {
      const v = await ask('이 결재선을 삭제할까요?', { input: false, ok: '삭제', bad: true }); if (v === null) return;
      if (await run(() => api('lineDelete', { lineId: b.dataset.l }), b)) { S.boot.lines = S.boot.lines.filter(l => l.lineId !== b.dataset.l); renderLines(); }
    },
    'c-save': async b => {
      if (S.cmp.files.some(x => x.uploading)) return toast('파일을 올리는 중입니다', true);
      const g = await run(() => api('save', cmpPayload()), b);
      if (g) { S.cmp.docId = g.doc.docId; toast('임시저장했습니다'); S.boot.counts.draft = (S.boot.counts.draft || 0) + (b.dataset.saved ? 0 : 1); b.dataset.saved = 1; renderBoxes(); }
    },
    'rq-new': () => reqSheet(null),
    'rq-edit': () => reqSheet(S.req.req),
    'rq-tab': b => { S.rq.f.tab = b.dataset.t; S.rq.f.st = ''; const s2 = $('[data-rqf=st]'); if (s2) s2.value = ''; drawReqs(); },
    'close-req': () => { closeReq(); history.replaceState(null, '', '#/requests'); },
    'rq-save': async b => {
      const v = n => $(`#rqed [name=${n}]`).value;
      const d = { reqId: b.dataset.q, title: v('title').trim(), type: v('type'), area: v('area'), priority: v('priority'), body: v('body').trim() };
      if (!d.title || !d.body) return toast('제목과 내용을 입력해 주세요', true);
      const g = await run(() => api('reqSave', d), b); if (!g) return;
      closeSheet(); toast(d.reqId ? '수정했어요' : '접수했어요 · ' + g.req.no);
      S.rq.loaded = false;
      if (location.hash === '#/req/' + g.req.reqId) renderRequests(g.req.reqId); else location.hash = '#/req/' + g.req.reqId;
    },
    'rq-status': async b => {
      const to = $('#rq-st').value, note = $('#rq-note').value.trim();
      const g = await run(() => api('reqAct', { reqId: S.req.req.reqId, op: 'status', to, note, assignee: $('#rq-as').value, release: $('#rq-rel') ? $('#rq-rel').value.trim() : '' }), b);
      if (!g) return; S.req = g; renderReq(); toast('저장했어요. 이력에 남았습니다');
      const l = await run(() => api('requests')); if (l) { S.rq.items = l.items; S.boot.requests = l.summary; refreshReqBadge(); drawReqs(); }
    },
    'rq-comment': async b => {
      const t = $('#rq-cmt').value.trim(); if (!t) return toast('댓글 내용을 입력해 주세요', true);
      const r = S.req.req, to = [...document.querySelectorAll('#panel input[name="cmt-to"]:checked')].map(x => x.value);
      const dn = $('#rq-done'), done = !!(dn && dn.checked), rel = ($('#rq-rel') && $('#rq-rel').value.trim()) || r.release || '';
      if (done && r.status !== '반영완료' && await ask('개선완료로 공유할까요?', { input: false, ok: '반영완료로 공유', text: "상태가 '" + r.status + "' → '반영완료'" + (rel ? '(' + rel + ')' : '') + '로 바뀌고 이 댓글이 반영 내용으로 남아요.' + (to.length ? ' 고른 ' + to.length + '명에게 개선 완료 알림이 가요.' : '') }) === null) return;
      const g = await run(() => api('reqAct', { reqId: r.reqId, op: 'comment', note: t, to, done, release: rel }), b); if (!g) return;
      S.req = g; renderReq();
      const m = g.mentioned || [];
      toast((done ? '개선완료로 공유했어요' : '댓글을 등록했어요') + (m.length ? ' · ' + m.map(x => x.name + (x.via === 'flow' ? ' 오토봇 알림' : x.via === 'mail' ? ' 메일 알림(플로우 미연결)' : ' 알림 못 보냄')).join(', ') : ''));
      if (done) { const l = await run(() => api('requests')); if (l) { S.rq.items = l.items; S.boot.requests = l.summary; refreshReqBadge(); drawReqs(); } }
    },
    'rq-withdraw': async b => {
      const v = await ask('요청을 취하할까요?', { input: false, ok: '취하', bad: true }); if (v === null) return;
      const g = await run(() => api('reqAct', { reqId: S.req.req.reqId, op: 'withdraw' }), b); if (g) { S.req = g; renderReq(); toast('취하했어요'); const l = await run(() => api('requests')); if (l) { S.rq.items = l.items; drawReqs(); } }
    },
    'g-new': async () => { await loadReqs(); guideEditor(null); },
    'g-edit': async b => { await loadReqs(); guideEditor(G().list.find(x => x.guideId === b.dataset.g)); },
    'g-copy': async b => { const x = G().list.find(y => y.guideId === b.dataset.g); try { await navigator.clipboard.writeText(tk(x.template)); toast('양식을 복사했어요'); } catch (e) { toast('복사하지 못했어요. 직접 선택해 복사해 주세요', true); } },
    'g-save': async b => {
      const v = n => $(`#ged [name=${n}]`).value;
      const d = { guideId: b.dataset.g, formId: 'EXP', title: v('title').trim(), expType: v('expType'), summary: v('summary'), body: v('body'), checklist: v('checklist').split('\n').map(s => s.trim()).filter(Boolean), titleFormat: v('titleFormat'), evidence: v('evidence'), template: v('template'), note: v('note').trim(), reqId: v('reqId') };
      if (!d.note) return toast('무엇이 바뀌었는지 한 줄 적어 주세요', true);
      const r = await run(() => api('guideSave', d), b);
      if (r) { S.boot.guides = r; if (d.reqId) { S.rq.loaded = false; api('requests').then(x => { S.boot.requests = x.summary; refreshReqBadge(); }).catch(() => {}); } closeSheet(); toast('저장했어요. 모두의 작성 화면에 바로 반영돼요'); renderRules(r.list.find(x => x.title === d.title) ? r.list.find(x => x.title === d.title).guideId : ''); }
    },
    'g-template': () => {
      const c = S.cmp, g = guideFor(c.formId, c.data.expType); if (!g) return;
      const f = formOf(c.formId), r = w33(String(c.data[f.amountField] || '').replace(/[^\d]/g, ''));
      let tpl = tk(g.template);
      if (g.calc === 'withholding33' && r.g) tpl = tpl.replace('{세전}', r.g.toLocaleString('ko-KR')).replace('{소득세}', r.tax.toLocaleString('ko-KR')).replace('{지방세}', r.loc.toLocaleString('ko-KR')).replace('{세후}', r.net.toLocaleString('ko-KR'));
      c.data.body = (c.data.body ? c.data.body + '\n\n' : '') + tpl;
      drawFields(); toast('본문에 양식을 넣었어요. { } 부분을 채워 주세요');
    },
    'c-submit': async b => {
      const c = S.cmp, f = formOf(c.formId);
      const gd = c.data.expType && guideFor(c.formId, c.data.expType);
      if (gd && (gd.checklist || []).length && gd.checklist.some((x, i) => !(c.checks || {})[i])) {
        const go = await ask('체크하지 않은 항목이 있어요', { input: false, ok: '그래도 상신', text: '작성 가이드의 체크리스트를 확인하면 반려를 줄일 수 있어요.' });
        if (go === null) return;
      }
      if (/\{[^}]+\}/.test(String(c.data.body || ''))) {
        const go2 = await ask('본문에 채우지 않은 { } 부분이 있어요', { input: false, ok: '그래도 상신' });
        if (go2 === null) return;
      }
      if (c.files.some(x => x.uploading)) return toast('파일을 올리는 중입니다', true);
      if (!c.title.trim() && c.formId !== 'SHP' && c.formId !== 'EXP' && c.formId !== 'PAY' && c.formId !== 'USR' && !(c.formId === 'DRF' && c.data.category && c.data.category !== '자유 기안')) return toast('제목을 입력해 주세요', true);
      if (!c.line.length && !f.financeCoop && c.formId !== 'SHP' && !xFixed()) return toast('결재선을 지정해 주세요', true);
      const g = await run(() => api('submit', cmpPayload()), b);
      if (!g) return;
      closeSheet(); S.refCands = null;
      api('boot').then(nb => { S.boot = nb; renderBoxes(); }).catch(() => {});
      toast('상신했습니다 · ' + g.doc.docNo);
      S.box = 'progress'; S.listed = false;
      location.hash = '#/doc/' + g.doc.docId;
      loadList();
    },
    'u-sel-all': () => {
      const rows = peopleRows(), all = rows.every(u => S.org.sel.has(u.email));
      rows.forEach(u => { if (all) S.org.sel.delete(u.email); else S.org.sel.add(u.email); });
      drawPeopleList();
    },
    'u-apply': () => {
      const picks = { teamId: $('#bk-team').value, title: $('#bk-title').value, roles: $('#bk-roles').value, leader: $('#bk-leader').value, status: $('#bk-status').value };
      if (!S.org.sel.size) return toast('먼저 바꿀 사람을 체크해 주세요', true);
      if (Object.values(picks).every(x => x === '__keep')) return toast('바꿀 항목을 하나 이상 골라 주세요', true);
      S.org.sel.forEach(email => {
        const u = S.org.users.find(x => x.email === email); if (!u) return;
        const v = curOf(u);
        if (picks.teamId !== '__keep') v.teamId = picks.teamId;
        if (picks.title !== '__keep') v.title = picks.title;
        if (picks.roles !== '__keep') v.roles = picks.roles;
        if (picks.leader !== '__keep') v.leader = picks.leader === '1';
        if (picks.status !== '__keep') v.status = picks.status;
        if (sameV(v, origOf(u))) delete S.org.edits[email]; else S.org.edits[email] = v;
      });
      toast(S.org.sel.size + '명에게 적용했어요. 아래 "전체 저장"을 눌러야 저장돼요');
      drawPeopleList();
    },
    'm-more': b => { b.closest('.mrow').classList.toggle('open'); },
    'rcp-add': () => { S.cmp.data.recipients.push({ rname: '', phone: '', addr: '', items: [{ name: '', qty: '1' }] }); drawFields(); const e = $$('.rcp [data-rp=rname]'); if (e.length) e[e.length - 1].focus(); },
    'addr-save': async b => {
      const r = S.cmp.data.recipients[+b.dataset.ri] || {};
      if (!String(r.rname || '').trim() || !String(r.addr || '').trim()) return toast('받는 사람 이름과 주소를 먼저 넣어 주세요', true);
      const v = await ask('자주 보내는 곳으로 저장', { text: `${r.rname}${r.phone ? ' · ' + r.phone : ''} · ${r.addr}. 다음 출고요청서부터 '주소록에서 불러오기'로 바로 넣을 수 있어요. 나만 보여요.`, line: true, placeholder: '저장할 이름 (예: 강남 사무실)', value: r.rname, ok: '저장' });
      if (v === null) return;
      const a = await run(() => api('addrSave', { label: v, rname: r.rname, phone: r.phone, addr: r.addr }), b);
      if (a) { S.boot.addrs = a; drawFields(); toast('자주 보내는 곳에 저장했어요'); }
    },
    'rcp-del': b => { S.cmp.data.recipients.splice(+b.dataset.ri, 1); drawFields(); },
    'bx-n': b => { const ri = +b.dataset.ri, r = S.cmp.data.recipients[ri]; r.boxes = String(Math.min(BOX_MAX, Math.max(1, (intQ(r.boxes) || 1) + Number(b.dataset.d)))); boxFix(r, true); rcpBoxDraw(ri); },
    'bx-even': b => { const ri = +b.dataset.ri; boxFix(S.cmp.data.recipients[ri], true); rcpBoxDraw(ri); toast('송장마다 고르게 다시 나눴어요'); },
    'rcp-item-add': b => { const ri = +b.dataset.ri; S.cmp.data.recipients[ri].items.push({ name: '', qty: '1' }); drawFields(); const e = $$('[data-ip=name]', $$('.rcp')[ri]); if (e.length) e[e.length - 1].focus(); },
    'rcp-item-del': b => { const r = S.cmp.data.recipients[+b.dataset.ri]; if (r.items.length > 1) r.items.splice(+b.dataset.ii, 1); else r.items = [{ name: '', qty: '1' }]; drawFields(); },
    ulog: b => { const bx = $('#leftbox'); if (bx) bx.open = true; drawUserLog(b.dataset.e || ''); },
    'fr-check': async b => { const r = await run(() => api('flowRoster', { dry: true }), b); if (r) { frStat(r); frRes(r); } },
    'fr-on': async b => { const r = await run(() => api('flowRoster', { on: b.checked })); if (r) { frStat(r); toast(r.on ? '매일 09:00 자동 퇴사 처리를 켰습니다' : '자동 퇴사 처리를 껏습니다'); } else b.checked = !b.checked; },
    'fr-apply': async b => {
      const em = [...document.querySelectorAll('#frres input[name="fr-pick"]:checked')].map(x => x.value); if (!em.length) return toast('퇴사 처리할 사람을 골라 주세요', true);
      const nm = ((S.org.fr && S.org.fr.leave) || []).filter(x => em.includes(x.email)).map(x => x.name);
      if (await ask(nm.length + '명을 퇴사 처리할까요?', { input: false, ok: '퇴사 처리', bad: true, text: nm.join(', ') + ' · 플로우 회사조직도에 없는 사람입니다. 결재선·설정·내 결재선에서 빠지고 진행 중 문서의 차례는 생략돼요.' }) === null) return;
      const r = await run(() => api('flowRoster', { dry: false, emails: em }), b); if (!r) return;
      const okN = (r.applied || []).filter(x => x.ok), bad = (r.applied || []).filter(x => !x.ok);
      toast(okN.length + '명 퇴사 처리했어요' + (bad.length ? ' · 실패 ' + bad.map(x => x.name + '(' + x.text + ')').join(', ') : ''), !!bad.length);
      const u = await run(() => api('adminUsers')); if (u) S.org.users = u; await orgBoot(); drawHistory();
    },
    'u-undo': () => { S.org.edits = {}; drawPeopleList(); },
    'u-save-all': async b => {
      const ed = S.org.edits, emails = Object.keys(ed); if (!emails.length) return;
      const appr = emails.filter(e => { const u = S.org.users.find(x => x.email === e); return u && u.status === 'pending' && ed[e].status === 'active'; }).length;
      const left = emails.filter(e => ed[e].status === 'left').length;
      const v = await ask(emails.length + '명의 변경을 저장할까요?', { input: false, ok: '전체 저장', text: (appr ? '승인 ' + appr + '명: 각자에게 승인 메일이 가고 바로 로그인할 수 있어요. ' : '') + (left ? '퇴사 ' + left + '명: 로그인과 공유 드라이브 권한이 막히고, 결재선·부서장·내 결재선·플로우 멘션에서 빠지며 진행 중 문서의 결재 차례는 생략돼요. ' : '') + '부서나 권한이 바뀌면 공유 드라이브 권한도 함께 맞춰져요. 재무팀·인사팀 실무자로 승인하거나 옮기면 그 부서 담당 결재선(재무 협조·인사 참조 등)에 자동으로 들어가고, 전임자가 처리하던 진행 문서와 지난 문서도 넘겨받아요.' });
      if (v === null) return;
      const items = emails.map(e => ({ email: e, patch: { teamId: ed[e].teamId, title: ed[e].title, roles: ed[e].roles, isLeader: ed[e].leader, status: ed[e].status } }));
      const r = await run(() => api('adminUpdateUsers', { items }), b);
      if (!r) return;
      S.org.edits = {}; S.org.sel = new Set();
      await orgBoot(); await renderOrg('people');
      if (r.errors.length) await ask('일부는 저장하지 못했어요', { input: false, ok: '확인', text: r.errors.join('\n') });
      else toast(r.saved + '명을 저장했습니다');
      if ((r.leave || []).length) await ask('퇴사 처리로 함께 정리한 내용', { input: false, ok: '확인', text: r.leave.map(x => x.name + ': ' + x.text + (x.warn && x.warn.length ? '\n  ※ ' + x.warn.join('\n  ※ ') : '')).join('\n') });
      if ((r.join || []).length) await ask('담당 자리에 자동으로 연결한 내용', { input: false, ok: '확인', text: r.join.map(x => x.name + ': ' + x.text + (x.warn && x.warn.length ? '\n  ※ ' + x.warn.join('\n  ※ ') : '')).join('\n') });
    },
    'u-approve': async b => { const e = b.closest('[data-u]').dataset.u; if (await run(() => api('adminBulk', { emails: [e], op: 'approve' }), b)) { toast('승인했습니다. 메일로 알려 드렸어요'); await orgBoot(); renderOrg('people'); } },
    'u-approve-sel': async b => { const emails = $$('[data-usel]:checked').map(x => x.dataset.usel); if (!emails.length) return; const r = await run(() => api('adminBulk', { emails, op: 'approve' }), b); if (r) { toast(r.done + '명을 승인했습니다'); await orgBoot(); renderOrg('people'); } },
    'u-approve-all': async b => {
      const emails = S.org.users.filter(u => u.status === 'pending').map(u => u.email);
      const v = await ask('대기 ' + emails.length + '명을 모두 승인할까요?', { input: false, ok: '전체 승인', text: '승인된 사람은 바로 로그인할 수 있고 승인 메일을 받습니다. 부서·직급은 승인 후에도 고칠 수 있어요.' }); if (v === null) return;
      const r = await run(() => api('adminBulk', { emails, op: 'approve' }), b); if (r) { toast(r.done + '명을 승인했습니다'); await orgBoot(); renderOrg('people'); }
    },
    'u-add': async () => {
      const f = await formDialog('인원 추가', `<label class="fl req"><span>이메일</span><input name="email" type="email" required placeholder="gmail, @liveorals.com, @liveliveh.com"></label>
        <label class="fl req"><span>이름</span><input name="name" required></label>
        <label class="fl req"><span>부서</span><select name="teamId">${teamOpts('')}</select></label>
        <label class="fl"><span>직급</span><select name="title">${['', ...TITLES].map(t => `<option value="${t}">${t || '선택'}</option>`).join('')}</select></label>
        <p class="sub">추가하면 바로 사용할 수 있습니다.</p>`, '추가');
      if (!f) return;
      const r = await run(() => api('adminUpdateUser', { email: f.email, create: true, patch: { name: f.name, teamId: f.teamId, title: f.title, status: 'active' } }));
      if (r) { toast('추가했습니다'); await orgBoot(); renderOrg('people'); if (r.join && r.join.text) await ask('담당 자리에 자동으로 연결한 내용', { input: false, ok: '확인', text: f.name + ': ' + r.join.text + ((r.join.warn || []).length ? '\n  ※ ' + r.join.warn.join('\n  ※ ') : '') }); }
    },
    'org-save': async b => {
      const el = b.closest('[data-org]'), d = { orgId: el.dataset.org };
      $$('[data-of]', el).forEach(x => { d[x.dataset.of] = x.value; });
      if (await run(() => api('orgSave', d), b)) { toast('저장했습니다'); await orgBoot(); renderOrg('settings'); }
    },
    'team-save': async b => {
      const row = b.closest('[data-t]');
      const d = { teamId: row.dataset.t, orgId: row.dataset.o, name: $('[data-tf=name]', row).value, leaderEmail: $('[data-tf=leader]', row).value, visibility: $('[data-tf=visibility]', row).value, shareTeams: $$('[data-ts]:checked', row).map(x => x.dataset.ts), driveUrl: $('[data-tf=driveUrl]', row).value.trim() };
      if (await run(() => api('teamSave', d), b)) { toast('저장했습니다'); await orgBoot(); renderOrg('settings'); }
    },
    'os-reset': () => { drawOrgSettings(); toast('되돌렸습니다'); },
    'os-save': async b => {
      const rows = osDirtyRows(), orgs = osDirtyOrgs();
      if (!rows.length && !orgs.length) return;
      b.disabled = true;
      let n = 0; const fail = [];
      for (const id of orgs) { const d = { orgId: id }; $$('[data-org="' + id + '"] [data-of]').forEach(x => { d[x.dataset.of] = x.value; }); try { await api('orgSave', d); n++; } catch (e) { fail.push(e.message); } }
      for (const r of rows) {
        const d = { teamId: r.dataset.t, orgId: r.dataset.o, name: $('[data-tf=name]', r).value.trim(), leaderEmail: $('[data-tf=leader]', r).value, visibility: $('[data-tf=visibility]', r).value, shareTeams: $$('[data-ts]:checked', r).map(x => x.dataset.ts) };
        try { await api('teamSave', d); n++; } catch (e) { fail.push(d.name + ': ' + e.message); }
      }
      toast(fail.length ? n + '곳 저장, ' + fail.length + '곳 실패: ' + fail[0] : n + '곳 저장했습니다', !!fail.length);
      await orgBoot(); renderOrg('settings');
    },
    'team-add': async b => {
      const f = await formDialog('부서 추가', '<label class="fl req"><span>부서 이름</span><input name="name" required maxlength="40"></label>', '추가'); if (!f) return;
      if (await run(() => api('teamSave', { orgId: b.dataset.o, name: f.name, visibility: '', shareTeams: [] }))) { toast('부서를 추가했습니다'); await orgBoot(); renderOrg('settings'); }
    },
    'n-toggle': async b => { const r = await run(() => api('prefsSave', { [b.dataset.k]: b.checked })); if (r) { S.boot.me.notify = r.notify; toast(b.checked ? '켰습니다' : '껐습니다'); } else b.checked = !b.checked; },
    'n-test': async b => { const r = await run(() => api('notifyTest'), b); if (r) toast(r.ok ? '보냈습니다. 메일과 메신저를 확인해 보세요' : '메일은 보냈지만 메신저 전송은 실패했어요: ' + r.info, !r.ok); },
    'share-edit': async () => {
      const g = S.doc, sh = g.share;
      const r = await shareDialog({ visibility: sh.visibility === S.boot.defaultVis ? '' : sh.visibility, shareWith: sh.with.map(w => w.key) }); if (!r) return;
      afterAct(await run(() => api('shareSet', { docId: g.doc.docId, visibility: r.visibility, shareWith: r.shareWith })), '공개 범위를 바꿨습니다');
    },
    'c-share': async () => { const r = await shareDialog({ visibility: S.cmp.visibility || '', shareWith: S.cmp.shareWith || [] }); if (r) { S.cmp.visibility = r.visibility; S.cmp.shareWith = r.shareWith; drawCmpShare(); } }
  };
  function renderComposeKeep() { const sel = $('#c-lines'); if (sel) sel.innerHTML = '<option value="">내 결재선 불러오기</option>' + S.boot.lines.map(l => `<option value="${esc(l.lineId)}">${esc(l.name)}</option>`).join(''); }
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  document.addEventListener('click', e => {
    if (e.target.closest('dialog')) return; // 대화상자는 자체 처리
    const a = e.target.closest('[data-a]');
    if (a) { if (a.tagName !== 'INPUT') e.preventDefault(); const fn = ACT[a.dataset.a]; if (fn) fn(a, e); return; }
    if (e.target.closest('[data-stop]')) return;
    const rr = e.target.closest('[data-req]');
    if (rr) { location.hash = '#/req/' + rr.dataset.req; return; }
    const row = e.target.closest('[data-doc]');
    if (row) location.hash = '#/doc/' + row.dataset.doc;
  });
  document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.rqf === 'q') { S.rq.f.q = e.target.value.trim(); drawReqs(); } });
  // v0.33 댓글 칸에 '@'(맨 앞 또는 띄어쓴 뒤)를 치면 인명부에서 사람 고르기 → 고르면 '@'는 지우고 지정 칩으로
  document.addEventListener('input', async e => {
    const el = e.target; if ((el.id !== 'cmt' && el.id !== 'rq-cmt') || e.data !== '@' || !el.closest('#panel') || !document.querySelector('#panel #cmt-to')) return;
    const at = el.selectionStart - 1; if (at < 0 || el.value[at] !== '@' || (at > 0 && !/\s/.test(el.value[at - 1]))) return;
    const pick = await cmtPick();
    if (pick && el.value[at] === '@') { el.value = el.value.slice(0, at) + el.value.slice(at + 1); el.setSelectionRange(at, at); }
    el.focus();
  });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.lf != null && S.doc) { const list = Array.from(e.target.files || []); e.target.value = ''; if (list.length) lateSend(+e.target.dataset.lf, list, [], '', null); return; } // v0.29 후발행 증빙 파일·사진
    if (e.target.dataset && e.target.dataset.rqf && e.target.dataset.rqf !== 'q') { S.rq.f[e.target.dataset.rqf] = e.target.value; drawReqs(); return; }
    const s = e.target.closest('[data-sel]');
    if (!s) return;
    if (s.checked) S.sel.add(s.dataset.sel); else S.sel.delete(s.dataset.sel);
    updateBulk();
  });
  window.addEventListener('hashchange', route);
  let pfT = 0;
  document.addEventListener('mouseover', e => { const r = e.target.closest && e.target.closest('[data-doc]'); if (!r || !S.boot) return; clearTimeout(pfT); pfT = setTimeout(() => prefetchDoc(r.dataset.doc), 150); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.doc && !$('#dlg').open) { if (S.doc2) closeDoc2(); else ACT['close-doc'](); } });

  // ---------- 시작 ----------
  (async function init() {
    if (DEMO) {
      try { for (const f of ['demo-gas-stub.js', 'demo-engine.js', 'demo-seed.js', 'demo.js']) await loadScript(f); }
      catch (e) { app.innerHTML = '<div class="center"><p class="err">체험 모드 파일을 불러오지 못했습니다.</p></div>'; return; }
    }
    if (!DEMO) {
      const r = oauthReturn(); // 구글에서 막 돌아온 경우
      if (r && r.idToken) return finishLogin(r);
      if (r) return renderLogin(r.err);
    }
    if (S.token) return start();
    // 로그인 키가 없거나 끝남 → 예전에 로그인한 브라우저면 구글에 조용히 다녀옴(클릭 없음), 아니면 로그인 버튼
    if (canSilent()) { busy('로그인 중…'); return googleGo({ silent: true }); }
    renderLogin('');
  })();
})();

document.addEventListener('click', e => { if (!(e.target.closest && e.target.closest('.more-w'))) document.querySelectorAll('.more-w.open').forEach(x => x.classList.remove('open')); });
