import { addBook } from '../books.js';
import { coverUrl } from '../openlibrary.js';
import { GENRE_CHOICES, fetchSuggestions, filterSuggestions, togglePref } from '../suggestions.js';
import { h } from './dom.js';
import { spineColor } from './format.js';
import { messageFor } from './messages.js';

const sentenceCase = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The last successful search, kept while the app is open so adding a book (which redraws
// this screen) does not search Open Library again.
let cache = null; // { key, results }

export function renderDiscover(root, ctx) {
  const state = ctx.getState();
  const { genres, authors } = state.prefs;
  const key = JSON.stringify([genres, authors]);
  const hasPrefs = genres.length + authors.length > 0;
  let alive = true;

  const box = h('div', { class: 'suggestions', 'aria-live': 'polite' });

  const authorInput = h('input', { id: 'author-input', type: 'text', name: 'author', autocomplete: 'off', enterkeyhint: 'done' });
  const addAuthor = (event) => {
    event.preventDefault();
    const name = authorInput.value.trim();
    if (!name) return;
    const existing = authors.find((a) => sameText(a, name));
    if (existing) {
      ctx.toast(`${existing} is already in your list.`);
      return;
    }
    ctx.update((s) => togglePref(s, 'authors', name));
  };

  function message(text, retry = false) {
    box.replaceChildren(
      h('p', { class: 'empty' }, text),
      retry ? h('button', { class: 'btn', type: 'button', onclick: () => load(true) }, 'Try again') : null);
  }

  function showResults(results) {
    const fresh = filterSuggestions(results, ctx.getState());
    if (fresh.length === 0) {
      message('No new suggestions right now. Try picking more genres or authors.');
      return;
    }
    box.replaceChildren(h('ul', { class: 'rows results', 'aria-label': 'Suggested books' }, fresh.map((book) =>
      h('li', { class: 'result-row' },
        book.coverId
          ? h('img', {
            class: 'cover', src: coverUrl(book.coverId, 'S'), alt: '', width: 44, height: 66, loading: 'lazy',
            onerror: (event) => event.target.remove(),
          })
          : h('div', { class: 'cover cover-blank', style: `--spine:${spineColor(book.title)}`, 'aria-hidden': 'true' }),
        h('div', { class: 'result-info' },
          h('p', { class: 'book-title' }, book.title),
          book.author ? h('p', { class: 'book-author' }, book.author) : null,
          h('button', {
            class: 'btn btn-add-suggestion', type: 'button', 'aria-label': `Add ${book.title} to reading`,
            onclick: () => {
              let outcome;
              ctx.update((s) => {
                outcome = addBook(s, { title: book.title, author: book.author, olKey: book.olKey, coverId: book.coverId });
                return outcome;
              });
              if (outcome.error) ctx.toast(messageFor(outcome.error));
              else ctx.toast(`Added ${book.title} to your reading list.`);
            },
          }, 'Add to reading'))))));
  }

  async function load(force = false) {
    if (!hasPrefs) {
      message('Pick a few genres or authors to get suggestions.');
      return;
    }
    if (!force && cache && cache.key === key) {
      showResults(cache.results);
      return;
    }
    message('Looking for books you might like…');
    const outcome = await fetchSuggestions(state.prefs);
    if (!alive) return; // the owner changed a preference or left the screen
    if (outcome.error) {
      message(
        outcome.error === 'offline'
          ? "Couldn't reach Open Library. Suggestions need an internet connection."
          : messageFor(outcome.error),
        true,
      );
      return;
    }
    cache = { key, results: outcome.results };
    showResults(outcome.results);
  }

  root.replaceChildren(
    h('header', { class: 'top' }, h('h1', {}, 'Discover')),
    h('section', { class: 'prefs' },
      h('h2', {}, 'Genres you like'),
      h('div', { class: 'chips' }, GENRE_CHOICES.map((genre) =>
        h('button', {
          class: 'chip', type: 'button',
          'aria-pressed': String(genres.some((g) => sameText(g, genre))),
          onclick: () => ctx.update((s) => togglePref(s, 'genres', genre)),
        }, sentenceCase(genre)))),
      h('h2', {}, 'Authors you like'),
      h('form', { class: 'author-form', onsubmit: addAuthor },
        h('label', { class: 'field', for: 'author-input' }, 'Favorite author', authorInput),
        h('button', { class: 'btn', type: 'submit' }, 'Add author')),
      authors.length > 0
        ? h('div', { class: 'chips' }, authors.map((name) =>
          h('button', {
            class: 'chip chip-on', type: 'button', 'aria-label': `Remove ${name}`,
            onclick: () => ctx.update((s) => togglePref(s, 'authors', name)),
          }, name, h('span', { 'aria-hidden': 'true' }, ' ×'))))
        : null),
    h('section', {}, h('h2', {}, 'Suggestions'), box));

  load();
  return () => { alive = false; };
}
