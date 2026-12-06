import React, { memo, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { X, Eye, DollarSign, Lock, Trash2, AlertTriangle, Handshake, Crown, Star } from 'lucide-react';
import { Radar } from 'react-chartjs-2';
import '../utils/chartSetup.js';
import { BaseModal } from './ui/BaseModal.jsx';
import { useModalDialog } from '../hooks/useModalDialog.js';
import {
  getPosColorClass,
  getStatAndOvrColorClass,
  getPosColor,
  formatPriceShort,
  getFlagUrl
} from '../utils/helpers.js';
import { STATS_JUGADOR_CAMPO, STATS_PORTERO, PLAYER_SKILLS_MAP, STAT_NAMES_MAP, COM_STYLE_KEYS } from '../utils/constants.js';
import { isFranchiseEligible, FRANCHISE_RULE_TEXT } from '../supabase/functions/_shared/franchise.js';
import { TransferProposalModal } from './TransferProposalModal.jsx';
import { playerPlaceholder } from '../utils/playerPlaceholder.js';
import { prefersReducedMotion } from '../utils/motion.js';

const POSITIONS_LAYOUT = [
  { pos: 'DC',  col: 2, row: 1 },
  { pos: 'EI',  col: 1, row: 2 },
  { pos: 'SD',  col: 2, row: 2 },
  { pos: 'ED',  col: 3, row: 2 },
  { pos: 'MO',  col: 2, row: 3 },
  { pos: 'MI',  col: 1, row: 4 },
  { pos: 'MC',  col: 2, row: 4 },
  { pos: 'MD',  col: 3, row: 4 },
  { pos: 'MCD', col: 2, row: 5 },
  { pos: 'LI',  col: 1, row: 6 },
  { pos: 'DFC', col: 2, row: 6 },
  { pos: 'LD',  col: 3, row: 6 },
  { pos: 'PT',  col: 2, row: 7 },
];

const PosicionHeatmap = memo(function PosicionHeatmap({ player }) {
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="text-sm font-semibold text-ink">Mapa de posiciones</h3>
        <span className="text-xs text-ink-3 font-medium">Aptitud en campo</span>
      </div>
      <div className="flex-grow bg-canvas rounded-xl p-3 flex items-center justify-center min-h-[220px] border border-line/15">
        {/* 3-column × 7-row soccer-pitch grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gridTemplateRows: 'repeat(7, 1fr)',
            gap: '5px',
            padding: '8px',
            width: '100%',
            maxWidth: '160px',
          }}
        >
          {POSITIONS_LAYOUT.map(({ pos, col, row }) => {
            const aptPropertyName = `Aptitude${pos}`;
            const aptValue = Number(player[aptPropertyName] || 0);
            const { bgColor, textColor } = getPosColor(aptValue);

            return (
              <div
                key={pos}
                style={{
                  gridColumn: col,
                  gridRow: row,
                  backgroundColor: bgColor,
                  color: textColor,
                }}
                className="w-8 h-8 flex items-center justify-center rounded text-xs font-bold shadow-xs mx-auto"
                title={`Aptitud ${pos}: ${aptValue || 'N/A'}`}
              >
                {pos}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

const RadarChart = memo(function RadarChart({ player, isGK }) {

  const { data, options } = useMemo(() => {
    // The game's hexagon (PES 2021 in Spanish), clockwise from the top: PAS, DIS, FIS, DEF, VEL, REG.
    const rawLabels = ['PAS', 'DIS', 'FIS', isGK ? 'POR' : 'DEF', 'VEL', 'REG'];
    const dataValues = [
      player.STAT_PAS,
      player.STAT_SHO,
      player.STAT_STR,
      isGK ? player.STAT_GK : player.STAT_DEF,
      player.STAT_SPD,
      player.STAT_DRI,
    ];

    const labels = rawLabels.map((l, i) => `${l} ${dataValues[i] ?? 0}`);

    const data = {
      labels: labels,
      datasets: [
        {
          label: 'Habilidad',
          data: dataValues,
          fill: true,
          backgroundColor: 'rgba(58, 102, 196, 0.22)',
          borderColor: '#3a66c4',
          pointBackgroundColor: '#3a66c4',
          pointBorderColor: '#ffffff',
          pointHoverBackgroundColor: '#ffffff',
          pointHoverBorderColor: '#3a66c4',
          borderWidth: 2,
          pointRadius: 3.5,
          pointHoverRadius: 5,
        },
      ],
    };

    const options = {
      responsive: true,
      maintainAspectRatio: true,
      scales: {
        r: {
          min: 35,
          max: 100,
          ticks: {
            display: false,
          },
          pointLabels: {
            font: { size: 10, weight: '600' },
            color: "rgba(226, 232, 240, 0.85)",
            backdropColor: 'transparent',
          },
          grid: { color: "rgba(255, 255, 255, 0.08)", lineWidth: 1 },
          angleLines: { color: "rgba(255, 255, 255, 0.08)", lineWidth: 1 }
        }
      },
      plugins: { legend: { display: false } }
    };

    return { data, options };
  }, [player, isGK]);

  return (
    <div className="flex flex-col items-center justify-center w-full pt-1 pb-1">
      <h3 className="w-full mb-2 text-sm font-semibold text-ink">Perfil de atributos</h3>
      <div
        className="relative w-full h-[245px] flex items-center justify-center"
        role="img"
        aria-label={`Gráfico de radar de atributos para ${player?.Name || 'jugador'}`}
      >
        <Radar data={data} options={options} />
        <span className="sr-only">
          Atributos principales: Pase {player.STAT_PAS ?? 0}, Disparo {player.STAT_SHO ?? 0}, Físico {player.STAT_STR ?? 0}, {isGK ? `Portero ${player.STAT_GK ?? 0}` : `Defensa ${player.STAT_DEF ?? 0}`}, Velocidad {player.STAT_SPD ?? 0}, Regate {player.STAT_DRI ?? 0}.
        </span>
      </div>
    </div>
  );
});

export const getSimilarPlayers = (targetPlayer, allPlayers, limit = 4) => {
  if (!targetPlayer || !allPlayers) return [];

  // 1. Definir qué stats definen el "vector" SEGÚN LA POSICIÓN
  let statVectorKeys = [];
  const pos = targetPlayer.POS_NOMBRE;

  // Detectar si es portero o defensor para usar las stats correctas
  if (pos === 'PT') {
    // ARQUEROS: Solo stats de portero + físico relevante
    statVectorKeys = [
      'GKAwareness', 'GKCatching', 'GKClearing', 'GKReflexes', 'GKReach',
      'Jump', 'PhysicalContact'
    ];
  }
  else if (['DFC', 'LI', 'LD'].includes(pos)) {
    // DEFENSORES: Defensa, físico y velocidad. Quitamos tiro y regate.
    statVectorKeys = [
      'DefensiveAwareness', 'BallWinning', 'Aggression', 'PhysicalContact',
      'Heading', 'Jump', 'Speed', 'Acceleration', 'Stamina', 'LowPass'
    ];
  }
  else if (['MCD', 'MC'].includes(pos)) {
    // MEDIOCAMPISTAS PUROS: Balance entre defensa y pase
    statVectorKeys = [
      'LowPass', 'LoftedPass', 'BallControl', 'TightPossession',
      'DefensiveAwareness', 'BallWinning', 'Stamina', 'Balance', 'PhysicalContact'
    ];
  }
  else {
    // DELANTEROS Y OFENSIVOS (MO, EXT, DC): Ataque, técnica y velocidad
    statVectorKeys = [
      'OffensiveAwareness', 'BallControl', 'Dribbling', 'TightPossession',
      'Finishing', 'LowPass', 'Speed', 'Acceleration', 'Balance', 'KickingPower', 'Stamina'
    ];
  }

  const numKeys = statVectorKeys.length;
  const targetVec = new Float32Array(numKeys);
  let targetMagSq = 0;
  for (let k = 0; k < numKeys; k++) {
    const val = Number(targetPlayer[statVectorKeys[k]] || 0);
    targetVec[k] = val;
    targetMagSq += val * val;
  }
  const targetMag = Math.sqrt(targetMagSq);
  if (!targetMag) return [];

  const targetOvr = Number(targetPlayer.OVR_CALCULADO) || 0;
  const targetPrice = Number(targetPlayer.Precio) || 0;
  const maxPriceDiff = targetPrice * 0.6 + 15;
  const targetPos = targetPlayer.POS_NOMBRE;
  const targetId = targetPlayer.Id;
  const candidates = [];

  for (let i = 0; i < allPlayers.length; i++) {
    const p = allPlayers[i];
    if (p.Id === targetId || p.POS_NOMBRE !== targetPos) continue;
    const pOvr = Number(p.OVR_CALCULADO) || 0;
    if (Math.abs(pOvr - targetOvr) > 6) continue;
    const pPrice = Number(p.Precio) || 0;
    if (Math.abs(pPrice - targetPrice) >= maxPriceDiff) continue;

    let dotProduct = 0;
    let magBSq = 0;
    for (let k = 0; k < numKeys; k++) {
      const valB = Number(p[statVectorKeys[k]] || 0);
      dotProduct += targetVec[k] * valB;
      magBSq += valB * valB;
    }
    const magB = Math.sqrt(magBSq);
    const similarity = (magB > 0) ? (dotProduct / (targetMag * magB)) : 0;
    candidates.push({ ...p, similarityScore: similarity * 100 });
  }

  candidates.sort((a, b) => b.similarityScore - a.similarityScore);
  return candidates.slice(0, limit);
};

// Club colours of the app (index.css tokens), not a party palette.
const CONFETTI_COLORS = ['accent', 'accent-soft', 'ink', 'success-soft', 'warning-soft'].map(name => `rgb(var(--c-${name}))`);
const CONFETTI_COUNT = 30;

/** Pieces that fall across the screen within the 2.5 s the celebration stays open (keyframes in index.css). */
function buildConfetti() {
  return Array.from({ length: CONFETTI_COUNT }, (_, i) => {
    const size = 4 + Math.random() * 8;
    return {
      id: i,
      style: {
        width: `${size}px`,
        height: `${size}px`,
        background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        left: `${Math.random() * 100}%`,
        '--spin': `${360 + Math.random() * 360}deg`,
        animationDuration: `${1.4 + Math.random()}s`,
        animationDelay: `${Math.random() * 0.4}s`,
      },
    };
  });
}

const CelebrationPopup = memo(function CelebrationPopup({ player, onDismiss }) {
  // A dialog over the sheet: Escape and the close button dismiss it, and screen readers hear «¡Fichado!».
  const dialogRef = useRef(null);
  useModalDialog(dialogRef, true, onDismiss);
  useEffect(() => {
    const timer = setTimeout(onDismiss, 2500);
    return () => clearTimeout(timer);
  }, [onDismiss]);

  const posColorClass = getPosColorClass(player.POS_NOMBRE);
  const ovrColorClass = getStatAndOvrColorClass(player.OVR_CALCULADO);
  const confetti = useMemo(() => (prefersReducedMotion() ? [] : buildConfetti()), []);

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="celebration-title" tabIndex={-1} className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 animate-in fade-in" onClick={onDismiss}>
      <button type="button" onClick={onDismiss} aria-label="Cerrar" className="absolute top-6 right-6 z-50 w-11 h-11 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full text-ink transition-colors"><X size={24} aria-hidden="true" /></button>
      <div className="flex flex-col items-center gap-6 animate-in fade-in zoom-in-90" onClick={e => e.stopPropagation()}>
        <div className="relative">
          <img src={`/fotos_jugadores/${player.Id}.webp`} alt=""
            className="w-36 h-36 rounded-full object-cover border-4 border-accent shadow-lg relative z-10"
            onError={(e) => { e.target.onerror = null; e.target.src = playerPlaceholder(player.Name.substring(0,1)); }} />
          <div className={`absolute -bottom-2 -right-2 w-14 h-14 flex items-center justify-center rounded-full font-bold text-2xl shadow-lg border-2 border-slate-900 z-20 !text-black ${ovrColorClass}`}>
            {player.OVR_CALCULADO}
          </div>
        </div>
        <div className="text-center">
          <h2 id="celebration-title" className="font-display text-6xl font-bold text-ink tracking-tight mb-2">¡Fichado!<span className="sr-only"> {player.Name}</span></h2>
          <div className="text-3xl font-bold text-ink" aria-hidden="true">{player.Name}</div>
          <span className={`inline-block mt-3 px-4 py-1 rounded-md text-sm font-bold !text-black ${posColorClass}`}>{player.POS_NOMBRE}</span>
        </div>
      </div>
      {/* Confetti over the whole screen, outside the zooming column (its transform would be the pieces' frame while
          it animates). Built once per celebration: Math.random() in render re-rolled it on every render. */}
      {confetti.length > 0 && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {confetti.map(piece => (
            <div key={piece.id} className="confetti-piece" style={piece.style} />
          ))}
        </div>
      )}
    </div>
  );
});

const StatSection = memo(function StatSection({ title, statKeys, player }) {
  return (
    <div className="p-4 sm:p-5 rounded-xl bg-raised border border-line/[0.12] break-inside-avoid mb-4">
      <h4 className="text-sm font-semibold text-ink mb-3 pb-2 border-b border-line/[0.12]">
        {title}
      </h4>
      <div className="space-y-1">
        {statKeys.map(key => {
          const value = player[key] || 0;
          let colorClass = '';

          if (key === 'InjuryResistance') {
            // 1 to 3 in the game, 3 the most resistant.
            const valNum = parseInt(value, 10);
            colorClass = valNum >= 3 ? 'stat-c-90' : valNum === 2 ? 'stat-c-80' : 'stat-c-60';
          } else if (key === 'WeakFootAcc' || key === 'WeakFootUsage') {
            const valNum = parseInt(value, 10);
            if (valNum === 4) colorClass = 'stat-c-90';
            else if (valNum === 3) colorClass = 'stat-c-80';
            else if (valNum === 2) colorClass = 'stat-c-60';
            else colorClass = 'stat-c-50';
          } else {
            colorClass = getStatAndOvrColorClass(value);
          }

          return (
            <div key={key} className="flex items-center justify-between py-1.5 border-b border-white/[0.03] last:border-0">
              <span className="text-sm text-ink-2 truncate flex-1">
                {STAT_NAMES_MAP[key] || key}
              </span>
              <span className={`stat-value ${colorClass} px-2.5 py-0.5 rounded-md font-mono font-bold text-sm min-w-[2.5rem] text-center tabular-nums inline-flex items-center justify-center`}>
                {value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

// Only player skills: the seven COM playing styles (COM_STYLE_KEYS) share PLAYER_SKILLS_MAP but are not skills.
export const SkillsSection = memo(function SkillsSection({ player }) {
  const skills = Object.entries(PLAYER_SKILLS_MAP)
    .filter(([colName]) => player[colName] && !COM_STYLE_KEYS.includes(colName))
    .map(([, displayName]) => displayName);

  return (
    <div className="p-4 sm:p-5 rounded-xl bg-raised border border-line/[0.12]">
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-line/[0.12]">
        <h4 className="text-sm font-semibold text-ink">
          Habilidades del jugador
        </h4>
        <span className="text-xs text-ink-3 font-medium num">
          {skills.length} activas
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {skills.length > 0 ? (
          skills.map(skill => (
            <span key={skill} className="text-xs font-medium px-3 py-1 rounded-md bg-raised/80 border border-line/15 text-ink-2">
              {skill}
            </span>
          ))
        ) : (
          <span className="text-xs text-ink-3 italic py-1">Sin habilidades especiales registradas.</span>
        )}
      </div>
    </div>
  );
});

export const PlayerModal = memo(function PlayerModal({
  player,
  countryMap,
  onClose,
  onAddToCart,
  cartStatus,
  lockedTeamName,
  targetTeamId,
  userId,
  userProfile,
  remainingBudget,
  isInMyCart,
  onRemoveFromCart,
  allPlayers,
  onPlayerSwitch,
  onSearchSimilar,
  isVisitor,
  marketStatus,
  isMarketOpen = true,
  isFranchisePlayer,
  isYouthDraftPick = false,
  isWishlisted = false,
  onToggleWishlist,
}) {
  const [isSigning, setIsSigning] = useState(false);
  // A second tap before the button re-renders as disabled must not send a second signing (the server answered 409
  // after the first one succeeded).
  const signingRef = useRef(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [showProposalModal, setShowProposalModal] = useState(false);
  // Counts favourites added in this modal: the pop plays on the tap, not when it opens on an existing favourite.
  const [favPops, setFavPops] = useState(0);

  // Al pasar a otro jugador (perfiles similares) la ficha arranca desde arriba, no desde donde estaba el scroll.
  const scrollRef = useRef(null);

  // Reset states when player changes
  useEffect(() => {
    scrollRef.current?.scrollTo?.(0, 0);
    setIsSigning(false);
    setShowCelebration(false);
    setIsReleasing(false);
    setShowProposalModal(false);
    setFavPops(0);
  }, [player?.Id]);

  const meetsFranchiseCriteria = isFranchiseEligible(player);
  const isEligibleForFranchise = meetsFranchiseCriteria && !userProfile?.franchisePlayerUsed;

  // null = still computing (skeleton); [] = computed, nothing similar (empty message).
  const [similarPlayers, setSimilarPlayers] = useState(null);

  useEffect(() => {
    if (!player || !allPlayers?.length) {
      setSimilarPlayers(null);
      return;
    }
    setSimilarPlayers(null);
    const timer = setTimeout(() => {
      setSimilarPlayers(getSimilarPlayers(player, allPlayers));
    }, 16);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute per player id, not per new object of the same player
  }, [player?.Id, allPlayers]);

  const handleDismissCelebration = useCallback(() => {
    setShowCelebration(false);
  }, []);

  if (!player) return null;

  const isGK = player.Grupo === 'Arqueros';
  const posColorClass = getPosColorClass(player.POS_NOMBRE);

  const country1FlagUrl = getFlagUrl(player.Country1);
  const country1Name = countryMap[player.Country1] || 'Desconocido';

  const c2 = player.Country2;
  const hasCountry2 = Boolean(c2 && c2 !== 0 && String(c2) !== "0" && String(c2) !== String(player.Country1));
  const country2FlagUrl = hasCountry2 ? getFlagUrl(c2) : null;
  const country2Name = hasCountry2 ? (countryMap[c2] || '') : '';

  // finally: a thrown error used to leave the button on "Procesando…" for good.
  const handleSign = async (isFranchise = false) => {
    if (signingRef.current) return;
    signingRef.current = true;
    setIsSigning(true);
    try {
      const success = await onAddToCart(player, isFranchise);
      if (success) setShowCelebration(true);
    } finally {
      signingRef.current = false;
      setIsSigning(false);
    }
  };

  // The confirmation is the shared one in handleRemoveFromCart (app.jsx), the same as from the squad list.
  const handleRelease = async () => {
    if (isReleasing) return;
    setIsReleasing(true);
    try {
      await onRemoveFromCart(player);
    } catch (e) { console.error(e); }
    setIsReleasing(false);
  };

  const renderActionButton = () => {
    if (isVisitor) {
      return (
        <div className="flex items-center justify-center px-6 py-3 font-bold rounded-xl bg-raised text-ink-3 border border-line/20 w-full sm:w-auto cursor-not-allowed opacity-70" aria-disabled="true" title="Modo Visitante (Solo Lectura)">
          <Eye className="w-5 h-5 mr-2" /> Modo Visitante (Solo Lectura)
        </div>
      );
    }

    // Closed market: the app stays usable, but signing, offers and releases wait for it to open (the server refuses
    // them too, supabase/functions/_shared/market.js).
    if (!isMarketOpen) {
      return (
        <div className="flex flex-col items-center gap-1.5 w-full sm:w-auto">
          <div className="btn btn-secondary btn-lg w-full sm:w-auto cursor-not-allowed opacity-70" aria-disabled="true" title="El mercado está cerrado">
            <Lock className="w-4 h-4" aria-hidden="true" />
            Mercado cerrado
          </div>
          <span className="text-xs text-ink-3 text-center max-w-[240px]">
            {cartStatus === 'LOCKED_BY_OTHER' ? `Fichado por ${lockedTeamName || 'otro equipo'}. ` : ''}
            Fichajes, ofertas y liberaciones vuelven cuando abra el mercado.
          </span>
        </div>
      );
    }


    // Draft de promesas: a prospect of the pool is picked in the draft, and a pick is neither released nor sold
    // (supabase/functions/_shared/market.js refuses both).
    if (player.isYouthProspect && cartStatus !== 'IN_MY_CART' && cartStatus !== 'LOCKED_BY_OTHER') {
      return (
        <div className="flex flex-col items-center gap-1.5 w-full sm:w-auto">
          <div className="btn btn-secondary btn-lg w-full sm:w-auto cursor-not-allowed opacity-70" aria-disabled="true">
            <Lock className="w-4 h-4" aria-hidden="true" />
            Draft de promesas
          </div>
          <span className="text-xs text-ink-3 text-center max-w-[240px]">Se elige en el draft de promesas, no se ficha en el mercado.</span>
        </div>
      );
    }
    if (isYouthDraftPick) {
      return (
        <div className="flex flex-col items-center gap-1.5 w-full sm:w-auto">
          <div className="btn btn-secondary btn-lg w-full sm:w-auto cursor-not-allowed opacity-70" aria-disabled="true">
            <Lock className="w-4 h-4" aria-hidden="true" />
            Promesa del draft
          </div>
          <span className="text-xs text-ink-3 text-center max-w-[240px]">
            {cartStatus === 'LOCKED_BY_OTHER' ? `Elegida por ${lockedTeamName || 'otro equipo'}. ` : ''}Las promesas no se venden ni se liberan.
          </span>
        </div>
      );
    }

    // Signed by current user -> show release button
    // In my cart
    if (cartStatus === 'IN_MY_CART') {
      if (isFranchisePlayer) {
        return (
          <div className="flex flex-col items-center justify-center px-4 py-2 font-semibold rounded-lg bg-accent/[0.08] text-accent-soft border border-accent/30 w-full sm:w-auto">
            <div className="flex items-center text-xs text-accent-soft mb-0.5 font-medium">
              <Crown className="w-3.5 h-3.5 mr-1" />
              <span>Jugador Franquicia</span>
            </div>
            <span className="text-ink text-sm font-semibold">Intransferible</span>
          </div>
        );
      }
      return (
        <button type="button" onClick={handleRelease} disabled={isReleasing} className="btn btn-danger btn-lg w-full sm:w-auto">
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          Liberar jugador
        </button>
      );
    }

    // Locked by another team
    if (cartStatus === 'LOCKED_BY_OTHER') {
      if (isFranchisePlayer) {
        return (
          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
            <div className="flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-raised text-ink-3 border border-line/[0.12] cursor-not-allowed w-full sm:w-auto" aria-disabled="true" title="Este jugador ya fue fichado por otro mánager">
              <div className="flex items-center text-2xs text-danger-soft uppercase tracking-wider mb-0.5 font-semibold">
                <Lock className="w-3 h-3 mr-1" />
                <span>Fichado por</span>
              </div>
              <span className="text-ink text-sm font-bold">{lockedTeamName || 'Otro equipo'}</span>
            </div>
            <div className="flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-accent/[0.08] text-accent-soft border border-accent/30 w-full sm:w-auto cursor-not-allowed" aria-disabled="true" title="Jugador Franquicia">
              <div className="flex items-center text-2xs text-accent-soft uppercase tracking-wider mb-0.5 font-semibold">
                <Crown className="w-3 h-3 mr-1" />
                <span>Jugador Franquicia</span>
              </div>
              <span className="text-ink text-sm font-bold">Intransferible</span>
            </div>
          </div>
        );
      }
      return (
        <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
          <div className="flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-raised text-ink-3 border border-line/[0.12] cursor-not-allowed w-full sm:w-auto" aria-disabled="true" title="Este jugador ya fue fichado por otro mánager">
            <div className="flex items-center text-2xs text-danger-soft uppercase tracking-wider mb-0.5 font-semibold">
              <Lock className="w-3 h-3 mr-1" />
              <span>Fichado por</span>
            </div>
            <span className="text-ink text-sm font-bold">{lockedTeamName || 'Otro equipo'}</span>
          </div>
          <button type="button" onClick={() => setShowProposalModal(true)} className="btn btn-primary btn-lg w-full sm:w-auto">
            <Handshake className="w-4 h-4" aria-hidden="true" /> Proponer traspaso
          </button>
        </div>
      );
    }

    // Available
    const priceMillions = player.Precio;
    const priceFull = priceMillions * 1000000;
    const canAfford = remainingBudget >= priceFull;
    const budgetAfter = remainingBudget - priceFull;
    const budgetAfterM = (budgetAfter / 1000000).toFixed(1);
    const currentBudgetM = (remainingBudget / 1000000).toFixed(1);
    const missingM = ((priceFull - remainingBudget) / 1000000).toFixed(1);
    const initialBudget = userProfile?.budget || remainingBudget;
    const budgetAfterPercent = canAfford ? Math.min(100, Math.max(0, (budgetAfter / initialBudget) * 100)) : 0;
    const afterColor = budgetAfterPercent <= 20 ? 'text-danger-soft' : budgetAfterPercent <= 50 ? 'text-warning-soft' : 'text-success-soft';
    const barColor = budgetAfterPercent > 50 ? '#10b981' : budgetAfterPercent > 20 ? '#eab308' : '#f43f5e';

    const isFranchiseMarket = marketStatus?.status === 'FranchiseMarket';

    if (isFranchiseMarket) {
      if (isEligibleForFranchise) {
        return (
          <div className="flex flex-col items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => handleSign(true)}
              disabled={isSigning}
              type="button"
              className={`btn btn-primary btn-lg w-full sm:w-auto ${isSigning ? 'cursor-wait' : ''}`}
              title={isSigning ? 'Hay una operación en curso' : "Fichar gratis como jugador franquicia"}
            >
              {isSigning ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2"></div>
              ) : (
                <Crown className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isSigning ? 'Procesando...' : 'Jugador Franquicia ($0)'}</span>
            </button>
          </div>
        );
      } else if (meetsFranchiseCriteria && userProfile?.franchisePlayerUsed) {
        return (
          <div className="flex flex-col items-center gap-1.5 w-full sm:w-auto">
            <button type="button" disabled title="Ya fichaste a tu jugador franquicia esta temporada" className="btn btn-secondary btn-lg w-full sm:w-auto">
              <Lock className="w-4 h-4" aria-hidden="true" />
              Cupo Utilizado
            </button>
            <span className="text-xs text-ink-3 text-center max-w-[200px]">
              Ya has fichado a tu Jugador Franquicia esta temporada
            </span>
          </div>
        );
      } else {
        return (
          <div className="flex flex-col items-center gap-1.5 w-full sm:w-auto">
            <button type="button" disabled title="El jugador no cumple los requisitos de franquicia" className="btn btn-secondary btn-lg w-full sm:w-auto">
              <DollarSign className="w-4 h-4 mr-2 text-ink-3" />
              Mercado Restringido
            </button>
            <span className="text-xs text-ink-3 text-center max-w-[200px]">
              El jugador no cumple los requisitos ({FRANCHISE_RULE_TEXT})
            </span>
          </div>
        );
      }
    }

    // ─── Budget Impact Section ───
    const BudgetImpact = () => (
      <div className="w-full rounded-xl p-3 mb-2.5 bg-raised border border-line/20 shadow-sm">
        <div className="flex items-center justify-between gap-4 mb-2 pb-1.5 border-b border-line/15">
          <span className="text-xs font-semibold text-ink-2">Impacto presupuestario</span>
          <span className="text-xs font-semibold text-ink-3 tabular-nums">${currentBudgetM}M disponibles</span>
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between items-center text-ink-3">
            <span>Costo del fichaje</span>
            <span className="font-semibold text-danger-soft tabular-nums">- {formatPriceShort(priceMillions)}</span>
          </div>
          {canAfford ? (
            <div className="flex justify-between items-center pt-1.5 border-t border-line/15">
              <span className="text-ink-3">Te quedan</span>
              <div className="flex items-center gap-1.5">
                <span className={`font-semibold tabular-nums ${afterColor}`}>${budgetAfterM}M</span>
                {budgetAfterPercent <= 20 && <AlertTriangle className="w-3 h-3 text-danger-soft" aria-label="Queda poco presupuesto" />}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-danger-soft pt-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="text-xs font-semibold">
                Faltan ${missingM}M para completar
              </span>
            </div>
          )}
        </div>
        {canAfford && (
          <div className="w-full h-1.5 bg-black/40 rounded-full overflow-hidden mt-2">
            <div
              className="h-full rounded-full transition-[width] duration-move ease-out"
              style={{ width: `${budgetAfterPercent}%`, background: barColor }}
            />
          </div>
        )}
      </div>
    );

    if (!canAfford) {
      return (
        <div className="flex flex-col items-center gap-0 w-full sm:w-auto">
          <BudgetImpact />
          <button type="button" disabled title="No tenés presupuesto suficiente para este fichaje" className="btn btn-secondary btn-lg w-full sm:w-auto">
            <DollarSign className="w-4 h-4" aria-hidden="true" />
            Presupuesto Insuficiente
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-0 w-full sm:w-auto">
        <BudgetImpact />
        <button
          onClick={() => handleSign(false)}
          disabled={isSigning}
          type="button"
          className={`btn btn-primary btn-lg w-full sm:w-auto ${isSigning ? 'cursor-wait' : ''}`}
          title={isSigning ? 'Hay una operación en curso' : `Fichar por ${formatPriceShort(priceMillions)}`}
        >
          {isSigning && <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" aria-hidden="true"></div>}
          <span>{isSigning ? 'Procesando…' : <>Fichar <span className="font-display num">{formatPriceShort(priceMillions)}</span></>}</span>
        </button>
      </div>
    );
  };

  return (
    <>
    {/* Celebration Popup */}
    {showCelebration && <CelebrationPopup player={player} onDismiss={handleDismissCelebration} />}
    <BaseModal
      isOpen={true}
      onClose={onClose}
      size="2xl"
      showClose={false}
      ariaLabel={player.Name}
      className="!p-0 !bg-surface !max-w-6xl"
      contentClassName="!p-0 !overflow-hidden flex flex-col"
    >
      <div className="flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh] relative">
        {/* La X vive en su propia barra, fuera del scroll: flotando encima tapaba el presupuesto y los valores. */}
        <div className="shrink-0 flex justify-end gap-1 px-2 pt-2 sm:px-3 sm:pt-3">
          {/* Favoritos en cualquier estado del jugador (libre, en tu plantel o fichado por otro): sirve para seguirlo
              y proponerle un traspaso más adelante. */}
          {onToggleWishlist && !isVisitor && (
            <button
              type="button"
              onClick={() => {
                if (!isWishlisted) setFavPops(n => n + 1);
                onToggleWishlist(player.Id);
              }}
              aria-pressed={isWishlisted}
              aria-label="Favorito"
              className={`min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium transition-colors hover:bg-raised ${isWishlisted ? 'text-warning-soft' : 'text-ink-3 hover:text-ink'}`}
            >
              {/* transitions.dev «Like button» sin partículas: la estrella se llena y da un pop solo al agregar. El
                  pop va en el span, no en el svg (Chromium rasteriza un svg transformado). */}
              <span key={isWishlisted ? `on-${favPops}` : 'off'} className={`inline-flex ${isWishlisted && favPops > 0 ? 'fav-pop' : ''}`} aria-hidden="true">
                <Star className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
              </span>
              <span key={isWishlisted ? 'label-on' : 'label-off'} className="status-swap">{isWishlisted ? 'En favoritos' : 'Favorito'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-w-11 min-h-11 flex items-center justify-center rounded-lg text-ink-3 hover:text-ink hover:bg-raised transition-colors"
            aria-label="Cerrar ficha del jugador"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Al abrir, el foco va al contenido (data-modal-start) y no a la X: así no aparece el aro de foco sin teclado. */}
        <div ref={scrollRef} data-modal-start tabIndex={-1}
          className="flex-grow min-h-0 overflow-y-auto px-4 pb-20 sm:px-7 sm:pb-6 custom-scrollbar relative">
          <div key={player.Id} className="animate-in fade-in">

          {/* 1. CABECERA DEL JUGADOR - SCOUTING BROADCAST */}
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-7 border-b border-line/20 pb-6">
            <div className="flex items-center gap-5 sm:gap-6 w-full lg:w-auto">
              {/* FOTO y OVR */}
              <div className="relative shrink-0">
                <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-xl overflow-hidden border border-line/20 bg-raised shadow-md relative z-10">
                  <img
                    src={`/fotos_jugadores/${player.Id}.webp`}
                    alt={player.Name}
                    className="w-full h-full object-cover"
                    onError={(e) => { e.target.onerror = null; e.target.src = playerPlaceholder(player.Name.substring(0, 1)); }}
                  />
                </div>
                <div className={`absolute -bottom-2 -right-2 w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center rounded-lg font-bold text-lg sm:text-xl border-2 border-slate-900 shadow-md z-20 tabular-nums !text-black ${getStatAndOvrColorClass(player.OVR_CALCULADO)}`}>
                  {player.OVR_CALCULADO}
                </div>
              </div>

              {/* DATOS DE IDENTIDAD */}
              <div className="flex flex-col justify-center min-w-0">
                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                  <span className="text-xs font-medium text-ink-3">{player.Grupo}</span>
                  {player.PlayingStyle && player.PlayingStyle !== 'Ninguno' && (
                    <>
                      <span className="text-ink-3 text-xs" aria-hidden="true">·</span>
                      <span className="text-xs font-medium text-ink-2">{player.PlayingStyle}</span>
                    </>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight mb-2 truncate">
                  {player.Name}
                </h1>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className={`px-2.5 py-0.5 rounded text-xs font-bold !text-black ${posColorClass}`}>
                    {player.POS_NOMBRE}
                  </span>

                  <div className="flex items-center space-x-1.5 bg-raised border border-line/20 px-2.5 py-1 rounded-md">
                    <img src={country1FlagUrl} alt={country1Name} title={country1Name} className="h-4 w-5 object-cover rounded-sm" onError={(e) => e.target.style.display = 'none'} />
                    {hasCountry2 && (
                      <img src={country2FlagUrl} alt={country2Name} title={country2Name} className="h-4 w-5 object-cover rounded-sm opacity-80" onError={(e) => e.target.style.display = 'none'} />
                    )}
                    <span className="text-xs text-ink-2 font-medium ml-1">{country1Name}</span>
                  </div>

                  {/* Cada dato es una unidad que no se parte ("27 años" no queda en dos renglones en celular). */}
                  <span className="text-ink-2 text-xs font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-raised px-3 py-1 rounded-md border border-line/20 tabular-nums">
                    <span className="whitespace-nowrap">{player.Age} años</span>
                    <span className="text-ink-3" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{player.Height} cm</span>
                    <span className="text-ink-3" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{player.Foot}</span>
                    <span className="text-ink-3" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{player.Weight} kg</span>
                  </span>
                </div>
              </div>
            </div>

            {/* ACCIONES Y PRESUPUESTO */}
            <div className="flex flex-col items-stretch lg:items-end gap-2 w-full lg:w-auto shrink-0 mt-3 lg:mt-0">
              {renderActionButton()}
            </div>
          </div>

          {/* 2. INFO DETALLADA Y GRÁFICOS */}
          <div className="flex flex-col lg:flex-row gap-6 mb-8">

            {/* Izquierda en computadora: radar y mapa. En celular el wrapper se disuelve (contents) y el orden queda
                radar, stats, mapa: el mapa de posiciones es lo que menos se consulta. */}
            <div className="contents lg:flex lg:flex-col lg:w-[280px] lg:shrink-0 lg:space-y-4">
              <div className="order-1 lg:order-none bg-raised rounded-xl p-4 border border-line/[0.12] flex items-center justify-center">
                <RadarChart player={player} isGK={isGK} />
              </div>

              {!isGK && (
                <div className="order-3 lg:order-none bg-raised rounded-xl p-4 border border-line/[0.12]">
                  <PosicionHeatmap player={player} />
                </div>
              )}
            </div>

            {/* Stats en dos columnas que se equilibran por alto (columns), sin huecos entre bloques de 2 y de 6 filas. */}
            <div className="order-2 lg:order-none flex-1 min-w-0">
              <div className="sm:columns-2 gap-4">
                {(isGK ? Object.entries(STATS_PORTERO) : Object.entries(STATS_JUGADOR_CAMPO))
                  .filter(([, statKeys]) => statKeys.length > 0)
                  .map(([title, statKeys]) => (
                    <StatSection key={title} title={title} statKeys={statKeys} player={player} />
                  ))}
              </div>
              <SkillsSection player={player} />
            </div>
          </div>

          {/* 3. PERFILES SIMILARES */}
          <div className="pt-5 border-t border-line/20">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-sm font-semibold text-ink">
                Jugadores de perfil similar
              </h3>
              <span className="text-xs text-ink-3 font-medium">
                Misma posición y valoración cercana
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {similarPlayers?.length === 0 ? (
                <p className="col-span-full text-sm text-ink-3">No hay jugadores de perfil parecido en el catálogo.</p>
              ) : similarPlayers === null ? (
                [...Array(4)].map((_, i) => (
                  <div key={i} className="bg-raised rounded-xl p-3 border border-line/15 skeleton h-[106px] flex flex-col justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-lg bg-raised" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3 w-20 rounded bg-raised" />
                        <div className="h-2.5 w-12 rounded bg-raised" />
                      </div>
                    </div>
                    <div className="h-3 w-16 rounded bg-raised" />
                  </div>
                ))
              ) : (
                similarPlayers.map(simPlayer => {
                  const ovrDiff = (simPlayer.OVR_CALCULADO || 0) - (player.OVR_CALCULADO || 0);
                  const priceDiff = (simPlayer.Precio || 0) - (player.Precio || 0);

                  return (
                    <button
                      type="button"
                      key={simPlayer.Id}
                      onClick={() => { onClose(); onPlayerSwitch(simPlayer); }}
                      aria-label={`Ver ficha de ${simPlayer.Name}`}
                      className="group text-left bg-raised hover:bg-overlay rounded-xl p-3 border border-line/[0.14] hover:border-line/30 transition-colors flex flex-col justify-between"
                    >
                      <div className="flex items-center gap-2.5 mb-2.5">
                        <div className="relative shrink-0">
                          <img
                            src={`/fotos_jugadores/${simPlayer.Id}.webp`}
                            alt={simPlayer.Name}
                            className="w-10 h-10 rounded-lg object-cover bg-canvas border border-line/20 transition-colors"
                            onError={(e) => { e.target.onerror = null; e.target.src = playerPlaceholder(simPlayer.Name.substring(0, 1)); }}
                          />
                          <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded flex items-center justify-center text-2xs font-bold tabular-nums !text-black ${getStatAndOvrColorClass(simPlayer.OVR_CALCULADO)}`}>
                            {simPlayer.OVR_CALCULADO}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-ink-2 truncate group-hover:text-ink transition-colors">
                            {simPlayer.Name}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`px-1.5 py-0.5 rounded text-2xs font-bold !text-black ${getPosColorClass(simPlayer.POS_NOMBRE)}`}>
                              {simPlayer.POS_NOMBRE}
                            </span>
                            <span className="text-xs text-ink-3">
                              {simPlayer.Age} años
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-line/15 flex items-center justify-between text-xs">
                        <div className="min-w-0">
                          <div className="font-display num text-sm font-semibold text-ink">{formatPriceShort(simPlayer.Precio)}</div>
                          {Math.abs(priceDiff) >= 0.05 && (
                            <div className="num text-2xs text-ink-3">
                              {formatPriceShort(Math.abs(priceDiff))} {priceDiff < 0 ? 'menos' : 'más'}
                            </div>
                          )}
                        </div>
                        <span className={`num text-2xs font-medium ${ovrDiff > 0 ? 'text-success-soft' : 'text-ink-3'}`}>
                          {ovrDiff === 0 ? 'Misma media' : `${ovrDiff > 0 ? '+' : '−'}${Math.abs(ovrDiff)} de media`}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </BaseModal>

      {showProposalModal && (
        <TransferProposalModal
          isVisible={showProposalModal}
          onClose={() => setShowProposalModal(false)}
          player={player}
          targetTeamName={lockedTeamName}
          targetTeamId={targetTeamId}
          senderId={userId}
          senderTeamName={userProfile?.teamName}
          senderTeamLogo={userProfile?.logoUrl}
          remainingBudget={remainingBudget}
        />
      )}
    </>
  );
});

