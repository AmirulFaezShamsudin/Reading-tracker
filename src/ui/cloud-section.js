import { loadCloud, saveCloud, cleanConfig, signIn, signUp } from '../cloud.js';
import { h } from './dom.js';
import { cloudMessageFor } from './messages.js';

const pad = (n) => String(n).padStart(2, '0');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function whenText(ts, now) {
  const d = new Date(ts);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = new Date(now);
  const same = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return same ? `today at ${time}` : `on ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} at ${time}`;
}

export function statusText(status, now) {
  switch (status.kind) {
    case 'off': return 'Cloud backup is off';
    case 'signed-out': return 'Signed out';
    case 'working': return 'Saving…';
    case 'needs-restore': return 'Your cloud copy has history this phone does not have. Tap Restore from cloud.';
    case 'problem':
      return status.error && status.error !== 'offline'
        ? `${cloudMessageFor(status.error)} Your data is safe on this phone.`
        : "Couldn't reach the cloud. Your data is safe on this phone.";
    default:
      return status.lastSavedAt ? `Last saved to the cloud ${whenText(status.lastSavedAt, now)}` : 'Signed in. Nothing to save yet.';
  }
}

// ctx.cloud = { storage, fetchFn, syncer, status(), subscribe(fn) -> unsubscribe }
export function cloudSection(ctx) {
  const { cloud: api } = ctx;
  const box = h('section', { class: 'cloud', 'aria-label': 'Cloud backup' });
  const drafts = api.drafts ?? (api.drafts = {});
  let statusEl = null;

  const showStatus = (status) => { if (statusEl) statusEl.textContent = statusText(status, ctx.now()); };
  const unsubscribe = api.subscribe(showStatus);

  function field(label, name, attrs = {}) {
    const id = `cloud-${name}`;
    const input = h('input', {
      id, name, value: drafts[name] ?? '', oninput: () => { drafts[name] = input.value; }, ...attrs,
    });
    return { input, node: h('label', { class: 'field', for: id }, label, input) };
  }

  function settingsForm() {
    const url = field('Project URL', 'url', { type: 'url', autocomplete: 'off', autocapitalize: 'off', placeholder: 'https://xxxx.supabase.co' });
    const key = field('Anon key', 'key', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    return h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        const config = cleanConfig({ url: url.input.value, anonKey: key.input.value });
        if (!config) return ctx.toast(cloudMessageFor('bad-config'));
        saveCloud(api.storage, { ...loadCloud(api.storage), config, session: null });
        drafts.url = '';
        drafts.key = '';
        api.syncer.syncNow();
        draw();
        return undefined;
      },
    }, url.node, key.node, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Save cloud settings'));
  }

  function loginForm(cloud) {
    const email = field('Email', 'email', { type: 'email', autocomplete: 'email', autocapitalize: 'off' });
    const password = field('Password', 'password', { type: 'password', autocomplete: 'current-password' });
    let busy = false;
    const buttons = [];
    async function submit(action) {
      if (busy) return undefined;
      const address = email.input.value.trim();
      const secret = password.input.value;
      if (!address || !secret) return ctx.toast('Type your email and password first.');
      if (action === signUp && secret.length < 8) return ctx.toast(cloudMessageFor('weak-password'));
      busy = true;
      for (const b of buttons) b.disabled = true;
      let out;
      try {
        out = await action(cloud.config, address, secret, api.fetchFn, ctx.now());
      } finally {
        busy = false;
        for (const b of buttons) b.disabled = false;
      }
      if (!out.ok) return ctx.toast(cloudMessageFor(out.error));
      saveCloud(api.storage, { ...loadCloud(api.storage), session: out.session });
      drafts.email = '';
      drafts.password = '';
      api.syncer.syncNow();
      draw();
      return undefined;
    }
    const signInButton = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Sign in');
    const createButton = h('button', { class: 'btn', type: 'button', onclick: () => submit(signUp) }, 'Create account');
    buttons.push(signInButton, createButton);
    return h('form', { onsubmit: (event) => { event.preventDefault(); submit(signIn); } },
      email.node, password.node,
      h('div', { class: 'actions' }, signInButton, createButton),
      h('p', { class: 'explain' }, 'First time? Tap Create account once, then use Sign in on other days. Your password is sent only to Supabase and is not saved in this app.'));
  }

  function signedInActions() {
    return h('div', { class: 'actions stacked' },
      h('button', { class: 'btn', type: 'button', onclick: () => api.syncer.syncNow() }, 'Save now'),
      h('button', {
        class: 'btn', type: 'button',
        onclick: async (event) => {
          const button = event.currentTarget;
          button.disabled = true;
          const out = await api.syncer.restore();
          button.disabled = false;
          if (!out.ok) return ctx.toast(cloudMessageFor(out.error));
          ctx.toast(out.added.books === 0 && out.added.sessions === 0
            ? 'Nothing new to add. Everything in the cloud copy is already here.'
            : `Added ${plural(out.added.books, 'book')} and ${plural(out.added.sessions, 'session')} from the cloud.`);
          draw();
        },
      }, 'Restore from cloud'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { api.syncer.signOut(); draw(); } }, 'Sign out'));
  }

  function draw() {
    const cloud = loadCloud(api.storage);
    statusEl = h('p', { class: 'cloud-status', 'data-testid': 'cloud-status', role: 'status' }, statusText(api.status(), ctx.now()));
    const parts = [
      h('h2', {}, 'Cloud backup'),
      h('p', { class: 'explain' },
        'Optional. Keeps a safety copy of your reading history in your own Supabase project, saved automatically. Your phone stays the main copy. It needs a free Supabase account: follow the cloud setup guide.'),
      statusEl,
    ];
    if (!cloud.config) parts.push(settingsForm());
    else if (!cloud.session) {
      parts.push(loginForm(cloud));
      parts.push(h('button', {
        class: 'btn btn-quiet', type: 'button',
        onclick: () => {
          drafts.url = cloud.config.url;
          drafts.key = cloud.config.anonKey;
          saveCloud(api.storage, { ...cloud, config: null, session: null });
          api.syncer.syncNow();
          draw();
        },
      }, 'Change cloud settings'));
    } else parts.push(signedInActions());
    box.replaceChildren(...parts);
  }

  draw();
  return { node: box, cleanup: unsubscribe };
}
