import { useMemo, useState } from 'react';
import type { Snapshot } from '../data/campaignData';
import { abilityMod, fmtMod } from '../data/srd';
import { Btn, Field, Modal, NumInput, Select, Toggle, pickFile } from '../shared/ui';
import { useApp } from '../store';
import { characterFromPdfFields, ddbIdFromInput, ddbJsonUrl, parseDdbJson, readPdfFields, type ImportedCharacter } from './ddb';
import { applyImport } from './applyImport';

type Source = 'json' | 'pdf';

export function ImportPcModal({ snap, onClose, onDone }: { snap: Snapshot; onClose: () => void; onDone: (id: string) => void }) {
  const [source, setSource] = useState<Source>('json');
  const [link, setLink] = useState('');
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<ImportedCharacter | null>(null);
  const id = ddbIdFromInput(link);

  const parseText = (text: string) => {
    try { setDraft(parseDdbJson(text)); setError(''); } catch (e) { setError((e as Error).message); }
  };
  const parsePdf = async () => {
    const f = await pickFile('.pdf,application/pdf');
    if (!f) return;
    setBusy(true);
    try { setDraft(characterFromPdfFields(await readPdfFields(await f.arrayBuffer()))); setError(''); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  if (draft) return <Review snap={snap} draft={draft} setDraft={setDraft} onBack={() => setDraft(null)} onClose={onClose} onDone={onDone} />;

  return (
    <Modal title="Import a character" onClose={onClose}>
      <div className="row seg-inline">
        <Btn small active={source === 'json'} onClick={() => setSource('json')}>From D&D Beyond</Btn>
        <Btn small active={source === 'pdf'} onClick={() => setSource('pdf')}>From a PDF sheet</Btn>
      </div>
      {source === 'json' ? (
        <>
          <ol className="steps">
            <li>In D&D Beyond, open the character, choose <b>Manage → Character Settings</b> and set privacy to <b>Public</b>.</li>
            <li>Paste the character's link here:
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.dndbeyond.com/characters/12345678" />
            </li>
            <li>{id
              ? <>Open <a href={ddbJsonUrl(id)} target="_blank" rel="noreferrer">the character data for #{id}</a> in a new tab, select everything on that page and copy it.</>
              : <>Open the character data link that appears here, select everything on that page and copy it.</>}
            </li>
            <li>Paste it below, or upload a saved .json file.</li>
          </ol>
          <textarea rows={6} value={pasted} placeholder='{"id": 12345678, "success": true, "data": { … } }' onChange={(e) => setPasted(e.target.value)} className="mono-area" />
          <div className="row wrap">
            <Btn kind="primary" disabled={!pasted.trim()} onClick={() => parseText(pasted)}>Read character</Btn>
            <Btn onClick={async () => { const f = await pickFile('.json,application/json,text/plain'); if (f) parseText(await f.text()); }}>Upload .json</Btn>
          </div>
          <p className="small muted">The app never contacts D&D Beyond. You copy the data yourself, so nothing breaks if their site changes, though the format might.</p>
        </>
      ) : (
        <>
          <p>Upload a fillable character sheet PDF. In D&D Beyond, use <b>Manage → Export to PDF</b>. The official blank sheets filled in by hand also work.</p>
          <Btn kind="primary" disabled={busy} onClick={parsePdf}>{busy ? 'Reading…' : 'Choose PDF…'}</Btn>
        </>
      )}
      {error && <p className="error-box">{error}</p>}
    </Modal>
  );
}

function Review({ snap, draft, setDraft, onBack, onClose, onDone }: { snap: Snapshot; draft: ImportedCharacter; setDraft: (d: ImportedCharacter) => void; onBack: () => void; onClose: () => void; onDone: (id: string) => void }) {
  const notify = useApp((s) => s.notify);
  const match = useMemo(() => snap.characters.find((c) => (draft.ddbId && c.ddbId === draft.ddbId) || c.name.trim().toLowerCase() === draft.name.trim().toLowerCase()), [snap.characters, draft.ddbId, draft.name]);
  const [target, setTarget] = useState(match?.id ?? '');
  const [createItems, setCreateItems] = useState(true);
  const [replaceSpells, setReplaceSpells] = useState(true);
  const [busy, setBusy] = useState(false);
  const u = (c: Partial<ImportedCharacter>) => setDraft({ ...draft, ...c });
  const magic = draft.items.filter((i) => i.magic).length;

  const go = async () => {
    setBusy(true);
    try {
      const id = await applyImport(snap.campaigns[0].id, draft, target || null, { createItems, replaceSpells });
      notify(target ? `${draft.name} updated` : `${draft.name} added to the party`);
      onDone(id);
    } catch (e) { notify((e as Error).message); setBusy(false); }
  };

  return (
    <Modal title={`Check ${draft.name}`} onClose={onClose} wide>
      <p className="small muted">Read from {draft.source === 'pdf' ? 'a PDF sheet' : 'D&D Beyond'}. Fix anything that looks off before importing.</p>
      {draft.warnings.length > 0 && <ul className="warn-list">{draft.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className="grid">
        <Field label="Name"><input value={draft.name} onChange={(e) => u({ name: e.target.value })} /></Field>
        <Field label="Player"><input value={draft.player} onChange={(e) => u({ player: e.target.value })} /></Field>
        <Field label="Race / species"><input value={draft.race} onChange={(e) => u({ race: e.target.value })} /></Field>
        <Field label="Class"><input value={draft.className} onChange={(e) => u({ className: e.target.value })} /></Field>
        <Field label="Level"><NumInput value={draft.level} min={1} max={20} onSave={(level) => u({ level })} /></Field>
        <Field label="AC"><NumInput value={draft.ac} onSave={(ac) => u({ ac })} /></Field>
        <Field label="Max HP"><NumInput value={draft.maxHp} onSave={(maxHp) => u({ maxHp, hp: Math.min(draft.hp, maxHp) })} /></Field>
        <Field label="Current HP"><NumInput value={draft.hp} onSave={(hp) => u({ hp })} /></Field>
        <Field label="Speed (ft)"><NumInput value={draft.speed} onSave={(speed) => u({ speed })} /></Field>
        <Field label="Initiative bonus"><NumInput value={draft.initiativeBonus} onSave={(initiativeBonus) => u({ initiativeBonus })} /></Field>
        <Field label="Passive Perception"><NumInput value={draft.passivePerception} onSave={(passivePerception) => u({ passivePerception })} /></Field>
      </div>
      <div className="abil-edit">
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((k) => (
          <Field key={k} label={`${k.toUpperCase()} ${fmtMod(abilityMod(draft.abilities[k]))}`}>
            <NumInput value={draft.abilities[k]} onSave={(v) => u({ abilities: { ...draft.abilities, [k]: v } })} />
          </Field>
        ))}
      </div>
      {draft.spells.length > 0 && <p className="small"><b>Spells ({draft.spells.length}):</b> <span className="muted">{draft.spells.join(', ')}</span></p>}
      {draft.items.length > 0 && <p className="small"><b>Items ({draft.items.length}, {magic} magic):</b> <span className="muted">{draft.items.map((i) => i.name + (i.attuned ? ' (attuned)' : '')).join(', ')}</span></p>}
      <div className="card import-target">
        <Field label="Import as">
          <Select value={target} onChange={setTarget} options={[{ value: '', label: 'A new PC' }, ...snap.characters.map((c) => ({ value: c.id, label: `Update ${c.name}` }))]} />
        </Field>
        {match && target === match.id && <p className="small muted">{match.name} looks like the same character, so this will update them and their tokens.</p>}
        <div className="row wrap">
          <Toggle label={`Add ${draft.items.length} items to their inventory`} value={createItems} onChange={setCreateItems} />
          {target && <Toggle label="Replace their spell list" value={replaceSpells} onChange={setReplaceSpells} />}
        </div>
      </div>
      <div className="row wrap">
        <Btn onClick={onBack}>Back</Btn>
        <Btn kind="primary" disabled={busy || !draft.name.trim()} onClick={go}>{target ? `Update ${draft.name}` : `Add ${draft.name}`}</Btn>
      </div>
    </Modal>
  );
}
