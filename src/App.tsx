import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, create, patch, deleteCampaign } from './data/db';
import { exportCampaign, importCampaign, titleOf } from './data/campaignData';
import { useApp, TABLE_SECTION, type Tab } from './store';
import { useSnapshot } from './shared/hooks';
import { Btn, ConfirmBtn, Field, Modal, TextInput, downloadText, pickFile } from './shared/ui';
import { CampaignView } from './campaign/CampaignView';
import { RecordEditor } from './campaign/editors';
import { CompendiumView } from './compendium/CompendiumView';
import { BattleMapView } from './battle-map/BattleMapView';
import { MapMakerView } from './map-maker/MapMakerView';
import { seedDemoCampaign, ambushMap } from './data/demo';
import { LiveIndicator } from './live/LivePanel';
import { TooltipLayer } from './shared/Tooltip';
import { Glance } from './shared/Glance';
import { SourcePanel } from './sources/SourceViewer';
import type { TableName } from './data/types';
import { renderMaker } from './map-maker/render';
import { Icon, BrandMark, type IconName } from './shared/icons';

const TABS: { key: Tab; label: string; icon: IconName; tip: string }[] = [
  { key: 'table', label: 'Battle Map', icon: 'map', tip: 'Run the fight: tokens, initiative, fog, spell areas, dice and the player screen' },
  { key: 'maker', label: 'Map Maker', icon: 'brush', tip: 'Generate battle maps from a description, or paint your own' },
  { key: 'campaign', label: 'Campaign', icon: 'book', tip: 'Your party, NPCs, quests, loot, sessions and notes, all linked' },
  { key: 'compendium', label: 'Compendium', icon: 'claw', tip: 'Every SRD monster, spell, item and condition, plus your homebrew' },
];

export default function App() {
  const { campaignId, tab, go, drawer, closeDrawer, toast, setCampaign } = useApp();
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []);
  const snap = useSnapshot();
  const [manage, setManage] = useState(false);

  useEffect(() => {
    if (!campaigns) return;
    if (campaigns.length && !campaigns.some((c) => c.id === campaignId)) {
      // the list can lag a fresh import/create by a tick, so confirm against the database first
      db.campaigns.get(campaignId || '-').then((c) => { if (!c) setCampaign(campaigns[0].id); });
    }
  }, [campaigns, campaignId, setCampaign]);

  if (!campaigns) return <div className="boot">Loading…</div>;
  if (!campaigns.length) return <Welcome />;
  if (!snap || !snap.campaigns[0]) return <div className="boot">Opening campaign…</div>;

  const current = snap.campaigns[0];
  const drawerTitle = drawer ? (() => { const r = (snap[drawer.table] as unknown as Record<string, unknown>[]).find((x) => x.id === drawer.id); return r ? titleOf(drawer.table, r) : 'Deleted'; })() : '';

  return (
    <div className={`app tab-${tab}`}>
      <header className="topbar">
        <div className="brand"><BrandMark /> <span>Dragons And Dungeons</span></div>
        <nav className="tabs">
          {TABS.map((t) => <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => go(t.key)} data-tip={t.tip}><Icon name={t.icon} size={20} className="ico" /><span className="lbl">{t.label}</span></button>)}
        </nav>
        <LiveIndicator />
        <button className="campaign-btn" onClick={() => setManage(true)} data-tip="Switch campaigns, export a backup, or start a new one"><span>{current.name}</span> <Icon name="down" size={14} /></button>
      </header>
      <main className="main">
        {tab === 'campaign' && <CampaignView snap={snap} />}
        {tab === 'compendium' && <CompendiumView snap={snap} />}
        {tab === 'table' && <BattleMapView snap={snap} />}
        {tab === 'maker' && <MapMakerView snap={snap} />}
      </main>
      {drawer && (
        <Modal title={drawerTitle} onClose={closeDrawer} wide>
          {TABLE_SECTION[drawer.table] && <button className="linkish small" onClick={() => useApp.getState().openSection(TABLE_SECTION[drawer.table]!, drawer.id)}>Open in {TABLE_SECTION[drawer.table]} →</button>}
          <RecordEditor table={drawer.table} id={drawer.id} snap={snap} />
        </Modal>
      )}
      {manage && <CampaignManager onClose={() => setManage(false)} />}
      {toast && <div className="toast">{toast}</div>}
      <TooltipLayer renderGlance={(ref, why) => { const [t, id] = ref.split(':'); return <Glance snap={snap} table={t as TableName} id={id} why={why} />; }} />
      <SourcePanel />
    </div>
  );
}

function HeroMap() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const c = renderMaker(ambushMap(), 40);
    c.className = 'hero-canvas';
    el.replaceChildren(c);
  }, []);
  return <div className="hero-map" ref={ref} aria-hidden="true" />;
}

function Welcome() {
  const setCampaign = useApp((s) => s.setCampaign);
  const [name, setName] = useState('');
  return (
    <div className="welcome">
      <HeroMap />
      <div className="welcome-brand"><BrandMark size={44} /><h1>Dragons And Dungeons</h1></div>
      <p className="lede">Run the fight, paint the map and keep the campaign straight, all from one table. Everything stays on this device.</p>
      <div className="card">
        <Field label="Name your campaign"><input value={name} placeholder="The Sunless Citadel" onChange={(e) => setName(e.target.value)} /></Field>
        <div className="row wrap">
          <Btn kind="primary" disabled={!name.trim()} onClick={async () => setCampaign((await create('campaigns', { campaignId: '', name: name.trim() })).id)}>Create campaign</Btn>
          <Btn onClick={async () => setCampaign(await seedDemoCampaign())}>Try the demo campaign</Btn>
          <Btn kind="ghost" onClick={async () => { const f = await pickFile('.json,application/json'); if (f) setCampaign(await importCampaign(await f.text())); }}>Import a campaign file</Btn>
        </div>
      </div>
    </div>
  );
}

function CampaignManager({ onClose }: { onClose: () => void }) {
  const { campaignId, setCampaign, notify } = useApp();
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const current = campaigns.find((c) => c.id === campaignId);
  return (
    <Modal title="Campaigns" onClose={onClose}>
      {campaigns.map((c) => (
        <button key={c.id} className={'list-row' + (c.id === campaignId ? ' active' : '')} onClick={() => { setCampaign(c.id); onClose(); }}>
          <b>{c.name}</b><span className="muted small">Session {c.currentSessionNumber}</span>
        </button>
      ))}
      {current && (
        <div className="card">
          <h4>This campaign</h4>
          <Field label="Name"><TextInput value={current.name} onSave={(name) => patch('campaigns', current.id, { name })} /></Field>
          <Field label="Current session number"><input type="number" value={current.currentSessionNumber} onChange={(e) => patch('campaigns', current.id, { currentSessionNumber: Math.max(1, Number(e.target.value)) })} /></Field>
          <div className="row wrap">
            <Btn onClick={async () => { try { await downloadText(`${current.name.replace(/[^\w-]+/g, '_')}.campaign.json`, await exportCampaign(current.id)); notify('Campaign exported'); } catch { notify('Export was cancelled'); } }}>Export to file</Btn>
            <ConfirmBtn onConfirm={async () => { await deleteCampaign(current.id); notify('Campaign deleted'); }} label="Tap again to delete everything">Delete campaign</ConfirmBtn>
          </div>
        </div>
      )}
      <p className="small muted">Campaigns are saved in this browser on this device. Export regularly to keep a backup or move a campaign to another device.</p>
      <div className="row wrap">
        <Btn kind="primary" onClick={async () => { const c = await create('campaigns', { campaignId: '', name: 'New campaign' }); setCampaign(c.id); onClose(); }}>+ New campaign</Btn>
        <Btn onClick={async () => { setCampaign(await seedDemoCampaign()); onClose(); }}>+ Demo campaign</Btn>
        <Btn onClick={async () => { const f = await pickFile('.json,application/json'); if (!f) return; try { setCampaign(await importCampaign(await f.text())); notify('Campaign imported'); onClose(); } catch (e) { notify('Import failed: ' + (e as Error).message); } }}>Import file</Btn>
      </div>
    </Modal>
  );
}
