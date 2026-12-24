/**
 * 체험 모드 기본 데이터. 실제 서버 엔진(engine.js)을 그대로 호출해서 만든다.
 * 메일 주소는 체험용 가짜 주소다.
 */
(function (G) {
  'use strict';
  var L = '@liveorals.com', H = '@liveliveh.com';
  G.DEMO_PEOPLE = [['jm.lee@liveorals.com','이재명','라오','전략기획팀(개발팀)','실장','Y','admin'],
    ['sm.choi@liveorals.com','최성민','라오','전략기획팀(개발팀)','과장'],
    ['hh.won@liveorals.com','원현호','라오','전략기획팀(개발팀)','사원'],
    ['hs.choi@liveorals.com','최행순','라오','마케팅팀','팀장','Y'],
    ['jy.bae@liveorals.com','배지영','라오','마케팅팀','대리'],
    ['hj.park@liveorals.com','박현진','라오','마케팅팀','대리'],
    ['ye.lee@liveorals.com','이예은','라오','마케팅팀','사원'],
    ['hj.kim@liveorals.com','김혜진','라오','마케팅팀','사원'],
    ['he.jung@liveorals.com','정하은','라오','마케팅팀','사원'],
    ['jk.jang@liveorals.com','장재권','라오','영업팀(국내,해외)','팀장','Y'],
    ['mr.oh@liveorals.com','오미리','라오','영업팀(국내,해외)','과장'],
    ['jy.lee@liveorals.com','이재연','라오','영업팀(국내,해외)','과장'],
    ['jy.kim@liveorals.com','김지영','라오','디자인팀','과장','Y'],
    ['jw.lim@liveorals.com','임준우','라오','디자인팀','사원'],
    ['wr.park@liveorals.com','박원렬','라오','디자인팀','사원'],
    ['jh.lee@liveorals.com','이정호','라오','물류팀','부팀장','Y'],
    ['hc.choi@liveorals.com','최형철','라오','물류팀','대리'],
    ['jy.ahn@liveliveh.com','안준영','라이브','인사팀','팀장','Y'],
    ['ks.jang@liveliveh.com','장경선','라이브','인사팀','대리'],
    ['sa.park@liveliveh.com','박수아','라이브','인사팀','사원'],
    ['mj.kim@liveliveh.com','김민주3','라이브','재무팀','대리','','finance'],
    ['my.sim@liveliveh.com','심미연','라이브','재무팀','대리','','finance'],
    ['dh.kim@liveliveh.com','김대환','라이브','시설팀','대리'],
    ['mj.song@liveliveh.com','송민재','라이브','시설팀','대리'],
    ['ek.song@liveliveh.com','송은경','라이브','기획실','대표','Y','ceo'],
    ['jw.choi@liveliveh.com','최정우','라이브','인사팀','대표','','ceo,decide']];
  var E = {};
  G.DEMO_PEOPLE.forEach(function (p) { E[p[1]] = p[0]; });
  G.DEMO_EMAIL = E;

  /** call(email, action, data) → data (실패 시 throw) */
  G.DemoSeed = function (call) {
    G.STUB_OWNER = E['이재명'];
    setup();
    var finMode = Db.cfg('financeMode', 'OR'); Db.setCfg('financeMode', 'AND'); // 예시 문서는 재무 2명 모두 승인하던 때 모습 그대로, 끝나면 운영 기본(OR)으로
    var me = Db.one('Users', 'email', E['이재명']);
    Db.update('Users', me, { name: '이재명', title: '실장', isLeader: 'Y' });
    var tidOf = function (name) { var t = Db.rows('Teams').filter(function (x) { return x.team === name && x.teamId; })[0]; return t ? t : { teamId: '', orgId: '' }; };
    Db.insertMany('Users', G.DEMO_PEOPLE.slice(1).map(function (p) {
      var tm = tidOf(p[3]);
      return { email: p[0], name: p[1], company: p[2], team: p[3], title: p[4], isLeader: p[5] || '', roles: p[6] || '', status: 'active', createdAt: nowIso_(), updatedAt: nowIso_(), orgId: tm.orgId, teamId: tm.teamId, approvedBy: 'system', approvedAt: nowIso_(), notify: {}, flowId: p[0] };
    }));
    var step = function (names, label) { return { label: label || '승인', mode: 'AND', approvers: names.map(function (n) { return E[n]; }) }; };

    // 1) 출고요청서: 결재선은 자동(부서장 이재명 → 이정호 → 최정우). 이재명 차례
    var s1 = call(E['원현호'], 'submit', {
      formId: 'SHP', title: '앰플치약 공구 샘플 출고 (위켄드홈)',
      data: { category: '공구 샘플', reason: '위켄드홈, 12/5', items: [{ name: '숨결치약 80g', qty: '10', rname: '위켄드홈 담당자', phone: '010-0000-0000', addr: '서울시 강남구 샘플로 1' }, { name: '전동칫솔_민트', qty: '2', rname: '위켄드홈 담당자', phone: '010-0000-0000', addr: '서울시 강남구 샘플로 1' }], note: '오전 배송', method: '택배', shipDate: '2026-12-05', cost: '없음', body: '12월 공구 확정 건' },
      line: [step(['최성민']), step(['이정호']), step(['이재명']), step(['최정우'])]
    });

    // 2) 지출결의서: 이재명 차례, 재무 협조 자동
    var up = call(E['최행순'], 'upload', { name: '세금계산서.txt', mime: 'text/plain', base64: 'U0FNUExF' });
    call(E['최행순'], 'submit', {
      formId: 'EXP', title: "인플루언서 '조란영' 영상 협찬 대금 (330,000원)",
      data: { expType: '인플루언서 - 업체', category: '일반', acct: '지급수수료', payMethod: '계좌이체', payee: '조란영', amount: '330000', payDate: '2026-12-10', evidence: '기타', account: '국민 / 000-00-0000 / 조란영', body: '12월 영상 협찬 1건' },
      files: [up], line: [step(['이재명']), step(['최정우'])]
    });

    // 3) 이재명 지출결의서: 재무 협조 → 최정우 승인 → 완료
    var s3 = call(E['이재명'], 'submit', {
      formId: 'EXP', title: '디자인 특허 연차료 납부 (128,000원)',
      data: { expType: '일반 비용', category: '일반', acct: '지급수수료', payMethod: '계좌이체', payee: '특허청', amount: '128000', payDate: '2026-12-08', evidence: '증빙없음', noEvidenceReason: '특허청 직접 납부(영수증은 납부 후 첨부)', body: '디자인 등록 3년차 연차료' },
      line: [step(['최정우'])]
    });
    call(E['심미연'], 'act', { docId: s3.doc.docId, op: 'approve' });
    call(E['김민주3'], 'act', { docId: s3.doc.docId, op: 'approve', comment: '이체 예정 12/8' });
    call(E['최정우'], 'act', { docId: s3.doc.docId, op: 'approve' });

    // 4) 기안서 반려
    var s4 = call(E['배지영'], 'submit', {
      formId: 'DRF', title: '마케팅팀 업무용 AI 구독 전환 요청',
      data: { category: '기타', amount: '45000', body: '월 구독 전환 요청' },
      line: [step(['최행순']), step(['이재명']), step(['최정우'])]
    });
    call(E['최행순'], 'act', { docId: s4.doc.docId, op: 'reject', comment: '팀 전체 사용 인원 확인 후 다시 올려 주세요' });

    // 5) 임시저장, 6) 내 결재선
    call(E['이재명'], 'save', { formId: 'DRF', title: '전자결재 v0.3 시범 운영 기안', data: { category: '기타', body: '라브 2주 병행 운영' }, line: [step(['최정우'])] });
    call(E['이재명'], 'lineSave', { name: '출고 기본', formId: 'SHP', steps: [step(['이정호']), step(['최정우'])] });
    call(E['이재명'], 'lineSave', { name: '지출 기본', formId: 'EXP', steps: [step(['최정우'])] });

    // 7) 가입 대기자
    call('new.user' + L, 'register', { name: '신규입사자', teamId: 'T3', title: '사원' });
    G.MAIL_OUTBOX.length = 0;
    Db.setCfg('financeMode', finMode || 'OR');
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
