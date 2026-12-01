import { bucketMinutes, minutesByBook, formatMinutes, niceScale } from '../stats.js';
import { h, s } from './dom.js';
import { longBucketLabel, formatTick } from './format.js';

const VIEWS = [
  { id: 'day', label: 'Day', count: 7, title: 'Last 7 days' },
  { id: 'week', label: 'Week', count: 8, title: 'Last 8 weeks' },
  { id: 'month', label: 'Month', count: 6, title: 'Last 6 months' },
  { id: 'book', label: 'By book' },
];

// Chart geometry, in the SVG's own units (1 unit is 1 CSS pixel on a 390px-wide phone).
const W = 358;
const H = 232;
const LEFT = 52;
const TOP = 28;
const BOTTOM = 30;
const PLOT_H = H - TOP - BOTTOM;
const MAX_BAR = 24;
const BOOKS_SHOWN = 8;

let lastView = 'day'; // remembered while the app stays open

const plural = (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

// A column with a square foot and a 4px rounded top.
function columnPath(x, y, width, height) {
  const r = Math.min(4, height, width / 2);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

export function renderCharts(root, ctx) {
  const state = ctx.getState();
  const now = ctx.now();
  let view = lastView;
  let tooltip = null;

  const closeTooltip = () => { if (tooltip) tooltip.hidden = true; };
  const onOutsideTap = (event) => { if (!event.target.closest?.('[data-testid="bucket"]')) closeTooltip(); };
  document.addEventListener('click', onOutsideTap);

  function draw() {
    const nodes = [
      h('header', { class: 'top' }, h('h1', {}, 'Charts')),
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Chart view' }, VIEWS.map((v) =>
        h('button', {
          class: 'seg', type: 'button', 'aria-pressed': String(v.id === view),
          onclick: () => { view = v.id; lastView = v.id; draw(); },
        }, v.label))),
    ];

    if (state.sessions.length === 0) {
      nodes.push(h('p', { class: 'empty' }, 'No reading logged yet. Clock in on a book to start.'));
    } else if (view === 'book') {
      nodes.push(...bookView());
    } else {
      nodes.push(...timeView(VIEWS.find((v) => v.id === view)));
    }
    root.replaceChildren(...nodes);
  }

  function timeView({ id, count, title }) {
    const buckets = bucketMinutes(state.sessions, id, now, count);
    const total = buckets.reduce((sum, b) => sum + b.minutes, 0);
    const summary = h('p', { class: 'chart-summary' }, `${title}: ${formatMinutes(total)}`);
    if (total === 0) return [summary, h('p', { class: 'empty' }, 'Nothing logged in this period. Try another view.')];

    const peak = Math.max(...buckets.map((b) => b.minutes));
    const { top, ticks } = niceScale(peak);
    const slot = (W - LEFT - 4) / count;
    const barWidth = Math.min(MAX_BAR, slot - 8);
    const yOf = (minutes) => TOP + PLOT_H - (minutes / top) * PLOT_H;
    const labelEvery = id === 'week' ? 2 : 1; // week labels are wide; label every other one
    const peakIndex = buckets.findIndex((b) => b.minutes === peak);
    const lastIndex = count - 1;

    const grid = ticks.map((t) => s('g', {},
      s('line', { class: 'grid', x1: LEFT, x2: W, y1: yOf(t), y2: yOf(t) }),
      s('text', { class: 'axis-text', x: LEFT - 8, y: yOf(t) + 5, 'text-anchor': 'end' }, formatTick(t))));

    const columns = buckets.map((bucket, i) => {
      const cx = LEFT + i * slot + slot / 2;
      const barHeight = bucket.minutes > 0 ? Math.max(2, (bucket.minutes / top) * PLOT_H) : 0;
      const barTop = TOP + PLOT_H - barHeight;
      const labelled = i === peakIndex || (i === lastIndex && bucket.minutes > 0 && lastIndex - peakIndex >= 2);
      const longLabel = longBucketLabel(id, bucket);
      const group = s('g', {
        class: 'col', 'data-testid': 'bucket', tabindex: '0', role: 'img',
        'aria-label': `${id === 'week' ? 'Week of ' : ''}${bucket.label}: ${plural(bucket.minutes)}`,
        onclick: () => showTip(group, bucket, longLabel),
        onfocus: () => showTip(group, bucket, longLabel),
        onpointerenter: (event) => { if (event.pointerType === 'mouse') showTip(group, bucket, longLabel); },
        onpointerleave: (event) => { if (event.pointerType === 'mouse') closeTooltip(); },
        onblur: closeTooltip,
      },
      s('rect', { class: 'hit', x: LEFT + i * slot, y: TOP - 4, width: slot, height: PLOT_H + BOTTOM + 4 }),
      barHeight > 0
        ? s('path', { class: 'bar', 'data-testid': 'bar', d: columnPath(cx - barWidth / 2, barTop, barWidth, barHeight) })
        : null,
      labelled && barHeight > 0
        ? s('text', { class: 'value-text', x: Math.min(Math.max(cx, LEFT + 22), W - 22), y: barTop - 7, 'text-anchor': 'middle' }, formatMinutes(bucket.minutes))
        : null,
      (lastIndex - i) % labelEvery === 0
        ? s('text', { class: 'axis-text', x: cx, y: H - 8, 'text-anchor': 'middle' }, bucket.label)
        : null);
      return group;
    });

    tooltip = h('div', { class: 'tooltip', role: 'tooltip', hidden: true });
    const chart = h('div', { class: 'chart' },
      s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', 'aria-label': `${title}, minutes read`, role: 'group' }, grid, columns),
      tooltip);

    const table = h('details', { class: 'table-view' },
      h('summary', {}, 'View as table'),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Period'), h('th', { scope: 'col' }, 'Time read'))),
        h('tbody', {}, buckets.map((b) => h('tr', {}, h('th', { scope: 'row' }, longBucketLabel(id, b)), h('td', {}, formatMinutes(b.minutes)))))));

    return [summary, chart, table];
  }

  function showTip(group, bucket, longLabel) {
    const wrap = tooltip.parentElement;
    const anchor = group.querySelector('.bar') ?? group.querySelector('.hit');
    const wrapBox = wrap.getBoundingClientRect();
    const box = anchor.getBoundingClientRect();
    tooltip.replaceChildren(h('strong', {}, formatMinutes(bucket.minutes)), h('span', {}, longLabel));
    tooltip.hidden = false;
    const half = tooltip.offsetWidth / 2;
    const center = box.left - wrapBox.left + box.width / 2;
    tooltip.style.left = `${Math.min(Math.max(center, half + 4), wrapBox.width - half - 4)}px`;
    tooltip.style.top = `${box.top - wrapBox.top - 8}px`;
  }

  function bookView() {
    const books = minutesByBook(state.sessions, state.books);
    const total = books.reduce((sum, b) => sum + b.minutes, 0);
    const shown = books.slice(0, BOOKS_SHOWN);
    const longest = shown[0]?.minutes || 1;
    const nodes = [
      h('p', { class: 'chart-summary' }, `All time: ${formatMinutes(total)}`),
      h('ul', { class: 'book-bars' }, shown.map((b) =>
        h('li', { class: 'book-bar', 'data-testid': 'book-bar', role: 'img', 'aria-label': `${b.title}: ${plural(b.minutes)}` },
          h('div', { class: 'bb-head' }, h('span', { class: 'bb-title' }, b.title), h('span', { class: 'bb-value' }, formatMinutes(b.minutes))),
          h('div', { class: 'bb-track' }, h('div', { class: 'bb-fill', style: `width:${Math.max(1, (b.minutes / longest) * 100)}%` }))))),
    ];
    if (books.length > BOOKS_SHOWN) nodes.push(h('p', { class: 'empty' }, `Showing your ${BOOKS_SHOWN} most-read books.`));
    return nodes;
  }

  draw();
  return () => document.removeEventListener('click', onOutsideTap);
}
