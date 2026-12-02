import { loadResult, saveState, getStorage } from './store.js';
import { renderReading } from './ui/reading.js';
import { renderLibrary } from './ui/library.js';
import { renderCharts } from './ui/charts.js';
import { renderDiscover } from './ui/discover.js';
import { renderSettings } from './ui/settings.js';
import { h, clear } from './ui/dom.js';
import { createSyncer, forgetSyncMarker } from './sync.js';
import { loadCloud } from './cloud.js';

// Screens register here. A tab without a renderer shows a short placeholder.
const RENDERERS = {
  reading: renderReading,
  library: renderLibrary,
  charts: renderCharts,
  discover: renderDiscover,
  backup: renderSettings,
};

const storage = getStorage();
const loaded = loadResult(storage);
let state = loaded.state;
const PROBLEM_TEXT = {
  'no-storage': "Your browser is blocking this app from storing data, so it can't save anything you do. In Settings > Safari, turn off \"Block All Cookies\" and reopen the app.",
  unreadable: "Your saved reading history couldn't be read, so the app started empty. A copy of the old data was kept on this phone.",
};
let activeTab = 'reading';
let cleanup = null;
let toastTimer = null;

const view = document.getElementById('view');
const toastEl = document.getElementById('toast');
const tabButtons = [...document.querySelectorAll('#tabs button')];

export const getState = () => state;

// Optional cloud backup. All of it is quiet unless the owner has set it up.
let cloudStatus = null;
const cloudListeners = new Set();
const fetchFn = (...args) => fetch(...args);
const syncer = createSyncer({
  getState,
  setState: (change) => update(change),
  storage,
  fetchFn,
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id),
  onStatus: (status) => {
    cloudStatus = status;
    for (const listener of cloudListeners) listener(status);
  },
});
const cloud = {
  storage,
  fetchFn,
  syncer,
  status: () => cloudStatus ?? deriveCloudStatus(),
  subscribe: (listener) => { cloudListeners.add(listener); return () => cloudListeners.delete(listener); },
};
function deriveCloudStatus() {
  const saved = loadCloud(storage);
  if (!saved.config) return { kind: 'off', lastSavedAt: null };
  if (!saved.session) return { kind: 'signed-out', lastSavedAt: null };
  return { kind: 'ok', lastSavedAt: saved.lastSavedAt };
}

export function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4000);
}

// `change` receives the current state and returns either a new state or { state, error }.
// Returns the error code, if there was one. Saves and redraws only when something changed.
export function update(change) {
  const out = change(state);
  const next = out && out.state ? out.state : out;
  const error = out && out.error;
  if (next !== state) {
    state = next;
    if (!saveState(storage, state)) {
      toast("Couldn't save your changes. Your phone's storage may be full or blocked.");
    }
    syncer.notifyChange();
    render();
  }
  return error;
}

export function go(tabId) {
  activeTab = tabId;
  render();
  view.scrollTo?.(0, 0);
  window.scrollTo(0, 0);
}

const ctx = { getState, update, toast, go, now: () => Date.now(), cloud };

function render() {
  if (cleanup) cleanup();
  cleanup = null;
  for (const button of tabButtons) {
    if (button.dataset.tab === activeTab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  clear(view);
  const renderer = RENDERERS[activeTab];
  if (renderer) {
    cleanup = renderer(view, ctx) || null;
  } else {
    view.append(h('p', { class: 'empty' }, 'This screen is on its way.'));
  }
  if (loaded.problem) view.prepend(h('p', { class: 'notice', role: 'alert' }, PROBLEM_TEXT[loaded.problem]));
}

for (const button of tabButtons) {
  button.addEventListener('click', () => go(button.dataset.tab));
}

// When the phone is unlocked or the app is reopened, redraw so the timer and the
// "Still reading?" check reflect the real time.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    render();
    syncer.syncNow();
  }
});
window.addEventListener('pageshow', render);

// If the phone's own data could not be read, it must not be trusted to know what the cloud holds.
if (loaded.problem === 'unreadable') forgetSyncMarker(storage);
render();
syncer.syncNow();

// Save the app on the phone so it also opens without internet.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Offline use is a bonus; the app works the same without it.
    });
  });
}
