const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

// Cloth-binding colors. A book keeps the same one on every screen.
export const SPINE_COLORS = ['#2E6B66', '#6E3B63', '#B48A22', '#3B5F96', '#5F7332', '#5A5A78'];

export function spineColor(title) {
  const text = String(title ?? '').trim().toLowerCase();
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return SPINE_COLORS[hash % SPINE_COLORS.length];
}

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${pad(h)}:${pad(m)}:${pad(total % 60)}`;
}

export function toLocalInput(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(text ?? ''));
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi).getTime();
}

export function formatTimeOfDay(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatSessionRange(start, end) {
  const d = new Date(start);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${formatTimeOfDay(start)}–${formatTimeOfDay(end)}`;
}

// The full wording of a chart bucket, used in tooltips and the table view.
export function longBucketLabel(granularity, { key, label }) {
  const [year, month, day] = key.split('-').map(Number);
  if (granularity === 'week') return `Week of ${label}`;
  if (granularity === 'month') return `${label} ${year}`;
  const weekday = DAYS[new Date(year, month - 1, day).getDay()];
  return `${weekday} ${day} ${MONTHS[month - 1]}`;
}

// Short y-axis labels: 0, 45m, 1h, 1.5h
export function formatTick(minutes) {
  if (minutes === 0) return '0';
  if (minutes < 60) return `${minutes}m`;
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}
