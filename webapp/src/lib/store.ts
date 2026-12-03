/** Tiny external stores: feed filters (session) and bookmarks (persistent, local only). */
import { useSyncExternalStore } from "react";
import type { Article, CategoryId, Sort } from "./api";

function createStore<T>(initial: T, persist?: { key: string; storage: () => Storage }) {
  let state = initial;
  if (persist) {
    try {
      const raw = persist.storage().getItem(persist.key);
      if (raw) state = { ...initial, ...JSON.parse(raw) };
    } catch {
      /* private mode / blocked storage: keep defaults */
    }
  }
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: Partial<T> | ((s: T) => Partial<T>)) {
      const patch = typeof next === "function" ? next(state) : next;
      state = { ...state, ...patch };
      if (persist) {
        try {
          persist.storage().setItem(persist.key, JSON.stringify(state));
        } catch {
          /* quota / blocked: in-memory only */
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

// ---------------------------------------------------------------- filters
export interface Filters {
  category: CategoryId | null;
  sources: string[];
  q: string;
  sort: Sort;
}

export const filters = createStore<Filters>(
  { category: null, sources: [], q: "", sort: "smart" },
  { key: "vestnio.filters.v2", storage: () => sessionStorage },
);

export function useFilters(): Filters {
  return useSyncExternalStore(filters.subscribe, filters.get);
}

// -------------------------------------------------------------- bookmarks
/** A saved article keeps a snapshot, so Saved works offline and after the article ages out. */
export interface Bookmark extends Article {
  saved_at: string;
}

const bookmarks = createStore<{ items: Bookmark[] }>(
  { items: [] },
  { key: "vestnio.bookmarks.v1", storage: () => localStorage },
);

export function useBookmarks(): Bookmark[] {
  return useSyncExternalStore(bookmarks.subscribe, () => bookmarks.get().items);
}

export function useIsSaved(id: number): boolean {
  return useSyncExternalStore(bookmarks.subscribe, () => bookmarks.get().items.some((b) => b.id === id));
}

export function toggleBookmark(article: Article): boolean {
  const items = bookmarks.get().items;
  if (items.some((b) => b.id === article.id)) {
    bookmarks.set({ items: items.filter((b) => b.id !== article.id) });
    return false;
  }
  bookmarks.set({ items: [{ ...article, saved_at: new Date().toISOString() }, ...items].slice(0, 500) });
  return true;
}

// ------------------------------------------------------- my feed (prefs)
/** Sources the reader switched off and words they don't want to see. Device-local. */
export interface Prefs {
  hiddenSources: string[];
  muted: string[];
  /** list view: headlines only, no pictures */
  compact: boolean;
}

export const prefs = createStore<Prefs>(
  { hiddenSources: [], muted: [], compact: false },
  { key: "vestnio.prefs.v1", storage: () => localStorage },
);

export function usePrefs(): Prefs {
  return useSyncExternalStore(prefs.subscribe, prefs.get);
}

export function toggleHiddenSource(id: string) {
  const h = prefs.get().hiddenSources;
  prefs.set({ hiddenSources: h.includes(id) ? h.filter((x) => x !== id) : [...h, id] });
}

export function addMuted(word: string): boolean {
  const w = word.trim().toLowerCase().slice(0, 60);
  const m = prefs.get().muted;
  if (!w || m.includes(w) || m.length >= 30) return false;
  prefs.set({ muted: [...m, w] });
  return true;
}

export function removeMuted(word: string) {
  prefs.set({ muted: prefs.get().muted.filter((x) => x !== word) });
}

// ----------------------------------------------------------- read marks
const read = createStore<{ ids: number[] }>({ ids: [] }, { key: "vestnio.read.v1", storage: () => localStorage });
let readSet = new Set(read.get().ids);
read.subscribe(() => (readSet = new Set(read.get().ids)));

export function markRead(id: number) {
  if (readSet.has(id)) return;
  read.set({ ids: [...read.get().ids, id].slice(-3000) });
}

/** The most recently opened articles, newest last (the "For you" profile; never leaves the device except as ids). */
export function recentReadIds(n = 40): number[] {
  return read.get().ids.slice(-n);
}

export function useReadCount(): number {
  return useSyncExternalStore(read.subscribe, () => read.get().ids.length);
}

export function useIsRead(id: number): boolean {
  return useSyncExternalStore(read.subscribe, () => readSet.has(id));
}

// ------------------------------------------------- "new since last visit"
/** When the reader last opened the app (before this session); null on the first visit. */
export const previousVisit: number | null = (() => {
  try {
    // reopening within 10 minutes (Telegram reloads, quick re-checks) counts as the same visit
    const now = Date.now();
    const last = Number(localStorage.getItem("vestnio.visit.last")) || null;
    let prev = Number(localStorage.getItem("vestnio.visit.prev")) || null;
    if (last && now - last > 10 * 60_000) prev = last;
    localStorage.setItem("vestnio.visit.last", String(now));
    if (prev) localStorage.setItem("vestnio.visit.prev", String(prev));
    return prev;
  } catch {
    return null;
  }
})();

// --------------------------------------------- feed order (article swipe)
/** Ids in the order the feed shows them, so the article screen can swipe to neighbours. */
let feedOrder: number[] = [];
export function setFeedOrder(ids: number[]) {
  feedOrder = ids;
}
export function feedNeighbours(id: number): { prev: number | null; next: number | null } {
  const i = feedOrder.indexOf(id);
  if (i < 0) return { prev: null, next: null };
  return { prev: feedOrder[i - 1] ?? null, next: feedOrder[i + 1] ?? null };
}

// cross-tab sync (desktop browsers / Telegram Desktop with several windows)
window.addEventListener("storage", (e) => {
  if (e.key === "vestnio.bookmarks.v1" && e.newValue) {
    try {
      bookmarks.set(JSON.parse(e.newValue));
    } catch {
      /* ignore */
    }
  }
});
