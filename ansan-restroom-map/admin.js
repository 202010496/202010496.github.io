/*
 * 화장실 맵 — admin.js (관리자 전용 페이지 admin.html 전용)
 * ---------------------------------------------------------------------------
 * · 메인 페이지(index.html)는 이 파일을 불러오지 않습니다. 관리자 로그인·관리 화면 코드는
 *   이 파일과 admin.html 에만 있습니다.
 * · 관리자 비밀번호(키)는 adminState.key(JS 메모리)에만 보관하며 localStorage·sessionStorage·
 *   쿠키 어디에도 저장하지 않습니다. 새로고침하거나 탭을 닫으면 폐기됩니다.
 * · 모든 요청은 관리자 API(admin-api Edge Function)로만 보내며, 키는 x-admin-key 헤더로만
 *   전송합니다(URL·본문에 넣지 않음).
 * · 화면의 모든 사용자 입력·서버 응답 문자열은 textContent / DOM API로만 렌더링합니다.
 */
(function () {
  'use strict';

  /* 관리자 API — Supabase Edge Function (admin-api). 공개 호출용 URL이며 비밀값은 들어 있지 않습니다. */
  var ADMIN_API_URL = 'https://vvpbntrgbttkvkkzofmh.supabase.co/functions/v1/admin-api';
  var REQUEST_TIMEOUT_MS = 12000;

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

  var REPORT_REASONS = [
    { value: 'privacy_password', label: '실제 비밀번호·개인정보 노출' },
    { value: 'closed', label: '폐업·없는 곳' },
    { value: 'spam', label: '광고·도배' },
    { value: 'defamation', label: '허위·비방' },
    { value: 'other', label: '기타' }
  ];
  var REPORT_REASON_LABEL = {};
  REPORT_REASONS.forEach(function (r) { REPORT_REASON_LABEL[r.value] = r.label; });

  /* 관리자 세션 — 비밀번호(키)는 이 변수(JS 메모리)에만 보관합니다. */
  var adminState = { key: null, data: null, tab: 'reports', query: '' };
  var dom = {};
  var submitting = false;

  /* ======================================================================== */
  /* 작은 유틸                                                                */
  /* ======================================================================== */

  function $(id) { return document.getElementById(id); }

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

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }

  function fmtAdminDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function isSeedId(id) { return typeof id === 'string' && id.indexOf('seed-') === 0; }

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
  /* 관리자 API 호출 — 키는 인자로 받아 그 요청에만 쓰고 어디에도 저장하지 않음 */
  /* ======================================================================== */

  function makeError(message, extra) {
    var err = new Error(message);
    if (extra) {
      Object.keys(extra).forEach(function (k) { err[k] = extra[k]; });
    }
    return err;
  }

  function adminRequest(adminKey, payload) {
    if (!adminKey) {
      return Promise.reject(makeError('관리자 비밀번호를 입력해 주세요.', { code: 'invalid_input' }));
    }
    if (!ADMIN_API_URL) {
      return Promise.reject(makeError('관리자 서버 주소가 설정되지 않았어요.', { code: 'not_configured' }));
    }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (controller) {
      timer = setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    }
    return fetch(ADMIN_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'x-admin-key': adminKey
      },
      body: JSON.stringify(payload || {}),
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

  /* ======================================================================== */
  /* 화면 전환 (로그인 ↔ 관리 화면)                                            */
  /* ======================================================================== */

  function showLoginView() {
    dom.loginView.hidden = false;
    dom.panelView.hidden = true;
    dom.logoutBtn.hidden = true;
    dom.refreshBtn.hidden = true;
    clearNode(dom.tabs);
    clearNode(dom.panelBody);
    try { dom.keyInput.focus({ preventScroll: true }); } catch (e) { /* 무시 */ }
  }

  function showPanelView() {
    dom.loginView.hidden = true;
    dom.panelView.hidden = false;
    dom.logoutBtn.hidden = false;
    dom.refreshBtn.hidden = false;
    renderAdminPanel();
  }

  function resetSession() {
    adminState.key = null;
    adminState.data = null;
    adminState.tab = 'reports';
    adminState.query = '';
  }

  function logout() {
    resetSession();
    showLoginView();
    toast('로그아웃했어요. 저장된 비밀번호는 없습니다.', 'info');
  }

  /* ======================================================================== */
  /* 데이터 조회·공통                                                         */
  /* ======================================================================== */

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
    return adminRequest(adminState.key, { action: 'list' }).then(function (data) {
      if (!adminState.key) return;
      adminState.data = data || { reports: [], restrooms: [], reviews: [] };
      renderAdminPanel();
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

  /* ======================================================================== */
  /* 관리 화면 렌더링                                                         */
  /* ======================================================================== */

  function renderAdminPanel() {
    if (!adminState.key) return;
    var data = adminState.data || { reports: [], restrooms: [], reviews: [] };
    var openCount = (data.reports || []).length;

    function tabBtn(key, label, badge) {
      var active = adminState.tab === key;
      return el('button', {
        type: 'button', class: 'admin-tab' + (active ? ' is-active' : ''),
        attrs: { role: 'tab', 'aria-selected': active ? 'true' : 'false', 'data-admin-tab': key },
        onclick: function () { adminState.tab = key; adminState.query = ''; renderAdminPanel(); }
      },
        el('span', { text: label }),
        badge !== undefined ? el('span', { class: 'admin-tab-badge', text: String(badge) }) : null
      );
    }

    clearNode(dom.tabs);
    appendChild(dom.tabs, [
      tabBtn('reports', '신고 내역', openCount),
      tabBtn('restrooms', '화장실 관리'),
      tabBtn('reviews', '리뷰 관리')
    ]);

    clearNode(dom.panelBody);
    if (adminState.tab === 'restrooms') renderAdminRestroomsTab(dom.panelBody);
    else if (adminState.tab === 'reviews') renderAdminReviewsTab(dom.panelBody);
    else renderAdminReportsTab(dom.panelBody);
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
            return adminRequest(adminState.key, payload).then(function () {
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
          adminRequest(adminState.key, { action: 'resolve_report', id: rep.id }).then(function () {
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
          adminRequest(adminState.key, { action: 'dismiss_report', id: rep.id }).then(function () {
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
            return adminRequest(adminState.key, { action: 'delete_restroom', id: r.id }).then(function () {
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
            return adminRequest(adminState.key, { action: 'delete_review', id: rv.id }).then(function () {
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
  /* 로그인 · 새로고침 · 로그아웃 이벤트                                       */
  /* ======================================================================== */

  function loginError(message) {
    dom.loginError.textContent = message || '';
  }

  function submitLogin() {
    if (submitting) return;
    var key = dom.keyInput.value;
    if (!key) {
      loginError('관리자 비밀번호를 입력해 주세요.');
      try { dom.keyInput.focus(); } catch (e) { /* 무시 */ }
      return;
    }
    submitting = true;
    dom.loginSubmit.disabled = true;
    dom.loginSubmit.textContent = '확인 중…';
    loginError('');

    adminRequest(key, { action: 'list' }).then(function (data) {
      submitting = false;
      dom.loginSubmit.disabled = false;
      dom.loginSubmit.textContent = '로그인';
      adminState.key = key; // JS 메모리에만 보관 (localStorage 저장 금지)
      adminState.data = data || { reports: [], restrooms: [], reviews: [] };
      adminState.tab = 'reports';
      adminState.query = '';
      dom.keyInput.value = '';
      showPanelView();
    }).catch(function (err) {
      submitting = false;
      dom.loginSubmit.disabled = false;
      dom.loginSubmit.textContent = '로그인';
      var message = (err && err.message) ? err.message : '관리자 확인에 실패했어요.';
      loginError(message);
      toast(message, (err && err.rateLimited) ? 'warn' : 'error', 4200);
      try { dom.keyInput.focus(); dom.keyInput.select(); } catch (e) { /* 무시 */ }
    });
  }

  function refreshOnClick() {
    if (!adminState.key) return;
    dom.refreshBtn.disabled = true;
    dom.refreshBtn.textContent = '불러오는 중…';
    refreshAdminPanel().then(function () {
      toast('최신 목록을 불러왔어요.', 'success');
    }).catch(function (err) {
      toast((err && err.message) || '목록을 불러오지 못했어요.', 'error', 4200);
    }).then(function () {
      dom.refreshBtn.disabled = false;
      dom.refreshBtn.textContent = '↻ 새로고침';
    });
  }

  function init() {
    dom.toastRoot = $('toastRoot');
    dom.loginView = $('adminLoginView');
    dom.loginForm = $('adminLoginForm');
    dom.keyInput = $('adminKeyInput');
    dom.loginError = $('adminLoginError');
    dom.loginSubmit = $('adminLoginSubmit');
    dom.panelView = $('adminPanelView');
    dom.tabs = $('adminTabs');
    dom.panelBody = $('adminPanelBody');
    dom.refreshBtn = $('adminRefreshBtn');
    dom.logoutBtn = $('adminLogoutBtn');

    if (!dom.loginForm || !dom.panelView || !dom.tabs || !dom.panelBody) return;

    dom.loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      submitLogin();
    });
    dom.keyInput.addEventListener('input', function () {
      if (dom.loginError.textContent) loginError('');
    });
    dom.logoutBtn.addEventListener('click', logout);
    dom.refreshBtn.addEventListener('click', refreshOnClick);

    /* 새로고침·탭 닫기 시 메모리의 비밀번호 폐기 */
    window.addEventListener('pagehide', function () { resetSession(); });

    showLoginView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
