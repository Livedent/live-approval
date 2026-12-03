// 배포할 때 이 파일의 두 값만 채우면 된다. (비어 있거나 주소 뒤에 ?demo=1 을 붙이면 체험 모드)
// 두 값 모두 공개돼도 되는 값이다(비밀번호 아님). 보안은 서버가 로그인 토큰과 회사 도메인을 확인해서 지킨다.
window.APP_CONFIG = {
  // Apps Script 웹 앱 배포 URL (https://script.google.com/macros/s/.../exec)
  API_URL: 'https://script.google.com/macros/s/AKfycby4efIYCcK7lns_hdOafM6U6g53dZUE0mLTQuoAqfra4XYm2__p_mg-pRTKccsV0lgn/exec',
  // Google Cloud OAuth 클라이언트 ID (xxxx.apps.googleusercontent.com)
  CLIENT_ID: '552232827029-r9ommvdens01nmpr6luoo8uac3905mff.apps.googleusercontent.com',
  APP_NAME: '라이브 전자결재'
};
