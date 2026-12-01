const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

function mondayOf(d) {
  const back = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
}

// The start of the bucket that `date` falls in, as a local Date.
function bucketStart(date, granularity) {
  if (granularity === 'month') return new Date(date.getFullYear(), date.getMonth(), 1);
  if (granularity === 'week') return mondayOf(date);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function bucketOf(start, granularity) {
  if (granularity === 'month') return { key: monthKey(start), label: MONTHS[start.getMonth()] };
  if (granularity === 'week') return { key: dateKey(start), label: `${start.getDate()} ${MONTHS[start.getMonth()]}` };
  return { key: dateKey(start), label: DAYS[start.getDay()] };
}

function stepBack(start, granularity, n) {
  if (granularity === 'month') return new Date(start.getFullYear(), start.getMonth() - n, 1);
  const days = granularity === 'week' ? 7 * n : n;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() - days);
}

export function bucketMinutes(sessions, granularity, now, count) {
  const current = bucketStart(new Date(now), granularity);
  const buckets = [];
  for (let i = count - 1; i >= 0; i--) {
    buckets.push({ ...bucketOf(stepBack(current, granularity, i), granularity), minutes: 0 });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const s of sessions) {
    const { key } = bucketOf(bucketStart(new Date(s.start), granularity), granularity);
    const bucket = byKey.get(key);
    if (bucket) bucket.minutes += s.minutes;
  }
  return buckets;
}

export function minutesByBook(sessions, books) {
  const titles = new Map(books.map((b) => [b.id, b.title]));
  const totals = new Map();
  for (const s of sessions) {
    if (!titles.has(s.bookId)) continue;
    totals.set(s.bookId, (totals.get(s.bookId) ?? 0) + s.minutes);
  }
  return [...totals]
    .map(([bookId, minutes]) => ({ bookId, title: titles.get(bookId), minutes }))
    .sort((a, b) => b.minutes - a.minutes);
}

export function formatMinutes(total) {
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours === 0) return `${mins}m`;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

const STEPS = [5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 300, 600, 1200, 1800, 3000, 6000];
const MAX_INTERVALS = 4;

// Tidy y-axis for minutes: a round step, at most 4 intervals, and the top tick above the biggest bar.
export function niceScale(maxMinutes) {
  const max = Math.max(1, maxMinutes);
  const step = STEPS.find((s) => Math.ceil(max / s) <= MAX_INTERVALS)
    ?? Math.ceil(max / MAX_INTERVALS / 6000) * 6000;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { step, top, ticks };
}
