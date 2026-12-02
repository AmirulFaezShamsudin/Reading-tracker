import { exportJson, importJson, daysSinceExport, exportIsOverdue } from '../backup.js';
import { h } from './dom.js';
import { cloudSection } from './cloud-section.js';
import { messageFor } from './messages.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function exportedText(days) {
  if (days === null) return 'Never exported';
  if (days === 0) return 'Last exported today';
  return `Last exported ${plural(days, 'day')} ago`;
}

function downloadFile(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = h('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function renderSettings(root, ctx) {
  const state = ctx.getState();
  const now = ctx.now();
  const overdue = exportIsOverdue(state, now);

  async function doExport() {
    const exportTime = ctx.now();
    const { json, filename } = exportJson(ctx.getState(), exportTime);
    const file = new File([json], filename, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      // On the iPhone this opens the share sheet, where "Save to Files" keeps a copy.
      try {
        await navigator.share({ files: [file], title: 'Reading Tracker backup' });
      } catch (error) {
        if (error?.name === 'AbortError') return; // the sheet was closed: nothing was saved
        ctx.toast("Couldn't open the share sheet. Try again.");
        return;
      }
    } else {
      downloadFile(filename, json);
    }
    ctx.update((s) => ({ ...s, lastExportedAt: exportTime }));
    ctx.toast('Backup saved.');
  }

  async function doImport(event) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so choosing the same file again still triggers this
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch {
      ctx.toast(messageFor('invalid-file'));
      return;
    }
    let outcome;
    ctx.update((s) => {
      outcome = importJson(s, text);
      return outcome.error ? { state: s, error: outcome.error } : outcome;
    });
    if (outcome.error) {
      ctx.toast(messageFor(outcome.error));
    } else if (outcome.added.books === 0 && outcome.added.sessions === 0) {
      ctx.toast('Nothing new to add. Everything in that backup is already here.');
    } else {
      ctx.toast(`Added ${plural(outcome.added.books, 'book')} and ${plural(outcome.added.sessions, 'session')}.`);
    }
  }

  const picker = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true, 'aria-label': 'Choose a backup file', onchange: doImport,
  });

  const cloud = cloudSection(ctx);

  root.replaceChildren(
    h('header', { class: 'top' }, h('h1', {}, 'Backup')),
    h('p', {
      class: overdue ? 'notice export-status overdue' : 'export-status', 'data-testid': 'export-status',
    }, exportedText(daysSinceExport(state, now))),
    h('p', { class: 'explain' },
      'Your reading history is stored only on this phone. If Safari data is cleared or you switch phones, it is gone. Save a backup file now and then to keep it safe.'),
    h('div', { class: 'actions stacked' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: doExport }, 'Export backup'),
      h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Import backup')),
    picker,
    h('p', { class: 'explain' },
      'Importing adds the books and sessions from a backup. It never deletes anything that is already here.'),
    cloud.node);
  return cloud.cleanup;
}
