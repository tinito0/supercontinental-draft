import React, { useCallback, useMemo } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronRight, ListOrdered, Medal, Trophy } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Tabs, tabPanelProps } from '../../components/ui/Tabs.jsx';
import { Reveal } from '../../components/landing/Reveal.jsx';
import { SectionHeading } from '../../components/landing/SiteChrome.jsx';
import { makeClubLookup } from '../../components/league/match/FixtureRow.jsx';
import { StandingsTable } from '../../components/league/tournament/StandingsTable.jsx';
import { CupBracketView } from '../../components/tournament/CupBracketView.jsx';
import { useLeagueTeams } from '../../hooks/useLeagueData.js';
import { useLeagueFixtures } from '../../hooks/useLeagueFixtures.js';
import { projectLiveTable } from '../../utils/liveTable.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { CUP_IDS } from '../../utils/bracketModel.js';
import { DEFAULT_LOGO } from '../../utils/constants.js';
import { leagueStage } from '../../utils/leagueFixtures.js';

/* /torneo: la competición para el público. Tabla y las dos copas, con la pestaña en la URL (?tab=). Los goleadores
   están en /estadisticas, con los goles que registra el juego.
   Ya no reusa el gestor del admin (TournamentModal): solo las vistas de solo lectura. El fixture vive en /partidos. */

const TABS = [
  { id: 'tabla', label: 'Tabla', icon: ListOrdered },
  { id: 'oro', label: 'Copa de Oro', icon: Trophy },
  { id: 'plata', label: 'Copa de Plata', icon: Medal },
];
// Enlaces viejos (?tab=groups|bracket|repechaje, los de TournamentModal) siguen abriendo la pestaña correcta.
const LEGACY_TABS = { groups: 'tabla', matches: 'tabla', bracket: 'oro', repechaje: 'plata' };
// Las pestañas que pasaron a /estadisticas: la de estadísticas del juego y la de goleadores cargados a mano.
const MOVED_TO_STATS = ['estadisticas', 'goleadores', 'stats'];
const noop = () => {};

function TableSkeleton() {
  return <div className="space-y-2 rounded-2xl border border-line/10 bg-surface p-4" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-11" />)}</div>;
}

export default function LeagueTournamentScreen() {
  useDocumentTitle('Torneo');
  const [params, setParams] = useSearchParams();
  const requested = LEGACY_TABS[params.get('tab')] || params.get('tab');
  const tab = TABS.some(item => item.id === requested) ? requested : 'tabla';
  const { teams, teamsById } = useLeagueTeams();
  const { tournament, fixtures, loading, error } = useLeagueFixtures(teamsById);
  const clubOf = useMemo(() => makeClubLookup(teams), [teams]);
  const rows = useMemo(() => (tournament?.league || []).filter(row => row?.name && row.name !== 'Club...'), [tournament]);
  // Con partidos de liga en juego, la tabla suma el marcador de ahora (utils/liveTable.js); si no, la oficial.
  const liveRows = useMemo(() => projectLiveTable(rows, fixtures), [rows, fixtures]);
  const stage = useMemo(() => (tournament ? leagueStage(tournament) : null), [tournament]);

  const getTeamLogo = useCallback(name => clubOf(name)?.logoUrl || DEFAULT_LOGO, [clubOf]);

  // Cada pestaña es una entrada del historial: Atrás vuelve a la pestaña anterior.
  const setTab = next => setParams(next === 'tabla' ? {} : { tab: next });

  // Las estadísticas y los goleadores tienen página propia; los links viejos a esas pestañas siguen andando.
  if (MOVED_TO_STATS.includes(params.get('tab'))) return <Navigate to="/estadisticas" replace />;

  let content;
  if (error) content = <Alert tone="danger" title={error}>Recargá la página para intentar de nuevo.</Alert>;
  else if (loading) content = <TableSkeleton />;
  else if (!tournament) content = <EmptyState icon={Trophy} title="El torneo todavía no empezó" description="Acá vas a ver la tabla y las copas apenas arranque." />;
  else if (tab === 'tabla') {
    content = rows.length
      ? <StandingsTable rows={liveRows || rows} clubOf={clubOf} isLive={Boolean(liveRows)} />
      : <EmptyState icon={ListOrdered} title="La tabla todavía está vacía" description="Se completa sola con cada resultado cargado." />;
  } else {
    content = (
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <CupBracketView cupId={tab === 'oro' ? CUP_IDS.ORO : CUP_IDS.PLATA} localData={tournament} isEditing={false} getTeamLogo={getTeamLogo} updateGeneric={noop} showTitle={false} />
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      <Reveal>
        <SectionHeading as="h1" title="Torneo">
          {stage?.label ? `${[stage.label, stage.detail].filter(Boolean).join(' · ')}. ` : ''}La tabla oficial y las copas, actualizadas con cada resultado.
        </SectionHeading>
      </Reveal>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={TABS} value={tab} onChange={setTab} label="Secciones del torneo" idPrefix="torneo-tabs" wrap nav />
        <Link to="/partidos" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-soft hover:text-ink">
          <CalendarDays className="h-4 w-4" aria-hidden="true" /> Partidos y resultados <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <div {...tabPanelProps('torneo-tabs', tab)}>{content}</div>
    </section>
  );
}
