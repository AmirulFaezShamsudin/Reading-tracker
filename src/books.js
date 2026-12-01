import { newId } from './store.js';

const norm = (s) => String(s ?? '').trim().toLowerCase();

export const sameBook = (a, b) =>
  (a.olKey && b.olKey && a.olKey === b.olKey) ||
  (norm(a.title) === norm(b.title) && norm(a.author) === norm(b.author));

export function addBook(state, { title, author = '', olKey = null, coverId = null }) {
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) return { state, error: 'title-required' };
  const candidate = { title: cleanTitle, author: String(author ?? '').trim(), olKey, coverId };
  if (state.books.some((b) => sameBook(b, candidate))) return { state, error: 'duplicate' };
  const book = { id: newId(), ...candidate, status: 'reading', finishedCount: 0 };
  return { state: { ...state, books: [...state.books, book] } };
}

function updateBook(state, bookId, change) {
  return { ...state, books: state.books.map((b) => (b.id === bookId ? { ...b, ...change } : b)) };
}

export function finishBook(state, bookId, now) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return { state, error: 'unknown-book' };
  if (state.activeTimer && state.activeTimer.bookId === bookId) return { state, error: 'timer-running' };
  return { state: updateBook(state, bookId, { status: 'finished', finishedCount: book.finishedCount + 1 }) };
}

export function rereadBook(state, bookId) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return { state, error: 'unknown-book' };
  if (book.finishedCount < 1) return { state, error: 'not-finished' };
  return { state: updateBook(state, bookId, { status: 'reading' }) };
}

export function deleteBook(state, bookId) {
  if (!state.books.some((b) => b.id === bookId)) return { state, error: 'unknown-book' };
  const timerIsThisBook = state.activeTimer && state.activeTimer.bookId === bookId;
  return {
    state: {
      ...state,
      books: state.books.filter((b) => b.id !== bookId),
      sessions: state.sessions.filter((s) => s.bookId !== bookId),
      activeTimer: timerIsThisBook ? null : state.activeTimer,
    },
  };
}

export const currentBooks = (state) => state.books.filter((b) => b.status === 'reading');

export const libraryBooks = (state) =>
  state.books
    .filter((b) => b.finishedCount >= 1)
    .sort((a, b) => a.title.localeCompare(b.title));

export const sessionsToDelete = (state, bookId) =>
  state.sessions.filter((s) => s.bookId === bookId).length;
