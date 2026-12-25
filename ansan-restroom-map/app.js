/*
 * 화장실 맵 — app.js
 * ---------------------------------------------------------------------------
 * · 지도: Leaflet + OpenStreetMap (커스텀 원형 점수 핀)
 * · 데이터: seed-data.js(초기 등록 15곳) + storage.js(localStorage 또는 Supabase REST)
 * · 보안: 사용자 입력은 전부 textContent / DOM API로만 렌더링합니다.
 *         (innerHTML에 사용자 값을 넣는 곳이 없습니다. 유일하게 문자열 HTML을 쓰는 곳은
 *          계산된 숫자·고정 클래스만 들어가는 핀 아이콘뿐이며 escapeHtml를 거칩니다.)
 */
(function () {
  'use strict';

  /* ======================================================================== */
  /* 상수 · 설정                                                               */
  /* ======================================================================== */

  var CFG = window.APP_CONFIG || {};
  var STORE = window.RestroomStorage;
  var SEED = (window.ANSAN_SEED && Array.isArray(window.ANSAN_SEED.restrooms)) ? window.ANSAN_SEED.restrooms : [];
  var SEED_META = (window.ANSAN_SEED && window.ANSAN_SEED.meta) || {};
  var SAMPLE_RAW = (window.ANSAN_SAMPLE && Array.isArray(window.ANSAN_SAMPLE.reviews)) ? window.ANSAN_SAMPLE.reviews : [];

  var TYPES = {
    'public': '공중화장실',
    'gov': '공공기관',
    'station': '지하철·터미널',
    'park': '공원·야외시설',
    'mall': '백화점·대형마트',
    'retail': '상가',
    'cafe': '카페·음식점'
  };
  var TYPE_OTHER = 'other';
  var TYPE_LABEL_MAX = 20;
  /* 등록 모달의 유형 선택지 (순서 고정) — 'other'는 바로 아래 직접 입력칸과 함께 씁니다. */
  var TYPE_OPTIONS = [
    { value: 'public', label: '공중화장실' },
    { value: 'gov', label: '공공기관' },
    { value: 'station', label: '지하철·터미널' },
    { value: 'park', label: '공원·야외시설' },
    { value: 'mall', label: '백화점·대형마트' },
    { value: 'retail', label: '상가' },
    { value: 'cafe', label: '카페·음식점' },
    { value: TYPE_OTHER, label: '기타 (직접 입력)' }
  ];
  var ACCESS = { open: '자유 개방', password: '비밀번호', guest: '손님 전용', unknown: '출입 정보 미확인' };
  var ACCESS_BADGE = { open: 'badge-open', password: 'badge-password', guest: 'badge-guest', unknown: 'badge-unknown' };
  var SMELL = { good: '쾌적', ok: '보통', bad: '심함' };
  var STAR_LABELS = ['많이 더러워요', '더러워요', '보통이에요', '깨끗해요', '아주 깨끗해요'];

  /* 신고 사유 5종 — supabase reports.reason CHECK 제약과 같습니다. */
  var REPORT_REASONS = [
    { value: 'privacy_password', label: '실제 비밀번호·개인정보 노출' },
    { value: 'closed', label: '폐업·없는 곳' },
    { value: 'spam', label: '광고·도배' },
    { value: 'defamation', label: '허위·비방' },
    { value: 'other', label: '기타' }
  ];
  var REPORT_REASON_LABEL = {};
  REPORT_REASONS.forEach(function (r) { REPORT_REASON_LABEL[r.value] = r.label; });

  var TAGS = [
    { id: 'separate', label: '남녀분리' },
    { id: 'bidet', label: '비데' },
    { id: 'tissue', label: '휴지 있음' },
    { id: 'dryer', label: '핸드드라이어/페이퍼타월' },
    { id: 'study', label: '카공 추천' },
    { id: 'hotwater', label: '온수' },
    { id: 'accessible', label: '장애인 화장실' }
  ];
  var TAG_LABEL = {};
  TAGS.forEach(function (t) { TAG_LABEL[t.id] = t.label; });

  var FILTER_LABELS = {
    urgent: '🚨 급똥 긴급',
    study: '☕ 카공 추천',
    bidet: '비데',
    separate: '남녀분리',
    tissue: '휴지 비치',
    nopass: '비밀번호 없음',
    open: '개방형/공중'
  };

  var OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  var OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  /* ======================================================================== */
  /* 상태                                                                     */
  /* ======================================================================== */

  var state = {
    userRestrooms: [],
    reviews: [],
    sampleOn: false,
    selectedId: null,
    view: 'list',            // 'list' | 'detail'
    query: '',
    filters: {},             // { urgent: true, ... }
    sort: 'rating',
    userLocation: null,      // { lat, lng, accuracy }
    pickMode: false,
    sheetExpanded: false,
    loading: true,
    loadError: '',
    didFit: false,
    placeStatus: 'idle',    // 'idle' | 'loading' | 'done' | 'error'
    placeQuery: '',
    placeResults: [],
    placeError: '',
    placeSelectedId: null,
    placeProvider: '',      // 'kakao' | 'osm'
    placeSortMode: ''       // 카카오 meta.mode: 'nearby' | 'accuracy'
  };

  var sampleReviews = loadSampleReviews();
  var statsById = {};

  /* 지도 관련 */
  var map = null;
  var markerLayer = null;
  var markers = {};
  var userMarker = null;
  var userCircle = null;
  var tempMarker = null;

  /* DOM 캐시 */
  var dom = {};
  var modalInfo = { open: false, lastFocus: null, onClose: null };
  /* 관리자 세션 — 비밀번호(키)는 이 변수(JS 메모리)에만 보관하며 localStorage 등에 저장하지 않습니다. */
  var adminState = { key: null, data: null, tab: 'reports', query: '' };
  var mobileMq = window.matchMedia('(max-width: 880px)');

  /* ======================================================================== */
  /* 작은 유틸                                                                */
  /* ======================================================================== */

  function $(id) { return document.getElementById(id); }

  function isMobile() { return mobileMq.matches; }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /* DOM 생성 헬퍼: 텍스트는 언제나 textContent로 들어갑니다. */
  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var value = props[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') {
          node.className = value;
        } else if (key === 'text') {
          node.textContent = String(value);
        } else if (key === 'dataset') {
          Object.keys(value).forEach(function (k) { node.dataset[k] = value[k]; });
        } else if (key === 'attrs') {
          Object.keys(value).forEach(function (k) {
            var v = value[k];
            if (v === false || v === null || v === undefined) return;
            node.setAttribute(k, v === true ? '' : String(v));
          });
        } else if (key.indexOf('on') === 0 && typeof value === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), value);
        } else if (key in node) {
          try { node[key] = value; } catch (e) { node.setAttribute(key, value); }
        } else {
          node.setAttribute(key, value);
        }
      });
    }
    for (var i = 2; i < arguments.length; i++) appendChild(node, arguments[i]);
    return node;
  }

  function appendChild(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(function (c) { appendChild(parent, c); });
      return;
    }
    if (typeof child === 'string' || typeof child === 'number') {
      parent.appendChild(document.createTextNode(String(child)));
      return;
    }
    parent.appendChild(child);
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function norm(value) {
    return String(value === null || value === undefined ? '' : value).toLowerCase().replace(/\s+/g, '');
  }

  /* 화장실 카드·상세·검색에 쓰는 유형 표시 이름. 'other'면 직접 입력한 이름을 그대로 보여 줍니다. */
  function typeLabelOf(r) {
    if (!r) return '';
    if (r.type === TYPE_OTHER) {
      var custom = typeof r.typeLabel === 'string' ? r.typeLabel.trim() : '';
      return custom || '기타';
    }
    return TYPES[r.type] || '기타';
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }

  function fmtDistance(km) {
    if (km === null || km === undefined || !isFinite(km)) return '';
    if (km < 1) return Math.max(1, Math.round(km * 1000)) + 'm';
    return km.toFixed(1) + 'km';
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    var R = 6371;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /* ======================================================================== */
  /* 데이터 계산                                                              */
  /* ======================================================================== */

  function loadSampleReviews() {
    return SAMPLE_RAW.filter(function (rv) {
      return rv && typeof rv.id === 'string' && typeof rv.restroomId === 'string' &&
        Number(rv.rating) >= 1 && Number(rv.rating) <= 5;
    }).map(function (rv) {
      return {
        id: rv.id,
        restroomId: rv.restroomId,
        rating: Math.round(Number(rv.rating)),
        smell: SMELL[rv.smell] ? rv.smell : 'ok',
        tags: Array.isArray(rv.tags) ? rv.tags.filter(function (t) { return typeof t === 'string'; }) : [],
        nickname: typeof rv.nickname === 'string' && rv.nickname ? rv.nickname : '익명',
        comment: typeof rv.comment === 'string' ? rv.comment : '',
        passwordHint: typeof rv.passwordHint === 'string' ? rv.passwordHint : '',
        createdAt: typeof rv.createdAt === 'string' ? rv.createdAt : '',
        isSample: true
      };
    });
  }

  function getAllRestrooms() {
    var seen = {};
    var out = [];
    SEED.forEach(function (r) {
      if (seen[r.id]) return;
      seen[r.id] = true;
      out.push(r);
    });
    state.userRestrooms.forEach(function (r) {
      if (!r || !r.id || seen[r.id]) return;
      seen[r.id] = true;
      out.push(r);
    });
    return out;
  }

  function findRestroom(id) {
    var all = getAllRestrooms();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return null;
  }

  function getActiveReviews() {
    return state.sampleOn ? state.reviews.concat(sampleReviews) : state.reviews;
  }

  function reviewsOf(restroomId) {
    return getActiveReviews().filter(function (rv) { return rv.restroomId === restroomId; })
      .sort(function (a, b) {
        var ta = new Date(a.createdAt).getTime() || 0;
        var tb = new Date(b.createdAt).getTime() || 0;
        return tb - ta;
      });
  }

  function emptyStats() {
    return { count: 0, realCount: 0, sampleCount: 0, avg: 0, sum: 0, tagCounts: {}, smellCounts: { good: 0, ok: 0, bad: 0 }, dist: [0, 0, 0, 0, 0] };
  }

  function rebuildStats() {
    statsById = {};
    getAllRestrooms().forEach(function (r) { statsById[r.id] = emptyStats(); });
    getActiveReviews().forEach(function (rv) {
      var s = statsById[rv.restroomId];
      if (!s) return;
      s.count += 1;
      s.sum += rv.rating;
      if (rv.isSample) s.sampleCount += 1; else s.realCount += 1;
      s.dist[rv.rating - 1] += 1;
      s.smellCounts[rv.smell] = (s.smellCounts[rv.smell] || 0) + 1;
      (rv.tags || []).forEach(function (t) { s.tagCounts[t] = (s.tagCounts[t] || 0) + 1; });
    });
    Object.keys(statsById).forEach(function (id) {
      var s = statsById[id];
      s.avg = s.count ? s.sum / s.count : 0;
    });
  }

  function statsFor(id) {
    return statsById[id] || emptyStats();
  }

  /* 핀 색상: 4.0~5.0 초록(쾌적) / 2.5~3.9 노랑(보통) / 1.0~2.4 빨강(주의) / 리뷰 없음 회색 */
  function pinColor(s) {
    if (!s || !s.count) return 'gray';
    if (s.avg >= 4.0) return 'green';
    if (s.avg >= 2.5) return 'yellow';
    return 'red';
  }

  function pinScoreText(s) {
    return (s && s.count) ? s.avg.toFixed(1) : '–';
  }

  function ratingBandLabel(s) {
    if (!s.count) return '';
    if (s.avg >= 4.0) return '쾌적 — 대체로 깨끗하다는 평가예요.';
    if (s.avg >= 2.5) return '보통 — 쓸 만하다는 평가예요.';
    return '주의 — 청결이 아쉽다는 평가예요.';
  }

  function tagSummaryText(s, maxItems) {
    var keys = Object.keys(s.tagCounts).sort(function (a, b) { return s.tagCounts[b] - s.tagCounts[a]; });
    var parts = [];
    for (var i = 0; i < keys.length && parts.length < (maxItems || 2); i++) {
      var label = TAG_LABEL[keys[i]] || keys[i];
      parts.push(label + ' ' + s.tagCounts[keys[i]]);
    }
    return parts.join(' · ');
  }

  /* ======================================================================== */
  /* 검색 · 필터 · 정렬                                                        */
  /* ======================================================================== */

  function activeFilterKeys() {
    return Object.keys(state.filters).filter(function (k) { return !!state.filters[k]; });
  }

  function isFiltered() {
    return norm(state.query).length > 0 || activeFilterKeys().length > 0;
  }

  function matchesFilters(r, s) {
    for (var i = 0; i < activeFilterKeys().length; i++) {
      var f = activeFilterKeys()[i];
      if (f === 'urgent') {
        if (!(s.count > 0 && s.avg >= 3.5)) return false;
      } else if (f === 'study' || f === 'bidet' || f === 'separate' || f === 'tissue') {
        if (!(s.tagCounts[f] > 0)) return false;
      } else if (f === 'nopass') {
        if (!(r.access === 'open' || r.access === 'guest')) return false;
      } else if (f === 'open') {
        if (!(r.type === 'public' || r.access === 'open')) return false;
      }
    }
    return true;
  }

  function buildHaystack(r, s) {
    var parts = [
      r.name, r.area, r.address, r.memo,
      typeLabelOf(r), r.type === TYPE_OTHER ? '기타 직접입력' : '',
      r.access === 'unknown' ? '' : (ACCESS[r.access] || ''),
      r.isSeed ? '초기등록' : '사용자등록',
      r.source === 'user' ? '사용자제보' : ''
    ];
    Object.keys(s.tagCounts).forEach(function (t) {
      if (s.tagCounts[t] > 0) parts.push(TAG_LABEL[t] || t);
    });
    Object.keys(s.smellCounts).forEach(function (k) {
      if (s.smellCounts[k] > 0) parts.push('냄새' + SMELL[k]);
    });
    return norm(parts.join(' '));
  }

  function cmpName(a, b) { return a.r.name.localeCompare(b.r.name, 'ko'); }

  function cmpRating(a, b) {
    var av = a.s.count ? a.s.avg : -1;
    var bv = b.s.count ? b.s.avg : -1;
    if (bv !== av) return bv - av;
    if (b.s.count !== a.s.count) return b.s.count - a.s.count;
    return cmpName(a, b);
  }

  function getFilteredList() {
    var tokens = String(state.query || '').toLowerCase().split(/\s+/)
      .map(function (t) { return t.replace(/\s+/g, ''); })
      .filter(Boolean);
    var list = getAllRestrooms().map(function (r) {
      return { r: r, s: statsFor(r.id), distKm: null };
    }).filter(function (item) {
      if (tokens.length) {
        var hay = buildHaystack(item.r, item.s);
        for (var i = 0; i < tokens.length; i++) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return matchesFilters(item.r, item.s);
    });

    if (state.userLocation) {
      list.forEach(function (item) {
        item.distKm = haversineKm(state.userLocation.lat, state.userLocation.lng, item.r.lat, item.r.lng);
      });
    }

    var sortKey = state.sort;
    if (sortKey === 'distance' && !state.userLocation) sortKey = 'rating';

    var cmp;
    if (sortKey === 'distance') {
      cmp = function (a, b) { return (a.distKm - b.distKm) || cmpRating(a, b); };
    } else if (sortKey === 'reviews') {
      cmp = function (a, b) { return (b.s.count - a.s.count) || cmpRating(a, b); };
    } else if (sortKey === 'name') {
      cmp = cmpName;
    } else {
      cmp = cmpRating;
    }

    if (state.filters.urgent) {
      // 개방(자유 개방) → 손님 전용 → 정보 미확인 → 비밀번호 순으로 우선, 같은 그룹 안에서는 선택한 정렬
      var accessRank = function (item) {
        var a = item.r.access;
        if (a === 'open') return 0;
        if (a === 'guest') return 1;
        if (a === 'unknown') return 2;
        return 3;
      };
      list.sort(function (a, b) { return (accessRank(a) - accessRank(b)) || cmp(a, b); });
    } else {
      list.sort(cmp);
    }
    return list;
  }

  /* ======================================================================== */
  /* 지도 (Leaflet + OSM)                                                     */
  /* ======================================================================== */

  function initMap() {
    if (typeof window.L === 'undefined') {
      $('mapFallback').hidden = false;
      return false;
    }
    try {
      var center = Array.isArray(CFG.DEFAULT_CENTER) && CFG.DEFAULT_CENTER.length === 2 ? CFG.DEFAULT_CENTER : [37.3155, 126.8335];
      var zoom = typeof CFG.DEFAULT_ZOOM === 'number' ? CFG.DEFAULT_ZOOM : 14;
      map = window.L.map('map', { zoomControl: true, attributionControl: true });
      map.setView(center, zoom);
      window.L.tileLayer(OSM_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
      markerLayer = window.L.layerGroup().addTo(map);
      map.on('click', function (e) {
        if (!state.pickMode) return;
        placeTempMarker(e.latlng.lat, e.latlng.lng);
      });
      return true;
    } catch (err) {
      console.error('지도 초기화 실패', err);
      map = null;
      $('mapFallback').hidden = false;
      return false;
    }
  }

  function pinIcon(r, s, selected) {
    var color = pinColor(s);
    var text = pinScoreText(s);
    var cls = 'pin pin--' + color + (selected ? ' pin--selected' : '');
    return window.L.divIcon({
      className: 'pin-wrap',
      html: '<span class="' + cls + '">' + escapeHtml(text) + '</span>',
      iconSize: [38, 38],
      iconAnchor: [19, 19]
    });
  }

  function renderMarkers(list) {
    if (!map || !markerLayer) return;
    markerLayer.clearLayers();
    markers = {};
    list.forEach(function (item) {
      var r = item.r;
      var s = item.s;
      var selected = state.selectedId === r.id;
      var title = r.name + (s.count ? ' · 평균 ' + s.avg.toFixed(1) + '점' : ' · 미평가');
      var marker = window.L.marker([r.lat, r.lng], {
        icon: pinIcon(r, s, selected),
        title: title,
        alt: r.name,
        keyboard: true,
        riseOnHover: true
      });
      marker.on('click', function (ev) {
        if (ev && ev.originalEvent) window.L.DomEvent.stopPropagation(ev);
        if (state.pickMode) return;
        selectRestroom(r.id);
      });
      marker.addTo(markerLayer);
      markers[r.id] = marker;
    });
  }

  function getSheetPeekPx() {
    var panel = dom.panel;
    if (!panel) return 186;
    var raw = panel.style.getPropertyValue('--sheet-peek');
    var value = parseInt(raw, 10);
    return isFinite(value) && value > 0 ? value : 186;
  }

  function fitInitialView() {
    if (!map || state.didFit) return;
    state.didFit = true;
    var points = getFilteredList().map(function (item) { return [item.r.lat, item.r.lng]; });
    if (!points.length) return;
    try {
      var bounds = window.L.latLngBounds(points);
      var topLeft = [34, 36];
      var bottomRight = [34, 60];
      if (isMobile()) {
        var peek = getSheetPeekPx();
        var size = map.getSize();
        topLeft = [24, 58];
        bottomRight = [24, Math.min(peek + 64, Math.round(size.y * 0.46))];
      }
      map.fitBounds(bounds, { paddingTopLeft: topLeft, paddingBottomRight: bottomRight, maxZoom: 16, animate: false });
    } catch (err) { /* 무시 */ }
  }

  function focusOnRestroom(r) {
    if (!map) return;
    var zoom = Math.max(map.getZoom(), 16);
    if (isMobile()) {
      map.setView([r.lat, r.lng], zoom, { animate: false });
      var panelH = dom.panel ? dom.panel.offsetHeight : 0;
      if (state.sheetExpanded && panelH > 0) {
        map.panBy([0, Math.round(panelH / 2)], { animate: false });
      }
    } else {
      map.setView([r.lat, r.lng], zoom, { animate: true });
    }
  }

  function drawUserLocation() {
    if (!map || !state.userLocation) return;
    var lat = state.userLocation.lat;
    var lng = state.userLocation.lng;
    var acc = state.userLocation.accuracy || 0;
    if (typeof window.L === 'undefined') return;

    if (!userMarker) {
      userMarker = window.L.marker([lat, lng], {
        icon: window.L.divIcon({ className: 'user-dot-wrap', html: '<span class="user-dot"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }),
        interactive: false,
        keyboard: false
      }).addTo(map);
    } else {
      userMarker.setLatLng([lat, lng]);
    }

    if (!userCircle) {
      userCircle = window.L.circle([lat, lng], {
        radius: Math.max(acc, 30),
        color: '#2b7fff', weight: 1, fillColor: '#2b7fff', fillOpacity: 0.08,
        interactive: false
      }).addTo(map);
    } else {
      userCircle.setLatLng([lat, lng]);
      userCircle.setRadius(Math.max(acc, 30));
    }
  }

  /* ======================================================================== */
  /* 지도 위 등록 위치 선택 (pick mode)                                       */
  /* ======================================================================== */

  function updatePickCoords(lat, lng) {
    var text = '선택한 위치: ' + lat.toFixed(5) + ', ' + lng.toFixed(5);
    dom.pickCoords.textContent = text;
  }

  function placeTempMarker(lat, lng) {
    if (!map || typeof window.L === 'undefined') return;
    if (!tempMarker) {
      tempMarker = window.L.marker([lat, lng], {
        draggable: true,
        keyboard: false,
        zIndexOffset: 1200,
        icon: window.L.divIcon({
          className: 'temp-pin-wrap',
          html: '<span class="temp-pin">＋</span>',
          iconSize: [42, 42],
          iconAnchor: [21, 21]
        })
      }).addTo(map);
      tempMarker.on('dragend', function () {
        var p = tempMarker.getLatLng();
        updatePickCoords(p.lat, p.lng);
      });
    } else {
      tempMarker.setLatLng([lat, lng]);
    }
    updatePickCoords(lat, lng);
  }

  function startPickMode() {
    if (!map) {
      toast('지도를 불러오지 못해 위치를 선택할 수 없어요. 인터넷 연결을 확인해 주세요.', 'warn');
      return;
    }
    if (state.pickMode) return;
    if (isMobile()) setSheetExpanded(false);
    state.pickMode = true;
    dom.mapWrap.classList.add('is-picking');
    dom.pickBanner.hidden = false;
    var center = map.getCenter();
    placeTempMarker(center.lat, center.lng);
    toast('지도를 클릭해 위치를 지정하거나, 핀을 끌어 옮겨 보세요.', 'info');
  }

  function cancelPickMode() {
    state.pickMode = false;
    dom.mapWrap.classList.remove('is-picking');
    dom.pickBanner.hidden = true;
    if (tempMarker && map) {
      map.removeLayer(tempMarker);
      tempMarker = null;
    }
  }

  /* ======================================================================== */
  /* 토스트                                                                   */
  /* ======================================================================== */

  function toast(message, type, duration) {
    var root = dom.toastRoot;
    if (!root) return;
    var kind = type || 'info';
    var icons = { info: 'ℹ️', success: '✅', warn: '⚠️', error: '❗' };
    var node = el('div', {
      class: 'toast toast--' + kind,
      attrs: { role: (kind === 'error' || kind === 'warn') ? 'alert' : 'status' }
    },
      el('span', { class: 'toast-icon', text: icons[kind] || icons.info, attrs: { 'aria-hidden': 'true' } }),
      el('span', { text: String(message) })
    );
    root.appendChild(node);
    while (root.children.length > 2) root.removeChild(root.firstChild);
    var ms = typeof duration === 'number' ? duration : 3400;
    setTimeout(function () {
      node.classList.add('is-leaving');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 230);
    }, ms);
  }

  /* ======================================================================== */
  /* 모달 공통                                                                */
  /* ======================================================================== */

  function openModal(title, contentNode, opts) {
    modalInfo.lastFocus = document.activeElement;
    modalInfo.onClose = (opts && opts.onClose) || null;
    dom.modalTitle.textContent = title;
    clearNode(dom.modalBody);
    dom.modalBody.appendChild(contentNode);
    dom.modalRoot.hidden = false;
    document.body.classList.add('modal-open');
    modalInfo.open = true;
    setTimeout(function () {
      var target = dom.modalBody.querySelector('input:not([type="hidden"]), select, textarea, button');
      if (target) {
        try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
      }
    }, 40);
  }

  function closeModal() {
    if (!modalInfo.open) return;
    dom.modalRoot.hidden = true;
    clearNode(dom.modalBody);
    document.body.classList.remove('modal-open');
    modalInfo.open = false;
    var cb = modalInfo.onClose;
    modalInfo.onClose = null;
    if (modalInfo.lastFocus && typeof modalInfo.lastFocus.focus === 'function') {
      try { modalInfo.lastFocus.focus(); } catch (e) { /* 무시 */ }
    }
    modalInfo.lastFocus = null;
    if (cb) cb();
  }

  function trapTabKey(e) {
    if (!modalInfo.open || e.key !== 'Tab') return;
    var focusables = dom.modalBody.ownerDocument.querySelectorAll('#modalRoot button, #modalRoot input, #modalRoot select, #modalRoot textarea, #modalRoot a[href]');
    var list = Array.prototype.slice.call(focusables).filter(function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || !dom.modalRoot.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  /* ======================================================================== */
  /* 렌더링: 컨트롤                                                           */
  /* ======================================================================== */

  function renderControls(list) {
    var total = getAllRestrooms().length;
    var text;
    if (state.loading) {
      text = '불러오는 중…';
    } else {
      text = list.length + '곳';
      if (isFiltered()) text += ' / 전체 ' + total + '곳';
      if (state.filters.urgent) text += ' · 개방 우선';
    }
    dom.resultCount.textContent = text;

    var keys = activeFilterKeys();
    Array.prototype.forEach.call(dom.chips.querySelectorAll('.chip'), function (chip) {
      var key = chip.getAttribute('data-filter');
      chip.setAttribute('aria-pressed', state.filters[key] ? 'true' : 'false');
    });

    dom.resetFilters.hidden = !(norm(state.query).length > 0 || keys.length > 0);

    // 정렬
    var distOption = dom.sortSelect.querySelector('option[value="distance"]');
    if (distOption) distOption.disabled = !state.userLocation;
    if (state.sort === 'distance' && !state.userLocation) state.sort = 'rating';
    dom.sortSelect.value = state.sort;

    dom.searchClear.hidden = !(dom.searchInput.value.length > 0);
  }

  /* ======================================================================== */
  /* 렌더링: 목록                                                             */
  /* ======================================================================== */

  function makeSampleBanner() {
    return el('div', { class: 'sample-banner', attrs: { role: 'note' } },
      el('span', null,
        el('strong', { text: '🧪 체험용 샘플 리뷰' }),
        '가 표시 중이에요. 실제 이용자 리뷰가 아닙니다.'
      ),
      el('span', { class: 'banner-actions' },
        el('button', { type: 'button', class: 'btn-link', text: '샘플 끄기', onclick: function () { setSampleMode(false); } })
      )
    );
  }

  function makeFirstReviewNote() {
    return el('div', { class: 'list-note' },
      el('span', { class: 'note-icon', text: '💡', attrs: { 'aria-hidden': 'true' } }),
      el('span', null,
        '아직 등록된 리뷰가 없어 모든 핀이 회색(미평가)이에요. 마음에 드는 곳에 첫 리뷰를 남겨 보세요. ',
        el('button', {
          type: 'button', class: 'btn-link', text: '체험용 샘플로 미리보기',
          onclick: function () { setSampleMode(true); }
        })
      )
    );
  }

  function makeSeedFooterNote(list) {
    var hasSeed = list.some(function (item) { return item.r.isSeed; });
    if (!hasSeed) return null;
    return el('div', { class: 'list-note' },
      el('span', { class: 'note-icon', text: 'ℹ️', attrs: { 'aria-hidden': 'true' } }),
      el('span', null,
        el('strong', { text: '초기 등록' }),
        ' 배지가 붙은 곳은 지도 검색으로 확인한 위치·주소만 등록된 곳이에요. 청결도·출입 정보는 아직 확인되지 않았어요.'
      )
    );
  }

  function makeEmptyState(list) {
    var keys = activeFilterKeys();
    var hasQuery = norm(state.query).length > 0;
    var wrap = el('div', { class: 'empty' });
    wrap.appendChild(el('div', { class: 'empty-icon', text: '🔎', attrs: { 'aria-hidden': 'true' } }));

    if (state.loading) {
      wrap.appendChild(el('div', { class: 'empty-title', text: '화장실 목록을 불러오는 중이에요…' }));
      return wrap;
    }

    if (keys.length === 1 && keys[0] === 'urgent') {
      wrap.appendChild(el('div', { class: 'empty-title', text: '급똥 긴급 조건에 맞는 곳이 아직 없어요' }));
      wrap.appendChild(el('div', { class: 'empty-desc', text: '리뷰가 있고 평균 3.5점 이상인 곳만 보여줘요. 자유 개방·손님 전용 화장실을 먼저 보여 드릴게요.' }));
      wrap.appendChild(el('div', { class: 'empty-actions' },
        el('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: '필터 초기화', onclick: resetAllFilters }),
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '체험용 샘플로 미리보기', onclick: function () { setSampleMode(true); } })
      ));
      return wrap;
    }

    if (keys.length || hasQuery) {
      var desc = [];
      if (hasQuery) desc.push('검색어 "' + state.query.trim() + '"');
      keys.forEach(function (k) { desc.push(FILTER_LABELS[k] || k); });
      var emptyDesc = desc.join(' · ') + ' — 조건을 줄이거나 다른 동네 이름으로 찾아보세요.';
      if (placeSearchReadyToShow()) {
        emptyDesc += ' 아래 “지도에서 찾은 장소”에서 장소를 고르면 바로 등록할 수 있어요.';
      }
      wrap.appendChild(el('div', { class: 'empty-title', text: '조건에 맞는 화장실이 없어요' }));
      wrap.appendChild(el('div', { class: 'empty-desc', text: emptyDesc }));
      wrap.appendChild(el('div', { class: 'empty-actions' },
        el('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: '검색·필터 초기화', onclick: resetAllFilters })
      ));
      return wrap;
    }

    wrap.appendChild(el('div', { class: 'empty-title', text: '아직 등록된 화장실이 없어요' }));
    wrap.appendChild(el('div', { class: 'empty-desc', text: '지도에서 ＋ 화장실 추가 버튼을 눌러 첫 위치를 등록해 보세요.' }));
    return wrap;
  }

  function makeCard(item) {
    var r = item.r;
    var s = item.s;
    var selected = state.selectedId === r.id;
    var badges = el('span', { class: 'card-top' },
      el('span', { class: 'card-name', text: r.name }),
      el('span', { class: 'badge badge-type', text: typeLabelOf(r) }),
      r.isSeed ? el('span', { class: 'badge badge-seed', text: '초기 등록' }) : null,
      s.sampleCount > 0 ? el('span', { class: 'badge badge-sample', text: '샘플' }) : null
    );

    var subParts = [];
    if (r.area) subParts.push(r.area);
    if (r.address) subParts.push(r.address);
    if (!subParts.length && r.memo) subParts.push(r.memo);

    var meta = el('span', { class: 'card-meta' },
      s.count ? el('span', { class: 'meta-star', text: '★ ' + s.avg.toFixed(1) }) : el('span', { class: 'meta-muted', text: '☆ 미평가' }),
      el('span', { text: '리뷰 ' + s.count }),
      el('span', { class: 'meta-muted', text: r.access === 'unknown' ? '출입 정보 미확인' : (ACCESS[r.access] || '') })
    );

    var tagsText = tagSummaryText(s, 2);

    return el('button', {
      type: 'button',
      class: 'card' + (selected ? ' is-selected' : ''),
      onclick: function () { selectRestroom(r.id); }
    },
      el('span', { class: 'pin pin--sm pin--' + pinColor(s), text: pinScoreText(s), attrs: { 'aria-hidden': 'true' } }),
      el('span', { class: 'card-main' },
        badges,
        subParts.length ? el('span', { class: 'card-sub', text: subParts.join(' · ') }) : null,
        meta,
        tagsText ? el('span', { class: 'card-tags', text: tagsText }) : null
      ),
      el('span', { class: 'card-side' },
        item.distKm !== null ? el('span', { class: 'card-dist', text: fmtDistance(item.distKm) }) : null
      )
    );
  }

  function renderList(list) {
    var view = dom.listView;
    clearNode(view);

    if (state.loading) {
      view.appendChild(el('div', { class: 'list-note' }, el('span', { text: '⏳ 화장실 목록을 불러오는 중이에요…' })));
      return;
    }

    if (state.loadError) {
      view.appendChild(el('div', { class: 'list-note', attrs: { role: 'alert' } },
        el('span', { class: 'note-icon', text: '⚠️', attrs: { 'aria-hidden': 'true' } }),
        el('span', null,
          el('strong', { text: '저장된 데이터를 불러오지 못했어요. ' }),
          state.loadError,
          ' 초기 등록 위치만 표시합니다. ',
          el('button', { type: 'button', class: 'btn-link', text: '다시 시도', onclick: reloadData })
        )
      ));
    }

    if (state.sampleOn) {
      view.appendChild(makeSampleBanner());
    } else if (state.reviews.length === 0 && !state.loading) {
      view.appendChild(makeFirstReviewNote());
    }

    if (!list.length) {
      view.appendChild(makeEmptyState(list));
    } else {
      list.forEach(function (item) { view.appendChild(makeCard(item)); });
    }

    var footer = makeSeedFooterNote(list);
    if (footer) view.appendChild(footer);

    /* 등록된 화장실 목록 아래: 지도(OpenStreetMap) 장소 검색 결과 */
    var placeSection = makePlaceSearchSection();
    if (placeSection) view.appendChild(placeSection);
  }

  /* ======================================================================== */
  /* 렌더링: 상세                                                             */
  /* ======================================================================== */

  function buildStars(value, className) {
    var wrap = el('span', { class: className || 'summary-stars', attrs: { 'aria-label': '별점 ' + value.toFixed(1) + '점 (5점 만점)' } });
    var rounded = Math.round(value);
    for (var i = 1; i <= 5; i++) {
      wrap.appendChild(el('span', { class: i <= rounded ? '' : 'star-off', text: '★', attrs: { 'aria-hidden': 'true' } }));
    }
    return wrap;
  }

  function buildReviewNode(rv) {
    var node = el('article', { class: 'review' + (rv.isSample ? ' is-sample' : '') });
    var head = el('div', { class: 'review-head' },
      el('span', { class: 'review-nick', text: rv.nickname || '익명' }),
      el('span', { class: 'review-rating', text: '★ ' + rv.rating + '점', attrs: { 'aria-label': '청결도 ' + rv.rating + '점' } }),
      el('span', { class: 'pill-tag pill-tag--soft pill-tag--smell-' + rv.smell, text: '냄새 ' + (SMELL[rv.smell] || '보통') }),
      rv.isSample ? el('span', { class: 'badge badge-sample', text: '체험용 샘플' }) : null,
      el('span', { class: 'review-date', text: fmtDate(rv.createdAt) })
    );
    node.appendChild(head);

    if (rv.comment) {
      node.appendChild(el('p', { class: 'review-body', text: rv.comment }));
    } else {
      node.appendChild(el('p', { class: 'review-body is-empty', text: '한줄평 없이 별점만 남겼어요.' }));
    }

    if (rv.tags && rv.tags.length) {
      var tagsWrap = el('div', { class: 'review-meta' });
      rv.tags.forEach(function (t) {
        tagsWrap.appendChild(el('span', { class: 'pill-tag', text: TAG_LABEL[t] || t }));
      });
      node.appendChild(tagsWrap);
    }

    if (rv.passwordHint) {
      node.appendChild(el('div', { class: 'review-hint', text: '🔑 비밀번호 힌트: ' + rv.passwordHint }));
    }

    /* 방문자 신고 버튼 — 실제 리뷰에만 표시 (체험용 샘플 리뷰 제외) */
    if (!rv.isSample) {
      node.appendChild(el('div', { class: 'review-foot' },
        el('button', {
          type: 'button', class: 'report-btn report-btn--sm', text: '🚩 신고',
          attrs: { 'data-report-review': rv.id, 'aria-label': '이 리뷰 신고하기' },
          onclick: function () {
            openReportModal('review', rv.id, (rv.nickname || '익명') + '님 리뷰');
          }
        })
      ));
    }
    return node;
  }

  function renderDetail() {
    var view = dom.detailView;
    if (state.view !== 'detail' || !state.selectedId) {
      view.hidden = true;
      dom.listView.hidden = false;
      clearNode(view);
      return;
    }
    var r = findRestroom(state.selectedId);
    if (!r) {
      state.view = 'list';
      state.selectedId = null;
      view.hidden = true;
      dom.listView.hidden = false;
      clearNode(view);
      return;
    }

    clearNode(view);
    dom.listView.hidden = true;
    view.hidden = false;

    var s = statsFor(r.id);
    var rvList = reviewsOf(r.id);
    var sampleCountInList = rvList.filter(function (x) { return x.isSample; }).length;

    /* 뒤로 가기 */
    view.appendChild(el('button', {
      type: 'button', class: 'detail-back', attrs: { 'aria-label': '목록으로 돌아가기' },
      onclick: function () { state.view = 'list'; state.selectedId = null; renderAll(); }
    }, '← 목록으로'));

    /* 제목 + 배지 */
    view.appendChild(el('div', { class: 'detail-head' },
      el('h2', { class: 'detail-title', text: r.name }),
      el('div', { class: 'detail-badges' },
        el('span', { class: 'badge badge-type', text: typeLabelOf(r) }),
        el('span', { class: 'badge ' + (ACCESS_BADGE[r.access] || 'badge-unknown'), text: ACCESS[r.access] || '출입 정보 미확인' }),
        r.isSeed
          ? el('span', { class: 'badge badge-seed', text: '초기 등록' })
          : el('span', { class: 'badge badge-open', text: '사용자 등록' }),
        s.sampleCount > 0 ? el('span', { class: 'badge badge-sample', text: '샘플 포함' }) : null
      )
    ));

    /* 기본 정보 */
    var info = el('div', { class: 'detail-info' });
    var addrText = r.address || (r.area ? r.area : '주소 정보 없음');
    info.appendChild(el('div', { class: 'detail-line' },
      el('span', { class: 'line-icon', text: '📍', attrs: { 'aria-hidden': 'true' } }),
      el('span', { class: 'line-text', text: addrText })
    ));
    if (r.area && r.address && r.address.indexOf(r.area) === -1) {
      info.appendChild(el('div', { class: 'detail-line' },
        el('span', { class: 'line-icon', text: '🏘️', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'line-text line-muted', text: '동네: ' + r.area })
      ));
    }
    if (r.memo) {
      info.appendChild(el('div', { class: 'detail-line' },
        el('span', { class: 'line-icon', text: '🏢', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'line-text', text: r.memo })
      ));
    }
    if (state.userLocation) {
      var dist = haversineKm(state.userLocation.lat, state.userLocation.lng, r.lat, r.lng);
      info.appendChild(el('div', { class: 'detail-line' },
        el('span', { class: 'line-icon', text: '🧭', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'line-text line-muted', text: '내 위치에서 약 ' + fmtDistance(dist) })
      ));
    }
    if (r.isSeed) {
      var sourceLabel = r.source || '지도 검색';
      var line = el('div', { class: 'detail-line' },
        el('span', { class: 'line-icon', text: '🔗', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'line-text line-muted' }, '위치 출처: ' + sourceLabel)
      );
      if (r.sourceUrl && /^https?:\/\//.test(r.sourceUrl)) {
        line.lastChild.appendChild(document.createTextNode(' · '));
        line.lastChild.appendChild(el('a', {
          href: r.sourceUrl, target: '_blank', rel: 'noopener noreferrer', text: '지도에서 보기'
        }));
      }
      info.appendChild(line);
    } else {
      info.appendChild(el('div', { class: 'detail-line' },
        el('span', { class: 'line-icon', text: '✍️', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'line-text line-muted', text: '방문자가 등록한 위치 · ' + fmtDate(r.createdAt) })
      ));
    }
    view.appendChild(info);

    /* 액션 버튼 */
    view.appendChild(el('div', { class: 'detail-actions' },
      el('button', {
        type: 'button', class: 'btn btn-primary', text: '✍️ 리뷰 작성',
        onclick: function () { openReviewModal(r); }
      }),
      el('button', {
        type: 'button', class: 'btn btn-secondary', text: '🗺️ 지도에서 보기',
        onclick: function () {
          if (!map) { toast('지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', 'warn'); return; }
          if (isMobile()) setSheetExpanded(false);
          map.setView([r.lat, r.lng], Math.max(map.getZoom(), 17), { animate: true });
        }
      })
    ));

    /* 방문자 신고 버튼 (화장실 상세 카드) */
    view.appendChild(el('div', { class: 'detail-report-row' },
      el('button', {
        type: 'button', class: 'report-btn', id: 'reportRestroomBtn',
        text: '🚩 이 화장실 신고',
        attrs: { 'aria-label': r.name + ' 화장실 신고하기' },
        onclick: function () { openReportModal('restroom', r.id, r.name); }
      })
    ));

    /* 요약 박스 */
    var summary = el('div', { class: 'summary-box' });
    var summaryTop = el('div', { class: 'summary-top' });
    summaryTop.appendChild(el('div', { class: 'summary-score' },
      el('span', { class: 'summary-num' + (s.count ? '' : ' is-empty'), text: s.count ? s.avg.toFixed(1) : '–' }),
      el('span', { class: 'summary-of', text: s.count ? '/ 5.0' : '미평가' })
    ));
    var side = el('div', { class: 'summary-side' });
    side.appendChild(s.count ? buildStars(s.avg, 'summary-stars') : el('span', { class: 'summary-stars' }, '☆☆☆☆☆'));
    var countText = '리뷰 ' + s.count + '개';
    if (s.sampleCount > 0) countText += ' (체험용 샘플 ' + s.sampleCount + '개 포함)';
    side.appendChild(el('div', { class: 'summary-count', text: countText }));
    side.appendChild(el('div', {
      class: 'summary-desc',
      text: s.count ? ratingBandLabel(s) : '아직 리뷰가 없어 평점이 없어요. 첫 리뷰를 남겨 주세요.'
    }));
    summaryTop.appendChild(side);
    summary.appendChild(summaryTop);

    if (s.count > 0) {
      var bars = el('div', { class: 'dist-bars', attrs: { 'aria-label': '별점 분포' } });
      for (var star = 5; star >= 1; star--) {
        var n = s.dist[star - 1];
        var pct = Math.round((n / s.count) * 100);
        bars.appendChild(el('div', { class: 'dist-row' },
          el('span', { class: 'dist-label', text: star + '점' }),
          el('span', { class: 'dist-track' },
            el('span', { class: 'dist-fill', attrs: { style: 'width:' + pct + '%' } })
          ),
          el('span', { class: 'dist-count', text: String(n) })
        ));
      }
      summary.appendChild(bars);

      var tagKeys = Object.keys(s.tagCounts).sort(function (a, b) { return s.tagCounts[b] - s.tagCounts[a]; });
      if (tagKeys.length) {
        var tagWrap = el('div', { class: 'tag-stats', attrs: { 'aria-label': '리뷰 태그 집계' } });
        tagKeys.forEach(function (k) {
          tagWrap.appendChild(el('span', { class: 'pill-tag', text: (TAG_LABEL[k] || k) + ' ' + s.tagCounts[k] }));
        });
        summary.appendChild(tagWrap);
      }
    }
    view.appendChild(summary);

    /* 안내 배너 */
    if (r.isSeed) {
      view.appendChild(el('div', { class: 'notice notice--seed' },
        el('span', { class: 'notice-icon', text: '📌', attrs: { 'aria-hidden': 'true' } }),
        el('span', {
          text: s.count
            ? '초기 등록 위치(지도 검색으로 확인한 위치·주소)예요. 출입 방식 등 일부 정보는 아직 확인되지 않았고, 평점은 방문자 리뷰로 만들어집니다.'
            : '초기 등록 위치예요. 지도 검색으로 확인한 위치·주소만 등록되어 있고 청결도·출입 방식은 아직 확인되지 않았어요. 첫 리뷰를 남겨 주세요.'
        })
      ));
    }
    if (sampleCountInList > 0) {
      view.appendChild(el('div', { class: 'notice notice--sample' },
        el('span', { class: 'notice-icon', text: '🧪', attrs: { 'aria-hidden': 'true' } }),
        el('span', null,
          '이 화장실의 평점·태그에는 체험용 샘플 리뷰 ' + sampleCountInList + '개가 포함되어 있어요. 실제 이용자 리뷰가 아닙니다. ',
          el('button', { type: 'button', class: 'btn-link', text: '샘플 끄기', onclick: function () { setSampleMode(false); } })
        )
      ));
    }

    /* 최근 비밀번호 힌트 */
    var hintReview = null;
    for (var i = 0; i < rvList.length; i++) {
      if (rvList[i].passwordHint) { hintReview = rvList[i]; break; }
    }
    if (hintReview) {
      view.appendChild(el('div', { class: 'notice notice--hint' },
        el('span', { class: 'notice-icon', text: '🔑', attrs: { 'aria-hidden': 'true' } }),
        el('span', {
          text: '최근 비밀번호 힌트: ' + hintReview.passwordHint +
            (hintReview.isSample ? ' (체험용 샘플)' : '') +
            ' — 참고용으로만 사용하고, 상가·매장 보안상 민감한 정보는 공유하지 마세요.'
        })
      ));
    }

    /* 리뷰 목록 */
    var section = el('section', { class: 'review-section', attrs: { 'aria-label': '리뷰 목록' } });
    section.appendChild(el('div', { class: 'review-heading' },
      el('h3', { text: '리뷰 ' + s.count + '개' }),
      el('button', { type: 'button', class: 'text-btn', text: '＋ 리뷰 작성', onclick: function () { openReviewModal(r); } })
    ));
    if (!rvList.length) {
      section.appendChild(el('div', { class: 'empty' },
        el('div', { class: 'empty-icon', text: '💬', attrs: { 'aria-hidden': 'true' } }),
        el('div', { class: 'empty-title', text: '아직 리뷰가 없어요' }),
        el('div', { class: 'empty-desc', text: '다녀와서 청결도와 특징을 첫 리뷰로 남겨 주세요.' })
      ));
    } else {
      rvList.forEach(function (rv) { section.appendChild(buildReviewNode(rv)); });
    }
    view.appendChild(section);
  }

  /* ======================================================================== */
  /* 지도 장소 검색 (OpenStreetMap · Photon / Nominatim)                      */
  /* ------------------------------------------------------------------------ */
  /* · 등록된 화장실(filters)과 별개로, 검색어로 실제 장소를 찾아 보여 줍니다.   */
  /* · Photon(빠른 자동완성용) + Nominatim(정확한 지명 매칭)을 함께 조회해 합칩니다.*/
  /* · 결과는 모두 textContent/DOM API로만 그립니다.                           */
  /* ======================================================================== */

  var PLACE_SEARCH = {
    debounceMs: 450,
    minChars: 2,
    maxResults: 10,
    zoom: 12,
    photonUrl: 'https://photon.komoot.io/api/',
    nominatimUrl: 'https://nominatim.openstreetmap.org/search',
    nominatimMinGapMs: 1100,
    kakaoUrl: (typeof CFG.KAKAO_SEARCH_URL === 'string') ? CFG.KAKAO_SEARCH_URL : '',
    kakaoTimeoutMs: 6500,
    cache: {},
    cacheOrder: [],
    cacheLimit: 30,
    seq: 0,
    lastNomAt: 0,
    timer: null
  };

  /* 등록·장소 검색 좌표 범위 (전국 · 제주 마라도 33.11°N 포함) — supabase_schema.sql과 같습니다. */
  var KR_BOUNDS = { latMin: 33.0, latMax: 39.5, lngMin: 124.0, lngMax: 132.0 };

  function isInKorea(lat, lng) {
    return isFinite(lat) && isFinite(lng) &&
      lat >= KR_BOUNDS.latMin && lat <= KR_BOUNDS.latMax &&
      lng >= KR_BOUNDS.lngMin && lng <= KR_BOUNDS.lngMax;
  }

  /* 장소 검색 거리 기준: 내 위치 → 현재 지도 중심 → 기본 중심 순 */
  function placeSearchCenter() {
    if (state.userLocation) return { lat: state.userLocation.lat, lng: state.userLocation.lng };
    if (map) {
      var c = map.getCenter();
      return { lat: c.lat, lng: c.lng };
    }
    var d = (Array.isArray(CFG.DEFAULT_CENTER) && CFG.DEFAULT_CENTER.length === 2) ? CFG.DEFAULT_CENTER : [37.3155, 126.8335];
    return { lat: d[0], lng: d[1] };
  }

  var placeMarker = null;
  var placePopup = null;

  /* OSM 값 → 앱 유형 추정 */
  var PLACE_TYPE_RULES = {
    cafe: 'cafe', restaurant: 'cafe', fast_food: 'cafe', food_court: 'cafe', bakery: 'cafe', ice_cream: 'cafe',
    bar: 'cafe', pub: 'cafe', biergarten: 'cafe',
    department_store: 'mall', mall: 'mall', supermarket: 'mall', wholesale: 'mall',
    train_station: 'station', station: 'station', halt: 'station', tram_stop: 'station', subway_entrance: 'station',
    bus_station: 'station', ferry_terminal: 'station', aerodrome: 'station',
    park: 'park', garden: 'park', playground: 'park', recreation_ground: 'park', pitch: 'park', dog_park: 'park',
    nature_reserve: 'park', wood: 'park', meadow: 'park',
    townhall: 'gov', library: 'gov', school: 'gov', university: 'gov', college: 'gov', kindergarten: 'gov',
    post_office: 'gov', police: 'gov', fire_station: 'gov', community_centre: 'gov', social_facility: 'gov',
    public_building: 'gov', government: 'gov', courthouse: 'gov',
    toilets: 'public'
  };

  /* 유형 추정에 안 잡힌 장소는 '기타 (직접 입력)'의 이름으로 쓸 한국어 라벨 */
  var PLACE_LABEL_KO = {
    hospital: '병원', clinic: '의원', doctors: '의원', dentist: '치과', pharmacy: '약국',
    hotel: '숙박시설', motel: '숙박시설', guest_house: '숙박시설',
    museum: '박물관', gallery: '미술관', theatre: '극장', cinema: '영화관', attraction: '명소',
    fitness_centre: '헬스장', gym: '헬스장', sports_centre: '체육시설', stadium: '경기장',
    fuel: '주유소', parking: '주차장', bank: '은행', atm: 'ATM',
    place_of_worship: '종교시설', office: '사무실', convenience: '편의점', hairdresser: '미용실',
    launderette: '빨래방', dry_cleaning: '세탁소', kindergarten_ground: '유치원', playground_ground: '놀이터',
    information: '안내소'
  };

  /* 검색 결과에서 뺄 종류(정류장·교차로 같은 길찾기 보조 요소) */
  var PLACE_SKIP_TYPES = {
    bus_stop: true, junction: true, traffic_signals: true, crossing: true, street_lamp: true,
    stop: true, stop_position: true, speed_camera: true, milestone: true, guidepost: true, city_limit: true
  };

  function placeQueryText() {
    return String(state.query || '').replace(/\s+/g, ' ').trim();
  }

  function placeSearchReadyToShow() {
    return placeQueryText().length >= PLACE_SEARCH.minChars;
  }

  function placeAddressText(parts) {
    var seen = {};
    var out = [];
    parts.forEach(function (p) {
      var s = typeof p === 'string' ? p.trim() : '';
      if (!s || seen[s]) return;
      seen[s] = true;
      out.push(s);
    });
    return out.join(' ');
  }

  function mapPhotonFeature(feature) {
    if (!feature || !feature.geometry || !Array.isArray(feature.geometry.coordinates)) return null;
    var p = feature.properties || {};
    var lng = Number(feature.geometry.coordinates[0]);
    var lat = Number(feature.geometry.coordinates[1]);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    var streetPart = p.street ? (String(p.street) + (p.housenumber ? ' ' + p.housenumber : '')) : '';
    var name = (typeof p.name === 'string' && p.name.trim()) ? p.name.trim() : (streetPart || placeAddressText([p.city, p.locality, p.district]));
    if (!name) return null;
    var address = placeAddressText([p.state, p.city, p.district, p.locality, streetPart]);
    var id = (p.osm_type && p.osm_id) ? ('osm-' + p.osm_type + p.osm_id) : ('xy-' + Math.round(lat * 100000) + '-' + Math.round(lng * 100000));
    return {
      id: id,
      source: 'OpenStreetMap',
      name: name.slice(0, 60),
      kind: String(p.osm_key || '').toLowerCase(),
      type: String(p.osm_value || '').toLowerCase(),
      city: String(p.city || p.county || '').trim(),
      district: String(p.district || '').trim(),
      area: String(p.locality || p.district || '').trim(),
      address: address,
      lat: lat,
      lng: lng
    };
  }

  function mapNominatimResult(item) {
    if (!item) return null;
    var lat = Number(item.lat);
    var lng = Number(item.lon);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    var addr = item.address || {};
    var road = addr.road ? (String(addr.road) + (addr.house_number ? ' ' + addr.house_number : '')) : '';
    var name = (typeof item.name === 'string' && item.name.trim()) ? item.name.trim()
      : (road || placeAddressText([addr.suburb, addr.city_district, addr.city]));
    if (!name) return null;
    var address = placeAddressText([
      addr.province || addr.state, addr.city, addr.city_district || addr.county,
      addr.suburb || addr.neighbourhood || addr.quarter || addr.village || addr.town, road
    ]);
    if (!address) {
      address = String(item.display_name || '').split(', ').filter(function (part) {
        return part && part !== '대한민국' && !/^\d{5}$/.test(part);
      }).join(' ');
    }
    var id = item.osm_type && item.osm_id ? ('osm-' + item.osm_type + item.osm_id) : ('xy-' + Math.round(lat * 100000) + '-' + Math.round(lng * 100000));
    return {
      id: id,
      source: 'OpenStreetMap',
      name: name.slice(0, 60),
      kind: String(item.category || '').toLowerCase(),
      type: String(item.type || '').toLowerCase(),
      city: String(addr.city || addr.county || '').trim(),
      district: String(addr.city_district || '').trim(),
      area: String(addr.suburb || addr.neighbourhood || addr.quarter || addr.village || addr.town || '').trim(),
      address: address,
      lat: lat,
      lng: lng
    };
  }

  function guessTypeFromPlace(place) {
    var kind = String((place && place.kind) || '').toLowerCase();
    var value = String((place && place.type) || '').toLowerCase();
    var mapped = PLACE_TYPE_RULES[value];
    if (mapped) {
      return {
        type: mapped,
        typeLabel: '',
        access: (mapped === 'cafe' || mapped === 'mall' || mapped === 'retail') ? 'guest' : 'open'
      };
    }
    if (kind === 'shop') return { type: 'retail', typeLabel: '', access: 'guest' };
    var label = PLACE_LABEL_KO[value] || '';
    if (!label && place && place.categoryGroup) label = String(place.categoryGroup);
    if (!label && place && place.category) {
      var segs = String(place.category).split('>');
      label = segs[segs.length - 1].trim();
    }
    if (!label && kind === 'building') label = '건물';
    if (!label && kind === 'place') label = '지역';
    if (!label && kind === 'highway') label = '도로';
    return { type: TYPE_OTHER, typeLabel: label || '기타', access: 'open' };
  }

  function placeCategoryText(place) {
    if (place && place.categoryGroup) return String(place.categoryGroup);
    if (place && place.category) {
      var segs = String(place.category).split('>');
      var lastSeg = segs[segs.length - 1].trim();
      if (lastSeg) return lastSeg;
    }
    var guess = guessTypeFromPlace(place);
    if (guess.type === TYPE_OTHER) return guess.typeLabel;
    return TYPES[guess.type] || '장소';
  }

  function placeTypeIcon(place) {
    var cg = String((place && place.categoryGroup) || '');
    if (cg) {
      if (cg.indexOf('카페') !== -1) return '☕';
      if (cg.indexOf('음식점') !== -1) return '🍽️';
      if (cg.indexOf('지하철') !== -1) return '🚉';
      if (cg.indexOf('기차') !== -1 || cg.indexOf('버스') !== -1) return '🚌';
      if (cg.indexOf('공항') !== -1) return '✈️';
      if (cg.indexOf('공원') !== -1) return '🌳';
      if (cg.indexOf('마트') !== -1 || cg.indexOf('백화점') !== -1 || cg.indexOf('편의점') !== -1 || cg.indexOf('도소매') !== -1) return '🛍️';
      if (cg.indexOf('병원') !== -1 || cg.indexOf('약국') !== -1) return '🏥';
      if (cg.indexOf('은행') !== -1) return '🏦';
      if (cg.indexOf('주차') !== -1) return '🅿️';
      if (cg.indexOf('숙박') !== -1) return '🏨';
      if (cg.indexOf('관공서') !== -1 || cg.indexOf('도서관') !== -1 || cg.indexOf('공공') !== -1) return '🏛️';
    }
    var value = String((place && place.type) || '').toLowerCase();
    var kind = String((place && place.kind) || '').toLowerCase();
    if (value === 'cafe' || value === 'restaurant' || value === 'fast_food' || value === 'bakery') return '☕';
    if (value === 'train_station' || value === 'station' || value === 'halt' || value === 'subway_entrance' || value === 'bus_station') return '🚉';
    if (value === 'park' || value === 'garden' || value === 'playground') return '🌳';
    if (value === 'library' || value === 'townhall' || value === 'hospital' || value === 'clinic') return '🏛️';
    if (value === 'department_store' || value === 'supermarket' || value === 'mall' || kind === 'shop') return '🛍️';
    return '📍';
  }

  function fetchJsonWithTimeout(url, ms) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) timer = setTimeout(function () { controller.abort(); }, ms || 8000);
    return fetch(url, { method: 'GET', signal: controller ? controller.signal : undefined }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      return data;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  /* 카카오 로컬(category_group_name) → 기존 앱 유형 추정에 쓰는 OSM 값 매핑 */
  var KAKAO_GROUP_RULE = {
    '카페': { kind: 'amenity', type: 'cafe' },
    '음식점': { kind: 'amenity', type: 'restaurant' },
    '주점': { kind: 'amenity', type: 'bar' },
    '지하철역': { kind: 'railway', type: 'station' },
    '기차역': { kind: 'railway', type: 'train_station' },
    '버스터미널': { kind: 'amenity', type: 'bus_station' },
    '공항': { kind: 'aeroway', type: 'aerodrome' },
    '대형마트': { kind: 'shop', type: 'supermarket' },
    '백화점': { kind: 'shop', type: 'department_store' },
    '편의점': { kind: 'shop', type: 'convenience' },
    '도소매': { kind: 'shop', type: '' },
    '병원': { kind: 'amenity', type: 'hospital' },
    '약국': { kind: 'amenity', type: 'pharmacy' },
    '은행': { kind: 'amenity', type: 'bank' },
    '주차장': { kind: 'amenity', type: 'parking' },
    '공공기관': { kind: 'amenity', type: 'townhall' },
    '도서관': { kind: 'amenity', type: 'library' },
    '공원': { kind: 'leisure', type: 'park' },
    '학교': { kind: 'amenity', type: 'school' },
    '대학교': { kind: 'amenity', type: 'university' },
    '학원': { kind: 'amenity', type: 'school' },
    '숙박': { kind: 'tourism', type: 'hotel' },
    '영화관': { kind: 'amenity', type: 'cinema' },
    '미술관': { kind: 'tourism', type: 'gallery' },
    '박물관': { kind: 'tourism', type: 'museum' },
    '체육시설': { kind: 'leisure', type: 'sports_centre' },
    '문화시설': { kind: 'amenity', type: 'theatre' },
    '관광명소': { kind: 'tourism', type: 'attraction' }
  };

  function mapKakaoResult(item) {
    if (!item) return null;
    var lat = Number(item.lat);
    var lng = Number(item.lng);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    var name = String(item.name || '').trim();
    if (!name) return null;
    var group = String(item.categoryGroup || '').trim();
    var rule = KAKAO_GROUP_RULE[group] || null;
    var address = String(item.roadAddress || item.address || '').trim();
    var placeId = '';
    if (item.placeUrl) {
      var mm = String(item.placeUrl).match(/(\d+)\s*$/);
      if (mm) placeId = mm[1];
    }
    var id = placeId ? ('kakao-' + placeId) : ('kakao-' + Math.round(lat * 100000) + '-' + Math.round(lng * 100000));
    var distM = (item.distance === null || typeof item.distance === 'undefined') ? null : Number(item.distance);
    return {
      id: id,
      source: 'Kakao Map',
      name: name.slice(0, 60),
      kind: rule ? rule.kind : 'kakao',
      type: rule ? rule.type : '',
      categoryGroup: group,
      category: String(item.category || ''),
      city: '',
      district: '',
      area: '',
      address: address,
      lat: lat,
      lng: lng,
      distanceM: (isFinite(distM) ? distM : null)
    };
  }

  /* 카카오 로컬 키워드 검색 — Supabase Edge Function 프록시(kakao-search) 호출 */
  function fetchKakaoPlaces(query, center) {
    var url = PLACE_SEARCH.kakaoUrl + '?query=' + encodeURIComponent(query) + '&size=10';
    if (center && isFinite(center.lat) && isFinite(center.lng)) {
      url += '&x=' + center.lng.toFixed(5) + '&y=' + center.lat.toFixed(5);
    }
    return fetchJsonWithTimeout(url, PLACE_SEARCH.kakaoTimeoutMs).then(function (data) {
      var list = (data && Array.isArray(data.results)) ? data.results : [];
      var places = list.map(mapKakaoResult).filter(Boolean);
      if (!places.length) throw new Error('kakao_empty');
      return { list: places, mode: (data && data.meta && data.meta.mode) ? String(data.meta.mode) : '' };
    });
  }

  /* 카카오 결과는 이미 관련도순/주변 거리순으로 정렬돼 있으므로 그 순서를 유지합니다. */
  function prepareKakaoPlaces(list, center) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (p) {
      if (!p || !isInKorea(p.lat, p.lng)) return;
      var key = placeResultKey(p);
      if (seen[key]) return;
      seen[key] = true;
      p.distanceKm = (p.distanceM !== null && isFinite(p.distanceM))
        ? (p.distanceM / 1000)
        : haversineKm(center.lat, center.lng, p.lat, p.lng);
      out.push(p);
    });
    return out.slice(0, PLACE_SEARCH.maxResults);
  }

  function fetchPhotonPlaces(query, center) {
    /* Photon은 브라우저의 Accept-Language에 따라 영문 지명을 돌려주므로, OSM 원문(한국어)
       이름을 받도록 lang=default를 명시합니다. lat/lon은 전국 결과를 현재 지도 중심·내 위치
       가까운 순으로 정렬하기 위한 위치 편향값입니다. */
    var bias = center || placeSearchCenter();
    var url = PLACE_SEARCH.photonUrl +
      '?q=' + encodeURIComponent(query) +
      '&lat=' + bias.lat.toFixed(4) + '&lon=' + bias.lng.toFixed(4) +
      '&limit=15&zoom=' + PLACE_SEARCH.zoom + '&lang=default';
    return fetchJsonWithTimeout(url, 8000).then(function (data) {
      var feats = (data && Array.isArray(data.features)) ? data.features : [];
      return feats.map(mapPhotonFeature).filter(Boolean);
    });
  }

  function fetchNominatimPlaces(query) {
    /* accept-language 를 헤더가 아닌 쿼리로 넘겨 CORS 사전 요청(preflight)을 피합니다.
       countrycodes=kr 로 전국을 검색합니다. (지역 viewbox 제한 없음) */
    var url = PLACE_SEARCH.nominatimUrl +
      '?format=jsonv2&addressdetails=1&countrycodes=kr&limit=10' +
      '&accept-language=ko&q=' + encodeURIComponent(query);
    return fetchJsonWithTimeout(url, 8000).then(function (data) {
      return (Array.isArray(data) ? data : []).map(mapNominatimResult).filter(Boolean);
    });
  }

  /* Nominatim은 초당 1회 권장 → 앞선 요청이 끝나고 최소 1.1초 뒤에 보내도록 직렬화 */
  var nominatimChain = Promise.resolve();
  function queueNominatim(query) {
    var task = function () {
      var wait = Math.max(0, PLACE_SEARCH.nominatimMinGapMs - (Date.now() - PLACE_SEARCH.lastNomAt));
      return new Promise(function (resolve) { setTimeout(resolve, wait); }).then(function () {
        PLACE_SEARCH.lastNomAt = Date.now();
        return fetchNominatimPlaces(query);
      });
    };
    var p = nominatimChain.then(task, task);
    nominatimChain = p.then(function () {}, function () {});
    return p;
  }

  function placeResultKey(place) {
    return norm(place.name) + '|' + place.lat.toFixed(3) + ',' + place.lng.toFixed(3);
  }

  /* 검색어와 장소 이름이 얼마나 맞는지 봅니다.
     이름이 검색어를 포함하거나(예: '강남역' → '강남역 라면집'), 검색어 글자가 모두 이름에 있으면
     (예: '제주공항' → '제주국제공항') 관련 결과로 봅니다.
     이름만 보고 판단하므로 특정 지역(안산)에 치우치지 않습니다. */
  function isRelevantPlace(place, query) {
    var n = norm(place.name);
    var tokens = String(query || '').split(/\s+/).map(function (t) { return norm(t); })
      .filter(function (t) { return t.length >= 2; });
    var k = tokens.join('');
    if (!k) return true;
    if (n.indexOf(k) !== -1) return true;
    var seen = {};
    var allChars = true;
    for (var i = 0; i < k.length; i++) {
      var ch = k.charAt(i);
      if (seen[ch]) continue;
      seen[ch] = true;
      if (n.indexOf(ch) === -1) { allChars = false; break; }
    }
    if (allChars) return true;
    for (var j = 0; j < tokens.length; j++) {
      if (n.indexOf(tokens[j]) !== -1) return true;
    }
    return false;
  }

  function rankPlaceResults(list, query, center) {
    var all = [];
    list.forEach(function (p) {
      /* 대한민국 범위 밖 장소는 결과에서 제외합니다. */
      if (!isInKorea(p.lat, p.lng)) return;
      p.distanceKm = haversineKm(center.lat, center.lng, p.lat, p.lng);
      all.push(p);
    });
    /* 이름이 검색어와 맞는 곳을 먼저 보여 주고, 맞는 곳이 하나도 없으면 전체를 거리순으로 보여 줍니다. */
    var relevant = all.filter(function (p) { return isRelevantPlace(p, query); });
    var pool = relevant.length ? relevant : all;
    pool.sort(function (a, b) {
      if (Math.abs(a.distanceKm - b.distanceKm) > 0.05) return a.distanceKm - b.distanceKm;
      return a.name.localeCompare(b.name, 'ko');
    });
    return pool.slice(0, PLACE_SEARCH.maxResults);
  }

  function mergePlaceResults(lists, query, center) {
    var seen = {};
    var merged = [];
    lists.forEach(function (list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (p) {
        if (!p || PLACE_SKIP_TYPES[p.type]) return;
        /* '서울특별시' 같은 넓은 행정구역 이름은 결과에서 뺍니다. */
        if (p.kind === 'place' && /^(city|county|state|region|country|municipality)$/.test(p.type)) return;
        var key = placeResultKey(p);
        if (seen[key]) return;
        seen[key] = true;
        merged.push(p);
      });
    });
    return rankPlaceResults(merged, query, center);
  }

  function cachePlaceResults(key, list) {
    if (!Object.prototype.hasOwnProperty.call(PLACE_SEARCH.cache, key)) {
      PLACE_SEARCH.cacheOrder.push(key);
      while (PLACE_SEARCH.cacheOrder.length > PLACE_SEARCH.cacheLimit) {
        var old = PLACE_SEARCH.cacheOrder.shift();
        delete PLACE_SEARCH.cache[old];
      }
    }
    PLACE_SEARCH.cache[key] = list;
  }

  function removePlaceMarker() {
    if (placePopup && map) {
      try { map.closePopup(placePopup); } catch (e) { /* 무시 */ }
    }
    if (placeMarker && map) {
      try { map.removeLayer(placeMarker); } catch (e) { /* 무시 */ }
    }
    placeMarker = null;
    placePopup = null;
  }

  function cancelPlaceSearch() {
    if (PLACE_SEARCH.timer) {
      clearTimeout(PLACE_SEARCH.timer);
      PLACE_SEARCH.timer = null;
    }
    PLACE_SEARCH.seq += 1;
    state.placeStatus = 'idle';
    state.placeQuery = '';
    state.placeResults = [];
    state.placeError = '';
    state.placeSelectedId = null;
    state.placeProvider = '';
    state.placeSortMode = '';
    removePlaceMarker();
  }

  function schedulePlaceSearch() {
    if (PLACE_SEARCH.timer) {
      clearTimeout(PLACE_SEARCH.timer);
      PLACE_SEARCH.timer = null;
    }
    var q = placeQueryText();
    if (q.length < PLACE_SEARCH.minChars) {
      if (state.placeStatus !== 'idle' || state.placeResults.length || state.placeSelectedId) {
        cancelPlaceSearch();
      }
      return;
    }
    if (q !== state.placeQuery) {
      PLACE_SEARCH.seq += 1;
      state.placeQuery = q;
      state.placeStatus = 'loading';
      state.placeResults = [];
      state.placeError = '';
      state.placeSelectedId = null;
      removePlaceMarker();
    }
    PLACE_SEARCH.timer = setTimeout(function () {
      PLACE_SEARCH.timer = null;
      runPlaceSearch(placeQueryText());
    }, PLACE_SEARCH.debounceMs);
  }

  function runPlaceSearch(query) {
    var q = String(query || '').replace(/\s+/g, ' ').trim();
    if (q.length < PLACE_SEARCH.minChars) {
      cancelPlaceSearch();
      renderAll();
      return;
    }
    var center = placeSearchCenter();
    var key = norm(q) + '@' + center.lat.toFixed(2) + ',' + center.lng.toFixed(2);
    if (Object.prototype.hasOwnProperty.call(PLACE_SEARCH.cache, key)) {
      var cachedList = PLACE_SEARCH.cache[key];
      PLACE_SEARCH.seq += 1;
      state.placeQuery = q;
      state.placeStatus = 'done';
      state.placeResults = cachedList;
      state.placeError = '';
      state.placeSelectedId = null;
      state.placeProvider = (cachedList && cachedList.length && cachedList[0].source === 'Kakao Map') ? 'kakao' : 'osm';
      state.placeSortMode = '';
      removePlaceMarker();
      renderAll();
      return;
    }

    var seq = ++PLACE_SEARCH.seq;
    state.placeQuery = q;
    state.placeStatus = 'loading';
    state.placeError = '';
    state.placeResults = [];
    state.placeSelectedId = null;
    removePlaceMarker();
    renderAll();

    /* 1순위: 카카오 로컬 검색 프록시(kakao-search) → 장애·미응답 시에만 기존 OSM으로 폴백 */
    function searchWithOsm() {
      return Promise.all([
        fetchPhotonPlaces(q, center).catch(function () { return null; }),
        queueNominatim(q).catch(function () { return null; })
      ]).then(function (results) {
        var anyOk = results.some(function (r) { return Array.isArray(r); });
        if (!anyOk) {
          return { ok: false, error: '장소 검색 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.' };
        }
        return { ok: true, places: mergePlaceResults(results, q, center), provider: 'osm', mode: '' };
      });
    }

    var searchTask = PLACE_SEARCH.kakaoUrl
      ? fetchKakaoPlaces(q, center).then(function (res) {
          return { ok: true, places: prepareKakaoPlaces(res.list, center), provider: 'kakao', mode: res.mode || '' };
        }, function () {
          return searchWithOsm();
        })
      : searchWithOsm();

    searchTask.then(function (res) {
      if (seq !== PLACE_SEARCH.seq) return;
      if (!res || !res.ok) {
        state.placeStatus = 'error';
        state.placeError = (res && res.error) || '장소를 검색하지 못했어요. 잠시 후 다시 시도해 주세요.';
        renderAll();
        return;
      }
      cachePlaceResults(key, res.places);
      state.placeStatus = 'done';
      state.placeResults = res.places;
      state.placeProvider = res.provider;
      state.placeSortMode = res.mode;
      renderAll();
    }).catch(function () {
      if (seq !== PLACE_SEARCH.seq) return;
      state.placeStatus = 'error';
      state.placeError = '장소를 검색하지 못했어요. 잠시 후 다시 시도해 주세요.';
      renderAll();
    });
  }

  function findPlaceResult(id) {
    for (var i = 0; i < state.placeResults.length; i++) {
      if (state.placeResults[i].id === id) return state.placeResults[i];
    }
    return null;
  }

  function showPlaceOnMap(place) {
    if (!map || typeof window.L === 'undefined') return;
    removePlaceMarker();
    var latlng = [place.lat, place.lng];
    var icon = window.L.divIcon({
      className: 'place-pin-wrap',
      html: '<span class="place-pin">🔍</span>',
      iconSize: [38, 38],
      iconAnchor: [19, 38],
      popupAnchor: [0, -34]
    });
    placeMarker = window.L.marker(latlng, {
      icon: icon, title: place.name, alt: place.name, keyboard: false, zIndexOffset: 1500
    }).addTo(map);

    var popupNode = el('div', { class: 'place-popup' },
      el('strong', { class: 'place-popup-name', text: place.name }),
      place.address ? el('span', { class: 'place-popup-addr', text: place.address }) : null,
      el('button', {
        type: 'button', class: 'btn btn-primary btn-sm place-popup-btn', text: '여기에 화장실 등록',
        onclick: function () { addRestroomFromPlace(place); }
      })
    );
    placePopup = window.L.popup({
      closeButton: true, autoPan: true, maxWidth: 280, offset: [0, -4], className: 'place-popup-wrap'
    }).setLatLng(latlng).setContent(popupNode);
    map.openPopup(placePopup);
    map.flyTo(latlng, 17, { duration: 0.7 });
  }

  function selectPlace(id) {
    var place = findPlaceResult(id);
    if (!place) return;
    state.placeSelectedId = id;
    state.view = 'list';
    state.selectedId = null;
    if (isMobile()) setSheetExpanded(false);
    renderAll();
    showPlaceOnMap(place);
  }

  function addRestroomFromPlace(place) {
    if (!place) return;
    var guess = guessTypeFromPlace(place);
    if (map) { try { map.closePopup(); } catch (e) { /* 무시 */ } }
    openAddRestroomModal({
      lat: place.lat,
      lng: place.lng,
      prefill: {
        name: place.name,
        address: place.address,
        area: place.area,
        type: guess.type,
        typeLabel: guess.typeLabel,
        access: guess.access
      }
    });
  }

  function placeSourceLabel() {
    if (state.placeProvider === 'kakao') {
      return state.placeSortMode === 'nearby' ? '카카오맵 검색 · 주변 거리순' : '카카오맵 검색 · 정확도순';
    }
    return 'OpenStreetMap 검색 · 거리순';
  }

  function makePlaceSearchSection() {
    var query = placeQueryText();
    if (query.length < PLACE_SEARCH.minChars) return null;

    var wrap = el('section', { class: 'place-section', attrs: { 'aria-label': '지도에서 찾은 장소' } });
    wrap.appendChild(el('div', { class: 'place-head' },
      el('span', { class: 'place-title', text: '🧭 지도에서 찾은 장소' }),
      el('span', { class: 'place-source', text: placeSourceLabel() })
    ));

    if (state.placeStatus === 'loading') {
      wrap.appendChild(el('div', { class: 'place-status', attrs: { role: 'status' } },
        el('span', { class: 'place-spinner', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: '“' + query + '” 주변 장소를 찾고 있어요…' })
      ));
      return wrap;
    }

    if (state.placeStatus === 'error') {
      wrap.appendChild(el('div', { class: 'place-empty', attrs: { role: 'alert' } },
        el('span', { text: state.placeError || '장소를 검색하지 못했어요.' }),
        ' ',
        el('button', { type: 'button', class: 'btn-link place-retry', text: '다시 찾기', onclick: function () { runPlaceSearch(placeQueryText()); } })
      ));
      return wrap;
    }

    if (state.placeStatus !== 'done') {
      wrap.appendChild(el('div', { class: 'place-status', attrs: { role: 'status' } },
        el('span', { class: 'place-spinner', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: '“' + query + '” 주변 장소를 찾고 있어요…' })
      ));
      return wrap;
    }

    if (!state.placeResults.length) {
      wrap.appendChild(el('div', { class: 'place-empty',
        text: '“' + query + '”에 대한 장소를 찾지 못했어요. 다른 이름(예: 강남역, 스타벅스)으로 찾아보세요.'
      }));
      return wrap;
    }

    state.placeResults.forEach(function (place) {
      var selected = state.placeSelectedId === place.id;
      var item = el('div', { class: 'place-item' + (selected ? ' is-selected' : '') });

      item.appendChild(el('button', {
        type: 'button', class: 'place-card',
        attrs: { 'aria-pressed': selected ? 'true' : 'false' },
        onclick: function () { selectPlace(place.id); }
      },
        el('span', { class: 'place-icon', text: placeTypeIcon(place), attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'place-main' },
          el('span', { class: 'place-name-row' },
            el('span', { class: 'place-name', text: place.name }),
            el('span', { class: 'place-cat', text: placeCategoryText(place) })
          ),
          place.address ? el('span', { class: 'place-addr', text: place.address }) : null
        ),
        el('span', { class: 'place-dist', text: fmtDistance(place.distanceKm) })
      ));

      if (selected) {
        item.appendChild(el('div', { class: 'place-actions' },
          el('span', { class: 'place-selected-note', text: '지도에 표시했어요. 이 위치에 화장실을 등록할까요?' }),
          el('button', {
            type: 'button', class: 'btn btn-primary btn-sm place-register', text: '여기에 화장실 등록',
            onclick: function () { addRestroomFromPlace(place); }
          })
        ));
      }

      wrap.appendChild(item);
    });

    wrap.appendChild(el('p', {
      class: 'place-note',
      text: state.placeProvider === 'kakao'
        ? '장소 검색 결과는 카카오 지도 데이터예요. 실제 영업·개방 여부는 현장에서 확인해 주세요.'
        : '장소 검색 결과는 OpenStreetMap 데이터예요. 실제 영업·개방 여부는 현장에서 확인해 주세요.'
    }));
    return wrap;
  }

  /* ======================================================================== */
  /* 렌더링: 전체                                                             */
  /* ======================================================================== */

  function renderAll() {
    rebuildStats();
    var list = getFilteredList();
    renderControls(list);
    renderList(list);
    renderDetail();
    renderMarkers(list);
    updateSheetPeek();
  }

  function selectRestroom(id) {
    var r = findRestroom(id);
    if (!r) return;
    state.selectedId = id;
    state.view = 'detail';
    if (isMobile()) setSheetExpanded(true);
    renderAll();
    focusOnRestroom(r);
  }

  function setViewList() {
    state.view = 'list';
    state.selectedId = null;
    renderAll();
  }

  function resetAllFilters() {
    state.query = '';
    state.filters = {};
    dom.searchInput.value = '';
    state.view = 'list';
    state.selectedId = null;
    cancelPlaceSearch();
    renderAll();
  }

  function setSampleMode(on) {
    if (state.sampleOn === !!on) return;
    state.sampleOn = !!on;
    if (state.sampleOn) toast('체험용 샘플 리뷰가 표시됩니다. 실제 이용자 리뷰가 아니며 저장되지 않아요.', 'info', 4200);
    else toast('체험용 샘플 리뷰를 껐어요.', 'info');
    renderAll();
  }

  /* ======================================================================== */
  /* 모바일 드로어                                                            */
  /* ======================================================================== */

  function updateSheetPeek() {
    var root = document.documentElement;
    if (!dom.panel || !isMobile()) {
      if (dom.panel) dom.panel.style.removeProperty('--sheet-peek');
      root.style.removeProperty('--sheet-peek');
      return;
    }
    var peek = Math.ceil((dom.sheetHandle ? dom.sheetHandle.offsetHeight : 28) + (dom.panelControls ? dom.panelControls.offsetHeight : 150));
    dom.panel.style.setProperty('--sheet-peek', peek + 'px');
    root.style.setProperty('--sheet-peek', peek + 'px');
  }

  function setSheetExpanded(expanded) {
    if (!isMobile()) {
      state.sheetExpanded = false;
      dom.panel.classList.remove('sheet-expanded');
      return;
    }
    state.sheetExpanded = !!expanded;
    dom.panel.classList.toggle('sheet-expanded', state.sheetExpanded);
    dom.sheetHandle.setAttribute('aria-expanded', state.sheetExpanded ? 'true' : 'false');
    dom.sheetLabel.textContent = state.sheetExpanded ? '아래로 접기' : '목록 · 필터 보기';
  }

  /* ======================================================================== */
  /* 리뷰 작성 모달                                                           */
  /* ======================================================================== */

  function openReviewModal(r) {
    var formState = { rating: 0, smell: 'ok', tags: {}, submitting: false };

    var starValue = el('span', { class: 'star-value', text: '별점을 선택해 주세요' });
    var starBtns = [];
    var starRow = el('div', { class: 'star-input', attrs: { role: 'radiogroup', 'aria-label': '청결도 별점' } });

    function updateStars(v) {
      starBtns.forEach(function (btn, idx) {
        btn.classList.toggle('is-on', idx < v);
        btn.classList.toggle('is-hot', idx === v - 1);
        btn.setAttribute('aria-checked', idx === v - 1 ? 'true' : 'false');
      });
      starValue.textContent = STAR_LABELS[v - 1] + ' (' + v + '점)';
      starError.textContent = '';
    }

    for (var i = 1; i <= 5; i++) {
      (function (score) {
        var btn = el('button', {
          type: 'button', class: 'star-btn', text: '★',
          attrs: { role: 'radio', 'aria-checked': 'false', 'aria-label': score + '점 ' + STAR_LABELS[score - 1] },
          onclick: function () { formState.rating = score; updateStars(score); }
        });
        starBtns.push(btn);
        starRow.appendChild(btn);
      })(i);
    }
    starRow.appendChild(starValue);

    var starError = el('p', { class: 'form-error', attrs: { role: 'alert' } });

    /* 냄새 */
    var smellWrap = el('div', { class: 'segmented', attrs: { role: 'group', 'aria-label': '냄새' } });
    ['good', 'ok', 'bad'].forEach(function (key) {
      var btn = el('button', {
        type: 'button', class: 'seg-btn', text: SMELL[key],
        attrs: { 'aria-pressed': key === formState.smell ? 'true' : 'false' },
        onclick: function () {
          formState.smell = key;
          Array.prototype.forEach.call(smellWrap.children, function (child) {
            child.setAttribute('aria-pressed', child === btn ? 'true' : 'false');
          });
        }
      });
      smellWrap.appendChild(btn);
    });

    /* 체크 태그 */
    var tagsWrap = el('div', { class: 'check-chips', attrs: { role: 'group', 'aria-label': '체크 태그' } });
    TAGS.forEach(function (t) {
      var btn = el('button', {
        type: 'button', class: 'check-chip',
        attrs: { 'aria-pressed': 'false' },
        onclick: function () {
          formState.tags[t.id] = !formState.tags[t.id];
          btn.setAttribute('aria-pressed', formState.tags[t.id] ? 'true' : 'false');
        }
      },
        el('span', { class: 'check-mark', text: '✓', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: t.label })
      );
      tagsWrap.appendChild(btn);
    });

    /* 입력 */
    var nickInput = el('input', { type: 'text', class: 'form-input', maxLength: 16, placeholder: '예: 역삼동 주민 (비우면 익명)', autocomplete: 'off' });
    var commentInput = el('textarea', { class: 'form-textarea', maxLength: 200, placeholder: '예: 깨끗하고 냄새가 없어요. 비데도 있어요.', rows: 3 });
    var commentCount = el('p', { class: 'char-count', text: '0 / 200' });
    commentInput.addEventListener('input', function () {
      commentCount.textContent = commentInput.value.length + ' / 200';
    });
    var hintInput = el('input', { type: 'text', class: 'form-input', maxLength: 40, placeholder: '예: 출입구 옆 안내판 참고 (실제 비밀번호는 적지 마세요 · 없으면 비워 두세요)', autocomplete: 'off' });

    var formError = el('p', { class: 'form-error', attrs: { role: 'alert' } });

    var submitBtn = el('button', { type: 'button', class: 'btn btn-primary', text: '리뷰 등록', attrs: { 'data-primary': 'true' } });
    var cancelBtn = el('button', { type: 'button', class: 'btn btn-ghost', text: '취소', onclick: function () { closeModal(); } });

    submitBtn.addEventListener('click', function () {
      if (formState.submitting) return;
      if (formState.rating < 1) {
        starError.textContent = '청결도 별점(1~5점)을 먼저 선택해 주세요.';
        try { starBtns[0].focus(); } catch (e) { /* 무시 */ }
        return;
      }
      formState.submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '등록 중…';
      formError.textContent = '';

      var selectedTags = Object.keys(formState.tags).filter(function (k) { return formState.tags[k]; });
      STORE.addReview({
        restroomId: r.id,
        rating: formState.rating,
        smell: formState.smell,
        tags: selectedTags,
        nickname: nickInput.value,
        comment: commentInput.value,
        passwordHint: hintInput.value
      }).then(function (saved) {
        state.reviews.push(saved);
        closeModal();
        renderAll();
        toast('리뷰가 등록됐어요. 소중한 정보 고마워요!', 'success');
      }).catch(function (err) {
        formState.submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '리뷰 등록';
        var message = (err && err.message) ? err.message : '리뷰를 저장하지 못했어요.';
        formError.textContent = message;
        toast(message, 'error', 4600);
      });
    });

    var content = el('div', null,
      el('div', { class: 'form-field' },
        el('span', { class: 'form-label' }, '청결도 별점 ', el('span', { class: 'required', text: '*' })),
        starRow,
        starError
      ),
      el('div', { class: 'form-field' },
        el('span', { class: 'form-label', text: '냄새' }),
        smellWrap
      ),
      el('div', { class: 'form-field' },
        el('span', { class: 'form-label' }, '체크 태그 ', el('span', { class: 'optional', text: '여러 개 선택 가능' })),
        tagsWrap
      ),
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '닉네임 ', attrs: { for: 'rv-nick' } }, el('span', { class: 'optional', text: '선택 · 기본 익명' })),
        nickInput
      ),
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '한줄평 ', attrs: { for: 'rv-comment' } }, el('span', { class: 'optional', text: '선택' })),
        commentInput,
        commentCount
      ),
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '비밀번호 힌트 ', attrs: { for: 'rv-hint' } }, el('span', { class: 'optional', text: '선택' })),
        hintInput,
        el('p', { class: 'form-help form-help--warn' },
          el('span', { text: '🔒', attrs: { 'aria-hidden': 'true' } }),
          el('span', { text: '실제 출입 비밀번호는 절대 적지 마세요. (기재 금지) 기억하기 쉬운 힌트만 남겨 주세요. 이름·전화번호 등 민감한 개인정보도 적지 마세요.' })
        )
      ),
      formError,
      el('div', { class: 'form-actions' }, cancelBtn, submitBtn)
    );
    nickInput.id = 'rv-nick';
    commentInput.id = 'rv-comment';
    hintInput.id = 'rv-hint';

    openModal(r.name + ' 리뷰 작성', content);
  }

  /* ======================================================================== */
  /* 새 화장실 등록 모달                                                      */
  /* ======================================================================== */

  function openAddRestroomModal(coords) {
    var lat = coords.lat;
    var lng = coords.lng;
    var prefill = (coords && coords.prefill && typeof coords.prefill === 'object') ? coords.prefill : null;

    var nameInput = el('input', { type: 'text', class: 'form-input', maxLength: 40, placeholder: '예: OO상가 2층 화장실', autocomplete: 'off' });
    var areaInput = el('input', { type: 'text', class: 'form-input', maxLength: 20, placeholder: '예: 역삼동', autocomplete: 'off' });
    var addressInput = el('input', { type: 'text', class: 'form-input', maxLength: 80, placeholder: '예: 서울 강남구 테헤란로 000', autocomplete: 'off' });
    var memoInput = el('input', { type: 'text', class: 'form-input', maxLength: 60, placeholder: '예: 2층 엘리베이터 옆', autocomplete: 'off' });
    var typeSelect = el('select', { class: 'form-select' });
    TYPE_OPTIONS.forEach(function (opt) {
      typeSelect.appendChild(el('option', { value: opt.value, text: opt.label }));
    });
    var accessSelect = el('select', { class: 'form-select' },
      el('option', { value: 'open', text: '자유 개방' }),
      el('option', { value: 'password', text: '비밀번호' }),
      el('option', { value: 'guest', text: '손님 전용' })
    );

    /* 기타(직접 입력)일 때만 보이는 유형 이름 입력칸 */
    var typeOtherInput = el('input', {
      type: 'text', class: 'form-input', maxLength: TYPE_LABEL_MAX,
      placeholder: '예: 병원, 스터디카페, 학원 건물, 헬스장 등', autocomplete: 'off'
    });
    var typeOtherCount = el('p', { class: 'char-count', text: '0 / ' + TYPE_LABEL_MAX });
    var typeOtherError = el('p', { class: 'form-error', attrs: { role: 'alert' } });
    var typeOtherField = el('div', { class: 'form-field type-other-field', hidden: true },
      el('label', { class: 'form-label', text: '기타 유형 이름 ', attrs: { for: 'add-type-label' } }, el('span', { class: 'required', text: '*' })),
      typeOtherInput,
      typeOtherCount,
      typeOtherError,
      el('p', { class: 'form-help', text: '유형 이름을 직접 적어 주세요. 최대 ' + TYPE_LABEL_MAX + '자 (예: 병원, 스터디카페, 학원 건물, 헬스장)' })
    );

    function syncTypeOther() {
      var isOther = typeSelect.value === TYPE_OTHER;
      typeOtherField.hidden = !isOther;
      if (!isOther) {
        typeOtherError.textContent = '';
        typeOtherInput.classList.remove('is-invalid');
      }
    }
    typeSelect.addEventListener('change', syncTypeOther);
    typeOtherInput.addEventListener('input', function () {
      typeOtherCount.textContent = typeOtherInput.value.length + ' / ' + TYPE_LABEL_MAX;
      if (typeOtherInput.value.trim()) {
        typeOtherError.textContent = '';
        typeOtherInput.classList.remove('is-invalid');
      }
    });

    var nameError = el('p', { class: 'form-error', attrs: { role: 'alert' } });
    var formError = el('p', { class: 'form-error', attrs: { role: 'alert' } });

    var pickAgainBtn = el('button', {
      type: 'button', class: 'btn btn-ghost', text: '위치 다시 고르기',
      onclick: function () { closeModal(); toast('지도를 클릭하거나 핀을 끌어 위치를 조정한 뒤 [이 위치로 등록]을 눌러 주세요.', 'info'); }
    });
    var submitBtn = el('button', { type: 'button', class: 'btn btn-primary', text: '등록', attrs: { 'data-primary': 'true' } });

    var submitting = false;
    submitBtn.addEventListener('click', function () {
      if (submitting) return;
      var name = nameInput.value.trim();
      if (!name) {
        nameError.textContent = '장소명을 입력해 주세요.';
        nameInput.classList.add('is-invalid');
        try { nameInput.focus(); } catch (e) { /* 무시 */ }
        return;
      }
      nameError.textContent = '';
      nameInput.classList.remove('is-invalid');

      var typeValue = typeSelect.value;
      var typeLabelValue = '';
      if (typeValue === TYPE_OTHER) {
        typeLabelValue = typeOtherInput.value.replace(/\s+/g, ' ').trim().slice(0, TYPE_LABEL_MAX);
        if (!typeLabelValue) {
          typeOtherError.textContent = '기타 유형 이름을 직접 입력해 주세요. (예: 스터디카페)';
          typeOtherInput.classList.add('is-invalid');
          try { typeOtherInput.focus(); } catch (e) { /* 무시 */ }
          toast('기타 유형을 고르셨다면 유형 이름을 직접 입력해 주세요.', 'warn');
          return;
        }
        typeOtherError.textContent = '';
        typeOtherInput.classList.remove('is-invalid');
        typeOtherCount.textContent = typeLabelValue.length + ' / ' + TYPE_LABEL_MAX;
      } else {
        typeOtherError.textContent = '';
        typeOtherInput.classList.remove('is-invalid');
      }

      submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '등록 중…';
      formError.textContent = '';

      STORE.addRestroom({
        name: name,
        area: areaInput.value,
        address: addressInput.value,
        memo: memoInput.value,
        type: typeValue,
        typeLabel: typeLabelValue,
        access: accessSelect.value,
        lat: lat,
        lng: lng
      }).then(function (saved) {
        state.userRestrooms.push(saved);
        state.query = '';
        state.filters = {};
        dom.searchInput.value = '';
        cancelPlaceSearch();
        cancelPickMode();
        closeModal();
        state.view = 'detail';
        state.selectedId = saved.id;
        if (isMobile()) setSheetExpanded(true);
        renderAll();
        focusOnRestroom(saved);
        toast('새 화장실이 등록됐어요. 첫 리뷰도 남겨 보세요!', 'success');
      }).catch(function (err) {
        submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '등록';
        var message = (err && err.message) ? err.message : '화장실을 저장하지 못했어요.';
        formError.textContent = message;
        toast(message, 'error', 4600);
      });
    });

    nameInput.addEventListener('input', function () {
      if (nameInput.value.trim()) {
        nameError.textContent = '';
        nameInput.classList.remove('is-invalid');
      }
    });

    var content = el('div', null,
      el('div', { class: 'form-field' },
        el('div', { class: 'coord-box' },
          el('span', { text: '선택한 위치: ' + lat.toFixed(5) + ', ' + lng.toFixed(5) })
        ),
        el('p', { class: 'form-help', text: '위치를 바꾸려면 이 창을 닫고 지도를 클릭하거나 핀을 끌어 옮긴 뒤 다시 [이 위치로 등록]을 눌러 주세요.' })
      ),
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '장소명 ', attrs: { for: 'add-name' } }, el('span', { class: 'required', text: '*' })),
        nameInput,
        nameError
      ),
      el('div', { class: 'form-row' },
        el('div', { class: 'form-field' },
          el('label', { class: 'form-label', text: '유형', attrs: { for: 'add-type' } }),
          typeSelect
        ),
        el('div', { class: 'form-field' },
          el('label', { class: 'form-label', text: '출입 방식', attrs: { for: 'add-access' } }),
          accessSelect
        )
      ),
      typeOtherField,
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '건물·층수 메모 ', attrs: { for: 'add-memo' } }, el('span', { class: 'optional', text: '선택' })),
        memoInput
      ),
      el('div', { class: 'form-row' },
        el('div', { class: 'form-field' },
          el('label', { class: 'form-label', text: '동네 ', attrs: { for: 'add-area' } }, el('span', { class: 'optional', text: '선택' })),
          areaInput
        ),
        el('div', { class: 'form-field' },
          el('label', { class: 'form-label', text: '주소 ', attrs: { for: 'add-address' } }, el('span', { class: 'optional', text: '선택' })),
          addressInput
        )
      ),
      el('div', { class: 'notice' },
        el('span', { class: 'notice-icon', text: '🔒', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: '상가·매장 보안상 민감한 정보(비밀번호 등)는 적지 마세요. 등록한 위치는 지도에 바로 표시되며 다른 방문자가 리뷰를 남길 수 있어요.' })
      ),
      formError,
      el('div', { class: 'form-actions' }, pickAgainBtn, submitBtn)
    );
    nameInput.id = 'add-name';
    typeSelect.id = 'add-type';
    typeOtherInput.id = 'add-type-label';
    accessSelect.id = 'add-access';
    memoInput.id = 'add-memo';
    areaInput.id = 'add-area';
    addressInput.id = 'add-address';

    /* 지도 장소 검색 결과에서 넘어온 경우: 장소명·주소·동네·유형을 미리 채워 둡니다. */
    if (prefill) {
      if (typeof prefill.name === 'string') nameInput.value = prefill.name.slice(0, 40);
      if (typeof prefill.area === 'string') areaInput.value = prefill.area.slice(0, 20);
      if (typeof prefill.address === 'string') addressInput.value = prefill.address.slice(0, 80);
      if (typeof prefill.memo === 'string') memoInput.value = prefill.memo.slice(0, 60);
      if (typeof prefill.type === 'string' && (TYPES[prefill.type] || prefill.type === TYPE_OTHER)) {
        typeSelect.value = prefill.type;
      }
      if (typeSelect.value === TYPE_OTHER && typeof prefill.typeLabel === 'string') {
        typeOtherInput.value = prefill.typeLabel.slice(0, TYPE_LABEL_MAX);
        typeOtherCount.textContent = typeOtherInput.value.length + ' / ' + TYPE_LABEL_MAX;
      }
      if (typeof prefill.access === 'string' && /^(open|password|guest)$/.test(prefill.access)) {
        accessSelect.value = prefill.access;
      }
      syncTypeOther();
    }

    openModal('새 화장실 등록', content);
  }

  /* ======================================================================== */
  /* 안내 모달                                                                */
  /* ======================================================================== */

  function openInfoModal() {
    var isShared = STORE && STORE.mode === 'supabase';

    var modeBox = el('div', { class: 'info-box' },
      el('strong', { text: isShared ? '지금은 실시간 공유 DB 모드예요. ' : '지금은 로컬 저장 모드예요. ' }),
      isShared
        ? '모든 방문자가 같은 화장실과 리뷰를 공유해요. (Supabase REST 연동)'
        : '화장실·리뷰가 이 브라우저(localStorage)에만 저장돼요. 다른 기기나 다른 방문자와는 공유되지 않아요.'
    );

    var sampleBtn = el('button', {
      type: 'button', class: 'btn btn-secondary btn-sm',
      text: state.sampleOn ? '체험용 샘플 끄기' : '체험용 샘플 보기',
      onclick: function () {
        setSampleMode(!state.sampleOn);
        sampleBtn.textContent = state.sampleOn ? '체험용 샘플 끄기' : '체험용 샘플 보기';
      }
    });

    var content = el('div', null,
      el('div', { class: 'info-section' },
        el('h3', { text: '이 사이트는?' }),
        el('p', { text: '전국 상가·공중화장실의 청결도를 지도에서 확인하고, 다녀온 사람들이 직접 리뷰를 남기는 커뮤니티 지도예요. 카공하러 갈 곳을 고르거나 갑자기 화장실이 급할 때 도움이 되도록 만들었어요.' })
      ),
      el('div', { class: 'info-section' },
        el('h3', { text: '핀 색상 기준 (리뷰 평균 청결도, 5점 만점)' }),
        el('ul', { class: 'info-list' },
          el('li', null, el('i', { class: 'legend-dot legend-dot--green', attrs: { 'aria-hidden': 'true' } }), el('span', { text: '4.0 ~ 5.0  초록 — 쾌적' })),
          el('li', null, el('i', { class: 'legend-dot legend-dot--yellow', attrs: { 'aria-hidden': 'true' } }), el('span', { text: '2.5 ~ 3.9  노랑 — 보통' })),
          el('li', null, el('i', { class: 'legend-dot legend-dot--red', attrs: { 'aria-hidden': 'true' } }), el('span', { text: '1.0 ~ 2.4  빨강 — 주의' })),
          el('li', null, el('i', { class: 'legend-dot legend-dot--gray', attrs: { 'aria-hidden': 'true' } }), el('span', { text: '리뷰 없음  회색 — 미평가 (핀 안에 – 표시)' }))
        ),
        el('p', { class: 'form-help', text: '핀 안에 표시된 숫자는 그 화장실의 리뷰 평균 청결도예요. 리뷰가 없으면 회색으로 표시됩니다.' })
      ),
      el('div', { class: 'info-section' },
        el('h3', { text: '초기 등록 위치 안내' }),
        el('p', { text: '처음부터 지도에 떠 있는 15곳은 ' + (SEED_META.lookedUpAt || '2026-12-25') + '에 Kakao Map·Google Maps 검색(maps places / maps geocode)으로 확인한 실제 위치·주소예요. 실제 이용자 리뷰가 아니거나 확인되지 않은 청결도를 넣지 않았기 때문에 모두 "초기 등록 · 미평가"로 시작합니다.' }),
        el('p', { text: '초기 등록 위치의 출입 방식은 확인된 곳(공중화장실 3곳)만 "자유 개방"으로 표시했고 나머지는 "출입 정보 미확인"이에요. 방문해 보신 분의 리뷰로 채워집니다.' }),
        el('p', { text: '초기 등록 15곳은 모두 경기 안산시(중앙역·고잔역 주변)에 있어요. 다른 지역 화장실은 검색창에 장소명을 입력해 “지도에서 찾은 장소”를 고르거나, 지도를 옮겨 [＋ 화장실 추가]로 등록하면 전국 어디든 표시됩니다.' }),
        el('p', { text: '지도 오른쪽 [◎ 내 위치] 버튼을 누르면 전국 어디서나 내 주변으로 바로 이동하고 “가까운 순” 정렬을 쓸 수 있어요. 검색창에 장소명을 입력하면 카카오 지도(연결이 안 되면 OpenStreetMap)로 전국 장소를 찾아 내 위치(없으면 현재 지도 중심) 기준으로 보여 줍니다.' })
      ),
      el('div', { class: 'info-section' },
        el('h3', { text: '저장 방식' }),
        modeBox,
        el('p', { class: 'form-help', text: '실시간 공유 DB 모드로 바꾸려면 config.js의 SUPABASE_URL과 SUPABASE_ANON_KEY를 채우면 돼요. 자세한 방법은 README.md에 있어요.' })
      ),
      el('div', { class: 'info-section' },
        el('h3', { text: '체험용 샘플 리뷰' }),
        el('p', { text: '아직 리뷰가 없는 상태에서 핀 색상·필터·정렬이 어떻게 보이는지 미리 확인하는 용도예요. 샘플은 화면에만 표시되고 localStorage나 공유 DB에는 저장되지 않아요.' }),
        el('div', { class: 'info-actions' }, sampleBtn)
      ),
      el('div', { class: 'info-section' },
        el('h3', { text: '안전 · 주의' }),
        el('ul', { class: 'info-list' },
          el('li', null, el('span', { text: '· 비밀번호 힌트 등 민감한 정보는 상가·매장 보안을 생각해 최소한만 적어 주세요. 실제 비밀번호는 적지 마세요.' })),
          el('li', null, el('span', { text: '· 리뷰는 익명으로 공개됩니다. 욕설·광고·허위 정보는 운영자가 삭제할 수 있어요.' })),
          el('li', null, el('span', { text: '· "내 위치"는 브라우저가 위치 권한을 허용한 경우에만 사용되며, 위치는 저장되지 않아요.' })),
          el('li', null, el('span', { text: '· 지도 타일: © OpenStreetMap contributors' }))
        )
      ),
      el('div', { class: 'info-section' },
        el('div', { class: 'info-actions' },
          el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '주의사항 팝업 다시 보기', onclick: function () { openNoticeModal(); } }),
          el('button', { type: 'button', class: 'admin-entry-btn', id: 'adminEntryBtn', text: '관리자', onclick: function () { openAdminLoginModal(); } })
        )
      )
    );

    openModal('이용 안내', content);
  }

  /* ======================================================================== */
  /* 접속 시 주의사항 팝업 (민감정보·비밀번호 기재 금지, 법령 안내)             */
  /* ======================================================================== */

  var NOTICE_HIDE_KEY = 'notice_hide_until';
  var NOTICE_HIDE_MS = 24 * 60 * 60 * 1000;

  function readNoticeHideUntil() {
    try {
      var raw = window.localStorage.getItem(NOTICE_HIDE_KEY);
      var n = raw ? Number(raw) : 0;
      return isFinite(n) ? n : 0;
    } catch (e) {
      return 0;
    }
  }

  function writeNoticeHideUntil(ts) {
    try { window.localStorage.setItem(NOTICE_HIDE_KEY, String(ts)); } catch (e) { /* 무시 */ }
  }

  function openNoticeModal() {
    var content = el('div', { class: 'notice-modal' },
      el('div', { class: 'notice-block' },
        el('h3', { text: '① 민감한 개인정보 작성 금지' }),
        el('p', { text: '이름·전화번호·주소·계좌번호·건강/사생활 정보·특정인 얼굴 사진 등 타인이나 본인을 식별할 수 있는 민감한 개인정보는 절대 적지 마세요.' })
      ),
      el('div', { class: 'notice-block' },
        el('h3', { text: '② 화장실 비밀번호 기재 금지' }),
        el('p', { text: '상가·매장의 실제 출입 비밀번호(숫자 조합 등)를 그대로 게시하는 행위를 금지합니다. 무단 공개·공유 시 형법상 업무방해·건조물침입 등의 법적 분쟁으로 이어질 수 있습니다.' })
      ),
      el('div', { class: 'notice-block notice-block--law' },
        el('h3', { text: '③ 관련 법령 및 처벌 가능성' }),
        el('ul', { class: 'notice-law-list' },
          el('li', null,
            el('strong', { text: '개인정보 보호법 제23조·제71조' }),
            el('span', { text: ' — 동의 없는 민감정보 처리 또는 개인정보 누설·부당 제공 시 5년 이하의 징역 또는 5천만 원 이하의 벌금' })
          ),
          el('li', null,
            el('strong', { text: '정보통신망법 제70조 (명예훼손)' }),
            el('span', { text: ' — 비방 목적 사실 적시 3년 이하의 징역 또는 3천만 원 이하의 벌금, 거짓 사실 적시 7년 이하의 징역, 10년 이하의 자격정지 또는 7천만 원 이하의 벌금' })
          )
        )
      ),
      el('p', { class: 'notice-foot', text: '모든 작성 내용은 공익적·객관적 시설 정보 위주로 남겨 주세요. 법령 위반 게시물은 예고 없이 삭제될 수 있습니다.' }),
      el('div', { class: 'notice-actions' },
        el('button', {
          type: 'button', class: 'btn btn-ghost', text: '하루 동안 보지 않기',
          onclick: function () {
            writeNoticeHideUntil(Date.now() + NOTICE_HIDE_MS);
            closeModal();
          }
        }),
        el('button', {
          type: 'button', class: 'btn btn-primary', text: '닫기', attrs: { 'data-primary': 'true' },
          onclick: function () { closeModal(); }
        })
      )
    );

    openModal('⚠️ 이용 전 꼭 확인해 주세요!', content);
    var closeBtn = content.querySelector('button[data-primary="true"]');
    if (closeBtn) {
      setTimeout(function () { try { closeBtn.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } }, 60);
    }
  }

  function maybeShowNoticeModal() {
    if (readNoticeHideUntil() > Date.now()) return false;
    openNoticeModal();
    return true;
  }

  /* ======================================================================== */
  /* 방문자 신고 (화장실 상세 카드 · 리뷰 항목)                                 */
  /* ======================================================================== */

  function openReportModal(targetType, targetId, targetLabel) {
    var formState = { reason: '', submitting: false };

    var reasonError = el('p', { class: 'form-error', attrs: { role: 'alert' } });
    var reasonWrap = el('div', { class: 'report-reasons', attrs: { role: 'radiogroup', 'aria-label': '신고 사유' } });
    var reasonBtns = [];
    REPORT_REASONS.forEach(function (opt) {
      var btn = el('button', {
        type: 'button', class: 'report-reason',
        attrs: { role: 'radio', 'aria-checked': 'false', 'data-reason': opt.value },
        onclick: function () {
          formState.reason = opt.value;
          reasonBtns.forEach(function (b) { b.setAttribute('aria-checked', b === btn ? 'true' : 'false'); });
          reasonError.textContent = '';
        }
      },
        el('span', { class: 'report-reason-dot', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: opt.label })
      );
      reasonBtns.push(btn);
      reasonWrap.appendChild(btn);
    });

    var noteInput = el('textarea', {
      class: 'form-textarea', id: 'report-note', maxLength: 200, rows: 3,
      placeholder: '예: 리뷰에 실제 출입 비밀번호가 그대로 적혀 있어요. (선택)'
    });
    var noteCount = el('p', { class: 'char-count', text: '0 / 200' });
    noteInput.addEventListener('input', function () { noteCount.textContent = noteInput.value.length + ' / 200'; });

    var formError = el('p', { class: 'form-error', id: 'reportFormError', attrs: { role: 'alert' } });
    var submitBtn = el('button', { type: 'button', class: 'btn btn-primary', text: '신고 접수', attrs: { 'data-primary': 'true' } });
    var cancelBtn = el('button', { type: 'button', class: 'btn btn-ghost', text: '취소', onclick: function () { closeModal(); } });

    submitBtn.addEventListener('click', function () {
      if (formState.submitting) return;
      if (!formState.reason) {
        reasonError.textContent = '신고 사유를 하나 선택해 주세요.';
        try { reasonBtns[0].focus(); } catch (e) { /* 무시 */ }
        return;
      }
      formState.submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '접수 중…';
      formError.textContent = '';

      STORE.submitReport({
        targetType: targetType,
        targetId: targetId,
        reason: formState.reason,
        note: noteInput.value
      }).then(function () {
        closeModal();
        toast('신고가 접수됐어요. 운영자가 확인 후 조치할게요.', 'success');
      }).catch(function (err) {
        formState.submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '신고 접수';
        var message = (err && err.message) ? err.message : '신고를 접수하지 못했어요.';
        formError.textContent = message;
        toast(message, (err && err.rateLimited) ? 'warn' : 'error', 4600);
      });
    });

    var content = el('div', null,
      el('div', { class: 'report-target' },
        el('span', { class: 'report-target-icon', text: '🚩', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: '신고 대상: ' + targetLabel })
      ),
      el('div', { class: 'form-field' },
        el('span', { class: 'form-label' }, '신고 사유 ', el('span', { class: 'required', text: '*' })),
        reasonWrap,
        reasonError
      ),
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '메모 ', attrs: { for: 'report-note' } }, el('span', { class: 'optional', text: '선택 · 최대 200자' })),
        noteInput,
        noteCount
      ),
      el('p', { class: 'form-help', text: '운영자가 확인 후 해당 내용을 삭제하거나 처리합니다. 허위·장난 신고는 삼가 주세요. 신고 내용에 개인정보를 적지 마세요.' }),
      formError,
      el('div', { class: 'form-actions' }, cancelBtn, submitBtn)
    );

    openModal('신고 · 삭제 요청', content);
  }

  /* ======================================================================== */
  /* 관리자 모드 (수진님 전용) — 비밀번호는 JS 메모리(adminState.key)에만 보관  */
  /* ======================================================================== */

  function openAdminLoginModal() {
    var submitting = false;
    var keyInput = el('input', {
      type: 'password', class: 'form-input', id: 'adminKeyInput', maxLength: 200,
      autocomplete: 'off', placeholder: '관리자 비밀번호', attrs: { 'aria-label': '관리자 비밀번호' }
    });
    var errorBox = el('p', { class: 'form-error', attrs: { role: 'alert' } });
    var submitBtn = el('button', { type: 'button', class: 'btn btn-primary', text: '확인', attrs: { 'data-primary': 'true' } });
    var cancelBtn = el('button', { type: 'button', class: 'btn btn-ghost', text: '취소', onclick: function () { keyInput.value = ''; closeModal(); } });

    function submit() {
      if (submitting) return;
      var key = keyInput.value;
      if (!key) {
        errorBox.textContent = '관리자 비밀번호를 입력해 주세요.';
        try { keyInput.focus(); } catch (e) { /* 무시 */ }
        return;
      }
      submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '확인 중…';
      errorBox.textContent = '';
      STORE.adminRequest(key, { action: 'list' }).then(function (data) {
        adminState.key = key; // JS 메모리에만 보관 (localStorage 저장 금지)
        adminState.data = data || { reports: [], restrooms: [], reviews: [] };
        adminState.tab = 'reports';
        adminState.query = '';
        keyInput.value = '';
        openAdminPanelModal();
      }).catch(function (err) {
        submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '확인';
        var message = (err && err.message) ? err.message : '관리자 확인에 실패했어요.';
        errorBox.textContent = message;
        toast(message, (err && err.rateLimited) ? 'warn' : 'error', 4200);
        try { keyInput.focus(); keyInput.select(); } catch (e) { /* 무시 */ }
      });
    }
    submitBtn.addEventListener('click', submit);

    var content = el('div', null,
      el('div', { class: 'form-field' },
        el('label', { class: 'form-label', text: '관리자 비밀번호', attrs: { for: 'adminKeyInput' } }),
        keyInput,
        errorBox
      ),
      el('p', { class: 'form-help', text: '비밀번호는 관리자 모드가 열려 있는 동안 JS 메모리에만 보관되며, 브라우저 저장소(localStorage)에는 저장하지 않습니다.' }),
      el('div', { class: 'form-actions' }, cancelBtn, submitBtn)
    );

    openModal('관리자 모드', content);
  }

  function fmtAdminDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function isSeedId(id) { return typeof id === 'string' && id.indexOf('seed-') === 0; }

  function adminRestroom(id) {
    var list = (adminState.data && adminState.data.restrooms) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function adminReview(id) {
    var list = (adminState.data && adminState.data.reviews) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function adminTypeLabel(r) {
    if (r.type === TYPE_OTHER) return String(r.type_label || '').trim() || '기타';
    return TYPES[r.type] || '기타';
  }

  function adminReportTarget(rep) {
    if (rep.target_type === 'restroom') {
      var r = adminRestroom(rep.target_id);
      if (r) return { label: '화장실 · ' + r.name, exists: true, seed: isSeedId(r.id), kind: 'restroom', id: r.id };
      return { label: '화장실 · (이미 삭제됨) ' + rep.target_id, exists: false, kind: 'restroom', id: rep.target_id };
    }
    var rv = adminReview(rep.target_id);
    if (rv) {
      var host = adminRestroom(rv.restroom_id);
      var snippet = String(rv.comment || '').replace(/\s+/g, ' ').trim().slice(0, 36);
      return {
        label: '리뷰 · ' + (host ? host.name : rv.restroom_id) + ' · ' + (rv.nickname || '익명') + (snippet ? ' · “' + snippet + '…”' : ''),
        exists: true, kind: 'review', id: rv.id
      };
    }
    return { label: '리뷰 · (이미 삭제됨) ' + rep.target_id, exists: false, kind: 'review', id: rep.target_id };
  }

  function refreshAdminPanel() {
    if (!adminState.key) return Promise.resolve();
    return STORE.adminRequest(adminState.key, { action: 'list' }).then(function (data) {
      adminState.data = data || { reports: [], restrooms: [], reviews: [] };
      if (modalInfo.open) openAdminPanelModal();
      reloadData();
    });
  }

  /* 삭제 확인 — 창을 새로 띄우지 않고 버튼 자리에서 [삭제][취소]로 한 번 더 확인합니다. */
  function makeInlineConfirm(options) {
    var wrap = el('div', { class: 'admin-confirm-wrap' });
    var trigger = el('button', {
      type: 'button', class: 'btn btn-danger-ghost btn-sm', text: options.triggerLabel,
      attrs: options.triggerAttrs || null
    });
    trigger.addEventListener('click', function () {
      clearNode(wrap);
      var errBox = el('p', { class: 'form-error', attrs: { role: 'alert' } });
      var confirmBtn = el('button', { type: 'button', class: 'btn btn-danger btn-sm', text: options.confirmLabel, attrs: { 'data-admin-confirm': 'true' } });
      var cancelBtn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: '취소' });
      cancelBtn.addEventListener('click', function () { clearNode(wrap); wrap.appendChild(trigger); });
      confirmBtn.addEventListener('click', function () {
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        confirmBtn.textContent = '처리 중…';
        Promise.resolve().then(options.onConfirm).catch(function (err) {
          confirmBtn.disabled = false;
          cancelBtn.disabled = false;
          confirmBtn.textContent = options.confirmLabel;
          errBox.textContent = (err && err.message) ? err.message : '처리하지 못했어요.';
          toast(errBox.textContent, 'error', 4200);
        });
      });
      appendChild(wrap, [
        el('span', { class: 'admin-confirm-msg', text: options.message }),
        el('span', { class: 'admin-confirm-btns' }, confirmBtn, cancelBtn),
        errBox
      ]);
    });
    wrap.appendChild(trigger);
    return wrap;
  }

  function openAdminPanelModal() {
    var data = adminState.data || { reports: [], restrooms: [], reviews: [] };
    var openCount = (data.reports || []).length;

    function tabBtn(key, label, badge) {
      var active = adminState.tab === key;
      return el('button', {
        type: 'button', class: 'admin-tab' + (active ? ' is-active' : ''),
        attrs: { role: 'tab', 'aria-selected': active ? 'true' : 'false', 'data-admin-tab': key },
        onclick: function () { adminState.tab = key; adminState.query = ''; openAdminPanelModal(); }
      },
        el('span', { text: label }),
        badge !== undefined ? el('span', { class: 'admin-tab-badge', text: String(badge) }) : null
      );
    }

    var tabs = el('div', { class: 'admin-tabs', attrs: { role: 'tablist' } },
      tabBtn('reports', '신고 내역', openCount),
      tabBtn('restrooms', '화장실 관리'),
      tabBtn('reviews', '리뷰 관리')
    );

    var body = el('div', { class: 'admin-panel-body' });
    if (adminState.tab === 'restrooms') renderAdminRestroomsTab(body);
    else if (adminState.tab === 'reviews') renderAdminReviewsTab(body);
    else renderAdminReportsTab(body);

    var content = el('div', { class: 'admin-panel' }, tabs, body);
    openModal('관리자 모드', content, {
      onClose: function () {
        adminState.key = null;
        adminState.data = null;
        adminState.tab = 'reports';
        adminState.query = '';
      }
    });
  }

  function renderAdminReportsTab(body) {
    var reports = ((adminState.data && adminState.data.reports) || []).slice();
    reports.sort(function (a, b) { return new Date(b.created_at).getTime() - new Date(a.created_at).getTime(); });

    if (!reports.length) {
      body.appendChild(el('div', { class: 'empty' },
        el('div', { class: 'empty-icon', text: '✅', attrs: { 'aria-hidden': 'true' } }),
        el('div', { class: 'empty-title', text: '미처리 신고가 없어요' }),
        el('div', { class: 'empty-desc', text: '새로운 신고가 들어오면 여기에 표시됩니다.' })
      ));
      return;
    }

    reports.forEach(function (rep) {
      var target = adminReportTarget(rep);
      var card = el('article', { class: 'admin-report', attrs: { 'data-report-id': rep.id } });

      card.appendChild(el('div', { class: 'admin-report-head' },
        el('span', { class: 'badge badge-password', text: REPORT_REASON_LABEL[rep.reason] || rep.reason }),
        el('span', { class: 'admin-report-date', text: fmtAdminDateTime(rep.created_at) })
      ));
      card.appendChild(el('div', { class: 'admin-report-target', text: target.label }));
      if (rep.note) {
        card.appendChild(el('div', { class: 'admin-report-note', text: '메모: ' + rep.note }));
      }
      if (target.kind === 'restroom' && target.seed) {
        card.appendChild(el('div', { class: 'admin-report-warn', text: '초기 등록 화장실은 앱에 내장되어 있어 여기서 삭제해도 지도에 계속 표시돼요. (처리 완료·신고 무시만 가능)' }));
      }

      var actions = el('div', { class: 'admin-report-actions' });

      if (target.exists && !(target.kind === 'restroom' && target.seed)) {
        actions.appendChild(makeInlineConfirm({
          triggerLabel: '대상 삭제',
          triggerAttrs: { 'data-admin-delete-target': rep.id },
          message: target.kind === 'restroom'
            ? '이 화장실을 삭제할까요? 달려 있는 리뷰도 함께 삭제되며 되돌릴 수 없어요.'
            : '이 리뷰를 삭제할까요? 되돌릴 수 없어요.',
          confirmLabel: '삭제',
          onConfirm: function () {
            var payload = target.kind === 'restroom'
              ? { action: 'delete_restroom', id: target.id }
              : { action: 'delete_review', id: target.id };
            return STORE.adminRequest(adminState.key, payload).then(function () {
              toast(target.kind === 'restroom' ? '화장실과 관련 리뷰를 삭제했어요.' : '리뷰를 삭제했어요.', 'success');
              return refreshAdminPanel();
            });
          }
        }));
      }

      actions.appendChild(el('button', {
        type: 'button', class: 'btn btn-ghost btn-sm', text: '처리 완료',
        attrs: { 'data-admin-resolve': rep.id },
        onclick: function () {
          STORE.adminRequest(adminState.key, { action: 'resolve_report', id: rep.id }).then(function () {
            toast('신고를 처리 완료로 표시했어요.', 'success');
            return refreshAdminPanel();
          }).catch(function (err) {
            toast((err && err.message) || '처리하지 못했어요.', 'error', 4200);
          });
        }
      }));
      actions.appendChild(el('button', {
        type: 'button', class: 'btn btn-ghost btn-sm', text: '신고 무시',
        attrs: { 'data-admin-dismiss': rep.id },
        onclick: function () {
          STORE.adminRequest(adminState.key, { action: 'dismiss_report', id: rep.id }).then(function () {
            toast('신고를 무시 처리했어요.', 'info');
            return refreshAdminPanel();
          }).catch(function (err) {
            toast((err && err.message) || '처리하지 못했어요.', 'error', 4200);
          });
        }
      }));

      card.appendChild(actions);
      body.appendChild(card);
    });
  }

  function renderAdminRestroomsTab(body) {
    var all = ((adminState.data && adminState.data.restrooms) || []).filter(function (r) { return !isSeedId(r.id); });
    var reviews = (adminState.data && adminState.data.reviews) || [];
    var counts = {};
    reviews.forEach(function (rv) { counts[rv.restroom_id] = (counts[rv.restroom_id] || 0) + 1; });

    body.appendChild(el('p', { class: 'form-help admin-note', text: '방문자가 등록한 화장실 목록이에요. 초기 등록 15곳은 앱에 내장되어 있어 여기서 삭제할 수 없습니다. (총 ' + all.length + '곳)' }));

    var searchInput = el('input', {
      type: 'search', class: 'form-input admin-search', id: 'adminRestroomSearch',
      placeholder: '화장실 이름·주소 검색', autocomplete: 'off', attrs: { 'aria-label': '화장실 검색' }
    });
    searchInput.value = adminState.query;
    body.appendChild(searchInput);

    var listWrap = el('div', { class: 'admin-list' });
    body.appendChild(listWrap);

    function draw() {
      clearNode(listWrap);
      var q = norm(adminState.query);
      var list = all.filter(function (r) {
        return !q || norm(r.name + ' ' + (r.address || '') + ' ' + (r.area || '')).indexOf(q) !== -1;
      });
      if (!list.length) {
        listWrap.appendChild(el('div', { class: 'empty' },
          el('div', { class: 'empty-desc', text: q ? '검색 결과가 없어요.' : '방문자가 등록한 화장실이 없어요.' })
        ));
        return;
      }
      list.forEach(function (r) {
        var item = el('article', { class: 'admin-item', attrs: { 'data-admin-restroom': r.id } });
        item.appendChild(el('div', { class: 'admin-item-main' },
          el('div', { class: 'admin-item-title', text: r.name }),
          el('div', { class: 'admin-item-meta', text: adminTypeLabel(r) + ' · ' + (r.address || r.area || '주소 없음') + ' · 리뷰 ' + (counts[r.id] || 0) + '개 · ' + fmtDate(r.created_at) })
        ));
        item.appendChild(makeInlineConfirm({
          triggerLabel: '삭제',
          triggerAttrs: { 'data-admin-delete-restroom': r.id },
          message: '이 화장실을 삭제할까요? 리뷰 ' + (counts[r.id] || 0) + '개도 함께 삭제돼요.',
          confirmLabel: '삭제',
          onConfirm: function () {
            return STORE.adminRequest(adminState.key, { action: 'delete_restroom', id: r.id }).then(function () {
              toast('화장실과 관련 리뷰를 삭제했어요.', 'success');
              return refreshAdminPanel();
            });
          }
        }));
        listWrap.appendChild(item);
      });
    }

    searchInput.addEventListener('input', function () { adminState.query = searchInput.value; draw(); });
    draw();
  }

  function renderAdminReviewsTab(body) {
    var all = ((adminState.data && adminState.data.reviews) || []).slice();
    all.sort(function (a, b) { return new Date(b.created_at).getTime() - new Date(a.created_at).getTime(); });

    body.appendChild(el('p', { class: 'form-help admin-note', text: '전체 리뷰 목록이에요. 부적절한 리뷰를 삭제하면 관련 신고도 함께 처리 완료돼요. (총 ' + all.length + '개)' }));

    var searchInput = el('input', {
      type: 'search', class: 'form-input admin-search', id: 'adminReviewSearch',
      placeholder: '화장실 이름·닉네임·내용 검색', autocomplete: 'off', attrs: { 'aria-label': '리뷰 검색' }
    });
    searchInput.value = adminState.query;
    body.appendChild(searchInput);

    var listWrap = el('div', { class: 'admin-list' });
    body.appendChild(listWrap);

    function draw() {
      clearNode(listWrap);
      var q = norm(adminState.query);
      var list = all.filter(function (rv) {
        var host = adminRestroom(rv.restroom_id);
        var hay = (host ? host.name : '') + ' ' + rv.restroom_id + ' ' + (rv.nickname || '') + ' ' + (rv.comment || '');
        return !q || norm(hay).indexOf(q) !== -1;
      });
      if (!list.length) {
        listWrap.appendChild(el('div', { class: 'empty' },
          el('div', { class: 'empty-desc', text: q ? '검색 결과가 없어요.' : '리뷰가 없어요.' })
        ));
        return;
      }
      list.forEach(function (rv) {
        var host = adminRestroom(rv.restroom_id);
        var item = el('article', { class: 'admin-item', attrs: { 'data-admin-review': rv.id } });
        item.appendChild(el('div', { class: 'admin-item-main' },
          el('div', { class: 'admin-item-title', text: '★ ' + rv.rating + ' · ' + (rv.nickname || '익명') }),
          el('div', { class: 'admin-item-meta', text: (host ? host.name : rv.restroom_id) + ' · ' + fmtAdminDateTime(rv.created_at) }),
          el('div', { class: 'admin-item-comment', text: rv.comment || '(한줄평 없음)' })
        ));
        item.appendChild(makeInlineConfirm({
          triggerLabel: '삭제',
          triggerAttrs: { 'data-admin-delete-review': rv.id },
          message: '이 리뷰를 삭제할까요? 되돌릴 수 없어요.',
          confirmLabel: '삭제',
          onConfirm: function () {
            return STORE.adminRequest(adminState.key, { action: 'delete_review', id: rv.id }).then(function () {
              toast('리뷰를 삭제했어요.', 'success');
              return refreshAdminPanel();
            });
          }
        }));
        listWrap.appendChild(item);
      });
    }

    searchInput.addEventListener('input', function () { adminState.query = searchInput.value; draw(); });
    draw();
  }

  /* ======================================================================== */
  /* 내 위치                                                                  */
  /* ======================================================================== */

  function locateUser() {
    var btn = dom.locateBtn;
    if (!navigator.geolocation) {
      toast('이 브라우저에서는 위치 기능을 사용할 수 없어요.', 'warn');
      return;
    }
    if (btn.classList.contains('is-loading')) return;
    btn.classList.add('is-loading');
    btn.disabled = true;

    navigator.geolocation.getCurrentPosition(function (pos) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      var lat = pos.coords.latitude;
      var lng = pos.coords.longitude;
      var acc = pos.coords.accuracy || 0;
      state.userLocation = { lat: lat, lng: lng, accuracy: acc };
      drawUserLocation();
      if (map) map.setView([lat, lng], Math.max(map.getZoom(), 16), { animate: true });
      if (state.pickMode) placeTempMarker(lat, lng);
      renderAll();
      toast('현재 위치를 확인했어요. 이제 "가까운 순" 정렬을 쓸 수 있어요.', 'success');
    }, function (err) {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      var msg = '현재 위치를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.';
      if (err && err.code === 1) msg = '위치 권한이 거부됐어요. 브라우저 설정에서 이 사이트의 위치 접근을 허용해 주세요.';
      else if (err && err.code === 2) msg = '현재 위치를 확인할 수 없어요. GPS·네트워크 상태를 확인해 주세요.';
      else if (err && err.code === 3) msg = '위치 확인 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.';
      toast(msg, 'warn', 4200);
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  }

  /* ======================================================================== */
  /* 저장 모드 배지 · 데이터 불러오기                                          */
  /* ======================================================================== */

  function renderModeBadge() {
    var badge = dom.modeBadge;
    var isShared = STORE && STORE.mode === 'supabase';
    badge.classList.toggle('is-shared', !!isShared);
    badge.classList.toggle('is-local', !isShared);
    if (isShared) {
      dom.modeBadgeText.textContent = isMobile() ? '공유 DB' : '실시간 공유 DB 모드';
      badge.title = '실시간 공유 DB 모드 — 모든 방문자가 같은 화장실·리뷰를 공유합니다 (눌러서 자세히 보기)';
    } else {
      dom.modeBadgeText.textContent = isMobile() ? '로컬 저장' : '로컬 저장 모드';
      badge.title = '로컬 저장 모드 — 이 브라우저에만 저장됩니다 (눌러서 자세히 보기)';
    }
  }

  function reloadData() {
    if (!STORE) return;
    state.loading = true;
    state.loadError = '';
    renderAll();
    Promise.all([STORE.getRestrooms(), STORE.getReviews()]).then(function (res) {
      state.userRestrooms = (res[0] || []).filter(function (r) { return r.id && r.id.indexOf('seed-') !== 0; });
      state.reviews = (res[1] || []).filter(function (rv) { return !rv.isSample; });
      state.loading = false;
      renderAll();
      fitInitialView();
    }).catch(function (err) {
      state.loading = false;
      state.loadError = (err && err.message) ? err.message : '알 수 없는 오류';
      renderAll();
      fitInitialView();
      toast('저장된 데이터를 불러오지 못했어요: ' + state.loadError, 'error', 5000);
    });
  }

  /* ======================================================================== */
  /* 이벤트 바인딩                                                            */
  /* ======================================================================== */

  function bindEvents() {
    /* 검색 */
    dom.searchInput.addEventListener('input', function () {
      state.query = dom.searchInput.value;
      state.view = 'list';
      state.selectedId = null;
      schedulePlaceSearch();
      renderAll();
    });
    dom.searchInput.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (PLACE_SEARCH.timer) {
        clearTimeout(PLACE_SEARCH.timer);
        PLACE_SEARCH.timer = null;
      }
      runPlaceSearch(placeQueryText());
    });
    dom.searchInput.addEventListener('focus', function () {
      if (isMobile() && !state.sheetExpanded) setSheetExpanded(true);
    });
    dom.searchClear.addEventListener('click', function () {
      dom.searchInput.value = '';
      state.query = '';
      state.view = 'list';
      state.selectedId = null;
      cancelPlaceSearch();
      renderAll();
      try { dom.searchInput.focus(); } catch (e) { /* 무시 */ }
    });

    /* 필터 칩 */
    dom.chips.addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('.chip') : null;
      if (!chip) return;
      var key = chip.getAttribute('data-filter');
      if (!key) return;
      if (state.filters[key]) delete state.filters[key];
      else state.filters[key] = true;
      state.view = 'list';
      state.selectedId = null;
      renderAll();
    });

    dom.resetFilters.addEventListener('click', resetAllFilters);

    /* 정렬 */
    dom.sortSelect.addEventListener('change', function () {
      var value = dom.sortSelect.value;
      if (value === 'distance' && !state.userLocation) {
        toast('내 위치를 먼저 확인해 주세요. 지도 오른쪽의 [◎ 내 위치] 버튼을 눌러 주세요.', 'warn');
        dom.sortSelect.value = state.sort;
        return;
      }
      state.sort = value;
      renderAll();
    });

    /* 결과 수 클릭 → 모바일에서 드로어 펼치기 */
    dom.resultCount.addEventListener('click', function () {
      if (isMobile() && !state.sheetExpanded) setSheetExpanded(true);
    });

    /* 모바일 드로어 핸들 */
    dom.sheetHandle.addEventListener('click', function () {
      setSheetExpanded(!state.sheetExpanded);
    });

    /* 지도 버튼들 */
    dom.locateBtn.addEventListener('click', locateUser);
    dom.addBtn.addEventListener('click', startPickMode);
    dom.pickConfirm.addEventListener('click', function () {
      if (!tempMarker) {
        toast('먼저 지도를 클릭해 위치를 지정해 주세요.', 'warn');
        return;
      }
      var p = tempMarker.getLatLng();
      if (!isInKorea(p.lat, p.lng)) {
        toast('대한민국 범위의 위치만 등록할 수 있어요. 지도를 옮겨 다시 선택해 주세요.', 'warn', 4200);
        return;
      }
      openAddRestroomModal({ lat: p.lat, lng: p.lng });
    });
    dom.pickCancel.addEventListener('click', function () {
      cancelPickMode();
      toast('위치 선택을 취소했어요.', 'info');
    });

    /* 모드 배지 · 안내 */
    dom.modeBadge.addEventListener('click', openInfoModal);
    dom.infoBtn.addEventListener('click', openInfoModal);

    /* 모달 닫기 (배경 · X 버튼) */
    dom.modalRoot.addEventListener('click', function (e) {
      var target = e.target.closest ? e.target.closest('[data-modal-close]') : null;
      if (target) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (modalInfo.open) {
        if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
        trapTabKey(e);
        if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') {
          var primary = dom.modalBody.querySelector('[data-primary="true"]');
          if (primary) { e.preventDefault(); primary.click(); }
        }
        return;
      }
      if (e.key === 'Escape' && state.pickMode) {
        cancelPickMode();
      }
    });

    /* 반응형 */
    var onResize = function () {
      updateSheetPeek();
      renderModeBadge();
      if (map) {
        setTimeout(function () { if (map) map.invalidateSize(); }, 60);
      }
    };
    window.addEventListener('resize', onResize);
    var onMqChange = function () {
      if (!isMobile()) {
        state.sheetExpanded = false;
        dom.panel.classList.remove('sheet-expanded');
        dom.sheetHandle.setAttribute('aria-expanded', 'false');
      } else {
        setSheetExpanded(false);
      }
      onResize();
      renderModeBadge();
    };
    if (mobileMq.addEventListener) mobileMq.addEventListener('change', onMqChange);
    else if (mobileMq.addListener) mobileMq.addListener(onMqChange);
  }

  /* ======================================================================== */
  /* 초기화                                                                   */
  /* ======================================================================== */

  function cacheDom() {
    dom = {
      panel: $('panel'),
      panelControls: document.querySelector('.panel-controls'),
      sheetHandle: $('sheetHandle'),
      sheetLabel: $('sheetLabel'),
      searchInput: $('searchInput'),
      searchClear: $('searchClear'),
      chips: $('filterChips'),
      resultCount: $('resultCount'),
      resetFilters: $('resetFilters'),
      sortSelect: $('sortSelect'),
      listView: $('listView'),
      detailView: $('detailView'),
      mapWrap: $('mapWrap'),
      pickBanner: $('pickBanner'),
      pickText: $('pickText'),
      pickCoords: $('pickCoords'),
      pickConfirm: $('pickConfirm'),
      pickCancel: $('pickCancel'),
      addBtn: $('addBtn'),
      locateBtn: $('locateBtn'),
      modeBadge: $('modeBadge'),
      modeBadgeText: $('modeBadgeText'),
      infoBtn: $('infoBtn'),
      toastRoot: $('toastRoot'),
      modalRoot: $('modalRoot'),
      modalTitle: $('modalTitle'),
      modalBody: $('modalBody'),
      brandTitle: $('brandTitle')
    };
  }

  function init() {
    cacheDom();
    if (CFG.APP_NAME) {
      dom.brandTitle.textContent = CFG.APP_NAME;
      document.title = CFG.APP_NAME + ' — 전국 깨끗한 화장실 찾기';
    }

    renderModeBadge();
    bindEvents();
    initMap();
    maybeShowNoticeModal();

    if (!STORE) {
      state.loading = false;
      state.loadError = '저장소 모듈을 불러오지 못했어요.';
      renderAll();
      toast('저장소 모듈을 불러오지 못했어요. 새로고침해 주세요.', 'error', 5000);
      return;
    }

    updateSheetPeek();
    renderAll(); // 로딩 상태 먼저 표시

    Promise.all([STORE.getRestrooms(), STORE.getReviews()]).then(function (res) {
      state.userRestrooms = (res[0] || []).filter(function (r) { return r.id && r.id.indexOf('seed-') !== 0; });
      state.reviews = (res[1] || []).filter(function (rv) { return !rv.isSample; });
      state.loading = false;
      renderAll();
      fitInitialView();
      requestAnimationFrame(updateSheetPeek);
    }).catch(function (err) {
      state.loading = false;
      state.loadError = (err && err.message) ? err.message : '알 수 없는 오류';
      renderAll();
      fitInitialView();
      toast('저장된 데이터를 불러오지 못했어요: ' + state.loadError, 'error', 5000);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
