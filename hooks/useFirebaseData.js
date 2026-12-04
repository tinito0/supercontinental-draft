import { useState, useEffect, useCallback, useRef } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { LOCKS_INDEX_DOC, indexLocks, sameLocks } from '../supabase/functions/_shared/locksIndex.js';
import { handleListenerError } from '../utils/listenerErrorHandler.js';

const INITIAL_RETRY_KEYS = Object.freeze({ teams: 0, locks: 0, profile: 0 });

/** Which listeners are in 'error' and so need a new subscription. */
export function listenersToRetry({ teams, locks, profile }) {
  return { teams: teams === 'error', locks: locks === 'error', profile: profile === 'error' };
}

/** New retry keys: only the listeners in 'error' get their key bumped. */
export function bumpRetryKeys(keys, statuses) {
  const failed = listenersToRetry(statuses);
  return {
    teams: keys.teams + (failed.teams ? 1 : 0),
    locks: keys.locks + (failed.locks ? 1 : 0),
    profile: keys.profile + (failed.profile ? 1 : 0),
  };
}

/**
 * Hook to manage private (cart, profile) and public (locks, teams) Firebase data listeners.
 * isCartSynced / isLocksSynced turn true once a snapshot came from the server, not the persistent cache:
 * code that deletes or rewrites data from these lists (hooks/useSquadSync.js) must wait for them.
 */
export function useFirebaseData(
  userId,
  isAuthReady,
  getPrivateCartCollectionRef,
  getPublicLocksCollectionRef,
  getPublicTeamsCollectionRef,
  getPrivateProfileRef,
  setError,
  setIsLoading,
  showNotification,
  { isAdmin = false } = {},
) {
  const [cart, setCart] = useState([]);
  const [isCartSynced, setIsCartSynced] = useState(false);
  const [playerLocks, setPlayerLocks] = useState({});
  const [isLocksLoaded, setIsLocksLoaded] = useState(false);
  const [isLocksSynced, setIsLocksSynced] = useState(false);
  const [allTeams, setAllTeams] = useState({});
  // First teams snapshot (cache or server): until then an empty allTeams means "loading", not "no clubs".
  const [isTeamsLoaded, setIsTeamsLoaded] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  // 'loading' | 'ready' | 'error' per listener: an empty list after an error must not read as "no data".
  const [teamsStatus, setTeamsStatus] = useState('loading');
  const [locksStatus, setLocksStatus] = useState('loading');
  const [profileStatus, setProfileStatus] = useState('loading');
  // Bumping a key tears that listener down and subscribes again; the others keep running.
  const [retryKeys, setRetryKeys] = useState(INITIAL_RETRY_KEYS);
  const statusesRef = useRef({ teams: 'loading', locks: 'loading', profile: 'loading' });
  statusesRef.current = { teams: teamsStatus, locks: locksStatus, profile: profileStatus };
  const retryFirebaseData = useCallback(
    () => setRetryKeys(keys => bumpRetryKeys(keys, statusesRef.current)),
    [],
  );

  const handleError = useCallback((context, err) => {
    handleListenerError(err, context, showNotification || ((type, msg) => setError?.(msg)), {
      onPermissionDenied: () => {
        setIsLoading?.(false);
        setError?.("Sin permisos para cargar los datos: " + context);
      }
    });
  }, [setError, setIsLoading, showNotification]);

  // Private data: Cart and User Profile
  useEffect(() => {
    if (!isAuthReady || !userId) {
      setCart([]);
      setIsCartSynced(false);
      setUserProfile(null);
      setProfileStatus('loading');
      return;
    }

    setIsCartSynced(false);
    setProfileStatus('loading');
    let cartSynced = false;
    const unsubCart = onSnapshot(
      getPrivateCartCollectionRef(userId),
      { includeMetadataChanges: true },
      (snap) => {
        // Metadata-only snapshots change no data: only the first server confirmation matters.
        const firstSync = !cartSynced && !snap.metadata.fromCache;
        if (snap.docChanges().length > 0 || firstSync) setCart(snap.docs.map(d => d.data()));
        if (firstSync) {
          cartSynced = true;
          setIsCartSynced(true);
        }
      },
      (err) => handleError("Private Cart", err)
    );

    const unsubProfile = onSnapshot(
      getPrivateProfileRef(userId),
      (doc) => {
        if (doc.exists()) setUserProfile(doc.data());
        setProfileStatus('ready');
      },
      (err) => { setProfileStatus('error'); handleError("Private Profile", err); }
    );

    return () => {
      unsubCart();
      unsubProfile();
    };
  }, [userId, isAuthReady, getPrivateCartCollectionRef, getPrivateProfileRef, handleError, retryKeys.profile]);

  // Public player locks. Managers read the one-document copy (supabase/functions/_shared/locksIndex.js): 1 read per
  // opening instead of ~400 on the Spark plan. Without a complete copy (or if it can't be read) they read player_locks
  // as before. The admin reads player_locks, the ownership record, and rewrites the copy when it differs.
  useEffect(() => {
    if (!isAuthReady) {
      setIsLocksLoaded(false);
      setIsLocksSynced(false);
      setLocksStatus('loading');
      return;
    }

    setLocksStatus('loading');
    let locksSynced = false;
    let stopped = false;
    let unsubCollection = null;
    let unsubIndex = null;
    let healTimer = null;
    let indexCopy;            // admin: the copy as the server has it (undefined until read)
    let latestLocks = null;   // admin: player_locks as the server has it
    const locksRef = getPublicLocksCollectionRef();
    const indexRef = doc(locksRef.firestore, `${locksRef.parent.path}/${LOCKS_INDEX_DOC}`);

    const publish = (data, fromServer) => {
      setPlayerLocks(data);
      setIsLocksLoaded(true);
      setLocksStatus('ready');
      if (fromServer && !locksSynced) {
        locksSynced = true;
        setIsLocksSynced(true);
      }
    };

    // Admin only: once both have settled for a few seconds, a copy that is missing, incomplete or different is
    // rewritten whole from player_locks (the market function's masked writes keep it current in between).
    const scheduleHeal = () => {
      clearTimeout(healTimer);
      healTimer = setTimeout(() => {
        if (stopped || indexCopy === undefined || !latestLocks) return;
        if (indexCopy?.complete === true && sameLocks(indexCopy.locks, latestLocks)) return;
        setDoc(indexRef, { locks: indexLocks(latestLocks), complete: true, healedAt: serverTimestamp() })
          .catch(err => console.warn('[locks index] no se pudo actualizar la copia:', err));
      }, 5000);
    };

    const listenCollection = () => {
      if (unsubCollection || stopped) return;
      unsubCollection = onSnapshot(
        locksRef,
        { includeMetadataChanges: true },
        (snap) => {
          const fromServer = !snap.metadata.fromCache;
          if (snap.docChanges().length > 0 || (fromServer && !locksSynced) || snap.empty) {
            const data = {};
            snap.docs.forEach(d => data[d.id] = d.data());
            publish(data, fromServer);
            if (isAdmin && fromServer && !snap.metadata.hasPendingWrites) { latestLocks = data; scheduleHeal(); }
          }
        },
        (err) => { setLocksStatus('error'); handleError("Public Locks", err); }
      );
    };

    if (isAdmin) {
      listenCollection();
      unsubIndex = onSnapshot(indexRef, (snap) => {
        if (snap.metadata.fromCache) return;
        indexCopy = snap.exists() ? snap.data() : null;
        scheduleHeal();
      }, () => {});
    } else {
      unsubIndex = onSnapshot(
        indexRef,
        { includeMetadataChanges: true },
        (snap) => {
          const fromServer = !snap.metadata.fromCache;
          const copy = snap.exists() ? snap.data() : null;
          if (copy?.complete !== true) {
            // No usable copy (yet): read player_locks like before. A cached miss waits for the server's answer.
            if (fromServer) { unsubIndex?.(); unsubIndex = null; listenCollection(); }
            return;
          }
          if (!snap.metadata.hasPendingWrites) publish(copy.locks || {}, fromServer);
        },
        () => { unsubIndex?.(); unsubIndex = null; listenCollection(); }
      );
    }

    return () => {
      stopped = true;
      clearTimeout(healTimer);
      unsubIndex?.();
      unsubCollection?.();
    };
  }, [isAuthReady, isAdmin, getPublicLocksCollectionRef, handleError, retryKeys.locks]);

  // Public teams
  useEffect(() => {
    if (!isAuthReady) {
      setIsTeamsLoaded(false);
      setTeamsStatus('loading');
      return;
    }

    setTeamsStatus('loading');
    const unsubTeams = onSnapshot(
      getPublicTeamsCollectionRef(),
      (snap) => {
        const data = {};
        snap.docs.forEach(d => data[d.id] = d.data());
        setAllTeams(data);
        setIsTeamsLoaded(true);
        setTeamsStatus('ready');
      },
      (err) => { setTeamsStatus('error'); handleError("Public Teams", err); }
    );

    return unsubTeams;
  }, [isAuthReady, getPublicTeamsCollectionRef, handleError, retryKeys.teams]);

  return {
    cart, isCartSynced, playerLocks, isLocksLoaded, isLocksSynced, allTeams, isTeamsLoaded, userProfile,
    teamsStatus, locksStatus, profileStatus, retryFirebaseData,
  };
}
