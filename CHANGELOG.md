# Changelog

## 2026-12-14: the overworld seen from above

* Every one of the 5,708 overworld squares has a top-down picture of its land (new folder `ground/`, under 4 MB in all). Dungeon entrances stay marked.

## 2026-12-12 (2): which dungeons are complete, Daemon Home's other rooms

* Every dungeon says whether its map is complete. Twelve are, and so is the overworld. Open sides and doors that the map doesn't follow yet are marked.
* Daemon Home has 79 more rooms, 126 in all, each with a picture. Fenris Cave, Imp City and Daemon Home have five more ways between rooms, and Fenris Cave is now complete.
* A dungeon opens in a panel over the world map. The overworld has water around it and uses the full width, and the area buttons are gone.

## 2026-12-12: classic dungeon maps, all room pictures redrawn

* Dungeon maps are drawn like the classic fan maps: tan squares in a grey frame, small symbols (new file `icons.png`), coloured matching letters, and Monsters and Legend boxes. The overworld looks the same as before.
* All 6,811 explored rooms have a new picture, with scenery at its proper size and place. They are 240×108 and about 26 MB in total.
* 42 more dungeon rooms: Daemon Home (11), Faery Caverns (3), Fuloran's Abode (2, replacing 5 fan-map rooms), Naktos' Morgue (14) and Targoth's Tomb (12).

## 2026-12-11: background thumbnail preload

* Once the page has finished loading and the map is drawn, all room thumbnails download in the background, a few at a time at low priority, so the map stays usable while they load.
* A "Preload" bar at the bottom centre shows loaded / total and fades out when done. Turn it off with `data-preload="off"`.
* Thumbnails replaced with resized copies (about 140 MB down to 33 MB).

## 2026-12-04: first release

* 46 maps: the overworld, 39 dungeons, and 6 places with no layout yet. 7,055 rooms in total.
* Overworld walls, edge warps (walking off a side takes you somewhere other than the neighbouring square), and 37 dungeon entrances.
* 180 building interiors (shops, taverns, guilds and so on), each listed on the overworld square you enter it from, with the store name, keeper, what it sells and the NPCs inside.
* Room objects (signs, fountains, doors, torches, chests, altars and similar), NPCs, and monsters for each dungeon and overworld region.
* Combat rules for each room: safe, creatures only, PvP, or free-for-all.
* Rooms that were drawn from an old fan map and not yet confirmed in game are marked "Laid out".

### Known conflicts to check in game

* **Room 27088 (The Maze Entrance)** is both an overworld square and the first room of The Maze. It appears in both maps, and the overworld tile links into The Maze.
* **Room 5025** is shown as *East Leinster*. It may also be called *The Gilded Gamble*, which is probably the building on that square.
* **38 dungeon exits** are disputed: the room may have an opening on a side the map draws as a wall, or the exit may lead to a different room. The map shows the layout as walked. Rooms to check:
  * Tor's Crypt (11), e.g. 33020 north (33040 or 33021)
  * The Dark Gauntlet (7), e.g. 34606 west, 34625 south, 34626 west
  * Holy Caves (6), e.g. 34051 east and 34052 west, 34053 south
  * Faery Caverns (5), e.g. 36010 east, 36011 west (36013 or 36010), 36018 north (36007 or 36019)
  * The Barracks (2): 118 north and 34900 south
  * Enid's Safe Haven (2): 35031 south and 35032 north
  * Test of the Soul (2): 886 west and 34700 east
  * The Anvil 37611 north, Imp Haven 37402 south, Wen Clothing Cellar 33108 south (33109 or 33110)
