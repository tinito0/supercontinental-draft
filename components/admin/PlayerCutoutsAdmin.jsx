import React, { useEffect, useMemo, useState } from 'react';
import { ImagePlus, Search, Trash2, UserRound } from 'lucide-react';
import { Field } from '../ui/Field.jsx';
import { Alert } from '../ui/Alert.jsx';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { confirmAction } from '../ui/ConfirmDialog.jsx';
import { loadMarketCatalog } from '../../hooks/useLeagueData.js';
import { prepareCutout } from '../../utils/cutoutImage.js';
import { uploadPlayerCutout } from '../../services/leagueMediaService.js';
import { listenPlayerCutouts, removePlayerCutout, savePlayerCutout } from '../../services/playerCutoutsService.js';
import { getPosColorClass } from '../../utils/helpers.js';

/* Administración → Web pública → Fotos de fichajes: a cut-out photo per player, used big on the signing images of
   /mercado. A JPG or a photo with background gets it removed in the browser (utils/cutoutImage.js). Admin only. */

// Light and dark squares, so the admin sees what is transparent.
const CHECKER = {
  backgroundColor: '#1b2234',
  backgroundImage: 'conic-gradient(#273049 25%, transparent 0 50%, #273049 0 75%, transparent 0)',
  backgroundSize: '20px 20px',
};
const MAX_RESULTS = 8;

const normalize = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function PlayerSearch({ catalog, onPick }) {
  const [term, setTerm] = useState('');
  const results = useMemo(() => {
    const query = normalize(term.trim());
    if (!catalog || query.length < 2) return [];
    const found = [];
    for (const [id, row] of Object.entries(catalog)) {
      if (id === query || normalize(row[3]).includes(query)) found.push({ id, name: row[3], ovr: row[2], pos: row[4] });
    }
    return found.sort((a, b) => (b.ovr || 0) - (a.ovr || 0)).slice(0, MAX_RESULTS);
  }, [catalog, term]);

  return (
    <div className="space-y-2">
      <Field label="Jugador" help="Nombre o ID del juego.">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <input className="input pl-9" value={term} onChange={e => setTerm(e.target.value)} placeholder={catalog ? 'Ej.: Bellingham' : 'Cargando jugadores…'}
            disabled={!catalog} autoComplete="off" />
        </div>
      </Field>
      {results.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
          {results.map(player => (
            <li key={player.id}>
              <button type="button" onClick={() => { onPick(player); setTerm(''); }}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left hover:bg-raised focus-visible:bg-raised">
                <img src={`/fotos_jugadores/${player.id}.webp`} alt="" width="32" height="32" loading="lazy" className="h-8 w-8 rounded-full bg-raised object-cover" />
                <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${getPosColorClass(player.pos)}`}>{player.pos}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{player.name}</span>
                <span className="text-xs text-ink-3 num">{player.ovr} · ID {player.id}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function progressLabel(progress) {
  if (!progress) return 'Preparando la foto…';
  if (progress.step === 'model') return `Bajando el recortador (solo la primera vez)… ${Math.round(progress.progress || 0)}%`;
  return 'Sacando el fondo…';
}

function CutoutEditor({ player, current, onDone, showStatusMessage }) {
  const [draft, setDraft] = useState(null); // { blob, url, removedBackground }
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => () => { if (draft?.url) URL.revokeObjectURL(draft.url); }, [draft]);

  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('La foto tiene que ser PNG, JPG o WEBP.'); return; }
    setError('');
    setBusy('prepare');
    setProgress(null);
    try {
      const result = await prepareCutout(file, { onProgress: setProgress });
      setDraft({ ...result, url: URL.createObjectURL(result.blob) });
    } catch (err) {
      console.error('[PlayerCutoutsAdmin] prepare', err);
      setError(err?.message?.startsWith('No quedó') ? err.message : 'No se pudo sacar el fondo. Probá con otra foto o con un PNG ya recortado.');
    }
    setBusy('');
  };

  const save = async () => {
    setBusy('save');
    try {
      const ext = draft.blob.type === 'image/webp' ? 'webp' : 'png';
      const url = await uploadPlayerCutout(player.id, new File([draft.blob], `${player.id}.${ext}`, { type: draft.blob.type }));
      await savePlayerCutout(player.id, { url, name: player.name });
      showStatusMessage('success', `Foto de ${player.name} guardada: ya sale en sus imágenes de fichaje.`);
      onDone();
    } catch (err) {
      console.error('[PlayerCutoutsAdmin] save', err);
      setError(err?.message || 'No se pudo guardar la foto.');
    }
    setBusy('');
  };

  const shown = draft?.url || current?.url;
  return (
    <div className="space-y-4 rounded-xl border border-line p-4">
      <div className="flex items-center gap-3">
        <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${getPosColorClass(player.pos)}`}>{player.pos}</span>
        <h3 className="min-w-0 flex-1 truncate font-display text-lg font-bold text-ink">{player.name}</h3>
        <Button variant="ghost" className="min-h-11" onClick={onDone} disabled={Boolean(busy)}>Cerrar</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-lg" style={CHECKER}>
          {shown
            ? <img src={shown} alt={`Foto recortada de ${player.name}`} className="h-full w-full object-contain object-bottom" />
            : <UserRound className="h-12 w-12 text-ink-3" aria-hidden="true" />}
        </div>
        <div className="space-y-3">
          <p className="text-sm text-ink-2">
            Subí un PNG ya recortado o cualquier foto (también JPG): si tiene fondo, se lo saca el navegador. Se ve mejor de cintura para arriba o de cuerpo entero, con buena resolución.
          </p>
          <label className={`btn ${draft ? 'btn-secondary' : 'btn-primary'} min-h-11 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <ImagePlus className="h-4 w-4" aria-hidden="true" />{draft || current ? 'Elegir otra foto' : 'Elegir foto'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} disabled={Boolean(busy)} />
          </label>
          {busy === 'prepare' && <p className="text-sm text-ink-2" role="status">{progressLabel(progress)}</p>}
          {error && <Alert tone="error">{error}</Alert>}
          {draft?.removedBackground && (
            <Alert tone="info">Se le sacó el fondo. Mirá los bordes (pelo, manos): si quedó mal, subí un PNG ya recortado.</Alert>
          )}
          {draft && (
            <Button variant="primary" className="min-h-11" onClick={save} loading={busy === 'save'} disabled={Boolean(busy)}>Guardar foto</Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function PlayerCutoutsAdmin({ showStatusMessage }) {
  const [catalog, setCatalog] = useState(null);
  const [cutouts, setCutouts] = useState({});
  const [loadError, setLoadError] = useState('');
  const [player, setPlayer] = useState(null);

  useEffect(() => {
    let alive = true;
    loadMarketCatalog().then(data => { if (alive) setCatalog(data); }).catch(() => { if (alive) setLoadError('No se pudo cargar la lista de jugadores.'); });
    const stop = listenPlayerCutouts(setCutouts, () => setLoadError('No se pudieron leer las fotos guardadas.'));
    return () => { alive = false; stop(); };
  }, []);

  const saved = useMemo(() => Object.entries(cutouts)
    .map(([id, entry]) => ({ id, ...entry }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)), [cutouts]);

  const remove = async (entry) => {
    const ok = await confirmAction({ title: `¿Quitar la foto de ${entry.name || entry.id}?`, message: 'Sus imágenes de fichaje vuelven a usar la cara del mercado.', confirmLabel: 'Quitar' });
    if (!ok) return;
    try {
      await removePlayerCutout(entry.id);
      showStatusMessage('success', 'Foto quitada.');
    } catch (err) {
      console.error('[PlayerCutoutsAdmin] remove', err);
      showStatusMessage('error', 'No se pudo quitar la foto.');
    }
  };

  const pickById = (id) => {
    const row = catalog?.[id];
    setPlayer({ id, name: row?.[3] || cutouts[id]?.name || id, ovr: row?.[2], pos: row?.[4] });
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-2">
        La foto de un jugador sale grande en sus imágenes de fichaje (Mercado de pases). Sin foto, la imagen usa su cara del mercado.
      </p>
      {loadError && <Alert tone="error">{loadError}</Alert>}
      {player
        ? <CutoutEditor key={player.id} player={player} current={cutouts[player.id]} onDone={() => setPlayer(null)} showStatusMessage={showStatusMessage} />
        : <PlayerSearch catalog={catalog} onPick={setPlayer} />}
      <section aria-labelledby="cutouts-saved" className="space-y-3">
        <h3 id="cutouts-saved" className="text-sm font-semibold text-ink">Con foto ({saved.length})</h3>
        {saved.length === 0 ? (
          <EmptyState icon={UserRound} title="Todavía no hay fotos" description="Buscá un jugador arriba y subile una." />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {saved.map(entry => (
              <li key={entry.id} className="overflow-hidden rounded-lg border border-line">
                <button type="button" onClick={() => pickById(entry.id)} className="block w-full text-left" aria-label={`Cambiar la foto de ${entry.name || entry.id}`}>
                  <div className="aspect-[3/4]" style={CHECKER}>
                    <img src={entry.url} alt="" loading="lazy" className="h-full w-full object-contain object-bottom" />
                  </div>
                  <p className="truncate px-2 pt-2 text-sm font-semibold text-ink">{entry.name || entry.id}</p>
                </button>
                <Button variant="ghost" className="min-h-11 w-full justify-start text-danger-soft" onClick={() => remove(entry)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />Quitar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default PlayerCutoutsAdmin;
