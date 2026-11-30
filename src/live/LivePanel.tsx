import { useEffect, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { create } from '../data/db';
import { loadSrd } from '../data/srd';
import { useApp } from '../store';
import { Btn, pickFile } from '../shared/ui';
import { Icon } from '../shared/icons';
import { MapThumb, useClaude, useHouseStyle } from '../map-maker/GeneratePanel';
import { describeSpec } from '../map-maker/generate';
import { matchMonsters, sceneFromGenerated } from '../map-maker/useGenerated';
import { setTv } from '../tv/tv';
import { useLive, type Suggestion } from './liveStore';
import { setMonsterNames } from './detect';
import { speechAvailable } from './speech';

function liveContext(snap: Snapshot): string {
  const pcs = snap.characters.map((c) => `${c.name} (${c.className || 'adventurer'} ${c.level})`).join(', ');
  const quests = snap.quests.filter((q) => q.status === 'open').map((q) => q.title).join('; ');
  const places = snap.locations.slice(0, 12).map((l) => l.name).join(', ');
  return [pcs && `Party: ${pcs}.`, quests && `Open quests: ${quests}.`, places && `Known places: ${places}.`].filter(Boolean).join(' ');
}

function SuggestionCard({ s, snap, compact }: { s: Suggestion; snap: Snapshot; compact?: boolean }) {
  const { openScene, notify, go } = useApp();
  const dismiss = useLive((st) => st.dismiss);
  const [busy, setBusy] = useState(false);
  const use = async (toPlayers: boolean) => {
    setBusy(true);
    try {
      const monsters = await matchMonsters(s.creatures, snap.creatures);
      const scene = await sceneFromGenerated(snap, s.gen, s.spec, monsters);
      if (toPlayers) await setTv(snap.campaigns[0].id, { sceneId: scene.id, view: null, ping: null });
      notify(`${s.title} is ready${toPlayers ? ' and on the player screen' : ''}`);
      dismiss(s.id);
      openScene(scene.id);
    } finally { setBusy(false); }
  };
  return (
    <div className={'suggestion' + (compact ? ' compact' : '')}>
      <MapThumb data={s.gen.data} cell={compact ? 7 : 10} />
      <div className="suggestion-body">
        <b>{s.title}</b>
        {s.refining ? <span className="small muted thinking">Claude is checking this…</span> : <span className="small muted">{s.source === 'claude' ? 'Designed by Claude' : s.source === 'transcript' ? 'From the transcript' : s.source === 'manual' ? 'You asked' : 'Heard at the table'} · {describeSpec(s.spec)}</span>}
        {s.setting && <span className="small">{s.setting}</span>}
        {s.creatures.length > 0 && <span className="small">Foes: {s.creatures.map((c) => `${c.count} × ${c.name}`).join(', ')}</span>}
        {s.quote && <span className="quote">"…{s.quote.slice(-140)}"</span>}
        <div className="row wrap">
          <Btn small kind="primary" disabled={busy} onClick={() => use(false)}>Use this map</Btn>
          <Btn small disabled={busy} onClick={() => use(true)}><Icon name="tv" size={14} /> Use and show players</Btn>
          <Btn small onClick={() => { useApp.setState({ pendingMapSpec: { spec: s.spec, nonce: Date.now() } }); go('maker'); }}>Customise</Btn>
          <Btn small kind="ghost" onClick={() => dismiss(s.id)}>Dismiss</Btn>
        </div>
      </div>
    </div>
  );
}

export function LivePanel({ snap, compact }: { snap: Snapshot; compact?: boolean }) {
  const live = useLive();
  const [houseStyle] = useHouseStyle(snap.campaigns[0].id);
  const claude = useClaude();
  const [showText, setShowText] = useState(false);
  const notify = useApp((s) => s.notify);
  const engine = speechAvailable();

  useEffect(() => { loadSrd().then((d) => setMonsterNames([...d.monsters.map((m) => m.name), ...snap.creatures.map((m) => m.name)])); }, [snap.creatures]);
  useEffect(() => { live.setCtx({ context: liveContext(snap), houseStyle }); }, [snap, houseStyle]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async () => {
    const f = await pickFile('.txt,.vtt,.srt,.md,text/plain');
    if (!f) return;
    const n = await live.importTranscript(await f.text(), !!claude);
    notify(n ? `Found ${n} encounter${n === 1 ? '' : 's'} in the transcript` : 'No encounters spotted in that transcript');
  };
  const saveTranscript = async () => {
    const c = snap.campaigns[0];
    const body = live.lines.map((l) => `[${new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] ${l.text}`).join('\n');
    await create('notes', { campaignId: c.id, title: `Session ${c.currentSessionNumber} transcript`, body });
    notify('Transcript saved to Notes');
  };

  return (
    <section className={compact ? 'panel live' : 'card live'}>
      {!compact && <h2>Live session</h2>}
      <p className="small muted">
        {live.listening ? <>Listening{live.engine === 'claude' ? ' with Claude dictation' : ''}. When talk turns to a fight, a battle map appears here.</>
          : <>Listen to the table and get battle maps the moment an encounter starts{claude ? ', designed by Claude' : ''}. Or upload a transcript of a recorded session.</>}
      </p>
      <div className="row wrap">
        {!live.listening
          ? <Btn kind="primary" disabled={!engine} onClick={() => live.start()}><span className="rec-dot idle" /> Listen</Btn>
          : <Btn kind="danger" onClick={() => live.stop()}><span className="rec-dot" /> Stop listening</Btn>}
        <Btn onClick={() => live.suggestNow(true)} disabled={!live.lines.length}>Suggest a map now</Btn>
        <Btn onClick={upload} disabled={live.busy}>{live.busy ? 'Reading transcript…' : 'Upload transcript'}</Btn>
        {live.lines.length > 0 && <Btn kind="ghost" onClick={() => setShowText(!showText)}>{showText ? 'Hide' : 'Show'} transcript ({live.lines.length})</Btn>}
      </div>
      {!engine && <p className="small muted">This browser can't turn speech into text. Use Chrome or Safari, or upload a transcript (.txt, .srt or .vtt).</p>}
      {live.note && <p className="small warn">{live.note}</p>}
      {(showText || (live.listening && !compact)) && (
        <div className="transcript">
          {live.lines.slice(showText ? -40 : -4).map((l, i) => <p key={i}><span className="muted small">{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span> {l.text}</p>)}
          {live.partial && <p className="partial">{live.partial}</p>}
          {showText && <div className="row wrap"><Btn small onClick={saveTranscript}>Save to Notes</Btn><Btn small kind="ghost" onClick={() => live.clear()}>Clear</Btn></div>}
        </div>
      )}
      <div className="suggestions-list">
        {live.suggestions.map((s) => <SuggestionCard key={s.id} s={s} snap={snap} compact={compact} />)}
      </div>
    </section>
  );
}

export function LiveIndicator() {
  const listening = useLive((s) => s.listening);
  const count = useLive((s) => s.suggestions.length);
  const go = useApp((s) => s.go);
  if (!listening && !count) return null;
  return <button className="live-ind" onClick={() => { go('table'); useApp.setState({ sceneId: '' }); }} title="Live session">{listening && <span className="rec-dot" />}{count > 0 ? `${count} map${count === 1 ? '' : 's'}` : 'Listening'}</button>;
}
