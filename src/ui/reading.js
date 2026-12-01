import { currentBooks, finishBook, deleteBook, sessionsToDelete } from '../books.js';
import { clockIn, clockOut, elapsedMs, isStale, editSession, deleteSession, addSession } from '../timer.js';
import { bucketMinutes, formatMinutes } from '../stats.js';
import { exportIsOverdue, daysSinceExport } from '../backup.js';
import { h } from './dom.js';
import {
  formatClock, toLocalInput, fromLocalInput, spineColor, formatSessionRange, formatTimeOfDay,
} from './format.js';
import { messageFor } from './messages.js';
import { openAddBookSheet } from './add-book.js';

const MINUTE = 60 * 1000;
const RECENT_SESSIONS = 10;

export function renderReading(root, ctx) {
  let editingId = null;
  let logging = false;
  let tick = null;

  function draw() {
    clearInterval(tick);
    tick = null;
    const state = ctx.getState();
    const now = ctx.now();
    const stale = isStale(state, now);
    const timing = state.activeTimer && !stale;
    const titleOf = (bookId) => state.books.find((b) => b.id === bookId)?.title;

    const todayMinutes = bucketMinutes(state.sessions, 'day', now, 1)[0].minutes;
    const nodes = [
      h('header', { class: 'top' },
        h('h1', {}, 'Reading'),
        h('p', { class: 'today', 'data-testid': 'today-total' }, 'Today ', h('strong', {}, formatMinutes(todayMinutes)))),
    ];

    if (exportIsOverdue(state, now)) nodes.push(backupReminder(state, now));
    if (stale) nodes.push(stalePanel(state, now, titleOf(state.activeTimer.bookId) ?? 'your book'));

    let timerEl = null;
    if (timing) {
      timerEl = h('p', { class: 'now-timer', 'data-testid': 'timer' }, formatClock(elapsedMs(state, now)));
      nodes.push(nowPanel(titleOf(state.activeTimer.bookId) ?? 'Your book', timerEl));
    }

    nodes.push(bookList(state));
    nodes.push(h('button', { class: 'btn btn-add', type: 'button', onclick: () => openAddBookSheet(ctx) }, 'Add a book'));
    nodes.push(logForm(state, now));
    nodes.push(sessionList(state));
    root.replaceChildren(...nodes);

    if (timing) {
      tick = setInterval(() => {
        const s = ctx.getState();
        const n = ctx.now();
        if (!s.activeTimer) return;
        if (isStale(s, n)) draw();
        else timerEl.textContent = formatClock(elapsedMs(s, n));
      }, 1000);
    }
  }

  function backupReminder(state, now) {
    const days = daysSinceExport(state, now);
    const text = days === null
      ? "Your reading history hasn't been backed up yet."
      : `Your reading history hasn't been backed up in ${days} days.`;
    return h('div', { class: 'notice' }, h('p', {}, text), h('button', { class: 'btn', type: 'button', onclick: () => ctx.go('backup') }, 'Back up'));
  }

  function nowPanel(title, timerEl) {
    return h('section', { class: 'now', 'aria-label': 'Now reading' },
      h('div', { class: 'ribbon', 'aria-hidden': 'true' }),
      h('div', { class: 'now-body' },
        h('p', { class: 'now-title' }, title),
        timerEl,
        h('button', {
          class: 'btn btn-stop', type: 'button',
          onclick: () => {
            const error = ctx.update((s) => clockOut(s, ctx.now()));
            if (error) ctx.toast(messageFor(error));
          },
        }, 'Clock out')));
  }

  function stalePanel(state, now, title) {
    const startedAt = state.activeTimer.startedAt;
    const input = h('input', {
      type: 'datetime-local', name: 'end', id: 'stale-end',
      value: toLocalInput(Math.min(startedAt + 30 * MINUTE, now)),
      min: toLocalInput(startedAt), max: toLocalInput(now),
    });
    const save = () => {
      const end = fromLocalInput(input.value);
      if (end === null) return ctx.toast('Pick when you stopped reading.');
      if (end > ctx.now()) return ctx.toast("That time hasn't happened yet.");
      const error = ctx.update((s) => clockOut(s, ctx.now(), end));
      if (error) ctx.toast(messageFor(error));
    };
    return h('section', { class: 'stale', 'aria-label': 'Timer check' },
      h('h2', {}, 'Still reading?'),
      h('p', {}, `You clocked in on ${title} at ${formatTimeOfDay(startedAt)} and the timer is still running. When did you stop?`),
      h('label', { class: 'field', for: 'stale-end' }, 'I stopped at', input),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: save }, 'Save session'),
        h('button', {
          class: 'btn', type: 'button',
          onclick: () => {
            if (window.confirm('Throw away this timer?\n\nNothing will be saved for this reading time.')) {
              ctx.update((s) => ({ ...s, activeTimer: null }));
            }
          },
        }, 'Discard')));
  }

  function bookList(state) {
    const books = currentBooks(state);
    if (books.length === 0) {
      return h('p', { class: 'empty' }, 'No books yet. Add a book to start timing your reading.');
    }
    const timerBookId = state.activeTimer?.bookId;
    return h('ul', { class: 'rows', 'aria-label': 'Books you are reading' }, books.map((book) => {
      const isTiming = timerBookId === book.id;
      return h('li', { class: 'book-row', style: `--spine:${spineColor(book.title)}` },
        h('p', { class: 'book-title' }, book.title),
        book.author ? h('p', { class: 'book-author' }, book.author) : null,
        isTiming ? h('p', { class: 'timing-badge' }, 'Timing now') : null,
        h('div', { class: 'actions' },
          isTiming ? null : h('button', {
            class: 'btn btn-primary', type: 'button',
            disabled: Boolean(state.activeTimer),
            'aria-label': `Clock in to ${book.title}`,
            onclick: () => {
              const error = ctx.update((s) => clockIn(s, book.id, ctx.now()));
              if (error) ctx.toast(messageFor(error));
            },
          }, 'Clock in'),
          h('button', {
            class: 'btn', type: 'button', 'aria-label': `Finished ${book.title}`,
            onclick: () => {
              const error = ctx.update((s) => finishBook(s, book.id, ctx.now()));
              if (error === 'timer-running') ctx.toast('Clock out before finishing this book.');
              else if (error) ctx.toast(messageFor(error));
            },
          }, 'Finished'),
          h('button', {
            class: 'btn btn-quiet btn-danger', type: 'button', 'aria-label': `Delete ${book.title}`,
            onclick: () => {
              const current = ctx.getState();
              const count = sessionsToDelete(current, book.id);
              const lines = [count === 0
                ? 'It has no saved reading sessions.'
                : `This also deletes ${count} reading ${count === 1 ? 'session' : 'sessions'}.`];
              if (current.activeTimer?.bookId === book.id) lines.push('Its running timer will also be thrown away.');
              if (!window.confirm(`Delete "${book.title}"?\n\n${lines.join('\n')}`)) return;
              const error = ctx.update((s) => deleteBook(s, book.id));
              if (error) ctx.toast(messageFor(error));
            },
          }, 'Delete')));
    }));
  }

  function logForm(state, now) {
    const books = state.books;
    if (books.length === 0) return h('div', {});
    if (!logging) {
      return h('button', { class: 'btn', type: 'button', onclick: () => { logging = true; draw(); } }, 'Log time by hand');
    }
    const pick = h('select', { name: 'book', id: 'log-book' },
      books.map((b) => h('option', { value: b.id }, b.title)));
    const start = h('input', { type: 'datetime-local', name: 'start', id: 'log-start', value: toLocalInput(now - 60 * MINUTE), max: toLocalInput(now) });
    const end = h('input', { type: 'datetime-local', name: 'end', id: 'log-end', value: toLocalInput(now), max: toLocalInput(now) });
    return h('form', {
      class: 'log-form',
      onsubmit: (event) => {
        event.preventDefault();
        const from = fromLocalInput(start.value);
        const to = fromLocalInput(end.value);
        if (from === null || to === null) return ctx.toast('Fill in both times.');
        const error = ctx.update((s) => addSession(s, pick.value, { start: from, end: to }, ctx.now()));
        if (error) return ctx.toast(messageFor(error));
        logging = false;
        draw();
        return undefined;
      },
    },
    h('h2', {}, 'Log time by hand'),
    h('label', { class: 'field', for: pick.id }, 'Book', pick),
    h('label', { class: 'field', for: start.id }, 'Started', start),
    h('label', { class: 'field', for: end.id }, 'Stopped', end),
    h('div', { class: 'actions' },
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save time'),
      h('button', { class: 'btn', type: 'button', onclick: () => { logging = false; draw(); } }, 'Cancel')));
  }

  function sessionList(state) {
    const recent = [...state.sessions].sort((a, b) => b.start - a.start).slice(0, RECENT_SESSIONS);
    if (recent.length === 0) return h('div', {});
    return h('section', {},
      h('h2', {}, 'Recent sessions'),
      h('ul', { class: 'rows' }, recent.map((session) => sessionRow(state, session))));
  }

  function sessionRow(state, session) {
    const title = state.books.find((b) => b.id === session.bookId)?.title ?? 'Deleted book';
    const row = h('li', { class: 'session-row', 'data-testid': 'session' },
      h('div', { class: 'session-main' },
        h('div', {},
          h('p', { class: 'session-title' }, title),
          h('p', { class: 'session-when' }, formatSessionRange(session.start, session.end))),
        h('p', { class: 'session-mins' }, formatMinutes(session.minutes))));

    if (editingId === session.id) {
      const start = h('input', { type: 'datetime-local', name: 'start', id: `start-${session.id}`, value: toLocalInput(session.start) });
      const end = h('input', { type: 'datetime-local', name: 'end', id: `end-${session.id}`, value: toLocalInput(session.end) });
      row.append(h('form', {
        onsubmit: (event) => {
          event.preventDefault();
          const from = fromLocalInput(start.value);
          const to = fromLocalInput(end.value);
          if (from === null || to === null) return ctx.toast('Fill in both times.');
          const error = ctx.update((s) => editSession(s, session.id, { start: from, end: to }));
          if (error) ctx.toast(messageFor(error));
        },
      },
      h('label', { class: 'field', for: start.id }, 'Started', start),
      h('label', { class: 'field', for: end.id }, 'Stopped', end),
      h('div', { class: 'actions' },
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save changes'),
        h('button', { class: 'btn', type: 'button', onclick: () => { editingId = null; draw(); } }, 'Cancel'))));
    } else {
      row.append(h('div', { class: 'actions' },
        h('button', { class: 'btn btn-quiet', type: 'button', 'aria-label': `Edit session of ${title}`, onclick: () => { editingId = session.id; draw(); } }, 'Edit'),
        h('button', {
          class: 'btn btn-quiet btn-danger', type: 'button', 'aria-label': `Delete session of ${title}`,
          onclick: () => {
            if (window.confirm('Delete this reading session?')) ctx.update((s) => deleteSession(s, session.id));
          },
        }, 'Delete')));
    }
    return row;
  }

  draw();
  return () => clearInterval(tick);
}
