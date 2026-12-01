const STORAGE_KEY = 'readingTracker.v1';

export function newId() {
  return crypto.randomUUID();
}

export function emptyState() {
  return {
    version: 1,
    books: [],
    sessions: [],
    activeTimer: null,
    prefs: { genres: [], authors: [] },
    lastExportedAt: null,
  };
}

// The browser can refuse to hand out localStorage at all (blocked website data).
export function getStorage(win = globalThis) {
  try {
    const storage = win.localStorage;
    storage.getItem(STORAGE_KEY);
    return storage;
  } catch {
    return null;
  }
}

const isList = (v) => Array.isArray(v);
const isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

// Returns { state, problem }. problem is null, 'no-storage', or 'unreadable'
// (saved text exists but could not be used; a copy is kept under a rescue key first).
export function loadResult(storage, now = Date.now()) {
  if (!storage) return { state: emptyState(), problem: 'no-storage' };
  let text;
  try {
    text = storage.getItem(STORAGE_KEY);
  } catch {
    return { state: emptyState(), problem: 'no-storage' };
  }
  if (!text) return { state: emptyState(), problem: null };
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const usable = parsed && typeof parsed === 'object' && parsed.version === 1
    && (parsed.books === undefined || isList(parsed.books))
    && (parsed.sessions === undefined || isList(parsed.sessions));
  if (!usable) {
    try {
      storage.setItem(`${STORAGE_KEY}.unreadable-${now}`, text);
    } catch {
      // nothing more can be done
    }
    return { state: emptyState(), problem: 'unreadable' };
  }
  const base = emptyState();
  const prefs = parsed.prefs && typeof parsed.prefs === 'object' ? parsed.prefs : {};
  return {
    state: {
      ...base,
      ...parsed,
      prefs: {
        genres: isStringList(prefs.genres) ? prefs.genres : [],
        authors: isStringList(prefs.authors) ? prefs.authors : [],
      },
    },
    problem: null,
  };
}

export const loadState = (storage) => loadResult(storage).state;

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
