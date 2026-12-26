/*
 * 화장실 맵 — 설정 파일
 * ---------------------------------------------------------------------------
 * 1) 기본값(빈 문자열)이면 "로컬 저장 모드"로 동작합니다.
 *    - 화장실·리뷰가 이 브라우저의 localStorage에만 저장됩니다. (GitHub Pages 정적 배포만으로 바로 사용 가능)
 *
 * 2) 아래 두 값만 채우면 자동으로 "실시간 공유 DB 모드"(Supabase REST)로 전환됩니다.
 *    - 모든 방문자가 같은 화장실·리뷰를 보고 쓸 수 있습니다.
 *    - Supabase 프로젝트 → Settings → API 에서 Project URL 과 anon(publishable) key 를 복사하세요.
 *    - ⚠️ service_role (secret) 키는 절대 여기에 넣지 마세요. 브라우저에 노출되는 키입니다.
 *    - 자세한 설정 방법은 README.md 및 supabase_schema.sql 참고.
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://vvpbntrgbttkvkkzofmh.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_aG715_seej291DC89fDvBg_e1RSq1_n',

  /* 카카오맵 JavaScript SDK 키 (프런트엔드 공개용 키)
   * · 지도는 카카오맵 JavaScript SDK(v2/maps/sdk.js)로 표시하며, app.js가 이 키로 SDK를 동적으로 불러옵니다.
   * · 이 키는 웹페이지 소스에 그대로 노출되는 공개 키입니다. (Kakao Developers 콘솔 → 앱 → 플랫폼 키 → JavaScript 키)
   * · 이 사이트가 동작하는 도메인(https://help-wc.vercel.app, https://202010496.github.io)만 JavaScript SDK 도메인에 등록되어 있습니다.
   * · REST API 키·네이티브 앱 키·클라이언트 시크릿 같은 비밀 키는 여기에 넣지 않습니다. (장소 검색은 Supabase Edge Function kakao-search 프록시 사용) */
  KAKAO_JS_KEY: 'd85b4bf46d888c9c40be41bb4961669d',

  /* 지도 기본 중심 좌표 (초기 등록 15곳이 모여 있는 안산 중앙역·고잔역 주변 — 첫 로드 때 등록된 화장실이 한눈에 보이게 함) */
  /* DEFAULT_ZOOM은 기존 Leaflet 줌 기준 값이며, 카카오맵 레벨(1=가장 가까움 ~ 14)로는 19 - zoom으로 변환합니다. (14 → 레벨 5) */
  DEFAULT_CENTER: [37.3155, 126.8335],
  DEFAULT_ZOOM: 14,

  /* 앱 표시 이름 (필요하면 바꿀 수 있습니다) */
  APP_NAME: '화장실 맵',

  /* 장소(키워드) 검색 프록시 — Supabase Edge Function (kakao-search)
   * · 카카오 REST API 키는 Supabase Edge Function Secret(KAKAO_REST_API_KEY)에만 저장하며
   *   여기(프런트엔드)에는 비밀 키를 넣지 않습니다. 아래 주소는 공개 호출용 URL입니다.
   * · 비워 두거나 연결에 실패하면 기존 OpenStreetMap(Photon·Nominatim) 검색으로 자동 폴백합니다. */
  KAKAO_SEARCH_URL: 'https://vvpbntrgbttkvkkzofmh.supabase.co/functions/v1/kakao-search',

  /* 공개 제출 게이트웨이 — Supabase Edge Function (public-submit)
   * · 화장실 등록·리뷰 작성·신고의 모든 쓰기(INSERT)는 이 함수를 거칩니다.
   *   (DB 테이블은 anon INSERT 권한이 없어 직접 INSERT 할 수 없습니다.)
   * · 서버가 시간당 한도를 검사하며 초과 시 HTTP 429 + 한국어 안내 메시지를 돌려줍니다.
   * · 공개 호출용 URL 이며 비밀값은 들어 있지 않습니다. */
  PUBLIC_SUBMIT_URL: 'https://vvpbntrgbttkvkkzofmh.supabase.co/functions/v1/public-submit'
};
