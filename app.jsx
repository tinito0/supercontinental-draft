import React, { useState, useEffect, useMemo, useCallback, useDeferredValue, memo, useRef, Suspense } from 'react';
import { DETAILED_STAT_KEYS, PLAYER_SKILLS_MAP, FILTER_SKILL_KEYS, DEFAULT_BUDGET, DEFAULT_LOGO, ADMIN_USER_ID, ADMIN_USER_IDS, APP_ID } from './utils/constants.js';
import { isFranchiseEligible, FRANCHISE_RULE_TEXT } from './supabase/functions/_shared/franchise.js';
import { formatPriceShort, formatMoney, normalizarString, getPosColorClass, getStatAndOvrColorClass, getFlagUrl, getRegionById } from './utils/helpers.js';
import { fetchRawPlayers, buildMarketPlayers } from './utils/playerCatalog.js';
import { sortMarketPlayers } from './utils/marketFilters.js';
import { LeftSidebar } from './components/LeftSidebar.jsx';
import { TopHeader } from './components/TopHeader.jsx';
import { Navigate, useNavigate, useLocation } from 'react-router-dom';
import { auth, db, storage, firebaseInitializationError } from './config/firebase.js';
import { LinkGoogleScreen } from './screens/LinkGoogleScreen.jsx';
import { MarketClosedBanner } from './components/MarketClosedBanner.jsx';
import { MarketClosedScreen } from './screens/MarketClosedScreen.jsx';
import { PendingApprovalScreen } from './screens/PendingApprovalScreen.jsx';
import { isTeamApproved } from './supabase/functions/_shared/membership.js';
import { missedOfferNotifications } from './utils/missedEvents.js';
import { InstallPopup } from './components/InstallPopup.jsx';
import { ToastStack } from './components/ToastStack.jsx';
import { NotificationsPanel } from './components/NotificationsPanel.jsx';
import { DEFAULT_BROADCAST_OVERLAY } from './utils/broadcastOverlayDefaults.js';
import { normalizeTournamentView } from './utils/tournamentViews.js';
import { saveTournamentEdit } from './services/tournamentService.js';
import { getMentionedTeamIds, hasTransferIntent } from './utils/managerChatUtils.js';
import { makePrefetchable, schedulePrefetchOnIdle } from './utils/prefetch.js';
import { readSessionHint, writeSessionHint } from './utils/sessionHint.js';
import { OverviewTab } from './components/OverviewTab.jsx';
import { useFirebaseData } from './hooks/useFirebaseData.js';
import { useAuth } from './hooks/useAuth.js';
import { usePesAccess } from './hooks/usePesAccess.js';
import { useLeagueEditorAccess } from './hooks/useLeagueEditorAccess.js';
import { useBudget } from './hooks/useBudget.js';
import { useYouthDraft } from './hooks/useYouthDraft.js';
import { applyYouthDraft, unpickedPoolIds } from './utils/youthDraft.js';
import { fetchPlayerClubs, withClubs } from './utils/playerClubs.js';
import { useSquadSync } from './hooks/useSquadSync.js';
import { isMarketOpen as isMarketOpenFor } from './supabase/functions/_shared/market.js';
import { marketStateAt, nextMarketChange } from './supabase/functions/_shared/marketTime.js';
import { useKeyboardShortcuts, isTyping } from './hooks/useKeyboardShortcuts.js';
import { BaseModal, hasOpenBaseModal } from './components/ui/BaseModal.jsx';
import { useScrollRestore } from './hooks/useScrollRestore.js';
import { useStoredChoice } from './hooks/useStoredChoice.js';
import { calculateSmartRecommendations } from './utils/recommendations.js';
import { handleListenerError } from './utils/listenerErrorHandler.js';
import { KeyboardShortcutsHelp } from './components/ui/KeyboardShortcutsHelp.jsx';
import { Alert } from './components/ui/Alert.jsx';
import { SectionErrorBoundary } from './components/ui/SectionErrorBoundary.jsx';
import { TournamentPublicState } from './components/tournament/TournamentPublicState.jsx';
import { ConfirmHost, confirmAction } from './components/ui/ConfirmDialog.jsx';
import { MarketplaceView } from './components/marketplace/MarketplaceView.jsx';
import { YouthDraftPanel } from './components/marketplace/YouthDraftPanel.jsx';
import { playerPlaceholder } from './utils/playerPlaceholder.js';

// Lazy loading modals and heavy screens
const LoginScreen = React.lazy(() => import('./screens/LoginScreen.jsx').then(m => ({ default: m.LoginScreen })));
const LandingPage = React.lazy(() => import('./screens/LandingPage.jsx').then(m => ({ default: m.LandingPage })));
const AdminModal = React.lazy(() => import('./components/AdminModal.jsx').then(m => ({ default: m.AdminModal })));

// Modals de alta frecuencia de uso: se exponen sus importadores "crudos" para poder
// prefetchearlos (idle-time y/o hover) antes de que el usuario los abra.
const importPlayerModal = () => import('./components/PlayerModal.jsx');
const PlayerModal = React.lazy(() => importPlayerModal().then(m => ({ default: m.PlayerModal })));
const prefetchPlayerModal = makePrefetchable('PlayerModal', importPlayerModal);

const importComparisonModal = () => import('./components/ComparisonModal.jsx');
const ComparisonModal = React.lazy(() => importComparisonModal().then(m => ({ default: m.ComparisonModal })));
const prefetchComparisonModal = makePrefetchable('ComparisonModal', importComparisonModal);

const importFormationModal = () => import('./components/FormationModal.jsx');
const FormationModal = React.lazy(() => importFormationModal().then(m => ({ default: m.FormationModal })));
const prefetchFormationModal = makePrefetchable('FormationModal', importFormationModal);

const TournamentModal = React.lazy(() => import('./components/TournamentModal.jsx').then(m => ({ default: m.TournamentModal })));

const importFiltrosModal = () => import('./components/FiltrosModal.jsx');
const FiltrosModal = React.lazy(() => importFiltrosModal().then(m => ({ default: m.FiltrosModal })));
const prefetchFiltrosModal = makePrefetchable('FiltrosModal', importFiltrosModal);

const TutorialModal = React.lazy(() => import('./components/TutorialModal.jsx').then(m => ({ default: m.TutorialModal })));

const importCartModal = () => import('./components/CartModal.jsx');
const CartModal = React.lazy(() => importCartModal().then(m => ({ default: m.CartModal })));
const prefetchCartModal = makePrefetchable('CartModal', importCartModal);

const importTeamsModal = () => import('./components/TeamsModal.jsx');
const TeamsModal = React.lazy(() => importTeamsModal().then(m => ({ default: m.TeamsModal })));
const prefetchTeamsModal = makePrefetchable('TeamsModal', importTeamsModal);

const SuggestionsModal = React.lazy(() => import('./components/SuggestionsModal.jsx').then(m => ({ default: m.SuggestionsModal })));

const importTransferFeed = () => import('./components/TransferFeed.jsx');
const TransferFeed = React.lazy(() => importTransferFeed().then(m => ({ default: m.TransferFeed })));
const prefetchTransferFeed = makePrefetchable('TransferFeed', importTransferFeed);

const importManagerChat = () => import('./components/ManagerChat.jsx');
const ManagerChat = React.lazy(() => importManagerChat().then(m => ({ default: m.ManagerChat })));
const prefetchManagerChat = makePrefetchable('ManagerChat', importManagerChat);

const ScoutAssignmentsPanel = React.lazy(() => import('./components/ScoutAssignmentsPanel.jsx').then(m => ({ default: m.ScoutAssignmentsPanel })));
const TeamScreen = React.lazy(() => import('./screens/TeamScreen.jsx'));
const FormationViewScreen = React.lazy(() => import('./screens/FormationViewScreen.jsx'));
// Editor PES 2021: chunk separado, solo lo descargan usuarios con rol PES.
const PesWorkspaceScreen = React.lazy(() => import('./screens/PesWorkspaceScreen.jsx'));
const importCommandPalette = () => import('./components/CommandPalette.jsx');
const CommandPalette = React.lazy(() => importCommandPalette().then(m => ({ default: m.CommandPalette })));

import {
  X,
  Trash2,
  AlertTriangle,
  ArrowLeftRight,
  Loader2,
} from 'lucide-react';


import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  collection,
  addDoc,
  getDocs,
  serverTimestamp,
  where,
  or,
  query,
  deleteDoc,
  orderBy,
  limit
} from "firebase/firestore";
import { signPlayer as signPlayerOnServer, releasePlayer as releasePlayerOnServer, loadMarketClient } from './services/marketService.js';
const prefetchMarketClient = makePrefetchable('market-client', loadMarketClient);

const initialDetailedStats = Object.values(DETAILED_STAT_KEYS).flat().reduce((acc, stat) => {
  acc[`${stat}Min`] = '';
  acc[`${stat}Max`] = '';
  return acc;
}, {});

const initialFilters = {
  id: '', name: '', pos: '', country: '', region: '', league: '', club: '',
  ovrMin: '', ovrMax: '', ageMin: '', ageMax: '',
  priceMin: '', priceMax: '',
  grupos: {
    Delanteros: false, Mediocampistas: false, Defensores: false, Arqueros: false,
  },
  playingStyle: '', foot: '', injuryMin: '',
  versatilePos: [], versatileLevel: 2,
  skills: Object.keys(PLAYER_SKILLS_MAP).reduce((acc, key) => ({ ...acc, [key]: false }), {}),
  wishlistOnly: false,
  ...initialDetailedStats
};

const initialSort = { key: 'ovr', direction: 'desc' };

function FirebaseError() {
  useEffect(() => {
    console.error('Firebase no pudo inicializarse:', firebaseInitializationError);
  }, []);
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface p-5 text-ink">
      <Alert
        tone="danger"
        title="No pudimos conectar con la liga"
        className="w-full max-w-md"
        action={<button type="button" className="btn btn-secondary min-h-[44px]" onClick={() => window.location.reload()}>Reintentar</button>}
      >
        Probá de nuevo en un rato.
      </Alert>
    </div>
  );
}

function LoadingScreen({ message, error }) {
  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface p-5">
        <Alert
          tone="danger"
          title="No se pudo conectar"
          className="w-full max-w-md"
          action={<button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>Reintentar</button>}
        >
          {error}
        </Alert>
      </div>
    );
  }
  return (
    <div className="flex flex-col justify-center items-center min-h-screen bg-surface text-ink-2 font-sans text-xl text-center p-5">
      <div className="w-10 h-10 border-4 border-line/20 border-t-accent rounded-full animate-spin mb-5" aria-hidden="true"></div>
      <span role="status">{message || "Cargando..."}</span>
    </div>
  );
}

const InfoPill = memo(function InfoPill({ label, value, colorClass = '', icon }) {
  return (
    <span
      className={`
                bg-overlay text-ink border border-line/20 rounded-md px-3 py-1 text-sm font-medium 
                flex items-center space-x-1 whitespace-nowrap shadow-sm
                ${colorClass}
            `}
    >
      {icon}
      {label && <span className="text-ink-3">{label}:</span>}
      <span className="font-semibold">{value}</span>
    </span>
  );
});

const MiniPlayerCard = memo(function MiniPlayerCard({ player, countryMap, onRemove, onCardClick }) {
  const ovrColorClass = getStatAndOvrColorClass(player.OVR_CALCULADO);
  const posClass = getPosColorClass(player.POS_NOMBRE);
  const countryFlagUrl = getFlagUrl(player.Country1);

  return (
    <div className="flex items-center p-2 bg-raised rounded-lg space-x-2 border border-line/20">
      <button
        onClick={onCardClick}
        disabled={!onCardClick}
        className="flex items-center space-x-2 flex-grow min-w-0 text-left transition disabled:cursor-default rounded-lg hover:enabled:bg-overlay p-1 -m-1"
      >
        <img
          src={`/fotos_jugadores/${player.Id}.webp`}
          alt={player.Name}
          loading="lazy"
          className="w-8 h-8 sm:w-10 sm:h-10 object-cover rounded-full flex-shrink-0"
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = playerPlaceholder(player.Name.substring(0, 1));
          }}
        />
        <div className="flex-grow min-w-0">
          <div className="flex items-center space-x-2">
            <img src={countryFlagUrl} alt="" className="w-4 h-3 rounded-sm" onError={(e) => { e.target.style.display = 'none'; }} />
            <span className="text-sm font-semibold text-ink truncate">{player.Name}</span>
          </div>
          <div className="flex items-center space-x-2 mt-1">
            <span className={`flex-shrink-0 w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-full font-bold text-xs ${ovrColorClass}`}>
              {player.OVR_CALCULADO}
            </span>
            <span className={`text-xs font-bold text-slate-900 px-2 py-0.5 rounded-md ${posClass}`}>
              {player.POS_NOMBRE}
            </span>
          </div>
        </div>
        <span className="text-xs sm:text-sm font-bold text-success-soft w-16 text-right flex-shrink-0 pr-2">
          {formatPriceShort(player.Precio)}
        </span>
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Quitar a ${player.Name}`} className="text-danger-soft transition-colors min-w-11 min-h-11 grid place-items-center rounded-full hover:bg-danger/10 flex-shrink-0">
          <Trash2 className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
});

// ── Route mapping constants (module scope, never recreated) ──
const pathToTab = {
  '/': 'Overview',
  '/overview': 'Overview',
  '/marketplace': 'Marketplace',
  '/my-team': 'My Team',
  '/scouting': 'Scouting',
  '/other-teams': 'Other Teams',
  '/financials': 'My Team',
  '/admin': 'Admin',
  '/tactics': 'Tactics',
  '/pes': 'PES',
  '/tournament': 'Tournament',
};
const tabToPath = {
  'Overview': '/overview',
  'Marketplace': '/marketplace',
  'My Team': '/my-team',
  'Tactics': '/tactics',
  'Scouting': '/scouting',
  'Other Teams': '/other-teams',
  'Admin': '/admin',
  'PES': '/pes',
  'Tournament': '/tournament',
};

const ALL_DETAILED_STAT_KEYS = Object.values(DETAILED_STAT_KEYS).flat();

function App() {
  const navigate = useNavigate();
  const location = useLocation();  // Derive "activeTab" from current URL path for backward compat with all existing code
  // pathToTab and tabToPath moved to module scope — see above App()
  const modalRoute = location.pathname.startsWith('/modal/') ? location.pathname.replace('/modal/', '') : '';
  const currentTabPath = location.pathname.startsWith('/modal/')
    ? (location.state?.from || (modalRoute === 'formation' ? '/my-team' : '/overview'))
    : location.pathname;
  const activeTab = pathToTab[currentTabPath] ?? 'Overview';

  // setActiveTab is a drop-in replacement that navigates to route
  // tabToPath at module scope — see above App()
  const setActiveTab = (tab) => navigate(tabToPath[tab] ?? '/overview');


  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    // Default closed on mobile, respect localStorage on desktop
    if (window.innerWidth < 1024) return false;
    return localStorage.getItem('sidebarOpen') !== 'false';
  });

  useEffect(() => {
    // Only persist sidebar state on desktop
    if (window.innerWidth >= 1024) {
      localStorage.setItem('sidebarOpen', isSidebarOpen);
    }
  }, [isSidebarOpen]);

  const openModalRoute = useCallback((modalName) => {
    const from = location.pathname.startsWith('/modal/') ? (location.state?.from || '/overview') : location.pathname;
    navigate(`/modal/${modalName}`, { state: { from } });
  }, [location.pathname, location.state, navigate]);

  const closeModalRoute = useCallback((setter) => {
    setter?.(false);
    if (location.pathname.startsWith('/modal/')) {
      const fallback = modalRoute === 'formation' ? '/my-team' : '/overview';
      navigate(location.state?.from || fallback, { replace: true });
    }
  }, [location.pathname, location.state, modalRoute, navigate]);

  // The guide stays on /modal/tutorial and swaps the section underneath through state.from (see currentTabPath).
  const showTutorialSection = useCallback((path) => {
    if (modalRoute !== 'tutorial' || currentTabPath === path) return;
    navigate('/modal/tutorial', { replace: true, state: { from: path } });
  }, [modalRoute, currentTabPath, navigate]);

  const [rawPlayers, setAllPlayers] = useState([]);
  // Draft de promesas (utils/youthDraft.js): pool players show their edited sheet everywhere, and the ones nobody
  // picked yet stay out of the regular market (the server refuses them too).
  const { draft: youthDraft } = useYouthDraft();
  const allPlayers = useMemo(() => applyYouthDraft(rawPlayers, youthDraft), [rawPlayers, youthDraft]);
  const draftBlockedIds = useMemo(() => unpickedPoolIds(youthDraft), [youthDraft]);
  const [countryMap, setCountryMap] = useState({});
  const [hasLoadedPlayerDatabase, setHasLoadedPlayerDatabase] = useState(false);
  const [catalogReloadKey, setCatalogReloadKey] = useState(0);
  // A view outside the catalog tabs that needs the players (Administración → Reglas) asks for them once.
  const [isCatalogRequested, setIsCatalogRequested] = useState(false);
  const requestPlayerCatalog = useCallback(() => setIsCatalogRequested(true), []);
  const [playersLoadError, setPlayersLoadError] = useState('');
  // Club and league of each player (public/clubes.json); null without that file.
  const [clubIndex, setClubIndex] = useState(null);
  const [countriesLoadError, setCountriesLoadError] = useState('');
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });
  // Vista del mercado ('grid' | 'list') y densidad de la cuadrícula ('comfortable' | 'compact'): preferencia
  // de este navegador. Las columnas salen del ancho real de la lista (utils/marketGrid.js).
  const [viewMode, setViewMode] = useStoredChoice('market_view', ['grid', 'list']);
  const [gridDensity, setGridDensity] = useStoredChoice('market_density', ['comfortable', 'compact']);
  const [isLoading, setIsLoading] = useState(true);
  const [tournamentData, setTournamentData] = useState(null);
  const [tournamentStatus, setTournamentStatus] = useState('loading'); // 'loading' | 'ready' | 'missing' | 'error'
  const [tournamentRetryKey, setTournamentRetryKey] = useState(0);
  const [broadcastOverlayData, setBroadcastOverlayData] = useState(DEFAULT_BROADCAST_OVERLAY);
  const [isTournamentModalVisible, setIsTournamentModalVisible] = useState(false);
  const getTournamentDocRef = useCallback(() => doc(db, `artifacts/${APP_ID}/public/data/tournament/official`), []);
  const searchParams = useMemo(() => (
    new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '')
  ), [location.search]);
  const initialTab = normalizeTournamentView(searchParams.get('tab') || 'groups');
  const clubTab = ['players', 'offers', 'sent', 'history', 'stats'].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'players';
  const [signingToasts, setSigningToasts] = useState([]);
  const [isTutorialVisible, setIsTutorialVisible] = useState(false);
  const [isFiltrosModalVisible, setIsFiltrosModalVisible] = useState(false);
  const [isCartVisible, setIsCartVisible] = useState(false);
  const [cartInitialTab, setCartInitialTab] = useState('players');
  const [isTeamsModalVisible, setIsTeamsModalVisible] = useState(false);
  const [isAdminModalVisible, setIsAdminModalVisible] = useState(false);
  const [isSuggestionsModalVisible, setIsSuggestionsModalVisible] = useState(false);
  const [isFormationModalVisible, setIsFormationModalVisible] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState(null);
  const { saveScroll: saveMarketplaceScroll, restoreScroll: restoreMarketplaceScroll } = useScrollRestore('#main-content');

  const handleOpenPlayerModal = useCallback((playerOrId) => {
    saveMarketplaceScroll();
    const id = typeof playerOrId === 'object' && playerOrId !== null ? playerOrId.Id : playerOrId;
    setSelectedPlayerId(id ? String(id) : null);
  }, [saveMarketplaceScroll]);

  const handleClosePlayerModal = useCallback(() => {
    setSelectedPlayerId(null);
    restoreMarketplaceScroll();
  }, [restoreMarketplaceScroll]);

  // Restaura automáticamente el scroll del marketplace si el modal de jugador se cierra
  const prevSelectedPlayerIdRef = useRef(selectedPlayerId);
  useEffect(() => {
    if (prevSelectedPlayerIdRef.current && !selectedPlayerId) {
      restoreMarketplaceScroll();
    }
    prevSelectedPlayerIdRef.current = selectedPlayerId;
  }, [selectedPlayerId, restoreMarketplaceScroll]);
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const statusMessageTimeoutRef = useRef(null);
  const showStatusMessage = useCallback((type, text) => {
    if (statusMessageTimeoutRef.current) clearTimeout(statusMessageTimeoutRef.current);
    setStatusMessage({ type, text });
    if (type !== 'loading') {
      statusMessageTimeoutRef.current = setTimeout(() => setStatusMessage({ type: '', text: '' }), 3000);
    }
  }, []);
  useEffect(() => () => {
    if (statusMessageTimeoutRef.current) clearTimeout(statusMessageTimeoutRef.current);
  }, []);
  const closeStatusMessage = useCallback(() => setStatusMessage({ type: '', text: '' }), []);
  const dismissSigningToast = useCallback(toastId => {
    setSigningToasts(prev => prev.filter(t => t.toastId !== toastId));
  }, []);
  const [compareList, setCompareList] = useState([]);
  const [isComparisonModalVisible, setIsComparisonModalVisible] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showInstallPopup, setShowInstallPopup] = useState(false);
  const normalizedCountryNamesById = useMemo(() => {
    const entries = Object.entries(countryMap).map(([id, name]) => [id, normalizarString(name || '')]);
    return Object.fromEntries(entries);
  }, [countryMap]);

  const [filters, setFilters] = useState(initialFilters);
  const [debouncedName, setDebouncedName] = useState(initialFilters.name);
  const [sortConfig, setSortConfig] = useState(initialSort);
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [isManagerChatVisible, setIsManagerChatVisible] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const toggleCart = useCallback(() => {
    if (modalRoute === 'cart' || isCartVisible) {
      setCartInitialTab('players');
      closeModalRoute(setIsCartVisible);
    } else {
      openModalRoute('cart');
    }
  }, [modalRoute, isCartVisible, closeModalRoute, openModalRoute]);

  const openFilters = useCallback(() => {
    if (modalRoute === 'filters' || isFiltrosModalVisible) {
      closeModalRoute(setIsFiltrosModalVisible);
    } else {
      openModalRoute('filters');
    }
  }, [modalRoute, isFiltrosModalVisible, closeModalRoute, openModalRoute]);

  const { isHelpOpen: isShortcutsHelpOpen, setIsHelpOpen: setIsShortcutsHelpOpen } = useKeyboardShortcuts({
    setActiveTab,
    openModalRoute,
    toggleCart,
    openFilters,
  });

  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [shouldPrefetchTransfers, setShouldPrefetchTransfers] = useState(false);
  const [areNotificationsWarmed, setAreNotificationsWarmed] = useState(false);
  const [activityFeed, setActivityFeed] = useState([]);
  const [incomingOffers, setIncomingOffers] = useState([]);
  const [sentOffers, setSentOffers] = useState([]);
  const [offerHistory, setOfferHistory] = useState([]);
  const prevLocksRef = useRef(null);
  const getPrivateProfileRef = useCallback((uid) => doc(db, `artifacts/${APP_ID}/users/${uid}/profile`, "data"), []);
  const getSavedFiltersCollectionRef = useCallback((uid) => collection(db, `artifacts/${APP_ID}/users/${uid}/saved_filters`), []);
  const getPublicTeamRef = useCallback((uid) => doc(db, `artifacts/${APP_ID}/public/data/teams`, uid), []);
  const getPrivateCartCollectionRef = useCallback((uid) => collection(db, `artifacts/${APP_ID}/users/${uid}/cart`), []);
  const getPrivateCartDocRef = useCallback((uid, playerId) => doc(db, `artifacts/${APP_ID}/users/${uid}/cart`, String(playerId)), []);
  const getPublicLocksCollectionRef = useCallback(() => collection(db, `artifacts/${APP_ID}/public/data/player_locks`), []);
  const getPublicTeamsCollectionRef = useCallback(() => collection(db, `artifacts/${APP_ID}/public/data/teams`), []);
  const getMarketStatusDocRef = useCallback(() => doc(db, `artifacts/${APP_ID}/public/data/config`, 'market'), []);
  const getBroadcastOverlayDocRef = useCallback(() => doc(db, `artifacts/${APP_ID}/public/data/broadcast`, 'overlay'), []);
  const getSuggestionsCollectionRef = useCallback(() => collection(db, `artifacts/${APP_ID}/public/data/suggestions`), []);
  const getManagerChatCollectionRef = useCallback(() => collection(db, `artifacts/${APP_ID}/public/data/manager_chat`), []);

  const [appError, setAppError] = useState(null);

  // Hook desacoplado de Autenticación, Roles y Mercado (Fase 2)
  const {
    user,
    userId,
    isAdmin,
    isAuthReady,
    needsGoogleLinking,
    setNeedsGoogleLinking,
    authError,
    setAuthError,
    marketStatus,
    setMarketStatus,
    handleLogout: authLogout,
  } = useAuth({
    auth,
    db,
    getPrivateProfileRef,
    getPublicTeamRef,
    getMarketStatusDocRef,
    firebaseInitializationError,
    setAppError,
    setIsLoading,
    showNotification: showStatusMessage,
  });

  // Rol en el editor PES (null = sin acceso: el usuario solo usa el mercado y el resto de la app).
  const hasPesAccess = usePesAccess(userId, isAdmin);
  // The admins' rehearsal of the youth draft: only admins read it, and it changes nothing in the market.
  const { draft: youthDraftTest } = useYouthDraft(Boolean(isAdmin), { test: true });
  // Editor de la web pública: ve solo Administración → Web pública (firestore.rules le dejan escribir solo esos textos).
  const isLeagueEditor = useLeagueEditorAccess(userId, isAdmin);

  const handleLogout = useCallback(async () => {
    try {
      await authLogout();
    } finally {
      navigate('/', { replace: true });
    }
  }, [authLogout, navigate]);

  const chatInitializedRef = useRef(false);
  const [isTransferFeedVisible, setIsTransferFeedVisible] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Router-level redirects: keep public routes clean and return logged-out users to landing.
  useEffect(() => {
    if (isAuthReady) writeSessionHint(Boolean(user));
  }, [isAuthReady, user]);

  useEffect(() => {
    if (!isAuthReady) return;

    if (location.pathname === '/financials') {
      navigate('/my-team?tab=stats', { replace: true });
      return;
    }

    const isPublicAuthRoute = location.pathname === '/' || location.pathname === '/login';
    const isPublicStandaloneRoute =
      isPublicAuthRoute ||
      location.pathname.startsWith('/team/') ||
      location.pathname.startsWith('/tactics/view/') ||
      location.pathname.startsWith('/torneo');

    if (user && isPublicAuthRoute) {
      navigate('/overview', { replace: true });
      return;
    }

    if (!user && !isPublicStandaloneRoute) {
      navigate('/', { replace: true });
    }
  }, [isAuthReady, location.pathname, navigate, user]);




  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
      // ¡AQUÍ ESTÁ LA MAGIA! Mostramos el popup automáticamente
      setShowInstallPopup(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Escape key global listener for accessible modal closing
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        // Typing in a filter or search field must never close the view or navigate away:
        // the first Escape only leaves the field.
        if (isTyping(e.target)) return;
        // An open BaseModal owns Escape (components/ui/BaseModal.jsx): its onClose may ask to keep unsaved
        // changes, and closing the route here as well ignored a cancelled confirmation.
        if (hasOpenBaseModal()) return;
        if (isShortcutsHelpOpen) {
          setIsShortcutsHelpOpen(false);
        } else if (isNotificationPanelOpen) {
          setIsNotificationPanelOpen(false);
        } else if (selectedPlayerId) {
          handleClosePlayerModal();
        } else if (isComparisonModalVisible) {
          setIsComparisonModalVisible(false);
        } else if (location.pathname.startsWith('/modal/')) {
          closeModalRoute();
        } else if (isSidebarOpen && isMobileViewport) {
          setIsSidebarOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isShortcutsHelpOpen, isNotificationPanelOpen, selectedPlayerId, handleClosePlayerModal, isComparisonModalVisible, location.pathname, closeModalRoute, isSidebarOpen, isMobileViewport]);

  // Network connection status detection (Audit section 12, 13, 20)
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showStatusMessage('success', 'Conexión restablecida con el servidor.');
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showStatusMessage]);

  useEffect(() => {
    setDebouncedName(filters.name);
  }, [filters.name]);

  // Prefetch de los modals más usados (Jugador, Comparador, Carrito, Otros Equipos,
  // Formación, Filtros) durante tiempo idle del browser, una vez que ya cargó lo
  // crítico (base de jugadores). Así, cuando el usuario realmente hace click, el
  // chunk ya está en caché y Suspense resuelve casi al instante en vez de mostrar
  // el spinner de carga. Respeta ahorro de datos / conexión lenta (ver utils/prefetch.js).
  useEffect(() => {
    if (!hasLoadedPlayerDatabase) return;
    return schedulePrefetchOnIdle([
      prefetchPlayerModal,
      prefetchComparisonModal,
      prefetchCartModal,
      prefetchTeamsModal,
      prefetchFormationModal,
      prefetchFiltrosModal,
      prefetchMarketClient,
    ]);
  }, [hasLoadedPlayerDatabase]);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
      setShowInstallPopup(false); // Cerrar popup si acepta
    }
  };

  const handleToggleCompare = useCallback((player) => {
    setCompareList(prev => {
      // 1. Si ya está en la lista, lo sacamos (toggle off)
      const exists = prev.find(p => p.Id === player.Id);
      if (exists) {
        return prev.filter(p => p.Id !== player.Id);
      }

      // 2. Si ya hay 2, no dejamos agregar más (pero no abrimos modal)
      if (prev.length >= 2) {
        showStatusMessage('error', 'Ya tenés 2 jugadores seleccionados. Sacá uno primero.');
        return prev;
      }

      // 3. Agregamos el nuevo jugador
      const newList = [...prev, player];

      // CAMBIO IMPORTANTE:
      // Si llegamos a 2, solo avisamos, NO abrimos el modal automáticamente.
      if (newList.length === 2) {
        openModalRoute('compare');
        showStatusMessage('success', 'Listo para comparar: tocá «Comparar» abajo.');
        // setIsComparisonModalVisible(true); <--- LÍNEA ELIMINADA
      }

      return newList;
    });
  }, [openModalRoute, showStatusMessage]);

  const handleRemoveCompareItem = useCallback((playerId) => {
    setCompareList(prev => prev.filter(p => p.Id !== playerId));
  }, []);


  const { cart, isCartSynced, playerLocks, isLocksLoaded, isLocksSynced, allTeams, isTeamsLoaded, userProfile, teamsStatus, locksStatus, retryFirebaseData } = useFirebaseData(
    userId, isAuthReady, getPrivateCartCollectionRef, getPublicLocksCollectionRef, getPublicTeamsCollectionRef, getPrivateProfileRef, setAppError, setIsLoading, showStatusMessage,
    { isAdmin: Boolean(isAdmin) });

  const playerById = useMemo(() => {
    const map = new Map();
    allPlayers.forEach((player) => {
      map.set(String(player.Id), player);
    });
    return map;
  }, [allPlayers]);

  // player_locks manda: el carrito privado, el presupuesto del perfil y la plantilla pública se alinean con él.
  const { needsCatalog: squadNeedsCatalog } = useSquadSync({
    userId, userProfile, cart, isCartSynced, playerLocks, isLocksSynced, allTeams, playerById,
    getPrivateCartDocRef, getPrivateProfileRef, getPublicTeamRef,
  });

  // Mercado programado (ventanas de franquicia y general con apertura y cierre): el estado se recalcula en el
  // instante en que una ventana abre o cierra. setTimeout acepta hasta ~24,8 días; más lejos, se reprograma.
  const [marketClock, setMarketClock] = useState(0);
  // marketClock in the deps is the tick that re-reads the clock at each change.
  const marketState = useMemo(() => marketStateAt(marketStatus), [marketStatus, marketClock]);
  const nextMarketChangeAt = nextMarketChange(marketState)?.getTime() ?? null;
  useEffect(() => {
    if (!nextMarketChangeAt) return undefined;
    const wait = Math.max(0, nextMarketChangeAt - Date.now());
    const timer = setTimeout(() => setMarketClock(tick => tick + 1), Math.min(wait + 500, 2147483000));
    return () => clearTimeout(timer);
  }, [nextMarketChangeAt]);
  // The config with the status it has right now ('open', 'FranchiseMarket' or 'closed'): what every view reads.
  const effectiveMarket = useMemo(() => ({ ...marketStatus, status: marketState.status }), [marketStatus, marketState.status]);
  // Same rule as the server (supabase/functions/_shared/market.js). Closed, managers don't enter the draft
  // (MarketClosedScreen); admins and early access do.
  const isMarketOpen = isMarketOpenFor(marketStatus, allTeams?.[userId], isAdmin);
  const shouldLoadPlayerDatabase = useMemo(() => {
    if (location.pathname.startsWith('/team/') || location.pathname.startsWith('/tactics/view/')) {
      return false;
    }
    if (location.pathname === '/' || location.pathname === '/login') return false;
    const tabsThatNeedPlayers = new Set(['Marketplace', 'My Team', 'Tactics', 'Scouting', 'Other Teams']);
    const modalsThatNeedPlayers = new Set(['filters', 'cart', 'teams', 'compare']);
    return tabsThatNeedPlayers.has(activeTab) || modalsThatNeedPlayers.has(modalRoute) || Boolean(selectedPlayerId) || compareList.length > 0
      || squadNeedsCatalog || isCatalogRequested;
  }, [activeTab, compareList.length, location.pathname, modalRoute, selectedPlayerId, squadNeedsCatalog, isCatalogRequested]);

  const dismissedNotifIdsRef = useRef(new Set(
    (() => {
      try {
        return JSON.parse(sessionStorage.getItem('dismissed_notif_ids') || '[]');
      } catch {
        return [];
      }
    })()
  ));

  const addNotification = useCallback((notification) => {
    const id = notification.id || `${notification.category || notification.type || 'notif'}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (dismissedNotifIdsRef.current.has(id)) return;

    setNotifications(prev => {
      if (prev.some(n => n.id === id)) return prev;
      return [{ ...notification, id, read: notification.read === true, createdAt: notification.createdAt || new Date().toISOString() }, ...prev].slice(0, 40);
    });
  }, []);

  const handleNotificationClick = useCallback((notification) => {
    if (!notification) return;

    // 1. Marcar como leída
    setNotifications(prev => prev.map(item => item.id === notification.id ? { ...item, read: true } : item));

    // 2. Jugador específico
    if (notification.playerId) {
      handleOpenPlayerModal(notification.playerId);
      return;
    }

    // 3. Pestaña específica de Gestión de Equipo (CartModal)
    if (notification.targetTab) {
      if (['offers', 'sent', 'history', 'players'].includes(notification.targetTab)) {
        navigate(`/my-team?tab=${notification.targetTab}`);
        return;
      }
    }

    // 4. Ofertas y traspasos
    if (['offer', 'proposal'].includes(notification.type) || notification.category === 'offer' || notification.category === 'proposal') {
      const isSent = notification.isSent || notification.status === 'countered';
      navigate(`/my-team?tab=${isSent ? 'sent' : 'offers'}`);
      return;
    }

    if (notification.type === 'transfer' || notification.category === 'transfer') {
      if (notification.targetModal === 'cart' || notification.action === 'cart') {
        navigate('/my-team?tab=history');
      } else {
        openModalRoute('transfers');
      }
      return;
    }

    // 5. Modal específico
    if (notification.targetModal) {
      openModalRoute(notification.targetModal);
      return;
    }

    // 6. Chat de Managers
    if (notification.category === 'chat' || notification.type === 'chat') {
      openModalRoute('chat');
      return;
    }

    // 7. Torneo y Partidos
    if (notification.category === 'tournament' || notification.type === 'tournament' || notification.type === 'match_result') {
      // The tournament tab, for everyone: /modal/tournament is the admin editor and rendered nothing for managers.
      navigate('/tournament');
      return;
    }

    // 8. Alertas del sistema
    if (notification.id === 'system-low-budget' || notification.category === 'finance') {
      navigate('/my-team?tab=stats');
      return;
    }

    if (notification.id === 'system-market-closed') {
      navigate('/marketplace');
      return;
    }

    // 9. Ruta personalizada
    if (notification.targetPath) {
      navigate(notification.targetPath);
      return;
    }

    // 10. Fallback contextual
    if (notification.time === 'Traspaso' || String(notification.time || '').includes('Oferta') || String(notification.text || '').includes('TRASPASO')) {
      navigate('/my-team?tab=offers');
      return;
    }
  }, [navigate, openModalRoute]);

  const handleToastClick = useCallback((toast) => {
    if (!toast) return;
    if (toast.playerId) {
      handleOpenPlayerModal(toast.playerId);
    } else {
      openModalRoute('transfers');
    }
  }, [handleOpenPlayerModal, openModalRoute]);

  // 3. CARGA DE DATOS OPTIMIZADA (CORREGIDO)
  const retryPlayerCatalog = useCallback(() => {
    setPlayersLoadError('');
    setCountriesLoadError('');
    setAllPlayers([]);
    setCountryMap({});
    setHasLoadedPlayerDatabase(false);
    setCatalogReloadKey(previous => previous + 1);
  }, []);

  useEffect(() => {
    if (!shouldLoadPlayerDatabase || hasLoadedPlayerDatabase) return;
    let isCancelled = false;

    // Catálogo compacto (utils/playerCatalog.js): ~9 MB en vez de ~60 MB y una sola pasada para filtrar
    // glitcheados y normalizar (mismo filtro que el catálogo del servidor, scripts/build-market-catalog.mjs).
    Promise.all([fetchRawPlayers(), fetchPlayerClubs()])
      .then(([data, clubs]) => {
        if (isCancelled) return;
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error('El catálogo no contiene jugadores.');
        }
        setPlayersLoadError('');
        setClubIndex(clubs);
        setAllPlayers(withClubs(buildMarketPlayers(data), clubs));
        setHasLoadedPlayerDatabase(true);
      })
      .catch((err) => {
        if (isCancelled) return;
        console.error("Error cargando jugadores.json:", err);
        setAllPlayers([]);
        setPlayersLoadError('No se pudo cargar la base de jugadores. Revisá tu conexión e intentá nuevamente.');
      });

    fetch('/paises.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Países no disponibles (${res.status})`);
        return res.json();
      })
      .then((data) => {
        if (isCancelled) return;
        setCountriesLoadError('');
        setCountryMap(data);
      })
      .catch((err) => {
        if (isCancelled) return;
        console.error("Error cargando paises.json:", err);
        setCountryMap({});
        setCountriesLoadError('No se pudieron cargar los países. Algunas banderas/filtros pueden verse limitados.');
      });

    return () => { isCancelled = true; };
  }, [catalogReloadKey, hasLoadedPlayerDatabase, shouldLoadPlayerDatabase]);



  useEffect(() => {

    // Metadata changes let the server confirm a missing doc the cache already reported; a cache-only miss (offline,
    // nothing cached) is not proof that there is no tournament.
    const unsubTournament = onSnapshot(getTournamentDocRef(), { includeMetadataChanges: true },
      (docSnapshot) => {
        if (docSnapshot.exists()) {
          setTournamentData(docSnapshot.data());
          setTournamentStatus('ready');
        } else if (!docSnapshot.metadata.fromCache) {
          setTournamentData(null);
          setTournamentStatus('missing');
        }
      },
      (error) => {
        setTournamentStatus('error');
        handleListenerError(error, "Tournament Data", showStatusMessage, {
          onPermissionDenied: () => {
            setIsLoading(false);
            setAppError("Sin permisos para cargar Tournament Data");
          }
        });
      }
    );
    return () => unsubTournament();
  }, [getTournamentDocRef, showStatusMessage, tournamentRetryKey]);

  useEffect(() => {
    const unsubscribeBroadcast = onSnapshot(getBroadcastOverlayDocRef(),
      (docSnapshot) => {
        if (docSnapshot.exists()) {
          setBroadcastOverlayData({ ...DEFAULT_BROADCAST_OVERLAY, ...docSnapshot.data() });
        } else {
          setBroadcastOverlayData(DEFAULT_BROADCAST_OVERLAY);
        }
      },
      (error) => {
        handleListenerError(error, "Broadcast Overlay", showStatusMessage);
      }
    );
    return () => unsubscribeBroadcast();
  }, [getBroadcastOverlayDocRef, showStatusMessage]);




  // Guarda una edición del torneo (services/tournamentService.js: transacción que fusiona con lo guardado mientras
  // tanto, recalcula tabla, fecha suiza y copas, y publica las noticias). `base` = el torneo al empezar a editar.
  // Devuelve el resultado: TournamentModal solo sale del modo edición con ok.
  const handleUpdateTournament = async (edited, { base = null } = {}) => {
    if (!isAdmin) return { ok: false, error: 'Solo el admin guarda el torneo.' };
    try {
      const result = await saveTournamentEdit({ base, edited });
      if (!result.ok) {
        showStatusMessage('error', result.error);
        return result;
      }
      const extra = result.generatedRound ? ` Se armó la ${result.generatedRound}.` : '';
      showStatusMessage('success', `Torneo actualizado correctamente.${extra}`);
      return result;
    } catch (e) {
      console.error(e);
      const error = 'No se pudo guardar el torneo. Tus cambios siguen en pantalla; probá de nuevo.';
      showStatusMessage('error', error);
      return { ok: false, error };
    }
  };

  // Devuelve si se guardó. `successMessage` permite un aviso específico (p. ej. "partido al aire").
  const handleUpdateBroadcastOverlay = async (newData, successMessage = 'Overlay OBS actualizado.') => {
    if (!isAdmin) return false;
    try {
      await setDoc(getBroadcastOverlayDocRef(), newData, { merge: true });
      showStatusMessage('success', successMessage);
      return true;
    } catch (e) {
      console.error(e);
      showStatusMessage('error', 'Error al guardar overlay OBS.');
      return false;
    }
  };

  // Tournament components moved to ./components/TournamentModal.jsx





  // The catalog is sorted once per sort option and the filters walk that list: Array#sort is stable, so the result
  // is the same as filtering first and sorting after, without re-sorting 27k players on every filter click.
  const sortedPlayers = useMemo(() => sortMarketPlayers(allPlayers, sortConfig), [allPlayers, sortConfig]);
  // Filter clicks update the dialog at once; the recount and the result list follow when React has a moment.
  const deferredFilters = useDeferredValue(filters);
  const filteredPlayers = useMemo(() => {
    let players = sortedPlayers;
    const f = deferredFilters;
    const gruposSeleccionados = Object.keys(f.grupos).filter(k => f.grupos[k]);
    // Only filterable skills: a filter saved while the COM styles were offered may still have one switched on.
    const selectedSkills = FILTER_SKILL_KEYS.filter(skill => f.skills?.[skill]);
    const normalizedCountry = normalizarString(f.country);
    // Filters saved before «Juega de» existed do not have these fields.
    const versatilePos = f.versatilePos || [];
    const versatileLevel = f.versatileLevel || 2;

    // Usamos el nombre con debounce para que no filtre en cada letra
    const searchName = normalizarString(debouncedName);

    if (f.wishlistOnly) {
      const wishlist = userProfile?.wishlist || [];
      players = players.filter(p => wishlist.includes(p.Id));
    }

    // Only the filters that are set become checks, so each player runs just those. With none set the sorted list is
    // returned as is. An empty or missing field means «not set».
    const isSet = v => v !== '' && v !== undefined && v !== null;
    const checks = [];
    if (effectiveMarket.status === 'FranchiseMarket') checks.push(isFranchiseEligible);
    if (draftBlockedIds.size) checks.push(p => !draftBlockedIds.has(String(p.Id)));
    if (f.region) checks.push(p => getRegionById(p.Country1) === f.region);
    if (f.league) checks.push(p => p.Liga === f.league);
    if (f.club) {
      const club = normalizarString(f.club);
      checks.push(p => Boolean(p.Club) && normalizarString(p.Club).includes(club));
    }
    [['OVR_CALCULADO', 'ovr'], ['Age', 'age'], ['Precio', 'price']].forEach(([field, name]) => {
      if (isSet(f[`${name}Min`])) { const min = parseInt(f[`${name}Min`], 10); checks.push(p => p[field] >= min); }
      if (isSet(f[`${name}Max`])) { const max = parseInt(f[`${name}Max`], 10); checks.push(p => p[field] <= max); }
    });
    if (isSet(f.id)) checks.push(p => String(p.Id).includes(f.id));
    if (searchName !== '') checks.push(p => Boolean(p.searchableName && p.searchableName.includes(searchName)));
    if (isSet(f.pos)) checks.push(p => p.POS_NOMBRE === f.pos);
    if (isSet(f.country)) {
      checks.push(p => (normalizedCountryNamesById[p.Country1] || '').includes(normalizedCountry)
        || (normalizedCountryNamesById[p.Country2] || '').includes(normalizedCountry));
    }
    if (gruposSeleccionados.length) checks.push(p => gruposSeleccionados.includes(p.Grupo));
    if (isSet(f.playingStyle)) checks.push(p => p.PlayingStyle === f.playingStyle);
    if (isSet(f.foot)) checks.push(p => p.Foot === f.foot);
    if (isSet(f.injuryMin)) { const min = Number(f.injuryMin); checks.push(p => (Number(p.InjuryResistance) || 1) >= min); }
    if (versatilePos.length) {
      // Same rule as matchesVersatility, with the AptitudeXX field names built once instead of per player.
      const fields = versatilePos.map(pos => `Aptitude${pos}`);
      checks.push(p => fields.every(field => (p[field] || 0) >= versatileLevel));
    }
    if (selectedSkills.length) checks.push(p => selectedSkills.every(skill => p[skill]));
    for (const k of ALL_DETAILED_STAT_KEYS) {
      const min = f[`${k}Min`], max = f[`${k}Max`];
      if (isSet(min) || isSet(max)) {
        const minVal = isSet(min) ? parseInt(min, 10) : -Infinity;
        const maxVal = isSet(max) ? parseInt(max, 10) : Infinity;
        checks.push(p => { const val = p[k] || 0; return val >= minVal && val <= maxVal; });
      }
    }

    if (checks.length === 0) return players;
    return players.filter(p => {
      for (let i = 0; i < checks.length; i++) if (!checks[i](p)) return false;
      return true;
    });
  }, [sortedPlayers, deferredFilters, normalizedCountryNamesById, userProfile?.wishlist, effectiveMarket, debouncedName, draftBlockedIds]);

  const resetFilters = useCallback(() => {
    setFilters(prev => ({ ...initialFilters, name: prev.name }));
  }, []);

  // Un documento privado atrasado no debe mantener a un jugador vendido en la UI
  // ni descontar su valor del presupuesto mientras se completa la limpieza.
  const ownedCart = useMemo(() => {
    if (!userId || !playerLocks) return cart;
    return cart.filter(player => {
      const lock = playerLocks[String(player.Id)];
      return !lock || !lock.lockedBy || lock.lockedBy === userId;
    });
  }, [cart, playerLocks, userId]);

  // Precio en millones para el presupuesto: el del catálogo (igual que el servidor) si ya cargó; si no, el
  // que quedó en la copia del carrito.
  const priceOfPlayer = useCallback((playerId) => {
    if (allPlayers.length) return playerById.get(String(playerId))?.Precio ?? 0;
    return cart.find(player => String(player.Id) === String(playerId))?.Precio ?? 0;
  }, [allPlayers.length, playerById, cart]);

  // Hook desacoplado de Finanzas y Presupuesto (Fase 2)
  const {
    budgetBase,
    budgetStatus,
    totalCartCost,
    committedInOffers,
    remainingBudget,
    budgetPercent,
    showBudgetAlert,
    setShowBudgetAlert,
  } = useBudget({
    userProfile,
    baseBudget: allTeams?.[userId]?.budget,
    playerLocks,
    userId,
    sentOffers,
    priceOf: priceOfPlayer,
    pricesKnown: !squadNeedsCatalog,
    locksStatus,
  });

  const wishlistSet = useMemo(() => {
    return new Set(userProfile?.wishlist || []);
  }, [userProfile?.wishlist]);

  const comparingIdsSet = useMemo(() => {
    return new Set(compareList.map(player => player.Id));
  }, [compareList]);


  // --- ACTIVITY FEED: Detectar fichajes en tiempo real ---
  const isLocksInitializedRef = useRef(false);
  const seenSigningsRef = useRef(new Set());
  useEffect(() => {
    if (!isLocksLoaded || !playerLocks || !allPlayers || allPlayers.length === 0) return;
    const prev = prevLocksRef.current;
    if (!isLocksInitializedRef.current || prev === null) {
      // Primera carga real, solo guardar referencia sin emitir alertas retroactivas
      prevLocksRef.current = { ...playerLocks };
      Object.entries(playerLocks).forEach(([pId, lock]) => {
        seenSigningsRef.current.add(`${pId}-${lock.lockedBy || 'locked'}`);
      });
      isLocksInitializedRef.current = true;
      return;
    }
    const newEvents = [];
    // Detectar NUEVOS fichajes (locks que no existían antes)
    Object.entries(playerLocks).forEach(([playerId, lockData]) => {
      const lockKey = `${playerId}-${lockData.lockedBy || 'locked'}`;
      if (!prev[playerId] && !seenSigningsRef.current.has(lockKey)) {
        seenSigningsRef.current.add(lockKey);
        const player = playerById.get(String(playerId));
        if (player) {
          const toastId = `toast-${playerId}-${lockData.lockedBy || Date.now()}`;

          newEvents.push({
            id: toastId,
            type: 'signing',
            playerName: player.Name,
            teamName: lockData.teamName || 'Equipo',
            ovr: player.OVR_CALCULADO,
            pos: player.POS_NOMBRE,
            price: player.Precio,
            timestamp: new Date(),
          });

          // Mostrar toast interactivo solo si lo fichó un rival
          if (lockData.lockedBy && lockData.lockedBy !== userId) {
            setSigningToasts(prevToasts => [
              {
                toastId,
                playerId: player.Id,
                playerName: player.Name,
                teamName: lockData.teamName || 'Equipo',
                ovr: player.OVR_CALCULADO,
                pos: player.POS_NOMBRE,
              },
              ...prevToasts.filter(t => t.toastId !== toastId)
            ].slice(0, 2));

            setTimeout(() => {
              setSigningToasts(prevToasts => prevToasts.filter(t => t.toastId !== toastId));
            }, 4000);

            // Si lo fichó un rival, agregamos notificación con ID determinístico
            addNotification({
              id: `signing-${playerId}-${lockData.lockedBy}`,
              category: 'transfer',
              type: 'transfer',
              playerId: player.Id,
              text: `${lockData.teamName || 'Un rival'} fichó a ${player.Name} (media ${player.OVR_CALCULADO}) por ${formatPriceShort(player.Precio)}.`,
              time: 'Fichaje en vivo',
              targetModal: 'transfers',
            });
          }
        }
      }
    });
    // Detectar LIBERACIONES (locks que ya no existen)
    Object.entries(prev).forEach(([playerId, lockData]) => {
      if (!playerLocks[playerId]) {
        const player = playerById.get(String(playerId));
        if (player) {
          newEvents.push({
            id: `${playerId}-${Date.now()}-release`,
            type: 'release',
            playerName: player.Name,
            teamName: lockData.teamName || 'Equipo',
            ovr: player.OVR_CALCULADO,
            pos: player.POS_NOMBRE,
            timestamp: new Date(),
          });
        }
      }
    });
    if (newEvents.length > 0) {
      setActivityFeed(prev => [...newEvents, ...prev].slice(0, 30)); // Keep last 30
    }
    prevLocksRef.current = { ...playerLocks };
  }, [isLocksLoaded, playerLocks, allPlayers, playerById, userId, addNotification]);

  // Transfer proposals listener — listens for incoming trade offers
  const offersInitializedRef = useRef(false);
  useEffect(() => {
    if (!userId) {
      offersInitializedRef.current = false;
      return;
    }
    const q = query(
      collection(db, `artifacts/${APP_ID}/public/data/offers`),
      or(
        where("targetTeamId", "==", userId),
        where("senderId", "==", userId)
      )
    );
    const unsub = onSnapshot(q,
      (snap) => {
        const incoming = [];
        const sent = [];
        const history = [];
        snap.forEach(doc => {
          const data = { id: doc.id, ...doc.data() };
          if (data.status === 'pending' || data.status === 'countered') {
            if ((data.targetTeamId === userId && data.status === 'pending') || (data.senderId === userId && data.status === 'countered')) {
              incoming.push(data);
            }
            if ((data.senderId === userId && data.status === 'pending') || (data.targetTeamId === userId && data.status === 'countered')) {
              sent.push(data);
            }
          } else if (['accepted', 'rejected', 'withdrawn'].includes(data.status)) {
            history.push(data);
          }
        });
        setIncomingOffers(incoming);
        setSentOffers(sent);
        setOfferHistory(history);

        // Evitar disparar notificaciones para ofertas preexistentes al conectar
        if (!offersInitializedRef.current) {
          offersInitializedRef.current = true;
          return;
        }

        snap.docChanges().forEach(change => {
          const data = change.doc.data();
          if (change.type === 'added') {
            if ((data.targetTeamId === userId && data.status === 'pending') || (data.senderId === userId && data.status === 'countered')) {
              addNotification({
                id: `offer-incoming-${change.doc.id}`,
                category: 'transfer',
                type: 'offer',
                offerId: change.doc.id,
                playerId: data.playerId,
                targetTab: 'offers',
                text: `Oferta de traspaso: ${data.senderTeamName || 'Un rival'} ofrece ${formatPriceShort((data.status === 'countered' ? data.counterAmount : data.offerAmount) / 1000000)} por ${data.playerName}.${data.message ? ` "${data.message}"` : ''}`,
                time: 'Oferta recibida',
                read: false,
              });
            }
          }
          if (change.type === 'modified') {
            // Notify sender when their offer is rejected
            if (data.status === 'rejected' && data.senderId === userId) {
              addNotification({
                id: `offer-rejected-${change.doc.id}`,
                category: 'transfer',
                type: 'warning',
                offerId: change.doc.id,
                playerId: data.playerId,
                targetTab: 'sent',
                text: `${data.rejectedBy || 'Un rival'} rechazó tu oferta por ${data.playerName}.`,
                time: 'Oferta rechazada',
                read: false,
              });
            }
            // Notify seller when their offer is accepted
            if (data.status === 'accepted' && data.targetTeamId === userId) {
              addNotification({
                id: `transfer-sale-${change.doc.id}`,
                category: 'transfer',
                type: 'transfer',
                offerId: change.doc.id,
                playerId: data.playerId,
                targetTab: 'history',
                // The accepted amount is the last history entry (market function): counterAmount stays from an
                // earlier counter after a new offer, so `counterAmount || offerAmount` showed a stale price.
                text: `Venta confirmada: ${data.playerName} fue transferido a ${data.senderTeamName || 'otro equipo'} por ${formatPriceShort((data.history?.at(-1)?.amount ?? data.offerAmount ?? 0) / 1000000)}.`,
                time: 'Traspaso completado',
                read: false,
              });
            }
            // Notify buyer when their offer is accepted
            if (data.status === 'accepted' && data.senderId === userId) {
              addNotification({
                id: `transfer-bought-${change.doc.id}`,
                category: 'transfer',
                type: 'offer',
                offerId: change.doc.id,
                playerId: data.playerId,
                targetTab: 'players',
                text: `Traspaso aceptado: ${data.playerName} ahora está en tu equipo.`,
                time: 'Fichaje exitoso',
                read: false,
              });
            }
            // Notify when counter-offer received
            if (data.status === 'countered' && data.senderId === userId) {
              addNotification({
                id: `offer-counter-${change.doc.id}`,
                category: 'transfer',
                type: 'offer',
                offerId: change.doc.id,
                playerId: data.playerId,
                targetTab: 'sent',
                text: `${data.counterBy || 'Un rival'} te envió una contraoferta de ${formatPriceShort((data.counterAmount || 0) / 1000000)} por ${data.playerName}.`,
                time: 'Contraoferta recibida',
                read: false,
              });
            }
          }
        });
      },
      (error) => {
        handleListenerError(error, "Offers", showStatusMessage);
      }
    );
    return () => unsub();
  }, [userId, addNotification, showStatusMessage]);

  // "Desde tu última visita": the live notifications above skip the first snapshot, so what the other clubs did
  // while this manager was away was never shown. Once offers and profile are loaded, it is rebuilt from the
  // offers' history after profile.lastSeenAt (utils/missedEvents.js); opening the panel moves lastSeenAt.
  const missedShownRef = useRef(false);
  useEffect(() => {
    if (missedShownRef.current || !userId || !userProfile || !offersInitializedRef.current) return;
    missedShownRef.current = true;
    const byId = new Map([...incomingOffers, ...sentOffers, ...offerHistory].map(offer => [offer.id, offer]));
    missedOfferNotifications([...byId.values()], userId, Number(userProfile.lastSeenAt))
      .reverse() // addNotification puts each one first: oldest first leaves the newest on top
      .forEach(addNotification);
  }, [userId, userProfile, incomingOffers, sentOffers, offerHistory, addNotification]);
  useEffect(() => {
    if (!isNotificationPanelOpen || !userId) return;
    setDoc(getPrivateProfileRef(userId), { lastSeenAt: Date.now() }, { merge: true })
      .catch(error => console.error('No se pudo guardar la última visita:', error));
  }, [isNotificationPanelOpen, userId, getPrivateProfileRef]);

  useEffect(() => {
    if (!userProfile) return;

    const systemNotifs = [];

    // Alerta 1: Presupuesto Bajo (Menos de 10M) - solo si no fue descartada
    if (budgetStatus === 'ready' && remainingBudget < 10000000 && remainingBudget > 0 && !dismissedNotifIdsRef.current.has('system-low-budget')) {
      systemNotifs.push({
        id: 'system-low-budget',
        category: 'system',
        type: 'warning',
        text: 'Tu presupuesto es bajo: quedan menos de $10M.',
        time: 'Finanzas',
      });
    }

    // Alerta 2: Mercado Cerrado - solo si no fue descartada
    if (effectiveMarket.status === 'closed' && !dismissedNotifIdsRef.current.has('system-market-closed')) {
      systemNotifs.push({
        id: 'system-market-closed',
        category: 'system',
        type: 'info',
        text: 'El mercado está cerrado actualmente.',
        time: 'Info',
      });
    }

    setNotifications(prev => {
      const prevReadMap = new Map(prev.map(n => [n.id, n.read]));
      const updatedSystem = systemNotifs.map(n => ({
        ...n,
        read: prevReadMap.has(n.id) ? prevReadMap.get(n.id) : false
      }));
      const nonSystem = prev.filter(notif => notif.category !== 'system');
      return [...updatedSystem, ...nonSystem].slice(0, 40);
    });
  }, [remainingBudget, budgetStatus, effectiveMarket.status, userProfile]);

  useEffect(() => {
    if (!isAuthReady || !userId) {
      setChatMessages([]);
      chatInitializedRef.current = false;
      return;
    }

    // 40 messages: each opening of the draft reads them all (Spark quota); older ones are rarely scrolled to.
    const chatQuery = query(getManagerChatCollectionRef(), orderBy('createdAt', 'desc'), limit(40));
    const unsub = onSnapshot(chatQuery,
      (snap) => {
        const messages = snap.docs
          .map(docSnap => ({ id: docSnap.id, ...docSnap.data() }))
          .reverse();
        setChatMessages(messages);

        if (!chatInitializedRef.current) {
          chatInitializedRef.current = true;
          return;
        }

        snap.docChanges().forEach(change => {
          if (change.type !== 'added') return;
          const message = { id: change.doc.id, ...change.doc.data() };
          if (message.senderId === userId) return;

          const mentionedMe = Array.isArray(message.mentionedTeamIds) && message.mentionedTeamIds.includes(userId);
          if (!mentionedMe && !message.transferIntent) return;

          const type = message.transferIntent ? 'warning' : 'info';
          const label = message.transferIntent ? 'Chat / Traspaso' : 'Chat';
          const prefix = mentionedMe ? `${message.senderTeamName || 'Un mánager'} te menciono` : `${message.senderTeamName || 'Un mánager'} hablo de traspasos`;
          addNotification({
            id: `chat-${message.id}`,
            category: 'chat',
            type,
            text: `${prefix}: "${String(message.text || '').slice(0, 110)}${String(message.text || '').length > 110 ? '...' : ''}"`,
            time: label
          });
          setUnreadChatCount(prev => prev + 1);
        });
      },
      (error) => {
        handleListenerError(error, "Manager Chat", showStatusMessage);
      }
    );

    return () => unsub();
  }, [isAuthReady, userId, getManagerChatCollectionRef, addNotification, showStatusMessage]);

  useEffect(() => {
    if (isManagerChatVisible || modalRoute === 'chat') setUnreadChatCount(0);
  }, [isManagerChatVisible, modalRoute]);

  const handleSendChatMessage = useCallback(async (text, gifUrl = '') => {
    if (!userId || !userProfile) return false;
    try {
      const mentionedTeamIds = getMentionedTeamIds(text, allTeams, userId);
      await addDoc(getManagerChatCollectionRef(), {
        text,
        gifUrl,
        senderId: userId,
        senderTeamName: userProfile.teamName || 'Manager',
        senderLogoUrl: userProfile.logoUrl || DEFAULT_LOGO,
        mentionedTeamIds,
        transferIntent: hasTransferIntent(text),
        createdAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      console.error('Error sending manager chat message:', error);
      showStatusMessage('error', 'No se pudo enviar el mensaje.');
      return false;
    }
  }, [userId, userProfile, allTeams, getManagerChatCollectionRef, showStatusMessage]);

  const toggleWishlist = useCallback(async (playerId) => {
    if (!userId || !userProfile) return;
    try {
      const currentWishlist = userProfile.wishlist || [];
      const isWishlisted = currentWishlist.includes(playerId);
      const newWishlist = isWishlisted
        ? currentWishlist.filter(id => id !== playerId)
        : [...currentWishlist, playerId];

      const profileRef = getPrivateProfileRef(userId);
      await setDoc(profileRef, { wishlist: newWishlist }, { merge: true });
    } catch (error) {
      console.error('Error al actualizar wishlist:', error);
      showStatusMessage('error', 'Error al actualizar favoritos.');
    }
  }, [userId, userProfile, getPrivateProfileRef, showStatusMessage]);

  const handleAddToCart = useCallback(async (player, isFranchise = false) => {
    if (!userId || !userProfile) {
      showStatusMessage('error', 'Debes iniciar sesión para fichar jugadores.');
      return false;
    }
    if (!isMarketOpen) {
      showStatusMessage('error', 'El mercado está cerrado.');
      return false;
    }
    if (!isFranchise && effectiveMarket.status === 'FranchiseMarket') {
      showStatusMessage('error', 'Solo se permiten fichajes de Jugadores Franquicia en este momento.');
      return false;
    }
    if (isFranchise) {
      if (userProfile.franchisePlayerUsed) {
        showStatusMessage('error', 'Ya has utilizado tu ficha de Jugador Franquicia esta temporada.');
        return false;
      }
      if (!isFranchiseEligible(player)) {
        showStatusMessage('error', `El jugador no cumple los requisitos de Jugador Franquicia (${FRANCHISE_RULE_TEXT}).`);
        return false;
      }
    }

    const playerCost = isFranchise ? 0 : player.Precio * 1000000;

    if (!isFranchise && remainingBudget < playerCost) {
      showStatusMessage('error', 'No tenés presupuesto suficiente (incluyendo ofertas comprometidas).');
      return false;
    }
    if (playerLocks[player.Id]) {
      showStatusMessage('error', 'Este jugador ya está bloqueado por otro equipo.');
      return false;
    }
    if (draftBlockedIds.has(String(player.Id))) {
      showStatusMessage('error', 'Este jugador está en el draft de promesas: no se ficha en el mercado.');
      return false;
    }

    showStatusMessage('loading', `Fichando a ${player.Name}...`);

    try {
      // El servidor valida precio, presupuesto, mercado y franquicia, y escribe lock, perfil y feed.
      await signPlayerOnServer({ playerId: player.Id, isFranchise: Boolean(isFranchise) });
    } catch (e) {
      console.error('Error al fichar: ', e);
      showStatusMessage('error', e?.message || 'No se pudo añadir al jugador.');
      return false;
    }

    // La copia privada del carrito la crea useSquadSync cuando llega el lock: escribirla antes la dejaría
    // sin lock un instante y la sincronización la borraría.
    showStatusMessage('success', `¡${player.Name} fichado exitosamente!`);
    return true;
  }, [userId, userProfile, remainingBudget, playerLocks, effectiveMarket, isMarketOpen, showStatusMessage, draftBlockedIds]);

  // Players being released right now: a second click on the same row neither reopens the dialog nor
  // sends a request the server would reject.
  const [releasingIds, setReleasingIds] = useState(() => new Set());
  const releasingIdsRef = useRef(new Set());
  const setReleasing = useCallback((playerId, isReleasing) => {
    const next = new Set(releasingIdsRef.current);
    if (isReleasing) next.add(playerId); else next.delete(playerId);
    releasingIdsRef.current = next;
    setReleasingIds(next);
  }, []);

  const handleRemoveFromCart = useCallback(async (player, { confirmed: alreadyConfirmed = false } = {}) => {
    if (!userId || !player) return;
    if (!isMarketOpen) {
      showStatusMessage('error', 'El mercado está cerrado: los jugadores se liberan cuando abra.');
      return;
    }
    const playerId = String(player.Id);
    if (releasingIdsRef.current.has(playerId)) return;
    setReleasing(playerId, true);

    try {
      // The server frees the player's catalog price (supabase/functions/_shared/budget.js), so that is the refund.
      const refund = Math.round((Number(priceOfPlayer(playerId)) || 0) * 1000000);
      const money = formatMoney;
      const confirmed = alreadyConfirmed || await confirmAction({
        title: '¿Liberar al jugador?',
        player,
        amount: refund > 0 ? `+${money(refund)}` : undefined,
        message: 'Sale de tu plantel y vuelve al mercado: cualquier mánager lo puede fichar.',
        details: refund > 0
          ? [`Recuperás ${money(refund)}`, `Disponible: ${money(remainingBudget)} → ${money(remainingBudget + refund)}`]
          : undefined,
        confirmLabel: 'Liberar',
      });
      if (!confirmed) return;

      showStatusMessage('loading', `Liberando a ${player.Name}...`);
      // El servidor borra lock, carrito, el fichaje del feed y la plantilla pública, y cierra las ofertas
      // abiertas por el jugador (antes quedaban reteniendo el dinero de los compradores).
      await releasePlayerOnServer({ playerId: player.Id });
      showStatusMessage('success', `${player.Name} eliminado de tu equipo.`);
    } catch (e) {
      console.error('Error al liberar al jugador: ', e);
      showStatusMessage('error', e?.message || 'No se pudo liberar al jugador.');
    } finally {
      setReleasing(playerId, false);
    }
  }, [userId, isMarketOpen, showStatusMessage, priceOfPlayer, remainingBudget, setReleasing]);

  const handleOpenPlayerFromCart = (player) => {
    handleOpenPlayerModal(player.Id);
    setIsCartVisible(false);
  };


  const selectedPlayer = useMemo(() => {
    if (!selectedPlayerId) return null;
    return allPlayers.find(p => String(p.Id) === String(selectedPlayerId));
  }, [selectedPlayerId, allPlayers]);

  const uniquePositions = useMemo(() => {
    const posSet = new Set(allPlayers.map(p => p.POS_NOMBRE));
    return Array.from(posSet).sort();
  }, [allPlayers]);

  const sortedCountries = useMemo(() => {
    return Object.entries(countryMap)
      .filter(([id, name]) => id !== "0")
      .sort(([, nameA], [, nameB]) => nameA.localeCompare(nameB));
  }, [countryMap]);


  const uniquePlayingStyles = useMemo(() => {
    const styleSet = new Set(allPlayers.map(p => p.PlayingStyle).filter(Boolean));
    return Array.from(styleSet).sort();
  }, [allPlayers]);


  // ── SMART RECOMMENDATION ENGINE ──
  // NOTE: `recommendations` removed — was dead code (never used in JSX).
  // Only `smartRecommendations` below is used.

  const [smartRecommendations, setSmartRecommendations] = useState([]);

  useEffect(() => {
    if (activeTab !== 'Marketplace' || !allPlayers.length || !userProfile) {
      setSmartRecommendations([]);
      return;
    }

    // Schedule calculation in idle time so main render thread is not blocked
    const calculate = () => {
      const recs = calculateSmartRecommendations({
        allPlayers: draftBlockedIds.size ? allPlayers.filter(p => !draftBlockedIds.has(String(p.Id))) : allPlayers,
        cart,
        playerLocks,
        remainingBudget,
        userProfile,
      });
      setSmartRecommendations(recs);
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleId = window.requestIdleCallback(calculate, { timeout: 400 });
      return () => window.cancelIdleCallback(idleId);
    } else {
      const timerId = setTimeout(calculate, 50);
      return () => clearTimeout(timerId);
    }
  }, [activeTab, allPlayers, cart, playerLocks, remainingBudget, userProfile, draftBlockedIds]);

  // Las fuentes de OBS (/overlay, ?mode=obs|table|bracket) no llegan acá: main.jsx las monta en screens/ObsScreen.jsx.
  if (location.pathname.startsWith('/torneo')) {
    if (!isAuthReady) {
      return <LoadingScreen message="Cargando torneo..." />;
    }

    if (!tournamentData) {
      return (
        <TournamentPublicState
          status={tournamentStatus === 'loading' ? 'loading' : tournamentStatus === 'error' ? 'error' : 'missing'}
          onRetry={() => { setTournamentStatus('loading'); setTournamentRetryKey((k) => k + 1); }}
        />
      );
    }

    return (
      <div className="min-h-screen bg-canvas text-ink-2">
        <SectionErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<LoadingScreen message="Cargando torneo..." />}>
          <TournamentModal
            isVisible={true}
            onClose={() => {
              if (window.history.length > 1) {
                navigate(-1);
              } else {
                navigate('/marketplace');
              }
            }}
            tournamentData={tournamentData}
            isAdmin={isAdmin}
            onUpdateTournament={handleUpdateTournament}
            allTeams={allTeams}
            allPlayers={allPlayers}
            initialTab={initialTab}
            isPage={true}
            landmark
            userTeamName={userProfile?.teamName}
          />
        </Suspense>
        </SectionErrorBoundary>
      </div>
    );
  }

  if (firebaseInitializationError) {
    return <FirebaseError />;
  }

  // A signed-in manager opening a player from a club page lands on Rivales with his sheet open (same sheet and offer flow as the list there).
  const openPlayerFromClubPage = (player) => {
    handleOpenPlayerModal(player);
    navigate('/other-teams');
  };

  if (location.pathname.startsWith('/team/')) {
    return <SectionErrorBoundary resetKey={location.pathname}><Suspense fallback={<LoadingScreen message="Cargando vista..." />}><TeamScreen onPlayerClick={user && userProfile ? openPlayerFromClubPage : undefined} /></Suspense></SectionErrorBoundary>;
  }

  if (location.pathname.startsWith('/tactics/view/')) {
    return <SectionErrorBoundary resetKey={location.pathname}><Suspense fallback={<LoadingScreen message="Cargando vista..." />}><FormationViewScreen /></Suspense></SectionErrorBoundary>;
  }

  const isPublicAuthRoute = location.pathname === '/' || location.pathname === '/login';

  // Landing y login se dibujan sin esperar a Firebase Auth cuando no había sesión (utils/sessionHint.js).
  if (isPublicAuthRoute && (isAuthReady || !readSessionHint())) {
    if (user) return <LoadingScreen message="Entrando..." />;
    return (
      <SectionErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<LoadingScreen message={location.pathname === '/' ? "Cargando inicio...": "Cargando login..."} />}>
        {location.pathname === '/' ? (
          <LandingPage onEnter={() => navigate('/login')} />
        ) : (
          <LoginScreen
            auth={auth}
            db={db}
            externalError={authError}
            onBackToLanding={() => navigate('/')}
          />
        )}
      </Suspense>
      </SectionErrorBoundary>
    );
  }

  if (!isAuthReady) {
    return <LoadingScreen message="Conectando al servidor..." />;
  }

  if (!user) {
    return <LoadingScreen message="Volviendo al inicio..." />;
  }

  if (isLoading || marketStatus.status === 'loading') {
    return <LoadingScreen message="Conectando al servidor..." error={appError} />;
  }

  if (needsGoogleLinking) {
    return <LinkGoogleScreen auth={auth} db={db} user={user} onLinked={() => setNeedsGoogleLinking(false)} />;
  }

  if (!userProfile) {
    return <LoadingScreen message="Cargando perfil de usuario..." error={appError} />;
  }

  // A new account waits for the admin (supabase/functions/_shared/membership.js). The team listener updates
  // allTeams when it is approved, which lets the app through without a reload.
  if (!isAdmin && allTeams?.[userId] && !isTeamApproved(allTeams[userId])) {
    return <PendingApprovalScreen teamName={userProfile?.teamName} onLogout={handleLogout} />;
  }

  // Closed market: managers don't enter the draft (isMarketOpen already lets admins and early access in). A PES
  // editor role (kit manager, draft admin, super admin) sees only the editor: it lands there and the sidebar shows
  // nothing else (pesOnly).
  if (!isMarketOpen) {
    if (hasPesAccess === null) return <LoadingScreen message="Cargando permisos..." />;
    if (!hasPesAccess) return <MarketClosedScreen marketState={marketState} teamName={userProfile?.teamName} onLogout={handleLogout} />;
    if (activeTab !== 'PES') return <Navigate to="/pes" replace />;
  }
  const pesOnly = !isMarketOpen;

  return (
    <>
      {/* ── OFFLINE STATUS BANNER ── */}
      {!isOnline && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed top-0 left-0 right-0 z-[999] bg-danger text-ink px-4 py-2 text-sm font-semibold flex items-center justify-between gap-3 shadow-lg animate-in fade-in slide-in-from-top"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sin conexión a internet. Los cambios no se sincronizarán hasta restablecer la red.</span>
          </div>
          <button
            onClick={() => {
              if (typeof navigator !== 'undefined' && navigator.onLine) {
                setIsOnline(true);
                showStatusMessage('success', 'Conexión verificada.');
              } else {
                showStatusMessage('error', 'Aún sin conexión a internet.');
              }
            }}
            type="button"
            className="btn btn-sm bg-white/20 hover:bg-white/30 text-ink shrink-0"
          >
            Reintentar
          </button>
        </div>
      )}

      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[1000] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-accent focus:text-on-accent focus:font-semibold">Saltar al contenido</a>
      <div className="flex h-[100dvh] w-full bg-canvas text-ink overflow-hidden font-sans">

        {/* SIDEBAR — ancho 0 cuando cerrada, 224px cuando abierta */}
        <LeftSidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isAdmin={isAdmin}
          isLeagueEditor={isLeagueEditor}
          hasPesAccess={hasPesAccess}
          pesOnly={pesOnly}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          onHelpClick={() => openModalRoute('tutorial')}
          onShortcutsClick={() => setIsShortcutsHelpOpen(true)}
          onSuggestionsClick={() => openModalRoute('suggestions')}
          onLogout={handleLogout}
        />

        <div className="flex-1 flex flex-col overflow-hidden relative bg-canvas transition-colors">
          {/* TOP HEADER con hamburger */}
          <TopHeader
            userId={userId}
            userProfile={userProfile}
            unreadCount={notifications.filter(notification => notification.read !== true).length}
            unreadChatCount={unreadChatCount}
            remainingBudget={remainingBudget}
            initialBudget={userProfile?.budget}
            budgetStatus={budgetStatus}
            onNotificationClick={() => {
              setAreNotificationsWarmed(true);
              setIsNotificationPanelOpen(!isNotificationPanelOpen);
            }}
            onChatClick={() => openModalRoute('chat')}
            onTransferFeedClick={() => {
              setShouldPrefetchTransfers(true);
              openModalRoute('transfers');
            }}
            onShortcutsClick={() => setIsShortcutsHelpOpen(true)}
            onNotificationPrefetch={() => setAreNotificationsWarmed(true)}
            onChatPrefetch={prefetchManagerChat}
            onTransferFeedPrefetch={() => { prefetchTransferFeed(); setShouldPrefetchTransfers(true); }}
            onLogout={handleLogout}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
          />

          {/* MAIN CONTENT AREA */}
          <div className="flex-1 overflow-hidden w-full flex relative">

            {/* CENTER VIEW - MARKETPLACE MULTIPLEXING */}
            <main data-app-tour="main" className={`flex-1 overflow-x-hidden overflow-y-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 flex flex-col bg-canvas ${compareList.length > 0 ? 'pb-32 lg:pb-32' : ''}`} id="main-content" tabIndex={-1}>
              {!isMarketOpen && <MarketClosedBanner marketState={marketState} />}
              {/* VISTA RESUMEN / INICIO (SOFASCORE STYLE) */}
              {activeTab === 'Overview' && (
                <div className="animate-in fade-in">
                  <OverviewTab
                    userProfile={userProfile}
                    remainingBudget={remainingBudget}
                    ownedCart={ownedCart}
                    tournamentData={tournamentData}
                    allTeams={allTeams}
                    setActiveTab={setActiveTab}
                    onPlayerClick={handleOpenPlayerModal}
                    signingToasts={signingToasts}
                    isLoading={isLoading || tournamentStatus === 'loading'}
                  />
                </div>
              )}

              {activeTab === 'Marketplace' && isAdmin && youthDraftTest && (
                <YouthDraftPanel test draft={youthDraftTest} playerById={playerById} userId={userId}
                  allTeams={allTeams} onSelectPlayer={handleOpenPlayerModal} showStatusMessage={showStatusMessage} />
              )}
              {activeTab === 'Marketplace' && (
                <YouthDraftPanel draft={youthDraft} playerById={playerById} userId={userId} isAdmin={Boolean(isAdmin)}
                  allTeams={allTeams} onSelectPlayer={handleOpenPlayerModal} showStatusMessage={showStatusMessage} />
              )}

              <MarketplaceView
                isActive={activeTab === 'Marketplace'}
                isMobileViewport={isMobileViewport}
                filters={filters}
                setFilters={setFilters}
                resetFilters={resetFilters}
                onClearSearchAndFilters={() => setFilters(initialFilters)}
                onOpenFilters={() => openModalRoute('filters')}
                sortConfig={sortConfig}
                setSortConfig={setSortConfig}
                viewMode={viewMode}
                setViewMode={setViewMode}
                density={gridDensity}
                setDensity={setGridDensity}
                players={filteredPlayers}
                isCatalogLoading={!hasLoadedPlayerDatabase && allPlayers.length === 0}
                playersLoadError={playersLoadError}
                countriesLoadError={countriesLoadError}
                onRetryCatalog={retryPlayerCatalog}
                budgetPercent={budgetPercent}
                recommendations={smartRecommendations}
                showBudgetExhausted={budgetStatus === 'ready' && remainingBudget > 0 && remainingBudget < 1000000 && allPlayers.length > 0 && smartRecommendations.length === 0}
                isFranchiseMarket={effectiveMarket.status === 'FranchiseMarket'}
                hasUsedFranchise={Boolean(userProfile?.franchisePlayerUsed)}
                franchisePlayerName={userProfile?.franchisePlayerId ? playerById.get(String(userProfile.franchisePlayerId))?.Name : null}
                playerLocks={playerLocks}
                userId={userId}
                allTeams={allTeams}
                wishlistSet={wishlistSet}
                comparingIdsSet={comparingIdsSet}
                onSelectPlayer={handleOpenPlayerModal}
                onToggleWishlist={toggleWishlist}
                onCompare={handleToggleCompare}
              />


              {/* VISTAS MODULARES EN LUGAR DE PLACEHOLDERS */}
              <SectionErrorBoundary resetKey={activeTab}>
              <Suspense fallback={null}>
                {activeTab === 'My Team' && (
                  <div className="animate-in fade-in h-full w-full">
                    <CartModal
                      isVisible={true}
                      onClose={() => setActiveTab('Overview')}
                      cart={ownedCart}
                      playerLocks={playerLocks}
                      initialTab={clubTab}
                      onRemoveFromCart={handleRemoveFromCart}
                      releasingIds={releasingIds}
                      onGoToMarket={() => navigate('/marketplace')}
                      isMarketOpen={isMarketOpen}
                      userProfile={userProfile}
                      userId={userId}
                      isSquadLoading={!isCartSynced && ownedCart.length === 0}
                      budgetStatus={budgetStatus}
                      onRetryBudget={retryFirebaseData}
                      budgetBase={budgetBase}
                      budgetPercent={budgetPercent}
                      totalCartCost={totalCartCost}
                      remainingBudget={remainingBudget}
                      committedInOffers={committedInOffers}
                      incomingOffers={incomingOffers}
                      sentOffers={sentOffers}
                      offerHistory={offerHistory}
                      countryMap={countryMap}
                      onPlayerClick={handleOpenPlayerFromCart}
                      allPlayers={allPlayers}
                      allTeams={allTeams}
                      onOpenTactics={() => navigate('/tactics')}
                      showStatusMessage={showStatusMessage}
                      isPage={true}
                    />
                  </div>
                )}
                {activeTab === 'Tactics' && (
                  <div className="animate-in fade-in h-full w-full">
                    <FormationModal
                      isVisible={true}
                      onClose={() => navigate('/my-team')}
                      onOpenMarket={() => navigate('/marketplace')}
                      cart={ownedCart}
                      userProfile={userProfile}
                      userId={userId}
                      getPrivateProfileRef={getPrivateProfileRef}
                      getPublicTeamRef={getPublicTeamRef}
                      showStatusMessage={showStatusMessage}
                      db={db}
                      isPage={true}
                    />
                  </div>
                )}
                {activeTab === 'Scouting' && (
                  <div className="animate-in fade-in h-full w-full">
                    <ScoutAssignmentsPanel
                      db={db}
                      userId={userId}
                      isAdmin={isAdmin}
                      userProfile={userProfile}
                      allPlayers={allPlayers}
                      playerLocks={playerLocks}
                      countryMap={countryMap}
                      remainingBudget={remainingBudget}
                      wishlistSet={wishlistSet}
                      onAddToWatchlist={toggleWishlist}
                      onPlayerClick={(player) => {
                        handleOpenPlayerModal(player.Id);
                      }}
                      addNotification={addNotification}
                      showStatusMessage={showStatusMessage}
                    />
                  </div>
                )}
                {activeTab === 'Other Teams' && (
                  <div className="animate-in fade-in h-full w-full">
                    <TeamsModal
                      isVisible={true}
                      onClose={() => setActiveTab('Marketplace')}
                      allTeams={allTeams}
                      currentUserId={userId}
                      isLoading={!isTeamsLoaded || !isLocksLoaded || !hasLoadedPlayerDatabase}
                      loadError={teamsStatus === 'error' || locksStatus === 'error'}
                      onRetry={retryFirebaseData}
                      playerLocks={playerLocks}
                      allPlayers={allPlayers}
                      countryMap={countryMap}
                      onPlayerClick={(player) => {
                        handleOpenPlayerModal(player.Id);
                      }}
                      isPage={true}
                      title="Rivales"
                      subtitle="Planteles e inversión de los otros clubes de la liga."
                    />
                  </div>
                )}
                {activeTab === 'PES' && hasPesAccess && (
                  <div className="animate-in fade-in h-full w-full overflow-y-auto">
                    <Suspense fallback={null}>
                      <PesWorkspaceScreen userId={userId} isAdmin={isAdmin} allTeams={allTeams} appPlayers={allPlayers} />
                    </Suspense>
                  </div>
                )}
                {activeTab === 'Tournament' && (
                  <div className="h-full w-full">
                    <TournamentModal
                      isPage={true}
                      isVisible={true}
                      tournamentData={tournamentData}
                      isAdmin={isAdmin}
                      onUpdateTournament={handleUpdateTournament}
                      allTeams={allTeams}
                      allPlayers={allPlayers}
                      userTeamName={userProfile?.teamName}
                    />
                  </div>
                )}
                {activeTab === 'Admin' && (isAdmin || isLeagueEditor) && (
                  <div className="animate-in fade-in h-full w-full">
                    <AdminModal
                      isVisible={true}
                      isPage={true}
                      onClose={() => setActiveTab('Overview')}
                      getPublicTeamsCollectionRef={getPublicTeamsCollectionRef}
                      getPrivateProfileRef={getPrivateProfileRef}
                      getPublicTeamRef={getPublicTeamRef}
                      getMarketStatusDocRef={getMarketStatusDocRef}
                      getBroadcastOverlayDocRef={getBroadcastOverlayDocRef}
                      broadcastOverlayData={broadcastOverlayData}
                      onUpdateBroadcastOverlay={handleUpdateBroadcastOverlay}
                      getSuggestionsCollectionRef={getSuggestionsCollectionRef}
                      getPublicLocksCollectionRef={getPublicLocksCollectionRef}
                      allTeams={allTeams}
                      playerLocks={playerLocks}
                      allPlayers={allPlayers}
                      onRequestCatalog={requestPlayerCatalog}
                      playersLoadError={playersLoadError}
                      onRetryCatalog={retryPlayerCatalog}
                      storage={storage}
                      db={db}
                      showStatusMessage={showStatusMessage}
                      tournamentData={tournamentData}
                      onUpdateTournament={handleUpdateTournament}
                      onOpenTournamentModal={() => setIsTournamentModalVisible(true)}
                      allowedTabs={isAdmin ? undefined : ['web']}
                    />
                  </div>
                )}
              </Suspense>
              </SectionErrorBoundary>
            </main> {/* End scrollable center pane */}

            {/* RIGHT SIDEBAR - ACTIVITY PANEL */}
          </div> {/* End flex-1 row */}
        </div> {/* End flex-1 col */}
      </div> {/* End h-screen */}
      {compareList.length > 0 && (
        <div className="fixed bottom-3 left-3 right-3 sm:bottom-6 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-50" role="region" aria-label="Comparador de jugadores">
          {/* The entry animation sits on the panel: on the wrapper its transform replaced the -translate-x-1/2
              centring for the first 180 ms, so the tray slid in sideways. */}
          <div className="panel flex items-center justify-between gap-3 sm:gap-5 p-3 sm:pl-4 sm:pr-3 animate-in slide-in-from-bottom">
            <div className="flex items-center gap-3">
              {[0, 1].map(slot => {
                const p = compareList[slot];
                if (!p) {
                  return (
                    <span key={slot} className="w-14 h-14 rounded-xl border-2 border-dashed border-line/25 flex items-center justify-center text-ink-3 text-xs text-center leading-tight px-1">
                      Elegí otro
                    </span>
                  );
                }
                return (
                  <div key={p.Id} className="relative animate-in fade-in zoom-in-90">
                    <img src={`/fotos_jugadores/${p.Id}.webp`} alt="" width={56} height={56}
                      className="w-14 h-14 rounded-xl object-cover object-top bg-raised border border-line/15"
                      onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                    <span className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 rounded font-display num text-xs font-bold ${getStatAndOvrColorClass(p.OVR_CALCULADO)}`}>
                      {p.OVR_CALCULADO}
                    </span>
                    <button type="button" onClick={() => handleRemoveCompareItem(p.Id)} aria-label={`Quitar a ${p.Name} del comparador`}
                      className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-overlay border border-line/25 text-ink-2 hover:text-ink flex items-center justify-center">
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="min-w-0 hidden sm:block">
              <p className="text-sm font-semibold text-ink truncate max-w-[14rem]">{compareList.map(p => p.Name).join(' vs ')}</p>
              <p className="text-xs text-ink-3">{compareList.length < 2 ? 'Elegí un segundo jugador para comparar.' : 'Listos para comparar.'}</p>
            </div>
            <button type="button" disabled={compareList.length < 2} onClick={() => openModalRoute('compare')} className="btn btn-primary min-h-11">
              <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />Comparar
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
      <SectionErrorBoundary onClose={() => closeModalRoute(setIsComparisonModalVisible)}>
      <ComparisonModal
        isVisible={Boolean((isComparisonModalVisible || modalRoute === 'compare') && compareList[0] && compareList[1])}
        onClose={() => closeModalRoute(setIsComparisonModalVisible)}
        playerA={compareList[0]}
        playerB={compareList[1]}
      />
      </SectionErrorBoundary>
      <SectionErrorBoundary onClose={() => closeModalRoute(setIsTutorialVisible)}>
      <TutorialModal
        isVisible={isTutorialVisible || modalRoute === 'tutorial'}
        onClose={() => closeModalRoute(setIsTutorialVisible)}
        onShowSection={showTutorialSection}
        budget={userProfile?.budget || DEFAULT_BUDGET}
      />
      </SectionErrorBoundary>
      <ConfirmHost />

      <SectionErrorBoundary onClose={() => closeModalRoute(setIsFiltrosModalVisible)}>
      <FiltrosModal
        isVisible={isFiltrosModalVisible || modalRoute === 'filters'}
        onClose={() => closeModalRoute(setIsFiltrosModalVisible)}
        filters={filters}
        setFilters={setFilters}
        resetFilters={resetFilters}
        uniquePositions={uniquePositions}
        sortedCountries={sortedCountries}
        clubIndex={clubIndex}
        uniquePlayingStyles={uniquePlayingStyles}
        // PROPS NUEVAS:
        userId={userId}
        getSavedFiltersCollectionRef={getSavedFiltersCollectionRef}
        showStatusMessage={showStatusMessage}
        resultCount={filteredPlayers.length}
      />
      </SectionErrorBoundary>

      <SectionErrorBoundary onClose={handleClosePlayerModal}>
      <PlayerModal
        player={selectedPlayer}
        countryMap={countryMap}
        onClose={handleClosePlayerModal}
        onAddToCart={handleAddToCart}
        cartStatus={
          selectedPlayer ?
            (playerLocks[selectedPlayer.Id] ?
              (playerLocks[selectedPlayer.Id].lockedBy === userId ? 'IN_MY_CART' : 'LOCKED_BY_OTHER')
              : 'AVAILABLE')
            : 'NONE'
        }
        lockedTeamName={
          (selectedPlayer && playerLocks[selectedPlayer.Id]) ? playerLocks[selectedPlayer.Id].teamName : null
        }
        targetTeamId={
          (selectedPlayer && playerLocks[selectedPlayer.Id]) ? playerLocks[selectedPlayer.Id].lockedBy : null
        }
        userId={userId}
        userProfile={userProfile}
        remainingBudget={remainingBudget}
        isInMyCart={selectedPlayer && ownedCart.some(p => p.Id === selectedPlayer.Id)}
        isFranchisePlayer={selectedPlayer && playerLocks[selectedPlayer.Id]?.isFranchise}
        isYouthDraftPick={Boolean(selectedPlayer && playerLocks[selectedPlayer.Id]?.isDraftee)}
        isWishlisted={Boolean(selectedPlayer && wishlistSet.has(selectedPlayer.Id))}
        onToggleWishlist={toggleWishlist}
        onRemoveFromCart={handleRemoveFromCart}
        allPlayers={allPlayers}
        onPlayerSwitch={(p) => setSelectedPlayerId(p.Id)}
        marketStatus={effectiveMarket}
        isMarketOpen={isMarketOpen}
      />
      </SectionErrorBoundary>
      {(isCartVisible || modalRoute === 'cart') && (
        <SectionErrorBoundary onClose={() => closeModalRoute(setIsCartVisible)}>
        <CartModal
          isVisible={true}
          isPage={false}
          playerLocks={playerLocks}
          initialTab={cartInitialTab}
          onClose={() => {
            setCartInitialTab('players');
            closeModalRoute(setIsCartVisible);
          }}
          cart={ownedCart}
          onRemoveFromCart={handleRemoveFromCart}
          releasingIds={releasingIds}
          onGoToMarket={() => {
            setIsCartVisible(false);
            setCartInitialTab('players');
            navigate('/marketplace', { replace: true });
          }}
          isMarketOpen={isMarketOpen}
          userProfile={userProfile}
          userId={userId}
          isSquadLoading={!isCartSynced && ownedCart.length === 0}
          budgetStatus={budgetStatus}
          onRetryBudget={retryFirebaseData}
          budgetBase={budgetBase}
          budgetPercent={budgetPercent}
          totalCartCost={totalCartCost}
          remainingBudget={remainingBudget}
          committedInOffers={committedInOffers}
          incomingOffers={incomingOffers}
          sentOffers={sentOffers}
          offerHistory={offerHistory}
          countryMap={countryMap}
          onPlayerClick={handleOpenPlayerFromCart}
          allPlayers={allPlayers}
          allTeams={allTeams}
          showStatusMessage={showStatusMessage}
        />
        </SectionErrorBoundary>
      )}
      <SectionErrorBoundary onClose={() => closeModalRoute(setIsTeamsModalVisible)}>
      <TeamsModal
        isVisible={isTeamsModalVisible || modalRoute === 'teams'}
        onClose={() => closeModalRoute(setIsTeamsModalVisible)}
        allTeams={allTeams}
        currentUserId={userId}
        isLoading={!isTeamsLoaded || !isLocksLoaded || !hasLoadedPlayerDatabase}
        loadError={teamsStatus === 'error' || locksStatus === 'error'}
        onRetry={retryFirebaseData}
        playerLocks={playerLocks}
        allPlayers={allPlayers}
        countryMap={countryMap}
        onPlayerClick={(player) => {
          handleOpenPlayerModal(player); // 1. Abre el perfil del jugador
          closeModalRoute(setIsTeamsModalVisible);
        }}
      />
      </SectionErrorBoundary>
      {(isAdminModalVisible || modalRoute === 'admin') && isAdmin && (
        <SectionErrorBoundary onClose={() => closeModalRoute(setIsAdminModalVisible)}>
        <AdminModal
          isVisible={true}
          isPage={false}
          onClose={() => closeModalRoute(setIsAdminModalVisible)}
          getPublicTeamsCollectionRef={getPublicTeamsCollectionRef}
          getPrivateProfileRef={getPrivateProfileRef}
          getPublicTeamRef={getPublicTeamRef}
          getMarketStatusDocRef={getMarketStatusDocRef}
          getBroadcastOverlayDocRef={getBroadcastOverlayDocRef}
          broadcastOverlayData={broadcastOverlayData}
          onUpdateBroadcastOverlay={handleUpdateBroadcastOverlay}
          getSuggestionsCollectionRef={getSuggestionsCollectionRef}
          getPublicLocksCollectionRef={getPublicLocksCollectionRef}
          allTeams={allTeams}
          playerLocks={playerLocks}
          allPlayers={allPlayers}
          onRequestCatalog={requestPlayerCatalog}
          playersLoadError={playersLoadError}
          onRetryCatalog={retryPlayerCatalog}
          storage={storage}
          db={db}
          showStatusMessage={showStatusMessage}
          tournamentData={tournamentData}
          onUpdateTournament={handleUpdateTournament}
          onOpenTournamentModal={() => {
            setIsAdminModalVisible(false);
            setIsTournamentModalVisible(true);
          }}
        />
        </SectionErrorBoundary>
      )}
      {(isTournamentModalVisible || modalRoute === 'tournament') && isAdmin && (
        <SectionErrorBoundary onClose={() => closeModalRoute(setIsTournamentModalVisible)}>
        <TournamentModal
          isVisible={true}
          onClose={() => closeModalRoute(setIsTournamentModalVisible)}
          tournamentData={tournamentData}
          isAdmin={isAdmin}
          onUpdateTournament={handleUpdateTournament}
          allTeams={allTeams}
          allPlayers={allPlayers}
          userTeamName={userProfile?.teamName}
        />
        </SectionErrorBoundary>
      )}

      <SectionErrorBoundary onClose={() => closeModalRoute(setIsSuggestionsModalVisible)}>
      <SuggestionsModal
        isVisible={isSuggestionsModalVisible || modalRoute === 'suggestions'}
        onClose={() => closeModalRoute(setIsSuggestionsModalVisible)}
        teamName={userProfile?.teamName}
        userId={userId}
        getSuggestionsCollectionRef={getSuggestionsCollectionRef}
        showStatusMessage={showStatusMessage}
      />
      </SectionErrorBoundary>

      {(isFormationModalVisible || modalRoute === 'formation') && (
        <SectionErrorBoundary onClose={() => closeModalRoute(setIsFormationModalVisible)}>
        <FormationModal
          isVisible={true}
          onClose={() => closeModalRoute(setIsFormationModalVisible)}
          onOpenMarket={() => { setIsFormationModalVisible(false); navigate('/marketplace', { replace: location.pathname.startsWith('/modal/') }); }}
          cart={ownedCart}
          userProfile={userProfile}
          userId={userId}
          getPrivateProfileRef={getPrivateProfileRef}
          getPublicTeamRef={getPublicTeamRef}
          showStatusMessage={showStatusMessage}
          db={db}
        />
        </SectionErrorBoundary>
      )}

      <SectionErrorBoundary onClose={() => closeModalRoute(setIsTransferFeedVisible)}>
      <TransferFeed
        db={db}
        isVisible={isTransferFeedVisible || modalRoute === 'transfers'}
        shouldPrefetch={shouldPrefetchTransfers}
        onClose={() => closeModalRoute(setIsTransferFeedVisible)}
        playerLocks={playerLocks}
        allTeams={allTeams}
      />
      </SectionErrorBoundary>

      <SectionErrorBoundary onClose={() => closeModalRoute(setIsManagerChatVisible)}>
      <ManagerChat
        isVisible={isManagerChatVisible || modalRoute === 'chat'}
        onClose={() => closeModalRoute(setIsManagerChatVisible)}
        messages={chatMessages}
        allTeams={allTeams}
        userId={userId}
        userProfile={userProfile}
        onSendMessage={handleSendChatMessage}
      />
      </SectionErrorBoundary>

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        allPlayers={allPlayers}
        onSelectPlayer={(id) => handleOpenPlayerModal(id)}
        setActiveTab={setActiveTab}
        openModalRoute={openModalRoute}
      />

      <SectionErrorBoundary onClose={() => setIsShortcutsHelpOpen(false)}>
      <KeyboardShortcutsHelp
        isOpen={isShortcutsHelpOpen}
        onClose={() => setIsShortcutsHelpOpen(false)}
      />
      </SectionErrorBoundary>
      </Suspense>

      <InstallPopup
        isVisible={showInstallPopup && !!installPrompt}
        onInstall={handleInstallClick}
        onClose={() => setShowInstallPopup(false)}
      />
      <NotificationsPanel
        isOpen={isNotificationPanelOpen}
        notifications={notifications}
        isLoading={!areNotificationsWarmed && notifications.length === 0}
        onClose={() => setIsNotificationPanelOpen(false)}
        onClear={() => {
          notifications.forEach(n => dismissedNotifIdsRef.current.add(n.id));
          try {
            sessionStorage.setItem('dismissed_notif_ids', JSON.stringify(Array.from(dismissedNotifIdsRef.current).slice(-100)));
          } catch {}
          setNotifications([]);
        }}
        onDismissOne={(notification) => {
          dismissedNotifIdsRef.current.add(notification.id);
          try {
            sessionStorage.setItem('dismissed_notif_ids', JSON.stringify(Array.from(dismissedNotifIdsRef.current).slice(-100)));
          } catch {}
          setNotifications(prev => prev.filter(item => item.id !== notification.id));
        }}
        onMarkAllRead={() => setNotifications(prev => prev.map(item => ({ ...item, read: true })))}
        onNotifClick={handleNotificationClick}
      />

      {/* Budget alert: a BaseModal, so focus moves in and Escape closes it. */}
      <BaseModal
        isOpen={showBudgetAlert && budgetStatus === 'ready'}
        onClose={() => setShowBudgetAlert(false)}
        size="sm"
        title="Presupuesto casi agotado"
        icon={AlertTriangle}
        showClose={false}
        footer={<button type="button" onClick={() => setShowBudgetAlert(false)} className="btn btn-primary w-full min-h-12">Entendido</button>}
      >
        <p className="text-sm text-ink-2">Te quedan</p>
        <p className="font-display num text-4xl font-bold text-warning-soft leading-tight">{formatMoney(remainingBudget)}</p>
      </BaseModal>

      {/* TOASTS — global feedback and rivals' signings, one stack */}
      <ToastStack
        statusMessage={statusMessage}
        onCloseStatus={closeStatusMessage}
        signingToasts={signingToasts}
        onOpenSigning={handleToastClick}
        onDismissSigning={dismissSigningToast}
        isAboveTray={compareList.length > 0}
      />
    </>
  );
}

export default firebaseInitializationError ? FirebaseError : App; 
