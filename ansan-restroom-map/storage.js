/*
 * 화장실 맵 — 저장소 어댑터 (storage.js)
 * ---------------------------------------------------------------------------
 * config.js 의 SUPABASE_URL / SUPABASE_ANON_KEY 가 비어 있으면
 *   → mode: 'local'    : localStorage 에 저장 (이 브라우저에서만 보임)
 * 두 값이 모두 채워져 있으면
 *   → mode: 'supabase' : Supabase REST API(/rest/v1)에 저장 (모든 방문자 공유)
 *
 * 두 모드 모두 아래 비동기 함수들을 같은 모양으로 제공합니다.
 *   getRestrooms()  → 사용자가 등록한 화장실 배열
 *   getReviews()    → 전체 리뷰 배열
 *   addRestroom()   → 새 화장실 저장 후 저장된 레코드 반환
 *   addReview()     → 새 리뷰 저장 후 저장된 레코드 반환
 *   submitReport()  → 화장실·리뷰 신고 접수
 *   adminRequest()  → 관리자 API 호출 (관리자 키는 그때그때 인자로 받아 메모리에서만 씁니다)
 *
 * · 목록 조회(GET)는 기존처럼 Supabase REST 를 씁니다.
 * · 쓰기(등록·리뷰·신고)는 config.js 의 PUBLIC_SUBMIT_URL(Edge Function public-submit)로만 보냅니다.
 *   (DB의 anon INSERT 권한은 회수되어 있어 직접 INSERT 는 차단됩니다. 시간당 제한도 서버가 검사합니다.)
 * (초기 시드 15곳은 seed-data.js 에 있으며 DB에는 들어가지 않습니다.)
 */
(function () {
  'use strict';

  var cfg = window.APP_CONFIG || {};
  var LOCAL_KEYS = {
    restrooms: 'ansan-restroom-map:v1:restrooms',
    reviews: 'ansan-restroom-map:v1:reviews',
    reports: 'ansan-restroom-map:v1:reports'
  };
  var REQUEST_TIMEOUT_MS = 12000;
  var MAX_REVIEWS_FETCH = 5000;
  var MAX_RESTROOMS_FETCH = 2000;
  /* 전국(제주 마라도 33.11°N ~ 강원 고성 38.6°N, 신안 125.1°E ~ 독도 130.9°E) 등록 범위 — supabase_schema.sql CHECK 제약과 같습니다. */
  var KR_LAT_MIN = 33.0;
  var KR_LAT_MAX = 39.5;
  var KR_LNG_MIN = 124.0;
  var KR_LNG_MAX = 132.5;

  /* 신고 사유 5종 — supabase reports.reason CHECK 제약과 같습니다. */
  var REPORT_REASONS = ['privacy_password', 'closed', 'spam', 'defamation', 'other'];

  function isInKorea(lat, lng) {
    return lat >= KR_LAT_MIN && lat <= KR_LAT_MAX && lng >= KR_LNG_MIN && lng <= KR_LNG_MAX;
  }

  function isValidHttpUrl(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch (e) {
      return false;
    }
  }

  var SUPABASE_URL = typeof cfg.SUPABASE_URL === 'string' ? cfg.SUPABASE_URL.trim().replace(/\/+$/, '') : '';
  var SUPABASE_ANON_KEY = typeof cfg.SUPABASE_ANON_KEY === 'string' ? cfg.SUPABASE_ANON_KEY.trim() : '';
  var PUBLIC_SUBMIT_URL = typeof cfg.PUBLIC_SUBMIT_URL === 'string' ? cfg.PUBLIC_SUBMIT_URL.trim() : '';
  var ADMIN_API_URL = typeof cfg.ADMIN_API_URL === 'string' ? cfg.ADMIN_API_URL.trim() : '';
  var MODE = (isValidHttpUrl(SUPABASE_URL) && SUPABASE_ANON_KEY) ? 'supabase' : 'local';

  function makeError(message, extra) {
    var err = new Error(message);
    if (extra) {
      Object.keys(extra).forEach(function (k) { err[k] = extra[k]; });
    }
    return err;
  }

  /* 공개 제출(public-submit)·관리자 API(admin-api) 공통 POST 요청.
   * · 2xx → JSON 데이터 반환
   * · 실패 → 서버가 보낸 한국어 message 를 err.message 로, err.status / err.retryAfterMinutes 를 붙여 throw */
  function postJson(url, payload, extraHeaders) {
    if (!url) {
      return Promise.reject(makeError('등록 서버 주소가 설정되지 않았어요.'));
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    }
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    if (extraHeaders) {
      Object.keys(extraHeaders).forEach(function (k) { headers[k] = extraHeaders[k]; });
    }
    return fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var msg = (data && typeof data.message === 'string' && data.message)
            ? data.message
            : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
          var err = makeError(msg, {
            code: (data && data.error) || ('http_' + res.status),
            status: res.status
          });
          if (res.status === 429) {
            err.rateLimited = true;
            if (data && typeof data.retryAfterMinutes === 'number') {
              err.retryAfterMinutes = data.retryAfterMinutes;
            }
          }
          throw err;
        }
        return data;
      });
    }).catch(function (err) {
      if (err && (err.status || err.rateLimited)) throw err; // 서버가 보낸 안내 메시지는 그대로 전달
      if (err && err.name === 'AbortError') {
        throw makeError('요청 시간이 초과됐어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.', { code: 'timeout' });
      }
      throw makeError('서버에 연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.', { code: 'network_error' });
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      return data;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function submitToServer(payload) {
    return postJson(PUBLIC_SUBMIT_URL, payload);
  }

  /* ------------------------------------------------------------------ */
  /* 공통 유틸                                                            */
  /* ------------------------------------------------------------------ */

  function newId(prefix) {
    var time = Date.now().toString(36);
    var rand = Math.random().toString(36).slice(2, 8);
    return prefix + '-' + time + '-' + rand;
  }

  function toNumberOrNull(value) {
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function cleanString(value, maxLength) {
    if (typeof value !== 'string') return '';
    var s = value.replace(/\u0000/g, '').trim();
    return typeof maxLength === 'number' ? s.slice(0, maxLength) : s;
  }

  function cleanRestroom(record) {
    if (!record || typeof record !== 'object') return null;
    var lat = toNumberOrNull(record.lat);
    var lng = toNumberOrNull(record.lng);
    if (typeof record.id !== 'string' || !record.id) return null;
    if (typeof record.name !== 'string' || !record.name.trim()) return null;
    if (lat === null || lng === null) return null;
    if (!isInKorea(lat, lng)) return null;
    var type = cleanString(record.type, 20) || 'public';
    /* 직접 입력 유형 이름(typeLabel)은 type이 'other'일 때만 유지합니다. */
    var rawLabel = record.typeLabel !== undefined ? record.typeLabel : record.type_label;
    var typeLabel = type === 'other' ? cleanString(rawLabel, 20) : '';
    return {
      id: record.id,
      name: cleanString(record.name, 60),
      area: cleanString(record.area, 30),
      address: cleanString(record.address, 120),
      memo: cleanString(record.memo, 80),
      type: type,
      typeLabel: typeLabel,
      access: cleanString(record.access, 20) || 'unknown',
      lat: lat,
      lng: lng,
      source: cleanString(record.source, 30) || 'user',
      sourcePlaceId: cleanString(record.sourcePlaceId, 80),
      sourceUrl: cleanString(record.sourceUrl, 300),
      createdAt: record.createdAt || record.created_at || new Date().toISOString()
    };
  }

  function cleanReview(record) {
    if (!record || typeof record !== 'object') return null;
    var rating = toNumberOrNull(record.rating);
    if (typeof record.id !== 'string' || !record.id) return null;
    if (typeof record.restroomId !== 'string' || !record.restroomId) return null;
    if (rating === null || rating < 1 || rating > 5) return null;
    var tags = Array.isArray(record.tags) ? record.tags.filter(function (t) { return typeof t === 'string'; }).slice(0, 10) : [];
    return {
      id: record.id,
      restroomId: record.restroomId,
      rating: Math.round(rating),
      smell: cleanString(record.smell, 10) || 'ok',
      tags: tags,
      nickname: cleanString(record.nickname, 20) || '익명',
      comment: cleanString(record.comment, 200),
      passwordHint: cleanString(record.passwordHint, 40),
      createdAt: record.createdAt || record.created_at || new Date().toISOString()
    };
  }

  /* ------------------------------------------------------------------ */
  /* 로컬 저장소 모드                                                     */
  /* ------------------------------------------------------------------ */

  function readLocalArray(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocalArray(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      var err = new Error('브라우저 저장 공간에 저장하지 못했어요. 저장 공간이 가득 찼거나 시크릿 모드일 수 있어요.');
      err.code = 'storage_write_failed';
      throw err;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Supabase REST 모드                                                   */
  /* ------------------------------------------------------------------ */

  function supabaseHeaders(extra) {
    var headers = {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Accept': 'application/json'
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { headers[k] = extra[k]; });
    }
    return headers;
  }

  function supabaseRequest(path, options) {
    var opts = options || {};
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    }
    var fetchOptions = {
      method: opts.method || 'GET',
      headers: supabaseHeaders(opts.headers),
      signal: controller ? controller.signal : undefined
    };
    if (opts.body !== undefined) {
      fetchOptions.body = JSON.stringify(opts.body);
    }

    return fetch(SUPABASE_URL + '/rest/v1/' + path, fetchOptions)
      .then(function (res) {
        return res.text().then(function (text) {
          if (!res.ok) {
            var detail = '';
            try {
              var parsed = JSON.parse(text);
              detail = parsed.message || parsed.hint || parsed.error_description || parsed.error || '';
            } catch (e) { /* 본문이 JSON이 아닌 경우 무시 */ }
            throw new Error('공유 DB 요청에 실패했어요.' + (detail ? ' (' + detail + ')' : '') + ' Supabase 설정과 네트워크를 확인해 주세요.');
          }
          if (!text) return null;
          try { return JSON.parse(text); } catch (e) { return null; }
        });
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') {
          throw new Error('공유 DB 응답이 없어요. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
        }
        if (err && typeof err.message === 'string' && err.message.indexOf('공유 DB 요청에 실패했어요') === 0) {
          throw err;
        }
        throw new Error('공유 DB에 연결하지 못했어요. 인터넷 연결과 Supabase 설정을 확인해 주세요.');
      })
      .then(function (data) {
        if (timer) clearTimeout(timer);
        return data;
      }, function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  function rowToRestroom(row) {
    if (!row) return null;
    return cleanRestroom({
      id: row.id,
      name: row.name,
      area: row.area,
      address: row.address,
      memo: row.memo,
      type: row.type,
      typeLabel: row.type_label,
      access: row.access,
      lat: row.lat,
      lng: row.lng,
      source: row.source,
      sourcePlaceId: row.source_place_id,
      sourceUrl: row.source_url,
      createdAt: row.created_at
    });
  }

  function restroomToRow(record) {
    return {
      id: record.id,
      name: record.name,
      area: record.area,
      address: record.address,
      memo: record.memo,
      type: record.type,
      type_label: record.typeLabel || '',
      access: record.access,
      lat: record.lat,
      lng: record.lng,
      source: 'user',
      source_place_id: '',
      source_url: '',
      created_at: record.createdAt
    };
  }

  function rowToReview(row) {
    if (!row) return null;
    return cleanReview({
      id: row.id,
      restroomId: row.restroom_id,
      rating: row.rating,
      smell: row.smell,
      tags: row.tags,
      nickname: row.nickname,
      comment: row.comment,
      passwordHint: row.password_hint,
      createdAt: row.created_at
    });
  }

  function reviewToRow(record) {
    return {
      id: record.id,
      restroom_id: record.restroomId,
      rating: record.rating,
      smell: record.smell,
      tags: record.tags,
      nickname: record.nickname,
      comment: record.comment,
      password_hint: record.passwordHint,
      created_at: record.createdAt
    };
  }

  /* ------------------------------------------------------------------ */
  /* 공개 API                                                             */
  /* ------------------------------------------------------------------ */

  function getRestrooms() {
    if (MODE === 'supabase') {
      return supabaseRequest('restrooms?select=*&order=created_at.asc&limit=' + MAX_RESTROOMS_FETCH)
        .then(function (rows) {
          return (Array.isArray(rows) ? rows : []).map(rowToRestroom).filter(Boolean);
        });
    }
    return Promise.resolve(
      readLocalArray(LOCAL_KEYS.restrooms).map(cleanRestroom).filter(Boolean)
    );
  }

  function getReviews() {
    if (MODE === 'supabase') {
      return supabaseRequest('reviews?select=*&order=created_at.asc&limit=' + MAX_REVIEWS_FETCH)
        .then(function (rows) {
          return (Array.isArray(rows) ? rows : []).map(rowToReview).filter(Boolean);
        });
    }
    return Promise.resolve(
      readLocalArray(LOCAL_KEYS.reviews).map(cleanReview).filter(Boolean)
    );
  }

  function addRestroom(input) {
    var src = input || {};
    var lat = toNumberOrNull(src.lat);
    var lng = toNumberOrNull(src.lng);
    var record = cleanRestroom({
      id: newId('r'),
      name: src.name,
      area: src.area,
      address: src.address,
      memo: src.memo,
      type: src.type,
      typeLabel: src.typeLabel,
      access: src.access,
      lat: lat,
      lng: lng,
      source: 'user',
      createdAt: new Date().toISOString()
    });
    if (lat === null || lng === null || !isInKorea(lat, lng)) {
      return Promise.reject(new Error('대한민국 범위(위도 33.0~39.5, 경도 124.0~132.5)의 위치만 등록할 수 있어요.'));
    }
    if (!record) {
      return Promise.reject(new Error('화장실 이름과 위치 좌표를 확인해 주세요.'));
    }

    if (MODE === 'supabase') {
      /* 직접 INSERT 금지 — public-submit Edge Function 이 검증·시간당 제한·저장을 합니다. */
      return submitToServer({
        action: 'restroom',
        name: record.name,
        area: record.area,
        address: record.address,
        memo: record.memo,
        type: record.type,
        typeLabel: record.typeLabel,
        access: record.access,
        lat: record.lat,
        lng: record.lng
      }).then(function (row) {
        var saved = row ? rowToRestroom(row) : null;
        return saved || record;
      });
    }

    var list = readLocalArray(LOCAL_KEYS.restrooms).map(cleanRestroom).filter(Boolean);
    list.push(record);
    writeLocalArray(LOCAL_KEYS.restrooms, list);
    return Promise.resolve(record);
  }

  function addReview(input) {
    var src = input || {};
    var rating = toNumberOrNull(src.rating);
    var record = cleanReview({
      id: newId('v'),
      restroomId: src.restroomId,
      rating: rating,
      smell: src.smell,
      tags: Array.isArray(src.tags) ? src.tags : [],
      nickname: src.nickname,
      comment: src.comment,
      passwordHint: src.passwordHint,
      createdAt: new Date().toISOString()
    });
    if (!record) {
      return Promise.reject(new Error('청결도 별점(1~5점)과 대상 화장실을 확인해 주세요.'));
    }

    if (MODE === 'supabase') {
      /* 직접 INSERT 금지 — public-submit Edge Function 이 검증·시간당 제한·저장을 합니다. */
      return submitToServer({
        action: 'review',
        restroomId: record.restroomId,
        rating: record.rating,
        smell: record.smell,
        tags: record.tags,
        nickname: record.nickname,
        comment: record.comment,
        passwordHint: record.passwordHint
      }).then(function (row) {
        var saved = row ? rowToReview(row) : null;
        return saved || record;
      });
    }

    var list = readLocalArray(LOCAL_KEYS.reviews).map(cleanReview).filter(Boolean);
    list.push(record);
    writeLocalArray(LOCAL_KEYS.reviews, list);
    return Promise.resolve(record);
  }

  /* 화장실·리뷰 신고 접수 — public-submit Edge Function 으로 보냅니다. */
  function submitReport(input) {
    var src = input || {};
    var targetType = (src.targetType === 'restroom' || src.targetType === 'review') ? src.targetType : '';
    var targetId = cleanString(src.targetId, 80);
    var reason = REPORT_REASONS.indexOf(src.reason) !== -1 ? src.reason : '';
    var note = cleanString(src.note, 200);
    if (!targetType || !targetId) {
      return Promise.reject(makeError('신고 대상을 찾을 수 없어요.', { code: 'invalid_input' }));
    }
    if (!reason) {
      return Promise.reject(makeError('신고 사유를 선택해 주세요.', { code: 'invalid_input' }));
    }

    if (MODE === 'supabase') {
      return submitToServer({
        action: 'report',
        targetType: targetType,
        targetId: targetId,
        reason: reason,
        note: note
      }).then(function (data) {
        return { ok: true, id: (data && data.id) || '' };
      });
    }

    /* 로컬 모드: 이 브라우저에만 보관합니다. */
    var list = readLocalArray(LOCAL_KEYS.reports);
    var rec = {
      id: newId('rp'),
      targetType: targetType,
      targetId: targetId,
      reason: reason,
      note: note,
      status: 'open',
      createdAt: new Date().toISOString()
    };
    list.push(rec);
    writeLocalArray(LOCAL_KEYS.reports, list);
    return Promise.resolve({ ok: true, id: rec.id });
  }

  /* 관리자 API(admin-api) 호출 — 관리자 키는 헤더 x-admin-key 로만 보냅니다.
   * 키는 인자로 받아 그 요청에만 쓰며 이 모듈 어디에도 저장하지 않습니다. */
  function adminRequest(adminKey, payload) {
    if (!adminKey) {
      return Promise.reject(makeError('관리자 비밀번호를 입력해 주세요.', { code: 'invalid_input' }));
    }
    return postJson(ADMIN_API_URL, payload || {}, { 'x-admin-key': adminKey });
  }

  window.RestroomStorage = {
    mode: MODE,
    isShared: MODE === 'supabase',
    supabaseUrl: SUPABASE_URL,
    getRestrooms: getRestrooms,
    getReviews: getReviews,
    addRestroom: addRestroom,
    addReview: addReview,
    submitReport: submitReport,
    adminRequest: adminRequest
  };
})();
