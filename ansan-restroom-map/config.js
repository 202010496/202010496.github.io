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

  /* 지도 기본 중심 좌표 (초기 등록 15곳이 모여 있는 안산 중앙역·고잔역 주변 — 첫 로드 때 등록된 화장실이 한눈에 보이게 함) */
  DEFAULT_CENTER: [37.3155, 126.8335],
  DEFAULT_ZOOM: 14,

  /* 앱 표시 이름 (필요하면 바꿀 수 있습니다) */
  APP_NAME: '화장실 맵'
};
