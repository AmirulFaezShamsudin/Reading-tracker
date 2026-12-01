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
