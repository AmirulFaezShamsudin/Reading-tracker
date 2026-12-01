import { sameBook } from './books.js';

const DAY = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

export function exportJson(state, now) {
  const d = new Date(now);
  const filename = `reading-tracker-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  const json = JSON.stringify(
    {
      app: 'reading-tracker',
      version: 1,
      exportedAt: now,
      data: { books: state.books, sessions: state.sessions, prefs: state.prefs },
    },
    null,
    2,
  );
  return { json, filename, state: { ...state, lastExportedAt: now } };
}

const isString = (v) => typeof v === 'string' && v.length > 0;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

function parseFile(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!file || typeof file !== 'object' || file.app !== 'reading-tracker' || file.version !== 1) return null;
  const data = file.data;
  if (!data || !Array.isArray(data.books) || !Array.isArray(data.sessions)) return null;
  if (!data.prefs || !isStringList(data.prefs.genres) || !isStringList(data.prefs.authors)) return null;
  const booksOk = data.books.every((b) => b && isString(b.id) && isString(b.title));
  const sessionsOk = data.sessions.every(
    (s) => s && isString(s.id) && isString(s.bookId) && isNumber(s.start) && isNumber(s.end) && isNumber(s.minutes),
  );
  return booksOk && sessionsOk ? data : null;
}

const cleanBook = (b) => ({
  id: b.id,
  title: b.title,
  author: typeof b.author === 'string' ? b.author : '',
  olKey: typeof b.olKey === 'string' ? b.olKey : null,
  coverId: isNumber(b.coverId) ? b.coverId : null,
  status: b.status === 'finished' ? 'finished' : 'reading',
  finishedCount: isNumber(b.finishedCount) && b.finishedCount >= 0 ? Math.floor(b.finishedCount) : 0,
});

const union = (a, b) => [...a, ...b.filter((x) => !a.some((y) => y.toLowerCase() === x.toLowerCase()))];

export function importJson(state, text) {
  const data = parseFile(text);
  if (!data) return { state, added: { books: 0, sessions: 0 }, error: 'invalid-file' };

  // Match imported books to ones already here (same id, or same Open Library key,
  // or same title and author) so restoring never creates a second copy of a book.
  const books = [...state.books];
  const idMap = new Map();
  const newBooks = [];
  const bumps = new Map();
  for (const raw of data.books) {
    const b = cleanBook(raw);
    const match = books.find((x) => x.id === b.id) ?? books.find((x) => sameBook(x, b));
    if (match) {
      idMap.set(raw.id, match.id);
      if (b.finishedCount > match.finishedCount) bumps.set(match.id, b.finishedCount);
    } else {
      idMap.set(raw.id, b.id);
      books.push(b);
      newBooks.push(b);
    }
  }

  const haveSessions = new Set(state.sessions.map((s) => s.id));
  const newSessions = [];
  for (const s of data.sessions) {
    const bookId = idMap.get(s.bookId);
    if (haveSessions.has(s.id) || !bookId) continue;
    haveSessions.add(s.id);
    newSessions.push({ id: s.id, bookId, start: s.start, end: s.end, minutes: s.minutes });
  }

  return {
    state: {
      ...state,
      books: [...state.books.map((b) => (bumps.has(b.id) ? { ...b, finishedCount: bumps.get(b.id) } : b)), ...newBooks],
      sessions: [...state.sessions, ...newSessions],
      prefs: {
        genres: union(state.prefs.genres, data.prefs.genres),
        authors: union(state.prefs.authors, data.prefs.authors),
      },
    },
    added: { books: newBooks.length, sessions: newSessions.length },
  };
}

export function daysSinceExport(state, now) {
  if (state.lastExportedAt === null) return null;
  return Math.floor((now - state.lastExportedAt) / DAY);
}

export function exportIsOverdue(state, now) {
  const days = daysSinceExport(state, now);
  if (days === null) return state.sessions.length > 0;
  return days > 30;
}
