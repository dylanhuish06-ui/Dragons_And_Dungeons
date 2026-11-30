import { useMemo, useState } from 'react';
import { useSnapshot, useSrd } from '../shared/hooks';
import { Modal } from '../shared/ui';
import { fmtCr } from '../data/srd';
import type { CreatureTemplate, ItemTemplate, SpellTemplate } from '../data/types';

export type PickKind = 'monsters' | 'items' | 'spells';
type Pickable = { monsters: CreatureTemplate; items: ItemTemplate; spells: SpellTemplate };

/** All compendium entries of a kind: SRD plus this campaign's homebrew. */
export function useCompendium<K extends PickKind>(kind: K): Pickable[K][] | null {
  const srd = useSrd();
  const snap = useSnapshot();
  return useMemo(() => {
    if (!srd) return null;
    const home = snap ? (kind === 'monsters' ? snap.creatures : kind === 'items' ? snap.itemTemplates : snap.spells) : [];
    const base = kind === 'monsters' ? srd.monsters : kind === 'items' ? srd.items : srd.spells;
    return [...(home as Pickable[K][]), ...(base as Pickable[K][])];
  }, [srd, snap, kind]);
}

export function CompendiumPicker<K extends PickKind>(p: { kind: K; title: string; onPick: (x: Pickable[K]) => void; onClose: () => void; magicOnly?: boolean }) {
  const all = useCompendium(p.kind);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    if (!all) return [];
    const n = q.toLowerCase();
    return all.filter((x) => (!p.magicOnly || (x as ItemTemplate).magic) && x.name.toLowerCase().includes(n)).slice(0, 60);
  }, [all, q, p.magicOnly]);
  return (
    <Modal title={p.title} onClose={p.onClose}>
      <input autoFocus placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!all && <p className="muted">Loading compendium…</p>}
      <div className="pick-list">
        {list.map((x) => (
          <button key={x.id} onClick={() => p.onPick(x)}>
            <b>{x.name}</b>
            <span className="muted">
              {p.kind === 'monsters' && `CR ${fmtCr((x as CreatureTemplate).cr)} · ${(x as CreatureTemplate).size} ${(x as CreatureTemplate).type}`}
              {p.kind === 'items' && `${(x as ItemTemplate).rarity} · ${(x as ItemTemplate).category}`}
              {p.kind === 'spells' && `${(x as SpellTemplate).level ? 'Level ' + (x as SpellTemplate).level : 'Cantrip'} · ${(x as SpellTemplate).school}`}
              {x.source === 'Homebrew' && ' · homebrew'}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
