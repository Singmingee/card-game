/* Firebase Realtime Database 연동 (REST)
   · rooms/{code} — 주변 5km 방 공개/하트비트
   · users/{id}   — 계정(아이디·비밀번호 해시)·칩·전적 서버 저장
*/
(function () {
  'use strict';
  var BASE = 'https://card-game-e5dc6-default-rtdb.firebaseio.com';
  var TTL = 60000;      // 60초 이상 갱신 없는 방은 제외

  function url(path) { return BASE + path + '.json'; }

  function request(path, opts) {
    opts = opts || {};
    opts.cache = 'no-store';
    return fetch(url(path), opts).then(function (r) {
      if (!r.ok) throw new Error('firebase ' + r.status);
      return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function get(path) { return request(path, { method: 'GET' }); }
  function put(path, val) {
    return request(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(val)
    });
  }
  function patch(path, val) {
    return request(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(val)
    });
  }
  function del(path) { return request(path, { method: 'DELETE' }); }

  /* ── 계정 ── */
  function loadUser(id) { return get('/users/' + encodeURIComponent(id)); }
  function saveUser(id, obj) { return put('/users/' + encodeURIComponent(id), obj); }
  function patchUser(id, obj) { return patch('/users/' + encodeURIComponent(id), obj); }

  /* ── 방 ── */
  function publishRoom(room) { return put('/rooms/' + room.code, room); }
  function beatRoom(code, extra) { return patch('/rooms/' + code, extra); }
  function removeRoom(code) {
    try {
      return fetch(url('/rooms/' + code), { method: 'DELETE', keepalive: true });
    } catch (e) { return Promise.resolve(); }
  }
  function listRooms() { return get('/rooms'); }

  /* 거리(m) */
  function distance(lat1, lng1, lat2, lng2) {
    var R = 6371000;
    var toRad = function (d) { return d * Math.PI / 180; };
    var dLat = toRad(lat2 - lat1);
    var dLng = toRad(lng2 - lng1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function fmtDist(m) {
    if (m == null) return '';
    if (m < 1000) return Math.round(m / 10) * 10 + 'm';
    return (m / 1000).toFixed(1) + 'km';
  }

  /* 주변 방 목록: 5km 이내 + 60초 이내 갱신 + 대기 중 */
  function nearby(lat, lng) {
    return listRooms().then(function (all) {
      if (!all) return [];
      var now = Date.now();
      var out = [];
      Object.keys(all).forEach(function (code) {
        var r = all[code];
        if (!r || typeof r !== 'object') return;
        if (r.status !== 'room') return;
        if (!r.updatedAt || now - r.updatedAt > TTL) return;
        var d = (lat != null && r.lat != null) ? distance(lat, lng, r.lat, r.lng) : null;
        if (d != null && d > 5000) return;
        out.push({
          code: r.code || code,
          peerId: r.peerId,
          hostName: r.hostName || '방장',
          game: r.game || 'onecard',
          maxPlayers: r.maxPlayers || 4,
          playerCount: r.playerCount || 1,
          dist: d,
          updatedAt: r.updatedAt
        });
      });
      out.sort(function (a, b) {
        if (a.dist == null && b.dist == null) return b.updatedAt - a.updatedAt;
        if (a.dist == null) return 1;
        if (b.dist == null) return -1;
        return a.dist - b.dist;
      });
      return out;
    });
  }

  window.FB = {
    BASE: BASE,
    TTL: TTL,
    get: get, put: put, patch: patch, del: del,
    loadUser: loadUser, saveUser: saveUser, patchUser: patchUser,
    publishRoom: publishRoom, beatRoom: beatRoom, removeRoom: removeRoom, listRooms: listRooms,
    nearby: nearby, distance: distance, fmtDist: fmtDist
  };
})();
