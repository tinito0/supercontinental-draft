// The managers' chat messages outside React state: in app.jsx every new message re-rendered the whole app.
// Only the chat reads them now.
import { useSyncExternalStore } from 'react';

let messages = [];
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setChatMessages(next) {
  if (next === messages) return;
  messages = next;
  listeners.forEach(listener => listener());
}

export const getChatMessages = () => messages;
export const useChatMessages = () => useSyncExternalStore(subscribe, getChatMessages, getChatMessages);
