# 🚻 화장실 맵

전국 상가·공중화장실의 **청결도와 리뷰를 지도 위에서 확인하고 직접 남기는** 정적 웹앱입니다.
빌드 도구 없이 `index.html`을 그대로 열거나 GitHub Pages에 올리면 바로 동작하고, 원하면 Supabase 무료 프로젝트와 연결해 **모든 방문자가 같은 리뷰를 공유**하게 만들 수 있습니다.

- 서비스 주소: <https://202010496.github.io/ansan-restroom-map/> (URL 경로는 안산 전용 시절 그대로 `ansan-restroom-map/`을 유지)
- 지도: **카카오맵 JavaScript SDK** (Kakao Maps JS SDK · 타일·건물명·로고까지 카카오맵 그대로 · `config.js`의 공개 JavaScript 키로 SDK 자동 로드, 실패 시 안내 배너)
- 범위: 전국 — 이름·주소·태그 검색과 장소 검색(카카오 지도 → 실패 시 OpenStreetMap)이 전국을 대상으로 동작하고, 지도를 옮겨 전국 어디든 화장실을 등록할 수 있습니다. (초기 등록 15곳은 경기 안산시에 모여 있습니다)
- 저장: 기본 `localStorage` → `config.js`에 Supabase URL/anon key를 넣으면 자동으로 공유 DB 모드
- 디자인: 모바일 우선 반응형 (데스크톱 = 좌측 목록 패널 + 우측 지도 / 모바일 = 전체 지도 + 하단 드로어)
- 브라우저 `alert` / `confirm` / `prompt` 없이 모달·토스트로만 안내

---

## 1. 폴더 구조

```
ansan-restroom-map/
├── index.html          # 화면 마크업 (Pretendard CDN, 스크립트 로드 · 카카오맵 SDK는 app.js가 동적 로드)
├── styles.css          # 전체 스타일 (모바일 드로어 포함)
├── app.js              # 지도·핀·검색·필터·리뷰·등록 모달 등 앱 로직 (관리자 코드 없음)
├── storage.js          # 저장소 어댑터 (localStorage ↔ Supabase REST, 공개 제출 게이트웨이)
├── config.js           # Supabase URL/anon key, 카카오 장소 검색 프록시 URL, 카카오맵 JavaScript 키(공개), 지도 기본 중심 좌표 (비밀 키 없음)
├── seed-data.js        # 초기 등록 15곳의 실제 좌표·주소 + (별도) 체험용 샘플 리뷰
├── admin.html          # 관리자 전용 페이지 (운영자 전용 링크 · noindex, 메인 페이지와 분리)
├── admin.js            # 관리자 페이지 스크립트 (admin-api 호출 · 로그인 · 신고/화장실/리뷰 관리)
├── admin.css           # 관리자 페이지 레이아웃 (메인 페이지는 불러오지 않음)
├── supabase_schema.sql # 테이블·인덱스·RLS 정책
├── .nojekyll           # GitHub Pages에서 Jekyll 처리 생략
├── preview/            # 검증용 스크린샷
└── README.md
```

---

## 2. 로컬에서 실행하기

정적 사이트라 파일을 직접 열어도 되지만, 아래처럼 간단한 HTTP 서버로 여는 것을 권장합니다. (특히 GPS 위치 기능은 `https` 또는 `localhost`에서만 동작합니다.)

```bash
cd ansan-restroom-map
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000 접속
```

Node를 쓴다면 `npx serve .` 도 됩니다.

---

## 3. GitHub Pages 배포 방법

### 방법 A — 웹에서 업로드 (가장 간단)

1. GitHub에서 새 저장소(Public)를 만듭니다. 예: `ansan-restroom-map`
2. 저장소 화면의 **Add file → Upload files** 로 이 폴더의 모든 파일을 올리고 Commit 합니다.
   (하위 폴더 `preview/`는 올려도 되고 빼도 됩니다. `.nojekyll`도 함께 올려 주세요.)
3. 저장소 **Settings → Pages** → Build and deployment 에서
   - Source: `Deploy from a branch`
   - Branch: `main` / 폴더: `/ (root)` → **Save**
4. 1~2분 뒤 `https://<깃허브아이디>.github.io/ansan-restroom-map/` 에서 열립니다.

### 방법 B — 명령줄

```bash
cd ansan-restroom-map
git init -b main
git add .
git commit -m "안산 화장실 맵 첫 배포"
gh repo create ansan-restroom-map --public --source=. --push
gh api -X POST repos/:owner/ansan-restroom-map/pages -f source[branch]=main -f source[path]=/
# 또는 저장소 Settings → Pages 에서 브랜치를 직접 선택
```

> 저장소 이름을 `ansan-restroom-map`이 아닌 다른 이름으로 해도 됩니다. 그 경우 주소의 경로만 바뀌고, 앱 안의 모든 링크는 상대 경로라 그대로 동작합니다.
> 커스텀 도메인을 붙이려면 Settings → Pages → Custom domain 에서 설정하세요.

---

## 4. Supabase 무료 연동 (실시간 공유 DB 모드) — 3단계

기본 상태에서는 방문자마다 자기 브라우저에만 데이터가 쌓입니다. 아래 3단계만 하면 **모든 방문자가 같은 화장실·리뷰를 공유**합니다.

1. **프로젝트 만들기** — [supabase.com](https://supabase.com) 에서 New project 로 무료 프로젝트를 만듭니다. (Region은 Northeast Asia 중 가까운 곳, 예: `ap-northeast-2`)
2. **스키마 실행** — Dashboard → **SQL Editor** → New query 에 `supabase_schema.sql` 내용 전체를 붙여넣고 **Run**.
   `restrooms`, `reviews` 테이블, 인덱스, RLS 공개 읽기·쓰기 정책이 만들어집니다.
3. **키 입력 후 재배포** — Dashboard → **Settings → API** 에서
   - `Project URL` → `config.js`의 `SUPABASE_URL`
   - `anon` / `publishable` 키 → `config.js`의 `SUPABASE_ANON_KEY`

   ```js
   window.APP_CONFIG = {
     SUPABASE_URL: 'https://xxxxxxxxxxxx.supabase.co',
     SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIs...',
     ...
   };
   ```

   파일을 저장하고 GitHub에 다시 올리면(Commit/Push) 완료입니다. 앱 오른쪽 위 배지가 **"실시간 공유 DB 모드"** 로 바뀝니다.

### Supabase 보안 메모

- 브라우저에 들어가는 건 **anon(publishable) 키뿐**입니다. `service_role`(secret) 키는 절대 `config.js`에 넣지 마세요.
- 모든 테이블에 **RLS를 켜 두어 기본값을 전체 차단**으로 하고, 공개 읽기(SELECT)만 anon 정책으로 허용합니다. **UPDATE·DELETE 정책은 없어서** anon 키로는 수정·삭제가 불가능합니다.
- **새 화장실·리뷰·신고 등록(INSERT)은 Edge Function `public-submit`을 반드시 거칩니다.** anon·authenticated의 테이블 INSERT 정책과 권한은 회수되어 있어 REST로 직접 INSERT 하면 401(permission denied)로 차단됩니다.
- `public.reports`(신고)·`public.rate_limits`(요청 제한 기록)는 RLS + anon/authenticated 정책·권한이 없는 **`service_role` 전용** 테이블입니다. 원본 IP는 저장하지 않고 `sha256(ip + ':' + RATE_LIMIT_SALT)` 해시(`ip_hash`)만 남깁니다.
- 스팸·부적절한 내용은 관리자 전용 페이지(`admin.html` → `admin-api`)에서 삭제·처리하거나 Supabase Dashboard의 Table Editor에서 정리합니다.

### 공개 제출 게이트웨이 · 관리자 API (Supabase Edge Functions `public-submit`, `admin-api`)

- 프로젝트 `vvpbntrgbttkvkkzofmh` · 두 함수 모두 `verify_jwt: false` · CORS 허용: `https://help-wc.vercel.app`, `https://202010496.github.io`, `http://localhost:*`, `http://127.0.0.1:*`
- Secrets(값은 Supabase에만 저장, 저장소·config.js·README에 없음): `HELPWC_ADMIN_KEY`(관리자 비밀번호), `RATE_LIMIT_SALT`(ip_hash용 64자 hex 랜덤 salt)
- **`public-submit`** — `POST { action: 'restroom' | 'review' | 'report', ... }`
  - `restroom`: 시간당 5곳 · 유형 8종·`typeLabel` 20자·좌표(위도 33.0~39.5, 경도 124.0~132.5) 검증 후 저장 → `201` + 생성 행
  - `review`: 시간당 10개 · 존재하는 화장실인지 확인 + 별점 1~5·태그·길이 검증 후 저장 → `201` + 생성 행
  - `report`: 시간당 15건 · `target_type`(restroom/review)·`target_id`·사유 5종·메모 200자 검증 후 저장 → `201`
  - 한도 초과 시 **HTTP 429** + 한국어 안내 메시지 + `retryAfterMinutes`. 24시간 지난 `rate_limits` 행은 가끔 자동 정리합니다.
- **`admin-api`** — `POST` 전용, 관리자 키는 헤더 `x-admin-key`로만 받습니다(쿼리스트링 무시).
  - 브루트포스 방어: 최근 15분 내 같은 `ip_hash`의 `admin_fail`이 10건 이상이면 `429`
  - 키는 상수 시간 비교(SHA-256 다이제스트 비교)로 검증, 실패 시 `admin_fail` 기록 + 지연 후 `401`
  - 성공 시 `{ action }`: `list`(open 신고 + 화장실 + 리뷰) · `delete_restroom`(화장실 + 그 화장실 리뷰 삭제, 관련 open 신고 resolved) · `delete_review`(리뷰 삭제, 관련 open 신고 resolved) · `dismiss_report` · `resolve_report`
- **관리자 전용 페이지** — `https://help-wc.vercel.app/admin.html` (`ansan-restroom-map/admin.html`). `<meta name="robots" content="noindex, nofollow" />`로 검색엔진 노출을 막고, 메인 페이지(`index.html`·`app.js`·`styles.css`·`config.js`·`storage.js`)에는 관리자 진입 버튼·로그인 코드를 두지 않습니다. `admin-api` 호출 URL은 `admin.js`에만 있습니다. 비밀번호는 화면이 열려 있는 동안 JS 메모리에만 보관하고 `localStorage`·`sessionStorage`에 저장하지 않습니다.
- 사본: `scratch/public-submit-index.ts`, `scratch/admin-api-index.ts` (Supabase 대시보드에 배포한 코드와 동일)

### 카카오 장소 검색 프록시 (Supabase Edge Function `kakao-search`)

- 프로젝트: `vvpbntrgbttkvkkzofmh` · 함수: `kakao-search` · 호출 URL: `https://vvpbntrgbttkvkkzofmh.supabase.co/functions/v1/kakao-search`
- **REST API 키는 Supabase Edge Function Secret `KAKAO_REST_API_KEY`에만 저장**합니다. `config.js`·`app.js`·GitHub 저장소·README 어디에도 키를 넣지 않습니다. 프런트엔드는 공개 함수 URL만 호출합니다.
- 함수 설정: `verify_jwt: false` (공개 검색 프록시), `query` 1~60자 · `size` 최대 15, CORS 허용: `https://202010496.github.io` + 로컬(localhost/127.0.0.1 모든 포트).
- 동작: `dapi.kakao.com/v2/local/search/keyword.json`을 호출해 `{ results: [{ name, address, roadAddress, category, categoryGroup, lat, lng, placeUrl, distance }], source: "kakao", meta }` 형태로 돌려줍니다. `x`(경도)·`y`(위도)를 넘기면 먼저 **주변 거리순**을 조회하고(예: 안산에서 `스타벅스` → 안산 지점), 거리순 결과 중 검색어가 이름에 그대로 들어간 곳이 절반 미만이면(예: 안산에서 `강남역`·`제주공항`) **전국 정확도순**으로 대체합니다.
- 앱은 이 함수를 **1순위**로 호출하고, 장애·타임아웃·빈 결과일 때만 기존 OpenStreetMap(Photon·Nominatim)으로 자동 폴백합니다.
- 쿼터: 카카오맵 API는 개발자 계정 기준 첫 번째 활성화 앱에만 무료 쿼터 제공(이 프로젝트의 앱 `화장실 맵`에 적용). 유료 전환·비즈월렛 연결은 하지 않았습니다.

### 지도 — 카카오맵 JavaScript SDK

- 앱 ID `1710990`(`화장실 맵`)의 **JavaScript 키**를 `config.js`의 `KAKAO_JS_KEY`에 둡니다. JavaScript 키는 웹 소스에 그대로 노출되는 **공개 프론트엔드 키**이며, REST API 키·어드민 키·클라이언트 시크릿은 코드·저장소·README 어디에도 넣지 않습니다.
- `app.js`가 `https://dapi.kakao.com/v2/maps/sdk.js?appkey=<KAKAO_JS_KEY>&autoload=false` 스크립트를 동적으로 넣고 `kakao.maps.load(callback)` 후 지도를 만듭니다. SDK 스크립트 로드 실패·초기화 시간 초과(15초)·초기화 예외 시 지도 자리에 `#mapFallback` 안내 배너가 뜨고, 목록·리뷰 기능은 그대로 동작합니다.
- JavaScript SDK 도메인(Kakao Developers → 앱 → 플랫폼 키 → JavaScript 키): `https://help-wc.vercel.app`, `https://202010496.github.io`. 카카오맵 사용 설정 ON(무료 쿼터 제공 앱).
- 구현: `kakao.maps.Map`(지도 왼쪽 위 `+`/`−` 줌 버튼은 `map.setLevel`로 동작) · 화장실 핀은 `kakao.maps.CustomOverlay`(기존 청결도 색상·점수 원형 핀 `.pin`, 선택 시 `zIndex` 상승 + `.pin--selected`) · 내 위치 파란 점 `CustomOverlay` + 정확도 원 `kakao.maps.Circle` · 등록 위치 선택 핀 `CustomOverlay`(포인터 드래그로 이동, `map.getProjection().coordsFromContainerPoint`로 좌표 계산) · 장소 검색 결과는 핀 + 말풍선을 한 `CustomOverlay`로 올리고 `map.jump(좌표, 레벨 2)`로 이동.
- 확대 수준: 기존 Leaflet 줌(숫자가 클수록 가까움)은 카카오맵 레벨(1=가장 가까움 ~ 14)로 `19 - zoom` 변환합니다. 첫 전체 보기는 `map.setBounds(bounds, padding)` 후 최대 레벨 3(= 기존 zoom 16)으로 제한, 화장실 선택 `jump` 레벨 3, 장소 선택 `jump` 레벨 2(= 기존 zoom 17)입니다.
- 첫 로드 시 실시간 공유 DB(`restrooms`)와 초기 등록 15곳을 합친 핀을 한 화면에 맞춰 보여 주며, 필터·검색 때마다 `renderMarkers`가 오버레이를 다시 그립니다.

---

## 5. 기능 정리

| 기능 | 내용 |
| --- | --- |
| 초기 등록 위치 15곳 | 2026-12-25 Kakao Map·Google Maps 검색(`maps places` / `maps geocode`)으로 확인한 실제 위치·주소. **리뷰·평점은 넣지 않아** 전부 회색(미평가)로 시작하고 카드·상세에 `초기 등록` 배지와 안내가 붙습니다. |
| 핀 색상 | 평균 평점 4.0~5.0 초록(쾌적) / 2.5~3.9 노랑(보통) / 1.0~2.4 빨강(주의) / 리뷰 없음 회색(미평가). 핀 안에 평균 점수(없으면 `–`) 표시. |
| 검색 | 장소명·동네·주소·태그(예: `비데`, `카공 추천`)·유형(기타 직접 입력 이름 포함)·출입 방식을 실시간 검색 (공백 무시, AND). 전국이 대상입니다. 검색어를 입력하면 등록된 화장실 아래 **`지도에서 찾은 장소`** 섹션에 카카오 지도(실패 시 OpenStreetMap) 장소 검색 결과도 함께 표시됩니다. |
| 지도에서 찾은 장소 | 검색어 입력 시 450ms 디바운스(Enter는 즉시 검색)로 **카카오 로컬 키워드 검색 프록시(`kakao-search`)**를 먼저 호출하고, 장애·미응답 시에만 OpenStreetMap(Photon·Nominatim)으로 폴백해 **전국** 장소를 최대 10개까지 보여 줍니다. 내 위치(없으면 현재 지도 중심)를 기준으로 가까운 곳을 먼저 보여 주며(일반 명칭 검색은 주변 거리순, `강남역`·`제주공항`처럼 특정 장소 검색은 정확도순), 거리 표시와 결과 선택(카카오맵 `jump` 레벨 2 = zoom 17 · 검색 핀·말풍선 · `여기에 화장실 등록` 시 장소명·주소·동네·유형 미리 채움)은 동일합니다. (같은 검색어+중심 좌표는 메모리 캐시, Nominatim은 1.1초 간격으로 직렬 요청, `countrycodes=kr`, 대한민국 범위 밖 결과 제외) |
| 유형 | `공중화장실`, `공공기관`(시청·주민센터·도서관·보건소 등), `지하철·터미널`, `공원·야외시설`, `백화점·대형마트`, `상가`, `카페·음식점`, `기타 (직접 입력)` 8종 |
| 필터 칩 | `🚨 급똥 긴급`(리뷰 있고 평균 3.5점 이상, 자유 개방·손님 전용을 먼저 정렬), `☕ 카공 추천`, `비데`, `남녀분리`, `휴지 비치`, `비밀번호 없음`, `개방형/공중` |
| 내 위치 | GPS 위치 확인 후 지도에 파란 점 표시, `가까운 순` 정렬·카드 거리 표시, 권한 거부·실패 시 토스트 안내. 첫 화면의 검색창 아래 안내와 이용 안내 모달에서 지도 오른쪽 `◎ 내 위치` 버튼으로 내 주변으로 바로 이동할 수 있음을 안내합니다. |
| 정렬 | 평점 높은 순 / 리뷰 많은 순 / 이름순 / 가까운 순(내 위치 확인 후 활성화) |
| 화장실 추가 | `＋ 화장실 추가` → 지도 클릭으로 위치 지정(핀 드래그 가능) → 장소명·건물/층 메모·유형·출입 방식·동네·주소 입력 후 저장. 유형에서 `기타 (직접 입력)`을 고르면 바로 아래에 유형 이름 입력칸(최대 20자)이 나타나고, 비운 채 저장하면 인라인·토스트 오류를 보여 줍니다. 다른 유형을 고르면 입력칸은 숨고 그 값은 쓰이지 않습니다. 대한민국 범위(위도 33.0~39.5, 경도 124.0~132.5) 밖 좌표는 프런트엔드에서 거부합니다. 시간당 한도 초과(429) 시 서버의 한국어 제한 안내를 인라인·토스트로 보여 줍니다. |
| 방문자 신고 | 모든 화장실 상세 카드(`🚩 이 화장실 신고`)와 각 리뷰 항목(`🚩 신고`)에 작은 신고 버튼. 모달에서 사유 5종(`실제 비밀번호·개인정보 노출`, `폐업·없는 곳`, `광고·도배`, `허위·비방`, `기타`) + 메모(선택, 200자) → `신고 접수`. |
| 관리자 페이지 (전용 링크) | `https://help-wc.vercel.app/admin.html` — 메인 페이지의 이용 안내(`?`) 모달과 그 밖의 어떤 방문자 화면에도 관리자 버튼·경로가 없습니다. 관리자 페이지는 `<meta name="robots" content="noindex, nofollow" />`로 검색엔진 노출을 막고, 비밀번호 입력(JS 메모리에만 보관, localStorage·sessionStorage 저장 안 함)으로 로그인하면 탭 3개(`신고 내역`: 미처리 건수 배지, 사유·대상·메모 + `대상 삭제`/`처리 완료`/`신고 무시` · `화장실 관리`: 검색·목록·삭제 확인, 방문자 등록 화장실만 · `리뷰 관리`: 검색·목록·삭제 확인)가 열립니다. 상단 `← 지도 돌아가기` 링크(`/`) · `새로고침` · `로그아웃`(세션 폐기) 버튼이 있고, 새로고침·탭 닫기 시 비밀번호가 폐기됩니다. |
| 리뷰 작성 | 청결도 별점(1~5), 냄새(쾌적/보통/심함), 체크 태그 7종, 닉네임(기본 익명), 한줄평(200자), 비밀번호 힌트(40자) |
| 비밀번호 힌트 안내 | 입력란 아래 "실제 출입 비밀번호는 절대 적지 마세요. (기재 금지) 기억하기 쉬운 힌트만 남겨 주세요. 이름·전화번호 등 민감한 개인정보도 적지 마세요." 고정 안내 · 입력란 placeholder에도 경고 표시 |
| 접속 시 주의사항 팝업 | 사이트 첫 진입 시 중앙 팝업으로 ① 민감한 개인정보 작성 금지 ② 화장실 비밀번호 기재 금지 ③ 관련 법령·처벌 가능성(개인정보 보호법 제23조·제71조, 정보통신망법 제70조 명예훼손)을 안내합니다. 하단 버튼은 **`하루 동안 보지 않기`**(localStorage `notice_hide_until`에 현재 시각+24시간 저장)와 **`닫기`**(이번 방문만 닫음, 새로고침 시 다시 표시) 2개이며, 우상단 `×`·ESC·배경 클릭도 `닫기`와 동일합니다. 이용 안내(`?`) 모달 하단의 `주의사항 팝업 다시 보기` 버튼으로 다시 열 수 있습니다. |
| 저장 모드 배지 | 오른쪽 위 배지에 `로컬 저장 모드` / `실시간 공유 DB 모드` 표시. 누르면 이용 안내·색상 기준·모드 설명 |
| 체험용 샘플 | 리뷰가 없는 초기 화면에서 핀 색·필터를 미리 볼 수 있는 **체험용 샘플 리뷰**(`seed-data.js`의 `ANSAN_SAMPLE`). 노란 배너와 `체험용 샘플` 배지가 붙고, 메모리에만 표시되며 localStorage·DB에 저장되지 않음 |

### "급똥 긴급" 정의

- 리뷰가 1개 이상 있고 **평균 청결도 3.5점 이상**인 곳만 표시
- 정렬은 `자유 개방 → 손님 전용 → 출입 정보 미확인 → 비밀번호` 순으로 우선하고, 같은 그룹 안에서는 선택한 정렬 기준을 따릅니다.
- 리뷰가 아직 없는 초기 상태에서는 결과가 비어 있으며, 빈 화면에서 `체험용 샘플로 미리보기`를 누르면 동작을 확인할 수 있습니다.

### XSS 방지

모든 사용자 입력(장소명, 메모, 닉네임, 한줄평, 비밀번호 힌트, 태그, 기타 유형 직접 입력값 등)과 외부 장소 검색(카카오 지도·OpenStreetMap) 결과의 장소명·주소도 `textContent`와 DOM API로만 렌더링합니다. `innerHTML`에 사용자 값을 넣는 코드는 없습니다. 지도 핀·말풍선(`CustomOverlay`)도 HTML 문자열이 아니라 `document.createElement`/`textContent`로 만든 DOM 노드를 그대로 넘깁니다.

---

## 6. 초기 등록 15곳(경기 안산)의 출처

`maps places` / `maps geocode` (Kakao Map · Google Maps)로 2026-12-25 조회했고, 좌표는 조회 결과를 그대로 옮겼습니다. 전국 서비스로 확장한 뒤에도 이 15곳은 안산에 그대로 남아 있으며, 첫 화면의 기본 중심과 초기 지도 범위는 이 15곳에 맞춰져 있습니다.

| # | 이름 | 주소 | 위도, 경도 |
| --- | --- | --- | --- |
| 1 | 중앙역 | 경기 안산시 단원구 중앙대로 918 | 37.3159945, 126.8388304 |
| 2 | 안산중앙역 로데오거리 | 경기 안산시 단원구 고잔동 541-1 | 37.3174142, 126.8385882 |
| 3 | 안산종합상가 | 경기 안산시 단원구 중앙대로 907 | 37.3170906, 126.8371847 |
| 4 | 고잔역 | 경기 안산시 단원구 중앙대로 784 | 37.3167693, 126.8235988 |
| 5 | 안산문화광장 | 경기 안산시 단원구 광덕대로 157 | 37.3107505, 126.8298250 |
| 6 | 한대앞역 | 경기 안산시 상록구 충장로 337 | 37.3094295, 126.8540232 |
| 7 | 한대앞역광장 공중화장실 | 경기 안산시 상록구 이동 622-10 | 37.3093854, 126.8526640 |
| 8 | 안산시청 | 경기 안산시 단원구 화랑로 387 | 37.3219086, 126.8308344 |
| 9 | 안산호수공원 | 경기 안산시 상록구 사동 1509 | 37.3004273, 126.8254325 |
| 10 | 롯데백화점 안산점 | 경기 안산시 단원구 고잔1길 12 | 37.3179924, 126.8344985 |
| 11 | NC백화점 고잔점 | 경기 안산시 단원구 광덕대로 194 | 37.3135310, 126.8310157 |
| 12 | 홈플러스 안산고잔점 | 경기 안산시 단원구 광덕대로 175 | 37.3119167, 126.8289421 |
| 13 | 안산버스터미널 공중화장실 | 경기 안산시 상록구 항가울로 410 | 37.3168389, 126.8463578 |
| 14 | 성호공원 공중화장실 | 경기 안산시 상록구 이동 615 | 37.3147878, 126.8591300 |
| 15 | 안산중앙도서관 | 경기 안산시 단원구 안산천남로 14 | 37.3044107, 126.8211777 |

- 출입 방식은 이름이 "공중화장실"인 3곳(7·13·14)만 `자유 개방(open)`으로 두었고, 나머지는 현장 확인 전이라 `출입 정보 미확인(unknown)`입니다.
- 유형(`type`)은 2026-12-25 확대 분류에 맞춰 정리했습니다: 공공기관(`gov`, 안산시청·안산중앙도서관) 2곳, 지하철·터미널(`station`, 중앙역·고잔역·한대앞역·안산버스터미널 공중화장실) 4곳, 공원·야외시설(`park`, 안산호수공원·성호공원 공중화장실) 2곳, 백화점·대형마트(`mall`, 롯데백화점·NC백화점·홈플러스) 3곳, 상가(`retail`, 로데오거리·안산종합상가) 2곳, 공중화장실(`public`, 안산문화광장·한대앞역광장 공중화장실) 2곳.
- 초기 등록 위치에는 실제 리뷰가 없습니다. 리뷰는 방문자가 직접 남긴 것만 표시됩니다.

---

## 7. 데이터 모델 요약

- **restrooms**의 좌표 범위: 위도 `33.0 ~ 39.5`, 경도 `124.0 ~ 132.0` (제주 마라도 33.11°N 포함 전국). 같은 범위를 `storage.js`(로컬 저장 전에도 검증)와 `supabase_schema.sql`의 테이블 CHECK 제약·INSERT 정책에 둡니다.
- **restrooms**: `id`, `name`, `area`, `address`, `memo`, `type(public|gov|station|park|mall|retail|cafe|other)`, `typeLabel(기타 직접 입력 이름 · 최대 20자 · type=other일 때 필수)`, `access(open|password|guest|unknown)`, `lat`, `lng`, `source`, `createdAt`
- **reviews**: `id`, `restroomId`, `rating(1~5)`, `smell(good|ok|bad)`, `tags[]`, `nickname`, `comment`, `passwordHint`, `createdAt`
- localStorage 키: `ansan-restroom-map:v1:restrooms`, `ansan-restroom-map:v1:reviews`
- 초기 시드(`seed-...`)는 앱의 `seed-data.js`에 있으며, 리뷰의 `restroom_id`는 시드 ID도 받을 수 있도록 외래키 없이 인덱스만 둡니다.
- DB에는 `type_label` 컬럼이 있으며(최대 20자, `type='other'`이면 `btrim(type_label)` 1자 이상), `storage.js`가 `typeLabel` ↔ `type_label`을 로컬·Supabase 모드 양쪽에서 변환합니다. 이미 만들어진 DB는 `supabase_schema.sql` 맨 아래 **7) 기존 DB 업데이트** / **8) 기존 DB 업데이트(전국 확장)** SQL을 SQL Editor에서 한 번 실행하면 같은 상태가 됩니다. 8)은 위도 CHECK 제약(`restrooms_lat_check`)과 INSERT 정책의 `lat` 하한을 `34.0 → 33.0`으로 넓히는 마이그레이션입니다.

---

## 8. 검증용 스크린샷 (`preview/`)

실제 로컬 HTTP 서버 + Chromium(Playwright)으로 렌더링·지도 로드·핀 색상·필터·리뷰 작성·화장실 등록·내 위치 흐름을 확인하며 캡처한 이미지입니다. 일부 이미지에는 검증을 위해 입력한 임시 테스트 데이터(예: `테스트 상가 화장실`, `테스터`, `방문자`)가 보일 수 있으며 실제 서비스 데이터가 아닙니다.

> 아래 `preview/` 이미지는 2026-12-25까지의 **Leaflet 지도 시절** 캡처입니다. 2026-12-26 카카오맵 JavaScript SDK 전환 이후의 화면은 `scratch/help-wc-kakao-map/`(로컬 검증 캡처)과 `browser/help-wc-kakao-map-live*.png`(라이브 캡처, `browser/`는 48시간 후 정리)를 참고하세요.

- 데스크톱 (1440×900)
  - `desktop-01-initial.png` — 첫 화면 (초기 등록 15곳 · 전부 미평가 회색 핀)
  - `desktop-02-sample.png` — 체험용 샘플 모드 (초록 6 / 노랑 5 / 빨강 4)
  - `desktop-03-urgent.png` — 🚨 급똥 긴급 필터 (9곳 · 개방 우선 정렬)
  - `desktop-04-detail.png` — 상세 패널 (점수 요약 · 별점 분포 · 태그 집계)
  - `desktop-05-review-modal.png`, `desktop-06-review-filled.png` — 리뷰 작성 모달 (빈 상태 / 작성 완료)
  - `desktop-07-detail-after-review.png` — 리뷰 등록 직후 (평균 4.8 · 핀 4.8)
  - `desktop-08-info-modal.png` — 이용 안내 모달 (색상 기준 · 저장 방식)
  - `desktop-09-add-modal.png` — 새 화장실 등록 모달 (지도에서 위치 선택 후)
  - `desktop-10-added-detail.png` — 새 화장실 등록 완료 상세
  - `desktop-11-reviews.png`, `desktop-12-reviews-real.png` — 리뷰 목록 (샘플 배지 / 실제 리뷰와 비밀번호 힌트)
  - `desktop-13-nationwide-initial.png` — 전국 확장 후 첫 화면 (화장실 맵 · 전국 문구 · 내 위치 안내)
  - `desktop-14-nationwide-search-gangnam.png` — `강남역` 전국 장소 검색 결과 (서울 · 거리순 · 최대 10개)
  - `desktop-15-nationwide-place-selected.png` — `부산역` 장소 선택 → 지도 flyTo · `여기에 화장실 등록` 팝업
  - `desktop-16-info-modal-nationwide.png` — 이용 안내 모달 (전국 문구 · 초기 15곳 안산 명시 · 내 위치 안내)
  - `desktop-17-notice-popup.png` — 접속 시 주의사항 팝업 (민감정보·비밀번호 기재 금지 · 법령 안내 · 하루 동안 보지 않기/닫기)
  - `desktop-18-kakao-search-jeju.png` — 카카오 장소 검색(`제주공항`) 결과 선택 · 지도 이동 · 등록 팝업
- 모바일 (390×844, 2x)
  - `mobile-01-initial.png` — 첫 화면 (지도 + 접힌 하단 드로어)
  - `mobile-02-sample-map.png` — 샘플 모드 지도 (색상 핀)
  - `mobile-03-detail.png` — 핀 탭 → 상세 드로어
  - `mobile-04-review-modal.png` — 리뷰 작성 바텀시트
  - `mobile-05-search.png` — 검색(비데) 결과
  - `mobile-06-info.png` — 이용 안내 바텀시트
  - `mobile-07-location-denied.png` — 위치 권한 거부 시 토스트 안내
  - `mobile-08-nationwide-initial.png` — 전국 확장 후 첫 화면 (접힌 하단 드로어 · 힌트 문구 포함)
  - `mobile-09-nationwide-search-jeju.png` — 모바일 `제주공항` 전국 장소 검색 결과

---

## 9. 라이선스·출처

- 지도 지도타일·건물명·로고: © **Kakao** (카카오맵 JavaScript SDK가 지도 위에 로고·저작권 표시를 자동으로 그립니다. SDK 도메인 제한으로 이 사이트가 아닌 곳에서는 키가 동작하지 않습니다.)
- 지도 라이브러리: Kakao Maps JavaScript SDK (v2/maps/sdk.js · `autoload=false`) — Leaflet·OpenStreetMap 타일은 제거했습니다.
- 폰트: Pretendard (SIL Open Font License 1.1)
- 위치·주소 초기 조회: Kakao Map, Google Maps (2026-12-25 기준)
- 장소 검색: [카카오 로컬 API(키워드로 장소 검색)](https://developers.kakao.com/docs/ko/local/dev-guide#search-by-keyword) (Supabase Edge Function `kakao-search` 프록시 경유) → 장애 시 [Photon](https://photon.komoot.io/) (komoot, ODbL 1.0 데이터 기반) · [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/) (© OpenStreetMap contributors, ODbL). 검색 결과는 실제 매장·개방 정보와 다를 수 있습니다.
- 참고: 라이브 DB(`vvpbntrgbttkvkkzofmh`)에는 초기 시드 15곳이 `seed-...` id로 들어가 있으며, 앱은 로드할 때 `seed-`로 시작하는 행을 목록에서 걸러 `seed-data.js`만 보여 줍니다.
