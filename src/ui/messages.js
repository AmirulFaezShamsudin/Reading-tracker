// Plain-language text for the error codes the logic modules return.
export const MESSAGES = {
  'timer-running': 'Clock out of your current book first.',
  'not-reading': 'That book is already finished.',
  'unknown-book': 'That book is no longer in your list.',
  'unknown-session': 'That session no longer exists.',
  'no-timer': 'No timer is running.',
  'end-before-start': 'The end time must be after the start time.',
  'zero-length': 'A session needs to be at least 1 minute.',
  'in-future': "That time hasn't happened yet.",
  duplicate: 'That book is already in your list.',
  'title-required': 'Enter a title first.',
  'not-finished': 'Finish the book before reading it again.',
  'invalid-file': "That file isn't a Reading Tracker backup. Nothing was changed.",
  offline: "Couldn't reach Open Library. Check your internet connection.",
  'bad-response': 'Open Library sent back something unexpected. Try again in a moment.',
};

export const messageFor = (code) => MESSAGES[code] ?? 'Something went wrong. Nothing was changed.';

// Plain-language text for cloud backup problems (kept apart because "offline" here
// means Supabase, not Open Library).
export const CLOUD_MESSAGES = {
  offline: "Couldn't reach Supabase. Check your internet connection.",
  server: 'Supabase had a problem. Try again in a moment.',
  unauthorized: 'Supabase turned that down. Check the address and key, or sign in again.',
  'bad-response': 'Supabase sent back something unexpected. Check the address and key.',
  'rate-limited': 'Too many tries. Wait a few minutes and try again.',
  'not-set-up': 'The backups table is missing in Supabase. Redo step 2 of the cloud setup guide.',
  'bad-login': "That email or password didn't work. Check them and try again, or tap Create account if this is your first time.",
  'already-registered': 'That email already has an account. Tap Sign in instead.',
  'not-confirmed': 'This account was never confirmed. In Supabase open Authentication, then Users, delete it, and tap Create account again.',
  'weak-password': 'Choose a longer password (at least 8 characters).',
  'confirm-email': 'Supabase still wants to confirm your email first. In Supabase, turn off "Confirm email" (step 3 of the cloud setup guide), then tap Sign in.',
  'bad-config': "That address or key doesn't look right. Copy them again from Supabase.",
  'no-backup': "There's no cloud copy yet.",
  busy: 'Still saving. Try again in a moment.',
  'invalid-file': "The cloud copy couldn't be read. Nothing was changed.",
};

export const cloudMessageFor = (code) => CLOUD_MESSAGES[code] ?? 'Something went wrong. Nothing was changed.';
