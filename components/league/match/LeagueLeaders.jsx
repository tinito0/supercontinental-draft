import React from 'react';
import { Link } from 'react-router-dom';
import { useMarketCatalog, useSeasonStats } from '../../../hooks/useSeasonStats.js';
import { LeaderTable } from '../season/SeasonStatsView.jsx';

/* Goleadores y asistidores de la temporada arriba de /partidos, con los datos del juego de los partidos oficiales
   (match_lines, la misma suma que /estadisticas). Sin partidos con datos no se muestra nada. */

const TOP = 3;

export function LeagueLeaders() {
  const { stats, loading, error } = useSeasonStats();
  const catalog = useMarketCatalog();
  if (loading || error || !stats.matches) return null;
  return (
    <div className="panel mb-8 p-4 sm:p-5">
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <LeaderTable players={stats.players} field="goals" title="Goleadores" catalog={catalog} limit={TOP} />
        <LeaderTable players={stats.players} field="assists" title="Asistencias" catalog={catalog} limit={TOP} />
      </div>
      <Link to="/estadisticas" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-accent-soft hover:text-ink">
        Ver todo en Estadísticas
      </Link>
    </div>
  );
}
