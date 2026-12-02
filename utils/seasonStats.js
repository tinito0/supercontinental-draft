// Totales de temporada a partir de los documentos match_lines (supabase/functions/_shared/matchLines.js): jugadores
// por id del juego, clubes por equipo del draft y récords. Solo cuentan partidos terminados y, si hay lista oficial,
// los importados al torneo (utils/collectorImport.js importedMatchKeys). Puro; tests/seasonStats.test.js.

import { roleLabel } from './matchAnalysis.js';
import { getPosCategory } from './helpers.js';
import { decodeHeat } from '../supabase/functions/_shared/matchLines.js';

export const MIN_RATED_MATCHES = 2;
// Los porcentajes piden un mínimo, si no 1 gol en 1 tiro (100 %) le gana al goleador del torneo.
export const MIN_SHOTS_FOR_CONVERSION = 5;
export const MIN_PASSES_FOR_ACCURACY = 30;

/** Porcentaje entero, o null si no llega al mínimo. */
const percentage = (part, whole, minimum) => (whole >= minimum ? Math.round((part / whole) * 100) : null);
const FULL_MATCH_MINUTES = 90;
const HAT_TRICK = 3;
const FORM_LENGTH = 5;
// Campos de la línea que se suman tal cual.
const SUMMED = [
  'goals', 'ownGoals', 'assists', 'yellow', 'red', 'shots', 'shotsOnTarget', 'passes', 'passesCompleted',
  'tackles', 'tacklesWon', 'interceptions', 'clearances', 'dribblesCompleted', 'saves',
];

const round2 = n => Math.round(n * 100) / 100;
const clubKeyOf = team => team?.draftTeamId || `game-${team?.gameTeamId}`;
const SIDES = ['home', 'away'];

/**
 * Partidos subidos antes de cargar la asignación Draft → PES llegan sin equipo del draft. Si otro partido del mismo
 * equipo del juego sí lo trae (el último gana), se completa, así el club no queda partido en dos.
 */
function withKnownClubs(matches) {
  const known = new Map();
  for (const doc of matches) {
    for (const side of SIDES) {
      if (doc[side]?.draftTeamId) known.set(doc[side].gameTeamId, { draftTeamId: doc[side].draftTeamId, name: doc[side].name });
    }
  }
  const complete = team => (team?.draftTeamId || !known.has(team?.gameTeamId) ? team : { ...team, ...known.get(team.gameTeamId) });
  return matches.map(doc => ({ ...doc, home: complete(doc.home), away: complete(doc.away) }));
}

function countedMatches(docs, officialKeys) {
  return (docs || [])
    .filter(doc => doc?.status === 'finished' && Array.isArray(doc.players))
    .filter(doc => !officialKeys || officialKeys.has(doc.matchKey))
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
}

function emptyPlayer(line) {
  return {
    id: line.id, name: null, position: null, clubKey: null, clubName: null,
    apps: 0, starts: 0, minutes: 0, cleanSheets: 0, mvps: 0, rated: 0, ratingSum: 0, xg: 0, xgKnown: true,
    ...Object.fromEntries(SUMMED.map(field => [field, 0])),
  };
}

// El mejor del partido: la valoración más alta del juego; a igual valoración, más goles y después más asistencias.
const byPerformance = (a, b) => b.rating - a.rating || (b.goals || 0) - (a.goals || 0) || (b.assists || 0) - (a.assists || 0);

/** Id del jugador del partido (MVP), o null si el juego no valoró a nadie. */
export function matchMvp(doc) {
  const rated = (doc?.players || []).filter(line => typeof line.rating === 'number');
  return rated.length ? [...rated].sort(byPerformance)[0].id : null;
}

function addLine(total, line, doc, mvpId = null) {
  const own = doc[line.side];
  const conceded = doc[line.side === 'home' ? 'away' : 'home'].score;
  const keepsCleanSheet = line.position === 0 && conceded === 0 && (line.minutes ?? 0) >= FULL_MATCH_MINUTES;
  const hasRating = typeof line.rating === 'number';
  return {
    ...total,
    ...Object.fromEntries(SUMMED.map(field => [field, total[field] + (Number(line[field]) || 0)])),
    name: line.name ?? total.name,
    position: line.position ?? total.position,
    clubKey: clubKeyOf(own),
    clubName: own.name ?? total.clubName,
    apps: total.apps + 1,
    starts: total.starts + (line.started ? 1 : 0),
    minutes: total.minutes + (line.minutes ?? 0),
    cleanSheets: total.cleanSheets + (keepsCleanSheet ? 1 : 0),
    mvps: total.mvps + (line.id === mvpId ? 1 : 0),
    rated: total.rated + (hasRating ? 1 : 0),
    ratingSum: total.ratingSum + (hasRating ? line.rating : 0),
    xg: total.xg + (typeof line.xg === 'number' ? line.xg : 0),
    xgKnown: total.xgKnown && typeof line.xg === 'number',
  };
}

function finishPlayer({ ratingSum, xgKnown, ...total }) {
  return {
    ...total,
    rating: total.rated ? round2(ratingSum / total.rated) : null,
    // Un partido sin estimación deja el total sin sentido: mejor no mostrarlo que mostrarlo bajo.
    xg: xgKnown ? round2(total.xg) : null,
    // Efectividad: % de tiros que fueron gol. Pases efectivos %: % de pases completados.
    shotConversion: percentage(total.goals, total.shots, MIN_SHOTS_FOR_CONVERSION),
    passAccuracy: percentage(total.passesCompleted, total.passes, MIN_PASSES_FOR_ACCURACY),
    cards: total.yellow + total.red,
  };
}

function seasonPlayers(matches) {
  const totals = new Map();
  for (const doc of matches) {
    const mvpId = matchMvp(doc);
    for (const line of doc.players) {
      totals.set(line.id, addLine(totals.get(line.id) || emptyPlayer(line), line, doc, mvpId));
    }
  }
  return [...totals.values()].map(finishPlayer);
}

function resultFor(goalsFor, goalsAgainst) {
  if (goalsFor > goalsAgainst) return 'W';
  return goalsFor < goalsAgainst ? 'L' : 'D';
}

function seasonClubs(matches) {
  const clubs = new Map();
  for (const doc of matches) {
    for (const side of ['home', 'away']) {
      const own = doc[side];
      const other = doc[side === 'home' ? 'away' : 'home'];
      const key = clubKeyOf(own);
      const club = clubs.get(key) || { key, name: null, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, results: [] };
      const result = resultFor(own.score, other.score);
      clubs.set(key, {
        ...club,
        name: own.name ?? club.name,
        played: club.played + 1,
        won: club.won + (result === 'W' ? 1 : 0),
        drawn: club.drawn + (result === 'D' ? 1 : 0),
        lost: club.lost + (result === 'L' ? 1 : 0),
        goalsFor: club.goalsFor + own.score,
        goalsAgainst: club.goalsAgainst + other.score,
        results: [...club.results, { matchKey: doc.matchKey, result }],
      });
    }
  }
  return [...clubs.values()].map(({ results, ...club }) => {
    const newestFirst = [...results].reverse();
    return { ...club, form: newestFirst.slice(0, FORM_LENGTH).map(r => r.result), matchKeys: newestFirst.map(r => r.matchKey) };
  });
}

function seasonRecords(matches) {
  const biggestWin = matches.reduce((best, doc) => {
    const margin = Math.abs(doc.home.score - doc.away.score);
    return margin > 0 && (!best || margin > best.margin) ? { matchKey: doc.matchKey, margin, home: doc.home, away: doc.away } : best;
  }, null);
  const mostGoals = matches.reduce((best, doc) => {
    const goals = doc.home.score + doc.away.score;
    return goals > 0 && (!best || goals > best.goals) ? { matchKey: doc.matchKey, goals, home: doc.home, away: doc.away } : best;
  }, null);
  const hatTricks = matches.flatMap(doc => doc.players
    .filter(line => line.goals >= HAT_TRICK)
    .map(line => ({ matchKey: doc.matchKey, playerId: line.id, name: line.name, goals: line.goals })));
  return { biggestWin, mostGoals, hatTricks, fastestGoal: fastestGoal(matches), comebacks: comebacks(matches) };
}

/** The goal list, only when it adds up to the final score (older documents have none; a missed goal breaks it). */
function trustedGoals(doc) {
  if (!Array.isArray(doc.goals)) return null;
  const count = side => doc.goals.filter(goal => goal.side === side).length;
  return count('home') === doc.home.score && count('away') === doc.away.score ? doc.goals : null;
}

const goalSeconds = goal => goal.minute * 60 + goal.second;

function fastestGoal(matches) {
  return matches.reduce((best, doc) => {
    const first = (trustedGoals(doc) || []).find(goal => !goal.ownGoal && goal.playerId != null);
    if (!first || (best && goalSeconds(best) <= goalSeconds(first))) return best;
    const name = doc.players.find(line => line.id === first.playerId)?.name ?? null;
    return { matchKey: doc.matchKey, ...first, name, home: doc.home, away: doc.away };
  }, null);
}

/** Matches the winner won after being behind; `deficit` = the most goals it trailed by. Biggest first. */
function comebacks(matches) {
  return matches.flatMap(doc => {
    const goals = trustedGoals(doc);
    if (!goals || doc.home.score === doc.away.score) return [];
    const winner = doc.home.score > doc.away.score ? 'home' : 'away';
    let lead = 0;
    let deficit = 0;
    for (const goal of goals) {
      lead += goal.side === winner ? 1 : -1;
      deficit = Math.max(deficit, -lead);
    }
    return deficit > 0 ? [{ matchKey: doc.matchKey, deficit, winner, home: doc.home, away: doc.away }] : [];
  }).sort((a, b) => b.deficit - a.deficit);
}

// Equipo de la fecha: un 4-3-3 por línea de la posición registrada (código del juego → sigla → línea).
const ROUND_XI = { keeper: 1, defense: 4, midfield: 3, forward: 3 };

/**
 * Los mejores de una fecha por valoración del juego, en un 4-3-3. Sin valoración o sin posición registrada no entran.
 * @param {object[]} docs documentos match_lines
 * @param {string[]} matchKeys los partidos de la fecha
 * @returns {{ keeper, defense, midfield, forward }|null} null si la fecha no tiene partidos terminados
 */
export function teamOfTheRound(docs, matchKeys) {
  const matches = withKnownClubs(countedMatches(docs, new Set(matchKeys)));
  if (!matches.length) return null;
  const candidates = matches.flatMap(doc => doc.players
    .filter(line => typeof line.rating === 'number' && line.position != null)
    .map(line => ({ ...line, clubName: doc[line.side].name, matchKey: doc.matchKey, line: getPosCategory(roleLabel(line.position)) })));
  const best = byPerformance;
  return Object.fromEntries(Object.entries(ROUND_XI).map(([line, size]) => [
    line, candidates.filter(c => c.line === line).sort(best).slice(0, size),
  ]));
}

/**
 * @param {object[]} docs documentos match_lines
 * @param {{ officialKeys?: Set<string> }} [options] sin lista oficial cuenta todo partido terminado (pretemporada)
 */
export function buildSeasonStats(docs, { officialKeys } = {}) {
  const matches = withKnownClubs(countedMatches(docs, officialKeys));
  return {
    matches: matches.length,
    players: seasonPlayers(matches),
    clubs: seasonClubs(matches),
    records: seasonRecords(matches),
  };
}

/**
 * Partidos oficiales de un jugador, el más nuevo primero: su equipo, el rival, el resultado (W/D/L) y su línea.
 * @param {object[]} docs documentos match_lines
 * @param {number} playerId id del juego
 */
export function playerMatchLog(docs, playerId, { officialKeys } = {}) {
  return withKnownClubs(countedMatches(docs, officialKeys))
    .map(doc => ({ doc, line: doc.players.find(p => p.id === playerId) }))
    .filter(({ line }) => line)
    .map(({ doc, line }) => {
      const own = doc[line.side];
      const rival = doc[line.side === 'home' ? 'away' : 'home'];
      return { matchKey: doc.matchKey, startedAt: doc.startedAt, own, rival, shootout: doc.shootout, result: resultFor(own.score, rival.score), line };
    })
    .reverse();
}

/**
 * Mapa de calor de la temporada de un jugador: los mapas de cada partido (línea `heat`, 0–9 por celda comprimido,
 * supabase/functions/_shared/matchLines.js encodeHeat/decodeHeat) sumados con el peso de los minutos que jugó, escalados a 0–1.
 * Solo partidos con la misma grilla que el más nuevo. null si no tiene ninguno.
 * @returns {{ cols: number, rows: number, cells: number[], matches: number }|null}
 */
export function seasonHeat(docs, playerId, { officialKeys } = {}) {
  const maps = countedMatches(docs, officialKeys)
    .map(doc => {
      const line = doc.players.find(p => p.id === playerId);
      const grid = doc.heatGrid;
      return { grid, line, levels: grid && line ? decodeHeat(line.heat, grid.cols * grid.rows) : null };
    })
    .filter(({ levels }) => levels);
  if (!maps.length) return null;
  const { cols, rows } = maps[maps.length - 1].grid;
  const same = maps.filter(({ grid }) => grid.cols === cols && grid.rows === rows);
  const sums = new Array(cols * rows).fill(0);
  for (const { line, levels } of same) {
    const weight = line.minutes ?? FULL_MATCH_MINUTES;
    levels.forEach((level, i) => { sums[i] += level * weight; });
  }
  const max = Math.max(...sums);
  if (!(max > 0)) return null;
  return { cols, rows, cells: sums.map(value => value / max), matches: same.length };
}

/** Un partido visto desde un club: su lado, el rival y el resultado. */
function fromClubSide(doc, clubKey) {
  const side = clubKeyOf(doc.home) === clubKey ? 'home' : 'away';
  const own = doc[side];
  const rival = doc[side === 'home' ? 'away' : 'home'];
  return { matchKey: doc.matchKey, startedAt: doc.startedAt, side, own, rival, shootout: doc.shootout, result: resultFor(own.score, rival.score) };
}

/** Partidos oficiales de un club, el más nuevo primero. `clubKey` = id del equipo del draft. */
export function clubMatchLog(docs, clubKey, { officialKeys } = {}) {
  return withKnownClubs(countedMatches(docs, officialKeys))
    .filter(doc => clubKeyOf(doc.home) === clubKey || clubKeyOf(doc.away) === clubKey)
    .map(doc => fromClubSide(doc, clubKey))
    .reverse();
}

/** Cara a cara entre dos clubes, contado desde el primero: partidos, resultados, goles y la lista (nuevo primero). */
export function headToHead(docs, clubKey, rivalKey, { officialKeys } = {}) {
  const matches = clubMatchLog(docs, clubKey, { officialKeys }).filter(entry => clubKeyOf(entry.rival) === rivalKey);
  const count = result => matches.filter(entry => entry.result === result).length;
  return {
    played: matches.length,
    won: count('W'),
    drawn: count('D'),
    lost: count('L'),
    goalsFor: matches.reduce((sum, entry) => sum + entry.own.score, 0),
    goalsAgainst: matches.reduce((sum, entry) => sum + entry.rival.score, 0),
    matches,
  };
}

/**
 * Lo que la previa del overlay muestra de un cruce: la forma de cada club (últimos cinco, nuevo primero) y el cara a
 * cara contado desde el local. null si falta un club o ninguno jugó todavía un partido oficial.
 */
export function matchupFacts(docs, homeKey, awayKey, { officialKeys } = {}) {
  if (!homeKey || !awayKey) return null;
  const form = key => clubMatchLog(docs, key, { officialKeys }).slice(0, 5).map(entry => entry.result);
  const homeForm = form(homeKey);
  const awayForm = form(awayKey);
  if (!homeForm.length && !awayForm.length) return null;
  const { played, won, drawn, lost } = headToHead(docs, homeKey, awayKey, { officialKeys });
  return { homeForm, awayForm, h2h: { played, won, drawn, lost } };
}

/**
 * Tabla de líderes de un campo. El promedio de valoración pide MIN_RATED_MATCHES partidos valorados y los
 * porcentajes su mínimo (null debajo); el resto deja afuera los ceros. Empate: el que jugó menos minutos va arriba.
 */
export function seasonLeaders(players, field, { limit = 10 } = {}) {
  const eligible = field === 'rating'
    ? players.filter(p => p.rating != null && p.rated >= MIN_RATED_MATCHES)
    : players.filter(p => typeof p[field] === 'number' && p[field] > 0);
  return [...eligible].sort((a, b) => b[field] - a[field] || a.minutes - b.minutes).slice(0, limit);
}

// Números del equipo por partido (/equipos/:id?tab=estadisticas): sumas de las líneas de sus jugadores en cada
// partido, y la posesión del encabezado del equipo (match_lines home/away.possession; falta en partidos donde el
// juego no la contó, que no entran en ese promedio).
export const CLUB_STAT_ROWS = [
  { key: 'possession', label: 'Posesión', unit: '%', higherIsBetter: true },
  { key: 'goalsFor', label: 'Goles a favor', higherIsBetter: true },
  { key: 'goalsAgainst', label: 'Goles en contra', higherIsBetter: false },
  { key: 'shots', label: 'Tiros', higherIsBetter: true },
  { key: 'shotsOnTarget', label: 'Tiros al arco', higherIsBetter: true },
  { key: 'passes', label: 'Pases', higherIsBetter: true },
  { key: 'passAccuracy', label: 'Precisión de pase', unit: '%', higherIsBetter: true },
  { key: 'tacklesWon', label: 'Quites', higherIsBetter: true },
  { key: 'interceptions', label: 'Intercepciones', higherIsBetter: true },
  { key: 'saves', label: 'Atajadas', higherIsBetter: true },
];
const TEAM_SUMS = ['shots', 'shotsOnTarget', 'passes', 'passesCompleted', 'tacklesWon', 'interceptions', 'saves'];
const round1 = n => Math.round(n * 10) / 10;

/** Lo que hizo un lado en un partido: goles del marcador y las sumas de sus jugadores. */
function teamMatchLine(doc, side) {
  const other = side === 'home' ? 'away' : 'home';
  const lines = doc.players.filter(line => line.side === side);
  const sums = Object.fromEntries(TEAM_SUMS.map(field => [field, lines.reduce((sum, line) => sum + (Number(line[field]) || 0), 0)]));
  const possession = Number.isFinite(doc[side].possession) ? doc[side].possession : null;
  return { clubKey: clubKeyOf(doc[side]), goalsFor: doc[side].score, goalsAgainst: doc[other].score, possession, ...sums };
}

/** Promedio por partido de cada fila; la precisión de pase sale del total de pases, no del promedio de porcentajes. */
function averages(lines) {
  if (!lines.length) return null;
  const total = field => lines.reduce((sum, line) => sum + line[field], 0);
  const out = {};
  for (const { key } of CLUB_STAT_ROWS) {
    if (key === 'passAccuracy') {
      out[key] = total('passes') ? Math.round((total('passesCompleted') / total('passes')) * 100) : null;
    } else if (key === 'possession') {
      const known = lines.filter(line => line.possession != null);
      out[key] = known.length ? round1(known.reduce((sum, line) => sum + line.possession, 0) / known.length) : null;
    } else {
      out[key] = round1(total(key) / lines.length);
    }
  }
  return out;
}

/**
 * Los números de un club por partido contra el promedio de la liga, con su puesto entre los clubes (1 = el mejor;
 * en goles en contra, el que menos recibe).
 * @param {object[]} docs documentos match_lines
 * @param {string} clubKey id del club del draft
 * @returns {null | { matches: number, rows: { key, label, unit?, value, league, rank, of }[] }} null si no jugó
 */
export function clubTeamStats(docs, clubKey, { officialKeys } = {}) {
  const lines = withKnownClubs(countedMatches(docs, officialKeys)).flatMap(doc => SIDES.map(side => teamMatchLine(doc, side)));
  const byClub = new Map();
  for (const line of lines) byClub.set(line.clubKey, [...(byClub.get(line.clubKey) || []), line]);
  const own = byClub.get(clubKey);
  if (!own?.length) return null;
  const clubAverages = [...byClub.entries()].map(([key, clubLines]) => ({ key, avg: averages(clubLines) }));
  const mine = averages(own);
  const league = averages(lines);
  return {
    matches: own.length,
    rows: CLUB_STAT_ROWS.map(row => {
      const better = (a, b) => (row.higherIsBetter ? a > b : a < b);
      const value = mine[row.key];
      const ranked = clubAverages.filter(entry => entry.avg[row.key] != null);
      const rank = value == null ? null : 1 + ranked.filter(entry => better(entry.avg[row.key], value)).length;
      return { key: row.key, label: row.label, unit: row.unit, value, league: league[row.key], rank, of: ranked.length };
    }),
  };
}
