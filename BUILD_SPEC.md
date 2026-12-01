# Dragons And Dungeons — Build Spec for the Coding Agent

You are building **Dragons And Dungeons**: a personal, single-DM toolkit that replaces Roll20 + D&D Beyond + Inkarnate + a notes app. It's one app with three tools sharing **one data layer**.

The owner is a DM and the only user. There are no accounts, no server and no multiplayer in v1.0.

---

## 1. Product in one paragraph

**Battle Map** runs combat on a gridded map with tokens, HP, initiative, conditions, timed effects, spell areas, fog of war and dice. **Map Maker** paints simple battle maps (terrain tiles, stamps, walls) and sends them to the Battle Map. **Campaign Brain** tracks PCs, NPCs, magic items and loot, locations, factions, quests, sessions and events, all cross-linked with @-mentions. It suggests what to prep for the next session. A **Compendium** of SRD monsters, spells, items and conditions (plus homebrew) feeds all three.

## 2. Hard decisions (do not revisit without the owner)

| Topic | Decision |
| --- | --- |
| Platform | Browser app (works on desktop and phone). A Tauri desktop wrapper is a later phase |
| Language | TypeScript (strict) |
| UI | React 18 + Vite |
| Map canvas | Konva via `react-konva` (drag, layers, hit testing). Swap to PixiJS only if performance demands it |
| Storage | IndexedDB via Dexie. One database holds all campaigns; every record has `campaignId` |
| State | Zustand for UI state; Dexie `useLiveQuery` for data |
| Validation | Zod on every import path |
| Tests | Vitest for logic (dice, initiative, effects, prep suggestions, import) |
| Content | SRD 5.1 (CC-BY-4.0) bundled as JSON; homebrew via forms; nothing from paid books bundled |
| D&D Beyond | No dependency. PCs come in via manual entry or JSON import. A URL importer is optional and later |
| Assets | Map images stored as Blobs in IndexedDB |
| Export | A whole campaign exports to and imports from a single JSON file (images base64-encoded) |

## 3. Design principles

1. **One record per thing.** A token points at its PC/NPC record. Edits flow both ways.
2. **Templates vs instances.** Compendium entries are never changed in play. Placing a monster creates a token with its own HP and conditions.
3. **Link everything.** Notes and descriptions support `@[Name](type:id)` mentions. Every record view shows backlinks.
4. **Fast at the table.** Common actions take one or two clicks: damage, heal, next turn, add condition, roll.
5. **Works offline.** No network calls at runtime.

## 4. Data model

Every record has `id` (uuid string), `campaignId`, `createdAt`, `updatedAt`, and `tags: string[]`.

| Group | Record | Key fields | Links to |
| --- | --- | --- | --- |
| Compendium | CreatureTemplate | name, size, type, alignment, ac, hp, hitDice, speed, str..cha, senses, languages, cr, xp, traits[], actions[], legendaryActions[], source | — |
| Compendium | SpellTemplate | name, level, school, castingTime, range, components, duration, concentration, ritual, desc, higherLevel, area {type, size}, classes[], source | — |
| Compendium | ItemTemplate | name, category, rarity, attunement, desc, cost, weight, damage, ac, source | — |
| Compendium | Condition | name, desc | — |
| Campaign | Campaign | name, ruleset ("2014"), description, currentSessionNumber | everything |
| Campaign | Character (PC) | name, player, race, className, level, ac, maxHp, hp, tempHp, speed, abilities, passivePerception, initiativeBonus, spells[], notes, portrait, color | Items, Tokens |
| Campaign | NPC | name, role, race, attitude (friendly/neutral/hostile), status (alive/dead/missing), locationId, factionId, creatureTemplateId?, secrets, notes | CreatureTemplate, Location, Faction |
| Campaign | Item | name, itemTemplateId?, ownerType (pc/npc/location/party/none), ownerId?, magic, rarity, attuned, identified, charges, maxCharges, notes | ItemTemplate, owner |
| Campaign | Location | name, kind, parentId?, description, notes | Maps, NPCs |
| Campaign | Faction | name, goals, attitude, notes | NPCs |
| Campaign | Quest | title, status (open/done/failed), hook, nextStep, giverNpcId?, notes | any |
| Table | MapRecord | name, imageBlob?, makerData?, gridType ("square"), gridSize px, feetPerCell, width, height, locationId? | Location |
| Table | Scene | name, mapId, round, turnIndex, combatActive, fog {enabled, revealed: cell keys[]}, templates[] (AoE), log[] | Map, Tokens |
| Table | Token | sceneId, kind (pc/npc/monster), refId, name, x, y (cells), size (cells), hp, maxHp, tempHp, ac, initiative, initBonus, conditions[], effects[], hidden, color | PC / NPC / CreatureTemplate |
| Table | Effect (on token) | name, roundsLeft, concentrationBy?, source | Token |
| Table | Encounter | name, creatures [{templateId, count}], difficulty, notes, questId?, locationId? | Scene, Quest |
| Log | Session | number, date, title, summary, xpAwarded, lootNotes | Events |
| Log | Event | sessionId?, when, type (combat/discovery/social/travel/off-table), text, links[] | any |
| Log | Note | title, body (markdown with mentions) | any |

**Links** are parsed out of text fields (`@[Name](type:id)`) at render time. There's no separate Link table in v1.0; backlinks come from scanning text fields with an index.

## 5. Tool behaviour (v1.0 scope)

### Battle Map
- Scene list, then a scene view with a canvas (pan with drag, zoom with wheel/pinch, square grid overlay).
- Map image upload, or a map from Map Maker. Configurable grid size, with a calibrate control.
- Add tokens from PCs, NPCs and Compendium monsters, with multiple copies auto-numbered ("Goblin 2"). Tokens snap to grid.
- Token panel: HP with damage/heal/temp HP buttons, AC, conditions (SRD list) toggled on/off, timed effects with rounds, a concentration flag, hide/show, remove.
- Initiative tracker: roll for all (d20 + bonus), sort, next/prev turn, round counter. Effects tick down at the start of their owner's turn and expire automatically.
- Spell area templates: circle, cone, line and square, sized in feet, placed on the map, movable and deletable.
- Fog of war: toggle on/off; reveal or hide cells by brush; "reveal all" and "hide all".
- Ruler: click-drag to measure distance in feet (5-ft diagonals).
- Dice roller: expression parser (`2d6+3`, `1d20`, advantage `2d20kh1`, disadvantage `2d20kl1`) with a roll log per scene.
- End combat: write PC HP back to Character records, then log a "combat" Event to the current session with participants linked.

### Map Maker
- Grid canvas (default 30×20 cells). Paint terrain tiles: grass, stone floor, wood floor, water, dirt, sand, lava, void.
- Stamps placed on cells: tree, rock, door, chest, table, pillar, statue, campfire (vector-drawn).
- Walls drawn on cell edges.
- Save as a MapRecord (stores makerData). "Send to Battle Map" renders a PNG and creates a Scene.

### Campaign Brain
- Campaign switcher: create, rename, delete, export and import a campaign as JSON.
- List and detail views for PCs, NPCs, Items, Locations, Factions, Quests, Sessions, Events and Notes.
- Mentions: typing `@` in a text field opens a picker that inserts a link. Rendered text shows clickable chips. Every record view lists its backlinks.
- Items: owner picker, attunement (max 3 per PC, with a warning), charges with +/- buttons. Magic items can come from Compendium templates.
- Sessions: a timeline of Events. "Start session" increments the session number.
- **Next-session prep**: a rule-based list built from open quests and their next steps; NPCs mentioned in the last session's events; hostile factions; PCs with unidentified items or attunement slots free; and quests untouched for two or more sessions.
- Global search across all records.

### Compendium
- Browse and search monsters (filter by CR and type), spells (by level and school), items and magic items (by rarity), and conditions.
- Full stat block view. "Add to scene" from a monster.
- Homebrew: create, edit and delete custom monsters, spells and items (source = "homebrew").
- About page with the SRD CC-BY-4.0 attribution.

## 6. v1.0 definition of done
- [x] `npm run build` passes with zero TypeScript errors; `npm test` passes.
- [x] A new user can: create a campaign, add 4 PCs, upload a map, place PCs and 3 goblins, roll initiative, run 3 rounds with damage, conditions and a timed effect, end combat, and see the combat Event in the session log.
- [x] Map Maker can paint a map and send it to the Battle Map.
- [x] NPCs, items, quests and notes link to each other with @-mentions and show backlinks.
- [x] The prep view produces suggestions from real data.
- [x] Export, then import, a campaign round-trips without loss.
- [x] Works at phone width (≥ 375 px) and on desktop.

## 7. Status
v1.0 shipped on 30 Nov 2026 as a browser app. v1.1 (the same day) added the visual refresh and D&D Beyond / PDF character import (paste or upload only; the app makes no network calls), and a players' TV screen (`#tv` window: map, fog, visible tokens, turn order, handouts, pings, DM-framed view), synced live through shared IndexedDB and tuned for an iPad used as a Sidecar display. v1.3 added walls and doors that block sight (line-of-sight fog with explored memory) and Prep with Claude (campaign brief → session plan, recap, NPC voices; uses the claude.ai artifact `sample` capability when available, copy/paste otherwise). Reports and documents are written by Claude in chat as pages or PDFs, not inside the app. v1.4 rebuilt the map art (procedural textures, organic terrain blending, shadows, lighting moods and light sources), added seeded map generators driven by a validated MapSpec (Claude designs specs; it never draws pixels), pre-session map suggestions, and a live-session listener (Claude dictation or browser speech recognition, or uploaded transcripts) that detects encounters and proposes ready-to-run scenes. v1.5 dressed the app as a DM's screen (tooled-leather chrome, gilt-framed cards, Cinzel headings, red-lacquer primary buttons, d20 mark), added hover tips across the app (parchment tooltips; condition buttons show the SRD rule; token hover cards on the map), and a Right now view (Campaign and the battle map's Info tab) that ranks the NPCs, quests, items and places most useful at the party's current location, from the last sessions, recent notes and what was just said at the table. v1.6 added the World section (lore table: geography, history, society, faction, religion, magic; searchable chart with places and factions folded in), richer locations (traits, atmosphere, climate, population, ruler, dangers), source books (per-campaign PDFs in IndexedDB, never exported; pdf.js viewer with search, highlights, pop-out window; `sources` page refs on records, resolved by book name), quick-glance hover cards for every record, a session summary with detailed notes built from linked source pages, and session deletion that winds the counter back. The UI no longer names the AI provider. Next: a Tauri desktop wrapper, an optional D&D Beyond URL importer, and hex grids.

## 8. Build order
Phase 0, data layer + Compendium → Phase 1, Battle Map MVP → Phase 2, Campaign Brain → Phase 3, Battle Map depth (fog, AoE, effects, write-back) → Phase 4, Map Maker → Phase 5, extras (Tauri wrapper, player screen, D&D Beyond URL import, AI prep).

## 9. Repo conventions
- `src/data/` schema (Dexie), types, queries, import/export
- `src/compendium/`, `src/battle-map/`, `src/map-maker/`, `src/campaign/`, `src/shared/`
- `public/srd/` SRD JSON (trimmed) + LICENSE attribution
- `main` always builds; one branch per feature
- Never commit campaign exports
