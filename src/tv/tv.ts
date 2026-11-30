import { db, patch } from '../data/db';
import { plain } from '../data/mentions';
import type { TvState } from '../data/types';

export const DEFAULT_TV: TvState = { sceneId: '', view: null, showEnemyHp: false, showInitiative: true, handout: null, ping: null };

export async function setTv(campaignId: string, changes: Partial<TvState>): Promise<void> {
  const c = await db.campaigns.get(campaignId);
  if (!c) return;
  await patch('campaigns', campaignId, { tv: { ...DEFAULT_TV, ...c.tv, ...changes } });
}

/** Puts a handout on the TV. Mentions are shown as plain names. */
export const showHandout = (campaignId: string, title: string, body: string) =>
  setTv(campaignId, { handout: { title, body: plain(body) } });

export const TV_HASH = '#tv';
export const isTvWindow = () => typeof location !== 'undefined' && location.hash === TV_HASH;

/** Opens the players' window. Returns false if the browser blocked it. */
export function openTvWindow(): boolean {
  try {
    const url = location.href.replace(/#.*$/, '') + TV_HASH;
    const w = window.open(url, 'dnd-tv', 'popup,width=1280,height=720');
    return !!w;
  } catch { return false; }
}
