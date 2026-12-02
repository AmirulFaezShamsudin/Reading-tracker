// Decides when it is safe to save a cloud copy, and runs the saving.
// Rule that matters most: a phone with less history than the cloud copy must never
// overwrite it. The phone's own storage stays the main copy; the cloud is a safety copy.
import { exportJson, importJson } from './backup.js';
import { sameBook } from './books.js';
import {
  loadCloud, saveCloud, refreshSession, fetchBackup, uploadBackup,
} from './cloud.js';

export const counts = (state) => ({ books: state.books.length, sessions: state.sessions.length });

const cloudCounts = (snapshot) => ({
  books: Array.isArray(snapshot?.data?.books) ? snapshot.data.books.length : 0,
  sessions: Array.isArray(snapshot?.data?.sessions) ? snapshot.data.sessions.length : 0,
});

// cloudSnapshot is the saved export file (or null when the cloud has nothing yet).
// trusted means this phone wrote the cloud copy last, so it knows everything in it
// (and deleting a book on the phone is a legitimate change).
// An untrusted phone may only upload when it already holds everything the cloud has.
export function canUpload(state, cloudSnapshot, trusted) {
  const mine = counts(state);
  if (mine.books === 0 && mine.sessions === 0) return { ok: false, reason: 'empty-phone' };
  if (!trusted && cloudSnapshot) {
    const cloudBooks = Array.isArray(cloudSnapshot.data?.books) ? cloudSnapshot.data.books : [];
    const cloudSessions = Array.isArray(cloudSnapshot.data?.sessions) ? cloudSnapshot.data.sessions : [];
    const haveBook = (b) => state.books.some((x) => x.id === b.id || sameBook(x, b));
    const haveSession = new Set(state.sessions.map((x) => x.id));
    if (!cloudBooks.every(haveBook) || !cloudSessions.every((x) => haveSession.has(x.id))) {
      return { ok: false, reason: 'restore-first' };
    }
  }
  return { ok: true };
}

const accountKey = (cloud) => `${cloud.config?.url}|${cloud.session?.userId}`;
const sameInstant = (a, b) => Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b);

// Called when the phone's own saved data could not be read: from then on the phone
// must not be trusted to know what the cloud holds.
export function forgetSyncMarker(storage) {
  saveCloud(storage, { ...loadCloud(storage), syncedWith: null });
}

const REFRESH_MARGIN_MS = 60_000;

export function createSyncer({
  getState, setState, storage, fetchFn, now, setTimer, clearTimer, onStatus, debounceMs = 5000,
}) {
  let timer = null;
  let running = false;
  let dirty = false;

  const emit = (kind, extra = {}) => {
    const cloud = loadCloud(storage);
    onStatus?.({ kind, lastSavedAt: cloud.lastSavedAt, ...extra });
  };

  const patch = (change) => saveCloud(storage, { ...loadCloud(storage), ...change });

  // Gives back { config, session } with a fresh token, or null after signing out.
  async function freshAccess(forceRefresh = false) {
    const cloud = loadCloud(storage);
    if (!cloud.config) return null;
    if (!cloud.session) return null;
    if (forceRefresh || cloud.session.expiresAt - REFRESH_MARGIN_MS < now()) {
      const out = await refreshSession(cloud.config, cloud.session, fetchFn, now());
      if (out.ok) {
        patch({ session: out.session });
        return { config: cloud.config, session: out.session };
      }
      if (out.error === 'unauthorized' || out.error === 'bad-response') {
        patch({ session: null });
        return null;
      }
      return { problem: out.error };
    }
    return { config: cloud.config, session: cloud.session };
  }

  // Runs one cloud call, retrying once with a refreshed token if it is turned away.
  async function withAccess(run) {
    let access = await freshAccess();
    if (!access) return { signedOut: true };
    if (access.problem) return { ok: false, error: access.problem };
    let out = await run(access);
    if (!out.ok && out.error === 'unauthorized') {
      access = await freshAccess(true);
      if (!access) return { signedOut: true };
      if (access.problem) return { ok: false, error: access.problem };
      out = await run(access);
      if (!out.ok && out.error === 'unauthorized') {
        patch({ session: null });
        return { signedOut: true };
      }
    }
    return out;
  }

  async function runOnce() {
    const fetched = await withAccess((a) => fetchBackup(a.config, a.session, fetchFn));
    if (fetched.signedOut) return emit('signed-out');
    if (!fetched.ok) return emit('problem', { error: fetched.error });
    const cloud = loadCloud(storage);
    const marker = cloud.syncedWith;
    const sameAccount = Boolean(marker) && marker.key === accountKey(cloud);
    const trusted = sameAccount && (!fetched.backup || sameInstant(marker.updatedAt, fetched.backup.updatedAt));
    const verdict = canUpload(getState(), fetched.backup?.data ?? null, trusted);
    if (!verdict.ok) {
      if (verdict.reason === 'restore-first' || (verdict.reason === 'empty-phone' && fetched.backup)) return emit('needs-restore');
      return emit('ok');
    }
    const data = JSON.parse(exportJson(getState(), now()).json);
    const sent = await withAccess((a) => uploadBackup(a.config, a.session, data, now(), fetchFn));
    if (sent.signedOut) return emit('signed-out');
    if (!sent.ok) {
      patch({ lastError: sent.error });
      return emit('problem', { error: sent.error });
    }
    const after = loadCloud(storage);
    patch({
      lastSavedAt: now(),
      lastError: null,
      syncedWith: { key: accountKey(after), updatedAt: new Date(now()).toISOString() },
    });
    return emit('ok');
  }

  async function syncNow() {
    const cloud = loadCloud(storage);
    if (!cloud.config) return emit('off');
    if (!cloud.session) return emit('signed-out');
    if (running) { dirty = true; return undefined; }
    running = true;
    try {
      do {
        dirty = false;
        emit('working');
        await runOnce();
      } while (dirty);
    } catch {
      emit('problem', { error: 'server' });
    } finally {
      running = false;
    }
    return undefined;
  }

  function notifyChange() {
    const cloud = loadCloud(storage);
    if (!cloud.config || !cloud.session) return;
    if (running) dirty = true;
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => { timer = null; return syncNow(); }, debounceMs);
  }

  let restoring = false;

  async function restore() {
    if (running || restoring) return { ok: false, error: 'busy' };
    restoring = true;
    try {
      const fetched = await withAccess((a) => fetchBackup(a.config, a.session, fetchFn));
      if (fetched.signedOut) { emit('signed-out'); return { ok: false, error: 'unauthorized' }; }
      if (!fetched.ok) { emit('problem', { error: fetched.error }); return fetched; }
      if (!fetched.backup) return { ok: false, error: 'no-backup' };
      let outcome;
      setState((s) => {
        outcome = importJson(s, JSON.stringify(fetched.backup.data));
        return outcome.error ? { state: s, error: outcome.error } : outcome;
      });
      if (outcome.error) return { ok: false, error: outcome.error };
      // The merged phone now holds everything in the cloud, so it may save. The save
      // runs in the background; `done` lets callers wait for it.
      return { ok: true, added: outcome.added, done: syncNow() };
    } finally {
      restoring = false;
    }
  }

  function signOut() {
    if (timer !== null) { clearTimer(timer); timer = null; }
    patch({ session: null });
    emit('signed-out');
  }

  return { notifyChange, syncNow, restore, signOut };
}
