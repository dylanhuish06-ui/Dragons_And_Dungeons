import { roll, average } from './shared/dice';
import { applyDamage, applyHeal, applyTempHp, initiativeOrder, nextTurn, prevTurn, tickEffects, nextCopyName, concentrationDc } from './battle-map/combat';
import { parseMentions, segments, mentionToken, plain } from './data/mentions';
import { prepSuggestions } from './campaign/prep';
import { blank, create, db } from './data/db';
import { exportCampaign, importCampaign, loadSnapshot, backlinks, search, type Snapshot } from './data/campaignData';

const seq = (...vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };

describe('dice', () => {
  it('rolls simple expressions', () => {
    const r = roll('2d6+3', seq(0, 0.99));
    expect(r.total).toBe(1 + 6 + 3);
  });
  it('handles advantage and disadvantage', () => {
    expect(roll('2d20kh1', seq(0.1, 0.9)).total).toBe(19);
    expect(roll('2d20kl1', seq(0.1, 0.9)).total).toBe(3);
  });
  it('handles subtraction and bare d', () => {
    expect(roll('d8-1', seq(0.5)).total).toBe(4);
    expect(roll('10 - 2', Math.random).total).toBe(8);
  });
  it('rejects garbage', () => {
    expect(() => roll('hello')).toThrow();
    expect(() => roll('2d6+x')).toThrow();
    expect(() => roll('')).toThrow();
  });
  it('computes averages', () => {
    expect(average('2d6+3')).toBe(10);
    expect(average('18d10+36')).toBe(135);
  });
});

describe('combat', () => {
  const t = (name: string, initiative: number | null, initBonus = 0) => ({ id: name, name, initiative, initBonus, hp: 10, maxHp: 10, tempHp: 0, effects: [], conditions: [] });
  it('orders initiative', () => {
    expect(initiativeOrder([t('a', 10), t('b', 15), t('c', null), t('d', 10, 3)]).map((x) => x.name)).toEqual(['b', 'd', 'a', 'c']);
  });
  it('applies damage through temp hp', () => {
    expect(applyDamage({ hp: 10, tempHp: 5 }, 8)).toEqual({ hp: 7, tempHp: 0 });
    expect(applyDamage({ hp: 3, tempHp: 0 }, 10)).toEqual({ hp: 0, tempHp: 0 });
    expect(applyHeal({ hp: 3, maxHp: 10 }, 20)).toEqual({ hp: 10 });
    expect(applyTempHp({ tempHp: 5 }, 3)).toEqual({ tempHp: 5 });
  });
  it('advances turns and rounds', () => {
    expect(nextTurn({ round: 1, turnIndex: 2 }, 3)).toEqual({ round: 2, turnIndex: 0 });
    expect(prevTurn({ round: 2, turnIndex: 0 }, 3)).toEqual({ round: 1, turnIndex: 2 });
    expect(prevTurn({ round: 1, turnIndex: 0 }, 3)).toEqual({ round: 1, turnIndex: 0 });
  });
  it('ticks effects', () => {
    const r = tickEffects([
      { id: '1', name: 'Bless', roundsLeft: 1, concentration: true, source: '' },
      { id: '2', name: 'Shield of Faith', roundsLeft: 5, concentration: true, source: '' },
      { id: '3', name: 'Cursed', roundsLeft: null, concentration: false, source: '' },
    ]);
    expect(r.expired).toEqual(['Bless']);
    expect(r.effects.map((e) => e.roundsLeft)).toEqual([4, null]);
  });
  it('numbers copies', () => {
    expect(nextCopyName('Goblin', [])).toBe('Goblin');
    expect(nextCopyName('Goblin', ['Goblin'])).toBe('Goblin 2');
    expect(nextCopyName('Goblin', ['Goblin', 'Goblin 4', 'Goblin Boss'])).toBe('Goblin 5');
    expect(concentrationDc(30)).toBe(15);
  });
});

describe('mentions', () => {
  it('parses and segments', () => {
    const tok = mentionToken({ name: 'Mira', type: 'npc', id: 'n1' });
    const text = `Met ${tok} at the inn.`;
    expect(parseMentions(text)).toEqual([{ name: 'Mira', type: 'npc', id: 'n1' }]);
    expect(segments(text)).toHaveLength(3);
    expect(plain(text)).toBe('Met Mira at the inn.');
  });
});

function emptySnap(): Snapshot {
  return { campaigns: [], characters: [], npcs: [], items: [], locations: [], factions: [], quests: [], maps: [], scenes: [], tokens: [], encounters: [], sessions: [], events: [], notes: [], creatures: [], spells: [], itemTemplates: [], lore: [], sourceDocs: [] };
}

describe('prep suggestions', () => {
  it('builds suggestions from campaign data', () => {
    const c = 'c1';
    const snap = emptySnap();
    snap.campaigns.push(blank('campaigns', { campaignId: '', id: c, name: 'Test', currentSessionNumber: 4 }));
    const npc = blank('npcs', { campaignId: c, name: 'Vex' });
    snap.npcs.push(npc);
    snap.quests.push(blank('quests', { campaignId: c, title: 'Find the idol', nextStep: 'Search the crypt', lastTouchedSession: 1 }));
    snap.events.push(blank('events', { campaignId: c, sessionNumber: 3, text: `Party met ${mentionToken({ name: 'Vex', type: 'npc', id: npc.id })}` }));
    snap.factions.push(blank('factions', { campaignId: c, name: 'Red Hand', attitude: 'hostile' }));
    const pc = blank('characters', { campaignId: c, name: 'Ash', hp: 3, maxHp: 20 });
    snap.characters.push(pc);
    snap.items.push(blank('items', { campaignId: c, name: 'Odd Ring', magic: true, identified: false, ownerType: 'pc', ownerId: pc.id }));
    const kinds = prepSuggestions(snap).map((s) => s.kind);
    expect(kinds).toContain('quest');
    expect(kinds).toContain('stale-quest');
    expect(kinds).toContain('npc');
    expect(kinds).toContain('faction');
    expect(kinds).toContain('item');
    expect(kinds).toContain('pc');
  });
});

describe('storage', () => {
  it('round-trips a campaign through export/import with remapped ids and mentions', async () => {
    const camp = await create('campaigns', { campaignId: '', name: 'Roundtrip' });
    const npc = await create('npcs', { campaignId: camp.id, name: 'Mira' });
    await create('notes', { campaignId: camp.id, title: 'Inn', body: `Talked to ${mentionToken({ name: 'Mira', type: 'npc', id: npc.id })}` });
    await create('maps', { campaignId: camp.id, name: 'Cave', image: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }) });
    const before = await loadSnapshot(camp.id);
    expect(backlinks(before, npc.id)).toHaveLength(1);
    expect(search(before, 'talked')).toHaveLength(1);

    const json = await exportCampaign(camp.id);
    const newId = await importCampaign(json);
    expect(newId).not.toBe(camp.id);
    const after = await loadSnapshot(newId);
    expect(after.npcs).toHaveLength(1);
    expect(after.npcs[0].id).not.toBe(npc.id);
    expect(backlinks(after, after.npcs[0].id)).toHaveLength(1);
    expect(after.maps[0].image).toBeInstanceOf(Blob);
    expect(await after.maps[0].image!.arrayBuffer().then((b) => b.byteLength)).toBe(3);
    expect(await db.campaigns.count()).toBe(2);
  });
});

import { campaignBrief, prepPrompt } from './campaign/brief';
describe('campaign brief for Claude', () => {
  it('includes party, quests, NPC secrets and recent events, without mention syntax', async () => {
    const { seedDemoCampaign } = await import('./data/demo');
    const id = await seedDemoCampaign();
    const snap = await loadSnapshot(id);
    const brief = campaignBrief(snap);
    expect(brief).toContain('Brannoc');
    expect(brief).toContain('Find Mira Vance');
    expect(brief).toContain('Secret: Owes money');
    expect(brief).toContain('Session 1');
    expect(brief).not.toMatch(/@\[/);
    const p = prepPrompt('plan', brief, 'Keep it short');
    expect(p).toContain('Plan session 2');
    expect(p).toContain('The DM adds: Keep it short');
  });
});
