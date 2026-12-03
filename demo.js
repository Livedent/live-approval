/**
 * 체험 모드: 실제 서버 코드(engine.js)를 브라우저 메모리에서 돌린다.
 * 로그인 대신 "누구로 들어갈지"를 고르고, 데이터는 이 브라우저(localStorage)에만 저장된다.
 */
(function () {
  'use strict';
  var KEY = 'la_demo_v05'; // 서버 구조가 바뀌면 숫자를 올려 예전 체험 데이터를 버린다
  window.verifyToken_ = function (t) { if (!t) { var e = new Error('로그인이 필요합니다'); e.code = 'auth_required'; throw e; } return { email: t, name: t }; };
  function raw(token, action, data) {
    return JSON.parse(doPost({ postData: { contents: JSON.stringify({ token: token, action: action, data: data || {} }) } }).getContent());
  }
  function save() { try { localStorage.setItem(KEY, GasStub.dump()); } catch (e) { /* 용량 초과 시 저장 생략 */ } }

  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { saved = null; }
  if (saved) { try { GasStub.load(saved); } catch (e) { saved = null; } }
  if (!saved) {
    DemoSeed(function (email, action, data) { var r = raw(email, action, data); if (!r.ok) throw new Error(action + ': ' + r.message); return r.data; });
    save();
  }

  window.MockApi = function (token, action, data) {
    if (action === 'upload' && String(data.base64 || '').length > 1400000) return { ok: false, error: 'too_large', message: '체험 모드에서는 1MB 이하 파일만 올릴 수 있습니다' };
    var r = raw(token, action, data);
    save();
    return r;
  };
  window.DemoReset = function () { try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ } };
})();
