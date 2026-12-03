import { useEffect, useState } from 'react';
import { fetchPesRole } from '../services/pesWorkspaceService.js';

/**
 * Whether the user may see the PES editor entry. Only a UI hint: the screen re-checks the
 * role and firestore.rules enforce every read and write. null while the role is being read (admins: true at once),
 * so the closed-market gate in app.jsx waits instead of flashing the closed screen.
 */
export function usePesAccess(userId, isAdmin) {
  const [hasAccess, setHasAccess] = useState(isAdmin ? true : null);
  useEffect(() => {
    let alive = true;
    if (!userId) { setHasAccess(false); return undefined; }
    if (isAdmin) { setHasAccess(true); return undefined; }
    fetchPesRole(userId, isAdmin).then(r => { if (alive) setHasAccess(Boolean(r)); }).catch(() => { if (alive) setHasAccess(false); });
    return () => { alive = false; };
  }, [userId, isAdmin]);
  return hasAccess;
}
