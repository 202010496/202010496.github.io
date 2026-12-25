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
 * (초기 시드 15곳은 seed-data.js 에 있으며 DB에는 들어가지 않습니다.)
 */
(function () {
  'use strict';

  var cfg = window.APP_CONFIG || {};
  var LOCAL_KEYS = {
    restrooms: 'ansan-restroom-map:v1:restrooms',
    reviews: 'ansan-restroom-map:v1:reviews'
  };
  var REQUEST_TIMEOUT_MS = 12000;
  var MAX_REVIEWS_FETCH = 5000;
  var MAX_RESTROOMS_FETCH = 2000;
  /* 전국(제주 마라도 33.11°N ~ 강원 고성 38.6°N, 신안 125.1°E ~ 독도 130.9°E) 등록 범위 — supabase_schema.sql CHECK 제약과 같습니다. */
  var KR_LAT_MIN = 33.0;
  var KR_LAT_MAX = 39.5;
  var KR_LNG_MIN = 124.0;
  var KR_LNG_MAX = 132.0;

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
  var MODE = (isValidHttpUrl(SUPABASE_URL) && SUPABASE_ANON_KEY) ? 'supabase' : 'local';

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
      return Promise.reject(new Error('대한민국 범위(위도 33.0~39.5, 경도 124.0~132.0)의 위치만 등록할 수 있어요.'));
    }
    if (!record) {
      return Promise.reject(new Error('화장실 이름과 위치 좌표를 확인해 주세요.'));
    }

    if (MODE === 'supabase') {
      return supabaseRequest('restrooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
        body: restroomToRow(record)
      }).then(function (rows) {
        var saved = Array.isArray(rows) && rows.length ? rowToRestroom(rows[0]) : null;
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
      return supabaseRequest('reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
        body: reviewToRow(record)
      }).then(function (rows) {
        var saved = Array.isArray(rows) && rows.length ? rowToReview(rows[0]) : null;
        return saved || record;
      });
    }

    var list = readLocalArray(LOCAL_KEYS.reviews).map(cleanReview).filter(Boolean);
    list.push(record);
    writeLocalArray(LOCAL_KEYS.reviews, list);
    return Promise.resolve(record);
  }

  window.RestroomStorage = {
    mode: MODE,
    isShared: MODE === 'supabase',
    supabaseUrl: SUPABASE_URL,
    getRestrooms: getRestrooms,
    getReviews: getReviews,
    addRestroom: addRestroom,
    addReview: addReview
  };
})();
