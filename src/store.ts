import { create } from 'zustand';
import type { TableName } from './data/types';
import type { MapSpec } from './map-maker/generate';

export type Tab = 'table' | 'maker' | 'campaign' | 'compendium';
export type CampaignSection = 'relevant' | 'prep' | 'world' | 'sources' | 'characters' | 'npcs' | 'items' | 'locations' | 'factions' | 'quests' | 'sessions' | 'notes' | 'encounters' | 'search';

const LS = 'dnd.campaignId';
const read = () => { try { return localStorage.getItem(LS) || ''; } catch { return ''; } };

interface AppState {
  campaignId: string;
  tab: Tab;
  section: CampaignSection;
  selected: Partial<Record<CampaignSection, string>>;
  sceneId: string;
  makerMapId: string;
  drawer: { table: TableName; id: string } | null;
  toast: string;
  /** A map spec waiting to be opened in the Map Maker's generator. */
  pendingMapSpec: { spec: MapSpec; nonce: number } | null;
  /** The source-book viewer: which book and page, or a phrase to look for. */
  sourceView: { doc?: string; page?: number; query?: string; nonce: number } | null;
  openSource: (v: { doc?: string; page?: number; query?: string }) => void;
  closeSource: () => void;
  setCampaign: (id: string) => void;
  go: (tab: Tab) => void;
  openSection: (s: CampaignSection, id?: string) => void;
  openScene: (id: string) => void;
  openMaker: (id: string) => void;
  openDrawer: (table: TableName, id: string) => void;
  closeDrawer: () => void;
  notify: (msg: string) => void;
}

export const useApp = create<AppState>((set) => ({
  campaignId: read(),
  tab: 'campaign',
  section: 'prep',
  selected: {},
  sceneId: '',
  makerMapId: '',
  drawer: null,
  toast: '',
  pendingMapSpec: null,
  sourceView: null,
  openSource: (v) => set({ sourceView: { ...v, nonce: Date.now() } }),
  closeSource: () => set({ sourceView: null }),
  setCampaign: (id) => { try { localStorage.setItem(LS, id); } catch { /* storage unavailable */ } set({ campaignId: id, sceneId: '', makerMapId: '', selected: {}, drawer: null }); },
  go: (tab) => set({ tab, drawer: null }),
  openSection: (section, id) => set((s) => ({ tab: 'campaign', section, selected: id ? { ...s.selected, [section]: id } : s.selected, drawer: null })),
  openScene: (sceneId) => set({ tab: 'table', sceneId, drawer: null }),
  openMaker: (makerMapId) => set({ tab: 'maker', makerMapId }),
  openDrawer: (table, id) => set({ drawer: { table, id } }),
  closeDrawer: () => set({ drawer: null }),
  notify: (toast) => { set({ toast }); setTimeout(() => set((s) => (s.toast === toast ? { toast: '' } : s)), 2600); },
}));

export const SECTION_TABLE: Partial<Record<CampaignSection, TableName>> = {
  characters: 'characters', npcs: 'npcs', items: 'items', locations: 'locations', factions: 'factions',
  quests: 'quests', sessions: 'sessions', notes: 'notes', encounters: 'encounters',
};


export const TABLE_SECTION: Partial<Record<TableName, CampaignSection>> = Object.fromEntries(
  Object.entries(SECTION_TABLE).map(([s, t]) => [t, s]),
) as Partial<Record<TableName, CampaignSection>>;
