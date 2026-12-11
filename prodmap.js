/* 라이브 전자결재 v0.19 · 상품 매핑 화면 (#/map) — 이지어드민 화면처럼 검색칸 + 표
 * 이카운트 품목 ↔ 이지어드민 상품 ↔ 판매처 매칭을 한 곳에서 보고, 오류를 찾아 고치고, 새 매칭을 등록 요청한다.
 * 서버: server/ProdMap.gs (mapGet, mapLink, mapReqSave, mapReqSet, mapIgnore, mapImport)
 * app.js 가 window.LA 로 공통 도구(api, esc, toast, ask …)를 넘겨준다.
 */
(function () {
  'use strict';
  const EZ = 'https://ka21.ezadmin.co.kr';
  const TABS = [['match', '매칭 조회'], ['link', '상품 연결표'], ['new', '신규 매칭 등록'], ['check', '오류 점검·수정'], ['src', '불러오기·기록']];
  const LV = { err: ['오류', 'pm-b-err'], warn: ['주의', 'pm-b-warn'], todo: ['할 일', 'pm-b-todo'], ok: ['정상', 'pm-b-ok'] };
  const RULES = {
    nolink: ['err', '이카운트 연결 없음', '매칭에 쓰이는 이지어드민 상품이 이카운트 품목과 연결되지 않았어요. 출고·재고가 이카운트 품목으로 안 잡혀요'],
    badlink: ['err', '연결한 이카운트 품목 없음', '연결해 둔 이카운트 품목코드가 이카운트 목록에 없어요(코드 변경·사용중단)'],
    optdiff: ['err', '같은 옵션, 다른 구성', '같은 판매처·상품코드·옵션(가격 문구 제외)인데 매칭 구성이 서로 달라요. 구성 누락일 수 있어요'],
    ezmissing: ['err', '없는 상품으로 매칭', '매칭에 쓰인 상품코드가 이지어드민 상품 목록에 없어요'],
    qty0: ['err', '수량 0', '매칭 수량이 0이에요'],
    optdiff2: ['warn', '같은 옵션, 다른 구성(확인)', '같은 옵션인데 구성이 달라요. 바뀐 게 맞는지 확인해 주세요'],
    soldout: ['warn', '품절 상품으로 매칭', '품절 표시된 이지어드민 상품이 매칭에 쓰이고 있어요'],
    name: ['warn', '상품명 다름', '이지어드민 상품명이 이카운트 품목명과 달라요 (원칙: 이카운트 품목명 그대로)'],
    dupbc: ['warn', '이카운트 바코드 중복', '여러 이카운트 품목코드가 같은 바코드를 써요'],
    ecnoez: ['todo', '이지어드민 미등록', '이카운트 제품·상품인데 이지어드민 상품과 연결이 없어요. 판매할 품목이면 이지어드민 신상품 등록 후 연결'],
    req: ['todo', '신규 매칭 대기', '등록 요청했지만 아직 이지어드민에 올리지 않은 매칭']
  };
  const M = { d: null, tab: 'match', f: { shop: '', sc: '', q: '', ez: '', ec: '', st: '', per: '' }, lf: { st: 'used', q: '' }, cf: { rule: '', showIgn: false }, more: 200, dirty: {}, form: null, sel: new Set() };
  const L = () => window.LA;
  const esc = s => L().esc(s);
  const s = v => String(v == null ? '' : v).replace(/\u00a0/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const nm = v => s(v).replace(/^라이브오랄스\s*/, '').replace(/[\s_·\-()\[\]]/g, '').toLowerCase();
  const optKey = v => s(v).replace(/=?정가\s*[\d,]+원/g, '').replace(/\/[^/,=]*?[\d,]{3,}원/g, '').replace(/[\d,]{4,}원/g, '').replace(/할인▼/g, '').replace(/\/(회원|카톡|신규)[^/,]*?(가|적용가)\b/g, '').replace(/[\s/]+$/g, '').replace(/\s+/g, ' ').trim();
  const kdate = v => { const t = s(v); if (/T\d\d:/.test(t)) { const d = new Date(Date.parse(t) + 9 * 3600e3).toISOString(); return d.slice(0, 10) + ' ' + d.slice(11, 16); } return t.slice(0, 16); };

  // ---------- 데이터 정리 ----------
  function build(d) {
    const ec = {}, ez = {}, link = {}, ign = {}, ecList = [], ezList = [];
    (d.ec || []).forEach(r => { const o = { code: s(r[0]), name: s(r[1]), kind: s(r[2]).replace(/[\[\]]/g, ''), g1: s(r[3]), barcode: s(r[6]), use: s(r[7]) }; if (!o.code) return; ec[o.code] = o; ecList.push(o); });
    (d.ez || []).forEach(r => { const o = { code: s(r[0]), name: s(r[1]), supply: s(r[2]), barcode: s(r[3]), linkId: s(r[4]), reg: s(r[5]), soldout: /Y|true|품절/i.test(s(r[6])), used: 0 }; if (!o.code) return; ez[o.code] = o; ezList.push(o); });
    (d.link || []).forEach(r => { link[s(r[0])] = { ec: s(r[1]), memo: s(r[2]), by: s(r[3]), at: s(r[4]) }; });
    (d.ign || []).forEach(r => { ign[s(r[0])] = { rule: s(r[1]), memo: s(r[2]), by: s(r[3]), at: s(r[4]) }; });
    const groups = [], gi = {};
    (d.mt || []).forEach(r => {
      const id = s(r[0]); let g = gi[id];
      if (!g) { g = gi[id] = { id, shop: s(r[1]), sc: s(r[2]), sn: s(r[3]), so: s(r[4]), date: s(r[8]), by: s(r[9]), items: [] }; groups.push(g); }
      const code = s(r[5]); g.items.push({ code, name: s(r[6]), qty: Number(r[7]) || 0 });
      if (ez[code]) ez[code].used++;
    });
    groups.forEach(g => { g.ok = optKey(g.so); g.comp = g.items.map(i => i.code + 'x' + i.qty).sort().join('+'); });
    const reqs = (d.req || []).map(r => { let items = []; try { items = JSON.parse(r[6] || '[]'); } catch (e) { items = []; } return { id: s(r[0]), st: s(r[1]), shop: s(r[2]), sc: s(r[3]), sn: s(r[4]), so: s(r[5]), items, memo: s(r[7]), by: s(r[8]), at: s(r[9]), doneBy: s(r[10]), doneAt: s(r[11]) }; });
    const ecOf = code => { const l = link[code]; return l && l.ec ? l.ec : ''; };
    const ezByEc = {}; Object.keys(link).forEach(k => { const e = link[k].ec; if (e) (ezByEc[e] = ezByEc[e] || []).push(k); });
    const shops = Array.from(new Set(groups.map(g => g.shop).concat(['카페24', '스마트스토어', '스마트스토어 #2', '쿠팡(판매자배송)', '공동구매', '샘플', '병원 납품', '로켓배송', '로켓배송(2)', '에이블리', 'G마켓', '옥션', '올웨이즈', '카카오', '직원구매', 'B2B', '수출', '올리브영']))).filter(String);
    M.x = { ec, ez, link, ign, ecList, ezList, groups, reqs, ecOf, ezByEc, shops };
    M.x.issues = checks();
  }

  // ---------- 오류 점검 ----------
  function checks() {
    const { ec, ez, link, groups, ecList, ezList, ecOf, reqs } = M.x, out = [];
    const add = (rule, key, o) => out.push(Object.assign({ rule, key: rule + ':' + key, lv: RULES[rule][0] }, o));
    // 1) 연결
    ezList.forEach(p => {
      const l = link[p.code];
      if (l && l.ec && !ec[l.ec]) add('badlink', p.code, { ez: p.code, text: `${p.code} ${p.name} → ${l.ec} (이카운트에 없음)`, fix: 'link' });
      else if ((!l || !l.ec) && p.used) add('nolink', p.code, { ez: p.code, text: `${p.code} ${p.name} · 매칭 ${p.used}줄`, fix: 'link' });
      else if (l && l.ec && ec[l.ec] && nm(p.name) !== nm(ec[l.ec].name)) add('name', p.code, { ez: p.code, ec: l.ec, text: `이지어드민 「${p.name}」 ↔ 이카운트 「${ec[l.ec].name}」`, fix: 'name' });
      if (p.soldout && p.used) add('soldout', p.code, { ez: p.code, text: `${p.code} ${p.name} · 매칭 ${p.used}줄` });
    });
    // 2) 매칭
    const byOpt = {};
    groups.forEach(g => {
      g.items.forEach(i => {
        if (!ez[i.code]) add('ezmissing', g.id + ':' + i.code, { gid: g.id, text: `#${g.id} ${g.shop} ${g.sc} → ${i.code} ${i.name}` });
        if (!(i.qty > 0)) add('qty0', g.id + ':' + i.code, { gid: g.id, text: `#${g.id} ${g.shop} ${g.sc} → ${i.code} ${i.name} 수량 ${i.qty}` });
      });
      const k = g.shop + '|' + g.sc + '|' + g.ok; (byOpt[k] = byOpt[k] || []).push(g);
    });
    Object.keys(byOpt).forEach(k => {
      const gs = byOpt[k], comps = {};
      gs.forEach(g => { (comps[g.comp] = comps[g.comp] || []).push(g); });
      const keys = Object.keys(comps); if (keys.length < 2) return;
      const sets = keys.map(c => ({ c, n: comps[c].length, gs: comps[c], items: comps[c][0].items, size: comps[c][0].items.reduce((a, i) => a + i.qty, 0) }));
      sets.sort((a, b) => b.size - a.size || b.n - a.n);
      const big = sets[0], sub = sets.slice(1).some(x => x.items.every(i => big.items.some(j => j.code === i.code && j.qty >= i.qty)));
      const g0 = gs[0];
      add(sub ? 'optdiff' : 'optdiff2', k, { gids: gs.map(g => g.id), text: `${g0.shop} ${g0.sc} · ${g0.ok.slice(0, 90)}`, sets, fix: 'opt' });
    });
    // 3) 이카운트 쪽
    const linkedEc = {}; Object.keys(link).forEach(k => { if (link[k].ec) linkedEc[link[k].ec] = 1; });
    ecList.forEach(e => { if (/제품|상품/.test(e.kind) && !/무형/.test(e.kind) && e.use !== 'NO' && !linkedEc[e.code]) add('ecnoez', e.code, { ec: e.code, text: `${e.code} ${e.name} [${e.kind}]`, fix: 'ecnoez' }); });
    const bc = {}; ecList.forEach(e => { const b = e.barcode; if (b && b !== '-' && /\d{8,}/.test(b)) (bc[b] = bc[b] || []).push(e); });
    Object.keys(bc).forEach(b => { if (bc[b].length > 1) add('dupbc', b, { text: `${b}: ` + bc[b].map(e => e.code + ' ' + e.name).join(' / ') }); });
    reqs.filter(r => r.st === '대기').forEach(r => add('req', r.id, { text: `${r.id} ${r.shop} ${r.sc} ${r.sn} · 구성 ${r.items.length}개`, fix: 'req' }));
    out.forEach(i => { i.ign = !!M.x.ign[i.key]; });
    return out;
  }
  const liveIssues = () => M.x.issues.filter(i => !i.ign);
  function groupState(g) {
    const ids = new Set([g.id]);
    const iss = liveIssues().filter(i => i.gid === g.id || (i.gids && i.gids.includes(g.id)) || (i.ez && g.items.some(x => x.code === i.ez) && (i.rule === 'nolink' || i.rule === 'badlink')));
    if (iss.some(i => i.lv === 'err')) return ['err', iss]; if (iss.some(i => i.lv === 'warn')) return ['warn', iss]; return ['ok', iss];
  }
  const badge = (lv, t) => `<span class="pm-b ${LV[lv][1]}">${esc(t || LV[lv][0])}</span>`;

  // 이카운트 품목 추천 (이름 비슷한 순)
  function bigr(t) { const a = []; for (let i = 0; i < t.length - 1; i++) a.push(t.slice(i, i + 2)); return a; }
  function sim(a, b) { a = nm(a); b = nm(b); if (!a || !b) return 0; if (a === b) return 1; const x = bigr(a), y = bigr(b); if (!x.length || !y.length) return 0; let h = 0; const pool = y.slice(); x.forEach(t => { const k = pool.indexOf(t); if (k >= 0) { h++; pool.splice(k, 1); } }); return 2 * h / (x.length + y.length); }
  function suggest(name, n) { return M.x.ecList.filter(e => /제품|상품/.test(e.kind)).map(e => ({ e, v: sim(name, e.name) })).filter(x => x.v >= 0.35).sort((a, b) => b.v - a.v).slice(0, n || 4); }
  function ecSelect(cls, ezCode, cur, extra) {
    const p = M.x.ez[ezCode], sg = p ? suggest(p.name) : [];
    const opts = M.x.ecList.filter(e => !/무형/.test(e.kind)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return `<select class="${cls}" data-ez="${esc(ezCode)}" ${extra || ''}><option value="">(연결 안 함)</option>${sg.length ? `<optgroup label="추천 (이름 비슷한 순)">${sg.map(x => `<option value="${esc(x.e.code)}" ${x.e.code === cur ? 'selected' : ''}>${esc(x.e.name)} · ${esc(x.e.code)} (${Math.round(x.v * 100)}%)</option>`).join('')}</optgroup>` : ''}<optgroup label="전체 이카운트 품목">${opts.map(e => `<option value="${esc(e.code)}" ${e.code === cur && !sg.some(x => x.e.code === cur) ? 'selected' : ''}>${esc(e.name)} · ${esc(e.code)} [${esc(e.kind)}]</option>`).join('')}</optgroup></select>`;
  }

  // ---------- 틀 ----------
  async function render(tab, force) {
    const { $ } = L();
    M.tab = TABS.some(t => t[0] === tab) ? tab : (M.tab || 'match');
    if (location.hash !== '#/map/' + M.tab) history.replaceState(null, '', '#/map/' + M.tab);
    if (!M.d || force) {
      $('#main').innerHTML = '<div class="empty"><div class="spin" style="margin:auto"></div><p>이카운트·이지어드민 데이터를 불러오는 중…</p></div>';
      const d = await L().run(() => L().api('mapGet'));
      if (!d) { $('#main').innerHTML = '<div class="empty">불러오지 못했어요</div>'; return; }
      M.d = d; build(d);
    }
    draw();
  }
  function draw() {
    const { $ } = L(), x = M.x, live = liveIssues();
    const cnt = { err: live.filter(i => i.lv === 'err').length, warn: live.filter(i => i.lv === 'warn').length, todo: live.filter(i => i.lv === 'todo').length };
    const last = (M.d.log || [])[0];
    $('#main').innerHTML = `<div class="pm">
      <div class="pm-head"><div><h2>상품 매핑 <small>이카운트 품목 ↔ 이지어드민 상품 ↔ 판매처 매칭</small></h2>
        <p class="pm-crumb">상품관리 › 매칭정보관리 › ${esc((TABS.find(t => t[0] === M.tab) || [])[1])} · 이카운트 ${x.ecList.length} · 이지어드민 상품 ${x.ezList.length} · 매칭 ${x.groups.length}건${last ? ' · 마지막 불러오기 ' + esc(kdate(last[0])) : ''}</p></div>
        <span class="grow"></span><span class="pm-sum">${badge('err', '오류 ' + cnt.err)}${badge('warn', '주의 ' + cnt.warn)}${badge('todo', '할 일 ' + cnt.todo)}</span>
        <button class="pm-btn" data-pm="reload">새로고침</button></div>
      <nav class="pm-tabs">${TABS.map(([k, n]) => `<a href="#/map/${k}" class="${k === M.tab ? 'on' : ''}">${n}${k === 'check' && (cnt.err + cnt.warn) ? ` <em>${cnt.err + cnt.warn}</em>` : ''}${k === 'new' && x.reqs.filter(r => r.st === '대기').length ? ` <em class="b">${x.reqs.filter(r => r.st === '대기').length}</em>` : ''}</a>`).join('')}</nav>
      ${M.d.empty ? '<p class="hint">아직 불러온 데이터가 없어요. 최고관리자가 「불러오기·기록」에서 이카운트·이지어드민 데이터를 불러오면 채워져요.</p>' : ''}
      <div id="pm-body"></div></div>`;
    ({ match: drawMatch, link: drawLink, new: drawNew, check: drawCheck, src: drawSrc })[M.tab]();
    bind();
  }

  // ---------- 1. 매칭 조회 (이지어드민 CI00 처럼) ----------
  function filtGroups() {
    const f = M.f, q = f.q.toLowerCase(), ezq = f.ez.toLowerCase(), ecq = f.ec.toLowerCase(), x = M.x;
    const from = f.per ? new Date(Date.now() - Number(f.per) * 864e5).toISOString().slice(0, 10) : '';
    return x.groups.filter(g => {
      if (f.shop && g.shop !== f.shop) return false;
      if (f.sc && !g.sc.toLowerCase().includes(f.sc.toLowerCase())) return false;
      if (q && !(g.sn + ' ' + g.so).toLowerCase().includes(q)) return false;
      if (ezq && !g.items.some(i => (i.code + ' ' + i.name).toLowerCase().includes(ezq))) return false;
      if (ecq && !g.items.some(i => { const e = x.ec[x.ecOf(i.code)]; return e && (e.code + ' ' + e.name).toLowerCase().includes(ecq); })) return false;
      if (from && g.date.slice(0, 10) < from) return false;
      if (f.st) { const st = groupState(g)[0]; if (f.st === 'bad' ? st === 'ok' : st !== f.st) return false; }
      return true;
    });
  }
  function drawMatch() {
    const f = M.f, x = M.x, list = filtGroups(), show = list.slice(0, M.more);
    L().$('#pm-body').innerHTML = `<form class="pm-search" id="pm-sf" autocomplete="off"><table>
      <tr><th>판매처</th><td><select name="shop"><option value="">전체</option>${x.shops.map(v => `<option ${f.shop === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
        <th>판매처 상품</th><td><input name="sc" placeholder="판매처 상품코드" value="${esc(f.sc)}"><input name="q" class="w2" placeholder="판매처 상품명·옵션" value="${esc(f.q)}"></td></tr>
      <tr><th>이지어드민 상품</th><td><input name="ez" placeholder="이지어드민 상품코드·상품명" value="${esc(f.ez)}"></td>
        <th>이카운트 품목</th><td><input name="ec" placeholder="이카운트 품목코드·품목명" value="${esc(f.ec)}">
        <select name="st"><option value="">상태 전체</option><option value="bad" ${f.st === 'bad' ? 'selected' : ''}>오류·주의만</option><option value="err" ${f.st === 'err' ? 'selected' : ''}>오류만</option><option value="ok" ${f.st === 'ok' ? 'selected' : ''}>정상만</option></select>
        <select name="per"><option value="">등록일 전체</option>${[['7', '최근 1주'], ['30', '최근 1달'], ['90', '최근 3달']].map(([v, l]) => `<option value="${v}" ${f.per === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr></table>
      <div class="pm-sbtn"><button class="pm-btn pri" type="submit">검색(F2)</button><button class="pm-btn" type="button" data-pm="f-reset">초기화</button></div></form>
      <div class="pm-bar">총 개수 : <b>${list.length.toLocaleString()}</b> 건 <span class="sub">(매칭 1건 = 판매처 상품·옵션 1개, 구성 여러 줄)</span><span class="grow"></span><button class="pm-btn" data-pm="csv">${L().icon('down')} 다운로드(F6)</button></div>
      <div class="pm-grid-wrap"><table class="pm-grid"><thead><tr><th>매칭번호</th><th>판매처</th><th>판매처 상품코드</th><th>판매처 상품명</th><th>판매처 옵션</th><th>상품코드</th><th>이지어드민 상품명</th><th>수량</th><th>이카운트 품목코드</th><th>이카운트 품목명</th><th>상태</th><th>등록일</th><th>메뉴</th></tr></thead>
      <tbody>${show.map((g, gi) => { const [st, iss] = groupState(g); return g.items.map((i, k) => { const ec = x.ec[x.ecOf(i.code)]; const bad = !x.ecOf(i.code) || !ec; return `<tr class="${gi % 2 ? 'z' : ''}">${k === 0 ? `<td rowspan="${g.items.length}" class="c">${esc(g.id)}</td><td rowspan="${g.items.length}">${esc(g.shop)}</td><td rowspan="${g.items.length}">${esc(g.sc)}</td><td rowspan="${g.items.length}" class="t">${esc(g.sn)}</td><td rowspan="${g.items.length}" class="t opt">${esc(g.so)}</td>` : ''}
        <td class="c">${esc(i.code)}</td><td>${esc(i.name)}${x.ez[i.code] && x.ez[i.code].soldout ? ' <span class="pm-b pm-b-warn">품절</span>' : ''}</td><td class="c">${i.qty}</td><td class="${bad ? 'pm-red' : ''}">${ec ? esc(ec.code) : '<b>연결 없음</b>'}</td><td>${ec ? esc(ec.name) : ''}</td>
        ${k === 0 ? `<td rowspan="${g.items.length}" class="c" title="${esc(iss.map(z => RULES[z.rule][1]).join(', '))}">${st === 'ok' ? badge('ok') : badge(st, RULES[iss.find(z => z.lv === st).rule][1])}</td><td rowspan="${g.items.length}" class="c">${esc(g.date.slice(0, 16))}</td><td rowspan="${g.items.length}" class="c"><button class="pm-mini" data-pm="copy-group" data-id="${esc(g.id)}" title="이 매칭 구성으로 신규 매칭 등록">복사</button></td>` : ''}</tr>`; }).join(''); }).join('')}</tbody></table>
      ${list.length > show.length ? `<p class="c"><button class="pm-btn" data-pm="more">더 보기 (${(list.length - show.length).toLocaleString()}건 남음)</button></p>` : ''}${!list.length ? '<div class="empty">조건에 맞는 매칭이 없어요</div>' : ''}</div>`;
  }

  // ---------- 2. 상품 연결표 (이지어드민 상품 ↔ 이카운트 품목) ----------
  function drawLink() {
    const x = M.x, f = M.lf, q = f.q.toLowerCase();
    const exact = x.ezList.filter(p => { const l = x.link[p.code]; return (!l || !l.ec) && suggest(p.name, 1).some(z => z.v === 1); });
    const rows = x.ezList.filter(p => {
      const l = x.link[p.code], e = l && l.ec ? x.ec[l.ec] : null;
      if (q && !(p.code + ' ' + p.name + ' ' + (e ? e.code + ' ' + e.name : '')).toLowerCase().includes(q)) return false;
      if (f.st === 'dirty') return M.dirty[p.code] != null;
      if (f.st === 'used') return p.used > 0;
      if (f.st === 'nolink') return !e;
      if (f.st === 'name') return e && nm(e.name) !== nm(p.name);
      if (f.st === 'ok') return e && nm(e.name) === nm(p.name);
      return true;
    }).sort((a, b) => (b.used > 0) - (a.used > 0) || b.code.localeCompare(a.code));
    const nd = Object.keys(M.dirty).length;
    L().$('#pm-body').innerHTML = `<form class="pm-search" id="pm-lf" autocomplete="off"><table><tr><th>보기</th><td><select name="st">${[['used', '매칭에 쓰이는 상품'], ['', '전체 상품'], ['nolink', '이카운트 연결 없음'], ['name', '상품명 다름'], ['ok', '정상(연결·이름 같음)'], ['dirty', '바꾼 것만 (저장 전)']].map(([v, l]) => `<option value="${v}" ${f.st === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <th>검색</th><td><input name="q" class="w2" placeholder="상품코드·상품명·이카운트 품목" value="${esc(f.q)}"></td></tr></table>
      <div class="pm-sbtn"><button class="pm-btn pri" type="submit">검색(F2)</button>${exact.length ? `<button class="pm-btn" type="button" data-pm="auto-link">이름 같은 것 자동 연결 (${exact.length})</button>` : ''}</div></form>
      <p class="pm-note">원칙: 이지어드민 상품명 = 이카운트 품목명 그대로, 공급처 = 자사. 이지어드민 상품 하나는 이카운트 품목 하나와 연결돼요(출고·재고를 이카운트 품목코드로 맞추는 기준). 바꾼 줄은 파란색, 아래 <b>저장</b>을 눌러야 반영돼요.</p>
      <div class="pm-bar">총 <b>${rows.length}</b>개<span class="grow"></span></div>
      <div class="pm-grid-wrap"><table class="pm-grid"><thead><tr><th>상태</th><th>상품코드</th><th>이지어드민 상품명</th><th>공급처</th><th>매칭</th><th>이카운트 품목 (연결)</th><th>이카운트 품목명</th><th>바코드</th><th>고친 사람·메모</th><th>메뉴</th></tr></thead><tbody>
      ${rows.map((p, i) => { const l = x.link[p.code] || {}, cur = M.dirty[p.code] != null ? M.dirty[p.code] : (l.ec || ''), e = x.ec[cur]; const st = !cur ? (p.used ? badge('err', '연결 없음') : '<span class="sub">-</span>') : !e ? badge('err', '코드 없음') : nm(e.name) !== nm(p.name) ? badge('warn', '이름 다름') : badge('ok');
        return `<tr class="${i % 2 ? 'z' : ''}${M.dirty[p.code] != null ? ' pm-dirty' : ''}"><td class="c">${st}</td><td class="c">${esc(p.code)}</td><td>${esc(p.name)}${p.soldout ? ' <span class="pm-b pm-b-warn">품절</span>' : ''}</td><td class="c">${esc(p.supply)}</td><td class="c">${p.used || ''}</td>
        <td>${ecSelect('pm-ecsel', p.code, cur)}</td><td>${e ? esc(e.name) : ''}</td><td class="c">${e ? esc(e.barcode) : ''}</td><td class="sub">${esc([l.by, l.at ? kdate(l.at) : '', l.memo].filter(String).join(' · '))}</td>
        <td class="c"><a class="pm-mini" href="${EZ}/template40.htm?template=C208&id=${esc(p.code)}" target="_blank" rel="noopener">이지어드민</a></td></tr>`; }).join('')}</tbody></table>${!rows.length ? '<div class="empty">해당하는 상품이 없어요</div>' : ''}</div>
      ${nd ? `<div class="pm-savebar"><span>바꾼 연결 <b>${nd}</b>건</span><button class="pm-btn" data-pm="dirty-reset">되돌리기</button><button class="pm-btn pri" data-pm="dirty-save">저장 (${nd}건)</button></div>` : ''}`;
  }

  // ---------- 3. 신규 매칭 등록 (이지어드민 CI20 일괄등록용) ----------
  function blankForm() { return { reqId: '', shop: '카페24', shopCode: '', shopName: '', shopOpt: '', memo: '', items: [{ ec: '', qty: 1 }] }; }
  function ecOptions(cur) {
    const x = M.x, list = x.ecList.filter(e => /제품|상품/.test(e.kind) && e.use !== 'NO').sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return `<option value="">이카운트 품목 선택</option>${list.map(e => { const ez = (x.ezByEc[e.code] || [])[0]; return `<option value="${esc(e.code)}" ${cur === e.code ? 'selected' : ''}>${esc(e.name)} · ${esc(e.code)}${ez ? '' : ' (이지어드민 미등록)'}</option>`; }).join('')}`;
  }
  function drawNew() {
    const x = M.x, fm = M.form || (M.form = blankForm());
    const reqs = x.reqs.slice().reverse();
    L().$('#pm-body').innerHTML = `<div class="pm-two"><form class="pm-search pm-form" id="pm-nf" autocomplete="off"><h3>${fm.reqId ? '요청 고치기 · ' + esc(fm.reqId) : '신규 매칭 등록 요청'}</h3><table>
      <tr><th>판매처 *</th><td><select name="shop">${x.shops.map(v => `<option ${fm.shop === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td></tr>
      <tr><th>판매처 상품코드 *</th><td><input name="shopCode" value="${esc(fm.shopCode)}" placeholder="예) 카페24 P00000WM, 스마트스토어 상품번호"></td></tr>
      <tr><th>판매처 상품명</th><td><input name="shopName" class="w3" value="${esc(fm.shopName)}" placeholder="주문서에 찍히는 상품명"></td></tr>
      <tr><th>판매처 옵션</th><td><textarea name="shopOpt" rows="3" placeholder="이지어드민 주문의 옵션 문구 그대로 (옵션 없으면 빈칸)">${esc(fm.shopOpt)}</textarea></td></tr>
      <tr><th>구성 *<small>이 옵션 1개 주문 시 나가는 것</small></th><td><table class="pm-items"><thead><tr><th>이카운트 품목</th><th>이지어드민 상품코드</th><th>수량</th><th></th></tr></thead><tbody>
        ${fm.items.map((it, i) => { const ez = (x.ezByEc[it.ec] || [])[0]; return `<tr><td><select data-ni="${i}" class="pm-ni-ec">${ecOptions(it.ec)}</select></td><td class="c ${it.ec && !ez ? 'pm-red' : ''}">${it.ec ? (ez ? esc(ez) + ' <span class="sub">' + esc(x.ez[ez] ? x.ez[ez].name : '') + '</span>' : '이지어드민 미등록 → 먼저 신상품 등록·연결') : ''}</td><td><input type="number" min="1" step="1" data-ni="${i}" class="pm-ni-q" value="${esc(it.qty)}"></td><td><button type="button" class="pm-mini" data-pm="ni-del" data-i="${i}">삭제</button></td></tr>`; }).join('')}
        </tbody></table><button type="button" class="pm-btn" data-pm="ni-add">+ 구성 추가</button></td></tr>
      <tr><th>메모</th><td><input name="memo" class="w3" value="${esc(fm.memo)}" placeholder="공구명·시작일 등"></td></tr></table>
      <div class="pm-sbtn"><button class="pm-btn pri" type="submit">${fm.reqId ? '고친 내용 저장' : '등록 요청 저장 (대기)'}</button><button class="pm-btn" type="button" data-pm="nf-reset">새로 쓰기</button></div>
      <p class="pm-note">순서: ① 이카운트 품목명 그대로 이지어드민 신상품 등록(공급처 자사) → ② 「상품 연결표」에서 연결 → ③ 여기서 매칭 요청 → ④ 아래 목록에서 골라 <b>이지어드민 일괄등록 파일</b> 받기 → 이지어드민 매칭정보일괄등록(CI20)에 업로드 → ⑤ 「등록완료」 표시</p></form>
      <div class="pm-reqs"><div class="pm-bar"><b>요청 목록</b> ${reqs.length}건<span class="grow"></span>
        <button class="pm-btn" data-pm="req-file">선택 → 일괄등록 파일</button><button class="pm-btn" data-pm="req-done">선택 등록완료</button><button class="pm-btn" data-pm="req-cancel">선택 취소</button>
        <a class="pm-btn" href="${EZ}/template40.htm?template=CI20" target="_blank" rel="noopener">이지어드민 CI20 열기</a></div>
      <div class="pm-grid-wrap"><table class="pm-grid"><thead><tr><th><input type="checkbox" data-pm="req-all"></th><th>요청번호</th><th>상태</th><th>판매처</th><th>상품코드</th><th>상품명 / 옵션</th><th>구성</th><th>요청</th><th>처리</th><th></th></tr></thead><tbody>
      ${reqs.map((r, i) => `<tr class="${i % 2 ? 'z' : ''}"><td class="c"><input type="checkbox" class="pm-rq" value="${esc(r.id)}" ${M.sel.has(r.id) ? 'checked' : ''}></td><td class="c">${esc(r.id)}</td><td class="c">${r.st === '대기' ? badge('todo', '대기') : r.st === '등록완료' ? badge('ok', '등록완료') : '<span class="sub">취소</span>'}</td><td>${esc(r.shop)}</td><td>${esc(r.sc)}</td><td class="t">${esc(r.sn)}${r.so ? `<br><span class="sub">${esc(r.so)}</span>` : ''}</td>
        <td class="t">${r.items.map(it => `${esc(it.ez)} ${esc(it.name || '')} ×${it.qty}`).join('<br>')}</td><td class="sub">${esc(r.by)}<br>${esc(kdate(r.at))}</td><td class="sub">${esc(r.doneBy)}${r.doneAt ? '<br>' + esc(kdate(r.doneAt)) : ''}</td><td class="c">${r.st === '대기' ? `<button class="pm-mini" data-pm="req-edit" data-id="${esc(r.id)}">고치기</button>` : ''}</td></tr>`).join('')}</tbody></table>${!reqs.length ? '<div class="empty">아직 요청이 없어요</div>' : ''}</div></div></div>`;
  }

  // ---------- 4. 오류 점검·수정 ----------
  function drawCheck() {
    const x = M.x, f = M.cf, all = x.issues.filter(i => f.showIgn || !i.ign);
    const byRule = {}; all.forEach(i => { (byRule[i.rule] = byRule[i.rule] || []).push(i); });
    const list = all.filter(i => !f.rule || i.rule === f.rule).sort((a, b) => ['err', 'warn', 'todo'].indexOf(a.lv) - ['err', 'warn', 'todo'].indexOf(b.lv));
    const show = list.slice(0, 300);
    L().$('#pm-body').innerHTML = `<div class="pm-cards">${Object.keys(RULES).map(k => { const n = (byRule[k] || []).length; return `<button class="pm-card ${RULES[k][0]}${f.rule === k ? ' on' : ''}${n ? '' : ' zero'}" data-pm="rule" data-k="${k}"><b>${n}</b><span>${esc(RULES[k][1])}</span><small>${LV[RULES[k][0]][0]}</small></button>`; }).join('')}</div>
      <div class="pm-bar">${f.rule ? `<b>${esc(RULES[f.rule][1])}</b> · ${esc(RULES[f.rule][2])} <button class="pm-mini" data-pm="rule" data-k="">전체 보기</button>` : '<b>전체</b> · 카드를 누르면 그 종류만 보여요'}<span class="grow"></span><label class="pm-ck"><input type="checkbox" data-pm="show-ign" ${f.showIgn ? 'checked' : ''}> 예외 처리한 것도 보기</label></div>
      <div class="pm-grid-wrap"><table class="pm-grid pm-iss"><thead><tr><th>구분</th><th>종류</th><th>대상·내용</th><th>바로 고치기</th><th>예외</th></tr></thead><tbody>
      ${show.map((i, n) => `<tr class="${n % 2 ? 'z' : ''}${i.ign ? ' pm-ignd' : ''}"><td class="c">${badge(i.lv)}</td><td>${esc(RULES[i.rule][1])}</td><td class="t">${esc(i.text)}${i.sets ? `<div class="pm-sets">${i.sets.map(z => `<div>${z.items.map(t => esc(t.name || t.code) + ' ×' + t.qty).join(' + ')} <span class="sub">[${z.n}건: ${z.gs.slice(0, 6).map(g => '#' + esc(g.id)).join(', ')}${z.gs.length > 6 ? '…' : ''}]</span></div>`).join('')}</div>` : ''}${i.ign ? `<div class="sub">예외: ${esc(x.ign[i.key].memo)} (${esc(x.ign[i.key].by)})</div>` : ''}</td>
        <td>${fixCtl(i)}</td><td class="c">${i.rule === 'req' ? '' : i.ign ? `<button class="pm-mini" data-pm="unign" data-k="${esc(i.key)}">되돌리기</button>` : `<button class="pm-mini" data-pm="ign" data-k="${esc(i.key)}" data-r="${esc(i.rule)}">문제 아님</button>`}</td></tr>`).join('')}</tbody></table>
      ${list.length > show.length ? `<p class="sub c">앞 300건만 보여요 (전체 ${list.length}건). 종류 카드로 좁혀 보세요.</p>` : ''}${!list.length ? '<div class="empty">문제가 없어요</div>' : ''}</div>`;
  }
  function fixCtl(i) {
    const x = M.x;
    if (i.fix === 'link') return `<div class="pm-fix">${ecSelect('pm-fixsel', i.ez, (x.link[i.ez] || {}).ec || '')}<button class="pm-mini pri" data-pm="fix-link" data-ez="${esc(i.ez)}">연결 저장</button></div>`;
    if (i.fix === 'name') { const e = x.ec[i.ec]; return `<div class="pm-fix"><button class="pm-mini" data-pm="copy" data-t="${esc(e.name)}">이카운트 이름 복사</button><a class="pm-mini" href="${EZ}/template40.htm?template=C208&id=${esc(i.ez)}" target="_blank" rel="noopener">이지어드민에서 고치기</a><span class="sub">또는 연결이 틀렸으면</span>${ecSelect('pm-fixsel', i.ez, i.ec)}<button class="pm-mini" data-pm="fix-link" data-ez="${esc(i.ez)}">연결 바꾸기</button></div>`; }
    if (i.fix === 'ecnoez') { const e = x.ec[i.ec]; const cands = x.ezList.filter(p => !(x.link[p.code] || {}).ec).map(p => ({ p, v: sim(p.name, e.name) })).sort((a, b) => b.v - a.v); return `<div class="pm-fix"><button class="pm-mini" data-pm="copy" data-t="${esc(e.name)}">품목명 복사</button><a class="pm-mini pri" href="${EZ}/template40.htm?template=C100" target="_blank" rel="noopener">이지어드민 신상품 등록</a><span class="sub">이미 있으면</span><select class="pm-ezsel" data-ec="${esc(i.ec)}"><option value="">이지어드민 상품 고르기</option>${cands.slice(0, 40).map(z => `<option value="${esc(z.p.code)}">${esc(z.p.name)} · ${esc(z.p.code)}${z.v >= 0.5 ? ' (추천)' : ''}</option>`).join('')}</select><button class="pm-mini" data-pm="fix-ez" data-ec="${esc(i.ec)}">연결</button></div>`; }
    if (i.fix === 'opt') return `<div class="pm-fix"><button class="pm-mini" data-pm="opt-view" data-k="${esc(i.key)}">매칭 조회에서 보기</button><button class="pm-mini pri" data-pm="opt-req" data-k="${esc(i.key)}">가장 큰 구성으로 신규 매칭 요청</button><a class="pm-mini" href="${EZ}/template40.htm?template=CI00" target="_blank" rel="noopener">이지어드민 매칭정보조회</a></div>`;
    if (i.fix === 'req') return `<div class="pm-fix"><a class="pm-mini" href="#/map/new">신규 매칭 목록</a></div>`;
    if (i.gid) return `<div class="pm-fix"><a class="pm-mini" href="${EZ}/template40.htm?template=CI00" target="_blank" rel="noopener">이지어드민 매칭정보조회</a></div>`;
    return '';
  }

  // ---------- 5. 불러오기·기록 ----------
  function drawSrc() {
    const d = M.d, x = M.x, last = k => (d.log || []).find(r => s(r[2]) === k);
    const card = (t, n, k, how) => { const l = last(k); return `<div class="pm-src"><b>${t}</b><em>${n.toLocaleString()}</em><span>${l ? '마지막 ' + esc(kdate(l[0])) + ' · ' + esc(l[1]) : '아직 없음'}</span><small>${how}</small></div>`; };
    L().$('#pm-body').innerHTML = `<div class="pm-srcs">${card('이카운트 품목', x.ecList.length, '이카운트품목', '이카운트 > 기초등록 > 품목등록 (사용 품목)')}${card('이지어드민 상품', x.ezList.length, '이지어드민상품', '이지어드민 > 상품관리 > 전체상품목록 (C200)')}${card('이지어드민 매칭', x.groups.length, '이지어드민매칭', '이지어드민 > 매칭정보관리 > 매칭정보조회 (CI00) 전체')}</div>
      <p class="pm-note">두 사이트 모두 로그인이 필요해서 서버가 직접 못 가져와요. 어사이드가 로그인된 브라우저에서 읽어 와 통째로 바꿔 넣어요(평일 아침 자동 + "상품 매핑 불러오기" 요청 시). 사람이 고친 것(연결·신규 매칭 요청·예외)은 따로 저장돼서 다시 불러와도 지워지지 않아요.${d.sheetUrl ? ` 데이터 시트: <a href="${esc(d.sheetUrl)}" target="_blank" rel="noopener">상품 매핑 DB 열기</a>` : ''}</p>
      <div class="pm-bar"><b>불러오기 기록</b><span class="grow"></span></div>
      <div class="pm-grid-wrap"><table class="pm-grid"><thead><tr><th>시각</th><th>처리자</th><th>종류</th><th>건수</th><th>메모</th></tr></thead><tbody>${(d.log || []).map((r, i) => `<tr class="${i % 2 ? 'z' : ''}"><td class="c">${esc(kdate(r[0]))}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td class="c">${esc(r[3])}</td><td>${esc(r[4])}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- 동작 ----------
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function download(name, rows) {
    const csv = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  async function saveLinks(items) {
    const r = await L().run(() => L().api('mapLink', { items }));
    if (!r) return false;
    M.d.link = r.link; build(M.d); L().toast('연결 ' + r.saved + '건 저장했어요'); return true;
  }
  function formFromDom() {
    const f = L().$('#pm-nf'); if (!f) return;
    const fm = M.form; ['shop', 'shopCode', 'shopName', 'shopOpt', 'memo'].forEach(k => { if (f.elements[k]) fm[k] = f.elements[k].value; });
    L().$$('.pm-ni-ec', f).forEach(el => { fm.items[+el.dataset.ni].ec = el.value; });
    L().$$('.pm-ni-q', f).forEach(el => { fm.items[+el.dataset.ni].qty = el.value; });
  }
  function bind() {
    const { $, $$ } = L(), root = $('.pm');
    root.onclick = async (ev) => {
      const b = ev.target.closest('[data-pm]'); if (!b || b.tagName === 'INPUT') return;
      const a = b.dataset.pm, x = M.x;
      if (a === 'reload') { M.d = null; return render(M.tab, true); }
      if (a === 'f-reset') { M.f = { shop: '', sc: '', q: '', ez: '', ec: '', st: '', per: '' }; M.more = 200; return drawMatch(); }
      if (a === 'more') { M.more += 300; return drawMatch(); }
      if (a === 'csv') {
        const rows = [['매칭번호', '판매처', '판매처 상품코드', '판매처 상품명', '판매처 옵션', '이지어드민 상품코드', '이지어드민 상품명', '수량', '이카운트 품목코드', '이카운트 품목명', '상태', '등록일']];
        filtGroups().forEach(g => { const st = groupState(g); g.items.forEach(i => { const e = x.ec[x.ecOf(i.code)]; rows.push([g.id, g.shop, g.sc, g.sn, g.so, i.code, i.name, i.qty, e ? e.code : '', e ? e.name : '', st[0] === 'ok' ? '정상' : st[1].map(z => RULES[z.rule][1]).join('/'), g.date]); }); });
        return download('상품매칭_' + today() + '.csv', rows);
      }
      if (a === 'copy-group') {
        const g = x.groups.find(z => z.id === b.dataset.id); if (!g) return;
        M.form = { reqId: '', shop: g.shop, shopCode: g.sc, shopName: g.sn, shopOpt: g.so, memo: '매칭 #' + g.id + ' 복사', items: g.items.map(i => ({ ec: x.ecOf(i.code), qty: i.qty })) };
        location.hash = '#/map/new'; return;
      }
      if (a === 'auto-link') {
        x.ezList.forEach(p => { const l = x.link[p.code]; if (l && l.ec) return; const t = suggest(p.name, 1)[0]; if (t && t.v === 1) M.dirty[p.code] = t.e.code; });
        M.lf.st = 'dirty'; return drawLink();
      }
      if (a === 'dirty-reset') { M.dirty = {}; return drawLink(); }
      if (a === 'dirty-save') { const items = Object.keys(M.dirty).map(k => ({ ez: k, ec: M.dirty[k] })); if (await saveLinks(items)) { M.dirty = {}; draw(); } return; }
      if (a === 'fix-link') { const sel = b.parentElement.querySelector('select'); if (await saveLinks([{ ez: b.dataset.ez, ec: sel.value }])) draw(); return; }
      if (a === 'fix-ez') { const sel = b.parentElement.querySelector('.pm-ezsel'); if (!sel.value) return L().toast('이지어드민 상품을 골라 주세요', true); if (await saveLinks([{ ez: sel.value, ec: b.dataset.ec }])) draw(); return; }
      if (a === 'copy') { try { await navigator.clipboard.writeText(b.dataset.t); L().toast('복사했어요: ' + b.dataset.t); } catch (e) { L().ask('복사해서 쓰세요', { line: true, value: b.dataset.t }); } return; }
      if (a === 'rule') { M.cf.rule = b.dataset.k; return drawCheck(); }
      if (a === 'ign' || a === 'unign') {
        let memo = '';
        if (a === 'ign') { memo = await L().ask('문제 아님으로 표시', { text: '이유를 남겨 주세요. 다음부터 이 항목은 오류 목록에서 빠져요.', required: true, line: true, placeholder: '예) 사은품이라 이카운트 품목 없음' }); if (!memo) return; }
        const r = await L().run(() => L().api('mapIgnore', { key: b.dataset.k, rule: b.dataset.r || '', memo, on: a === 'ign' }));
        if (r) { M.d.ign = r.ign; build(M.d); draw(); }
        return;
      }
      if (a === 'opt-view') { const i = x.issues.find(z => z.key === b.dataset.k); const g = x.groups.find(z => z.id === i.gids[0]); M.f = { shop: g.shop, sc: g.sc, q: '', ez: '', ec: '', st: '', per: '' }; location.hash = '#/map/match'; return; }
      if (a === 'opt-req') { const i = x.issues.find(z => z.key === b.dataset.k), big = i.sets[0], g = big.gs[0]; M.form = { reqId: '', shop: g.shop, shopCode: g.sc, shopName: g.sn, shopOpt: g.so, memo: '같은 옵션 다른 구성 정리 (' + i.gids.map(z => '#' + z).join(', ') + ')', items: big.items.map(t => ({ ec: x.ecOf(t.code), qty: t.qty })) }; location.hash = '#/map/new'; return; }
      if (a === 'ni-add') { formFromDom(); M.form.items.push({ ec: '', qty: 1 }); return drawNew(); }
      if (a === 'ni-del') { formFromDom(); M.form.items.splice(+b.dataset.i, 1); if (!M.form.items.length) M.form.items.push({ ec: '', qty: 1 }); return drawNew(); }
      if (a === 'nf-reset') { M.form = blankForm(); return drawNew(); }
      if (a === 'req-edit') { const r = x.reqs.find(z => z.id === b.dataset.id); M.form = { reqId: r.id, shop: r.shop, shopCode: r.sc, shopName: r.sn, shopOpt: r.so, memo: r.memo, items: r.items.map(t => ({ ec: t.ec || x.ecOf(t.ez), qty: t.qty })) }; return drawNew(); }
      if (a === 'req-file' || a === 'req-done' || a === 'req-cancel') {
        const ids = $$('.pm-rq:checked').map(c => c.value); if (!ids.length) return L().toast('요청을 골라 주세요', true);
        if (a === 'req-file') {
          const rows = [['판매처명', '판매처 상품코드', '판매처 옵션', '상품코드', '수량', '판매처 상품명']];
          x.reqs.filter(r => ids.includes(r.id)).forEach(r => r.items.forEach(it => rows.push([r.shop, r.sc, r.so, it.ez, it.qty, r.sn])));
          download('이지어드민_매칭일괄등록_' + today() + '.csv', rows);
          return L().toast('받은 파일을 이지어드민 매칭정보일괄등록(CI20)에 올리고, 끝나면 「선택 등록완료」를 눌러 주세요');
        }
        const r = await L().run(() => L().api('mapReqSet', { ids, status: a === 'req-done' ? '등록완료' : '취소' }));
        if (r) { M.d.req = r.req; M.sel.clear(); build(M.d); draw(); L().toast(r.changed + '건 처리했어요'); }
        return;
      }
    };
    root.onchange = async (ev) => {
      const t = ev.target;
      if (t.classList.contains('pm-ecsel')) { const ez = t.dataset.ez, l = M.x.link[ez] || {}; if ((l.ec || '') === t.value) delete M.dirty[ez]; else M.dirty[ez] = t.value; return drawLink(); }
      if (t.classList.contains('pm-ni-ec')) { formFromDom(); return drawNew(); }
      if (t.classList.contains('pm-rq')) { if (t.checked) M.sel.add(t.value); else M.sel.delete(t.value); return; }
      if (t.dataset.pm === 'req-all') { $$('.pm-rq').forEach(c => { c.checked = t.checked; if (t.checked) M.sel.add(c.value); else M.sel.delete(c.value); }); return; }
      if (t.dataset.pm === 'show-ign') { M.cf.showIgn = t.checked; return drawCheck(); }
    };
    root.onsubmit = async (ev) => {
      ev.preventDefault(); const f = ev.target;
      if (f.id === 'pm-sf') { ['shop', 'sc', 'q', 'ez', 'ec', 'st', 'per'].forEach(k => { M.f[k] = f.elements[k].value.trim(); }); M.more = 200; return drawMatch(); }
      if (f.id === 'pm-lf') { M.lf.st = f.elements.st.value; M.lf.q = f.elements.q.value.trim(); return drawLink(); }
      if (f.id === 'pm-nf') {
        formFromDom(); const fm = M.form, x = M.x;
        const items = fm.items.filter(it => it.ec).map(it => ({ ec: it.ec, ez: (x.ezByEc[it.ec] || [])[0] || '', qty: Number(it.qty) }));
        const r = await L().run(() => L().api('mapReqSave', { reqId: fm.reqId, shop: fm.shop, shopCode: fm.shopCode.trim(), shopName: fm.shopName.trim(), shopOpt: fm.shopOpt.trim(), memo: fm.memo.trim(), items }));
        if (r) { M.d.req = r.req; build(M.d); M.form = blankForm(); M.sel = new Set([r.reqId]); draw(); L().toast('저장했어요 (' + r.reqId + ', 대기)'); }
      }
    };
    if (!M.keys) { M.keys = true; document.addEventListener('keydown', (e) => {
      if (!document.querySelector('.pm')) return;
      if (e.key === 'F2') { const f = document.querySelector('#pm-sf, #pm-lf'); if (f) { e.preventDefault(); f.requestSubmit(); } }
      if (e.key === 'F6' && M.tab === 'match') { e.preventDefault(); const b = document.querySelector('[data-pm="csv"]'); if (b) b.click(); }
    }); }
  }

  window.ProdMapUI = { render, _M: M, _optKey: optKey, _checks: () => checks(), _build: build };
})();
