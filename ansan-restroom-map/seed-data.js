/*
 * 안산 화장실 맵 — 초기 시드 데이터
 * ---------------------------------------------------------------------------
 * · 수록된 15곳은 2026-12-25 `maps places` / `maps geocode`(Kakao Map, Google Maps)로
 *   실제 조회한 위치·주소입니다. 좌표를 추측으로 채운 곳은 없습니다.
 * · 초기 시드에는 실제 이용자 리뷰를 넣지 않았습니다.
 *   (평점·청결도·리뷰 텍스트 없음 → 모두 "미평가(회색 핀)"로 표시)
 * · 출입 방식(access)은 현장 확인 전이므로 확인된 곳만 'open'이고 나머지는 'unknown'입니다.
 * · 화면 체험용 샘플 리뷰는 이 파일 아래쪽 ANSAN_SAMPLE 에 따로 분리해 두었으며,
 *   사용자가 "체험용 샘플" 버튼을 눌렀을 때만 메모리에 표시되고 저장되지 않습니다.
 */
window.ANSAN_SEED = {
  meta: {
    title: '안산 화장실 맵 초기 등록 위치',
    lookedUpAt: '2026-12-25',
    method: 'maps places / maps geocode (Kakao Map · Google Maps)',
    notice: '초기 등록 위치는 지도 검색으로 확인한 위치·주소이며, 청결도와 출입 정보는 아직 확인되지 않았습니다. 아직 리뷰가 없는 곳은 "미평가"로 표시됩니다.'
  },
  restrooms: [
    {
      id: 'seed-jungang-station',
      name: '중앙역',
      area: '고잔동',
      address: '경기 안산시 단원구 중앙대로 918',
      memo: '4호선·수인분당선 환승역',
      type: 'public',
      access: 'unknown',
      lat: 37.31599451967913,
      lng: 126.83883035405907,
      source: 'Kakao Map',
      sourcePlaceId: '21160651',
      sourceUrl: 'http://place.map.kakao.com/21160651',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-jungang-rodeo',
      name: '안산중앙역 로데오거리',
      area: '고잔동',
      address: '경기 안산시 단원구 고잔동 541-1',
      memo: '중앙역 앞 상가·먹자골목 일대',
      type: 'mall',
      access: 'unknown',
      lat: 37.3174142178427,
      lng: 126.838588154247,
      source: 'Kakao Map',
      sourcePlaceId: '18581424',
      sourceUrl: 'http://place.map.kakao.com/18581424',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-ansan-jonghap-sanga',
      name: '안산종합상가',
      area: '고잔동',
      address: '경기 안산시 단원구 중앙대로 907',
      memo: '중앙역 앞 종합상가',
      type: 'mall',
      access: 'unknown',
      lat: 37.3170906,
      lng: 126.8371847,
      source: 'Google Maps (좌표) · Kakao Map (주소)',
      sourcePlaceId: 'ChIJ7cC6YBtvezURJeO5dvmVyjI',
      sourceUrl: 'https://maps.google.com/?cid=3659902545863238437',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-gojan-station',
      name: '고잔역',
      area: '고잔동',
      address: '경기 안산시 단원구 중앙대로 784',
      memo: '4호선·수인분당선 환승역',
      type: 'public',
      access: 'unknown',
      lat: 37.3167693077138,
      lng: 126.82359875532677,
      source: 'Kakao Map',
      sourcePlaceId: '21160832',
      sourceUrl: 'http://place.map.kakao.com/21160832',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-munhwa-gwangjang',
      name: '안산문화광장',
      area: '고잔동',
      address: '경기 안산시 단원구 광덕대로 157',
      memo: '야외 광장',
      type: 'public',
      access: 'unknown',
      lat: 37.31075051113481,
      lng: 126.8298250119347,
      source: 'Kakao Map',
      sourcePlaceId: '13109654',
      sourceUrl: 'http://place.map.kakao.com/13109654',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-handaeap-station',
      name: '한대앞역',
      area: '이동',
      address: '경기 안산시 상록구 충장로 337',
      memo: '4호선·수인분당선 환승역',
      type: 'public',
      access: 'unknown',
      lat: 37.309429480381965,
      lng: 126.85402320176591,
      source: 'Kakao Map',
      sourcePlaceId: '21160500',
      sourceUrl: 'http://place.map.kakao.com/21160500',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-handaeap-plaza-wc',
      name: '한대앞역광장 공중화장실',
      area: '이동',
      address: '경기 안산시 상록구 이동 622-10',
      memo: '한대앞역 광장 (여자 공중화장실 위치 기준)',
      type: 'public',
      access: 'open',
      lat: 37.3093854473894,
      lng: 126.852664005893,
      source: 'Kakao Map',
      sourcePlaceId: '1196449671',
      sourceUrl: 'http://place.map.kakao.com/1196449671',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-ansan-cityhall',
      name: '안산시청',
      area: '고잔동',
      address: '경기 안산시 단원구 화랑로 387',
      memo: '안산시청 청사',
      type: 'public',
      access: 'unknown',
      lat: 37.321908550648324,
      lng: 126.83083443439995,
      source: 'Kakao Map',
      sourcePlaceId: '13324006',
      sourceUrl: 'http://place.map.kakao.com/13324006',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-hosu-park',
      name: '안산호수공원',
      area: '사동',
      address: '경기 안산시 상록구 사동 1509',
      memo: '도심 공원',
      type: 'public',
      access: 'unknown',
      lat: 37.3004272659064,
      lng: 126.825432545637,
      source: 'Kakao Map',
      sourcePlaceId: '11100914',
      sourceUrl: 'http://place.map.kakao.com/11100914',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-lotte-ansan',
      name: '롯데백화점 안산점',
      area: '고잔동',
      address: '경기 안산시 단원구 고잔1길 12',
      memo: '백화점 매장',
      type: 'retail',
      access: 'unknown',
      lat: 37.3179924380679,
      lng: 126.834498457254,
      source: 'Kakao Map',
      sourcePlaceId: '8001335',
      sourceUrl: 'http://place.map.kakao.com/8001335',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-nc-gojan',
      name: 'NC백화점 고잔점',
      area: '고잔동',
      address: '경기 안산시 단원구 광덕대로 194',
      memo: '백화점 매장',
      type: 'retail',
      access: 'unknown',
      lat: 37.313531005445604,
      lng: 126.83101565401645,
      source: 'Kakao Map',
      sourcePlaceId: '7922980',
      sourceUrl: 'http://place.map.kakao.com/7922980',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-homeplus-gojan',
      name: '홈플러스 안산고잔점',
      area: '고잔동',
      address: '경기 안산시 단원구 광덕대로 175',
      memo: '대형마트 매장',
      type: 'retail',
      access: 'unknown',
      lat: 37.3119167,
      lng: 126.8289421,
      source: 'Google Maps',
      sourcePlaceId: 'ChIJkQA_6_5uezURm_w-jgnGqcU',
      sourceUrl: 'https://maps.google.com/?cid=14243133040879402139',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-bus-terminal-wc',
      name: '안산버스터미널 공중화장실',
      area: '상록구',
      address: '경기 안산시 상록구 항가울로 410',
      memo: '안산버스터미널',
      type: 'public',
      access: 'open',
      lat: 37.3168388892027,
      lng: 126.846357792655,
      source: 'Kakao Map',
      sourcePlaceId: '422491220',
      sourceUrl: 'http://place.map.kakao.com/422491220',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-seongho-park-wc',
      name: '성호공원 공중화장실',
      area: '이동',
      address: '경기 안산시 상록구 이동 615',
      memo: '성호공원 내',
      type: 'public',
      access: 'open',
      lat: 37.3147878119452,
      lng: 126.859129969766,
      source: 'Kakao Map',
      sourcePlaceId: '804876081',
      sourceUrl: 'http://place.map.kakao.com/804876081',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    },
    {
      id: 'seed-jungang-library',
      name: '안산중앙도서관',
      area: '고잔동',
      address: '경기 안산시 단원구 안산천남로 14',
      memo: '공공도서관',
      type: 'public',
      access: 'unknown',
      lat: 37.3044106972419,
      lng: 126.821177699506,
      source: 'Kakao Map',
      sourcePlaceId: '7990747',
      sourceUrl: 'http://place.map.kakao.com/7990747',
      createdAt: '2026-12-25T00:00:00+09:00',
      isSeed: true
    }
  ]
};

/*
 * 체험용 샘플 리뷰 (실제 이용자 리뷰가 아님)
 * ---------------------------------------------------------------------------
 * 화면의 핀 색상·필터·정렬이 어떻게 보이는지 미리 확인해 보는 용도입니다.
 * 사용자가 "체험용 샘플 보기"를 눌렀을 때만 메모리에서만 합쳐져 표시되며
 * localStorage·공유 DB에는 절대 저장되지 않습니다. 화면 곳곳에 "체험용 샘플" 배지가 붙습니다.
 * smell: good(쾌적) | ok(보통) | bad(심함)
 * tags: separate, bidet, tissue, dryer, study, hotwater, accessible
 */
window.ANSAN_SAMPLE = {
  notice: '체험용 샘플 리뷰입니다. 실제 이용자 리뷰가 아니며 저장되지 않습니다.',
  reviews: [
    // 롯데백화점 안산점 — 4.7 (3)
    { id: 'sample-lotte-1', restroomId: 'seed-lotte-ansan', rating: 5, smell: 'good', tags: ['bidet', 'separate', 'tissue', 'dryer', 'hotwater'], nickname: '샘플 이용자 A', comment: '매장 안이라 관리가 잘 되어 있고 냄새가 전혀 없어요. 비데도 있어요.', passwordHint: '', createdAt: '2026-12-20T14:20:00+09:00', isSample: true },
    { id: 'sample-lotte-2', restroomId: 'seed-lotte-ansan', rating: 4, smell: 'good', tags: ['bidet', 'separate', 'tissue'], nickname: '샘플 이용자 B', comment: '깨끗하고 넓어요. 주말에는 사람이 좀 많습니다.', passwordHint: '', createdAt: '2026-12-19T11:05:00+09:00', isSample: true },
    { id: 'sample-lotte-3', restroomId: 'seed-lotte-ansan', rating: 5, smell: 'good', tags: ['separate', 'tissue', 'dryer', 'accessible'], nickname: '샘플 이용자 C', comment: '장애인 화장실도 따로 있어요. 휴지와 종이타월 모두 넉넉했어요.', passwordHint: '', createdAt: '2026-12-17T18:40:00+09:00', isSample: true },

    // NC백화점 고잔점 — 4.5 (2)
    { id: 'sample-nc-1', restroomId: 'seed-nc-gojan', rating: 4, smell: 'good', tags: ['bidet', 'separate', 'tissue'], nickname: '샘플 이용자 D', comment: '층마다 화장실이 있어 찾기 편해요. 상태는 깨끗한 편이에요.', passwordHint: '', createdAt: '2026-12-18T13:10:00+09:00', isSample: true },
    { id: 'sample-nc-2', restroomId: 'seed-nc-gojan', rating: 5, smell: 'good', tags: ['separate', 'tissue', 'accessible', 'hotwater'], nickname: '샘플 이용자 E', comment: '온수도 나오고 정돈이 잘 되어 있어요.', passwordHint: '', createdAt: '2026-12-16T16:30:00+09:00', isSample: true },

    // 안산중앙도서관 — 4.5 (2)
    { id: 'sample-lib-1', restroomId: 'seed-jungang-library', rating: 5, smell: 'good', tags: ['study', 'separate', 'tissue', 'hotwater'], nickname: '샘플 이용자 F', comment: '조용하고 깨끗해요. 카공하다 잠깐 들르기 좋아요.', passwordHint: '', createdAt: '2026-12-21T15:00:00+09:00', isSample: true },
    { id: 'sample-lib-2', restroomId: 'seed-jungang-library', rating: 4, smell: 'good', tags: ['study', 'separate', 'tissue'], nickname: '샘플 이용자 G', comment: '시설은 오래됐지만 관리가 잘 되어 있어요.', passwordHint: '', createdAt: '2026-12-15T10:25:00+09:00', isSample: true },

    // 안산시청 — 4.5 (2)
    { id: 'sample-city-1', restroomId: 'seed-ansan-cityhall', rating: 5, smell: 'good', tags: ['bidet', 'separate', 'tissue', 'accessible', 'hotwater'], nickname: '샘플 이용자 H', comment: '민원 보러 갔다가 이용했어요. 아주 깨끗합니다.', passwordHint: '', createdAt: '2026-12-19T09:50:00+09:00', isSample: true },
    { id: 'sample-city-2', restroomId: 'seed-ansan-cityhall', rating: 4, smell: 'good', tags: ['separate', 'tissue'], nickname: '샘플 이용자 I', comment: '평일 낮에는 한산하고 깔끔해요.', passwordHint: '', createdAt: '2026-12-14T14:10:00+09:00', isSample: true },

    // 성호공원 공중화장실 — 4.5 (2)
    { id: 'sample-seongho-1', restroomId: 'seed-seongho-park-wc', rating: 4, smell: 'good', tags: ['separate', 'tissue'], nickname: '샘플 이용자 J', comment: '공원 화장실치고 꽤 깨끗해요. 휴지도 있어요.', passwordHint: '', createdAt: '2026-12-18T08:30:00+09:00', isSample: true },
    { id: 'sample-seongho-2', restroomId: 'seed-seongho-park-wc', rating: 5, smell: 'good', tags: ['separate', 'tissue', 'accessible'], nickname: '샘플 이용자 K', comment: '산책하다 들렀는데 냄새도 안 나고 좋았어요.', passwordHint: '', createdAt: '2026-12-13T17:45:00+09:00', isSample: true },

    // 안산호수공원 — 3.5 (2)
    { id: 'sample-hosu-1', restroomId: 'seed-hosu-park', rating: 4, smell: 'ok', tags: ['separate', 'tissue', 'accessible'], nickname: '샘플 이용자 L', comment: '사람이 많을 때는 조금 지저분할 수 있어요.', passwordHint: '', createdAt: '2026-12-17T12:00:00+09:00', isSample: true },
    { id: 'sample-hosu-2', restroomId: 'seed-hosu-park', rating: 3, smell: 'ok', tags: ['separate'], nickname: '샘플 이용자 M', comment: '그럭저럭 쓸 만해요.', passwordHint: '', createdAt: '2026-12-12T16:20:00+09:00', isSample: true },

    // 고잔역 — 4.0 (1)
    { id: 'sample-gojan-1', restroomId: 'seed-gojan-station', rating: 4, smell: 'ok', tags: ['separate', 'tissue', 'bidet'], nickname: '샘플 이용자 N', comment: '역 화장실 중에서는 상태가 괜찮은 편이에요.', passwordHint: '', createdAt: '2026-12-16T08:15:00+09:00', isSample: true },

    // 홈플러스 안산고잔점 — 3.5 (2)
    { id: 'sample-homeplus-1', restroomId: 'seed-homeplus-gojan', rating: 4, smell: 'good', tags: ['separate', 'tissue', 'bidet'], nickname: '샘플 이용자 O', comment: '매장 안 화장실이라 깔끔해요.', passwordHint: '', createdAt: '2026-12-18T19:05:00+09:00', isSample: true },
    { id: 'sample-homeplus-2', restroomId: 'seed-homeplus-gojan', rating: 3, smell: 'ok', tags: ['separate', 'tissue'], nickname: '샘플 이용자 P', comment: '장 보러 온 김에 이용했어요. 무난해요.', passwordHint: '', createdAt: '2026-12-11T15:35:00+09:00', isSample: true },

    // 한대앞역 — 3.0 (1)
    { id: 'sample-handaeap-1', restroomId: 'seed-handaeap-station', rating: 3, smell: 'ok', tags: ['separate', 'tissue'], nickname: '샘플 이용자 Q', comment: '사람이 많아서 그런지 조금 아쉬워요.', passwordHint: '', createdAt: '2026-12-15T09:10:00+09:00', isSample: true },

    // 중앙역 — 3.5 (2)
    { id: 'sample-jungang-1', restroomId: 'seed-jungang-station', rating: 3, smell: 'ok', tags: ['separate'], nickname: '샘플 이용자 R', comment: '환승하다 들렀어요. 그냥 무난합니다.', passwordHint: '', createdAt: '2026-12-19T08:45:00+09:00', isSample: true },
    { id: 'sample-jungang-2', restroomId: 'seed-jungang-station', rating: 4, smell: 'ok', tags: ['separate', 'tissue'], nickname: '샘플 이용자 S', comment: '생각보다 깨끗했어요.', passwordHint: '', createdAt: '2026-12-13T12:30:00+09:00', isSample: true },

    // 한대앞역광장 공중화장실 — 2.5 (2)
    { id: 'sample-handaeap-plaza-1', restroomId: 'seed-handaeap-plaza-wc', rating: 2, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 T', comment: '냄새가 좀 나요. 급할 때만 이용하게 될 것 같아요.', passwordHint: '', createdAt: '2026-12-16T20:30:00+09:00', isSample: true },
    { id: 'sample-handaeap-plaza-2', restroomId: 'seed-handaeap-plaza-wc', rating: 3, smell: 'ok', tags: ['separate'], nickname: '샘플 이용자 U', comment: '휴지는 비치되어 있지 않았어요.', passwordHint: '', createdAt: '2026-12-10T11:00:00+09:00', isSample: true },

    // 안산문화광장 — 2.0 (2)
    { id: 'sample-munhwa-1', restroomId: 'seed-munhwa-gwangjang', rating: 2, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 V', comment: '행사가 끝난 뒤에는 관리가 잘 안 되는 느낌이에요.', passwordHint: '', createdAt: '2026-12-14T21:10:00+09:00', isSample: true },
    { id: 'sample-munhwa-2', restroomId: 'seed-munhwa-gwangjang', rating: 2, smell: 'ok', tags: ['separate'], nickname: '샘플 이용자 W', comment: '급할 때 쓰기엔 괜찮지만 청결하진 않아요.', passwordHint: '', createdAt: '2026-12-09T13:25:00+09:00', isSample: true },

    // 안산버스터미널 공중화장실 — 1.5 (2)
    { id: 'sample-bus-1', restroomId: 'seed-bus-terminal-wc', rating: 2, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 X', comment: '냄새가 심해요. 청소가 자주 안 되는 것 같아요.', passwordHint: '', createdAt: '2026-12-17T18:00:00+09:00', isSample: true },
    { id: 'sample-bus-2', restroomId: 'seed-bus-terminal-wc', rating: 1, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 Y', comment: '바닥이 젖어 있어서 불편했어요.', passwordHint: '', createdAt: '2026-12-11T07:40:00+09:00', isSample: true },

    // 안산중앙역 로데오거리 — 2.0 (2)
    { id: 'sample-rodeo-1', restroomId: 'seed-jungang-rodeo', rating: 2, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 Z', comment: '상가 화장실이라 관리가 잘 안 되는 곳이 많아요.', passwordHint: '', createdAt: '2026-12-15T22:10:00+09:00', isSample: true },
    { id: 'sample-rodeo-2', restroomId: 'seed-jungang-rodeo', rating: 2, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 A2', comment: '냄새가 심했어요. 깨끗한 곳을 찾기 어렵네요.', passwordHint: '', createdAt: '2026-12-08T19:30:00+09:00', isSample: true },

    // 안산종합상가 — 1.0 (1)
    { id: 'sample-sanga-1', restroomId: 'seed-ansan-jonghap-sanga', rating: 1, smell: 'bad', tags: ['separate'], nickname: '샘플 이용자 B2', comment: '정말 급할 때 아니면 비추천해요.', passwordHint: '', createdAt: '2026-12-12T17:50:00+09:00', isSample: true }
  ]
};
