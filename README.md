# Dragons And Dungeons

A personal Dungeon Master toolkit: **Battle Map**, **Players' TV screen**
- In a scene, press the TV button and choose **Open TV window**. Drag that window onto the TV (or cast the tab), then press Full screen. You can also open the app in any tab with `#tv` on the end of the address.
- The TV shows the map with solid fog, only the tokens players can see, a large turn banner and the turn order. Monster HP appears as words ("Hurt", "Bloodied") unless you turn on exact numbers.
- **Match my view** frames the TV to what you're looking at. Double-click the map to ping a spot.
- Use **Show on TV** on places, NPCs, items, notes or a session recap to put that text on screen. Secrets and DM notes never go to the TV.
- Your DM window keeps everything else private. The TV window updates live because both windows share the same browser storage.

**Map Maker** and **Campaign Brain**, sharing one data layer, plus an SRD compendium.

Version 1.0. See `BUILD_SPEC.md` for scope, the data model and what's next.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (dice, combat rules, mentions, prep, export/import)
npm run build    # production build in dist/
```

Everything is stored in the browser (IndexedDB) on the device you use. Use **Campaign ▾ → Export to file** to back up or move a campaign.

## What's in v1.0

**Battle Map**
- Scenes with an uploaded map image, a Map Maker map, or a blank grid. Grid size, offset and feet per square are all adjustable.
- Tokens for PCs, NPCs and SRD or homebrew monsters. Copies are auto-numbered. Tokens snap to the grid and are sized by creature size.
- HP with damage, heal and temp HP. Temp HP absorbs damage first. PC hit points stay in sync with their character sheet.
- 15 SRD conditions, plus timed effects that count down each turn and expire on their own. Concentration effects prompt for a save DC when the creature takes damage.
- Initiative: roll for everyone, edit by hand, step through turns and rounds. Ending combat logs it to the current session with everyone involved linked.
- Spell areas (circle, cone, line, square), which you can look up by spell name.
- Fog of war with reveal and hide brushes.
- Ruler that measures with 5-ft diagonals.
- Dice roller that understands expressions like `2d6+3`, plus advantage, disadvantage and `4d6kh3`.
- Player view: hidden tokens disappear and fog turns solid.
- Pinch to zoom and drag to pan on touch screens.

**Players' TV screen**
- In a scene, press the TV button and choose **Open TV window**. Drag that window onto the TV (or cast the tab), then press Full screen. You can also open the app in any tab with `#tv` on the end of the address.
- The TV shows the map with solid fog, only the tokens players can see, a large turn banner and the turn order. Monster HP appears as words ("Hurt", "Bloodied") unless you turn on exact numbers.
- **Match my view** frames the TV to what you're looking at. Double-click the map to ping a spot.
- Use **Show on TV** on places, NPCs, items, notes or a session recap to put that text on screen. Secrets and DM notes never go to the TV.
- Your DM window keeps everything else private. The TV window updates live because both windows share the same browser storage.

**Walls and line of sight**
- In a scene's settings, set Fog of war to **Line of sight**. Fog lifts around PC tokens as they move, and walls and closed doors block their view. Areas they've already seen stay dimly visible; monsters there disappear until a PC can see them again.
- Use the wall tool to draw walls and doors over an uploaded map, or erase them. Click a door to open or close it. Walls drawn in the Map Maker (which now has doors too) work the same way.
- You can set how far PCs can see, or turn the limit off.

**Prep with Claude**
- On the Prep page, pick a next session plan, a players' recap, NPC voices, or ask anything. Claude reads a brief of your party, quests, NPCs (including secrets), places, recent sessions and notes.
- When the app is opened from claude.ai, **Ask Claude** answers right there using your own Claude account; you'll be asked for permission the first time. Everywhere else, **Copy for Claude** copies the request with the whole brief so you can paste it into a chat, or **Download brief** saves it as a file.
- Save the answer to Notes, or show a recap on the player screen.

**Generated battle maps**
- Map Maker → **Generate a battle map**: describe the place ("a goblin ambush on a forest road at dusk") and get three options in seconds. Fine-tune the type, land, building, light, size, clutter and features, then make a scene with the party already placed, or save the map to edit by hand.
- Six generators: wilderness (forest, plains, swamp, desert, snow, mountain; roads, rivers with bridges, ponds, cliffs, camps), dungeons (rooms, corridors, doors, torches, altars, treasure), caves, buildings (tavern, temple, house, shop, manor), ruins and town squares.
- **Your map preferences** (for example "30 by 20, plenty of cover, two ways in") apply to every map.
- In claude.ai, **Design with Claude** turns your description into a full layout, including set pieces and key objects. The engine then builds and paints it, so every map stays editable.
- **Maps for the next session** proposes maps from your quests, planned encounters and recent sessions, with Claude or from your notes alone.

**Live session**
- Battle Map → **Live session** → **Listen**. As the table talks, the app spots a fight starting (combat words, monster names and numbers) and suggests a battle map for it, with the monsters it heard. **Use this map** builds the scene with the party and the monsters placed, and **Use and show players** also puts it on the player screen.
- In claude.ai, Claude checks each moment and designs the map. Elsewhere, the built-in detector and generator do it.
- **Upload transcript** (.txt, .srt or .vtt from any recorder) finds every encounter in a recorded session. Save the transcript to Notes when you're done.
- Speech-to-text uses Claude's dictation inside claude.ai (Chrome), or your browser's own recognition elsewhere. Safari on the Mac recognises speech on the device; Chrome sends the audio to Google.

**Map art**
- Painted terrain: grass, dirt, sand, snow, swamp, water, deep water, lava, cave floor, solid rock, cobblestones, flagstones and planks. Natural ground blends with organic edges and built floors stay crisp. Water has shorelines, lava glows, and rock casts shadows.
- Walls are drawn as stone with cast shadows, and doors as frames with leaves. Props have shading and shadows: trees, tents, torches, braziers, altars, wells, crates and more.
- Four lighting moods (daylight, dusk, night, underground). Campfires, torches, braziers and lava light up the dark.

**Map Maker**
- Paint 9 terrain types, drop 12 kinds of props, and draw walls along grid lines.
- Undo, resize the map, and download it as a PNG.
- Send to Battle Map turns the map into a new scene in one tap.

**Campaign Brain**
- PCs, NPCs, items, locations, factions, quests, sessions with event timelines, encounters and notes.
- Type `@` in any text field to link a record. Every record lists where it's mentioned.
- Items: track owners, attunement (warns past 3 per PC), charges and identified status, or base one on a compendium item.
- Encounter builder rates difficulty with 2014 DMG XP thresholds and places the creatures on any scene.
- Prep view suggests what to plan next, based on open quests, NPCs who came up last session, hostile factions, unidentified items, wounded PCs and quests nobody has touched in a while.
- Search across the whole campaign, and export or import a campaign as a single JSON file.

**Character import**
- From D&D Beyond: make the character public, paste its link, open the generated data link, then copy and paste the JSON. Scores, HP, AC, initiative, passive Perception, spells and inventory (with attunement and charges) are worked out from the raw data.
- From a fillable PDF sheet, such as D&D Beyond's Export to PDF or the official sheet.
- You check everything before it's saved. Importing again updates the existing PC and its tokens. The app never contacts D&D Beyond itself.

**Compendium**
- SRD 5.1: 334 monsters, 319 spells, 476 items and magic items, and 15 conditions, all searchable and filterable.
- Create homebrew monsters, spells and items; they're saved with the campaign.

## v1.5: the DM's screen
- **Right now** (Campaign → Right now, and the battle map's Info tab): pick where the party is (or let it work it out from recent sessions) and see the people, quests, items and nearby places that matter most, each with the reasons it's there. Names heard at the table by Listen push things up.
- **Hover tips** on every tool, tab and button; condition buttons show the SRD rule; hover a token for HP, AC, conditions and effects.
- A D&D-themed skin: leather and gilt, Cinzel headings, red-lacquer actions.

## v1.6: world, source books, session summary
- **World** (Campaign → World): one searchable chart of geography, history, peoples, factions, religion and magic. Your places and factions appear automatically; add world entries for everything else. Switch between Chart and Cards.
- **Places with character**: unique traits (shown first everywhere), atmosphere, climate, population, who runs it, dangers.
- **Source books**: add your own PDFs (kept in this browser, never exported). Every record has Source pages: tap one to open the book there, or Find in book to jump to the page that mentions it, then Link page. The viewer searches the whole book and pops out to a second screen.
- **Quick-glance cards**: hover a person, quest, item or place anywhere for the facts you need (stats, where, wants, next step, secrets), with why it matters right now.
- **Session summary**: last time, where they are, threads to pull, who is likely to appear, fights ready here, and pages to have open. Detailed notes are written from the relevant pages of your source books.
- Deleting a session takes its log with it and winds the session counter back.

## Licence note
Includes material from the System Reference Document 5.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0. Data structured by the 5e-bits/5e-database project.
