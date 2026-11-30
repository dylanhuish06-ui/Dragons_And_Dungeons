// The players' screen: map, fog, visible tokens, initiative and handouts. Nothing the DM keeps private.
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import { useApp } from '../store';
import { useElementSize, useSnapshot } from '../shared/hooks';
import { MapCanvas } from '../battle-map/MapCanvas';
import { initiativeOrder } from '../battle-map/combat';
import { BrandMark, Icon } from '../shared/icons';
import { DEFAULT_TV } from './tv';
import type { Token } from '../data/types';

function healthWord(t: Token): string {
  if (t.hp <= 0) return 'Down';
  const f = t.hp / Math.max(1, t.maxHp);
  return f >= 1 ? 'Unhurt' : f > 0.5 ? 'Hurt' : f > 0.25 ? 'Bloodied' : 'Barely standing';
}

export function TvView() {
  const campaignId = useApp((s) => s.campaignId);
  const setCampaign = useApp((s) => s.setCampaign);
  const campaigns = useLiveQuery(() => db.campaigns.toArray(), []);
  const snap = useSnapshot();
  const [boxRef, size] = useElementSize<HTMLDivElement>();
  const [chrome, setChrome] = useState(true);
  const hideTimer = useRef<number>(0);

  // the DM window may switch campaign; follow it via storage events
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === 'dnd.campaignId' && e.newValue) setCampaign(e.newValue); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setCampaign]);
  useEffect(() => { if (campaigns?.length && !campaigns.some((c) => c.id === campaignId)) setCampaign(campaigns[0].id); }, [campaigns, campaignId, setCampaign]);
  useEffect(() => { document.title = 'Player screen · Dragons And Dungeons'; }, []);

  const wake = () => {
    setChrome(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setChrome(false), 2500);
  };
  useEffect(() => { wake(); return () => window.clearTimeout(hideTimer.current); }, []);

  const goFullscreen = async () => {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    try { if (el.requestFullscreen) await el.requestFullscreen(); else await el.webkitRequestFullscreen?.(); } catch { /* not allowed here */ }
    try { await (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request('screen'); } catch { /* not supported */ }
  };

  const campaign = snap?.campaigns[0];
  const tv = { ...DEFAULT_TV, ...campaign?.tv };
  const scene = snap?.scenes.find((s) => s.id === tv.sceneId);
  const map = scene ? snap?.maps.find((m) => m.id === scene.mapId) : undefined;
  const tokens = scene ? (snap?.tokens ?? []).filter((t) => t.sceneId === scene.id) : [];
  const order = initiativeOrder(tokens);
  const active = scene?.combatActive ? order[scene.turnIndex] : undefined;
  const revealed = new Set(scene?.fog.revealed ?? []);
  const visible = (t: Token) => !t.hidden && (!scene?.fog.enabled || revealed.has(`${t.x},${t.y}`));
  const strip = order.filter((t) => visible(t) && t.initiative !== null);

  return (
    <div className={'tv' + (chrome ? '' : ' tv-quiet')} onMouseMove={wake} onTouchStart={wake}>
      <div className="tv-stage" ref={boxRef}>
        {scene && size.width > 0 ? (
          <MapCanvas scene={scene} map={map} tokens={tokens} width={size.width} height={size.height}
            tool="select" brush={1} templateShape="circle" templateSize={20}
            selectedId="" onSelect={() => undefined} selectedTemplate="" onSelectTemplate={() => undefined}
            activeTokenId={active && visible(active) ? active.id : ''} playerView readOnly fitSignal={0}
            fitRect={tv.view} hideEnemyHp={!tv.showEnemyHp} ping={tv.ping} />
        ) : (
          <div className="tv-idle">
            <BrandMark size={64} />
            <h1>{campaign?.name ?? 'Dragons And Dungeons'}</h1>
            <p>{campaign ? 'Waiting for the DM to put a scene on the table.' : 'Open a campaign in the DM window.'}</p>
          </div>
        )}
        {scene?.combatActive && active && visible(active) && <div className="tv-turn">Round {scene.round} · <b>{active.name}</b>'s turn</div>}
        {tv.handout && (
          <div className="tv-handout">
            <h2>{tv.handout.title}</h2>
            {tv.handout.body.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
          </div>
        )}
      </div>
      {scene?.combatActive && tv.showInitiative && strip.length > 0 && (
        <div className="tv-init">
          {strip.map((t) => (
            <div key={t.id} className={'tv-init-chip' + (t.id === active?.id ? ' now' : '') + (t.hp <= 0 ? ' down' : '')}>
              <span className="dot" style={{ background: t.color }} />
              <b>{t.name}</b>
              <span className="small">{t.kind === 'pc' || tv.showEnemyHp ? `${t.hp}/${t.maxHp}` : healthWord(t)}</span>
              {t.conditions.length > 0 && <span className="small cond-names">{t.conditions.join(', ')}</span>}
            </div>
          ))}
        </div>
      )}
      <button className="tv-fs" onClick={goFullscreen} title="Full screen"><Icon name="fit" /> Full screen</button>
    </div>
  );
}
