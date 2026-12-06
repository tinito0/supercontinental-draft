import React, { useMemo, useState } from 'react';
import { UserRound } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { confirmAction } from '../ui/ConfirmDialog.jsx';
import { getPosColorClass, getStatAndOvrColorClass } from '../../utils/helpers.js';
import { applyYouthDraft, nextTeamToPick } from '../../utils/youthDraft.js';
import { pickYouthDraft } from '../../services/marketService.js';
import { pickRehearsal } from '../../services/youthDraftService.js';

// Fixed empty values, so the memos don't recompute on every render while there is no draft.
const NO_ENTRIES = [];
const NO_PICKS = {};

function ProspectPhoto({ id, name }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="w-12 h-12 rounded-lg bg-raised text-ink-3 flex items-center justify-center shrink-0" aria-hidden="true">
        <UserRound className="w-6 h-6" />
      </span>
    );
  }
  return (
    <img src={`/fotos_jugadores/${id}.webp`} alt={`Foto de ${name}`} width={48} height={48} loading="lazy" decoding="async"
      onError={() => setFailed(true)} className="w-12 h-12 rounded-lg object-cover object-top bg-raised shrink-0" />
  );
}

/** The line that says what the manager (or, in the rehearsal, the admin) can do now. */
function turnLine({ draft, userId, myPick, teamName, test }) {
  if (test) {
    if (draft.turnTeamId) return <strong className="text-accent-soft font-semibold">Turno de {teamName(draft.turnTeamId)}: elegí por ese club.</strong>;
    return 'Abrí el próximo turno en Administración → Draft de promesas → Ensayo.';
  }
  if (myPick) return <>Tu promesa: <strong className="text-ink font-semibold">{myPick.name}</strong>.</>;
  if (draft.turnTeamId === userId) return <strong className="text-accent-soft font-semibold">Es tu turno: elegí una promesa.</strong>;
  if (draft.turnTeamId) return <>Elige <strong className="text-ink font-semibold">{teamName(draft.turnTeamId)}</strong>.</>;
  return 'Esperando que el administrador abra el próximo turno.';
}

/**
 * Draft de promesas in the marketplace: the published pool with the sheets the admin edited, who picked whom, and
 * «Elegir» only for the club whose turn is open. The prospects still available are listed only for that club and the
 * admins; everyone else sees the turn and the picks made. The pick runs on the server (market.js pickYouthDraft). Hidden when
 * there is no pool or every club of the order already picked.
 * With `test` it is the admins' rehearsal (config/youthDraftTest): the admin picks for the club whose turn is open,
 * the pick stays in that document, and the sheets shown are the rehearsal's.
 */
export function YouthDraftPanel({ draft, playerById, userId, allTeams, onSelectPlayer, showStatusMessage, test = false, isAdmin = false }) {
  const [pendingId, setPendingId] = useState(null);
  const pool = Array.isArray(draft?.pool) ? draft.pool : NO_ENTRIES;
  const picks = draft?.picks && typeof draft.picks === 'object' ? draft.picks : NO_PICKS;
  const pickedBy = useMemo(() => new Map(Object.entries(picks).map(([teamId, playerId]) => [String(playerId), teamId])), [picks]);
  const rows = useMemo(() => [...pool].sort((a, b) => (Number(b.ovr) || 0) - (Number(a.ovr) || 0)), [pool]);

  const order = Array.isArray(draft?.order) ? draft.order : [];
  const isFinished = order.length > 0 && !draft?.turnTeamId && nextTeamToPick(draft) === null;
  if (!pool.length || isFinished) return null;

  const teamName = teamId => allTeams?.[teamId]?.teamName || 'Otro club';
  const myPickId = !test && userId ? picks[userId] : undefined;
  const myPick = myPickId !== undefined ? pool.find(entry => String(entry.id) === String(myPickId)) : null;
  const canPick = test
    ? Boolean(draft.turnTeamId) && picks[draft.turnTeamId] === undefined
    : Boolean(userId) && draft.turnTeamId === userId && myPickId === undefined;
  // The prospects still available are shown only to the club choosing now (and the admins); the rest see who is
  // choosing and what was already chosen.
  const seesPool = test || isAdmin || canPick;
  const shownRows = seesPool ? rows : rows.filter(entry => pickedBy.has(String(entry.id)));
  const openSheet = (entry) => {
    const player = playerById?.get(String(entry.id));
    // The rehearsal's sheet, not the published one: the rehearsal may carry other edits.
    onSelectPlayer?.(player && test ? applyYouthDraft([player], draft)[0] : player || entry.id);
  };

  const handlePick = async (entry) => {
    const isConfirmed = await confirmAction({
      title: test ? `¿${teamName(draft.turnTeamId)} elige a ${entry.name}?` : `¿Elegir a ${entry.name}?`,
      message: test ? 'Es el ensayo: queda anotado, pero no ficha a nadie.' : 'Pasa a tu plantel sin costo. Las promesas no se venden ni se liberan.',
      player: { Id: entry.id, Name: entry.name, POS_NOMBRE: entry.position, OVR_CALCULADO: entry.ovr },
      confirmLabel: 'Elegir promesa',
      tone: 'primary',
    });
    if (!isConfirmed) return;
    setPendingId(entry.id);
    try {
      if (test) {
        await pickRehearsal({ teamId: draft.turnTeamId, playerId: entry.id });
        showStatusMessage?.('success', `Ensayo: ${teamName(draft.turnTeamId)} eligió a ${entry.name}.`);
      } else {
        await pickYouthDraft({ playerId: entry.id });
        showStatusMessage?.('success', `${entry.name} es tu promesa.`);
      }
    } catch (error) {
      showStatusMessage?.('error', error?.message || 'No se pudo elegir la promesa. Reintentá.');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <section aria-labelledby={test ? 'youth-draft-test-title' : 'youth-draft-title'}
      className={test ? 'mb-6 rounded-2xl border border-dashed border-warning/40 p-3 sm:p-4' : 'mb-6'}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={test ? 'youth-draft-test-title' : 'youth-draft-title'} className="section-title">
          {test ? 'Ensayo del draft de promesas' : 'Draft de promesas'}
          {test && <span className="ml-2 align-middle px-2 py-0.5 rounded-md text-2xs font-bold uppercase tracking-wide bg-warning/15 text-warning-soft">Solo admins</span>}
        </h2>
        <p className="text-xs text-ink-3"><span className="num">{Object.keys(picks).length}</span> de <span className="num">{order.length}</span> clubes eligieron</p>
      </div>
      <p className="mt-1 text-sm text-ink-2" role="status">{turnLine({ draft, userId, myPick, teamName, test })}</p>

      {!seesPool && (
        <p className="mt-1 text-xs text-ink-3">Las promesas disponibles las ve solo el club que está eligiendo.</p>
      )}
      {shownRows.length > 0 && (
      <ul className="mt-3 grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3 border-t border-line/[0.08]">
        {shownRows.map(entry => {
          const owner = pickedBy.get(String(entry.id));
          return (
            <li key={entry.id} className="flex items-center gap-3 py-2.5 border-b border-line/[0.08] min-w-0">
              <ProspectPhoto id={entry.id} name={entry.name} />
              <button type="button" onClick={() => openSheet(entry)}
                className="min-w-0 flex-1 text-left min-h-11 rounded-md focus-visible:ring-2 focus-visible:ring-accent-soft">
                <span className="flex items-center gap-2 min-w-0">
                  <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold shrink-0 ${getPosColorClass(entry.position)}`}>{entry.position}</span>
                  <span className="font-semibold text-ink truncate">{entry.name}</span>
                </span>
                <span className="block mt-0.5 text-xs text-ink-3">
                  <span className="num">{entry.age}</span> años · media original <span className="num">{entry.originalOvr}</span>
                  {owner && <> · {owner === userId && !test ? 'tu promesa' : teamName(owner)}</>}
                </span>
              </button>
              <span className={`min-w-10 h-10 px-1 rounded-lg flex items-center justify-center font-display num text-lg font-bold shrink-0 ${getStatAndOvrColorClass(entry.ovr)}`}
                title="Media con la ficha editada">{entry.ovr}</span>
              {canPick && !owner && (
                <Button variant="primary" size="sm" className="min-h-11 shrink-0" loading={pendingId === entry.id}
                  disabled={pendingId !== null} onClick={() => handlePick(entry)}>
                  Elegir
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      )}
    </section>
  );
}

export default YouthDraftPanel;
