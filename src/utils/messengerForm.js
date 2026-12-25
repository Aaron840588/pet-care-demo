import { calendarDate, dateSortValue, fmtDate, generateDateRange, getDateParts, todayLocalStr } from './dates.js';
import { extractPhone } from './phone.js';
import { sameName } from './tentativeRequests.js';
import { frequency } from './visitDays.js';

// Messenger booking form: the text the sitter sends, and a careful reader for the reply.
// A wrong date is much worse than no date, so anything not fully understood gives no dates and a check.

const MAX_INPUT = 4000;
const MAX_LINE = 80;
const MAX_DAYS = 120;
const FAR_DAYS = 300;
const INTRO = 'Hi! Please copy this, fill it in and send it back so I can check your dates:';

const list = value => (Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : []);
const words = value => String(value ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const oneLine = value => value.replace(/\s+/g, ' ').trim();
const cut = (value, max) => value.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
const quote = value => { const text = oneLine(value); return '“' + (text.length > 60 ? cut(text, 60).trimEnd() + '…' : text) + '”'; };
const serviceNames = services => [...new Set(list(services).map(s => oneLine(String(s.name ?? ''))).filter(Boolean))];

export function messengerForm(services) {
  const names = serviceNames(services);
  return [INTRO, '', 'Name:', 'Contact number:', 'Pets (name and type):', 'Dates (e.g. Dec 28 to Jan 2):', 'Service:', 'Address:',
    'Notes (food, medicine):', ...(names.length ? ['', 'Services: ' + names.join(', ')] : [])].join('\n');
}

export function groupPost(services) {
  const names = serviceNames(services);
  return ['Hi! I am available for pet sitting. 🐾', ...(names.length ? ['Services: ' + names.join(', ')] : []), '',
    'To ask about your dates, please send me a private message with your name, pets, dates and service.',
    'For your safety, please do not put your address or phone number in the comments.'].join('\n');
}

// ---------- Dates ----------
const names = (...rows) => new Map(rows.flatMap((row, i) => row.split(' ').map(word => [word, i])));
const MONTHS = names('jan january ene enero', 'feb february peb pebrero', 'mar march marso', 'apr april abr abril', 'may mayo',
  'jun june hun hunyo', 'jul july hul hulyo', 'aug august ago agosto', 'sep sept september set setyembre', 'oct october okt oktubre',
  'nov november nob nobyembre', 'dec december dis disyembre');
const FILIPINO_MONTH = new Set('enero pebrero marso abril mayo hunyo hulyo agosto setyembre oktubre nobyembre disyembre'.split(' '));
const WEEKDAYS = names('sun sunday linggo', 'mon monday lunes', 'tue tues tuesday martes', 'wed weds wednesday miyerkules miyerkoles',
  'thu thur thurs thursday huwebes', 'fri friday biyernes', 'sat saturday sabado');
const set = text => new Set(text.split(' '));
const RANGE = set('to until till til hanggang hangang through thru upto end ends');
const JOIN = set('and at plus');
const TODAY = set('today'), TOMORROW = set('tomorrow tmrw bukas');
const START = set('from start starts starting simula mula leaving leave alis aalis away flight daily everyday');
const DAY_PART = set('morning afternoon evening night noon umaga hapon gabi tanghali');
const FILLER = set('po opo sana lang please pls on the of ng sa ang mga yung this ngayong date dates petsa only inclusive both up total in');
// Also ordinary words or names in a sentence ("may 2 cats" = has 2 cats), so free text needs more proof.
const WEAK_MONTH = set('may set ago');
const NAME_MONTH = set('may set ago jan mar apr jun april june august');

const UNITS = '(?:days|nights|araw|gabi|weeks|months|buwan)';
const NOUNS = '(?:cats?|kittens?|dogs?|pupp(?:y|ies)|pets?|aso(?:ng)?|pusa(?:ng)?|alaga(?:ng)?|birds?|fish(?:es)?|isda|rabbits?|hamsters?|turtles?'
  + '|visits?|times?|x|beses|pcs|cups?|tabs?|tablets?|capsules?|ml|mg|kg|kilos?|g|grams?|scoops?|tbsp|tsp|cans?|years?|yrs?|yo|taon|hours?|hrs?|hr'
  + '|mins?|minutes?|persons?|pax|people|adults?|heads?)';
const BEFORE_NOUN = '(?:\\s?(?:na|po|ka|pong|akong|kaming|kong|adult|small|big|large|senior|indoor|old|maliit|malaki|month|persian)(?=\\s)){0,4}';
const COUNT = `(\\d{1,3})(?:${BEFORE_NOUN}\\s?(?:(${UNITS})(\\s(?:old|na|pa)(?!\\p{L}))?|${NOUNS})|(?<=\\b1)\\s(day|night|week|month))(?![\\p{L}\\p{N}])(?:\\s?(?:a|per|each|every|/)\\s?day(?!\\p{L})|\\s(?:daily|everyday))?`;
const HOUR = '(?:2[0-4]|1\\d|0?\\d)', HALF = '(?:\\s?(?:[ap](?:\\.\\s?m\\.?|m)|nn|mn|noon|o\'?clock)(?!\\p{L})|\\s(?:ng|in the)\\s(?:umaga|hapon|gabi|tanghali|morning|afternoon|evening)(?!\\p{L}))';
const CLOCK_TIME = `(?:${HOUR}:[0-5]\\d(?!\\d)${HALF}?|${HOUR}${HALF})`;
const TO = '\\s?(?:-|–|—|to|until|hanggang)\\s?';
const sticky = source => new RegExp(source, 'iuy');
const TOKENS = [
  ['skip', sticky('ika-?\\s?(?=\\d)')],
  ['word', sticky('(?:\\+?63|0)[ -]?9\\d\\d[ -]?\\d{3}[ -]?\\d{4}(?!\\d)|\\d{7,}|(?:₱|php|p)\\s?\\d[\\d,.]*|\\d{1,3}(?:,\\d{3})+(?!\\d)|24/7(?!\\d)')],
  ['iso', sticky('(\\d{4})([-/.])(\\d{1,2})\\2(\\d{1,2})(?![\\d/])')],
  ['slash', sticky('(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4})(?![\\d/])|(\\d{1,2})/(\\d{1,2})/(\\d{2})(?![\\d/])')],
  ['word', sticky(`\\d/\\d\\s?${NOUNS}(?!\\p{L})`)],
  ['slash', sticky('(\\d{1,2})(/)(\\d{1,2})(?![\\d/])')],
  ['clock', sticky(`(?:(?:from|at|around|about|by|before|after|mula)\\s|@\\s?)?(?:${CLOCK_TIME}(?:${TO}${CLOCK_TIME})?|(?:1[0-2]|0?[1-9])${TO}${CLOCK_TIME}|alas[ -]?(?:\\d{1,2}|\\p{L}+))(?!\\d)`)],
  ['count', sticky(COUNT)],
  ['count', sticky('(?:once|twice|thrice)(?:\\s(?:a|per|every)\\sday|\\sdaily)?(?!\\p{L})')],
  ['word', sticky('\\d+\\.\\d+')],
  ['num', sticky('(\\d+)(?:st|nd|rd|th)?(?![\\p{N}])')],
  ['text', sticky('\\p{L}+(?:[\'’]\\p{L}+)*')],
  ['range', sticky('[-–—→]')],
  ['comma', sticky('[,;]')],
  ['join', sticky('[&+]')],
  ['line', sticky('\\n')],
  ['stop', sticky('[.!]')],
  // "Dec 28 / 30" can mean "or".
  ['doubt', sticky('[?~/]')],
];

function wordType(word) {
  if (MONTHS.has(word)) return { type: 'month', n: MONTHS.get(word) + 1 };
  if (WEEKDAYS.has(word)) return { type: 'weekday', n: WEEKDAYS.get(word) };
  // "Mondays" is a pattern, never one date.
  if (WEEKDAYS.has(word.replace(/s$/, ''))) return { type: 'weekday', n: -1 };
  if (TODAY.has(word) || TOMORROW.has(word)) return { type: 'relative', n: TODAY.has(word) ? 0 : 1 };
  if (RANGE.has(word)) return { type: 'range' };
  if (JOIN.has(word)) return { type: 'join' };
  if (START.has(word)) return { type: 'start' };
  if (DAY_PART.has(word)) return { type: 'filler', extra: true };
  return { type: FILLER.has(word) ? 'filler' : 'word' };
}

function numberType(type, m) {
  if (type === 'iso') return { type: 'date', y: +m[1], m: +m[3], d: +m[4] };
  if (type === 'slash') {
    const a = +(m[1] ?? m[5]), b = +(m[3] ?? m[6]), y = m[4] ? +m[4] : m[7] ? 2000 + +m[7] : 0;
    return a > 12 ? { type: 'date', y, m: b, d: a, dayFirst: true } : { type: 'date', y, m: a, d: b, monthFirst: true, swap: b <= 12 && a !== b };
  }
  if (type === 'num') return { type: +m[1] >= 2000 && +m[1] <= 2100 ? 'year' : +m[1] <= 31 ? 'num' : 'word', n: +m[1] };
  // "30 cats" after "Dec 28 and" is more likely the 30th: never treat a big number as a count, except days and times.
  if (type === 'count') return { type, n: +m[1] || 0, unit: m[3] ? '' : (m[2] || m[4] || '').toLowerCase(), extra: true };
  return { type, extra: type === 'clock' };
}

function tokenize(text) {
  const out = [];
  for (let at = 0; at < text.length;) {
    let end = 0;
    for (const [type, rule] of TOKENS) {
      rule.lastIndex = at;
      const m = rule.exec(text);
      if (!m) continue;
      end = rule.lastIndex;
      const word = m[0].toLowerCase();
      if (type !== 'skip') out.push({ word, at, end, ...(type === 'text' ? wordType(word) : numberType(type, m)) });
      // "Dec. 28": the dot belongs to the month.
      if (out.at(-1)?.type === 'month' && text[end] === '.') end++;
      break;
    }
    at = end || at + 1;
  }
  return out;
}

class Unclear extends Error {}
const need = (ok, why = 'unclear') => { if (!ok) throw new Unclear(why); };
const ymd = (y, m, d) => calendarDate(`${y}-${m}-${d}`);
const daysBetween = (a, b) => Math.round((dateSortValue(b) - dateSortValue(a)) / 86400000);
const span = dates => daysBetween(dates[0], dates.at(-1));
const nextDate = (m, d, from) => {
  const year = +from.slice(0, 4);
  return [ymd(year, m, d), ymd(year + 1, m, d)].find(date => date && date >= from) || '';
};

// Remove words that do not change a date, and refuse combinations that could mean two things.
function dateTokens(tokens) {
  const all = tokens.filter(t => t.type !== 'filler');
  const out = [], durations = [];
  const filipino = all.some(t => t.type === 'month' && FILIPINO_MONTH.has(t.word));
  let ranged = false;
  const bullets = all[0]?.type === 'range' && !RANGE.has(all[0].word);
  if (bullets) all.shift();
  for (let i = 0; i < all.length; i++) {
    const t = all[i], prev = all[i - 1], next = all[i + 1], after = all[i + 2];
    need(!['word', 'doubt', 'stop'].includes(t.type) || t.word === '.');
    if (t.type === 'stop') continue;
    if (t.type === 'start') { ranged = true; continue; }
    if (t.type === 'clock') {
      // "Dec 1 8am - 5": the 5 may be a time.
      need(!(next?.type === 'range' && after?.type === 'num' && after.n <= 12 && !['month', 'clock', 'year'].includes(all[i + 3]?.type)));
      continue;
    }
    if (t.type === 'count') {
      need(!['month', 'range', 'join'].includes(prev?.type) && (t.n <= 10 || t.unit));
      const lastNumber = out.findLast(row => row.type === 'num');
      // "Jan 5, 6, 8 cats": the 8 may be a third day.
      need(t.unit || prev?.type !== 'comma' || !['comma', 'join'].includes(out.at(-3)?.type) || t.n <= lastNumber?.n);
      if (t.unit) durations.push(t);
      continue;
    }
    if (t.type === 'join' && next?.type === 'clock') continue;
    // English "Dec 5 at 8" is a time; Filipino "Agosto 5 at 8" is two days.
    need(!(t.word === 'at' && !filipino && next?.type === 'num' && next.n <= 12 && after?.type !== 'month'));
    if (t.type === 'line' && next?.type === 'range' && !RANGE.has(next.word)) { need(bullets); i++; }
    if (t.type === 'range') while (['comma', 'line'].includes(out.at(-1)?.type)) out.pop();
    if (t.type === 'line' && out.at(-1)?.type === 'range') continue;
    if (t.type === 'range' && out.at(-1)?.type === 'range') continue;
    out.push(t);
  }
  const separator = t => t?.type === 'comma' || t?.type === 'line';
  while (separator(out[0])) out.shift();
  while (separator(out.at(-1))) out.pop();
  return { tokens: out, durations, ranged, bullets };
}

// Days that share one written month share one `group`, so a year after the last day covers them all.
function dateItems(tokens, today) {
  const items = [];
  let i = 0, monthFirst = null, waiting = [];
  const type = (offset = 0) => tokens[i + offset]?.type;
  function readDay() {
    const day = {};
    if (type() === 'weekday') { day.weekday = tokens[i++].n; if (type() === 'comma') i++; }
    const t = tokens[i++];
    if (t?.type === 'date') {
      Object.assign(day, { d: t.d, swap: t.swap, group: { m: t.m, y: t.y } });
      monthFirst = t.monthFirst ? day : null;
    } else if (t?.type === 'relative') {
      const p = getDateParts(generateDateRange(today, '9999-12-31', 2)[t.n]);
      Object.assign(day, { d: p.d, group: { m: p.m, y: p.y } });
      monthFirst = null;
    } else if (t?.type === 'month') {
      need(type() === 'num');
      Object.assign(day, { d: tokens[i++].n, group: { m: t.n, y: 0 } });
      monthFirst = day;
    } else {
      need(t?.type === 'num');
      day.d = t.n;
      if (type() === 'month') {
        need(!monthFirst && type(1) !== 'num');
        day.group = { m: tokens[i++].n, y: 0 };
        for (const row of [...waiting, day]) { need(row === day || row.d < day.d); row.group = day.group; }
        waiting = [];
      } else if (monthFirst) {
        need(day.d >= monthFirst.d);
        day.group = monthFirst.group;
        monthFirst = day;
      } else {
        need(!waiting.length || day.d > waiting.at(-1).d);
        waiting.push(day);
      }
    }
    if (type() === 'year' || (type() === 'comma' && type(1) === 'year')) {
      if (type() === 'comma') i++;
      const year = tokens[i++].n;
      need(day.group && (!day.group.y || day.group.y === year));
      day.group.y = year;
    }
    if (day.weekday === undefined) {
      if (type() === 'comma' && type(1) === 'weekday') i++;
      if (type() === 'weekday') day.weekday = tokens[i++].n;
    }
    return day;
  }
  while (i < tokens.length) {
    const item = [readDay()];
    if (type() === 'range') { i++; item.push(readDay()); }
    items.push(item);
    if (i === tokens.length) break;
    need(['comma', 'line', 'join'].includes(type()));
    while (['comma', 'line', 'join'].includes(type())) i++;
    need(i < tokens.length);
  }
  need(items.length && !waiting.length);
  return items;
}

function addYears([a, b], today) {
  const { m, y } = a.group;
  if (!b) { a.date = y ? ymd(y, m, a.d) : nextDate(m, a.d, today); return; }
  const end = b.group;
  const wraps = end.m < m || (end.m === m && b.d < a.d);
  if (y || end.y) {
    a.date = ymd(y || end.y - wraps, m, a.d);
    b.date = ymd(end.y || y + wraps, end.m, b.d);
    return;
  }
  a.date = nextDate(m, a.d, today);
  need(a.date);
  b.date = ymd(+a.date.slice(0, 4) + wraps, end.m, b.d);
  // Already started: next year would be a wrong guess.
  need(!(ymd(+a.date.slice(0, 4) - 1 + wraps, end.m, b.d) >= today), 'started');
}

function readTokens(tokens, today, needsRange) {
  const { tokens: clean, durations, ranged, bullets } = dateTokens(tokens);
  const items = dateItems(clean, today);
  need(!(ranged || needsRange) || (items.length === 1 && items[0].length === 2));
  const days = items.flat(), found = new Set();
  // "27/12/2026 - 02/01/2027": one date is day first, so the other cannot be read month first.
  need(!(clean.some(t => t.dayFirst) && days.some(day => day.swap)));
  for (const item of items) {
    addYears(item, today);
    need(item.every(day => day.date && (day.weekday === undefined || new Date(day.date + 'T00:00:00Z').getUTCDay() === day.weekday)));
    need(item.every(day => day.date >= today), 'past');
    const range = generateDateRange(item[0].date, item.at(-1).date, MAX_DAYS + 1);
    need(range.length);
    need(range.length <= MAX_DAYS, 'long');
    range.forEach(date => found.add(date));
  }
  const dates = [...found].sort();
  need(dates.length <= MAX_DAYS, 'long');
  // Two dates on two plain lines may be a first and last day.
  need(bullets || items.length !== 2 || dates.length !== 2 || span(dates) === 1 || !clean.some(t => t.type === 'line'));
  const guessed = days.filter(day => !day.group.y);
  need(!guessed.length || span(dates) <= (items.length > 1 && guessed.length < days.length ? MAX_DAYS : FAR_DAYS));
  // "(3 days)" beside a range must agree with it. "Dec 28, 3 nights" is left to the sitter.
  for (const { n, unit } of durations) {
    const total = dates.length;
    need(/^(day|araw)/.test(unit) ? n === total : /^(night|gabi)/.test(unit) ? n === total || (total > 1 && n === total - 1)
      : unit.startsWith('week') && (n * 7 === total || n * 7 === total - 1));
  }
  return {
    dates,
    swap: days.some(day => day.swap),
    far: guessed.some(day => daysBetween(today, day.date) > FAR_DAYS),
    relative: clean.some(t => t.type === 'relative'),
    extra: tokens.some(t => t.extra),
  };
}

// Free text: words that can change what a date means, in the whole message or in the same sentence.
const START_WORD = '(?<![\\p{L}\\p{N}])(?:', END_WORD = ')(?![\\p{L}\\p{N}])';
const whole = source => new RegExp(START_WORD + source + END_WORD, 'iu');
const DOUBT = whole('maybe|perhaps|siguro|not sure|unsure|tentative|depende|depends?|tbd|tba|pala|cancel(?:led|ed)?|instead|extend\\p{L}*|skip|except|maliban|huwag|wag|resched(?:uled?)?|baka(?! (?:po )?(?:pwede|puwede|available|free))');
const VAGUE = whole('between|onwards?|few|ilang|next|susunod|darating|weekends?|weekdays?|weeks?|(?:whole|entire|full|buong|isang|one|a) (?:month|buwan)|month end|end of|christmas|xmas|pasko|new year|bagong taon|holy week|undas|katapusan|tonight|mamaya|mwf|tth|\\d{1,2}(?:st|nd|rd|th)|(?:two|three|four|five|six|seven|ten|dalawang|tatlong|apat na|limang|isang) (?:days|nights|araw|gabi|linggo|buwan)');
const LOCAL_DOUBT = whole('move|no longer|near|malapit|or|o|not|hindi|di|before|after|bago|pagkatapos|back|balik|return|uwi|but|pero|ay|if(?! (?:(?:you|you are|you.re|ur|kayo|po) )*(?:available|free|pwede|puwede))|except|born|birthday|bday|vaccin\\p{L}*|deworm\\p{L}*|vet|booster|due|expir\\p{L}*|last|since|noong|wala|walang|without|alternate|(?:every|each|tuwing)(?! ?day)');
const OTHER_EVENT = whole('send|sent|padala|update|confirm|deposit|transfer|call|chat|text|message|meet|pay|bayad|paid|deadline|party|wedding|kasal|exam|appointment');
const CHANGED = whole('pala|cancel(?:led|ed)?|resched(?:uled?)?|postponed?|extend(?:ing)?|make it|matutuloy|(?:until|hanggang|skip) (?:the )?\\d{1,2}(?:st|nd|rd|th)?(?! ?(?:[:/\\d]|[ap]m))|(?:change|move|wrong|mali)\\p{L}*(?: \\p{L}+){0,3} (?:dates?|sched\\p{L}*|to \\d+)|dates? (?:\\p{L}+ )?(?:changed|moved)|\\d{1,2} ?(?:-|–|to|hanggang) ?\\d{1,2} (?:na lang|nalang)');
const SKIPPED = whole('except|skip|maliban|not|no|hindi|wala|walang|wag|huwag');
const CARE = /pet|sit|visit|feed|pakain|alaga|bantay|book|schedule|sched/i;
const HOUSE = whole('blk|block|lot|unit|phase|st|street|brgy|barangay|room|rm|floor|bldg|purok|house|gate|no');
const PLURAL_PETS = /^\s*(?:\p{L}+ ){0,3}(?:cats|kittens|dogs|puppies|pets|birds|kids|aso|pusa|alaga)(?!\p{L})/iu;
const AFTER_DAY = set('po sana lang please pls for para pwede puwede available');
const GREETING = /(?:happy|merry|maligayang)\s(?:new year|christmas|xmas|pasko|holidays)/gi;

function readFreeText(message, today) {
  const text = message.replace(GREETING, m => ' '.repeat(m.length));
  const tokens = tokenize(text);
  // Split sentences. A line break before "to Jan 2" still continues the date.
  const sentences = [[]];
  tokens.forEach((t, i) => {
    if (['stop', 'doubt'].includes(t.type) || (t.type === 'line' && !RANGE.has(tokens[i + 1]?.word) && !RANGE.has(tokens[i - 1]?.word))) sentences.push([]);
    else sentences.at(-1).push(t);
  });
  let unattached = false;
  const isAnchor = (t, i, row) => {
    if (t.type === 'date' || t.type === 'relative') return true;
    if (t.type !== 'month') return false;
    // "Jan 2 am": the day looks like a time.
    if (row[i + 1]?.type === 'clock') unattached = true;
    const beside = row[i + 1]?.type === 'num' || row[i - 1]?.type === 'num' || row[i + 1]?.type === 'year';
    if (beside) return true;
    const named = /^(in|this|ngayong|next|early|late|mid|month)$/.test(row[i - 1]?.word || '');
    if (!NAME_MONTH.has(t.word) || named) unattached = true;
    t.type = 'word';
    return false;
  };
  const rows = sentences.map(row => ({ row, anchors: row.flatMap((t, i) => (isAnchor(t, i, row) ? [i] : [])) }));
  const dated = rows.filter(r => r.anchors.length);
  const slice = row => (row?.length ? text.slice(row[0].at, row.at(-1).end) : '');
  if (!dated.length) {
    const hint = VAGUE.exec(text) || (unattached && [slice(rows.find(r => r.row.some(t => MONTHS.has(t.word)))?.row)]);
    const day = rows.flatMap(r => r.row).find(t => t.type === 'weekday');
    return hint || day ? { text: hint ? hint[0] : day.word, why: 'unclear' } : null;
  }
  const { row, anchors } = dated[0];
  const inside = set('num year range join comma filler clock weekday count start line month date relative');
  let from = anchors[0], to = anchors.at(-1);
  while (from > 0 && inside.has(row[from - 1].type)) from--;
  while (to + 1 < row.length && inside.has(row[to + 1].type)) to++;
  const edge = t => ['join', 'comma', 'filler', 'line'].includes(t.type);
  while (edge(row[to])) to--;
  while (edge(row[from]) || (row[from].type === 'range' && !RANGE.has(row[from].word))) from++;
  const part = row.slice(from, to + 1);
  const shown = part.slice(0, part.findLastIndex(t => !edge(t) && t.type !== 'count') + 1);
  const written = slice(shown);
  try {
    const sentence = slice(row), outside = [...row.slice(0, from), ...row.slice(to + 1)];
    need(dated.length === 1 && !unattached && !DOUBT.test(text) && !VAGUE.test(text) && !LOCAL_DOUBT.test(sentence));
    // "Call me Dec 28" is not a booking; "Dec 28-30, text me" is.
    need(!OTHER_EVENT.test(sentence) || part.some(t => t.type === 'range'));
    need(!rows.some(r => r.row.some(t => t.type === 'weekday' && !part.includes(t))));
    // A loose "31" elsewhere may be another day.
    need(!rows.some(r => r.row !== row && r.row.some(t => t.type === 'num') && !HOUSE.test(slice(r.row))) && !outside.some(t => t.type === 'num'));
    // "Dec 28, 5 Sample St" or "Jan 2 & 3 fluffy cats": the last number may not be a day.
    const end = part.at(-1), next = row[to + 1];
    need(end.type !== 'num' || !next || !(['comma', 'join'].includes(part.at(-2)?.type) && !AFTER_DAY.has(next.word)));
    need(end.type !== 'num' || end.n > 10 || !PLURAL_PETS.test(text.slice(end.end)));
    const days = part.filter(t => t.type === 'relative');
    if (days.length) need(CARE.test(sentence) && !/bukas (?:po )?(?:ba|kayo)/i.test(sentence));
    const weak = part.some(t => WEAK_MONTH.has(t.word) || (t.swap && !t.y));
    const complete = part.some(t => t.type === 'range' || t.type === 'year');
    need(!weak || complete);
    const all = tokens.filter(t => t.type === 'count' && t.unit && !part.includes(t));
    return { text: written, free: true, ...readTokens([...part, ...all], today, outside.some(t => t.type === 'start')) };
  } catch (error) {
    return { text: DOUBT.test(text) || dated.length > 1 ? text : slice(row), why: whyOf(error) };
  }
}

const whyOf = error => { if (error instanceof Unclear) return error.message; throw error; };

function readDates(text, today) {
  try { return { text, ...readTokens(tokenize(text), today) }; } catch (error) { return { text, why: whyOf(error) }; }
}

// Text outside the Dates field that may change the dates.
function otherDates(text) {
  return text.split('\n').find(line => {
    const tokens = tokenize(line);
    return CHANGED.test(line) || tokens.some((t, i) => ['date', 'relative'].includes(t.type)
      // "except Sunday", but not "vet closed on Sunday"
      || (t.type === 'weekday' && SKIPPED.test(line))
      || (t.type === 'month' && (!WEAK_MONTH.has(t.word) || tokens[i + 2]?.type === 'range') && (tokens[i + 1]?.type === 'num' || tokens[i - 1]?.type === 'num')));
  });
}

function dateChecks(result) {
  if (!result) return ['No dates found. Choose them below.'];
  const { why, dates, text } = result;
  if (why) {
    const start = { past: 'Dates already passed: ', started: 'These dates already started: ', long: `More than ${MAX_DAYS} days: ` }[why] || 'Dates not clear: ';
    return [start + quote(text) + '. Choose them below.'];
  }
  const read = quote(text) + ' was read as ' + [...new Set([dates[0], dates.at(-1)])].map(fmtDate).join(' to ') + '.';
  return [
    result.swap && `Check the month and day: ${read}`,
    result.far && `Check the year: ${read}`,
    // A word list cannot catch every way to say something else about a date, and "bukas" depends on when it was sent.
    (result.free || result.relative) && !result.swap && !result.far && `Check the dates: ${read}`,
  ].filter(Boolean);
}

// ---------- Labels ----------
const LABELS = {
  name: "name|full name|complete name|your name|client name|client's name|owner|owner name|owner's name|pangalan|buong pangalan",
  contact: 'contact|contacts|contact number|contact numbers|contact no|contact no.|contact #|contact info|contact details|phone|phone number|phone no|phone no.|mobile|mobile number|mobile no|mobile no.|cellphone|cellphone number|cell|cp|cp number|cp no|cp no.|cp #|number|numero|tel|telephone',
  pets: "pet|pets|pet/s|pet(s)|pet name|pet names|pet's name|pets name|name of pet|name of pets|alaga|mga alaga",
  dates: 'date|dates|date/s|date(s)|date needed|dates needed|booking date|booking dates|petsa|mga petsa|schedule|sched|when|kailan',
  start: 'start|start date|check in|check-in|date from',
  end: 'end|end date|check out|check-out|date to',
  service: 'service|services|service/s|service type|type of service|serbisyo',
  address: 'address|home address|complete address|full address|location|tirahan',
  notes: 'note|notes|remark|remarks|special instructions|instructions|bilin|other notes',
};
const LABEL_FIELD = new Map(Object.entries(LABELS).flatMap(([field, row]) => row.split('|').map(label => [label, field])));
const LABEL = '(' + [...LABEL_FIELD.keys()].sort((a, b) => b.length - a.length)
  .map(label => label.replace(/[.()/]/g, '\\$&').replace(/ /g, '\\s{1,3}').replace(/'/g, "['’]")).join('|') + ')';
const HINT = '(?:\\s{0,3}\\(([^()\\n]{0,80})\\))?[\\s*_~]{0,6}';
const LINE = new RegExp(`^[^\\p{L}\\p{N}\\n]{0,20}(?:\\d{1,2}[.)]\\s{0,3}[*_~]{0,3})?${LABEL}${HINT}(?:([:=：]|[-–—])(.*))?$`, 'iu');
const INLINE = new RegExp(`(?<![\\p{L}\\p{N}'’])(?:pets?\\s)?${LABEL}${HINT}[:=：]`, 'giu');
const EXAMPLE = 'e\\.?\\s?g\\.?,?\\s?dec\\.?\\s?28\\s?(?:to|-|–)\\s?jan\\.?\\s?2';
const TEMPLATE_HINT = new RegExp(`\\(\\s*(?:${EXAMPLE}|name and type|food, medicine)\\s*\\)[*_~ ]{0,6}[:=：–—-]?`, 'gi');
const NOISE = /^(?:you sent|you replied(?: to .{1,60})?|.{1,60} replied to you|seen(?: by .{1,60})?|delivered|edited|original message:?|enter|\d{1,2}:\d{2}\s?[ap]\.?m\.?)$/i;
// "DEC 23 AT 10:42 AM" or "Today at 9:14 PM": when a message was sent, not a booking date.
const STAMP = /^(?:(?:today|yesterday|\p{L}{3,9})(?: \d{1,2}(?:, ?\d{4})?)?,? (?:at )?)\d{1,2}:\d{2}\s?[ap]m$/iu;
const LONE_TIME = /^\d{1,2}:\d{2}\s?[ap]\.?m\.?$/i, TIMED = /times?|oras|med|gamot|feed|pakain|vitamin|insulin|tablet|pill|dose|food|kain|meal/i;
const BLANK = /^[\s\-–—_.*~:=]*$/;

const clean = text => cut(text, MAX_INPUT)
  .replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n')
  .replace(/[^\P{Cc}\n\t]|[\u00AD\u061C\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, '')
  // Keep the joiner only inside an emoji.
  .replace(/(?<!\p{Extended_Pictographic}|\uFE0F|\p{Emoji_Modifier})\u200D|\u200D(?!\p{Extended_Pictographic})/gu, '')
  .replace(/[^\S\n]+/g, ' ')
  .replace(TEMPLATE_HINT, ': ').replace(new RegExp(EXAMPLE, 'gi'), '');

function readLabel(line) {
  const m = LINE.exec(line);
  if (!m) return null;
  const [, label, hint = '', mark, rest = ''] = m;
  // "Pet-sitting", "contact-less"
  if (/[-–—]/.test(mark || '') && /^(?:sit|friend|care|less|feed)/i.test(rest)) return null;
  const field = LABEL_FIELD.get(label.toLowerCase().replace(/\s+/g, ' ').replace(/’/g, "'"));
  let value = rest.replace(/^[\s*_~:]+|[\s*_~]+$/g, '');
  if (BLANK.test(value)) value = '';
  if (hint.trim()) value = field === 'dates' ? `${hint} ${value}`.trim() : value ? `${value} (${hint.trim()})` : hint.trim();
  return { field, label: oneLine(label), value };
}

function splitLines(text) {
  return text.split('\n').flatMap(line => {
    const marks = [...line.matchAll(INLINE)].map(m => m.index);
    if (marks.length < 2) return [line];
    return [line.slice(0, marks[0]), ...marks.map((at, i) => line.slice(at, marks[i + 1]).replace(/[\s,;|/]+$/, ''))].filter((part, i) => i || part.trim());
  }).map(line => line.trim());
}

function readFields(text, services) {
  const entries = [], leftover = [], known = new Set(serviceNames(services).map(words));
  let current = null;
  const seen = field => entries.some(entry => entry.field === field);
  for (const line of splitLines(text)) {
    const last = current?.value.slice(current.value.lastIndexOf('\n') + 1) || '';
    // A medicine or feeding time on its own line, not when a message was sent.
    const noteTime = LONE_TIME.test(line) && ['notes', 'pets'].includes(current?.field) && (/:$/.test(last) || LONE_TIME.test(last) || TIMED.test(last));
    if (words(line) === words(INTRO) || (NOISE.test(line) && !noteTime)) continue;
    if (STAMP.test(line)) {
      if (!['dates', 'start', 'end'].includes(current?.field)) { leftover.push({ line, stamp: true }); continue; }
      // "Jan 2 5:00 PM" under a first date is either the last day or a Messenger time.
      if (current.value || / at /i.test(line)) current.unclear = true;
    }
    const found = readLabel(line);
    // The form's own list of choices, not an answer. A changed list may hold a mark or an answer.
    if (found && /^services$/i.test(found.label) && found.value && seen('service')) {
      const choices = found.value.split(',').map(words);
      const same = oneLine(found.value).toLowerCase() === serviceNames(services).join(', ').toLowerCase();
      if (same) { current = null; continue; }
      if (choices.length > 1 && choices.some(name => known.has(name)) && entries.some(entry => entry.field === 'service' && entry.value)) {
        // Only a mark such as ✅ tells the sitter something.
        if (/[^\p{L}\p{N}\s,&'’()-]/u.test(found.value)) leftover.push({ line });
        current = null;
        continue;
      }
    }
    const petName = found?.field === 'name' && current?.field === 'pets' && (seen('name') || !current.value);
    if (found && !petName) entries.push(current = found);
    else if (current) current.value += (current.value && '\n') + line;
    else leftover.push({ line });
  }
  for (const entry of entries) entry.value = BLANK.test(entry.value) ? '' : entry.value.trim();
  return { entries: entries.filter(entry => entry.value), leftover };
}

// ---------- Service and client ----------
// "2 visits", "x2", "dalawang beses": how many visits a day the words ask for, 0 when they do not say.
const COUNTS = { one: 1, isang: 1, once: 1, two: 2, dalawang: 2, dalawa: 2, twice: 2, three: 3, tatlong: 3, thrice: 3 };
function visitsAsked(text) {
  const [, before, after, alone] = / (\d{1,2}|one|two|three|isang|dalawang|tatlong) ?x? (?:visits?|times?|beses|bisita) | x ?(\d{1,2}) | (once|twice|thrice|dalawa) /.exec(` ${text} `) || [];
  const found = before || after || alone;
  return found ? COUNTS[found] || Number(found) : 0;
}
function matchService(text, services) {
  const key = value => words(value).replace(/\b(?:1x|1 time)\b/g, 'once').replace(/\b(?:2x|2 times)\b/g, 'twice');
  const rows = list(services).map(s => ({ key: `${s.name}|${s.price}`, name: key(s.name) })).filter(row => row.name);
  const only = found => (found.length === 1 ? found[0].key : '');
  const typed = key(text);
  const exact = rows.filter(row => row.name === typed);
  if (exact.length) return only(exact);
  if (/(?<!\p{L})(?:or|o|no|not|hindi|di|wala|walang|wag|huwag|ayaw|instead|without|maybe|siguro|except)(?!\p{L})/iu.test(text)) return '';
  // Longest names first, so "Basic Visit Plus" is not also "Basic Visit".
  let rest = ` ${typed} `;
  const named = [];
  for (const row of rows.sort((a, b) => b.name.length - a.name.length)) {
    if (rest.includes(` ${row.name} `)) named.push(row);
    if (rows.findLast(other => other.name === row.name) === row) rest = rest.split(` ${row.name} `).join(' | ');
  }
  if (named.length) {
    // "Basic Visit / overnight" also asks for another service.
    const other = words(rest).split(' ').some(word => word.length > 2 && !` ${named[0].name} `.includes(` ${word} `) && rows.some(row => ` ${row.name} `.includes(` ${word} `)));
    // "Basic Visit (2 visits)": the name says one a day and the client asks for two. The sitter chooses.
    const asked = visitsAsked(rest.replaceAll('|', ' ').replace(/\s+/g, ' ')), planned = frequency({ service: named[0].name }, {});
    if (asked && planned && asked !== planned) return '';
    return other ? '' : only(named);
  }
  const part = key(text.replace(/(?:₱|\bphp|\bp)\s?\d[\d,.]*|\d[\d,.]*\s?(?:pesos?|php)\b|\d{3,}(?=\D*$)/gi, ' '));
  return part.length < 3 ? '' : only(rows.filter(row => ` ${row.name} `.includes(` ${part} `)));
}

const phones = value => String(value ?? '').split(/[/,;\n|]| or | and /i).map(extractPhone).map(p => p.replace(/\D/g, ''))
  .filter(p => p.length <= 13).map(p => p.slice(-10)).filter(Boolean);

// Both have a number, and it is not the same one.
export function otherNumber(client, contact) {
  const saved = [...phones(client?.contact), ...phones(client?.phone)], typed = phones(contact);
  return saved.length > 0 && typed.length > 0 && !typed.some(phone => saved.includes(phone));
}

function matchClient(name, contact, clients) {
  const rows = list(clients).filter(c => c.id).map(c => ({ id: String(c.id), name: c.name, phones: [...phones(c.contact), ...phones(c.phone)] }));
  const typed = phones(contact);
  const byName = rows.filter(row => sameName(row.name, name));
  const byPhone = rows.filter(row => row.phones.some(p => p.length === 10 && typed.includes(p)));
  const both = byName.filter(row => byPhone.includes(row));
  if (both.length === 1) return { id: both[0].id };
  if (byName.length > 1) return { check: `More than one client is named ${quote(name)}. Choose the client below.` };
  if (byName.length) {
    if (byPhone.length) return { check: 'The name and number belong to different clients. Choose the client below.' };
    if (typed.length && byName[0].phones.length && !byName[0].phones.some(p => typed.includes(p))) {
      return { check: `${quote(name)} is saved with a different number. Choose the client below.` };
    }
    return { id: byName[0].id };
  }
  if (byPhone.length > 1) return { check: 'More than one client has this number. Choose the client below.' };
  if (!byPhone.length) return {};
  return { id: byPhone[0].id, check: name && `The number matches ${quote(String(byPhone[0].name ?? ''))}, but the reply says ${quote(name)}. Check the client.` };
}

const FIELD_NAMES = { name: 'Name', contact: 'Contact', pets: 'Pets', service: 'Service', address: 'Address', notes: 'Notes' };

export function parseReply(input, options) {
  const { today: day, clients, services } = options || {};
  const today = calendarDate(day) || todayLocalStr();
  const raw = typeof input === 'string' ? input : '';
  const { entries, leftover } = readFields(clean(raw), services);
  const checks = raw.length > MAX_INPUT ? [`Long message: only the first ${MAX_INPUT} characters were read.`] : [];
  const extras = [];

  const field = {};
  for (const key of Object.keys(FIELD_NAMES)) {
    const [first, ...others] = entries.filter(entry => entry.field === key);
    field[key] = first?.value || '';
    const same = value => (key === 'contact' && phones(value).join()) || words(value) || value;
    const different = [...new Map(others.map(entry => [same(entry.value), entry.value]))].filter(([value]) => value !== same(field[key]));
    for (const [, value] of different) extras.push(`${key === 'contact' ? 'Other contact' : 'Other ' + key}: ${value}`);
    if (different.length) checks.push(`${FIELD_NAMES[key]} was given twice. The other one is in the note.`);
  }
  for (const key of ['name', 'contact']) {
    const full = oneLine(field[key]);
    field[key] = cut(full, MAX_LINE).trim();
    if (field[key] === full) continue;
    extras.push(`${key === 'name' ? 'Full name' : 'Full contact'}: ${full}`);
    checks.push(`${FIELD_NAMES[key]} was too long and was shortened. The full text is in the note.`);
  }

  const written = entries.filter(entry => entry.field === 'dates').map(entry => entry.value);
  const values = key => entries.filter(entry => entry.field === key).map(entry => entry.value);
  const starts = values('start'), ends = values('end');
  if (starts.length || ends.length) written.push([...starts.map(text => 'from ' + text), ...ends.map(text => 'to ' + text)].join(' '));
  // Two stays (check in and out twice) are left to the sitter.
  const unclear = starts.length > 1 || ends.length > 1 || entries.some(entry => entry.unclear);
  const labelled = written.map(text => (unclear ? { text, why: 'unclear' } : readDates(text, today)));
  const agree = labelled.every(row => !row.why && String(row.dates) === String(labelled[0].dates)) || new Set(written.map(words)).size === 1;
  const result = !labelled.length ? readFreeText(leftover.filter(row => !row.stamp).map(row => row.line).join('\n'), today)
    : agree ? labelled[0] : { text: written.join(' / '), why: 'unclear' };
  if (raw.trim()) checks.push(...dateChecks(result));
  const other = labelled.length && !result.why && otherDates([field.notes, field.pets, field.address, field.service, ...leftover.filter(row => !row.stamp).map(row => row.line)].join('\n'));
  if (other) checks.push(`Another date or change is in the note: ${quote(other)}. Check the dates.`);
  if (labelled.length && (result.why || result.extra)) extras.unshift('Dates: ' + result.text);

  const service = matchService(field.service, services);
  if (field.service && !service) checks.push(`Service not matched: ${quote(field.service)}. Choose it below.`);
  if (field.service && !(service && words(field.service) === words(service.slice(0, service.lastIndexOf('|'))))) extras.unshift('Service: ' + field.service);

  const client = matchClient(field.name, entries.find(entry => entry.field === 'contact')?.value, clients);
  if (client.check) checks.push(client.check);
  // A saved client's booking has no contact field, so keep what is new.
  if (client.id && field.contact) {
    const typed = phones(field.contact), saved = list(clients).find(c => String(c.id) === client.id);
    const known = [...phones(saved.contact), ...phones(saved.phone)];
    if (!typed.length || /\p{L}/u.test(field.contact) || !typed.every(phone => known.includes(phone))) extras.push('Other contact: ' + field.contact);
  }

  const note = [field.pets && 'Pets: ' + field.pets, field.address && 'Address: ' + field.address, field.notes, ...extras, leftover.map(row => row.line).join('\n').trim()]
    .filter(Boolean).join('\n')
    // requestContact() reads a "Contact:" line as the client's saved number.
    .replace(/^(\s*)contact(?=\s*:)/gim, '$1Other contact');
  return {
    name: field.name, contact: field.contact, pets: field.pets, address: field.address, notes: field.notes,
    dates: result?.dates || [], dateText: result?.text || '',
    service, serviceText: field.service, clientId: client.id || '', note, checks,
  };
}
