const SEARCH_URL = 'https://openlibrary.org/search.json';
const FIELDS = 'key,title,author_name,cover_i,subject';

export const coverUrl = (coverId, size = 'S') =>
  `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;

function toResult(doc) {
  if (!doc || typeof doc !== 'object' || typeof doc.key !== 'string' || typeof doc.title !== 'string') return null;
  return {
    title: doc.title,
    author: Array.isArray(doc.author_name) && typeof doc.author_name[0] === 'string' ? doc.author_name[0] : '',
    olKey: doc.key,
    coverId: typeof doc.cover_i === 'number' ? doc.cover_i : null,
    subjects: Array.isArray(doc.subject) ? doc.subject.filter((s) => typeof s === 'string') : [],
  };
}

export async function searchBooks(query, fetchFn = fetch, timeoutMs = 8000) {
  const q = String(query ?? '').trim();
  if (!q) return { results: [] };

  const url = `${SEARCH_URL}?q=${encodeURIComponent(q)}&limit=10&fields=${FIELDS}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchFn(url, { signal: controller.signal });
  } catch {
    return { results: [], error: 'offline' };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) return { results: [], error: 'bad-response' };
  let body;
  try {
    body = await response.json();
  } catch {
    return { results: [], error: 'bad-response' };
  }
  if (!body || !Array.isArray(body.docs)) return { results: [], error: 'bad-response' };
  return { results: body.docs.map(toResult).filter(Boolean) };
}
