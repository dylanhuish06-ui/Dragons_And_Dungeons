// Shared record types. See BUILD_SPEC.md §4.

export interface Base {
  id: string;
  campaignId: string;
  createdAt: number;
  updatedAt: number;
  tags: string[];
}

export interface Named { name: string }

export interface Ability { name: string; desc: string }

export interface CreatureTemplate extends Base, Named {
  size: string; type: string; alignment: string;
  ac: number; hp: number; hitDice: string; speed: string;
  str: number; dex: number; con: number; int: number; wis: number; cha: number;
  proficiencies: string; resistances: string; immunities: string; vulnerabilities: string; conditionImmunities: string;
  senses: string; languages: string; cr: number; xp: number;
  traits: Ability[]; actions: Ability[]; legendaryActions: Ability[]; reactions: Ability[];
  source: string;
}

export interface SpellTemplate extends Base, Named {
  level: number; school: string; castingTime: string; range: string; components: string;
  duration: string; concentration: boolean; ritual: boolean; desc: string; higherLevel: string;
  area: { type: string; size: number } | null; classes: string[]; source: string;
}

export interface ItemTemplate extends Base, Named {
  category: string; rarity: string; magic: boolean; attunement: boolean; desc: string; subtitle?: string;
  cost: string; weight: number; damage: string; ac: number | null; source: string;
}

export interface Condition { id: string; name: string; desc: string }

export interface TvState {
  sceneId: string;
  /** Part of the map to frame, in map pixels; null shows the whole map. */
  view: { x: number; y: number; w: number; h: number } | null;
  showEnemyHp: boolean;
  showInitiative: boolean;
  handout: { title: string; body: string } | null;
  ping: { x: number; y: number; at: number } | null;
}

export interface Campaign extends Base, Named {
  ruleset: '2014' | '2024'; description: string; currentSessionNumber: number;
  /** What the players' TV screen shows. */
  tv?: TvState;
  /** Where the party is right now (blank = work it out from recent sessions). */
  currentLocationId?: string;
}

export interface Abilities { str: number; dex: number; con: number; int: number; wis: number; cha: number }

export interface Character extends Base, Named {
  player: string; race: string; className: string; level: number;
  ac: number; maxHp: number; hp: number; tempHp: number; speed: number;
  abilities: Abilities; passivePerception: number; initiativeBonus: number;
  spells: string; notes: string; color: string;
  /** D&D Beyond character id, when imported from there. */
  ddbId?: string;
}

export interface NPC extends Base, Named, Sourced {
  role: string; race: string; attitude: 'friendly' | 'neutral' | 'hostile';
  status: 'alive' | 'dead' | 'missing'; locationId: string; factionId: string;
  creatureTemplateId: string; secrets: string; notes: string;
}

export type OwnerType = 'pc' | 'npc' | 'location' | 'party' | 'none';

export interface Item extends Base, Named, Sourced {
  itemTemplateId: string; ownerType: OwnerType; ownerId: string;
  magic: boolean; rarity: string; attuned: boolean; requiresAttunement: boolean; identified: boolean;
  charges: number; maxCharges: number; notes: string;
}

/** A page in one of the campaign's source books. `doc` is the book's name, so links survive export and re-import. */
export interface SourceRef { doc: string; page: number; label?: string }
/** Records that can point at pages of the source material. */
export interface Sourced { sources?: SourceRef[] }

export interface Location extends Base, Named, Sourced {
  kind: string; parentId: string; description: string; notes: string;
  /** What makes this place unlike anywhere else, one per line. Shown first everywhere. */
  traits?: string[];
  /** Sights, sounds and smells. */
  atmosphere?: string;
  climate?: string; population?: string; ruler?: string; dangers?: string;
}
export interface Faction extends Base, Named, Sourced { goals: string; attitude: 'ally' | 'neutral' | 'hostile'; notes: string }

export type LoreCategory = 'geography' | 'history' | 'society' | 'faction' | 'religion' | 'magic' | 'other';
/** A piece of world info: a region, an era, a people, a god, a kind of magic. */
export interface Lore extends Base, Sourced {
  title: string; category: LoreCategory;
  /** One line shown in the chart. */
  summary: string; body: string;
  /** What the players know (safe to show them). Body stays DM-only. */
  common: string;
}

/** A source book (PDF) kept in this browser for this campaign. Never exported. */
export interface SourceDoc extends Base, Named { file: Blob | null; pageCount: number; size: number }

export interface Quest extends Base, Sourced {
  title: string; status: 'open' | 'done' | 'failed'; hook: string; nextStep: string; giverNpcId: string; notes: string;
  lastTouchedSession: number;
}

export interface MakerData {
  cols: number; rows: number;
  tiles: string[]; // terrain key per cell, row-major
  stamps: { id: string; kind: string; x: number; y: number }[];
  walls: Wall[]; // grid points
  /** Lighting: daylight, dusk, night or underground. Light sources cut through the dark. */
  mood?: 'day' | 'dusk' | 'night' | 'dungeon';
  /** Seed for texture variation and generators. */
  seed?: number;
}

/** A wall between two grid points. Doors block sight when closed. */
export interface Wall { x1: number; y1: number; x2: number; y2: number; door?: boolean; open?: boolean; /** Blocks sight but isn't drawn (e.g. the edge of solid rock). */ hidden?: boolean }

export interface MapRecord extends Base, Named {
  image: Blob | null; makerData: MakerData | null;
  gridSize: number; feetPerCell: number; width: number; height: number;
  offsetX: number; offsetY: number; locationId: string;
  /** Walls drawn on the battle map over an uploaded image (Map Maker maps keep theirs in makerData). */
  walls?: Wall[];
}

export type TemplateShape = 'circle' | 'cone' | 'line' | 'square';
export interface AreaTemplate { id: string; shape: TemplateShape; x: number; y: number; sizeFt: number; angle: number; color: string; label: string }

export interface LogEntry { id: string; at: number; text: string; kind: 'roll' | 'combat' | 'info' }

export interface Scene extends Base, Named {
  mapId: string; round: number; turnIndex: number; combatActive: boolean;
  fog: {
    enabled: boolean; revealed: string[];
    /** 'manual': the DM paints fog. 'vision': fog lifts from what PCs can see, walls block sight. */
    mode?: 'manual' | 'vision';
    /** Cells PCs can see right now (vision mode). `revealed` keeps everything seen so far. */
    visible?: string[];
    /** How far PCs see, in feet. 0 = no limit. */
    sightFt?: number;
  };
  templates: AreaTemplate[]; log: LogEntry[]; encounterId: string;
}

export interface Effect { id: string; name: string; roundsLeft: number | null; concentration: boolean; source: string }

export type TokenKind = 'pc' | 'npc' | 'monster';
export interface Token extends Base, Named {
  sceneId: string; kind: TokenKind; refId: string;
  x: number; y: number; size: number;
  hp: number; maxHp: number; tempHp: number; ac: number;
  initiative: number | null; initBonus: number;
  conditions: string[]; effects: Effect[]; hidden: boolean; color: string;
}

export interface Encounter extends Base, Named, Sourced {
  creatures: { templateId: string; count: number }[]; difficulty: string; notes: string; questId: string; locationId: string;
}

export interface Session extends Base {
  number: number; date: string; title: string; summary: string; xpAwarded: number; lootNotes: string;
}

export type EventType = 'combat' | 'discovery' | 'social' | 'travel' | 'off-table';
export interface GameEvent extends Base {
  sessionNumber: number; when: number; type: EventType; text: string;
}

export interface Note extends Base, Sourced { title: string; body: string }

export interface TableMap {
  campaigns: Campaign; characters: Character; npcs: NPC; items: Item; locations: Location;
  factions: Faction; quests: Quest; maps: MapRecord; scenes: Scene; tokens: Token;
  encounters: Encounter; sessions: Session; events: GameEvent; notes: Note; lore: Lore; sourceDocs: SourceDoc;
  creatures: CreatureTemplate; spells: SpellTemplate; itemTemplates: ItemTemplate;
}
export type TableName = keyof TableMap;
