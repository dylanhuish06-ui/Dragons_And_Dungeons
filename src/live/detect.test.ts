import { detect, parseTranscript, setMonsterNames } from './detect';
import { useLive } from './liveStore';

beforeAll(() => setMonsterNames(['Goblin', 'Wolf', 'Owlbear', 'Bandit Captain', 'Skeleton']));

describe('encounter detection', () => {
  it('scores combat talk with monsters highly', () => {
    const d = detect('Suddenly three goblins leap out of the bushes. Roll initiative!');
    expect(d.score).toBeGreaterThanOrEqual(4);
    expect(d.creatures).toEqual([{ name: 'Goblin', count: 3 }]);
  });
  it('ignores ordinary chat', () => {
    expect(detect('So the merchant offers you fifty gold for the ring, and the innkeeper laughs.').score).toBeLessThan(4);
  });
  it('handles plurals and number words', () => {
    expect(detect('a pack of wolves circles the camp').creatures).toEqual([{ name: 'Wolf', count: 4 }]);
    expect(detect('two skeletons and an owlbear attack').creatures).toEqual(expect.arrayContaining([{ name: 'Skeleton', count: 2 }, { name: 'Owlbear', count: 1 }]));
  });
  it('reads srt and vtt transcripts', () => {
    const srt = '1\n00:00:01,000 --> 00:00:04,000\nYou walk into the cave.\n\n2\n00:00:05,000 --> 00:00:07,000\n<v DM>Roll initiative.';
    expect(parseTranscript(srt)).toEqual(['You walk into the cave.', 'Roll initiative.']);
    expect(parseTranscript('WEBVTT\n\n00:01.000 --> 00:02.000\nHello')).toEqual(['Hello']);
    expect(parseTranscript('[12:03] DM: a goblin appears')).toEqual(['DM: a goblin appears']);
  });
});

describe('live suggestions', () => {
  it('suggests a map when the table starts a fight, and not again straight away', () => {
    useLive.getState().clear();
    useLive.setState({ lastSuggestAt: 0 });
    useLive.getState().hear('You follow the trail into a dark forest by the river.');
    expect(useLive.getState().suggestions).toHaveLength(0);
    useLive.getState().hear('Four goblins burst from the trees and attack! Roll initiative.');
    const s = useLive.getState().suggestions;
    expect(s).toHaveLength(1);
    expect(s[0].creatures[0]).toEqual({ name: 'Goblin', count: 4 });
    expect(s[0].spec.biome).toBe('forest');
    expect(s[0].gen.data.tiles.length).toBe(s[0].spec.cols * s[0].spec.rows);
    useLive.getState().hear('The goblins attack again!');
    expect(useLive.getState().suggestions).toHaveLength(1);
  });
  it('finds encounters in an uploaded transcript', async () => {
    useLive.getState().clear();
    const text = ['The party rests at the inn.', 'They chat with the barkeep.', ...Array(30).fill('Travel continues along the road.'), 'Bandits block the road. The bandit captain draws his sword and attacks!', 'Roll initiative.'].join('\n');
    const n = await useLive.getState().importTranscript(text, false);
    expect(n).toBe(1);
  });
});
