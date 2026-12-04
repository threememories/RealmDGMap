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

  // which props get an in-tile icon, most important first (max 5 per tile)
  var ICON_ORDER = ['entrance', 'stairs_up', 'stairs_down', 'teleport', 'riddle_door', 'anagram_door', 'key_door',
    'lever', 'button', 'riddle_chest', 'chest', 'npc', 'store', 'sign', 'altar', 'fountain', 'sarcophagus',
    'creature_cage', 'torch', 'door', 'skull', 'bone_pile', 'fire', 'stand', 'bed', 'mushroom', 'tent', 'stool'];
  var MAX_ICONS = 5;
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

  function RealmMap(root) {
    this.root = root;
    this.src = root.getAttribute('data-src') || 'map_data.json';
    this.thumbs = root.getAttribute('data-thumbs') || 'thumbs/';
    this.ext = root.getAttribute('data-thumb-ext') || '.jpg';
    this.useHash = root.getAttribute('data-hash') !== 'off';
    this.first = root.getAttribute('data-map') || 'overworld';
    root.classList.add('rm');
    root.textContent = 'Loading map…';
    var self = this;
    // map_data.js (loaded by a <script> tag) works offline from file://; otherwise fetch the JSON
    var bundled = root.getAttribute('data-src') ? null : window.REALM_MAP_DATA;
    if (bundled) { setTimeout(function () { self.data = bundled; self.build(); }, 0); return; }
    fetch(this.src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { self.data = d; self.build(); })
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
    img.src = room.thumbnail || (this.thumbs + room.id + this.ext);
    return img;
  };

  RealmMap.prototype.build = function () {
    var self = this, d = this.data, root = this.root;
    root.textContent = '';
    // header: toolbar + dungeon box
    this.select = el('select', { class: 'rm-select', 'aria-label': 'Choose a map', onchange: function () { self.go(this.value); } });
    var maps = Object.keys(d.maps).map(function (k) { return d.maps[k]; });
    maps.sort(function (a, b) { return a.kind === 'overworld' ? -1 : b.kind === 'overworld' ? 1 : a.name.localeCompare(b.name); });
    maps.forEach(function (m) {
      self.select.appendChild(el('option', { value: m.id, text: m.name + (m.room_count ? '' : ' (no layout yet)') }));
    });
    this.backBtn = el('button', { type: 'button', class: 'rm-back', text: 'Back to Overworld', onclick: function () { self.backToOverworld(); } });
    this.search = el('input', { type: 'search', class: 'rm-search', placeholder: 'Room # or name', 'aria-label': 'Find a room' });
    this.search.addEventListener('keydown', function (e) { if (e.key === 'Enter') self.find(this.value); });
    var zoomIn = el('button', { type: 'button', text: '+', title: 'Zoom in', onclick: function () { self.zoom(1.25); } });
    var zoomOut = el('button', { type: 'button', text: '−', title: 'Zoom out', onclick: function () { self.zoom(0.8); } });
    this.title = el('h2', { class: 'rm-title' });
    this.dungeon = el('div', { class: 'rm-dungeon', hidden: '' });
    this.floornav = el('nav', { class: 'rm-floornav', 'aria-label': 'Floors' });
    var header = el('header', { class: 'rm-header' }, [
      el('div', { class: 'rm-toolbar' }, [this.select, this.backBtn, this.search, zoomOut, zoomIn]),
      this.title, this.dungeon, this.floornav]);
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
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') self.closeModal(); });
    this.enablePan();
    if (this.useHash) window.addEventListener('hashchange', function () { self.fromHash(); });
    if (!(this.useHash && this.fromHash())) this.go(this.first);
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
      el('li', null, [sw('rm-sw-unexplored', { 'data-legend': 'open_not_explored' }), 'Open, not mapped through yet']),
      el('li', null, [sw('', null, [el('span', { class: 'rm-edge rm-door n', style: 'position:static;transform:none' })]), 'Door']),
      el('li', null, [sw('', null, ['✕']), 'Kill-to-open barrier']),
      el('li', null, [sw('', null, ['?']), 'Riddle / password door']),
      el('li', null, [sw('', null, ['➜']), 'One-way passage']),
      el('li', null, [sw('', { html: '<svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="currentColor" stroke-dasharray="5 4"/></svg>' }), 'Teleport / warp / lever link']),
      el('li', null, [sw('', null, [el('span', { class: 'rm-marker', text: 'A' })]), 'Matching letters: stairs or portal to the other floor (click to jump)'])
    ]);
    return el('aside', { class: 'rm-legend' }, [el('h3', { text: 'Legend' }), lines, el('h4', { text: 'Room props' }), props]);
  };

  RealmMap.prototype.zoom = function (f) {
    var cur = parseFloat(getComputedStyle(this.root).getPropertyValue('--rm-tile')) || 52;
    var n = Math.max(24, Math.min(140, Math.round(cur * f)));
    this.root.style.setProperty('--rm-tile', n + 'px');
    this.drawLines();
  };

  RealmMap.prototype.enablePan = function () {
    var v = this.viewport, down = null, self = this;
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
    if (this.mapId !== m[1]) this.render(m[1]);
    if (m[2]) this.focus(m[2]);
    return true;
  };
  RealmMap.prototype.go = function (mapId, roomId) {
    if (this.useHash) {
      var h = '#/' + mapId + (roomId ? '/' + roomId : '');
      if (location.hash !== h) { location.hash = h; return; }
    }
    if (this.mapId !== mapId) this.render(mapId);
    if (roomId) this.focus(roomId);
  };
  RealmMap.prototype.backToOverworld = function () {
    var m = this.data.maps[this.mapId];
    this.go('overworld', m && m.entrance_room && this.data.maps.overworld.rooms[m.entrance_room] ? m.entrance_room : null);
  };
  RealmMap.prototype.find = function (q) {
    q = (q || '').trim(); if (!q) return;
    var maps = this.data.maps, cur = this.mapId, k;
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
    var v = this.viewport, vr = v.getBoundingClientRect(), tr = t.getBoundingClientRect();
    v.scrollLeft += tr.left - vr.left - vr.width / 2 + tr.width / 2;
    v.scrollTop += tr.top - vr.top - vr.height / 2 + tr.height / 2;
    t.classList.add('rm-flash');
    setTimeout(function () { t.classList.remove('rm-flash'); }, 1800);
  };

  // ------------------------------------------------------------------ rendering
  RealmMap.prototype.render = function (mapId) {
    var self = this, m = this.data.maps[mapId];
    this.mapId = mapId; this.map = m; this.tiles = {}; this.floorEls = {};
    this.select.value = mapId;
    this.root.setAttribute('data-map-kind', m.kind);
    this.backBtn.hidden = m.kind === 'overworld';
    this.title.textContent = m.name;
    this.renderDungeonHeader(m);
    this.viewport.textContent = '';
    this.floornav.textContent = '';
    this.closeModal();

    var floors = {}, rooms = m.rooms, ids = Object.keys(rooms);
    ids.forEach(function (id) { var f = rooms[id].floor == null ? 0 : rooms[id].floor; (floors[f] = floors[f] || []).push(rooms[id]); });
    var labels = {}; (m.floors || []).forEach(function (f) { labels[f.id] = f.label; });
    this.markers = this.buildMarkers(m);
    var fids = Object.keys(floors).map(Number).sort(function (a, b) { return a - b; });
    if (!fids.length) this.viewport.appendChild(el('p', { text: 'No layout has been mapped for this place yet.' }));
    fids.forEach(function (fid) {
      var rs = floors[fid];
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      rs.forEach(function (r) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x); maxY = Math.max(maxY, r.y); });
      if (m.kind === 'overworld') { minX = 1; minY = 1; maxX = Math.max(maxX, m.cols || 0); maxY = Math.max(maxY, m.rows || 0); }
      var grid = el('div', { class: 'rm-grid', style: 'grid-template-columns:repeat(' + (maxX - minX + 1) + ',var(--rm-tile));grid-template-rows:repeat(' + (maxY - minY + 1) + ',var(--rm-tile))' });
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rm-links');
      var wrap = el('div', { class: 'rm-gridwrap' }, [grid, svg]);
      var label = m.kind === 'overworld' ? null : (labels[fid] || ('Floor ' + fid));
      var sec = el('section', { class: 'rm-floor', 'data-floor': fid, id: 'rm-' + mapId + '-floor-' + fid }, [label ? el('h3', { text: label }) : null, wrap]);
      self.floorEls[fid] = { sec: sec, grid: grid, svg: svg, minX: minX, minY: minY, rooms: rs };
      rs.forEach(function (r) { grid.appendChild(self.renderTile(r, minX, minY)); });
      self.viewport.appendChild(sec);
      if (label) self.floornav.appendChild(el('button', { type: 'button', text: label, onclick: function () { sec.scrollIntoView({ block: 'start' }); } }));
    });
    this.viewport.scrollTop = 0; this.viewport.scrollLeft = 0;
    requestAnimationFrame(function () { self.drawLines(); });
  };

  RealmMap.prototype.renderDungeonHeader = function (m) {
    var d = this.dungeon, self = this;
    d.textContent = '';
    if (m.kind === 'overworld') { d.hidden = true; return; }
    d.hidden = false;
    var ow = this.data.maps.overworld;
    var entrance = m.entrance_room ? el('a', { href: '#/overworld/' + m.entrance_room, text: '#' + m.entrance_room + (m.entrance_square_name ? ' (' + m.entrance_square_name + ')' : ''),
      onclick: function (e) { e.preventDefault(); self.go('overworld', ow.rooms[m.entrance_room] ? m.entrance_room : null); } }) : '—';
    var rec = m.recommended_level ? String(m.recommended_level) : '—';
    if (m.creature_levels) rec += ' (creatures seen: level ' + m.creature_levels + ')';
    var rows = [['Dungeon', m.name], ['Region', m.region || '—'], ['Directions', m.directions || '—'], ['Entrance room', entrance], ['Recommended level', rec]];
    var dl = el('dl');
    rows.forEach(function (r) { dl.append(el('dt', { text: r[0] }), el('dd', null, [r[1]])); });
    var info = el('div', { class: 'rm-dungeon-info' }, [dl]);
    if (m.notes) info.appendChild(el('p', { class: 'rm-notes', text: m.notes }));
    if ((m.mapping_notes || []).length) info.appendChild(el('ul', { class: 'rm-mapping-notes' }, m.mapping_notes.map(function (s) { return el('li', { text: s }); })));
    var mons = el('div', { class: 'rm-monsters' }, [el('h3', { text: 'Monsters' })]);
    if ((m.monsters || []).length) {
      mons.appendChild(el('ul', null, m.monsters.map(function (x) {
        return el('li', { title: x.also_found_in ? 'Also found in ' + x.also_found_in : null, text: x.name + (x.level ? ' (lvl ' + x.level + ')' : '') + (x.kind === 'boss' ? ' — boss' : '') });
      })));
    } else mons.appendChild(el('p', { text: 'None recorded.' }));
    if ((m.npcs || []).length) mons.appendChild(el('p', { text: 'NPCs: ' + m.npcs.join(', ') }));
    d.append(info, mons);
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
    t.appendChild(el('span', { class: 'rm-num', text: r.id }));
    // icons
    var types = {};
    (r.assets || []).forEach(function (a) { types[a.type] = 1; });
    if ((r.stores || []).length || (r.buildings || []).some(function (b) { return b.store; })) types.store = 1;
    if ((r.npcs || []).length) types.npc = 1;
    var shown = ICON_ORDER.filter(function (k) { return types[k]; }).slice(0, MAX_ICONS);
    if (shown.length) t.appendChild(el('span', { class: 'rm-icons' }, shown.map(icon)));
    // edges: doors, one-way, barriers on side passages
    Object.keys(SIDES).forEach(function (side) {
      if (w[side] === 'door') t.appendChild(el('span', { class: 'rm-edge rm-door ' + SIDES[side], title: 'Door' }));
    });
    (r.connections || []).forEach(function (c) {
      var side = self.sideOf(r, c.to_room);
      if (!side) return;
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
        return el('button', { type: 'button', class: 'rm-marker', text: x.letter, title: 'Go to room ' + x.target + (where ? ' (' + where + ')' : ''),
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

  RealmMap.prototype.drawLines = function () {
    var self = this, m = this.map;
    if (!m || !this.floorEls) return;
    Object.keys(this.floorEls).forEach(function (fid) {
      var F = self.floorEls[fid], svg = F.svg;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var gw = F.grid.offsetWidth, gh = F.grid.offsetHeight;
      svg.setAttribute('width', gw); svg.setAttribute('height', gh);
      var defs = document.createElementNS(svg.namespaceURI, 'defs');
      defs.innerHTML = '<marker id="rm-arrow-' + fid + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker>';
      svg.appendChild(defs);
      var seen = {};
      F.rooms.forEach(function (r) {
        (r.connections || []).forEach(function (c) {
          var t = c.to_room && m.rooms[c.to_room];
          if (!t || (c.to_map && c.to_map !== m.id) || (t.floor || 0) !== (r.floor || 0) || self.sideOf(r, c.to_room)) return;
          if (!LINE_TYPES[c.type] && !c.via) return;
          var key = [r.id, c.to_room].sort().join('-');
          if (seen[key] && !c.one_way) return; seen[key] = 1;
          var a = self.tiles[r.id], b = self.tiles[c.to_room];
          if (!a || !b) return;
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
            i === 0 ? el('td', { rowspan: groups[k].length }, [icon(k), ' ' + (A[k] || k)]) : null,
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
