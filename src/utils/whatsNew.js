// Notes about the latest version, oldest first. Add a new entry at the end for the
// next update: people then see only the lines they haven't dismissed yet.
export const NOTES = [
  { id: 'sample-1', lines: [
    'Tick a visit on Today, then open Tomorrow, Week and Wrap up to plan the rest.',
    'Tap a client to see their history, balance, statements and payments on one page.',
    'Schedule → + Request → Fill from Messenger: copy a booking form, then paste the reply to fill the request.',
  ] },
  { id: 'sample-2', lines: [
    'Changed a booking after invoicing? Tap Check to fix its invoice. Finish booking shows the invoice, the key and a thank-you message in one place.',
  ] },
];
export const LATEST = NOTES[NOTES.length - 1].id;

export const linesSince = seen => {
  if (seen === LATEST) return [];
  const from = NOTES.findIndex(note => note.id === seen) + 1;
  return NOTES.slice(from).flatMap(note => note.lines);
};
