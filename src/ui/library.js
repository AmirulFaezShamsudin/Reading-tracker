import { libraryBooks, rereadBook, deleteBook, sessionsToDelete } from '../books.js';
import { coverUrl } from '../openlibrary.js';
import { h } from './dom.js';
import { spineColor } from './format.js';
import { messageFor } from './messages.js';

export function renderLibrary(root, ctx) {
  const state = ctx.getState();
  const books = libraryBooks(state);

  function row(book) {
    const readAgainNow = book.status === 'reading';
    return h('li', { class: 'book-row library-row', style: `--spine:${spineColor(book.title)}` },
      h('div', { class: 'library-main' },
        book.coverId
          ? h('img', {
            class: 'cover', src: coverUrl(book.coverId, 'S'), alt: '', width: 44, height: 66, loading: 'lazy',
            onerror: (event) => event.target.remove(),
          })
          : null,
        h('div', { class: 'result-info' },
          h('p', { class: 'book-title' }, book.title),
          book.author ? h('p', { class: 'book-author' }, book.author) : null,
          book.finishedCount > 1 ? h('p', { class: 'read-count' }, `Read ${book.finishedCount} times`) : null,
          readAgainNow ? h('p', { class: 'timing-badge' }, 'Reading again now') : null)),
      h('div', { class: 'actions' },
        readAgainNow ? null : h('button', {
          class: 'btn', type: 'button', 'aria-label': `Read again: ${book.title}`,
          onclick: () => {
            const error = ctx.update((s) => rereadBook(s, book.id));
            if (error) ctx.toast(messageFor(error));
          },
        }, 'Read again'),
        h('button', {
          class: 'btn btn-quiet btn-danger', type: 'button', 'aria-label': `Delete ${book.title}`,
          onclick: () => {
            const count = sessionsToDelete(ctx.getState(), book.id);
            const detail = count === 0
              ? 'It has no saved reading sessions.'
              : `This also deletes ${count} reading ${count === 1 ? 'session' : 'sessions'}.`;
            if (!window.confirm(`Delete "${book.title}"?\n\n${detail}`)) return;
            const error = ctx.update((s) => deleteBook(s, book.id));
            if (error) ctx.toast(messageFor(error));
          },
        }, 'Delete')));
  }

  root.replaceChildren(
    h('header', { class: 'top' },
      h('h1', {}, 'Library'),
      h('p', { class: 'today' }, h('strong', {}, String(books.length)), books.length === 1 ? ' book' : ' books')),
    books.length === 0
      ? h('p', { class: 'empty' }, 'Books you finish appear here. To add one you have already read, add it on the Reading tab and tap Finished.')
      : h('ul', { class: 'rows', 'aria-label': 'Books you have read' }, books.map(row)));
}
