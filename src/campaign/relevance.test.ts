import { relevance } from './relevance';
import { loadSnapshot } from '../data/campaignData';
import { seedDemoCampaign } from '../data/demo';
import { patch } from '../data/db';

describe('right now', () => {
  it('ranks what the demo party needs, with reasons', async () => {
    const id = await seedDemoCampaign();
    const snap = await loadSnapshot(id);
    const r = relevance(snap);
    expect(r.location?.name).toBe('The Old Watch Road'); // most mentioned place last session
    expect(r.locationSource).toBe('recent sessions');
    expect(r.npcs[0].rec.name).toBe('Gragg');
    expect(r.npcs[0].reasons).toEqual(expect.arrayContaining(['came up last session', 'at The Old Watch Road']));
    expect(r.quests[0].rec.title).toBe('Find Mira Vance');
    expect(r.items.map((i) => i.rec.name)).toContain('Wand of Magic Missiles');
    expect(r.items.find((i) => i.rec.name === 'Wand of Magic Missiles')!.reasons).toContain('not identified yet');
  });
  it('follows the chosen location and names heard at the table', async () => {
    const id = await seedDemoCampaign();
    let snap = await loadSnapshot(id);
    const oak = snap.locations.find((l) => l.name === 'Oakhollow')!;
    await patch('campaigns', id, { currentLocationId: oak.id });
    snap = await loadSnapshot(id);
    const r = relevance(snap, { liveText: 'we should ask Mira about it' });
    expect(r.location?.name).toBe('Oakhollow');
    expect(r.npcs[0].rec.name).toBe('Old Tom Barrow');
    expect(r.npcs.find((n) => n.rec.name === 'Mira Vance')!.reasons).toContain('just mentioned at the table');
  });
});
