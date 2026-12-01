import { newId } from './store.js';

const MINUTE = 60 * 1000;
const FOUR_HOURS = 4 * 60 * MINUTE;

export function clockIn(state, bookId, now) {
  if (state.activeTimer) return { state, error: 'timer-running' };
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return { state, error: 'unknown-book' };
  if (book.status !== 'reading') return { state, error: 'not-reading' };
  return { state: { ...state, activeTimer: { bookId, startedAt: now } } };
}

export function elapsedMs(state, now) {
  return state.activeTimer ? now - state.activeTimer.startedAt : 0;
}

export function clockOut(state, now, endAt = now) {
  const timer = state.activeTimer;
  if (!timer) return { state, error: 'no-timer' };
  if (endAt <= timer.startedAt) return { state, error: 'end-before-start' };
  const cleared = { ...state, activeTimer: null };
  if (endAt - timer.startedAt < MINUTE) return { state: cleared };
  const session = {
    id: newId(),
    bookId: timer.bookId,
    start: timer.startedAt,
    end: endAt,
    minutes: Math.round((endAt - timer.startedAt) / MINUTE),
  };
  return { state: { ...cleared, sessions: [...state.sessions, session] } };
}

export function isStale(state, now, thresholdMs = FOUR_HOURS) {
  return elapsedMs(state, now) > thresholdMs && state.activeTimer !== null;
}

export function editSession(state, sessionId, { start, end }) {
  if (!state.sessions.some((s) => s.id === sessionId)) return { state, error: 'unknown-session' };
  if (end < start) return { state, error: 'end-before-start' };
  if (end - start < MINUTE) return { state, error: 'zero-length' };
  const minutes = Math.round((end - start) / MINUTE);
  return {
    state: {
      ...state,
      sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, start, end, minutes } : s)),
    },
  };
}

export function deleteSession(state, sessionId) {
  if (!state.sessions.some((s) => s.id === sessionId)) return { state, error: 'unknown-session' };
  return { state: { ...state, sessions: state.sessions.filter((s) => s.id !== sessionId) } };
}

export function addSession(state, bookId, { start, end }, now) {
  if (!state.books.some((b) => b.id === bookId)) return { state, error: 'unknown-book' };
  if (end < start) return { state, error: 'end-before-start' };
  if (end - start < MINUTE) return { state, error: 'zero-length' };
  if (end > now) return { state, error: 'in-future' };
  const session = { id: newId(), bookId, start, end, minutes: Math.round((end - start) / MINUTE) };
  return { state: { ...state, sessions: [...state.sessions, session] } };
}
