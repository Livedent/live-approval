/* 라이브 전자결재 v0.3 화면 (빌드 도구 없는 순수 JS)
 * 구성: 공통 도구 → API/로그인 → 틀(사이드·탭바) → 목록 → 문서 보기 → 작성 → 내 결재선·관리 → 클릭 처리
 * 서버 동작 이름은 server/Code.gs 의 ROUTES 와 같다.
 */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const DEMO = !CFG.API_URL || new URLSearchParams(location.search).has('demo');
  const app = document.getElementById('app');
  const TKEY = DEMO ? 'la_demo_t' : 'la_t'; // 게스트(체험)와 실제 로그인을 섞지 않음

  // ---------- 공통 도구 ----------
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => (n === '' || n == null || isNaN(Number(n))) ? '' : Number(n).toLocaleString('ko-KR') + '원';
  const day = s => String(s || '').slice(0, 10);
  const clone = o => JSON.parse(JSON.stringify(o));
  const ST = { draft: '임시저장', progress: '진행중', done: '완료', rejected: '반려', withdrawn: '회수' };
  const SS = { wait: '대기', pending: '결재 차례', approved: '승인', rejected: '반려', skipped: '생략', canceled: '취소' };
  const BOXES = [['todo', '결재 대기'], ['progress', '진행중'], ['done', '완료'], ['rejected', '반려·회수'], ['cc', '참조'], ['draft', '임시저장']];
  const LABELS = ['승인', '합의', '협조', '확인'];
  const P = {
    check: 'M5 12l5 5L20 7', clock: 'M12 7v5l3 2M12 21a9 9 0 110-18 9 9 0 010 18z', done: 'M4 6h16M4 12h16M4 18h10', menu: 'M4 7h16M4 12h16M4 17h16',
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', search: 'M11 18a7 7 0 110-14 7 7 0 010 14zM20 20l-4-4', lock: 'M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z',
    clip: 'M8 12l6-6a3 3 0 014 4l-8 8a5 5 0 01-7-7l7-7', down: 'M12 4v12M7 11l5 5 5-5M5 20h14', up: 'M12 19V7M7 12l5-5 5 5', dn: 'M12 5v12M7 12l5 5 5-5',
    inbox: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5', file: 'M7 3h7l5 5v13H7zM14 3v5h5',
    book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7M8 11h7',
    msg: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5'
  };
  const icon = (n, cls) => `<svg class="ico ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;

  const S = { rq: { items: [], f: { tab: 'open', type: '', st: '', q: '' }, loaded: false, canManage: false }, req: null, token: sessionStorage.getItem(TKEY) || '', boot: null, box: 'todo', list: [], total: 0, sel: new Set(), q: '', formId: '', doc: null, cmp: null, view: '', refCands: null };
  const isMe = r => S.boot && S.boot.me.roles.includes(r);
  // ---------- 규칙·매뉴얼 도구 ----------
  const DAY = 86400000;
  const isNew = (at, days) => at && (Date.now() - new Date(at).getTime()) < (days || 14) * DAY;
  const G = () => (S.boot && S.boot.guides) || { list: [], logs: [], canEdit: false };
  function md(s) {
    const out = []; let ul = false;
    String(s || '').split('\n').forEach(line => {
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
  async function api(action, data) {
    let j;
    if (DEMO) { await new Promise(r => setTimeout(r, 60)); j = window.MockApi(S.token, action, clone(data || {})); }
    else {
      let res;
      try { res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify({ token: S.token, action, data: data || {} }) }); }
      catch (e) { throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요'); }
      j = await res.json();
    }
    if (!j.ok) {
      if (/^auth_/.test(j.error)) { setToken(''); renderLogin(j.message); }
      throw new Error(j.message || j.error);
    }
    return j.data;
  }
  async function run(fn, btn) {
    if (btn) btn.disabled = true;
    try { return await fn(); } catch (e) { toast(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
  }
  function setToken(t) { S.token = t; if (t) sessionStorage.setItem(TKEY, t); else sessionStorage.removeItem(TKEY); }

  // ---------- 로그인, 가입 ----------
  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }

  function renderLogin(msg) {
    const name = CFG.APP_NAME || '라이브 전자결재';
    app.innerHTML = `<div class="center"><div class="card login"><div class="logo">LIVE</div><h1>${esc(name)}</h1>
      <p class="sub">회사 구글 계정(@liveorals.com, @liveliveh.com)으로 로그인하세요.<br>그 외 구글 계정은 게스트 공간으로 들어갑니다.</p>
      ${DEMO ? demoWho() : '<div id="gbtn"></div>'}${msg ? `<p class="err">${esc(msg)}</p>` : ''}
      ${DEMO ? (CFG.API_URL ? '<p><a href="./">회사 계정 로그인으로 돌아가기</a></p>' : '') : '<div class="sep"></div><p class="sub">로그인 없이 가짜 데이터로 둘러볼 수도 있어요.</p><a class="btn wide" href="?demo=1">로그인 없이 체험하기</a>'}</div></div>`;
    if (DEMO) return;
    loadScript('https://accounts.google.com/gsi/client').then(() => {
      google.accounts.id.initialize({ client_id: CFG.CLIENT_ID, callback: r => { setToken(r.credential); start(); }, auto_select: true, cancel_on_tap_outside: false });
      google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ko' });
      google.accounts.id.prompt();
    }).catch(() => toast('구글 로그인 모듈을 불러오지 못했습니다', true));
  }
  function demoWho() {
    return `<p><span class="demo">게스트 체험</span> 실제 회사 데이터가 아닌 가짜 데이터이고, 이 브라우저에만 저장됩니다. 누구로 들어갈까요? (들어간 뒤 로그아웃하면 다른 사람으로 바꿔 결재 흐름을 볼 수 있어요)</p>
      <div class="who">${window.DEMO_PEOPLE.map(p => `<button data-a="demo-as" data-e="${esc(p[0])}"><b>${esc(p[1])}</b><small>${esc(p[3])}</small></button>`).join('')}</div>
      <p><button class="link" data-a="demo-reset">체험 데이터 처음으로</button></p>`;
  }

  async function renderRegister(me) {
    const teams = await run(() => api('teams')) || [];
    app.innerHTML = `<div class="center"><form class="card" id="regf"><h3>처음 오셨네요</h3><p class="sub">${esc(me.email)}</p>
      <label class="fl req"><span>이름</span><input name="name" required value="${esc(me.name)}"></label>
      <label class="fl req"><span>소속</span><select name="ct">${teams.map(t => `<option value="${esc(t.company + '|' + t.team)}">${esc(t.company + ' · ' + t.team)}</option>`).join('')}</select></label>
      <label class="fl"><span>직급</span><input name="title" list="titles" placeholder="예: 대리"></label>
      <datalist id="titles">${['사원', '주임', '대리', '과장', '차장', '부장', '팀장', '부팀장', '실장', '소장', '반장', '원장'].map(t => `<option>${t}</option>`).join('')}</datalist>
      <button class="btn pri wide">가입 요청</button><p class="sub">관리자가 승인하면 메일로 알려 드립니다.</p></form></div>`;
    $('#regf').onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)), ct = f.ct.split('|');
      const u = await run(() => api('register', { name: f.name, company: ct[0], team: ct[1], title: f.title }), $('#regf button'));
      if (u) renderPending(u);
    };
  }
  function renderPending(u) {
    app.innerHTML = `<div class="center"><div class="card login"><div class="logo">LIVE</div><h1>승인 대기 중</h1>
      <p class="sub">${esc(u.name)}님, 관리자 승인 후 사용할 수 있습니다.</p><button class="btn" data-a="reload">다시 확인</button>
      <p><button class="link" data-a="logout">다른 계정으로 로그인</button></p></div></div>`;
  }

  async function start() {
    const me = await run(() => api('me'));
    if (!me) return;
    if (!me.user) return renderRegister(me);
    if (me.user.status !== 'active') return renderPending(me.user);
    S.boot = await run(() => api('boot'));
    if (!S.boot) return;
    renderShell();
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
          <div class="brand"><span class="logo sm">LIVE</span>${esc(b.config.appName)}${DEMO ? '<span class="demo">체험</span>' : ''}${b.guest ? '<span class="demo">게스트</span>' : ''}</div>
          <button class="btn pri wide" data-a="new">${icon('plus')} 문서 작성</button>
          <a class="rulebtn" href="#/rules" data-v="rules">${icon('book')}<span>규칙·매뉴얼<small>지결 작성 기준, 바뀐 규칙</small></span>${(() => { const n = G().list.filter(g => isNew(g.updatedAt)).length; return n ? `<em>NEW ${n}</em>` : ''; })()}</a>
          <a class="reqbtn" href="#/requests" data-v="requests">${icon('msg')}<span>개선 요청<small>불편·수정 요청을 올려 주세요</small></span>${(b.requests && b.requests.open) ? `<em>${b.requests.open}</em>` : ''}</a>
          <nav id="boxes" style="margin-top:6px"></nav>
          <div class="sep"></div>
          <nav>${isMe('admin') || isMe('finance') ? `<a href="#/box/all" data-box="all">${icon('inbox')}전체 문서</a>` : ''}
            <a href="#/lines" data-v="lines">${icon('check')}내 결재선</a>${isMe('admin') ? `<a href="#/admin" data-v="admin">${icon('file')}사용자 관리</a>` : ''}</nav>
          <div class="me"><b>${esc(b.me.name)}</b><span>${esc(b.me.company)} · ${esc(b.me.team)} ${esc(b.me.title)}</span><span><button class="link" data-a="logout">로그아웃</button></span></div>
        </aside>
        <main class="main" id="main"></main>
        <section class="panel" id="panel"><div class="placeholder">${icon('file')}<p>문서를 선택하세요</p></div></section>
      </div>
      <section class="sheet" id="sheet"></section>
      <nav class="tabbar">
        <a href="#/box/todo" data-tab="todo">${icon('check')}결재대기<em id="tb-todo"></em></a>
        <a href="#/box/progress" data-tab="progress">${icon('clock')}진행중</a>
        <button data-a="new" class="fab" aria-label="문서 작성"><span>${icon('plus')}</span></button>
        <a href="#/rules" data-v="rules">${icon('book')}규칙<em>${G().list.some(g => isNew(g.updatedAt, 7)) ? 'N' : ''}</em></a>
        <button data-a="menu">${icon('menu')}더보기</button>
      </nav>
      <div class="scrim" data-a="scrim"></div>`;
    renderBoxes();
  }
  function renderBoxes() {
    const c = S.boot.counts || {};
    $('#boxes').innerHTML = BOXES.map(([k, n]) => `<a href="#/box/${k}" data-box="${k}">${n}${k === 'todo' && c.todo ? `<em>${c.todo}</em>` : ''}${k === 'draft' && c.draft ? `<em class="g">${c.draft}</em>` : ''}</a>`).join('');
    const tb = $('#tb-todo'); if (tb) tb.textContent = c.todo || '';
    markNav();
  }
  function markNav() {
    $$('[data-box]').forEach(a => a.classList.toggle('on', S.view === 'list' && a.dataset.box === S.box));
    $$('[data-v]').forEach(a => a.classList.toggle('on', S.view === a.dataset.v));
    $$('[data-tab]').forEach(a => a.classList.toggle('on', S.view === 'list' && a.dataset.tab === S.box));
  }
  function closeDrawer() { document.body.classList.remove('drawer'); }

  // ---------- 화면 이동 ----------
  function route() {
    if (!S.boot) return;
    const h = location.hash.replace(/^#\/?/, '').split('/');
    closeDrawer();
    if (h[0] === 'doc' && h[1]) { if (S.view !== 'list') loadList(); return openDoc(h[1]); }
    if (h[0] === 'admin') return renderAdmin();
    if (h[0] === 'rules') return renderRules(h[1]);
    if (h[0] === 'requests') return renderRequests();
    if (h[0] === 'req' && h[1]) { if (S.view === 'requests' && S.rq.loaded) return openReq(h[1]); return renderRequests(h[1]); }
    if (h[0] === 'lines') return renderLines();
    const box = h[0] === 'box' && h[1] ? h[1] : 'todo';
    closePanel();
    if (S.view === 'list' && S.box === box && S.listed) return;
    S.box = box; S.q = ''; S.formId = '';
    loadList();
  }

  // ---------- 목록 ----------
  async function loadList() {
    S.view = 'list'; S.listed = false; markNav();
    const name = (BOXES.find(b => b[0] === S.box) || ['all', '전체 문서'])[1];
    const recent = G().logs.find(l => isNew(l.at, 7));
    const rg = recent && G().list.find(g => g.guideId === recent.guideId);
    $('#main').innerHTML = `${rg ? `<a class="rulebar" href="#/rules/${esc(rg.guideId)}">${icon('book')}<span><b>최근 바뀐 규칙</b> ${day(recent.at)} · ${esc(rg.title)}: ${esc(recent.note)}</span><i>보기 ›</i></a>` : ''}
      ${(() => { const l = (S.boot.requests || {}).last; return l && isNew(l.at, 7) ? `<a class="rulebar" href="#/req/${esc(l.reqId)}">${icon('msg')}<span><b>개선 반영</b> ${esc(l.release)} · ${esc(l.title)}</span><i>보기 ›</i></a>` : ''; })()}
      <div class="tb"><h2>${esc(name)}<small id="cnt"></small></h2><span class="grow"></span>
        ${S.box === 'todo' ? '<button class="btn sm pri" data-a="bulk" id="bulkBtn" disabled>선택 승인</button>' : ''}
        <button class="btn sm" data-a="csv">${icon('down')} CSV</button></div>
      ${S.boot.guest ? '<p class="hint">게스트 공간입니다. 회사 문서·직원은 보이지 않고, 결재선에는 게스트끼리만 넣을 수 있어요. 혼자 써 보려면 결재선에 본인을 넣으면 자동 승인돼요.</p>' : ''}
      <div class="tools"><div class="q">${icon('search')}<input id="q" type="search" placeholder="제목, 문서번호, 기안자 검색" value="${esc(S.q)}"></div>
        <select id="ff"><option value="">모든 서식</option>${S.boot.forms.map(f => `<option value="${f.formId}" ${S.formId === f.formId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
      <div id="rows" class="rows${S.box === 'todo' ? ' ck' : ''}"><div class="empty"><div class="spin" style="margin:auto"></div></div></div>`;
    let t;
    $('#q').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value.trim(); fetchList(); }, 300); };
    $('#ff').onchange = e => { S.formId = e.target.value; fetchList(); };
    await fetchList();
  }
  async function fetchList() {
    const r = await run(() => api('list', { box: S.box, q: S.q, formId: S.formId, limit: 300 }));
    if (!r) return;
    S.list = r.items; S.total = r.total; S.sel.clear(); S.listed = true;
    S.boot.counts = r.counts; renderBoxes(); renderRows();
  }
  function renderRows() {
    const el = $('#rows'); if (!el) return;
    $('#cnt').textContent = ` ${S.total}건`;
    const ck = S.box === 'todo';
    const head = `<div class="rh">${ck ? '<span></span>' : ''}<span>서식 · 번호</span><span>제목</span><span>기안자</span><span style="text-align:right">금액</span><span class="c-line">결재선</span><span style="text-align:right">상태</span></div>`;
    el.innerHTML = S.list.length ? head + S.list.map(x => rowHtml(x, ck)).join('') : `<div class="empty">${S.box === 'todo' ? '결재할 문서가 없습니다' : '문서가 없습니다'}</div>`;
    updateBulk();
  }
  function rowHtml(x, ck) {
    const line = x.line.map(s => `<span class="dot s-${s.s}${s.k ? ' lk' : ''}" title="${esc(s.l + ' · ' + (SS[s.s] || ''))}">${esc(s.n)}</span>`).join('<i class="arr">›</i>');
    const on = S.doc && S.doc.doc.docId === x.docId ? ' on' : '';
    return `<div class="row${on}" data-doc="${esc(x.docId)}">
      ${ck ? `<label class="ck" data-stop><input type="checkbox" data-sel="${esc(x.docId)}" ${S.sel.has(x.docId) ? 'checked' : ''} aria-label="선택"></label>` : ''}
      <div class="c-form"><span class="chip k-${esc(x.kind)}">${esc(x.formName)}</span><small>${esc(x.docNo || '번호 없음')}</small></div>
      <div class="c-title"><b>${esc(x.title || '(제목 없음)')}</b>${x.category ? `<small>${esc(x.category)}</small>` : ''}</div>
      <div class="c-who">${esc(x.authorName)}<small>${esc(x.team)}</small></div>
      <div class="c-amt">${won(x.amount)}</div>
      <div class="c-line">${line}</div>
      <div class="c-st"><span class="badge b-${x.status}">${ST[x.status] || x.status}</span><small>${day(x.submittedAt || x.createdAt)}</small></div></div>`;
  }
  function updateBulk() { const b = $('#bulkBtn'); if (b) { b.disabled = !S.sel.size; b.textContent = S.sel.size ? `선택 승인 (${S.sel.size})` : '선택 승인'; } }
  function markRow() { $$('.row').forEach(r => r.classList.toggle('on', !!S.doc && r.dataset.doc === S.doc.doc.docId)); }

  // ---------- 문서 보기 ----------
  async function openDoc(id) {
    const p = $('#panel'); p.classList.add('open'); document.body.classList.add('doc-open');
    p.innerHTML = '<div class="placeholder"><div class="spin"></div></div>';
    const g = await run(() => api('get', { docId: id }));
    if (!g) return closePanel();
    S.doc = g; renderDoc(); markRow();
  }
  function closePanel() {
    S.doc = null; S.req = null;
    const p = $('#panel'); if (!p) return;
    p.classList.remove('open'); document.body.classList.remove('doc-open');
    p.innerHTML = `<div class="placeholder">${icon('file')}<p>문서를 선택하세요</p></div>`;
    markRow();
  }
  const visible = (fd, data) => !fd.showIf || String(data[fd.showIf.field] || '') === String(fd.showIf.eq);
  function fieldView(fd, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '<span class="sub">-</span>';
    if (fd.type === 'money') return '<b>' + won(v) + '</b>';
    if (fd.type === 'table') {
      const cols = fd.columns || [];
      return `<table class="mini"><tr>${cols.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr>${v.map(r => `<tr>${cols.map(c => `<td>${esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</table>`;
    }
    if (fd.type === 'docref') return v.map(r => `<a href="#/doc/${esc(r.docId)}">${esc(r.docNo)} ${esc(r.title)}</a>`).join('<br>');
    return esc(v);
  }
  function groupSteps(steps) {
    const m = new Map();
    steps.forEach(s => { if (!m.has(s.seq)) m.set(s.seq, []); m.get(s.seq).push(s); });
    return Array.from(m.values());
  }
  function renderDoc() {
    const g = S.doc, d = g.doc, c = g.can, f = g.form;
    const line = groupSteps(g.steps).map(rows => `<div class="stp${rows.some(r => r.status === 'pending') ? ' now' : ''}">
        <div class="sl">${esc(rows[0].label)}${rows[0].locked === 'Y' ? icon('lock') : ''}${rows.length > 1 ? `<span>· ${rows[0].mode === 'OR' ? '1명' : '전원'}</span>` : ''}</div>
        ${rows.map(r => `<div class="sp s-${r.status}"><b>${esc(r.approverName)}</b><small>${SS[r.status] || r.status}${r.actedAt ? ' · ' + day(r.actedAt) : ''}</small>${r.comment ? `<q>${esc(r.comment)}</q>` : ''}</div>`).join('')}</div>`).join('');
    const fields = (f.fields || []).filter(fd => visible(fd, d.data || {})).map(fd => `<div class="fv"><dt>${esc(fd.label)}</dt><dd>${fieldView(fd, (d.data || {})[fd.key])}</dd></div>`).join('');
    const files = (d.files || []).map(x => `<div class="file">${icon('clip')}<span>${esc(x.name)}</span><button class="btn sm" data-a="dl" data-f="${esc(x.fileId)}">받기</button></div>`).join('');
    const acts = [];
    if (c.edit) acts.push(`<button class="btn bad" data-a="remove">삭제</button>`, `<button class="btn pri" data-a="edit">이어서 작성</button>`);
    if (c.withdraw) acts.push(`<button class="btn" data-a="withdraw">회수</button>`);
    if (c.addApprover) acts.push(`<button class="btn" data-a="add-approver">결재자 추가</button>`);
    if (c.copy && d.status !== 'draft') acts.push(`<button class="btn" data-a="copy">복제해서 작성</button>`);
    if (c.reject) acts.push(`<button class="btn bad" data-a="reject">반려</button>`);
    if (c.decide) acts.push(`<button class="btn" data-a="decide">전결</button>`);
    if (c.approve) acts.push(`<button class="btn pri" data-a="approve">${icon('check')} 승인</button>`);
    $('#panel').innerHTML = `
      <div class="ph"><button class="ic" data-a="close-doc" aria-label="닫기">${icon('x')}</button><span class="chip k-${esc(d.kind)}">${esc(d.formName)}</span>
        <span class="badge b-${d.status}">${ST[d.status] || d.status}</span><span class="grow"></span><small>${esc(d.docNo)}</small></div>
      <div class="pb">
        <h2>${esc(d.title || '(제목 없음)')}</h2>
        <div class="meta">${esc(d.authorName)} · ${esc(d.team)} · ${day(d.submittedAt || d.createdAt)}${d.amount !== '' && d.amount != null ? ' · <b>' + won(d.amount) + '</b>' : ''}</div>
        ${line ? `<div class="line">${line}</div>` : ''}
        <dl class="fields">${fields}</dl>
        ${files ? `<h4>첨부 ${d.files.length}</h4><div class="files">${files}</div>` : ''}
        ${d.pdfFileId ? `<h4>보관 문서</h4><div class="file">${icon('file')}<span>${esc(d.docNo)}.pdf</span><button class="btn sm" data-a="dl" data-f="${esc(d.pdfFileId)}">받기</button></div>` : ''}
        ${d.status !== 'draft' ? `<h4>댓글 ${g.comments.length}</h4>${g.comments.map(x => `<div class="cmt"><b>${esc(x.authorName)}</b><small>${day(x.at)} ${String(x.at).slice(11, 16)}</small><div>${esc(x.text)}</div></div>`).join('')}
          ${c.comment ? `<div class="cmt-in"><textarea id="cmt" rows="1" placeholder="댓글 입력"></textarea><button class="btn sm" data-a="comment">등록</button></div>` : ''}` : ''}
        ${g.history.length ? `<details><summary>처리 이력 ${g.history.length}</summary><ul>${g.history.map(h => `<li>${day(h.at)} ${String(h.at).slice(11, 16)} · ${esc(h.actor === 'system' ? '시스템' : person(h.actor).name)} · ${esc(h.action)} ${esc(h.detail)}</li>`).join('')}</ul></details>` : ''}
      </div>
      <div class="pa">${acts.join('')}</div>`;
  }
  async function afterAct(g, msg) {
    if (!g) return;
    S.doc = g; renderDoc(); toast(msg);
    if (S.view === 'list') fetchList();
  }

  // ---------- 대화상자 ----------
  function ask(title, o) {
    o = o || {};
    return new Promise(res => {
      const d = $('#dlg');
      d.onclick = null;
      d.innerHTML = `<form method="dialog" class="dlg"><h3>${esc(title)}</h3>${o.text ? `<p class="sub">${esc(o.text)}</p>` : ''}
        ${o.input === false ? '' : `<textarea rows="3" placeholder="${esc(o.placeholder || '')}">${esc(o.value || '')}</textarea>`}
        <div class="row-btn"><button value="" class="btn">취소</button><button value="ok" class="btn ${o.bad ? 'bad' : 'pri'}">${esc(o.ok || '확인')}</button></div></form>`;
      d.onclose = () => {
        if (d.returnValue !== 'ok') return res(null);
        const v = o.input === false ? '' : $('textarea', d).value.trim();
        if (o.required && !v) { toast('내용을 입력해 주세요', true); return res(null); }
        res(v);
      };
      d.returnValue = '';
      d.showModal();
      if (o.input !== false) $('textarea', d).focus();
    });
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
  function openSheet(html) { const s = $('#sheet'); s.innerHTML = html; s.classList.add('open'); document.body.classList.add('sheet-open'); }
  function closeSheet() { $('#sheet').classList.remove('open'); document.body.classList.remove('sheet-open'); S.cmp = null; }
  function formPicker() {
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet">${icon('x')}</button><b>어떤 문서를 쓸까요?</b></div>
      <div class="pb"><div class="forms">${S.boot.forms.map(f => `<button class="fcard" data-a="pick-form" data-f="${f.formId}"><span class="chip k-${esc(f.kind)}">${esc(f.kind)}</span><b>${esc(f.name)}</b><small>${esc(f.guide || '')}</small></button>`).join('')}</div></div>`);
  }
  const formOf = id => S.boot.forms.find(f => f.formId === id);
  /** 드롭다운 선택지: 서버 목록(많이 쓴 순) 우선, 없으면 서식에 적힌 options */
  const comboOpts = fd => (fd.list && S.boot.options[fd.list]) || fd.options || [];
  function newCmp(formId, from) {
    const f = formOf(formId);
    if (!f) return toast('서식을 찾을 수 없습니다', true);
    const saved = S.boot.lines.find(l => l.formId === formId);
    const defs = {}; (f.fields || []).forEach(fd => { if (fd.def != null) defs[fd.key] = fd.def; });
    S.cmp = from || { docId: '', formId, title: '', data: defs, files: [], cc: [], line: clone(saved ? saved.steps : (f.defaultLine || [])) };
    S.cmp.other = {};
    if (!from && saved) S.cmp.cc = clone(saved.cc || []);
    renderCompose();
  }
  function renderCompose() {
    const c = S.cmp, f = formOf(c.formId);
    openSheet(`<div class="ph"><button class="ic" data-a="close-sheet" aria-label="닫기">${icon('x')}</button><span class="chip k-${esc(f.kind)}">${esc(f.kind)}</span><b>${esc(f.name)}</b>${c.docId ? '<small>임시저장 문서</small>' : ''}<span class="grow"></span>${c.docId ? '' : '<button class="btn sm" data-a="new">서식 바꾸기</button>'}</div>
      <div class="pb">
        ${f.guide ? `<div class="guide">${esc(f.guide)}</div>` : ''}
        <label class="fl req"><span>제목</span><input id="c-title" value="${esc(c.title)}" maxlength="200" placeholder="예: 거래처 / 내용 / 금액"></label>
        <div id="c-fields"></div>
        <section class="blk"><h4>첨부${f.attach === 'required' ? ' (필수)' : /^required_unless/.test(f.attach) ? ' (증빙 필수, 증빙없음은 제외)' : ''}</h4><div id="c-files" class="files"></div>
          <div style="display:flex;gap:8px;margin-top:8px"><label class="btn sm">${icon('clip')} 파일 추가<input type="file" multiple hidden id="c-file"></label>
          <label class="btn sm">사진 촬영<input type="file" accept="image/*" capture="environment" hidden id="c-cam"></label></div></section>
        <section class="blk"><h4>결재선</h4>
          <div class="lr"><select id="c-lines"><option value="">내 결재선 불러오기</option>${S.boot.lines.map(l => `<option value="${esc(l.lineId)}">${esc(l.name)}</option>`).join('')}${(f.defaultLine || []).length ? '<option value="_default">서식 기본 결재선</option>' : ''}</select>
            <button class="btn sm" data-a="line-save">이 결재선 저장</button></div>
          <div id="c-line"></div></section>
        <section class="blk"><h4>참조자</h4><div class="chips" id="c-cc"></div></section>
      </div>
      <div class="pa"><button class="btn" data-a="c-save">임시저장</button><button class="btn pri" data-a="c-submit">상신</button></div>`);
    $('#c-title').oninput = e => { c.title = e.target.value; };
    $('#c-lines').onchange = e => {
      const v = e.target.value; if (!v) return;
      const l = v === '_default' ? { steps: f.defaultLine, cc: [] } : S.boot.lines.find(x => x.lineId === v);
      c.line = clone(l.steps || []); if (l.cc && l.cc.length) c.cc = clone(l.cc);
      drawLine(); drawCc(); e.target.value = '';
    };
    const onFiles = e => { addFiles(Array.from(e.target.files)); e.target.value = ''; };
    $('#c-file').onchange = onFiles; $('#c-cam').onchange = onFiles;
    drawFields(); drawFiles(); drawLine(); drawCc();
  }
  function drawFields() {
    const c = S.cmp, f = formOf(c.formId), box = $('#c-fields');
    const hasType = (f.fields || []).some(fd => fd.key === 'expType');
    box.innerHTML = (hasType ? '' : '<div id="c-guide" class="full"></div>') + (f.fields || []).filter(fd => visible(fd, c.data))
      .map(fd => fieldInput(fd, c.data[fd.key]) + (fd.key === 'expType' ? '<div id="c-guide" class="full"></div>' : '')).join('');
    $$('[data-k]', box).forEach(el => {
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const fd = f.fields.find(x => x.key === el.dataset.k);
        if (el.dataset.i != null) { c.data[fd.key][+el.dataset.i][el.dataset.c] = el.value; return; }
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
        if (fd.key === f.amountField) drawCalc();
        if (f.fields.some(x => x.showIf && x.showIf.field === fd.key)) drawFields();
      });
      if (el.dataset.money) el.addEventListener('blur', () => { const n = Number(String(el.value).replace(/[^\d.-]/g, '')); if (el.value && !isNaN(n)) el.value = n.toLocaleString('ko-KR'); });
    });
    drawGuide();
  }
  /** 작성 화면 위쪽 가이드: 선택한 지출 유형의 규칙, 체크리스트, 3.3% 계산기, 본문 양식 */
  function drawGuide() {
    const c = S.cmp, box = $('#c-guide'); if (!box) return;
    const common = guideFor(c.formId, ''), g = c.data.expType ? guideFor(c.formId, c.data.expType) : null;
    c.checks = c.checks || {};
    let h = '';
    if (common) h += `<a class="rulebar sm" href="#/rules/${esc(common.guideId)}" target="_blank">${icon('book')}<span>${esc(common.title)}: ${esc(common.summary)}</span><i>열기 ›</i></a>`;
    if (g) {
      h += `<div class="gpanel"><div class="gh">${icon('book')}<b>${esc(g.title)} 작성 가이드</b>${isNew(g.updatedAt) ? `<span class="newb">바뀜 ${day(g.updatedAt)}</span>` : ''}<span class="grow"></span><a href="#/rules/${esc(g.guideId)}" target="_blank">전체 보기</a></div>
        <p class="sub">${esc(g.summary)}</p>
        ${g.titleFormat ? `<div class="gk"><span>제목 형식</span><code>${esc(g.titleFormat)}</code></div>` : ''}
        ${g.evidence ? `<div class="gk"><span>증빙방식</span><b>${esc(g.evidence)}</b></div>` : ''}
        ${g.calc === 'withholding33' ? '<div class="gk" id="c-calc"></div>' : ''}
        ${(g.checklist || []).length ? `<div class="gchk">${g.checklist.map((t, i) => `<label><input type="checkbox" data-chk="${i}" ${c.checks[i] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>` : ''}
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
  function fieldInput(fd, v) {
    const req = (fd.required ? ' req' : '') + (/^(textarea|table|docref)$/.test(fd.type) || fd.key === 'expType' ? ' full' : ''), k = esc(fd.key);
    if (fd.type === 'combo') {
      const opts = comboOpts(fd), cur = v == null ? '' : String(v), other = !!(S.cmp.other && S.cmp.other[fd.key]) || (cur !== '' && !opts.includes(cur));
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><select data-k="${k}" data-combo="1"><option value="">선택</option>${opts.map(o => `<option ${o === cur && !other ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="__other" ${other ? 'selected' : ''}>직접 입력…</option></select>
        ${other ? `<input class="combo-in" data-k="${k}" data-combo-in="1" value="${esc(cur)}" placeholder="직접 입력 (자주 쓰면 목록에 자동으로 올라가요)">` : ''}</div>`;
    }
    if (fd.type === 'select') return `<label class="fl${req}"><span>${esc(fd.label)}</span><select data-k="${k}"><option value="">선택</option>${(fd.options || []).map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (fd.type === 'textarea') return `<label class="fl${req}"><span>${esc(fd.label)}</span><textarea data-k="${k}" rows="4">${esc(v)}</textarea></label>`;
    if (fd.type === 'date') return `<label class="fl${req}"><span>${esc(fd.label)}</span><input type="date" data-k="${k}" value="${esc(v)}"></label>`;
    if (fd.type === 'money' || fd.type === 'number') return `<label class="fl${req}"><span>${esc(fd.label)}</span><input inputmode="numeric" data-k="${k}" ${fd.type === 'money' ? 'data-money="1"' : ''} value="${esc(v != null && v !== '' && !isNaN(Number(v)) ? Number(v).toLocaleString('ko-KR') : v)}"></label>`;
    if (fd.type === 'table') {
      const cols = fd.columns || [];
      if (!Array.isArray(S.cmp.data[fd.key]) || !S.cmp.data[fd.key].length) S.cmp.data[fd.key] = [{}];
      const rows = S.cmp.data[fd.key];
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><div class="tbl" style="--n:${cols.length}">
        <div class="trow h">${cols.map(c => `<span>${esc(c.label)}</span>`).join('')}<span></span></div>
        ${cols.filter(c => c.list).map(c => `<datalist id="dl-${esc(c.list)}">${(S.boot.options[c.list] || []).map(o => `<option value="${esc(o)}">`).join('')}</datalist>`).join('')}
        ${rows.map((r, i) => `<div class="trow">${cols.map(c => `<input data-k="${k}" data-i="${i}" data-c="${esc(c.key)}" value="${esc(r[c.key])}" placeholder="${esc(c.label)}${c.list ? ' ▾' : ''}"${c.list ? ` list="dl-${esc(c.list)}"` : ''}>`).join('')}<button type="button" class="ic" data-a="t-del" data-k="${k}" data-i="${i}" aria-label="줄 삭제">${icon('x')}</button></div>`).join('')}
        <button type="button" class="btn sm" data-a="t-add" data-k="${k}">+ 줄 추가</button></div></div>`;
    }
    if (fd.type === 'docref') {
      const refs = Array.isArray(v) ? v : [];
      return `<div class="fl${req}"><span>${esc(fd.label)}</span><div class="chips">${refs.map((r, i) => `<span class="pchip">${esc(r.docNo)} ${esc(r.title).slice(0, 24)}<button type="button" data-a="ref-del" data-k="${k}" data-i="${i}">${icon('x')}</button></span>`).join('')}
        <button type="button" class="pchip add" data-a="ref-add" data-k="${k}">+ 완료 문서 연결</button></div></div>`;
    }
    return `<label class="fl${req}"><span>${esc(fd.label)}</span><input data-k="${k}" value="${esc(v)}"></label>`;
  }
  function drawFiles() {
    $('#c-files').innerHTML = S.cmp.files.map((x, i) => `<div class="file">${icon('clip')}<span>${esc(x.name)}</span>${x.uploading ? '<small>올리는 중…</small>' : `<button type="button" class="ic" data-a="f-del" data-i="${i}" aria-label="삭제">${icon('x')}</button>`}</div>`).join('');
  }
  const toB64 = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); });
  async function addFiles(list) {
    for (const file of list) {
      if (file.size > 15 * 1024 * 1024) { toast(file.name + ': 15MB를 넘습니다', true); continue; }
      const tmp = { name: file.name, uploading: true };
      S.cmp.files.push(tmp); drawFiles();
      const r = await run(async () => api('upload', { name: file.name, mime: file.type, base64: await toB64(file) }));
      if (!S.cmp) return;
      const i = S.cmp.files.indexOf(tmp);
      if (r) S.cmp.files[i] = r; else S.cmp.files.splice(i, 1);
      drawFiles();
    }
  }
  function drawLine() {
    const c = S.cmp, f = formOf(c.formId), steps = c.line;
    const fin = f.financeCoop ? `<div class="stc lock"><div class="sth">${icon('lock')}<b>${esc(S.boot.config.financeLabel)}</b><small>재무 담당 자동 · 뺄 수 없음</small></div>
        <div class="chips">${S.boot.finance.map(e => `<span class="pchip">${esc(person(e).name)}</span>`).join('') || '<small>재무 담당자 미지정 (관리자 문의)</small>'}</div></div>` : '';
    const pos = S.boot.config.financePosition;
    const cards = steps.map((s, i) => `<div class="stc"><div class="sth"><span class="no">${i + 1}</span>
        <select data-sl="${i}">${LABELS.map(l => `<option ${l === s.label ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${s.approvers.length > 1 ? `<div class="seg"><button type="button" class="${s.mode !== 'OR' ? 'on' : ''}" data-a="mode" data-i="${i}" data-m="AND">전원</button><button type="button" class="${s.mode === 'OR' ? 'on' : ''}" data-a="mode" data-i="${i}" data-m="OR">1명</button></div>` : ''}
        <span class="grow"></span>
        <button type="button" class="ic" data-a="st-up" data-i="${i}" aria-label="위로">${icon('up')}</button><button type="button" class="ic" data-a="st-down" data-i="${i}" aria-label="아래로">${icon('dn')}</button><button type="button" class="ic" data-a="st-del" data-i="${i}" aria-label="단계 삭제">${icon('x')}</button></div>
        <div class="chips">${s.approvers.map(e => `<span class="pchip">${esc(person(e).name)}<button type="button" data-a="ap-del" data-i="${i}" data-e="${esc(e)}" aria-label="빼기">${icon('x')}</button></span>`).join('')}
        <button type="button" class="pchip add" data-a="ap-add" data-i="${i}">+ 사람</button></div></div>`);
    if (fin) { const at = pos === 'first' ? 0 : (pos === 'last' || !cards.length) ? cards.length : cards.length - 1; cards.splice(at, 0, fin); }
    $('#c-line').innerHTML = cards.join('') + `<button type="button" class="btn sm" data-a="st-add">+ 결재 단계 추가</button>`;
    $$('[data-sl]', $('#c-line')).forEach(el => { el.onchange = () => { steps[+el.dataset.sl].label = el.value; }; });
  }
  function drawCc() {
    $('#c-cc').innerHTML = S.cmp.cc.map(e => `<span class="pchip">${esc(person(e).name)}<button type="button" data-a="cc-del" data-e="${esc(e)}">${icon('x')}</button></span>`).join('') + '<button type="button" class="pchip add" data-a="cc-add">+ 참조자</button>';
  }
  function cmpPayload() {
    const c = S.cmp, f = formOf(c.formId), data = clone(c.data);
    (f.fields || []).forEach(fd => {
      if ((fd.type === 'money' || fd.type === 'number') && data[fd.key] != null) data[fd.key] = String(data[fd.key]).replace(/[^\d.-]/g, '');
      if (fd.type === 'table' && Array.isArray(data[fd.key])) data[fd.key] = data[fd.key].filter(r => Object.values(r).some(v => String(v || '').trim()));
    });
    const ref = (f.fields || []).find(fd => fd.type === 'docref');
    return { docId: c.docId, formId: c.formId, title: c.title.trim(), data, files: c.files.filter(x => x.fileId), cc: c.cc, line: c.line, refs: ref ? (data[ref.key] || []) : [] };
  }
  async function pickRefDoc(key) {
    if (!S.refCands) { const r = await run(() => api('list', { box: 'done', limit: 200 })); S.refCands = r ? r.items : []; }
    const d = $('#dlg'), have = (S.cmp.data[key] || []).map(r => r.docId);
    d.innerHTML = `<div class="dlg"><h3>완료 문서 연결</h3><input id="rq" placeholder="제목, 문서번호 검색"><div id="rl" class="plist"></div><div class="row-btn"><button class="btn" data-x="1">닫기</button></div></div>`;
    const draw = q => { $('#rl', d).innerHTML = S.refCands.filter(x => !have.includes(x.docId) && (!q || (x.title + x.docNo).includes(q))).map(x => `<button type="button" class="pi" data-rd="${esc(x.docId)}"><b>${esc(x.docNo)}</b><span>${esc(x.title)}</span></button>`).join('') || '<div class="empty">완료된 문서가 없습니다</div>'; };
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
    $('#rq-tabs').innerHTML = [['open', '진행 중'], ['done', '업데이트 내역'], ['all', '전체']].map(([k, n]) => `<button class="${f.tab === k ? 'on' : ''}" data-a="rq-tab" data-t="${k}">${n}</button>`).join('');
    const q = f.q.toLowerCase();
    let list = all.filter(r => (!f.type || r.type === f.type) && (!f.st || r.status === f.st) && (!q || (r.title + r.no).toLowerCase().includes(q)));
    if (f.tab === 'open' && !f.st) list = list.filter(r => RQ_OPEN.includes(r.status));
    const box = $('#rq-list');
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
    const tl = g.logs.map(l => `<li class="tl-${l.action === '댓글' ? 'c' : 's'}"><div><b>${esc(l.byName)}</b> <span>${esc(l.action)}</span>${l.to ? ` ${l.from ? rsBadge(l.from) + ' → ' : ''}${rsBadge(l.to)}` : ''}<small>${day(l.at)} ${String(l.at).slice(11, 16)}</small></div>${l.note ? `<p>${esc(l.note)}</p>` : ''}</li>`).join('');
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
        <div class="cmt-in"><textarea id="rq-cmt" rows="1" placeholder="댓글 입력"></textarea><button class="btn sm" data-a="rq-comment">등록</button></div></div>
      <div class="pa">${g.canWithdraw ? '<button class="btn bad" data-a="rq-withdraw">요청 취하</button>' : ''}${g.canEdit ? '<button class="btn" data-a="rq-edit">수정</button>' : ''}</div>`;
    const sel = $('#rq-st'); if (sel) sel.onchange = () => { $('#rq-relw').style.display = sel.value === '반영완료' ? 'block' : 'none'; };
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
        <summary><span class="rt">${esc(x.title)}${isNew(x.updatedAt) ? '<span class="newb">NEW</span>' : ''}</span><small>${esc(x.summary)}</small><small class="rv">v${esc(x.version)} · ${day(x.updatedAt)} · ${esc(x.updatedBy)}</small></summary>
        <div class="rb">${md(x.body)}
          ${(x.checklist || []).length ? `<h5>상신 전 체크</h5><ul class="ck">${x.checklist.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
          ${x.template ? `<h5>본문 양식</h5><pre>${esc(x.template)}</pre>` : ''}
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

  async function renderAdmin() {
    S.view = 'admin'; markNav(); closePanel();
    $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div></div>';
    const users = await run(() => api('adminUsers'));
    const teams = await run(() => api('teams'));
    if (!users || !teams) return;
    const rank = { pending: 0, active: 1, left: 2 };
    users.sort((a, b) => (rank[a.status] - rank[b.status]) || String(a.company + a.team).localeCompare(b.company + b.team));
    const roles = r => String(r || '').split(',');
    $('#main').innerHTML = `<div class="tb"><h2>사용자 관리<small> 승인대기 ${users.filter(u => u.status === 'pending').length}명</small></h2></div>
      <p class="hint">재무 = 지출결의서 협조에 자동으로 붙는 사람. 전결 = 결재 차례에 전결 버튼이 보이는 사람. 서식·팀·설정(재무 위치, 리마인드 일수)은 DB 시트의 Forms·Teams·Config 탭에서 고칩니다.</p>
      <div class="ulist">${users.map(u => `<div class="urow ${esc(u.status)}" data-u="${esc(u.email)}">
        <div><b>${esc(u.name)}</b><small>${esc(u.email)}</small></div>
        <select data-f="ct">${teams.map(t => `<option value="${esc(t.company + '|' + t.team)}" ${t.company === u.company && t.team === u.team ? 'selected' : ''}>${esc(t.company + ' · ' + t.team)}</option>`).join('')}</select>
        <input data-f="title" value="${esc(u.title)}" placeholder="직급">
        <div class="roles">${[['admin', '관리자'], ['finance', '재무'], ['decide', '전결']].map(([r, l]) => `<label><input type="checkbox" data-r="${r}" ${roles(u.roles).includes(r) ? 'checked' : ''}>${l}</label>`).join('')}</div>
        <select data-f="status">${[['pending', '승인대기'], ['active', '사용'], ['left', '퇴사']].map(([v, l]) => `<option value="${v}" ${u.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn sm pri" data-a="u-save">저장</button></div>`).join('')}</div>`;
  }

  // ---------- 클릭 처리 ----------
  const ACT = {
    'demo-as': b => { setToken(b.dataset.e); start(); },
    'demo-reset': () => { window.DemoReset(); location.reload(); },
    reload: () => start(),
    logout: () => { if (!DEMO && window.google && google.accounts) google.accounts.id.disableAutoSelect(); setToken(''); S.boot = null; location.hash = ''; renderLogin(); },
    menu: () => document.body.classList.toggle('drawer'),
    scrim: () => { if (document.body.classList.contains('drawer')) closeDrawer(); },
    'focus-q': () => { const q = $('#q'); if (q) q.focus(); },
    'close-doc': () => { closePanel(); if (/^#\/doc\//.test(location.hash)) history.replaceState(null, '', '#/box/' + S.box); },
    'close-sheet': async () => {
      const filled = v => Array.isArray(v) ? v.some(r => r && typeof r === 'object' ? Object.values(r).some(filled) : String(r || '').trim()) : String(v == null ? '' : v).trim() !== '';
      if (S.cmp && !S.cmp.docId && (S.cmp.title.trim() || Object.values(S.cmp.data).some(filled) || S.cmp.files.length)) {
        const ok = await ask('작성 중인 내용을 닫을까요?', { input: false, ok: '닫기', text: '임시저장하지 않은 내용은 사라집니다.' });
        if (ok === null) return;
      }
      closeSheet();
    },
    new: () => { closeDrawer(); formPicker(); },
    'pick-form': b => newCmp(b.dataset.f),
    csv: () => {
      const head = ['문서번호', '서식', '제목', '기안자', '팀', '금액', '상태', '상신일', '완료일', '결재선'];
      const rows = S.list.map(x => [x.docNo, x.formName, x.title, x.authorName, x.team, x.amount, ST[x.status], day(x.submittedAt), day(x.doneAt), x.line.map(s => s.n + '(' + (SS[s.s] || '') + ')').join(' > ')]);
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
    approve: async b => { const v = await ask('승인할까요?', { placeholder: '의견 (선택)', ok: '승인' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'approve', comment: v }), b), '승인했습니다'); },
    reject: async b => { const v = await ask('반려 사유', { required: true, placeholder: '기안자가 고칠 수 있게 구체적으로 적어 주세요', ok: '반려', bad: true }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'reject', comment: v }), b), '반려했습니다'); },
    decide: async b => { const v = await ask('전결할까요?', { text: '남은 결재 단계는 생략됩니다. 재무 협조는 그대로 진행됩니다.', placeholder: '의견 (선택)', ok: '전결' }); if (v === null) return; afterAct(await run(() => api('act', { docId: S.doc.doc.docId, op: 'decide', comment: v }), b), '전결했습니다'); },
    withdraw: async b => { const v = await ask('회수할까요?', { input: false, ok: '회수', bad: true, text: '회수한 문서는 "복제해서 작성"으로 다시 올릴 수 있습니다.' }); if (v === null) return; afterAct(await run(() => api('withdraw', { docId: S.doc.doc.docId }), b), '회수했습니다'); },
    'add-approver': async () => {
      const e = await pickPerson('추가할 결재자', S.doc.steps.map(s => s.approver));
      if (!e) return;
      afterAct(await run(() => api('addApprover', { docId: S.doc.doc.docId, email: e, label: '승인', at: 'next' })), '결재자를 추가했습니다');
    },
    comment: async b => { const t = $('#cmt').value.trim(); if (!t) return; afterAct(await run(() => api('comment', { docId: S.doc.doc.docId, text: t }), b), '댓글을 등록했습니다'); },
    remove: async b => {
      const v = await ask('임시저장 문서를 삭제할까요?', { input: false, ok: '삭제', bad: true }); if (v === null) return;
      if (await run(() => api('remove', { docId: S.doc.doc.docId }), b)) { toast('삭제했습니다'); closePanel(); fetchList(); }
    },
    edit: () => { const d = S.doc.doc; newCmp(d.formId, { docId: d.docId, formId: d.formId, title: d.title, data: clone(d.data || {}), files: clone(d.files || []), cc: clone(d.cc || []), line: clone(d.line || []) }); },
    copy: () => { const d = S.doc.doc; newCmp(d.formId, { docId: '', formId: d.formId, title: d.title, data: clone(d.data || {}), files: clone(d.files || []), cc: clone(d.cc || []), line: clone(d.line || []) }); },
    dl: async b => {
      const r = await run(() => api('file', { docId: S.doc.doc.docId, fileId: b.dataset.f }), b);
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
    'f-del': b => { S.cmp.files.splice(+b.dataset.i, 1); drawFiles(); },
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
      const name = await ask('결재선 이름', { required: true, placeholder: '예: 출고 기본, 마케팅 지출', ok: '저장' });
      if (!name) return;
      const l = await run(() => api('lineSave', { name, formId: S.cmp.formId, steps: S.cmp.line, cc: S.cmp.cc }));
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
    'rq-comment': async b => { const t = $('#rq-cmt').value.trim(); if (!t) return; const g = await run(() => api('reqAct', { reqId: S.req.req.reqId, op: 'comment', note: t }), b); if (g) { S.req = g; renderReq(); toast('댓글을 등록했어요'); } },
    'rq-withdraw': async b => {
      const v = await ask('요청을 취하할까요?', { input: false, ok: '취하', bad: true }); if (v === null) return;
      const g = await run(() => api('reqAct', { reqId: S.req.req.reqId, op: 'withdraw' }), b); if (g) { S.req = g; renderReq(); toast('취하했어요'); const l = await run(() => api('requests')); if (l) { S.rq.items = l.items; drawReqs(); } }
    },
    'g-new': async () => { await loadReqs(); guideEditor(null); },
    'g-edit': async b => { await loadReqs(); guideEditor(G().list.find(x => x.guideId === b.dataset.g)); },
    'g-copy': async b => { const x = G().list.find(y => y.guideId === b.dataset.g); try { await navigator.clipboard.writeText(x.template); toast('양식을 복사했어요'); } catch (e) { toast('복사하지 못했어요. 직접 선택해 복사해 주세요', true); } },
    'g-save': async b => {
      const v = n => $(`#ged [name=${n}]`).value;
      const d = { guideId: b.dataset.g, formId: 'EXP', title: v('title').trim(), expType: v('expType'), summary: v('summary'), body: v('body'), checklist: v('checklist').split('\n').map(s => s.trim()).filter(Boolean), titleFormat: v('titleFormat'), evidence: v('evidence'), template: v('template'), note: v('note').trim(), reqId: v('reqId') };
      if (!d.note) return toast('무엇이 바뀌었는지 한 줄 적어 주세요', true);
      const r = await run(() => api('guideSave', d), b);
      if (r) { S.boot.guides = r; if (d.reqId) { S.rq.loaded = false; api('requests').then(x => { S.boot.requests = x.summary; refreshReqBadge(); }).catch(() => {}); } $('#sheet').classList.remove('open'); document.body.classList.remove('sheet-open'); toast('저장했어요. 모두의 작성 화면에 바로 반영돼요'); renderRules(r.list.find(x => x.title === d.title) ? r.list.find(x => x.title === d.title).guideId : ''); }
    },
    'g-template': () => {
      const c = S.cmp, g = guideFor(c.formId, c.data.expType); if (!g) return;
      const f = formOf(c.formId), r = w33(String(c.data[f.amountField] || '').replace(/[^\d]/g, ''));
      let tpl = g.template;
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
      if (!c.title.trim()) return toast('제목을 입력해 주세요', true);
      if (!c.line.length && !f.financeCoop) return toast('결재선을 지정해 주세요', true);
      const g = await run(() => api('submit', cmpPayload()), b);
      if (!g) return;
      closeSheet(); S.refCands = null;
      api('boot').then(nb => { S.boot = nb; renderBoxes(); }).catch(() => {});
      toast('상신했습니다 · ' + g.doc.docNo);
      S.box = 'progress'; S.listed = false;
      location.hash = '#/doc/' + g.doc.docId;
      loadList();
    },
    'u-save': async b => {
      const row = b.closest('[data-u]'), ct = $('[data-f=ct]', row).value.split('|');
      const patch = { company: ct[0], team: ct[1], title: $('[data-f=title]', row).value, status: $('[data-f=status]', row).value, roles: $$('[data-r]:checked', row).map(x => x.dataset.r).join(',') };
      const r = await run(() => api('adminUpdateUser', { email: row.dataset.u, patch }), b);
      if (r) { toast('저장했습니다'); row.className = 'urow ' + r.status; const nb = await run(() => api('boot')); if (nb) S.boot = nb; }
    }
  };
  function renderComposeKeep() { const sel = $('#c-lines'); if (sel) sel.innerHTML = '<option value="">내 결재선 불러오기</option>' + S.boot.lines.map(l => `<option value="${esc(l.lineId)}">${esc(l.name)}</option>`).join(''); }
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  document.addEventListener('click', e => {
    if (e.target.closest('dialog')) return; // 대화상자는 자체 처리
    const a = e.target.closest('[data-a]');
    if (a) { e.preventDefault(); const fn = ACT[a.dataset.a]; if (fn) fn(a, e); return; }
    if (e.target.closest('[data-stop]')) return;
    const rr = e.target.closest('[data-req]');
    if (rr) { location.hash = '#/req/' + rr.dataset.req; return; }
    const row = e.target.closest('[data-doc]');
    if (row) location.hash = '#/doc/' + row.dataset.doc;
  });
  document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.rqf === 'q') { S.rq.f.q = e.target.value.trim(); drawReqs(); } });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.rqf && e.target.dataset.rqf !== 'q') { S.rq.f[e.target.dataset.rqf] = e.target.value; drawReqs(); return; }
    const s = e.target.closest('[data-sel]');
    if (!s) return;
    if (s.checked) S.sel.add(s.dataset.sel); else S.sel.delete(s.dataset.sel);
    updateBulk();
  });
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.doc && !$('#dlg').open) ACT['close-doc'](); });

  // ---------- 시작 ----------
  (async function init() {
    if (DEMO) {
      try { for (const f of ['demo-gas-stub.js', 'demo-engine.js', 'demo-seed.js', 'demo.js']) await loadScript(f); }
      catch (e) { app.innerHTML = '<div class="center"><p class="err">체험 모드 파일을 불러오지 못했습니다.</p></div>'; return; }
    }
    if (S.token) start(); else renderLogin();
  })();
})();
