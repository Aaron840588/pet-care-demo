// Plain names for the one-week use report (usageCount.js).
// Button texts in this app often hold client names, addresses or amounts. A text
// on the screen is only compared with the lists below; what gets counted is
// always one of the names written in this file, never the text itself.
export const SCREENS = {
  dashboard: 'Today', tomorrow: 'Tomorrow tab', week: 'Week tab', 'wrap-up': 'Wrap up tab',
  clients: 'Clients', client: 'Client page', schedule: 'Schedule', invoices: 'Invoices', errands: 'Errands',
  'own-pets': 'Own Pets', keys: 'Key Tracker', earnings: 'Earnings', records: 'Invoice Records',
  'report-card': 'Report Card', settings: 'Settings',
};
const PLAN_TABS = { Tomorrow: 'tomorrow', Week: 'week', 'Wrap up': 'wrap-up' };
export const screenId = (tab, planTab) => (tab === 'dashboard' && PLAN_TABS[planTab]) || tab;

export const OTHER = 'Other button';
// Opening a screen is counted already, so the buttons that only do that are not.
export const SKIP = '.bottom-nav .bn-item:not(:last-child), #bottom-nav-more-drawer button:not([aria-label]), .sidebar button, '
  + '.pc-tabs[aria-label="Plan visits"] button, .tap-armed, [data-not-counted] *';

// Buttons whose text is a name, a date or an amount: known by where they are.
export const PLACES = [
  ['.bn-item', 'More menu'],
  ['.client-open', 'Open a client'],
  ['.visit-open', 'Visit details'],
  ['.missed-visits .visit-checks button', 'Tick a missed visit'],
  ['.visit-checks button', 'Tick a visit'],
  ['.reminder-check', 'Tick a reminder'],
  ['.stat-card', 'Totals card'],
  ['.backup-reminder', 'Backup reminder'],
  ['.draft-hub .pick-row', 'Unfinished drafts'],
  ['.pick-row', 'Pick from a list'],
  ['.earnings-invoice-row', 'Open an invoice'],
  ['.earnings-bar-btn', 'Pick a month'],
  ['.yr-toggle', 'Year in Review'],
  ['.fold-head', 'Extra pets, charges and discounts'],
  ['.swatch-btn', 'Pet color'],
  ['.key-name button', 'Open a client'],
  ['.plan-name', 'Client row in the week'],
  ['.wl-week button', 'Pick weekdays'],
  ['.workload button[data-level]', 'Pick a day'],
  ['[aria-label="Recent clients"] button', 'Pick a client'],
  ['.message-options button', 'Change the message wording'],
  ['.report-slots input', 'Tick a sent report'],
  ['.motion-choice input', 'Reduce animations'],
  ['.prep-client > summary', 'Client on the Tomorrow tab'],
  ['.report-slots > summary', 'Report ticks'],
  ['.own-donation > summary', 'Open a donation'],
  ['#unpaid-invoices-card .review-group > summary', 'Unpaid client'],
  ['.fchip:not(.fchip-more)', 'Filter bookings'],
  ['.list-item', 'Open from a list'],
  ['.phase-week .review-link', 'Open a booking'],
  ['.pc-week button, .plan-grid thead button, .client-week button', 'Pick a day'],
  ['.plan-grid td button', 'Pick a client on a day'],
  ['.story-mode button', 'Day, week or month'],
  ['.pc-prep input[type=checkbox]', 'Tick supplies and notes'],
];
// Buttons that are answers or names, inside a section with a known title.
export const INSIDE = {
  'How was the pet': 'How was the pet: an answer', 'What did you do': 'What did you do: a task',
  "Today's mood": 'Pick a mood', 'Quick times': 'Quick time', 'Visit order, map & filter': 'Jump to a visit',
  'Pet bios': 'Open a client',
};

// Same words on the button and in the report.
const SAME = `Add|Add a date|Add a key for another client|Add a time|Add another date|Add another item|Add booking|Add client|Add date|Add donation|Add errand
Add medicine|Add note|Add pet|Add service|Add to an invoice|Add to calendar|All of it|All-time totals
Anything to note|Apply|Back to calendar|Back to today|Bookings|Bookings to confirm|Bookings to finish|By client|By day|Calendar|Call|Call vet|Cancel
Change|Change booking status|Change dates|Change or cancel|Check|Check first|Clear|Clear client|Clear end
Clear report|Clear ticks older than 90 days|Client|Close|Close anyway|Compact grid|Completed|Confirm
Confirm booking|Confirm tomorrow|Copy|Copy availability|Copy booking form|Copy confirmation message
Copy full statement|Copy group post|Copy list|Copy message|Copy my open dates|Copy or save as text|Copy phone
Copy price message|Copy recent report|Copy thank-you message|Daily count & Story|Daily limit|Dates and notes
Decline|Decrease daily limit|Delete|Delete client|Delete pet|Details|Discard|Discard note|Dismiss|Done
Each day|Earlier reports|Reports & keys to return|Earlier week|Edit|Edit & more|Edit note|Edit or delete
Errands|Edit pet bios|Edit profile|Edit the amounts|Edit visit times|Export Backup|Feeding & care|Fill in details
Fill from Messenger, or copy the form|Find a booking|Find a client|Find nearby dates|Finish|Finish booking|Go to visit|Got it
Group by area & map|Hide image|Hold these dates|How was the pet|Import Backup|Increase daily limit|Invoice
Invoice month|Invoices this month|It was a tip|I returned it|Jump to a date, totals, availability & Story
Keep as it is|Keys to pick up|Keys to review for return|Left to do today|Key and area|Key history|Last 6 months|Last and next 7 days|Last night|Later week|Less
Make invoice|Make this next|Map|Maps, availability & more|Mark done|Mark no key|Mark pending|Mark received
Mark returned|Month|Monthly list|Monthly statement|More|Move down|Move photo left|Move photo right|Move up
Name, pets and GCash number|New errand|New invoice|Next|Next day|Next month|Next visits|Next page|Make a report|Finish your report|I keep this key|Key goes back|Add extra pets|Next week|No date
Not billed|Not done yet|Not needed|Note & more|Older stays with no invoice|Old requests to answer|Open client and statements|Own pets
Paid|Paid in full|Paid invoices & statement|Partial|Pet bios|Picture & more|Picture to save or share
Prepare for tomorrow|Previous day|Previous month|Previous page|Previous visits|Price for each day|Previous week|Print|Private estimate|Quick notes|Quick times
Record payment|Recover|Remaining|Remind|Remove|Remove discount|Remove from tracker|Remove photo|Remove reminder
Repeat|Repeat & more|Report|Reset draft|Restore from a backup|Restore missing|Resume|Retry|Retry sync|Review
Review all in Schedule|Review booking|Review key|Review my pets|Review new booking|Review reports|Review year
Save|Save booking|Save changes|Save client|Save donation|Save errand|Save image|Save note|Save notes
Save page image|Save pet|Save pet bios|Save picture|Save picture to phone|Save PNG|Save private image
Save request|Save service|Save text file|Schedule|Scheduled|See|See invoice|See saved invoices|Send or edit
Send to client|Share|Share image|Share month summary|Share page|Share without saving|Show|Show all
Show all clients|Show more|Show more clients|Show more invoices|Show more keys|Show times|Sign Out|Sitter
Skip some dates|Someone new: type it myself|Something else|Sort by time|Start over|Status|Take off|Text
They owe nothing more|This month|To check|To do|Today|Today's mood|Top clients|Try Again|Undo|Undo & more
Unfinished drafts|Unlink this booking|Unpaid|Unpaid invoices|Update|Update invoice|Update key
Use for all days|Vaccine history, birthday, sex & color|Verify file|Verify latest file|Vet|Vet and remove pet
View|View notes|Visit every day|Visit every other day|Visit order, map & filter|Visit update
Visits, clients & share|What did you do|What was on this invoice|Which visit|With you|Yesterday`;

// Written differently, or with a name, count or amount in the middle.
const ALSO = {
  request: 'New request', back: 'Back', clients: 'Back', 'client unavailable': 'Back', active: 'Filter bookings',
  tentative: 'Filter bookings', cancelled: 'Filter bookings', all: 'Show all', day: 'By day', week: 'Week',
  'add time': 'Add a time', 'saved': 'Save', sent: 'Mark report sent', 'mark report sent': 'Mark report sent',
  'achievements': 'Achievements', 'checked off': 'Achievements', returned: 'Returned keys', 'to pick up': 'To pick up',
  'done & more': 'Filter bookings', 'close more sections': 'Close', 'close pet bios': 'Close',
  'close errand form': 'Close', 'close client schedule': 'Close', 'dismiss payment notice': 'Dismiss',
  'dismiss errand notice': 'Dismiss', 'dismiss confirmation message': 'Dismiss', 'edit the booking': 'Edit',
  'copied. paste it in your chat': 'Copy message', 'resume selected': 'Resume', 'no booking? pick a client': 'Pick a client',
  'pick a saved client instead': 'Pick a client', 'add a service or other charge': 'Add a service or charge',
  'add another service or charge': 'Add a service or charge', 'weekly backup dueopen settings': 'Backup reminder',
  'pick a booking': 'Pick a booking', 'pick a client': 'Pick a client',
};
const STARTS = [
  [/^make a report/, 'Make a report'],
  [/^finish your report/, 'Finish your report'],
  [/^\+ add \d+ extra pet/, 'Add extra pets'],
  [/^next: /, 'Next step'],
  [/^route in maps|^next \d+ in maps|^maps$/, 'Map'],
  [/^review reports/, 'Review reports'],
  [/^record ₱/, 'Record payment'],
  [/^i gave ₱/, 'Gave money back'],
  [/^check dates or repeat/, 'Check dates or repeat'],
  [/^times, extra pets|^extra pets/, 'Extra pets, charges and discounts'],
  [/^upcoming, calendar, totals/, 'Upcoming, calendar, totals'],
  [/^last and next 7 days/, 'Last and next 7 days'],
  [/^dates, small text|^small text/, 'More about this line'],
  [/^finished bookings? (is|are) not invoiced/, 'Finished, not invoiced yet'],
  [/^past still open/, 'Past still open'],
  [/^missing dates/, 'Missing dates'],
  [/^to confirm/, 'To confirm'],
  [/^mark visit \d* ?report sent/, 'Mark report sent'],
  [/^mark reminder /, 'Tick a reminder'],
  [/^mark .* done$/, 'Tick an errand'],
  [/^move .* (earlier|later)$/, 'Move an area up or down'],
  [/^pet bios\d/, 'Pet bios'],
  [/^status/, 'Status'],
  [/^returned, or got it again/, 'Returned keys'],
  [/^show \d+ more days?/, 'Show more'],
  [/^show more /, 'Show more'],
  [/^show all \d+/, 'Show all'],
  [/^back to /, 'Back'],
  [/^how was the pet/, 'How was the pet'],
  [/^what did you do/, 'What did you do'],
  [/^anything to note/, 'Anything to note'],
  [/^remove item /, 'Remove item'],
  [/^edit /, 'Edit'],
  [/^delete /, 'Delete'],
  [/^remove /, 'Remove'],
];

// Lower case, without ticks, arrows and icons around it, or a count or name after it.
const plain = text => String(text || '').slice(0, 200).toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ')
  .split(' · ')[0].split(' (')[0].replace(/^[^\p{L}]+|[^\p{L}\d]+$/gu, '');
const NAMES = new Map([
  ...SAME.split(/[|\n]/).map(name => [plain(name), name]),
  ...Object.entries(ALSO),
]);
// A text on the screen -> a name from this file, or '' when it is not known.
export function nameFor(text) {
  const key = plain(text);
  return !key ? '' : NAMES.get(key) || STARTS.find(([start]) => start.test(key))?.[1] || '';
}
export const KNOWN = new Set([OTHER, 'Tick box', 'List to choose from', 'Open or close a section', ...Object.values(INSIDE),
  ...PLACES.map(([, name]) => name), ...NAMES.values(), ...STARTS.map(([, name]) => name)]);
// Meant to be tapped several times in a row.
export const STEPS = new Set(['Next', 'Next day', 'Previous day', 'Next month', 'Next page', 'Next week', 'Previous month', 'Previous page',
  'Previous week', 'Earlier week', 'Later week', 'Increase daily limit', 'Decrease daily limit', 'Move up', 'Move down',
  'Move photo left', 'Move photo right', 'Show more', 'Pick a month', 'Pick a day', 'Pick weekdays', OTHER]);
