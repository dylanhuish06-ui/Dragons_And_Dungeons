// Claude as map designer. Claude never draws pixels: it writes a MapSpec (layout choices, features, key
// areas and props) and the procedural engine builds and paints the map. Every answer is validated.
import { z } from 'zod';
import { MapSpecSchema, MAP_KINDS, BIOMES, INTERIORS, FEATURES, specFromText, type MapSpec } from './generate';
import { TERRAIN, STAMPS } from './render';
import { getSample } from '../shared/claude';

const SPEC_GUIDE = `A map spec is JSON:
{
  "title": string,
  "kind": one of ${JSON.stringify(MAP_KINDS)},
  "biome": one of ${JSON.stringify(BIOMES)} (wilderness/ruins only),
  "interior": one of ${JSON.stringify(INTERIORS)} (interior only),
  "cols": 16-48, "rows": 12-36  (1 square = 5 ft; most fights fit 30 x 20),
  "mood": "day" | "dusk" | "night" | "dungeon",
  "density": 0-1 (how much cover and clutter),
  "rooms": 2-12 (dungeons only),
  "features": any of ${JSON.stringify(FEATURES)},
  "areas": [{"terrain": one of ${JSON.stringify(Object.keys(TERRAIN))}, "x", "y", "w", "h", "shape": "rect"|"ellipse"}]  (optional set pieces, in squares from the top-left),
  "props": [{"kind": one of ${JSON.stringify(STAMPS)}, "x", "y"}]  (optional key objects),
  "notes": string (one or two sentences: how the fight uses the space)
}`;

/** Cleans a spec Claude wrote: unknown terrains/props dropped, everything kept inside the map. */
export function sanitizeSpec(raw: unknown, fallbackText = ''): MapSpec {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const base = specFromText(fallbackText || String(r.title ?? ''));
  const parsed = MapSpecSchema.safeParse({
    ...base, ...r,
    features: Array.isArray(r.features) ? r.features.filter((f) => typeof f === 'string' && (FEATURES as readonly string[]).includes(f)) : base.features,
    areas: [], props: [], seed: undefined,
  });
  const spec = parsed.success ? parsed.data : base;
  const clamp = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  if (Array.isArray(r.areas)) for (const a of r.areas.slice(0, 12) as Record<string, unknown>[]) {
    if (!TERRAIN[String(a.terrain)]) continue;
    const x = clamp(a.x, 0, spec.cols - 1), y = clamp(a.y, 0, spec.rows - 1);
    spec.areas.push({ terrain: String(a.terrain), x, y, w: clamp(a.w, 1, spec.cols - x), h: clamp(a.h, 1, spec.rows - y), shape: a.shape === 'ellipse' ? 'ellipse' : 'rect' });
  }
  if (Array.isArray(r.props)) for (const p of r.props.slice(0, 40) as Record<string, unknown>[]) {
    if (!(STAMPS as readonly string[]).includes(String(p.kind))) continue;
    spec.props.push({ kind: String(p.kind), x: clamp(p.x, 0, spec.cols - 1), y: clamp(p.y, 0, spec.rows - 1) });
  }
  return spec;
}

type SampleJson = (input: string, opts?: { modelTier?: 'quick' | 'default' | 'complex'; cache?: boolean; signal?: AbortSignal }) => Promise<unknown>;

async function sampleJson(): Promise<SampleJson | null> {
  const s = await getSample();
  const json = s && (s as unknown as { json?: SampleJson }).json;
  return typeof json === 'function' ? json : null;
}

export async function claudeAvailable(): Promise<boolean> { return !!(await sampleJson()); }

/** Claude designs one map to the DM's description and standing preferences. */
export async function designWithClaude(description: string, houseStyle: string, context: string, signal?: AbortSignal): Promise<MapSpec> {
  const json = await sampleJson();
  if (!json) throw Object.assign(new Error('AI design is not available here'), { code: 'not_granted' });
  const prompt = `You design tactical battle maps for a D&D 5e game. Design ONE map for this request.

Request: ${description}
${houseStyle.trim() ? `The DM's standing preferences for every map: ${houseStyle.trim()}\n` : ''}${context.trim() ? `Campaign context (party, situation):\n${context.trim().slice(0, 4000)}\n` : ''}
Good encounter maps have cover every few squares, more than one route, a reason to move (high ground, hazards, objectives) and room for the party to enter. Use areas and props for the set pieces the request mentions; leave the rest to the generator.

${SPEC_GUIDE}

Reply with only the JSON object.`;
  const raw = await json(prompt, { modelTier: 'default', cache: false, signal });
  return sanitizeSpec(raw, description);
}

export interface MapIdea { title: string; why: string; spec: MapSpec }

const IdeasSchema = z.array(z.object({ title: z.string(), why: z.string().default(''), spec: z.unknown() })).min(1);

/** Claude reads the campaign and proposes the maps the next session is likely to need. */
export async function suggestWithClaude(brief: string, houseStyle: string, count: number, signal?: AbortSignal): Promise<MapIdea[]> {
  const json = await sampleJson();
  if (!json) throw Object.assign(new Error('AI design is not available here'), { code: 'not_granted' });
  const prompt = `You help a Dungeon Master prepare battle maps for their NEXT D&D session. Read the campaign brief and propose the ${count} maps they are most likely to need (fights, chases, tense scenes), following the open quests, planned encounters and loose ends.
${houseStyle.trim() ? `The DM's standing preferences for every map: ${houseStyle.trim()}\n` : ''}
${SPEC_GUIDE}

Reply with only a JSON array of ${count} objects: {"title": short map name, "why": one sentence linking it to the campaign, "spec": a map spec}.

<campaign_brief>
${brief.slice(0, 40000)}
</campaign_brief>`;
  const raw = await json(prompt, { modelTier: 'default', cache: false, signal });
  const ideas = IdeasSchema.parse(raw);
  return ideas.slice(0, count).map((i) => ({ title: i.title, why: i.why, spec: { ...sanitizeSpec(i.spec, i.title), title: i.title } }));
}

export interface LiveVerdict { encounter: boolean; title: string; setting: string; creatures: { name: string; count: number }[]; spec: MapSpec }

const VerdictSchema = z.object({
  encounter: z.boolean(), title: z.string().default('Encounter'), setting: z.string().default(''),
  creatures: z.array(z.object({ name: z.string(), count: z.number().int().min(1).max(30).default(1) })).default([]),
  spec: z.unknown(),
});

/** Claude listens to the last few minutes of table talk and decides whether a fight is about to start. */
export async function judgeLiveWithClaude(transcript: string, context: string, houseStyle: string, signal?: AbortSignal): Promise<LiveVerdict | null> {
  const json = await sampleJson();
  if (!json) return null;
  const prompt = `You are listening to a live D&D session (speech-to-text, so expect errors). Decide whether a combat encounter or tactical scene is starting or about to start, and if so design the battle map for where it happens.
${context.trim() ? `Campaign context: ${context.trim().slice(0, 2000)}\n` : ''}${houseStyle.trim() ? `DM's map preferences: ${houseStyle.trim()}\n` : ''}
Transcript (most recent last):
"""
${transcript.slice(-6000)}
"""

${SPEC_GUIDE}

Reply with only JSON: {"encounter": true|false, "title": short scene name, "setting": one sentence on where it happens, "creatures": [{"name": SRD monster name, "count": n}], "spec": a map spec for that place}. If no encounter is coming, reply {"encounter": false, "title": "", "setting": "", "creatures": [], "spec": {}}.`;
  const raw = await json(prompt, { modelTier: 'quick', cache: false, signal });
  const v = VerdictSchema.parse(raw);
  return { ...v, spec: { ...sanitizeSpec(v.spec, v.setting || v.title), title: v.title || 'Encounter' } };
}

const ReviewSchema = z.array(z.object({ title: z.string(), quote: z.string().default(''), setting: z.string().default(''), creatures: z.array(z.object({ name: z.string(), count: z.number().int().min(1).max(30).default(1) })).default([]), spec: z.unknown() }));

/** Claude reads a whole recorded session and lists the encounters in it, each with a map. */
export async function encountersFromTranscript(transcript: string, context: string, houseStyle: string, signal?: AbortSignal): Promise<(LiveVerdict & { quote: string })[]> {
  const json = await sampleJson();
  if (!json) throw Object.assign(new Error('AI design is not available here'), { code: 'not_granted' });
  const prompt = `This is a transcript of a D&D session (speech-to-text, so expect errors). List every combat encounter or tactical scene that happens or is set up, in order, and design a battle map for each.
${context.trim() ? `Campaign context: ${context.trim().slice(0, 2000)}\n` : ''}${houseStyle.trim() ? `DM's map preferences: ${houseStyle.trim()}\n` : ''}
${SPEC_GUIDE}

Reply with only a JSON array (at most 8): [{"title": short scene name, "quote": a few words from the transcript where it starts, "setting": one sentence, "creatures": [{"name": SRD monster name, "count": n}], "spec": a map spec}].

<transcript>
${transcript.slice(-120000)}
</transcript>`;
  const raw = await json(prompt, { modelTier: 'default', cache: false, signal });
  return ReviewSchema.parse(raw).slice(0, 8).map((v) => ({ encounter: true, title: v.title, setting: v.setting, quote: v.quote, creatures: v.creatures, spec: { ...sanitizeSpec(v.spec, v.setting || v.title), title: v.title } }));
}
