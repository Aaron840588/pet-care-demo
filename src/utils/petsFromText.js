// "Mochi (cat), Luna (dog)" from a Messenger reply or typed by the sitter, as pets for a
// new client. A pet with a wrong name is worse than none, so `strict` (used on a
// client's own words) gives nothing unless every part is clearly a name.
const TYPES = {
  cat: 'cat cats kitten kittens pusa puspin', dog: 'dog dogs puppy puppies aso aspin',
  rabbit: 'rabbit rabbits bunny', bird: 'bird birds ibon parrot',
};
const COLORS = { cat: '#d4823a', dog: '#c89648', rabbit: '#d4c09a', bird: '#58b0e0' };
const typeOf = new Map(Object.entries(TYPES).flatMap(([type, words]) => words.split(' ').map(word => [word, type])));
const EXTRA = new Set('a an is both all are my our po the ko ang mga persian siamese shih tzu poodle local domestic mixed breed adult senior male female boy girl'.split(' '));
const NOT_NAMES = new Set('and with named name none wala yes no old years year months month week small big indoor outdoor needs medicine meds feed food vaccinated pet pets type types same'.split(' '));

const words = text => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const typeIn = text => { const found = new Set(words(text).map(word => typeOf.get(word)).filter(Boolean)); return found.size === 1 ? [...found][0] : ''; };
const onlyType = text => words(text).length > 0 && words(text).every(word => typeOf.has(word) || EXTRA.has(word)) && !!typeIn(text);
const isName = text => /^\p{L}[\p{L}\p{M} .'’]*$/u.test(text) && words(text).length <= 3 && text.length <= 30
  && !words(text).some(word => typeOf.has(word) || NOT_NAMES.has(word));
const pet = (name, type) => type
  ? { name, icon: type, type: type[0].toUpperCase() + type.slice(1), color: COLORS[type] } : { name };

export function petsFromText(text, strict = false) {
  const clean = String(text || '').replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, ' ');
  const pets = [];
  for (const part of clean.split(/[,;\n/&+]|\s(?:and|at|tsaka|saka)\s/iu).map(row => row.trim()).filter(Boolean)) {
    // A part that is only a type belongs to the name before it: "Mochi, cat".
    if (pets.length && onlyType(part)) {
      const type = typeIn(part);
      if (strict && pets.at(-1).type) return [];
      const several = /\b(?:both|all)\b/i.test(part);
      for (const row of several ? pets : pets.slice(-1)) if (!row.type) Object.assign(row, pet(row.name, type));
      continue;
    }
    const match = /^([^(:–-]*?)\s*(?:[(:]|\s[–-]|[–-]\s)\s*(.*?)\)?$/u.exec(part);
    const typed = match?.[1].trim() && onlyType(match[2]);
    const name = typed ? match[1].trim() : part;
    if (strict && !isName(name)) return [];
    pets.push(pet(name.slice(0, 60), typed ? typeIn(match[2]) : ''));
  }
  return pets;
}

export const petsLine = pets => pets.map(row => row.name + (row.type ? ` (${row.type.toLowerCase()})` : '')).join(', ');

// The "Pets:" and "Address:" lines a pasted reply left in a request's note.
export function noteField(notes, field) {
  return new RegExp(`^${field}: (.+)$`, 'm').exec(String(notes || ''))?.[1].trim() || '';
}
