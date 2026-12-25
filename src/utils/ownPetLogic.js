import { dateSortValue, fmtDate, getDateParts, todayLocalStr } from './dates.js';

const PESO_SYMBOL = '\\u20b1';
// A bare "p" only counts as peso at the start of a word ("P 2,000"), so
// "Step 1" is not read as P1.
const CURRENCY_AMOUNT_RE = new RegExp(`(?:\\bphp|${PESO_SYMBOL}|\\bp)\\s*([0-9][0-9,]*(?:\\.\\d{1,2})?)`, 'i');
const TRAILING_PHP_RE = /\b([0-9][0-9,]*(?:\.\d{1,2})?)\s*php\b/i;
const FEE_AMOUNT_RE = new RegExp(`(?:service\\s+|convenience\\s+|transaction\\s+)?fee\\s*[:#-]?\\s*(?:(?:\\bphp|${PESO_SYMBOL}|\\bp)\\s*[0-9][0-9,]*(?:\\.\\d{1,2})?|[0-9][0-9,]*(?:\\.\\d{1,2})?\\s*php\\b)`, 'gi');
const LINE_REFERENCE_RE = /(?:ref(?:erence)?\.?(?:\s*no\.?)?|trans(?:action)?\s*(?:id|no\.?)?)\s*[:#-]?\s*([0-9][0-9 \t-]{5,})/i;
const REFERENCE_RE = /(?:ref(?:erence)?\.?(?:\s*no\.?)?|trans(?:action)?\s*(?:id|no\.?)?)\s*[:#-]?\s*([0-9][0-9\s-]{5,})/i;
const MONTH_DATE_RE = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2},?\s+\d{4}(?:\s+\d{1,2}:\d{2}\s*(?:am|pm)?)?/i;

const cleanSpaces = (value = '') => String(value).replace(/\s+/g, ' ').trim();

export const parseMoneyAmount = (text = '') => {
  const withoutFees = String(text).replace(FEE_AMOUNT_RE, ' ');
  const match = withoutFees.match(CURRENCY_AMOUNT_RE) || withoutFees.match(TRAILING_PHP_RE);
  if (!match) return 0;
  const amount = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : 0;
};

export const parseGcashDonationText = (text = '') => {
  const source = String(text);
  // Match references line-by-line before collapsing newlines so a numeric date
  // on the following line is never appended to the GCash reference number.
  let referenceMatch = null;
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(LINE_REFERENCE_RE);
    if (match && match[1].replace(/\D/g, '').length >= 6) {
      referenceMatch = match;
      break;
    }
  }
  const rawText = cleanSpaces(source);
  if (!referenceMatch) referenceMatch = rawText.match(REFERENCE_RE);
  const receivedMatch = rawText.match(new RegExp(`received\\s+(?:php|${PESO_SYMBOL}|p)?\\s*[0-9][0-9,]*(?:\\.\\d{1,2})?\\s+from\\s+(.+?)(?=\\s+(?:ref|reference|trans|transaction|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)\\b|$)`, 'i'));
  const fromMatch = rawText.match(new RegExp(`\\bfrom\\s*[:-]?\\s+(.+?)(?=\\s+w\\/|\\s+(?:ref|reference|trans|transaction|amount|php|${PESO_SYMBOL}|p\\s*[0-9]|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)\\b|$)`, 'i'));
  const dateMatch = rawText.match(MONTH_DATE_RE);

  return {
    amount: parseMoneyAmount(source),
    donorName: cleanSpaces(receivedMatch?.[1] || fromMatch?.[1] || ''),
    referenceNumber: referenceMatch?.[1]?.replace(/\D/g, '') || '',
    rawDate: cleanSpaces(dateMatch?.[0] || ''),
    rawText,
  };
};

export const getOwnPetCareStatus = (pet, today = todayLocalStr()) => {
  if (pet?.isSick) {
    const sickLabel = pet.sickStartedAt
      ? `Sick since ${getDateParts(pet.sickStartedAt) ? fmtDate(pet.sickStartedAt) : pet.sickStartedAt}`
      : 'Currently sick';
    return {
      key: 'sick',
      label: sickLabel,
      tone: 'danger',
    };
  }

  const nextVaccineDate = pet?.nextVaccineDate || '';
  const hasValidNext = Boolean(getDateParts(nextVaccineDate));
  const hasValidToday = Boolean(getDateParts(today));
  const isOverdue = hasValidNext && hasValidToday && dateSortValue(nextVaccineDate) < dateSortValue(today);

  if (isOverdue) {
    return {
      key: 'vaccine_overdue',
      label: `Vaccine overdue: ${fmtDate(nextVaccineDate)}`,
      tone: 'warning',
    };
  }

  if (!pet?.vaccinesUpdated) {
    return {
      key: 'vaccine_overdue',
      label: hasValidNext
        ? `Vaccine needs update · Next ${fmtDate(nextVaccineDate)}`
        : 'Vaccine needs update',
      tone: 'warning',
    };
  }

  if (hasValidNext && hasValidToday) {
    const daysUntil = Math.ceil((dateSortValue(nextVaccineDate) - dateSortValue(today)) / 86400000);
    if (daysUntil <= 30) {
      return {
        key: 'vaccine_due_soon',
        label: `Vaccine due in ${Math.max(daysUntil, 0)} day${daysUntil === 1 ? '' : 's'}`,
        tone: 'notice',
      };
    }
  }

  return {
    key: 'ok',
    label: 'Health and vaccines okay',
    tone: 'success',
  };
};
