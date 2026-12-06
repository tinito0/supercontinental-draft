// Toasts outside React state: the status alert after every action and the rivals' signings used to live in app.jsx,
// so each one re-rendered the whole app twice (show, then hide). Only the components that read them re-render now.
import { useSyncExternalStore } from 'react';

const STATUS_MS = 3000;
const SIGNING_MS = 4000;
const MAX_SIGNINGS = 2;
const NO_STATUS = { type: '', text: '' };

let status = NO_STATUS;
let signings = [];
let statusTimer = null;
const signingTimers = new Map();
const listeners = new Set();

const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Shows the status alert; it closes itself after 3 s, except a 'loading' one, which waits for the next message. */
export function showStatus(type, text) {
  clearTimeout(statusTimer);
  statusTimer = null;
  status = { type, text };
  if (type !== 'loading') statusTimer = setTimeout(closeStatus, STATUS_MS);
  emit();
}

export function closeStatus() {
  clearTimeout(statusTimer);
  statusTimer = null;
  if (status === NO_STATUS) return;
  status = NO_STATUS;
  emit();
}

/** A rival's signing: newest first, two at most, each gone after 4 s. */
export function pushSigning(toast) {
  signings = [toast, ...signings.filter(t => t.toastId !== toast.toastId)].slice(0, MAX_SIGNINGS);
  clearTimeout(signingTimers.get(toast.toastId));
  signingTimers.set(toast.toastId, setTimeout(() => dismissSigning(toast.toastId), SIGNING_MS));
  emit();
}

export function dismissSigning(toastId) {
  clearTimeout(signingTimers.get(toastId));
  signingTimers.delete(toastId);
  if (!signings.some(t => t.toastId === toastId)) return;
  signings = signings.filter(t => t.toastId !== toastId);
  emit();
}

export const getStatus = () => status;
export const getSignings = () => signings;

export const useStatusMessage = () => useSyncExternalStore(subscribe, getStatus, getStatus);
export const useSigningToasts = () => useSyncExternalStore(subscribe, getSignings, getSignings);

/** Tests only: back to empty, timers cleared. */
export function resetToasts() {
  clearTimeout(statusTimer);
  statusTimer = null;
  signingTimers.forEach(clearTimeout);
  signingTimers.clear();
  status = NO_STATUS;
  signings = [];
  emit();
}
