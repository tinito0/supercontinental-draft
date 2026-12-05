// Default state of the OBS overlay (public/data/broadcast). Kept apart from BroadcastOverlay.jsx so the draft shell
// can read it without downloading the overlay (and matchAnalysis) on every login.
export const DEFAULT_BROADCAST_OVERLAY = {
  scene: 'live',
  matchId: '',
  homeTeamId: '',
  awayTeamId: '',
  homeTeamName: '',
  awayTeamName: '',
  homeScore: '0',
  awayScore: '0',
  matchStatus: 'EN VIVO',
  clock: '00:00',
  competitionLabel: 'SuperContinental League',
  roundLabel: '',
  headline: 'SuperContinental League',
  subheadline: 'Transmisión oficial',
  ticker: 'Bienvenidos a la transmisión de la SuperContinental League.',
  showLowerThird: true,
  showTicker: true,
};
