import { create, db, remove } from './data/db';
import { loadSnapshot } from './data/campaignData';
import { worldEntries } from './campaign/WorldView';
import { bookName, normalise, resolveDoc } from './sources/pdf';
import type { SourceDoc } from './data/types';

describe('sessions', () => {
  it('deleting the latest session winds the counter back and drops its log', async () => {
    const c = await create('campaigns', { campaignId: '', name: 'Counter', currentSessionNumber: 3 });
    await create('sessions', { campaignId: c.id, number: 1 });
    const s2 = await create('sessions', { campaignId: c.id, number: 2 });
    const s3 = await create('sessions', { campaignId: c.id, number: 3 });
    await create('events', { campaignId: c.id, sessionNumber: 3, text: 'oops', when: 1 });
    await create('events', { campaignId: c.id, sessionNumber: 2, text: 'keep', when: 1 });
    await remove('sessions', s3.id);
    expect((await db.campaigns.get(c.id))!.currentSessionNumber).toBe(3);
    expect((await db.events.where('campaignId').equals(c.id).toArray()).map((e) => e.text)).toEqual(['keep']);
    await remove('sessions', s2.id);
    expect((await db.campaigns.get(c.id))!.currentSessionNumber).toBe(2);
  });
  it('deleting every session starts again at 1', async () => {
    const c = await create('campaigns', { campaignId: '', name: 'Fresh', currentSessionNumber: 4 });
    const s = await create('sessions', { campaignId: c.id, number: 1 });
    await remove('sessions', s.id);
    expect((await db.campaigns.get(c.id))!.currentSessionNumber).toBe(1);
  });
});

describe('world info', () => {
  it('collects places, factions and lore, with traits as stand-out details', async () => {
    const c = await create('campaigns', { campaignId: '', name: 'World' });
    await create('locations', { campaignId: c.id, name: 'Salsvault', kind: 'Ruin', description: 'A sunken lab.', traits: ['Tilted in the ice'], sources: [{ doc: 'Frozen Sick', page: 22 }] });
    await create('factions', { campaignId: c.id, name: 'Uttolots', goals: 'Steal relics.' });
    await create('lore', { campaignId: c.id, title: 'Tiamat', category: 'religion', summary: 'Five-headed dragon goddess.' });
    const e = worldEntries(await loadSnapshot(c.id));
    expect(e.map((x) => [x.title, x.cat])).toEqual(expect.arrayContaining([['Salsvault', 'geography'], ['Uttolots', 'faction'], ['Tiamat', 'religion']]));
    expect(e.find((x) => x.title === 'Salsvault')!.facts[0]).toBe('Tilted in the ice');
  });
});

describe('source books', () => {
  const doc = (name: string) => ({ id: name, name } as SourceDoc);
  it('names books from D&D Beyond prints', () => {
    expect(bookName('4cf78e04-Frozen_Sick_-_Wildemount_Adventure_-_Dungeons__Dragons_-_Sources_-_DD_Beyond.pdf')).toBe('Frozen Sick - Wildemount Adventure');
  });
  it('finds a book by name, part of its name, or as the only one', () => {
    const books = [doc('Frozen Sick - Wildemount Adventure'), doc('Player Notes')];
    expect(resolveDoc(books, 'Frozen Sick')?.name).toBe('Frozen Sick - Wildemount Adventure');
    expect(resolveDoc(books, 'Nope')).toBeUndefined();
    expect(resolveDoc([doc('Anything')], 'Nope')?.name).toBe('Anything');
  });
  it('normalises curly quotes and ligatures for search', () => {
    expect(normalise('Pelc’s  ﬁre')).toBe("pelc's fire");
  });
});
