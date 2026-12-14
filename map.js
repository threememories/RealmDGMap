/*
  Realm Map viewer. Zero dependencies, plain browser JavaScript.
  Mounts into every element with the attribute data-realm-map, e.g.
    <div data-realm-map data-src="map_data.json" data-thumbs="thumbs/"></div>
  Options (data-* attributes on that element, all optional):
    data-src        URL of map_data.json. Leave it out to use map_data.js (works offline, from file://)
    data-thumbs     folder holding {room_id}.jpg thumbnails  (default "thumbs/")
    data-thumb-ext  thumbnail file extension                 (default ".jpg")
    data-map        map to open first                        (default "overworld")
    data-hash       "off" to stop the viewer reading/writing the page URL hash
  Icons can be replaced before this script runs: window.REALM_MAP_ICONS = { torch: '<svg ...>', ... }
*/
(function () {
  'use strict';

  var ICONS = Object.assign({
    entrance: '⌂',      // ⌂
    stairs_up: '▲',     // ▲
    stairs_down: '▼',   // ▼
    teleport: '✦',      // ✦
    riddle_door: '?',
    anagram_door: '⁈',  // ⁈
    key_door: '⚿',      // ⚿
    lever: '⌐',         // ⌐
    button: '●',        // ●
    door: '▯',          // ▯
    sign: '¶',          // ¶
    riddle_chest: '▣',  // ▣
    chest: '■',         // ■
    npc: '☺',           // ☺
    fountain: '≈',      // ≈
    altar: '☩',         // ☩
    sarcophagus: '⚰',   // ⚰
    bone_pile: '⁂',     // ⁂
    skull: '☠',         // ☠
    creature_cage: '#',
    stand: '⊤',         // ⊤
    fire: '♨',          // ♨
    bed: '▭',           // ▭
    stool: '⑁',         // ⑁
    mushroom: '♣',      // ♣
    torch: '†',         // †
    tent: '△',          // △
    store: '$',
    monster: '⚔'        // ⚔
  }, window.REALM_MAP_ICONS || {});

  // Dungeon maps (2026-12-12) are drawn like the old Oracle maps: plain tan squares in a grey frame, with small pictures
  // cut from the game's own art. icons.png is one row of 48px cells in this order.
  var ART = ['entrance', 'stairs_up', 'stairs_down', 'trapdoor', 'teleport', 'riddle_door', 'anagram_door', 'key_door', 'lever',
    'button', 'riddle_chest', 'chest', 'npc', 'store', 'sign', 'altar', 'fountain', 'sarcophagus', 'creature_cage', 'torch', 'door',
    'skull', 'bone_pile', 'fire', 'stand', 'bed', 'mushroom', 'tent', 'stool'];
  var ART_NAMES = { entrance: 'Entrance / way out', stairs_up: 'Stairs up', stairs_down: 'Stairs down', trapdoor: 'Trap door', teleport: 'Teleport',
    riddle_door: 'Riddle door', anagram_door: 'Anagram door', key_door: 'Locked door', lever: 'Lever', button: 'Button', riddle_chest: 'Password chest',
    chest: 'Chest', npc: 'NPC', store: 'Shop', sign: 'Sign', altar: 'Altar', fountain: 'Fountain', sarcophagus: 'Sarcophagus', creature_cage: 'Caged creature',
    torch: 'Torch', door: 'Door', skull: 'Skull', bone_pile: 'Bone pile', fire: 'Fire', stand: 'Stand', bed: 'Bed', mushroom: 'Mushroom', tent: 'Tent', stool: 'Seat' };
  var PLAIN = { room: '#b5a899', unexplored: '#f1eeea', frame: '#dddddd', shadow: '#a3a3a3', ink: '#000000', red: '#dc143c', link: '#00a000', door: '#8a4b12' };
  var LETTERS = ['#0b7a75', '#1f7a1f', '#6a3fb5', '#b5432a', '#1f5fb5', '#a0217a', '#7a6a00', '#444444'];
  var FRAME = 0.36, PAD = 0.56;   // frame width round a block of rooms, and the room left for it, in squares

  // which props get an in-tile icon, most important first (max 5 per tile)
  var ICON_ORDER = ['entrance', 'stairs_up', 'stairs_down', 'teleport', 'riddle_door', 'anagram_door', 'key_door',
    'lever', 'button', 'riddle_chest', 'chest', 'npc', 'store', 'sign', 'altar', 'fountain', 'sarcophagus',
    'creature_cage', 'torch', 'door', 'skull', 'bone_pile', 'fire', 'stand', 'bed', 'mushroom', 'tent', 'stool'];
  var MAX_ICONS = 5;
  var ZOOM_MIN = 3, ZOOM_MAX = 160;
  var WATER = 4;   // squares of sea drawn round the overworld
  var NOT_CROSSED = '#ff6a00';
  var SIDES = { north: 'n', south: 's', east: 'e', west: 'w' };
  var DELTA = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  var LINE_TYPES = { teleport: 1, passage: 1, trapdoor: 1, stairs_up: 1, stairs_down: 1, door: 1, open_passage: 1 };

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (attrs[k] == null || attrs[k] === false) continue;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function icon(type) { var s = ICONS[type] || '•'; return el('span', { class: 'rm-icon rm-icon-' + type, html: s.charAt(0) === '<' ? s : null, text: s.charAt(0) === '<' ? null : s }); }

  function art(type) { return el('span', { class: 'rm-art', title: ART_NAMES[type] || type, style: '--i:' + ART.indexOf(type) }); }
  // the symbols a room shows, most important first
  function roomSymbols(r) {
    var types = {};
    (r.assets || []).forEach(function (a) { types[a.type === 'stairs_down' && /trap/i.test(a.name || '') ? 'trapdoor' : a.type] = 1; });
    if ((r.stores || []).length || (r.buildings || []).some(function (b) { return b.store; })) types.store = 1;
    if ((r.npcs || []).length) types.npc = 1;
    return ['trapdoor'].concat(ICON_ORDER).filter(function (k) { return types[k]; });
  }
  function letterColour(s) { var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return LETTERS[(n + LETTERS.length * 99) % LETTERS.length]; }

  // host: the page's box with the data-... settings. The world map fills it; a dungeon opens in a panel over the world map,
  // which is a second RealmMap with the first one as its parent.
  function RealmMap(host, parent) {
    var root = el('div');
    this.host = host; this.root = root; this.parent = parent || null;
    if (parent) {
      ['thumbs', 'ext', 'terrainOn', 'data'].forEach(function (k) { this[k] = parent[k]; }, this);
      this.useHash = false;
      root.className = 'rm' + (this.terrainOn ? ' rm-textured' : '');
      host.appendChild(root);
      this.build();
      return;
    }
    host.classList.add('rm-host'); host.textContent = ''; host.appendChild(root);
    this.src = host.getAttribute('data-src') || 'map_data.json';
    this.thumbs = host.getAttribute('data-thumbs') || 'thumbs/';
    this.ext = host.getAttribute('data-thumb-ext') || '.jpg';
    this.useHash = host.getAttribute('data-hash') !== 'off';
    this.terrainOn = host.getAttribute('data-terrain') !== 'off';
    if (this.terrainOn) root.classList.add('rm-textured');
    this.first = host.getAttribute('data-map') || 'overworld';
    root.classList.add('rm');
    root.textContent = 'Loading map…';
    var self = this;
    // map_data.js (loaded by a <script> tag) works offline from file://; otherwise fetch the JSON
    var bundled = host.getAttribute('data-src') ? null : window.REALM_MAP_DATA;
    if (bundled) { setTimeout(function () { self.data = bundled; self.build(); self.schedulePreload(); }, 0); return; }
    fetch(this.src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { self.data = d; self.build(); self.schedulePreload(); })
      .catch(function (e) {
        root.textContent = 'Could not load ' + self.src + ' (' + e.message + ').' +
          (location.protocol === 'file:' ? ' To open the map straight from disk, include map_data.js with a <script> tag before map.js.' : '');
      });
  }

  RealmMap.prototype.placeholder = function () {
    return this.thumbs + 'image-needed.svg';
  };
  RealmMap.prototype.thumb = function (room) {
    var img = el('img', { alt: 'Room ' + room.id, loading: 'lazy' });
    var ph = this.placeholder();
    img.onerror = function () { img.onerror = null; img.src = ph; };
    img.src = UNEXPLORED[room.status] ? ph : room.thumbnail || (this.thumbs + room.id + this.ext);
    return img;
  };

  // Background thumbnail preload. Starts only once the page has finished loading and the map
  // is drawn, runs a few downloads at a time at low priority so it never holds up the page,
  // and shows a small "Preloading" counter at the bottom centre. data-preload="off" disables it.
  RealmMap.prototype.schedulePreload = function () {
    var self = this;
    if (this.host.getAttribute('data-preload') === 'off' || this.preloadStarted) return;
    var go = function () {
      var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 200); };
      idle(function () { self.preload(); }, { timeout: 2000 });
    };
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  };
  RealmMap.prototype.preload = function () {
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    var self = this, seen = {}, urls = [], maps = this.data.maps;
    Object.keys(maps).forEach(function (k) {
      var rooms = maps[k].rooms || {};
      Object.keys(rooms).forEach(function (id) {
        var r = rooms[id]; if (UNEXPLORED[r.status]) return;
        var u = r.thumbnail || (self.thumbs + (r.id != null ? r.id : id) + self.ext);
        if (!seen[u]) { seen[u] = 1; urls.push(u); }
      });
    });
    var total = urls.length;
    if (!total) return;
    var count = el('span', { class: 'rm-preload-count', text: '0 / ' + total });
    var fill = el('span', { class: 'rm-preload-fill' });
    var bar = el('div', { class: 'rm-preload', role: 'status', 'aria-live': 'off', title: 'Room pictures loading in the background' },
      [el('span', { class: 'rm-preload-label', text: 'Preload' }), el('span', { class: 'rm-preload-track' }, [fill]), count]);
    document.body.appendChild(bar);
    var done = 0, next = 0, active = 0, LIMIT = 6, pending = false;
    function paint() {
      pending = false;
      count.textContent = done + ' / ' + total;
      fill.style.width = (done / total * 100).toFixed(1) + '%';
      if (done >= total) {
        bar.classList.add('rm-preload-done');
        count.textContent = total + ' / ' + total + ' ✓';
        setTimeout(function () { bar.classList.add('rm-preload-hide'); setTimeout(function () { bar.remove(); }, 600); }, 2500);
      }
    }
    function finished() {
      done++; active--;
      if (!pending) { pending = true; requestAnimationFrame(paint); }
      pump();
    }
    function pump() {
      while (active < LIMIT && next < total) {
        active++;
        var img = new Image();
        img.decoding = 'async';
        try { img.fetchPriority = 'low'; } catch (e) { /* older browsers */ }
        img.onload = img.onerror = finished;
        img.src = urls[next++]; // lands in the browser cache, so the map's own <img> tags load instantly
      }
    }
    paint();
    pump();
  };

  RealmMap.prototype.build = function () {
    var self = this, d = this.data, root = this.root;
    root.textContent = '';
    // header: toolbar + dungeon box
    this.select = el('select', { class: 'rm-select', 'aria-label': 'Choose a map', onchange: function () { self.go(this.value); } });
    var maps = Object.keys(d.maps).map(function (k) { return d.maps[k]; });
    maps.sort(function (a, b) { return a.kind === 'overworld' ? -1 : b.kind === 'overworld' ? 1 : a.name.localeCompare(b.name); });
    maps.forEach(function (m) {
      self.select.appendChild(el('option', { value: m.id, text: m.name + (!m.room_count ? ' (not mapped yet)' : m.complete === false ? ' (not complete)' : '') }));
    });
    this.search = el('input', { type: 'search', class: 'rm-search', placeholder: 'Room # or name', 'aria-label': 'Find a room' });
    this.search.addEventListener('keydown', function (e) { if (e.key === 'Enter') self.find(this.value); });
    var zoomIn = el('button', { type: 'button', text: '+', title: 'Zoom in (or use the mouse wheel)', onclick: function () { (self.child && !self.panel.hidden ? self.child : self).zoom(1.25); } });
    var zoomOut = el('button', { type: 'button', text: '−', title: 'Zoom out', onclick: function () { (self.child && !self.panel.hidden ? self.child : self).zoom(0.8); } });
    this.title = el('h2', { class: 'rm-title' });
    this.dungeon = el('div', { class: 'rm-dungeon', hidden: '' });
    var header = el('header', { class: 'rm-header' }, [
      el('div', { class: 'rm-toolbar' }, this.parent ? [zoomOut, zoomIn,
        el('button', { type: 'button', class: 'rm-panel-close', text: '\u00d7 Close', title: 'Back to the world map', onclick: function () { self.parent.go('overworld'); } })]
        : [this.select, this.search, zoomOut, zoomIn]),
      this.title, this.statusBox = el('div', { class: 'rm-status' }), this.dungeon]);
    this.viewport = el('div', { class: 'rm-viewport', tabindex: '0' });
    this.legend = this.buildLegend();
    this.tooltip = el('div', { class: 'rm-tooltip', hidden: '' });
    this.modalBody = el('div', { class: 'rm-modal-body' });
    this.modal = el('div', { class: 'rm-modal', hidden: '', role: 'dialog', 'aria-modal': 'true' }, [
      el('div', { class: 'rm-modal-backdrop', onclick: function () { self.closeModal(); } }),
      el('div', { class: 'rm-modal-box' }, [
        el('button', { type: 'button', class: 'rm-modal-close', text: '×', 'aria-label': 'Close', onclick: function () { self.closeModal(); } }),
        this.modalBody])]);
    root.append(header, this.viewport, this.legend, this.tooltip, this.modal);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (self.child && !self.panel.hidden && self.child.modal.hidden) self.go('overworld');   // the panel, once no room popup is open in it
      self.closeModal();
    });
    this.enablePan();
    window.addEventListener('resize', function () { if (self.map && (self.fitted || self.tileSize() < self.minTile())) { self.fit(); self.scheduleRedraw(); } });
    if (this.useHash) window.addEventListener('hashchange', function () { self.fromHash(); });
    if (!this.parent && !(this.useHash && this.fromHash())) this.go(this.first);
  };

  RealmMap.prototype.buildLegend = function () {
    var L = this.data.legend || {}, A = L.asset_types || {};
    var props = el('ul');
    ICON_ORDER.forEach(function (t) {
      var label = t === 'store' ? 'Store / shop' : A[t];
      if (!label) return;
      props.appendChild(el('li', null, [el('span', { class: 'rm-swatch' }, [icon(t)]), label]));
    });
    function sw(cls, attrs, inner) { return el('span', Object.assign({ class: 'rm-swatch ' + cls }, attrs || {}), inner || []); }
    var lines = el('ul', null, [
      el('li', null, [sw('rm-sw-wall', { 'data-legend': 'wall' }), 'Solid wall']),
      el('li', null, [sw('rm-sw-open', { 'data-legend': 'open' }), 'Open passage']),
      el('li', null, [sw('rm-sw-notcrossed'), 'Side not crossed yet']),
      el('li', null, [sw('', null, [el('span', { class: 'rm-edge rm-door n', style: 'position:static;transform:none' })]), 'Door']),
      el('li', null, [sw('', null, ['✕']), 'Kill-to-open barrier']),
      el('li', null, [sw('', null, ['?']), 'Riddle / password door']),
      el('li', null, [sw('', null, ['➜']), 'One-way passage']),
      el('li', null, [sw('', { html: '<svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="currentColor" stroke-dasharray="5 4"/></svg>' }), 'Teleport / warp / lever link']),
      el('li', null, [sw('', null, [el('span', { class: 'rm-marker', text: 'A' })]), 'Matching letters: stairs or portal to the other floor (click to jump)'])
    ]);
    var terr = null;
    if (this.terrainOn) {
      var TL = [['grass', 'Grassland'], ['forest', 'Forest'], ['hills', 'Hills'], ['desert', 'Desert'], ['dunes', 'Dunes'], ['snow', 'Snow'],
        ['swamp', 'Swamp'], ['wasteland', 'Wasteland'], ['town', 'Town'], ['water', 'Lake / water'], ['sea', 'Sea'], ['cave', 'Cave / dungeon']];
      terr = el('ul', null, TL.map(function (t) { return el('li', null, [el('span', { class: 'rm-swatch', style: 'background:' + TERRAIN[t[0]] + ';border:1px solid rgba(0,0,0,.3)' }), t[1]]); })
        .concat([el('li', null, [el('span', { class: 'rm-swatch', html: '<svg width="22" height="10"><path d="M1 7 Q8 1 12 5 T21 3" stroke="' + TERRAIN.river + '" stroke-width="3" fill="none"/></svg>' }), 'River']),
          el('li', null, [el('span', { class: 'rm-swatch', html: '<svg width="22" height="10"><line x1="1" y1="5" x2="21" y2="5" stroke="' + TERRAIN.road + '" stroke-width="2.5" stroke-dasharray="4 2"/></svg>' }), 'Road']),
          el('li', null, [el('span', { class: 'rm-swatch', html: '<svg width="16" height="14"><path d="M1 7 L8 1 L15 7 Z" fill="' + TERRAIN.roof + '"/><rect x="3" y="7" width="10" height="6" fill="' + TERRAIN.wall + '" stroke="#555"/></svg>' }), 'Buildings']),
          el('li', null, [el('span', { class: 'rm-swatch', html: '<svg width="18" height="14"><path d="M1 13 L9 1 L17 13 Z" fill="' + TERRAIN.mountain + '"/><path d="M6 5.5 L9 1 L12 5.5 Z" fill="#fff"/></svg>' }), 'Mountains']),
          el('li', null, [el('span', { class: 'rm-swatch', html: '<svg width="16" height="12"><path d="M2 11 L2 7 A6 6 0 0 1 14 7 L14 11 Z" fill="#1b1612" stroke="#7a6f62"/></svg>' }), 'Dungeon entrance'])]));
    }
    if (terr && this.host.getAttribute('data-ground')) {   // the pictures speak for themselves
      var mark = terr.lastChild; terr.textContent = ''; terr.appendChild(mark);
    }
    return el('aside', { class: 'rm-legend' }, [el('h3', { text: 'Legend' }), terr ? el('h4', { text: 'Terrain' }) : null, terr, el('h4', { text: 'Walls & links' }), lines, el('h4', { text: 'Room props' }), props]);
  };

  // dungeon maps: only the lines and symbols this map uses
  RealmMap.prototype.buildPlainLegend = function (m) {
    var used = {}, has = {};
    Object.keys(m.rooms).forEach(function (id) {
      var r = m.rooms[id];
      if (UNEXPLORED[r.status]) has.unexplored = 1;
      roomSymbols(r).slice(0, 4).forEach(function (k) { used[k] = 1; });
      Object.keys(SIDES).forEach(function (s) { has[(r.walls || {})[s] || 'wall'] = 1; });
      (r.connections || []).forEach(function (c) { if (c.barrier) has[c.barrier === 'kill_to_open' ? 'kill' : 'riddle'] = 1; if (c.one_way) has.oneway = 1; });
    });
    function line(inner) { return el('span', { class: 'rm-key', html: '<svg viewBox="0 0 34 22" width="34" height="22"><rect width="34" height="22" fill="' + PLAIN.room + '"/>' + inner + '</svg>' }); }
    var K = '<path stroke="#000" d="', items = [];
    function add(on, sym, text) { if (on) items.push(el('li', null, [sym, text])); }
    add(has.open, line(K + 'M17 0V6M17 16V22"/>'), 'Open');
    add(has.wall, line(K + 'M17 0V22"/>'), 'Wall');
    add(has.door, line(K + 'M17 0V22"/><rect x="14.5" y="5" width="5" height="12" fill="' + PLAIN.door + '" stroke="#000"/>'), 'Door');
    add(has.riddle, line(K + 'M17 0V22"/><rect x="14.5" y="5" width="5" height="12" fill="#ffe94a" stroke="#000"/>'), 'Riddle door');
    add(has.kill, line('<path stroke="' + PLAIN.red + '" stroke-width="2" stroke-dasharray="4 2" d="M17 0V22"/>'), 'Kill to open');
    add(has.oneway, line(K + 'M17 0V5M17 17V22"/><path fill="' + PLAIN.red + '" d="M14 6l6 2.5-6 2.5zM14 11.5l6 2.5-6 2.5z"/>'), 'One way');
    add(has.open_not_explored, line('<rect x="13" width="6" height="22" fill="' + NOT_CROSSED + '"/><path fill="' + NOT_CROSSED + '" d="M20 5L30 11L20 17z"/>'), 'Not crossed yet');
    add((m.to_do || []).some(function (d) { return !d.side; }), el('span', { class: 'rm-key rm-key-door' }), 'Door not opened yet');
    add(Object.keys(this.markers).length, el('span', { class: 'rm-key' }, [el('span', { class: 'rm-marker', style: 'background:' + letterColour('A'), text: 'A' })]), 'Same letter: linked');
    add(m.__lines, line('<path stroke="' + PLAIN.link + '" stroke-width="1.5" stroke-dasharray="4 2" d="M0 11H34"/>'), 'Connection');
    add(has.unexplored, el('span', { class: 'rm-key rm-key-un' }), 'Not explored');
    ART.forEach(function (k) { add(used[k], el('span', { class: 'rm-key rm-key-art' }, [art(k)]), ART_NAMES[k]); });
    return [el('h3', { text: 'Legend' }), el('ul', null, items)];
  };

  RealmMap.prototype.tileSize = function () {
    return parseFloat(getComputedStyle(this.root).getPropertyValue('--rm-tile')) || 52;
  };
  // zoom by factor f, keeping the point under (cx, cy) (client coords) still; buttons zoom on the centre
  RealmMap.prototype.zoom = function (f, cx, cy) {
    var v = this.viewport, vr = v.getBoundingClientRect();
    if (cx == null) { cx = vr.left + vr.width / 2; cy = vr.top + vr.height / 2; }
    var cur = this.tileSize();
    var n = Math.max(this.minTile(), Math.min(ZOOM_MAX, cur * f));
    if (Math.abs(n - cur) < 0.01) return;
    var full = n <= this.minTile() * 1.001;
    // anchor on the grid of the floor under the cursor
    var F = null, k;
    for (k in this.floorEls) { var r = this.floorEls[k].grid.getBoundingClientRect(); if (!F || (cy >= r.top && cy <= r.bottom)) F = this.floorEls[k]; }
    var before = F ? F.grid.getBoundingClientRect() : vr;
    var gx = (cx - before.left) / cur, gy = (cy - before.top) / cur;
    this.setTile(n); this.fitted = full && this.map.kind === 'overworld';
    var after = F ? F.grid.getBoundingClientRect() : vr;
    v.scrollLeft += after.left + gx * n - cx;
    v.scrollTop += after.top + gy * n - cy;
    this.scheduleRedraw();
  };
  RealmMap.prototype.minTile = function () {
    var w = this.viewport.clientWidth, c = this.cols || 1;
    if (!this.map || !w) return ZOOM_MIN;
    if (this.map.kind === 'overworld') return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, w / (c + 2 * WATER)));
    return Math.max(36, Math.min(54, Math.floor((w - 30) / (c + 2 * PAD))));
  };
  // zoomed right out: exactly as wide as the window (a scroll bar that appears takes some of that width, so measure again)
  RealmMap.prototype.fit = function () {
    this.setTile(this.minTile()); this.setTile(this.minTile());
    this.fitted = this.map.kind === 'overworld';
  };
  RealmMap.prototype.setTile = function (n) {
    this.fitted = false;
    this.root.style.setProperty('--rm-tile', n + 'px');
    this.root.style.setProperty('--rm-wall', Math.max(1, Math.min(3, n / 16)) + 'px');
    this.root.classList.toggle('rm-far', n < 34);
    this.root.classList.toggle('rm-very-far', n < 18);
    if (this.mapId) (this.zooms = this.zooms || {})[this.mapId] = n;
  };
  RealmMap.prototype.scheduleRedraw = function () {
    var self = this;
    if (this._redraw) cancelAnimationFrame(this._redraw);
    this._redraw = requestAnimationFrame(function () { self._redraw = null; self.drawLines(); self.drawTerrain(); });
  };

  RealmMap.prototype.enablePan = function () {
    var v = this.viewport, down = null, self = this;
    v.addEventListener('wheel', function (e) {
      if (e.shiftKey) return;                 // shift + wheel still scrolls sideways
      e.preventDefault();
      var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      self.hideTip();
      self.zoom(Math.exp(-dy * 0.0015), e.clientX, e.clientY);
    }, { passive: false });
    v.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('.rm-marker')) return;
      down = { x: e.clientX, y: e.clientY, l: v.scrollLeft, t: v.scrollTop, moved: false };
    });
    window.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!down.moved && Math.abs(dx) + Math.abs(dy) > 5) { down.moved = true; v.classList.add('rm-dragging'); self.hideTip(); }
      if (down.moved) { v.scrollLeft = down.l - dx; v.scrollTop = down.t - dy; }
    });
    window.addEventListener('pointerup', function () {
      if (down && down.moved) { self.suppressClick = true; setTimeout(function () { self.suppressClick = false; }, 0); }
      down = null; v.classList.remove('rm-dragging');
    });
  };

  // ------------------------------------------------------------------ routing
  RealmMap.prototype.fromHash = function () {
    var m = /^#\/?([\w-]+)(?:\/(\d+))?/.exec(location.hash);
    if (!m || !this.data.maps[m[1]]) return false;
    this.show(m[1], m[2]);
    return true;
  };
  // the world map stays where it is; every other map opens in the panel over it
  RealmMap.prototype.show = function (mapId, roomId) {
    var world = this.data.maps.overworld ? 'overworld' : mapId;
    if (!this.mapId) this.render(world);
    this.closeModal(); this.hideTip();
    this.select.value = mapId;
    if (mapId === world) {
      if (this.panel) this.panel.hidden = true;
      if (roomId) this.focus(roomId);
      return;
    }
    if (!this.panel) {
      this.panelBox = el('div', { class: 'rm-panel-box', role: 'dialog', 'aria-label': 'Dungeon map' });
      this.panel = el('div', { class: 'rm-panel', hidden: '' }, [el('div', { class: 'rm-panel-back', title: 'Back to the world map', onclick: function () { this.go('overworld'); }.bind(this) }), this.panelBox]);
      this.host.appendChild(this.panel);
    }
    this.panel.style.top = (this.search.parentNode.offsetTop + this.search.parentNode.offsetHeight + 4) + 'px';
    this.panel.hidden = false;
    if (!this.child) this.child = new RealmMap(this.panelBox, this);
    if (this.child.mapId !== mapId) { this.child.render(mapId); this.panelBox.scrollTop = 0; }
    if (roomId) this.child.focus(roomId);
  };
  RealmMap.prototype.openMap = function () { return this.child && !this.panel.hidden ? this.child.mapId : this.mapId; };
  RealmMap.prototype.go = function (mapId, roomId) {
    if (this.parent) return this.parent.go(mapId, roomId);
    if (this.useHash) {
      var h = '#/' + mapId + (roomId ? '/' + roomId : '');
      if (location.hash !== h) { location.hash = h; return; }
    }
    this.show(mapId, roomId);
  };
  RealmMap.prototype.find = function (q) {
    q = (q || '').trim(); if (!q) return;
    var maps = this.data.maps, cur = this.openMap(), k;
    if (/^\d+$/.test(q)) {
      if (maps[cur].rooms[q]) return this.go(cur, q);
      for (k in maps) if (maps[k].rooms[q]) return this.go(k, q);
    } else {
      var lq = q.toLowerCase(), order = [cur].concat(Object.keys(maps).filter(function (x) { return x !== cur; }));
      for (var i = 0; i < order.length; i++) {
        var rs = maps[order[i]].rooms;
        for (k in rs) {
          var r = rs[k];
          if (r.name.toLowerCase().indexOf(lq) >= 0 || (r.stores || []).some(function (s) { return s.name.toLowerCase().indexOf(lq) >= 0; }) ||
              (r.npcs || []).some(function (n) { return n.name.toLowerCase().indexOf(lq) >= 0; }) ||
              (r.buildings || []).some(function (bl) { return (bl.name + ' ' + (bl.store ? bl.store.name + ' ' + (bl.store.keeper || '') : '') + ' ' + (bl.npcs || []).map(function (n) { return n.name; }).join(' ')).toLowerCase().indexOf(lq) >= 0; }))
            return this.go(order[i], k);
        }
        if (maps[order[i]].name.toLowerCase().indexOf(lq) >= 0 && maps[order[i]].room_count) return this.go(order[i]);
      }
    }
    this.search.setCustomValidity('No room found'); this.search.reportValidity();
    var s = this.search; setTimeout(function () { s.setCustomValidity(''); }, 1500);
  };

  RealmMap.prototype.focus = function (roomId) {
    var t = this.tiles[roomId];
    if (!t) return;
    // the overworld opens zoomed right out: come closer to show one square
    if (this.map.kind === 'overworld' && this.tileSize() < 40) { this.setTile(44); this.scheduleRedraw(); }
    var v = this.viewport, vr = v.getBoundingClientRect(), tr = t.getBoundingClientRect();
    v.scrollLeft += tr.left - vr.left - vr.width / 2 + tr.width / 2;
    v.scrollTop += tr.top - vr.top - vr.height / 2 + tr.height / 2;
    t.classList.add('rm-flash');
    setTimeout(function () { t.classList.remove('rm-flash'); }, 1800);
  };

  // ------------------------------------------------------------------ rendering
  RealmMap.prototype.render = function (mapId) {
    var self = this, m = this.data.maps[mapId];
    var plain = m.kind !== 'overworld';
    this.mapId = mapId; this.map = m; this.tiles = {}; this.floorEls = {};
    this.root.classList.toggle('rm-plain', plain);
    if (!this.worldLegend) this.worldLegend = Array.prototype.slice.call(this.legend.childNodes);
    this.select.value = mapId;
    this.root.setAttribute('data-map-kind', m.kind);
    this.title.textContent = m.name;
    this.viewport.textContent = '';
    this.closeModal();

    var floors = {}, rooms = m.rooms, ids = Object.keys(rooms);
    ids.forEach(function (id) { var f = rooms[id].floor == null ? 0 : rooms[id].floor; (floors[f] = floors[f] || []).push(rooms[id]); });
    var labels = {}; (m.floors || []).forEach(function (f) { labels[f.id] = f.label; });
    this.markers = this.buildMarkers(m);
    // rooms of one dungeon mostly share the first digits: show the last three, as "Room Numbers: 34xxx" (else the whole number)
    var heads = {}; ids.forEach(function (id) { heads[id.length > 3 ? id.slice(0, -3) : ''] = 1; });
    this.numHead = plain && Object.keys(heads).length === 1 ? Object.keys(heads)[0] : '';
    this.renderDungeonHeader(m);
    this.renderStatus(m);
    var cols = 0;
    Object.keys(floors).forEach(function (f) { var xs = floors[f].map(function (r) { return r.x; }); cols = Math.max(cols, Math.max.apply(null, xs) - Math.min.apply(null, xs) + 1); });
    m.__lines = plain && ids.some(function (id) { return (rooms[id].connections || []).some(function (c) { return self.isLine(rooms[id], c); }); });
    this.legend.textContent = '';
    (plain ? this.buildPlainLegend(m) : this.worldLegend).forEach(function (n) { self.legend.appendChild(n); });
    this.cols = plain ? cols : Math.max(cols, m.cols || 0);
    var kept = (this.zooms || {})[mapId], min = this.minTile(), out = !kept || kept <= min * 1.02;
    this.setTile(out ? min : kept);
    var fids = Object.keys(floors).map(Number).sort(function (a, b) { return a - b; });
    if (!fids.length) this.viewport.appendChild(el('p', { text: 'This place has not been mapped yet.' }));
    fids.forEach(function (fid) {
      var rs = floors[fid];
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      rs.forEach(function (r) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x); maxY = Math.max(maxY, r.y); });
      if (m.kind === 'overworld') { minX = 1; minY = 1; maxX = Math.max(maxX, m.cols || 0); maxY = Math.max(maxY, m.rows || 0); }
      var grid = el('div', { class: 'rm-grid', style: 'grid-template-columns:repeat(' + (maxX - minX + 1) + ',var(--rm-tile));grid-template-rows:repeat(' + (maxY - minY + 1) + ',var(--rm-tile))' });
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rm-links');
      var canvas = self.terrainOn || plain ? el('canvas', { class: 'rm-terrain', 'aria-hidden': 'true' }) : null;
      var wrap = el('div', { class: 'rm-gridwrap' }, [canvas, grid, svg]);
      var label = m.kind === 'overworld' ? null : (labels[fid] || ('Floor ' + fid));
      var sec = el('section', { class: 'rm-floor', 'data-floor': fid, id: 'rm-' + mapId + '-floor-' + fid }, plain ? [wrap, fids.length > 1 ? el('h3', { text: label }) : null] : [wrap]);
      self.floorEls[fid] = { sec: sec, grid: grid, svg: svg, canvas: canvas, minX: minX, minY: minY, maxX: maxX, maxY: maxY, rooms: rs };
      rs.forEach(function (r) { grid.appendChild(self.renderTile(r, minX, minY)); });
      self.viewport.appendChild(sec);
    });
    if (out) this.fit();
    this.viewport.scrollTop = 0; this.viewport.scrollLeft = 0;
    requestAnimationFrame(function () { self.drawLines(); self.drawTerrain(); });
  };

  // says plainly whether a map is complete, and lists every side and door that is still to do
  RealmMap.prototype.renderStatus = function (m) {
    var b = this.statusBox, self = this, todo = m.to_do || [];
    b.textContent = ''; b.hidden = m.complete == null;
    if (b.hidden) return;
    b.className = 'rm-status ' + (m.complete ? 'rm-done' : 'rm-notdone');
    var sides = todo.filter(function (d) { return d.side; }), doors = todo.filter(function (d) { return !d.side; }), bits = [];
    function n(k, one, many) { return k + ' ' + (k === 1 ? one : many); }
    if (sides.length) bits.push(n(sides.length, 'side', 'sides') + ' not crossed yet');
    if (doors.length) bits.push(n(doors.length, 'door or stairway', 'doors or stairways') + ' not opened yet');
    if (!m.room_count) bits.push('not mapped yet');
    else if (!bits.length && !m.complete) bits.push('only the entrance is known');
    b.appendChild(el('strong', { text: m.complete ? 'Map complete' : 'Map not complete' }));
    if (bits.length) b.appendChild(el('span', { text: ': ' + bits.join(', ') + '.' }));
    if (!todo.length) return;
    var by = {}, order = [];
    todo.forEach(function (d) { if (!by[d.room]) { by[d.room] = []; order.push(d.room); } by[d.room].push(d.side || d.way); });
    b.appendChild(el('div', { class: 'rm-todo' }, ['Still to do: '].concat(order.map(function (id) {
      return el('button', { type: 'button', text: id + ' ' + by[id].join(', '), title: 'Show room ' + id, onclick: function () { self.focus(id); } });
    }))));
  };

  RealmMap.prototype.renderDungeonHeader = function (m) {
    var d = this.dungeon, self = this;
    d.textContent = '';
    if (m.kind === 'overworld') { d.hidden = true; return; }
    d.hidden = false;
    var ow = this.data.maps.overworld;
    var entrance = m.entrance_room ? el('a', { href: '#/overworld/' + m.entrance_room, text: '#' + m.entrance_room + (m.entrance_square_name ? ' (' + m.entrance_square_name + ')' : ''),
      onclick: function (e) { e.preventDefault(); self.go('overworld', ow.rooms[m.entrance_room] ? m.entrance_room : null); } }) : '—';
    var info = el('div', { class: 'rm-dungeon-info' });
    if (m.region) info.appendChild(el('p', { class: 'rm-where', text: '~ ' + (/^(in|near|north|south|east|west) /i.test(m.region) ? '' : 'in ') + m.region + ' ~' }));
    if (m.directions) info.appendChild(el('p', { text: m.directions }));
    info.appendChild(el('p', null, ['Exterior Entrance: ', entrance]));
    if (m.recommended_level || m.creature_levels) info.appendChild(el('p', null, [el('span', { class: 'rm-red', text: (m.recommended_level ? 'Recommended Level: ' : 'Creature Levels: ') }), String(m.recommended_level || m.creature_levels)]));
    if (this.numHead) info.appendChild(el('p', { text: 'Room Numbers: ' + this.numHead + 'xxx' }));
    if (m.notes) info.appendChild(el('p', { class: 'rm-notes', text: m.notes }));
    (m.mapping_notes || []).forEach(function (s) { info.appendChild(el('p', { class: 'rm-notes', text: s })); });
    var mons = el('div', { class: 'rm-monsters' }, [el('h3', { text: 'Monsters' })]);
    if ((m.monsters || []).length) {
      mons.appendChild(el('ul', null, m.monsters.map(function (x) {
        return el('li', { title: x.also_found_in ? 'Also found in ' + x.also_found_in : null, text: x.name + (x.level ? ' (lvl ' + x.level + ')' : '') + (x.kind === 'boss' ? ' — boss' : '') });
      })));
    } else mons.appendChild(el('p', { text: 'None recorded.' }));
    if ((m.npcs || []).length) mons.appendChild(el('p', { text: 'NPCs: ' + m.npcs.join(', ') }));
    d.append(mons, info);
  };

  // markers: one letter per pair of rooms that are linked but not drawn side by side
  RealmMap.prototype.buildMarkers = function (m) {
    var out = {}, used = {}, next = 0, rooms = m.rooms;
    function add(id, letter, target) {
      out[id] = out[id] || [];
      if (!out[id].some(function (x) { return x.letter === letter && x.target === target; })) out[id].push({ letter: letter, target: target });
    }
    function nextLetter() {
      var s; do { var n = next++; s = ''; do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); } while (used[s]);
      return s;
    }
    Object.keys(rooms).forEach(function (id) { (rooms[id].connections || []).forEach(function (c) { if (c.marker) used[c.marker] = 1; }); });
    Object.keys(rooms).forEach(function (id) {
      var r = rooms[id];
      (r.connections || []).forEach(function (c) {
        var t = c.to_room && rooms[c.to_room];
        if (!t || (c.to_map && c.to_map !== m.id)) return;
        var sameFloor = (t.floor == null ? 0 : t.floor) === (r.floor == null ? 0 : r.floor);
        if (sameFloor && !c.marker) return; // drawn as an adjacency or dashed line
        if (sameFloor && c.marker) { /* keep the given letter */ }
        var letter = c.marker;
        if (!letter) {
          var back = (t.connections || []).filter(function (b) { return b.to_room === id && b.marker; })[0];
          letter = back ? back.marker : nextLetter();
          c.marker = letter;
        }
        add(id, letter, c.to_room); add(c.to_room, letter, id);
      });
    });
    return out;
  };

  RealmMap.prototype.renderTile = function (r, minX, minY) {
    var self = this;
    var w = r.walls || {};
    var t = el('div', {
      class: 'rm-tile', role: 'button', tabindex: '-1', 'data-room': r.id,
      'data-status': r.status || null, 'data-region': r.region || null, 'data-combat': r.combat || null,
      'data-n': w.north || 'wall', 'data-s': w.south || 'wall', 'data-e': w.east || 'wall', 'data-w': w.west || 'wall',
      style: 'grid-column:' + (r.x - minX + 1) + ';grid-row:' + (r.y - minY + 1)
    });
    if (r.dungeon_link) t.setAttribute('data-dungeon', r.dungeon_link);
    if ((this.map.to_do || []).some(function (d) { return !d.side && d.room === r.id; })) t.classList.add('rm-todo-door');
    var plain = this.map.kind !== 'overworld';
    t.appendChild(el('span', { class: 'rm-num', text: this.numHead ? r.id.slice(-3) : r.id }));
    if (plain) {
      var sy = roomSymbols(r).slice(0, 4);
      if (sy.length) t.appendChild(el('span', { class: 'rm-arts rm-arts-' + sy.length }, sy.map(art)));
    }
    // icons
    var types = {};
    (r.assets || []).forEach(function (a) { types[a.type] = 1; });
    if ((r.stores || []).length || (r.buildings || []).some(function (b) { return b.store; })) types.store = 1;
    if ((r.npcs || []).length) types.npc = 1;
    var shown = ICON_ORDER.filter(function (k) { return types[k]; }).slice(0, MAX_ICONS);
    if (shown.length && !plain) t.appendChild(el('span', { class: 'rm-icons' }, shown.map(icon)));
    // edges: doors, one-way, barriers on side passages
    Object.keys(SIDES).forEach(function (side) {
      if (w[side] === 'door' && !plain) t.appendChild(el('span', { class: 'rm-edge rm-door ' + SIDES[side], title: 'Door' }));
    });
    (r.connections || []).forEach(function (c) {
      var side = self.sideOf(r, c.to_room);
      if (!side || plain) return;   // dungeon maps draw doors, barriers and arrows on the canvas
      if (c.barrier) t.appendChild(el('span', { class: 'rm-edge rm-barrier rm-barrier-' + c.barrier + ' ' + SIDES[side], title: (self.data.legend.barriers || {})[c.barrier] || c.barrier, text: c.barrier === 'kill_to_open' ? '✕' : '?' }));
      if (c.one_way) {
        var back = self.map.rooms[c.to_room] && (self.map.rooms[c.to_room].connections || []).some(function (b) { return b.to_room === r.id; });
        if (!back) t.appendChild(el('span', { class: 'rm-edge rm-oneway ' + SIDES[side], title: 'One-way', text: { north: '↑', south: '↓', east: '→', west: '←' }[side] }));
      }
    });
    // floor markers
    var mk = this.markers[r.id];
    if (mk) {
      t.appendChild(el('span', { class: 'rm-markers' }, mk.map(function (x) {
        var tr = self.map.rooms[x.target];
        var where = tr && tr.floor != null ? ((self.map.floors || []).filter(function (f) { return f.id === tr.floor; })[0] || {}).label : '';
        return el('button', { type: 'button', class: 'rm-marker', style: plain ? 'background:' + letterColour(x.letter) : null, text: x.letter, title: 'Go to room ' + x.target + (where ? ' (' + where + ')' : ''),
          onclick: function (e) { e.stopPropagation(); self.focus(x.target); } });
      })));
    }
    t.addEventListener('click', function () { if (!self.suppressClick) self.openRoom(r); });
    t.addEventListener('mouseenter', function (e) { self.showTip(r, e); });
    t.addEventListener('mousemove', function (e) { self.moveTip(e); });
    t.addEventListener('mouseleave', function () { self.hideTip(); });
    this.tiles[r.id] = t;
    return t;
  };

  RealmMap.prototype.sideOf = function (r, toId) {
    var t = this.map.rooms[toId];
    if (!t || (t.floor || 0) !== (r.floor || 0)) return null;
    for (var s in DELTA) if (t.x - r.x === DELTA[s][0] && t.y - r.y === DELTA[s][1]) return s;
    return null;
  };

  // a link between two rooms on the same floor that aren't side by side and have no letter: drawn as a line
  RealmMap.prototype.isLine = function (r, c) {
    var m = this.map, t = c.to_room && m.rooms[c.to_room];
    return !!t && !(c.to_map && c.to_map !== m.id) && (t.floor || 0) === (r.floor || 0) && !this.sideOf(r, c.to_room) && !!(LINE_TYPES[c.type] || c.via) && !(m.kind !== 'overworld' && c.marker);
  };

  RealmMap.prototype.drawLines = function () {
    var self = this, m = this.map;
    if (!m || !this.floorEls) return;
    Object.keys(this.floorEls).forEach(function (fid) {
      var F = self.floorEls[fid], svg = F.svg;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var gw = F.grid.parentNode.offsetWidth, gh = F.grid.parentNode.offsetHeight;
      svg.setAttribute('width', gw); svg.setAttribute('height', gh);
      var defs = document.createElementNS(svg.namespaceURI, 'defs');
      defs.innerHTML = '<marker id="rm-arrow-' + fid + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker>';
      svg.appendChild(defs);
      var seen = {};
      F.rooms.forEach(function (r) {
        (r.connections || []).forEach(function (c) {
          var t = c.to_room && m.rooms[c.to_room];
          if (!self.isLine(r, c)) return;
          var key = [r.id, c.to_room].sort().join('-');
          if (seen[key] && !c.one_way) return; seen[key] = 1;
          var a = self.tiles[r.id], b = self.tiles[c.to_room];
          if (!a || !b) return;
          if (m.kind !== 'overworld') {        // green dashes with square corners
            var ax = a.offsetLeft + F.grid.offsetLeft + a.offsetWidth / 2, ay = a.offsetTop + F.grid.offsetTop + a.offsetHeight / 2;
            var bx = b.offsetLeft + F.grid.offsetLeft + b.offsetWidth / 2, by = b.offsetTop + F.grid.offsetTop + b.offsetHeight / 2;
            var path = document.createElementNS(svg.namespaceURI, 'path');
            path.setAttribute('d', 'M' + ax + ' ' + ay + 'V' + by + 'H' + bx); path.setAttribute('class', 'rm-plainlink');
            if (c.one_way) path.setAttribute('marker-end', 'url(#rm-arrow-' + fid + ')');
            svg.appendChild(path); return;
          }
          var line = document.createElementNS(svg.namespaceURI, 'line');
          line.setAttribute('x1', a.offsetLeft + a.offsetWidth / 2); line.setAttribute('y1', a.offsetTop + a.offsetHeight / 2);
          line.setAttribute('x2', b.offsetLeft + b.offsetWidth / 2); line.setAttribute('y2', b.offsetTop + b.offsetHeight / 2);
          line.setAttribute('class', 'rm-link rm-link-' + c.type + (c.one_way ? ' rm-link-oneway' : ''));
          if (c.one_way) line.setAttribute('marker-end', 'url(#rm-arrow-' + fid + ')');
          svg.appendChild(line);
        });
      });
    });
  };

  // ------------------------------------------------------------------ terrain (painted map)
  // One canvas per floor, under the tiles. Drawn at a capped resolution and stretched by CSS,
  // then redrawn sharper after each zoom. Colours can be overridden: window.REALM_MAP_TERRAIN = { forest: '#2e5a2a', ... }
  var TERRAIN = Object.assign({
    sea: '#3d6f9e', grass: '#8fb35a', forest: '#4f7d36', hills: '#a3a56a', desert: '#e2c98a', dunes: '#dcbd76',
    snow: '#eef3f6', swamp: '#5f7347', town: '#b99d78', wasteland: '#9a6b4f', water: '#5b8fc4', cave: '#5d5650',
    temple: '#c9c0a8', river: '#3f7fc4', road: '#c8a36a', roof: '#a5482f', wall: '#e8d6b4', tree: '#2f5a24',
    mountain: '#8a8378', peak: '#ffffff', ink: '#2b2218'
  }, window.REALM_MAP_TERRAIN || {});
  var GROUND_MIX = 0.35;   // how much of each room's own ground colour (from its art) tints the terrain colour

  function hexRgb(h) { h = (h || '#888888').replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function mix(a, b, t) { var x = hexRgb(a), y = hexRgb(b); return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(x[i] * (1 - t) + y[i] * t); }).join(',') + ')'; }
  function shade(c, f) { var x = hexRgb(c); return 'rgb(' + x.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * f))); }).join(',') + ')'; }
  function rng(seed) { var s = (seed * 2654435761) >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return (s % 10000) / 10000; }; }
  var WATERY = { water: 1 };

  // Top-down pictures of the overworld, in the folder named by data-ground: <column block>_<row block>.webp, each holding
  // 10 x 10 squares of 64 pixels, the first starting at column 1, row 1. all.webp is the whole land, 12 pixels a square: it
  // shows first, and the sharp ones take its place. Until it has come the ground is painted as before.
  var GROUND = { block: 10, size: 64, smallSize: 12 };
  RealmMap.prototype.ground = function () {
    var self = this, base = this.host.getAttribute('data-ground');
    if (!base) return null;
    if (!this._ground) {
      var G = this._ground = { blocks: {}, left: 0 }, rooms = this.data.maps.overworld.rooms, want = {};
      Object.keys(rooms).forEach(function (k) { want[Math.floor((rooms[k].x - 1) / GROUND.block) + '_' + Math.floor((rooms[k].y - 1) / GROUND.block)] = 1; });
      G.left = Object.keys(want).length;
      var all = new Image();
      all.onload = function () { G.small = all; if (G.left) self.scheduleRedraw(); };
      all.src = base + 'all.webp';
      Object.keys(want).forEach(function (k) {
        var i = new Image();
        i.onload = function () { G.blocks[k] = i; if (!--G.left) self.scheduleRedraw(); };
        i.src = base + k + '.webp';
      });
    }
    return this._ground.small || !this._ground.left ? this._ground : null;
  };
  RealmMap.prototype.drawTerrain = function () {
    if (this.floorEls && this.map && this.map.kind !== 'overworld') return this.drawPlain();
    if (!this.terrainOn || !this.floorEls) return;
    var self = this, m = this.map, T = this.tileSize(), dpr = window.devicePixelRatio || 1;
    Object.keys(this.floorEls).forEach(function (fid) {
      var F = self.floorEls[fid], cv = F.canvas;
      if (!cv) return;
      var world = m.kind === 'overworld', pad = world ? WATER : 0;
      var cols = F.maxX - F.minX + 1 + 2 * pad, rows = F.maxY - F.minY + 1 + 2 * pad;
      var res = Math.min(T * dpr, 96, Math.sqrt(26e6 / (cols * rows)));   // pixels per tile on the canvas
      res = Math.max(8, Math.floor(res));
      var ground = world && self.ground();                // the top-down pictures, once they are here
      var stage = ground ? (ground.left ? 1 : 2) : 0;
      if (cv._res === res && cv._map === m.id && cv._ground === stage) return;
      cv._res = res; cv._map = m.id; cv._ground = stage;
      cv.width = cols * res; cv.height = rows * res;
      var g = cv.getContext('2d');
      var at = {}, wet = {};
      F.rooms.forEach(function (r) { at[(r.x - F.minX) + ',' + (r.y - F.minY)] = r; wet[(r.x - F.minX + pad) + ',' + (r.y - F.minY + pad)] = r; });
      if (m.kind === 'overworld') { g.fillStyle = TERRAIN.sea; g.fillRect(0, 0, cv.width, cv.height); seaWaves(g, cols, rows, res, wet); }
      g.translate(pad * res, pad * res);
      if (ground) {
        g.imageSmoothingQuality = 'high';
        F.rooms.forEach(function (r) {
          var c = r.x - 1, w = r.y - 1, G = GROUND, b = ground.blocks[Math.floor(c / G.block) + '_' + Math.floor(w / G.block)];
          if (!b && ground.small) { g.drawImage(ground.small, c * G.smallSize, w * G.smallSize, G.smallSize, G.smallSize, (r.x - F.minX) * res, (r.y - F.minY) * res, res, res); return; }
          if (b) g.drawImage(b, (c % G.block) * G.size, (w % G.block) * G.size, G.size, G.size, (r.x - F.minX) * res, (r.y - F.minY) * res, res, res);
        });
        F.rooms.forEach(function (r) { if (has(r, 'dungeon')) paintFeatures(g, { id: r.id, status: r.status, features: ['dungeon'] }, (r.x - F.minX) * res, (r.y - F.minY) * res, res); });
        return;
      }
      F.rooms.forEach(function (r) { paintGround(g, r, (r.x - F.minX) * res, (r.y - F.minY) * res, res); });
      // rivers and roads join the centres of neighbouring squares that have them
      ['road', 'river'].forEach(function (kind) {
        F.rooms.forEach(function (r) {
          if (!has(r, kind) || UNEXPLORED[r.status]) return;
          var x = (r.x - F.minX) * res, y = (r.y - F.minY) * res, c = res / 2, linked = 0;
          g.save(); lineStyle(g, kind, res);
          Object.keys(DELTA).forEach(function (s) {
            var n = at[(r.x - F.minX + DELTA[s][0]) + ',' + (r.y - F.minY + DELTA[s][1])];
            if (n && (has(n, kind) || (kind === 'river' && (WATERY[n.terrain] || has(n, 'lake'))))) {
              if ((r.walls || {})[s] === 'wall' && kind === 'road') return;
              g.beginPath(); g.moveTo(x + c, y + c); g.lineTo(x + c + DELTA[s][0] * c, y + c + DELTA[s][1] * c); g.stroke(); linked++;
            }
          });
          if (!linked) { g.beginPath(); g.moveTo(x + res * 0.2, y + res * 0.7); g.quadraticCurveTo(x + c, y + res * 0.35, x + res * 0.8, y + res * 0.6); g.stroke(); }
          g.restore();
        });
      });
      F.rooms.forEach(function (r) { paintFeatures(g, r, (r.x - F.minX) * res, (r.y - F.minY) * res, res); });
    });
  };
  // dungeon maps: tan squares in a grey frame with a shadow, thin black walls, gaps where you can walk through
  RealmMap.prototype.drawPlain = function () {
    var self = this, m = this.map, T = this.tileSize(), dpr = window.devicePixelRatio || 1;
    Object.keys(this.floorEls).forEach(function (fid) {
      var F = self.floorEls[fid], cv = F.canvas, s = Math.max(8, Math.min(T * dpr, 160));
      var cols = F.maxX - F.minX + 1, rows = F.maxY - F.minY + 1;
      cv.width = Math.round((cols + 2 * PAD) * s); cv.height = Math.round((rows + 2 * PAD) * s);
      var g = cv.getContext('2d'), at = {}, px = Math.max(1, Math.round(s / 44)), o = PAD * s;
      function X(x) { return Math.round(o + x * s); }
      F.rooms.forEach(function (r) { at[(r.x - F.minX) + ',' + (r.y - F.minY)] = r; });
      var cells = Object.keys(at).map(function (k) { return k.split(',').map(Number); });
      // gaps closed in by rooms are filled with the frame's grey, as on the old maps: whatever can't be reached from outside
      var out = {}, todo = [[-1, -1]], holes = [];
      while (todo.length) {
        var q = todo.pop(), qk = q[0] + ',' + q[1];
        if (out[qk] || at[qk] || q[0] < -1 || q[1] < -1 || q[0] > cols || q[1] > rows) continue;
        out[qk] = 1; Object.keys(DELTA).forEach(function (k) { todo.push([q[0] + DELTA[k][0], q[1] + DELTA[k][1]]); });
      }
      for (var hy = 0; hy < rows; hy++) for (var hx = 0; hx < cols; hx++) if (!at[hx + ',' + hy] && !out[hx + ',' + hy]) holes.push([hx, hy]);
      function layer(colour, grow, dx, list) {
        g.fillStyle = colour;
        (list || cells).forEach(function (c) { var a = X(c[0]) - grow + dx, b = X(c[1]) - grow + dx; g.fillRect(a, b, X(c[0] + 1) - X(c[0]) + 2 * grow, X(c[1] + 1) - X(c[1]) + 2 * grow); });
      }
      var f = Math.round(FRAME * s);
      layer(PLAIN.shadow, f + px, Math.round(s * 0.12));
      layer(PLAIN.ink, f + px, 0);
      layer(PLAIN.frame, f, 0); if (holes.length) layer(PLAIN.frame, Math.ceil(s * 0.02), 0, holes);
      layer(PLAIN.ink, px, 0);
      F.rooms.forEach(function (r) {
        var x = X(r.x - F.minX), y = X(r.y - F.minY), x2 = X(r.x - F.minX + 1), y2 = X(r.y - F.minY + 1), un = UNEXPLORED[r.status];
        g.fillStyle = un ? PLAIN.unexplored : PLAIN.room; g.fillRect(x, y, x2 - x, y2 - y);
        if (un && T >= 30 && !roomSymbols(r).length) { g.fillStyle = '#8d8780'; g.font = Math.round(s * 0.19) + 'px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('not', (x + x2) / 2, y + s * 0.34); g.fillText('explored', (x + x2) / 2, y + s * 0.54); }
      });
      // sides: each shared side once, using what either room says about it
      F.rooms.forEach(function (r) {
        Object.keys(DELTA).forEach(function (side) {
          var d = DELTA[side], gx = r.x - F.minX, gy = r.y - F.minY, n = at[(gx + d[0]) + ',' + (gy + d[1])];
          if (n && (side === 'north' || side === 'west')) return;
          var back = { north: 'south', south: 'north', east: 'west', west: 'east' }[side];
          var k = [(r.walls || {})[side] || 'wall']; if (n) k.push((n.walls || {})[back] || 'wall');
          var way = 0, barrier = null;
          (r.connections || []).forEach(function (c) { if (n && c.to_room === n.id) { barrier = barrier || c.barrier; if (c.one_way) way = 1; } });
          if (n) (n.connections || []).forEach(function (c) { if (c.to_room === r.id) { barrier = barrier || c.barrier; if (c.one_way) way = way ? 0 : -1; } });
          var kind = barrier || (k.indexOf('door') >= 0 ? 'door' : k.indexOf('open') >= 0 || way ? 'open' : k.indexOf('open_not_explored') >= 0 ? 'open_not_explored' : 'wall');
          if (!n && kind === 'wall') return;                                  // the outline is already there
          // local drawing: u runs along the side, v across it (positive = out of room r)
          g.save();
          if (d[0]) { g.translate(X(gx + (d[0] > 0 ? 1 : 0)), X(gy)); if (d[0] < 0) g.scale(-1, 1); }
          else { g.translate(X(gx), X(gy + (d[1] > 0 ? 1 : 0))); if (d[1] < 0) g.scale(1, -1); g.transform(0, 1, 1, 0, 0, 0); }
          // now x = across, y = along
          function bar(a, b, w, col) { g.fillStyle = col; g.fillRect(-w / 2, a * s, w, (b - a) * s); }
          var w = px * (n ? 1 : 1.5);
          if (!n && kind !== 'door') { bar(0.27, 0.73, px * 3, PLAIN.room); }
          if (kind === 'wall') bar(0, 1, w, PLAIN.ink);
          else if (kind === 'open') {
            if (n) { bar(0, 0.22, w, PLAIN.ink); bar(0.78, 1, w, PLAIN.ink); }
            else for (var i = 0; i < 4; i++) bar(0.28 + i * 0.12, 0.35 + i * 0.12, px * 2, PLAIN.link);
          } else if (kind === 'open_not_explored') { 
            var ow = Math.max(3, s * 0.1), dir = n && (n.walls || {})[back] === 'open_not_explored' && (r.walls || {})[side] !== 'open_not_explored' ? -1 : 1;
            bar(0.06, 0.94, ow + 2 * px, PLAIN.ink); bar(0.06 + px / s, 0.94 - px / s, ow, NOT_CROSSED);
            g.fillStyle = NOT_CROSSED; g.strokeStyle = PLAIN.ink; g.lineWidth = px;
            g.beginPath(); g.moveTo(dir * (ow / 2 + px), 0.34 * s); g.lineTo(dir * (ow / 2 + s * 0.2), 0.5 * s); g.lineTo(dir * (ow / 2 + px), 0.66 * s); g.closePath(); g.fill(); g.stroke();
          }
          else if (kind === 'kill_to_open') for (i = 0; i < 7; i++) bar(0.03 + i * 0.14, 0.12 + i * 0.14, px * 2, PLAIN.red);
          else {
            bar(0, 1, w, PLAIN.ink);
            var dw = Math.max(4, s * 0.12); bar(0.28, 0.72, dw + 2 * px, PLAIN.ink); bar(0.28 + px / s, 0.72 - px / s, dw, kind === 'door' ? PLAIN.door : '#ffe94a');
          }
          if (way) { g.fillStyle = PLAIN.red; [0.34, 0.54].forEach(function (u) { g.beginPath(); g.moveTo(-way * s * 0.07, u * s); g.lineTo(way * s * 0.08, (u + 0.07) * s); g.lineTo(-way * s * 0.07, (u + 0.14) * s); g.closePath(); g.fill(); }); }
          g.restore();
        });
      });
    });
  };
  function has(r, f) { return (r.features || []).indexOf(f) >= 0; }
  function lineStyle(g, kind, res) {
    g.lineCap = 'round';
    if (kind === 'river') { g.strokeStyle = TERRAIN.river; g.lineWidth = Math.max(2, res * 0.16); }
    else { g.strokeStyle = TERRAIN.road; g.lineWidth = Math.max(1.5, res * 0.09); g.setLineDash([res * 0.12, res * 0.06]); }
  }
  function seaWaves(g, cols, rows, res, at) {
    if (res < 14) return;
    g.save(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = Math.max(1, res / 32);
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
      if (at[x + ',' + y] || (x * 7 + y * 13) % 5) continue;
      var px = x * res + res * 0.3, py = y * res + res * 0.5;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + res * 0.1, py - res * 0.1, px + res * 0.2, py); g.quadraticCurveTo(px + res * 0.3, py + res * 0.1, px + res * 0.4, py); g.stroke();
    }
    g.restore();
  }
  var UNEXPLORED = { laid_out: 1, not_built: 1 };
  function paintGround(g, r, x, y, s) {
    if (UNEXPLORED[r.status]) {
      g.fillStyle = '#ffffff'; g.fillRect(x, y, s, s);
      if (s >= 30) { g.fillStyle = '#555'; g.font = 'bold ' + Math.round(s * 0.13) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('Not', x + s / 2, y + s * 0.5); g.fillText('explored', x + s / 2, y + s * 0.66); }
      return;
    }
    var t = r.terrain || 'grass', base = TERRAIN[t] || TERRAIN.grass;
    var col = r.ground ? mix(base, r.ground, GROUND_MIX) : base;
    g.fillStyle = col; g.fillRect(x, y, s, s);
    var R = rng(parseInt(r.id, 10) || 7), i, n, px, py;
    g.save(); g.beginPath(); g.rect(x, y, s, s); g.clip();
    // speckle texture in lighter and darker shades of the ground
    n = Math.round(s * s / 90);
    for (i = 0; i < n; i++) { g.fillStyle = R() < 0.5 ? shade(base, 0.86) : shade(base, 1.1); g.fillRect(x + R() * s, y + R() * s, Math.max(1, s / 40), Math.max(1, s / 40)); }
    if (t === 'forest') {
      n = 5 + Math.floor(R() * 4);
      for (i = 0; i < n; i++) tree(g, x + s * (0.12 + R() * 0.76), y + s * (0.18 + R() * 0.7), s * (0.13 + R() * 0.07), R);
    } else if (t === 'grass' || t === 'temple') {
      g.strokeStyle = shade(base, 0.75); g.lineWidth = Math.max(1, s / 48);
      for (i = 0; i < 5; i++) { px = x + R() * s; py = y + R() * s; g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * 0.03, py - s * 0.07); g.moveTo(px + s * 0.05, py); g.lineTo(px + s * 0.06, py - s * 0.08); g.stroke(); }
      if (R() < 0.35) tree(g, x + s * (0.2 + R() * 0.6), y + s * (0.3 + R() * 0.5), s * 0.12, R);
    } else if (t === 'hills') {
      g.strokeStyle = shade(base, 0.62); g.lineWidth = Math.max(1, s / 30);
      for (i = 0; i < 3; i++) { px = x + s * (0.1 + R() * 0.55); py = y + s * (0.35 + R() * 0.5); g.beginPath(); g.arc(px + s * 0.14, py, s * 0.14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    } else if (t === 'desert' || t === 'dunes') {
      g.strokeStyle = shade(base, 0.8); g.lineWidth = Math.max(1, s / 36);
      for (i = 0; i < (t === 'dunes' ? 4 : 2); i++) { px = x + R() * s * 0.6; py = y + s * (0.2 + R() * 0.7); g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + s * 0.18, py - s * 0.12, px + s * 0.36, py); g.stroke(); }
      if (R() < 0.3) { g.fillStyle = '#5f7a3a'; cactus(g, x + s * (0.2 + R() * 0.6), y + s * (0.4 + R() * 0.4), s * 0.1); }
    } else if (t === 'snow') {
      g.fillStyle = '#ffffff';
      for (i = 0; i < 18; i++) g.fillRect(x + R() * s, y + R() * s, Math.max(1, s / 28), Math.max(1, s / 28));
      for (i = 0; i < 3; i++) tree(g, x + s * (0.15 + R() * 0.7), y + s * (0.25 + R() * 0.6), s * 0.12, R, '#2f4f3a', true);
    } else if (t === 'swamp') {
      g.fillStyle = 'rgba(40,70,60,0.55)';
      for (i = 0; i < 3; i++) { g.beginPath(); g.ellipse(x + s * (0.2 + R() * 0.6), y + s * (0.2 + R() * 0.6), s * 0.14, s * 0.07, 0, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = '#2d3a1f'; g.lineWidth = Math.max(1, s / 40);
      for (i = 0; i < 6; i++) { px = x + R() * s; py = y + s * (0.3 + R() * 0.65); g.beginPath(); g.moveTo(px, py); g.lineTo(px - s * 0.03, py - s * 0.13); g.moveTo(px, py); g.lineTo(px + s * 0.03, py - s * 0.12); g.stroke(); }
    } else if (t === 'wasteland') {
      g.strokeStyle = shade(base, 0.6); g.lineWidth = Math.max(1, s / 40);
      for (i = 0; i < 3; i++) { px = x + R() * s; py = y + R() * s; g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * 0.1, py + s * 0.05); g.lineTo(px + s * 0.15, py + s * 0.15); g.stroke(); }
    } else if (t === 'water') {
      g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = Math.max(1, s / 30);
      for (i = 0; i < 3; i++) { px = x + s * (0.15 + R() * 0.4); py = y + s * (0.25 + i * 0.25); g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + s * 0.1, py - s * 0.06, px + s * 0.2, py); g.quadraticCurveTo(px + s * 0.3, py + s * 0.06, px + s * 0.4, py); g.stroke(); }
    } else if (t === 'town') {
      g.strokeStyle = shade(base, 0.82); g.lineWidth = Math.max(1, s / 50);
      for (i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x, y + s * i / 4); g.lineTo(x + s, y + s * i / 4); g.stroke(); }
    } else if (t === 'cave') {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      for (i = 0; i < 4; i++) { g.beginPath(); g.arc(x + R() * s, y + R() * s, s * (0.04 + R() * 0.06), 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }
  function paintFeatures(g, r, x, y, s) {
    if (UNEXPLORED[r.status]) return;
    var R = rng((parseInt(r.id, 10) || 3) + 99);
    if (has(r, 'lake')) { g.fillStyle = TERRAIN.water; g.beginPath(); g.ellipse(x + s * 0.55, y + s * 0.55, s * 0.26, s * 0.17, -0.3, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = Math.max(1, s / 40); g.stroke(); }
    if (has(r, 'mountains') && r.terrain !== 'town') { mountain(g, x + s * 0.3, y + s * 0.55, s * 0.28); mountain(g, x + s * 0.65, y + s * 0.6, s * 0.22); }
    if (has(r, 'coast')) { g.fillStyle = 'rgba(240,225,170,0.85)'; g.fillRect(x, y + s * 0.82, s, s * 0.18); }
    if (has(r, 'buildings')) {
      var n = r.terrain === 'town' ? 3 : 1;
      for (var i = 0; i < n; i++) house(g, x + s * (n === 1 ? 0.5 : 0.22 + i * 0.28), y + s * (n === 1 ? 0.5 : (i % 2 ? 0.45 : 0.62)), s * (n === 1 ? 0.24 : 0.2));
    }
    if (has(r, 'temple')) temple(g, x + s * 0.5, y + s * 0.55, s * 0.3);
    if (has(r, 'ruins')) { g.fillStyle = '#8b8378'; g.fillRect(x + s * 0.2, y + s * 0.55, s * 0.08, s * 0.2); g.fillRect(x + s * 0.32, y + s * 0.62, s * 0.08, s * 0.13); g.fillRect(x + s * 0.2, y + s * 0.72, s * 0.3, s * 0.05); }
    if (has(r, 'dungeon')) { g.fillStyle = '#1b1612'; g.beginPath(); g.arc(x + s * 0.5, y + s * 0.62, s * 0.16, Math.PI, 0); g.lineTo(x + s * 0.66, y + s * 0.72); g.lineTo(x + s * 0.34, y + s * 0.72); g.closePath(); g.fill(); g.strokeStyle = '#7a6f62'; g.lineWidth = Math.max(1, s / 24); g.stroke(); }
  }
  function tree(g, cx, cy, r, R, col, pine) {
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(cx + r * 0.25, cy + r * 0.9, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = col || TERRAIN.tree;
    g.beginPath();
    if (pine || R() < 0.4) { g.moveTo(cx, cy - r * 1.4); g.lineTo(cx + r * 0.8, cy + r * 0.7); g.lineTo(cx - r * 0.8, cy + r * 0.7); g.closePath(); }
    else g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  function cactus(g, cx, cy, h) { g.fillRect(cx - h * 0.12, cy - h, h * 0.24, h); g.fillRect(cx - h * 0.5, cy - h * 0.6, h * 0.38, h * 0.14); g.fillRect(cx - h * 0.5, cy - h * 0.85, h * 0.14, h * 0.3); }
  function mountain(g, cx, cy, r) {
    g.fillStyle = TERRAIN.mountain; g.beginPath(); g.moveTo(cx - r, cy + r * 0.6); g.lineTo(cx, cy - r * 0.8); g.lineTo(cx + r, cy + r * 0.6); g.closePath(); g.fill();
    g.fillStyle = TERRAIN.peak; g.beginPath(); g.moveTo(cx - r * 0.3, cy - r * 0.38); g.lineTo(cx, cy - r * 0.8); g.lineTo(cx + r * 0.3, cy - r * 0.38); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = Math.max(1, r / 14); g.beginPath(); g.moveTo(cx, cy - r * 0.8); g.lineTo(cx + r, cy + r * 0.6); g.stroke();
  }
  function house(g, cx, cy, w) {
    g.fillStyle = TERRAIN.wall; g.fillRect(cx - w / 2, cy - w * 0.2, w, w * 0.55);
    g.fillStyle = TERRAIN.roof; g.beginPath(); g.moveTo(cx - w * 0.62, cy - w * 0.15); g.lineTo(cx, cy - w * 0.62); g.lineTo(cx + w * 0.62, cy - w * 0.15); g.closePath(); g.fill();
    g.fillStyle = TERRAIN.ink; g.fillRect(cx - w * 0.08, cy + w * 0.08, w * 0.16, w * 0.27);
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = Math.max(1, w / 20); g.strokeRect(cx - w / 2, cy - w * 0.2, w, w * 0.55);
  }
  function temple(g, cx, cy, w) {
    g.fillStyle = '#efe8d8'; g.beginPath(); g.moveTo(cx - w * 0.6, cy - w * 0.25); g.lineTo(cx, cy - w * 0.6); g.lineTo(cx + w * 0.6, cy - w * 0.25); g.closePath(); g.fill();
    for (var i = 0; i < 4; i++) g.fillRect(cx - w * 0.5 + i * w * 0.3, cy - w * 0.22, w * 0.1, w * 0.5);
    g.fillRect(cx - w * 0.6, cy + w * 0.28, w * 1.2, w * 0.1);
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = Math.max(1, w / 25); g.strokeRect(cx - w * 0.6, cy + w * 0.28, w * 1.2, w * 0.1);
  }

  // ------------------------------------------------------------------ tooltip
  RealmMap.prototype.showTip = function (r, e) {
    if (this.viewport.classList.contains('rm-dragging')) return;
    var tip = this.tooltip; tip.textContent = '';
    tip.append(this.thumb(r), el('div', { class: 'rm-tip-title', text: r.name + ' — #' + r.id }));
    var bits = [];
    if ((r.stores || []).length) bits.push(r.stores.map(function (s) { return s.name; }).join(', '));
    if (r.dungeon_link) bits.push('Entrance to ' + this.data.maps[r.dungeon_link].name);
    if (bits.length) tip.appendChild(el('div', { class: 'rm-tip-sub', text: bits.join(' · ') }));
    tip.hidden = false; this.moveTip(e);
  };
  RealmMap.prototype.moveTip = function (e) {
    var tip = this.tooltip; if (tip.hidden) return;
    var x = e.clientX + 16, y = e.clientY + 16, w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth) x = e.clientX - w - 16;
    if (y + h > window.innerHeight) y = e.clientY - h - 16;
    tip.style.left = Math.max(0, x) + 'px'; tip.style.top = Math.max(0, y) + 'px';
  };
  RealmMap.prototype.hideTip = function () { this.tooltip.hidden = true; };

  // ------------------------------------------------------------------ popup
  RealmMap.prototype.closeModal = function () { if (this.modal) this.modal.hidden = true; };
  RealmMap.prototype.roomLink = function (mapId, roomId, text) {
    var self = this;
    return el('a', { href: '#/' + mapId + '/' + roomId, text: text, onclick: function (e) { e.preventDefault(); self.closeModal(); self.go(mapId, roomId); } });
  };
  RealmMap.prototype.openRoom = function (r) {
    var self = this, m = this.map, d = this.data, L = d.legend || {}, A = L.asset_types || {};
    this.hideTip();
    var b = this.modalBody; b.textContent = '';
    var img = this.thumb(r); img.className = 'rm-modal-thumb';
    var sub = [];
    if (m.kind !== 'overworld') { var fl = (m.floors || []).filter(function (f) { return f.id === r.floor; })[0]; sub.push(m.name + (fl ? ', ' + fl.label : '')); }
    if (r.region) sub.push(r.region);
    if (r.area) sub.push(r.area);
    if (r.square) sub.push('Square ' + r.square);
    var facts = el('dl', { class: 'rm-facts' });
    function fact(k, v) { if (v) facts.append(el('dt', { text: k }), el('dd', null, [v])); }
    fact('Directions', r.directions);
    fact('Status', (L.statuses || {})[r.status] || r.status);
    fact('Combat', (L.combat || {})[r.combat] || r.combat);
    b.append(img, el('h2', { text: r.name + ' — Room #' + r.id }), el('p', { class: 'rm-sub', text: sub.join(' · ') }), facts);

    if (r.dungeon_link) {
      var dm = d.maps[r.dungeon_link];
      b.appendChild(el('p', null, [el('button', { type: 'button', class: 'rm-dungeon-link', text: 'Enter ' + dm.name + ' →',
        onclick: function () { self.closeModal(); self.go(dm.id); } })]));
    }
    // stores & NPCs
    var sn = el('section', null, [el('h3', { text: 'Stores / NPCs' })]), any = false;
    var inB = {}; (r.buildings || []).forEach(function (bl) { if (bl.store) inB[bl.store.name] = 1; });
    var stores = (r.stores || []).filter(function (s) { return !inB[s.name]; });
    if (stores.length) { any = true; sn.appendChild(el('ul', null, stores.map(function (s) { return el('li', { text: s.name + (s.keeper ? ' (' + s.keeper + ')' : '') }); }))); }
    if ((r.npcs || []).length) { any = true; sn.appendChild(el('ul', null, r.npcs.map(function (n) { return el('li', { title: n.look || null, text: n.name + (n.role ? ' — ' + n.role : '') }); }))); }
    (r.buildings || []).forEach(function (bl) {
      any = true;
      var li = [el('strong', { text: bl.name })];
      if (bl.store) li.push(' — ' + bl.store.name + (bl.store.keeper ? ', kept by ' + bl.store.keeper : '') + (bl.store.sells && bl.store.sells.length ? '; sells ' + bl.store.sells.join(', ') : ''));
      var inner = (bl.npcs || []).map(function (n) { return el('li', { title: n.look || null, text: n.name + ' — ' + n.role }); });
      sn.appendChild(el('div', { class: 'rm-building' }, [el('p', null, li), inner.length ? el('ul', null, inner) : null]));
    });
    if (!any) sn.appendChild(el('p', { text: 'None.' }));
    b.appendChild(sn);
    // monsters
    var ms = el('section', null, [el('h3', { text: 'Monsters' })]);
    var list = r.monsters || [], areaNote = '';
    if (!list.length && m.area_monsters) {
      var key = r.region && m.area_monsters[r.region] ? r.region : (m.area_monsters[r.name] ? r.name : null);
      if (key) { list = m.area_monsters[key]; areaNote = 'Seen in ' + key + ' (area-wide):'; }
    }
    if (!list.length && m.kind !== 'overworld' && (m.monsters || []).length) { list = m.monsters; areaNote = 'Seen in this dungeon:'; }
    if (list.length) {
      if (areaNote) ms.appendChild(el('p', { text: areaNote }));
      ms.appendChild(el('ul', null, list.map(function (x) { return el('li', { text: x.name + (x.level ? ' (lvl ' + x.level + ')' : '') }); })));
    } else ms.appendChild(el('p', { text: 'None recorded.' }));
    b.appendChild(ms);
    // assets grouped by type
    var as = el('section', null, [el('h3', { text: 'Room objects' })]);
    var assets = (r.assets || []).slice();
    (r.buildings || []).forEach(function (bl) { (bl.assets || []).forEach(function (a) { assets.push(Object.assign({}, a, { notes: (a.notes ? a.notes + '; ' : '') + 'inside ' + bl.name })); }); });
    if (assets.length) {
      var groups = {};
      assets.forEach(function (a) { (groups[a.type] = groups[a.type] || []).push(a); });
      var tb = el('tbody');
      ICON_ORDER.concat(Object.keys(groups)).filter(function (k, i, arr) { return groups[k] && arr.indexOf(k) === i; }).forEach(function (k) {
        groups[k].forEach(function (a, i) {
          tb.appendChild(el('tr', null, [
            i === 0 ? el('td', { rowspan: groups[k].length }, [ART.indexOf(k) >= 0 ? art(k) : icon(k), ' ' + (A[k] || k)]) : null,
            el('td', { text: a.name }), el('td', { text: String(a.count || 1) }), el('td', { text: a.notes || '' })]));
        });
      });
      as.appendChild(el('table', null, [el('thead', null, [el('tr', null, ['Type', 'Name', 'Count', 'Notes'].map(function (h) { return el('th', { text: h }); }))]), tb]));
    } else as.appendChild(el('p', { text: 'None recorded.' }));
    b.appendChild(as);
    // exits & links
    var ex = el('section', null, [el('h3', { text: 'Exits & links' })]), ul = el('ul');
    Object.keys(SIDES).forEach(function (s) {
      if (r.exits && r.exits[s]) {
        var w = (r.walls || {})[s];
        ul.appendChild(el('li', null, [s.charAt(0).toUpperCase() + s.slice(1) + ': ', self.roomLink(m.id, r.exits[s], '#' + r.exits[s]), w && w !== 'open' ? ' (' + ((L.wall_values || {})[w] || w) + ')' : '']));
      }
    });
    (r.connections || []).forEach(function (c) {
      if (c.type === 'open_passage' && self.sideOf(r, c.to_room) && !c.barrier && !c.one_way) return;
      var tm = c.to_map || m.id, label = (L.connection_types || {})[c.type] || c.type;
      var parts = [label.charAt(0).toUpperCase() + label.slice(1)];
      if (c.way) parts.push(' (' + c.way + ')');
      parts.push(': ');
      if (c.type === 'dungeon_entrance' && c.to_map) parts.push(el('a', { href: '#/' + c.to_map, text: d.maps[c.to_map].name, onclick: function (e) { e.preventDefault(); self.closeModal(); self.go(c.to_map); } }));
      else if (c.to_room && d.maps[tm] && d.maps[tm].rooms[c.to_room]) parts.push(self.roomLink(tm, c.to_room, (tm !== m.id ? d.maps[tm].name + ' ' : '') + '#' + c.to_room));
      else if (c.to_room) parts.push('#' + c.to_room);
      if (c.marker) parts.push(' [' + c.marker + ']');
      if (c.one_way) parts.push(' — one way');
      if (c.via) parts.push(' — ' + c.via.name);
      if (c.barrier) parts.push(' — ' + ((L.barriers || {})[c.barrier] || c.barrier));
      ul.appendChild(el('li', null, parts));
    });
    ex.appendChild(ul.children.length ? ul : el('p', { text: 'None recorded.' }));
    b.appendChild(ex);
    if (r.notes) b.appendChild(el('section', null, [el('h3', { text: 'Notes' }), el('p', { text: r.notes })]));
    this.modal.hidden = false;
    this.modal.querySelector('.rm-modal-close').focus();
  };

  function boot() { document.querySelectorAll('[data-realm-map]').forEach(function (n) { if (!n.__rm) n.__rm = new RealmMap(n); }); }
  window.RealmMap = RealmMap;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
