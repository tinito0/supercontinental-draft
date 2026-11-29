import React, { useState } from 'react';
import { GitMerge } from 'lucide-react';
import { BaseModal } from '../ui/BaseModal.jsx';
import { Button, ErrorText } from './PesUi.jsx';
import { PesConflictError } from '../../pes/conflicts.js';
import { describe, fmt } from './opDescribe.js';
import { fieldLabel, formatValue } from './players/playerLabels.js';

/** «Lamine Yamal · Edad» for a player field, the raw description for anything else. */
function conflictTitle(op, ws) {
  const id = op.target?.playerId;
  if (id == null || !op.type.includes('player')) return describe(op);
  const table = ws?.bin?.tables.player;
  const name = table?.has(id) ? table.get(id, 'name') : ws?.edit?.players.has(id) ? ws.edit.readPlayer(id).name : `Jugador ${id}`;
  return `${name} · ${fieldLabel(op.field, null, op.type.startsWith('edit.'))}`;
}

const valueOf = op => (op.type === 'bin.player.set' ? formatValue(op.field, op.value) : fmt(op.value));
const whoSaved = (op, uid) => (op.actorUid === uid ? 'Vos, desde otro navegador,' : op.actorLabel || 'Otra persona');

/**
 * Save button logic with the conflict question: when someone saved a field this browser also changed, asks per
 * edit whether to keep this browser's value or theirs, then saves.
 * @returns {{ save: () => Promise<void>, dialog: React.ReactNode }}
 */
export function useConflictSave(pes) {
  const [conflicts, setConflicts] = useState(null);
  const [choices, setChoices] = useState({});
  const [error, setError] = useState(null);

  const save = async () => {
    try {
      await pes.saveDrafts();
    } catch (e) {
      if (!(e instanceof PesConflictError)) throw e;
      setChoices(Object.fromEntries(e.conflicts.map(c => [c.key, 'mine'])));
      setError(null);
      setConflicts(e.conflicts);
    }
  };

  // One row per edit: a Player.bin change and its EDIT twin are decided together.
  const rows = [];
  for (const c of conflicts || []) {
    const row = rows.find(r => r.group === c.group);
    if (row) row.keys.push(c.key); else rows.push({ group: c.group, keys: [c.key], first: c });
  }
  const choose = (row, value) => setChoices(prev => ({ ...prev, ...Object.fromEntries(row.keys.map(k => [k, value])) }));
  const confirm = async () => {
    setError(null);
    try { await pes.saveDrafts(choices); setConflicts(null); } catch (e) { setError(e); }
  };

  const dialog = conflicts && (
    <BaseModal isOpen onClose={() => setConflicts(null)} icon={GitMerge} size="lg"
      title="Cambios cruzados"
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => setConflicts(null)}>Cancelar</Button>
          <Button variant="primary" disabled={Boolean(pes.busy)} onClick={confirm}>Guardar</Button>
        </div>
      )}>
      <p className="text-sm text-ink-2 mb-3">Otra persona guardó estos campos después de que los cambiaste. Elegí qué valor queda en cada uno.</p>
      <ErrorText error={error} className="mb-3" />
      <ul className="space-y-3">
        {rows.map(row => {
          const { mine, theirs } = row.first;
          const value = choices[row.first.key];
          return (
            <li key={row.group} className="rounded-xl border border-line/[0.1] bg-raised p-3">
              <p className="text-sm font-semibold text-ink">{conflictTitle(mine, pes.ws)}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`Valor de ${conflictTitle(mine, pes.ws)}`}>
                {[['mine', 'Tu valor', valueOf(mine)], ['theirs', `${whoSaved(theirs, pes.actor?.uid)} guardó`, valueOf(theirs)]].map(([id, label, shown]) => (
                  <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => choose(row, id)}
                    className={`min-h-11 rounded-lg border px-3 py-2 text-left transition-[background-color,border-color] duration-fast
                      ${value === id ? 'bg-accent/15 border-accent/50' : 'bg-surface border-line/[0.14] hover:border-line/30'}`}>
                    <span className="block text-xs text-ink-2">{label}</span>
                    <span className="block text-sm font-semibold text-ink break-all">{shown}</span>
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </BaseModal>
  );

  return { save, dialog };
}
