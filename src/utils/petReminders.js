import { calendarDate } from './dates.js';
import { offsetDate } from './visitPlanning.js';

export function petReminders(pets,today) {
  const meds = offsetDate(today,7), vaccines = offsetDate(today,30);
  const rows = [];
  for (const pet of pets) {
    const add = (value,limit,label) => {
      const date = calendarDate(value);
      if (date && date <= limit) rows.push({id:pet.id,name:pet.name,date,label});
    };
    add(pet.nextMedicationDate,meds,'Medication' + (pet.medicationName ? ' · '+pet.medicationName : ''));
    add(pet.nextVaccineDate,vaccines,'Vaccination');
  }
  return rows.sort((a,b)=>a.date.localeCompare(b.date));
}

// Compare only fields the sitter edited. An unrelated synchronized change can be kept.
export function petEditConflict(base,changes,latest) {
  const keys = new Set(Object.keys(changes));
  // A date and its medication must still refer to each other.
  if (keys.has('medicationName') || keys.has('nextMedicationDate')) {
    keys.add('medicationName');
    keys.add('nextMedicationDate');
  }
  const vaccineFields = ['vaccinesUpdated', 'lastVaccineDate', 'nextVaccineDate', 'vaccineNotes'];
  if (vaccineFields.some(field => keys.has(field))) {
    vaccineFields.forEach(field => keys.add(field));
  }
  const sickFields = ['isSick', 'sickStartedAt', 'sicknessNotes', 'sickNotes'];
  if (sickFields.some(field => keys.has(field))) {
    sickFields.forEach(field => keys.add(field));
  }
  return [...keys].some(key => base[key] !== latest[key] && (!(key in changes) || changes[key] !== latest[key]));
}
