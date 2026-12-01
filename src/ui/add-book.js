import { addBook } from '../books.js';
import { searchBooks, coverUrl } from '../openlibrary.js';
import { h } from './dom.js';
import { spineColor } from './format.js';
import { messageFor } from './messages.js';

const SEARCH_FAILED = {
  offline: "Couldn't reach Open Library. You can still add the book by hand.",
  'bad-response': 'Open Library sent back something unexpected. You can still add the book by hand.',
};

// Opens the "Add a book" sheet: search Open Library, or type the book in by hand.
export function openAddBookSheet(ctx) {
  let searchId = 0; // lets a newer search replace an older one that is still loading

  const message = h('p', { class: 'sheet-message', role: 'status' });
  const results = h('ul', { class: 'rows results', 'aria-label': 'Search results' });
  const searchInput = h('input', { id: 'sheet-query', type: 'search', name: 'q', enterkeyhint: 'search', autocomplete: 'off' });
  const searchButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Search');
  const titleInput = h('input', { id: 'sheet-title-input', type: 'text', name: 'title', autocomplete: 'off' });
  const authorInput = h('input', { id: 'sheet-author-input', type: 'text', name: 'author', autocomplete: 'off' });

  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-heading' });

  function finish(result, title) {
    if (result.error) {
      message.textContent = messageFor(result.error);
      return;
    }
    dialog.close();
    ctx.toast(`Added ${title} to your reading list.`);
  }

  function add(book) {
    let outcome;
    ctx.update((state) => {
      outcome = addBook(state, book);
      return outcome;
    });
    finish(outcome, book.title.trim() || 'the book');
  }

  function resultRow(book) {
    return h('li', { class: 'result-row' },
      book.coverId
        ? h('img', {
          class: 'cover', src: coverUrl(book.coverId, 'S'), alt: '', width: 44, height: 66, loading: 'lazy',
          onerror: (event) => event.target.remove(),
        })
        : h('div', { class: 'cover cover-blank', style: `--spine:${spineColor(book.title)}`, 'aria-hidden': 'true' }),
      h('div', { class: 'result-info' },
        h('p', { class: 'book-title' }, book.title),
        book.author ? h('p', { class: 'book-author' }, book.author) : null),
      h('button', {
        class: 'btn', type: 'button', 'aria-label': `Add ${book.title}`,
        onclick: () => add({ title: book.title, author: book.author, olKey: book.olKey, coverId: book.coverId }),
      }, 'Add'));
  }

  async function search(event) {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (!query) {
      message.textContent = 'Type a title or an author to search.';
      return;
    }
    const mine = ++searchId;
    searchButton.disabled = true;
    message.textContent = 'Searching…';
    results.replaceChildren();
    const outcome = await searchBooks(query);
    if (mine !== searchId) return;
    searchButton.disabled = false;
    if (outcome.error) {
      message.textContent = SEARCH_FAILED[outcome.error];
    } else if (outcome.results.length === 0) {
      message.textContent = 'No matches. Try different words, or add the book by hand.';
    } else {
      message.textContent = '';
      results.replaceChildren(...outcome.results.map(resultRow));
    }
  }

  dialog.append(
    h('div', { class: 'sheet-head' },
      h('h2', { id: 'sheet-heading' }, 'Add a book'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => dialog.close() }, 'Close')),
    h('form', { class: 'sheet-search', onsubmit: search },
      h('label', { class: 'field', for: 'sheet-query' }, 'Search by title or author', searchInput),
      searchButton),
    message,
    results,
    h('form', {
      class: 'sheet-manual',
      onsubmit: (event) => {
        event.preventDefault();
        add({ title: titleInput.value, author: authorInput.value });
      },
    },
    h('h3', {}, 'Or add it by hand'),
    h('label', { class: 'field', for: 'sheet-title-input' }, 'Title', titleInput),
    h('label', { class: 'field', for: 'sheet-author-input' }, 'Author', authorInput),
    h('button', { class: 'btn btn-primary', type: 'submit' }, 'Add book')));

  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  searchInput.focus();
}
