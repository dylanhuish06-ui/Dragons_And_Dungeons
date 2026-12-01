import { useMemo } from 'react';
import type { Snapshot } from '../data/campaignData';
import { patch } from '../data/db';
import { useApp } from '../store';
import { useLive } from '../live/liveStore';
import { Btn, MentionText, Select } from '../shared/ui';
import { Icon, type IconName } from '../shared/icons';
import { showHandout } from '../tv/tv';
import { showSource } from '../sources/SourceViewer';
import { relevance, type Ranked } from './relevance';
import type { TableName } from '../data/types';

interface Row { id: string; title: string; sub: string; reasons: string[] }

function Group({ title, icon, table, rows, empty, compact }: { title: string; icon: IconName; table: TableName; rows: Row[]; empty: string; compact?: boolean }) {
  const open = useApp((s) => s.openDrawer);
  return (
    <section className={'rel-group' + (compact ? ' compact' : '')}>
      <h3><Icon name={icon} /> {title}</h3>
      {!rows.length && <p className="small muted">{empty}</p>}
      {rows.map((r) => (
        <button key={r.id} className="rel-row" onClick={() => open(table, r.id)} data-glance={`${table}:${r.id}`} data-tip={r.reasons.join(' · ')}>
          <b>{r.title}</b>
          {r.sub && <span className="small muted">{r.sub}</span>}
          <span className="rel-reasons">{r.reasons.slice(0, compact ? 2 : 3).map((x) => <i key={x}>{x}</i>)}</span>
        </button>
      ))}
    </section>
  );
}

export function RelevantView({ snap, compact }: { snap: Snapshot; compact?: boolean }) {
  const lines = useLive((s) => s.lines);
  const listening = useLive((s) => s.listening);
  const notify = useApp((s) => s.notify);
  const liveText = useMemo(() => { const since = Date.now() - 5 * 60_000; return lines.filter((l) => l.at > since).map((l) => l.text).join(' '); }, [lines]);
  const rel = useMemo(() => relevance(snap, { liveText }), [snap, liveText]);
  const campaign = snap.campaigns[0];
  const L = rel.location;
  const locName = (id: string) => snap.locations.find((l) => l.id === id)?.name ?? '';
  const pcName = (id: string) => snap.characters.find((c) => c.id === id)?.name ?? '';

  const npcRows: Row[] = rel.npcs.map(({ rec, reasons }: Ranked<typeof rel.npcs[number]['rec']>) => ({ id: rec.id, title: rec.name, sub: [rec.role, rec.attitude, rec.status !== 'alive' ? rec.status : ''].filter(Boolean).join(' · '), reasons }));
  const questRows: Row[] = rel.quests.map(({ rec, reasons }) => ({ id: rec.id, title: rec.title, sub: rec.nextStep ? `Next: ${rec.nextStep.replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 90)}` : '', reasons }));
  const itemRows: Row[] = rel.items.map(({ rec, reasons }) => ({ id: rec.id, title: rec.name, sub: [rec.magic ? rec.rarity : '', rec.ownerType === 'pc' ? pcName(rec.ownerId) : rec.ownerType === 'location' ? locName(rec.ownerId) : rec.ownerType === 'party' ? 'party stash' : ''].filter(Boolean).join(' · '), reasons }));
  const placeRows: Row[] = rel.places.filter((p) => p.rec.id !== L?.id).map(({ rec, reasons }) => ({ id: rec.id, title: rec.name, sub: rec.kind, reasons }));

  return (
    <div className={compact ? 'panel relevant compact' : 'relevant'}>
      <section className="rel-here">
        <div className="rel-here-head">
          <span className="small muted">{compact ? 'Party is at' : 'The party is at'}</span>
          <Select value={campaign.currentLocationId ?? ''} onChange={(v) => patch('campaigns', campaign.id, { currentLocationId: v })}
            options={[{ value: '', label: L && rel.locationSource !== 'chosen' ? `${L.name} (from ${rel.locationSource})` : 'Work it out from recent sessions' }, ...snap.locations.map((l) => ({ value: l.id, label: l.name }))]} />
          {listening && <span className="live-note"><span className="rec-dot" /> listening for names</span>}
        </div>
        {L ? (
          <>
            {!compact && <h2>{L.name}{L.kind && <span className="small muted"> · {L.kind}</span>}</h2>}
            {!!L.traits?.length && <ul className="traits">{L.traits.slice(0, compact ? 3 : 6).map((t) => <li key={t}>{t}</li>)}</ul>}
            {L.description && <div className="mention-view read-aloud"><MentionText text={L.description} /></div>}
            {L.atmosphere && <p className="atmosphere"><MentionText text={L.atmosphere} /></p>}
            {L.dangers && !compact && <p className="small"><b>Dangers:</b> <MentionText text={L.dangers} /></p>}
            {L.notes && !compact && <p className="small"><b>DM notes:</b> <MentionText text={L.notes} /></p>}
            <div className="row wrap">
              {L.description && <Btn small onClick={async () => { await showHandout(campaign.id, L.name, L.description); notify('Shown on the player screen'); }}><Icon name="tv" size={14} /> Show players</Btn>}
              <Btn small kind="ghost" onClick={() => useApp.getState().openDrawer('locations', L.id)}>Open place</Btn>
              {(L.sources ?? []).slice(0, 3).map((r, i) => <Btn key={i} small kind="ghost" onClick={() => showSource({ doc: r.doc, page: r.page })} tip={`Open ${r.doc} at page ${r.page}`}><Icon name="book" size={14} /> p. {r.page}</Btn>)}
            </div>
          </>
        ) : <p className="small muted">Pick where the party is, or mention a place with @ in your session log and the app will work it out.</p>}
      </section>
      <div className="rel-grid">
        <Group title="People" icon="user" table="npcs" rows={npcRows} empty="No NPCs stand out yet." compact={compact} />
        <Group title="Quests" icon="quest" table="quests" rows={questRows} empty="No open quests." compact={compact} />
        <Group title="Items" icon="gem" table="items" rows={itemRows} empty="No magic items to watch." compact={compact} />
        <Group title="Nearby places" icon="pin" table="locations" rows={placeRows} empty="No other places linked yet." compact={compact} />
      </div>
      {!compact && <p className="small muted">Ranked by where the party is, what came up in the last two sessions, your recent notes{listening ? ' and names just heard at the table' : ''}. Hover a card for a quick look; tap to open it.</p>}
    </div>
  );
}
