import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, ImageDown, Share2, TrendingUp } from 'lucide-react';
import { Reveal } from '../../components/landing/Reveal.jsx';
import { SectionHeading } from '../../components/landing/SiteChrome.jsx';
import { LEAGUE_NAME } from '../../components/landing/leagueLinks.js';
import { BaseModal } from '../../components/ui/BaseModal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Tabs, tabPanelProps } from '../../components/ui/Tabs.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useLeagueTeams, useStarSignings } from '../../hooks/useLeagueData.js';
import { STAR_SIGNING_MIN_PRICE, isNewSigning, recordSigning } from '../../utils/starSignings.js';
import { SIGNING_IMAGE_SIZES, renderSigningImage, signingImageName } from '../../utils/signingImage.js';
import { formatPriceShort, getPosColorClass, getStatAndOvrColorClass } from '../../utils/helpers.js';
import { playerPlaceholder } from '../../utils/playerPlaceholder.js';
import { teamCrestHdUrl, teamCrestUrl } from '../../utils/teamCrest.js';
import { getPlayerCutoutUrl } from '../../services/playerCutoutsService.js';

/* /mercado: los fichajes estrella del mercado de pases (utils/starSignings.js), del más nuevo al más viejo, con el
   récord arriba. Cada uno arma su imagen para redes en el momento (utils/signingImage.js). */

const DAY_MS = 24 * 60 * 60 * 1000;

function when(at, now = Date.now()) {
  if (!at) return '';
  const date = new Date(at);
  const time = date.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  if (at >= startOfToday) return `Hoy ${time}`;
  if (at >= startOfToday - DAY_MS) return `Ayer ${time}`;
  return date.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
}

function Crest({ team, name }) {
  return (
    <img src={teamCrestUrl(team)} alt="" width="24" height="24" loading="lazy" title={name}
      className="h-6 w-6 shrink-0 object-contain" />
  );
}

/** «Club A → Club B», or «Mercado → Club B» for a signing of a free player. */
function Route({ signing, teamsById }) {
  return (
    <p className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
      {signing.fromTeamId ? (
        <span className="inline-flex min-w-0 items-center gap-1.5"><Crest team={teamsById[signing.fromTeamId]} name={signing.fromTeamName} /><span className="truncate">{signing.fromTeamName}</span></span>
      ) : <span>Mercado</span>}
      <ArrowRight className="h-4 w-4 shrink-0 text-accent-soft" aria-label="a" />
      <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-ink"><Crest team={teamsById[signing.teamId]} name={signing.teamName} /><span className="truncate">{signing.teamName}</span></span>
    </p>
  );
}

function Photo({ signing, featured }) {
  return (
    // self-start: in a flex row the wrapper would stretch to the card's height and take the rating badge with it.
    <div className="relative shrink-0 self-start">
      <img src={`/fotos_jugadores/${signing.playerId}.webp`} alt="" width="128" height="128" loading="lazy" decoding="async"
        // The league ring of the social image: crest blue around the photo.
        className={`rounded-full border-4 border-accent bg-raised object-cover object-top ${featured ? 'h-20 w-20 sm:h-32 sm:w-32' : 'h-20 w-20'}`}
        onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = playerPlaceholder(signing.name?.[0] || '?'); }} />
      {signing.ovr ? (
        <span className={`absolute -bottom-1 -right-1 grid h-8 min-w-9 place-items-center rounded-full border-2 border-canvas px-1.5 font-display text-lg font-bold num ${getStatAndOvrColorClass(signing.ovr)}`}>
          <span className="sr-only">Media </span>{signing.ovr}
        </span>
      ) : null}
    </div>
  );
}

export function SigningCard({ signing, teamsById, onImage, featured = false, now }) {
  const fresh = isNewSigning(signing, now);
  return (
    <article className={`flex gap-4 rounded-2xl border bg-surface p-4 ${featured ? 'border-accent/50 sm:p-6' : 'border-line/[0.12]'}`}>
      <Photo signing={signing} featured={featured} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {featured && <span className="eyebrow text-accent-soft">Récord del mercado</span>}
          {fresh && <span className="rounded-md bg-accent/15 px-1.5 py-0.5 font-semibold text-accent-soft">Nuevo</span>}
          <span className="text-ink-3">{when(signing.at, now)}</span>
        </div>
        <h3 className="mt-1 flex min-w-0 items-start gap-2">
          {signing.pos && <span className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 font-display text-sm font-bold leading-tight ${getPosColorClass(signing.pos)}`}>{signing.pos}</span>}
          <Link to={`/jugadores/${signing.playerId}`} className={`min-w-0 font-display font-bold uppercase leading-tight text-ink [overflow-wrap:anywhere] hover:text-accent-soft ${featured ? 'text-2xl sm:text-3xl' : 'text-xl'}`}>
            {signing.name}
          </Link>
        </h3>
        {/* The record's price sits on the league's blue plate, as on its image; the rest keep the plain figure. */}
        <p className={`font-display font-bold leading-none num ${featured ? 'mt-3 inline-block rounded-lg bg-accent px-3 py-1.5 text-4xl text-white sm:text-5xl' : 'mt-1 text-3xl text-accent-soft'}`}>{formatPriceShort(signing.price)}</p>
        <Route signing={signing} teamsById={teamsById} />
      </div>
      <div className="shrink-0 self-start">
        <Button size="sm" variant="ghost" className="min-h-11" onClick={() => onImage(signing)} aria-label={`Imagen para redes de ${signing.name}`}>
          <ImageDown className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Imagen</span>
        </Button>
      </div>
    </article>
  );
}

/** Preview of the social image, post or story, with download and (on phones) the share sheet. */
export function SigningImageDialog({ signing, teamsById, onClose }) {
  const [size, setSize] = useState('post');
  const [image, setImage] = useState({ size: null, blob: null, url: null, error: null });
  // The player's cut-out photo (Administración → Web pública → Fotos de fichajes); undefined while it is looked up.
  const [cutout, setCutout] = useState(undefined);

  useEffect(() => {
    let alive = true;
    setCutout(undefined);
    getPlayerCutoutUrl(signing.playerId).then(url => { if (alive) setCutout(url); }).catch(() => { if (alive) setCutout(null); });
    return () => { alive = false; };
  }, [signing.playerId]);

  useEffect(() => {
    if (cutout === undefined) return undefined;
    let alive = true;
    let url = null;
    setImage({ size, blob: null, url: null, error: null });
    // The HD crests are only for this image; the page keeps the small ones.
    const from = signing.fromTeamId ? teamCrestHdUrl(teamsById[signing.fromTeamId]) : null;
    renderSigningImage(signing, { size, toCrest: teamCrestHdUrl(teamsById[signing.teamId]), fromCrest: from, cutout, leagueName: LEAGUE_NAME })
      .then((blob) => { url = URL.createObjectURL(blob); if (alive) setImage({ size, blob, url, error: null }); })
      .catch((error) => { if (alive) setImage({ size, blob: null, url: null, error }); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [signing, size, teamsById, cutout]);

  const fileName = signingImageName(signing, size);
  const file = image.blob ? new File([image.blob], fileName, { type: 'image/png' }) : null;
  const canShare = Boolean(file && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] }));
  const share = () => navigator.share({ files: [file], title: `${signing.name} · ${formatPriceShort(signing.price)}` }).catch(() => {});
  const { width, height } = SIGNING_IMAGE_SIZES[size];

  return (
    <BaseModal isOpen onClose={onClose} icon={TrendingUp} size="md" title={signing.name} subtitle="Imagen para redes"
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          {canShare && <Button className="min-h-11" onClick={share}><Share2 className="h-4 w-4" aria-hidden="true" />Compartir</Button>}
          {image.url && image.size === size ? (
            <a className="btn btn-primary min-h-11" href={image.url} download={fileName}>
              <Download className="h-4 w-4" aria-hidden="true" />Descargar
            </a>
          ) : (
            <Button variant="primary" className="min-h-11" loading={!image.error} disabled={Boolean(image.error)}>Preparando…</Button>
          )}
        </div>
      )}>
      <Tabs tabs={Object.entries(SIGNING_IMAGE_SIZES).map(([id, s]) => ({ id, label: s.label }))} value={size} onChange={setSize}
        label="Formato de la imagen" idPrefix="signing-image" />
      <div {...tabPanelProps('signing-image', size)} className="mt-4 grid place-items-center">
        {image.error && <Alert tone="danger" title="No se pudo armar la imagen">Probá de nuevo o con otro formato.</Alert>}
        {!image.error && (
          <div className="w-full max-w-xs rounded-xl bg-raised" style={{ aspectRatio: `${width} / ${height}` }}>
            {image.url && image.size === size && <img src={image.url} alt={`Imagen de ${signing.name}`} className="h-full w-full rounded-xl animate-in fade-in" />}
          </div>
        )}
      </div>
    </BaseModal>
  );
}

export default function LeagueMarketScreen() {
  useDocumentTitle('Mercado de pases');
  const { signings, loading, error } = useStarSignings();
  const { teamsById } = useLeagueTeams();
  const [imageFor, setImageFor] = useState(null);
  const now = Date.now();
  const record = useMemo(() => recordSigning(signings), [signings]);
  const rest = signings.filter(s => s !== record);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <Reveal>
        <SectionHeading as="h1" title="Mercado de pases">
          Los fichajes estrella: los que costaron {formatPriceShort(STAR_SIGNING_MIN_PRICE)} o más, apenas se cierran.
        </SectionHeading>
      </Reveal>

      {error && <Alert tone="danger" title="No se pudieron cargar los fichajes" className="mb-6">{error}</Alert>}
      {loading && (
        <div className="grid gap-4 md:grid-cols-2" aria-label="Cargando fichajes">
          {[0, 1, 2, 3].map(i => <div key={i} className="skeleton h-32 rounded-2xl" />)}
        </div>
      )}
      {!loading && !error && signings.length === 0 && (
        <EmptyState icon={TrendingUp} title="Todavía no hubo fichajes estrella"
          description={`Cuando un club pague ${formatPriceShort(STAR_SIGNING_MIN_PRICE)} o más por un jugador, aparece acá.`} />
      )}
      {record && (
        <Reveal>
          <SigningCard signing={record} teamsById={teamsById} onImage={setImageFor} featured now={now} />
        </Reveal>
      )}
      {rest.length > 0 && (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {rest.map(signing => (
            <li key={signing.id}><SigningCard signing={signing} teamsById={teamsById} onImage={setImageFor} now={now} /></li>
          ))}
        </ul>
      )}
      {imageFor && <SigningImageDialog signing={imageFor} teamsById={teamsById} onClose={() => setImageFor(null)} />}
    </section>
  );
}
