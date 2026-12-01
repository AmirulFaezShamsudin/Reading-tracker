import { searchBooks } from './openlibrary.js';

export const GENRE_CHOICES = [
  'fiction', 'fantasy', 'science fiction', 'mystery', 'romance', 'history',
  'biography', 'self-help', 'business', 'science', 'philosophy', 'psychology',
];

const MAX_QUERIES = 6;
const norm = (s) => String(s ?? '').trim().toLowerCase();

// Alternate genres and authors so both kinds of preference get a turn within the cap.
function buildQueries({ genres, authors }) {
  const queries = [];
  const longest = Math.max(genres.length, authors.length);
  for (let i = 0; i < longest && queries.length < MAX_QUERIES; i++) {
    if (i < genres.length) queries.push(`subject:"${genres[i]}"`);
    if (queries.length < MAX_QUERIES && i < authors.length) queries.push(`author:"${authors[i]}"`);
  }
  return queries;
}

export async function fetchSuggestions(prefs, fetchFn = fetch) {
  const queries = buildQueries(prefs);
  if (queries.length === 0) return { results: [] };

  const outcomes = await Promise.all(queries.map((q) => searchBooks(q, fetchFn)));
  const failures = outcomes.filter((o) => o.error);
  if (failures.length === outcomes.length) return { results: [], error: failures[0].error };

  const seen = new Set();
  const results = [];
  for (const outcome of outcomes) {
    for (const book of outcome.results) {
      if (seen.has(book.olKey)) continue;
      seen.add(book.olKey);
      results.push(book);
    }
  }
  return { results };
}

export function filterSuggestions(results, state) {
  return results.filter(
    (r) =>
      !state.books.some(
        (b) => (b.olKey && b.olKey === r.olKey) || (norm(b.title) === norm(r.title) && norm(b.author) === norm(r.author)),
      ),
  );
}

export function togglePref(state, kind, value) {
  const clean = String(value ?? '').trim();
  if (!clean) return state;
  const current = state.prefs[kind];
  const has = current.some((v) => norm(v) === norm(clean));
  const next = has ? current.filter((v) => norm(v) !== norm(clean)) : [...current, clean];
  return { ...state, prefs: { ...state.prefs, [kind]: next } };
}
