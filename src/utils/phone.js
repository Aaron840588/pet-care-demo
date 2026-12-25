/**
 * Extract the first valid phone-number chunk from a free-text contact string.
 * Splits on common separators, keeps digits and optional leading '+', and
 * requires at least 7 digits.
 */
export function extractPhone(contact) {
  if (typeof contact !== 'string' || !contact.trim()) return '';
  const chunks = contact.split(/[/,;\n|]/);
  for (const chunk of chunks) {
    for (const match of chunk.matchAll(/\+?\d[\d\s().-]{5,}/g)) {
      const cleaned = match[0].replace(/[^\d+]/g, '');
      if (cleaned.replace(/\D/g, '').length >= 7) return cleaned;
    }
  }
  return '';
}

/**
 * Normalize pet.medications into structured medication objects, supporting
 * both legacy string items and object items with non-empty names.
 */
export function petMeds(pet) {
  if (!Array.isArray(pet?.medications)) return [];
  const out = [];
  for (const med of pet.medications) {
    if (typeof med === 'string') {
      const name = med.trim();
      if (name) out.push({ name, dose: '', frequency: '', instructions: '' });
    } else if (med && typeof med === 'object' && typeof med.name === 'string') {
      const name = med.name.trim();
      if (name) {
        out.push({
          ...med,
          name,
          dose: typeof med.dose === 'string' ? med.dose : (med.dose ?? ''),
          frequency: typeof med.frequency === 'string' ? med.frequency : (med.frequency ?? ''),
          instructions: typeof med.instructions === 'string' ? med.instructions : (med.instructions ?? ''),
        });
      }
    }
  }
  return out;
}
