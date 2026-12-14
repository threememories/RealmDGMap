# RealmDGMap

An interactive map of the DG version of The Realm Online: the overworld (one tile per land square) plus every dungeon and other place, with walls, doors, stairs, teleports, shops, NPCs, monsters and room objects.

It is a plain static site with **zero dependencies**: no build step, no framework, no CDN. Fork it, restyle it, or embed it on your own site.

* `index.html` is the viewer page.
* `map.js` and `map.css` are the viewer itself (vanilla JavaScript, functional CSS only).
* `map_data.json` holds all the map data, keyed by map ID.
* `map_data.js` is the same data as a script, so the map opens offline from disk.
* `icons.png` holds the small symbols used on the dungeon maps (one row of 48px cells).
* `ground/` holds the overworld seen from above: 76 pictures of 10 × 10 squares each, named `{column block}_{row block}.webp`, and `all.webp`, the whole land in one small picture that shows first.
* `thumbs/` holds a small picture of every explored room as `{room_id}.jpg` (240×108).
* `CHANGELOG.md` explains how this dataset was merged and lists known conflicts.

## Run it

Download or clone the repo and **double-click `index.html`**. It works offline, straight from disk, in any modern browser. You don't need a web server, Python, Node or an internet connection.

This works because `map_data.js` holds the same data as `map_data.json`, wrapped in a script tag (`window.REALM_MAP_DATA = {...};`), so the browser can load it from `file://`.

**GitHub Pages:** go to Settings → Pages, choose "Deploy from a branch", pick `main` and `/ (root)`. The `.nojekyll` file is already there.

Deep links work through the URL hash. `#/overworld/5014` opens the overworld on room 5014, and `#/faery_caverns` opens a dungeon.

## Using the map

* **Pan:** drag the map, or scroll. **Zoom:** the mouse wheel (zooms around the cursor), or the − / + buttons. Zoomed far out, room numbers and icons hide so the map reads like a map.
* **Terrain:** every square shows its land from above: trees, roads, rivers, roofs and walls, with dungeon entrances marked on top. Without `data-ground` the squares are painted instead, by what each room looks like in the game.
* **Hover** a tile to see a floating thumbnail preview.
* **Click** a tile to open the room popup. It shows the thumbnail, name and number, stores and NPCs (including the buildings you can enter from that square), monsters, room objects grouped by type, exits and links, notes, and an **Enter dungeon** button when the room has a dungeon entrance.
* **Letter markers** (A, B, C…) in a tile's top-right corner pair up stairs and portals between floors. Click one to jump to its other end.
* **Dungeon maps** are drawn like the classic fan maps: tan squares in a grey frame, a gap where you can walk through, small symbols for what is in the room, matching coloured letters for linked stairs and trap doors, and red arrows for one-way passages. The header shows the region, directions, exterior entrance and creature levels, with a Monsters box and a Legend of the symbols that map uses. Pale squares marked "not explored" come from old fan maps and haven't been confirmed in game.
* **Search** by room number, room name, shop name or NPC name.

## Embedding on another site

**Option 1: iframe** (no conflicts with your page):

```html
<iframe src="https://YOURNAME.github.io/RealmDGMap/#/overworld" style="width:100%;height:800px;border:0"></iframe>
```

**Option 2: inline.** Copy `map.js`, `map.css`, `icons.png`, `map_data.js`, `ground/` and `thumbs/` to your site, then:

```html
<link rel="stylesheet" href="/realm/map.css">
<div data-realm-map data-thumbs="/realm/thumbs/" data-ground="/realm/ground/" style="height:800px"></div>
<script src="/realm/map_data.js"></script>
<script src="/realm/map.js"></script>
```

Options are set with `data-*` attributes on the container:

| attribute | default | meaning |
|---|---|---|
| `data-src` | (none) | URL of a JSON data file to fetch instead of using `map_data.js` (needs a web server) |
| `data-thumbs` | `thumbs/` | folder of room thumbnails |
| `data-thumb-ext` | `.jpg` | thumbnail file extension |
| `data-ground` | (none) | folder of the overworld pictures (`ground/`); leave it out for painted squares |
| `data-map` | `overworld` | map to open first |
| `data-terrain` | on | set to `off` for plain, unpainted tiles |
| `data-hash` | on | set to `off` so the viewer doesn't read or write the page URL hash (useful when embedding more than one map) |
| `data-preload` | on | after the page has loaded, room thumbnails download in the background (6 at a time, low priority) with a "Preload" counter at the bottom centre; set to `off` to skip it |

Every container on the page with `data-realm-map` becomes its own map. `window.RealmMap` is exposed if you want to create one from script (`new RealmMap(element)`).

## Styling

For the overworld, `map.css` is mostly layout: the grid, tile sizes, wall/door borders, tooltip and modal positioning. Dungeon maps (`.rm-plain`) have their own fixed look at the end of the file; their square, frame and wall colours are in `PLAIN` in `map.js`. Add your own stylesheet **after** `map.css`.

Useful hooks:

| selector | what it is |
|---|---|
| `.rm` | the whole viewer; `--rm-tile` sets tile size, `--rm-wall` sets wall thickness |
| `.rm[data-map-kind="overworld"]` / `"dungeon"` / `"area"` | the current map type |
| `.rm-tile` | one room. Attributes: `data-room`, `data-status`, `data-region`, `data-combat`, `data-dungeon`, and `data-n/s/e/w` = `wall`, `open`, `door`, `open_not_explored` |
| `.rm-num` | room number in the corner |
| `.rm-icons .rm-icon-{type}` | in-tile prop icons |
| `.rm-marker` | floor-jump letter buttons |
| `.rm-edge.rm-door`, `.rm-oneway`, `.rm-barrier` | edge features |
| `.rm-links line.rm-link-{type}` | dashed connection lines (SVG) |
| `.rm-dungeon`, `.rm-monsters`, `.rm-legend` | header, monster box, legend |
| `.rm-tooltip`, `.rm-modal-box` | hover preview, click popup |
| `.rm-flash` | a tile briefly highlighted after a jump |

Example theme:

```css
.rm { --rm-tile: 44px; font-family: Georgia, serif; }
.rm-tile { background: #f4ecd8; }
.rm-tile[data-region="Ascetos Desert"] { background: #f5dd8b; }
.rm-tile[data-combat="safe"] { background: #dcefdc; }
.rm-tile:hover { background: #fff7c2; }
.rm-links line.rm-link-teleport { stroke: purple; }
```

**Terrain colours:** the painted map uses a built-in palette. Override any colour before `map.js` loads:

```html
<script>window.REALM_MAP_TERRAIN = { forest: '#2e5a2a', sea: '#1d4f7a', road: '#a0703a' };</script>
```

Keys: `sea grass forest hills desert dunes snow swamp town wasteland water cave temple river road roof wall tree mountain peak ink`. Each square's colour is blended with its room's own ground colour (`ground` in the data), so neighbouring squares vary naturally.

**Custom icons:** in-tile icons are text glyphs by default. To replace any of them with SVG, define this before `map.js` loads:

```html
<script>window.REALM_MAP_ICONS = { torch: '<svg viewBox="0 0 12 12">…</svg>', chest: '🧰' };</script>
```

## Downloading the thumbnails

`thumbs/` holds a small 240×108 picture of every explored room. To grab them all at once, download both zips in `downloads/` (`RealmDGMap_thumbs_part1.zip` and `RealmDGMap_thumbs_part2.zip`) and unzip them into `thumbs/`. Together they are about 26 MB.

## Adding thumbnails

Save a screenshot of a room as `thumbs/{room_id}.jpg`, for example `thumbs/5014.jpg` (240×108, or anything about that shape). No code change is needed. Rooms without one show `thumbs/image-needed.svg`. To point one room at a different file, set its `"thumbnail"` field in `map_data.json`.

## Adding or editing rooms

Edit `map_data.json`, then make the same change in `map_data.js`. That file is just `window.REALM_MAP_DATA = ` followed by the JSON and a closing `;`, so you can also rebuild it by pasting the whole JSON in after that prefix. In `map_data.json`, find the map under `maps.{map_id}.rooms` and add or change a room keyed by its room number. Keep `x`/`y` on the grid, set `walls` for all four sides, and add `connections` for anything that isn't a plain side-by-side passage. A dungeon needs `floors` listing each floor ID and its label. New maps go under `maps` with a new ID.

## JSON schema

```jsonc
{
  "schema_version": 1,
  "title": "...", "generated": "YYYY-MM-DD",
  "legend": {
    "asset_types":      { "torch": "Torch", ... },          // labels for assets[].type
    "connection_types": { "teleport": "...", ... },         // labels for connections[].type
    "wall_values":      { "wall": "...", "open": "...", "door": "...", "open_not_explored": "..." },
    "barriers":         { "riddle_door": "...", "kill_to_open": "...", ... },
    "statuses":         { "verified": "...", "explored": "...", "laid_out": "...", ... },
    "combat":           { "safe": "...", "monsters": "...", "pvp": "...", "free_for_all": "..." }
  },
  "maps": {
    "<map_id>": {
      "id": "faery_caverns", "name": "Faery Caverns",
      "kind": "overworld" | "dungeon" | "area",
      // overworld only
      "cols": 109, "rows": 81,
      "regions": [{ "key", "name", "squares" }],
      "area_monsters": { "<region name>": [{ "name", "level" }] },   // shown for squares with no room-level monsters
      // dungeons / areas
      "region": "West Leinster", "directions": "From Wen Gatekeeper: 8W, 11N",
      "entrance_room": "4037",              // overworld room that leads in
      "entrance_square": "R46C53", "entrance_square_name": "South Havenwood",
      "recommended_level": null,            // fill in when known
      "creature_levels": "3-59",            // level range of creatures seen there
      "floors": [{ "id": 1, "label": "First Floor" }],
      "monsters": [{ "name", "kind": "monster|boss", "level", "also_found_in" }],
      "npcs": ["Jobo"],
      "mapping_notes": ["..."],             // known gaps in the mapping
      "notes": "...",
      "room_count": 92,
      "rooms": {
        "<room_id>": {
          "id": "36008", "name": "Faery Caverns",
          "x": 19, "y": 4,                  // grid column / row (overworld from 1, dungeons from 0)
          "floor": 2,                       // dungeons only
          "region": "Leinster", "square": "R38C60", "directions": "...",   // overworld only
          "area": "Upper halls",            // optional named part of a dungeon
          "status": "verified|explored|reexplore|laid_out|not_built",
          "terrain": "grass|forest|hills|desert|dunes|snow|swamp|wasteland|town|water|cave|temple",
          "ground": "#8a9a5b",              // average ground colour of the room's picture
          "features": ["river", "road", "lake", "coast", "mountains", "buildings", "temple", "ruins", "dungeon"],
          "combat": "safe|monsters|pvp|free_for_all",
          "exits": { "north": "36005", ... },             // side-by-side neighbours you can walk to
          "walls": { "north": "wall|open|door|open_not_explored", ... },
          "connections": [{
            "type": "open_passage|door|stairs_up|stairs_down|trapdoor|teleport|passage|dungeon_exit|dungeon_entrance",
            "to_room": "36006", "to_map": "overworld",     // to_map only when it leaves this map
            "to_floor": 3, "marker": "A",                  // marker pairs the two ends across floors
            "way": "north edge", "one_way": true,
            "via": { "type": "lever", "name": "Lever: moves you to 35623" },
            "barrier": "riddle_door|anagram_door|key_door|kill_to_open"
          }],
          "assets": [{ "name": "Torch", "type": "torch", "count": 2, "notes": "" }],
          "stores": [{ "name": "MarTull's Oasis" }],
          "npcs": [{ "name": "Blaustrom", "role": "Gatekeeper ...", "look": "..." }],
          "monsters": [{ "name", "level" }],
          "buildings": [{                                  // overworld: interiors entered from this square
            "room": "6089", "name": "MarTull's Oasis",
            "store": { "name", "keeper", "sells": ["food"], "item_count": 7 },
            "npcs": [...], "assets": [...]
          }],
          "dungeon_link": "faery_caverns",                 // dungeon entered from this room
          "thumbnail": "thumbs/custom.jpg",                // optional override
          "notes": "short player notes"
        }
      }
    }
  }
}
```

Fields that are unknown are left out or set to `null` or `[]`. The viewer handles all of these.

## What isn't recorded yet

Room screenshots, recommended levels, kill-to-open barriers (the viewer and schema support them, but none are recorded yet), and which door a lever opens (only levers that move you are linked). Six places have no layout yet: The Underground, Tunnels of Death, The Foundry, Training Caverns, Sigurd's Retreat and Storage Chambers. Contributions are welcome.
