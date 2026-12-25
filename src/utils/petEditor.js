import { v4 as uuid } from 'uuid';

function withIds(items) {
  const seen = new Set();
  return items.map(value => {
    const row = typeof value === 'string' ? { name: value } : value;
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Unsupported entry');
    const id = typeof row.id === 'string' && row.id.trim() && !seen.has(row.id) ? row.id : uuid();
    seen.add(id);
    return { ...row, id };
  });
}

// Work on copies. A legacy string is the pet's full name, not an object.
export function editablePets(items) {
  const rows = typeof items === 'string' ? (items.trim() ? [items] : []) : items;
  return withIds(rows ?? []).map(pet => {
    if (pet.medications != null && !Array.isArray(pet.medications)) throw new Error('Unsupported medications');
    return { ...pet, medications: withIds(pet.medications || []) };
  });
}

export function validatePets(pets) {
  for (const pet of pets) {
    if (typeof pet.name !== 'string' || !pet.name.trim()) return 'Give each pet a name before saving.';
    if (pet.medications.some(m => typeof m.name !== 'string' || !m.name.trim())) {
      return 'Check the medication names for ' + pet.name + ' before saving.';
    }
  }
  return '';
}

export function changeMedication(pets, petId, medId, changes) {
  return pets.map(pet => pet.id !== petId ? pet : {
    ...pet,
    medications: changes === null
      ? pet.medications.filter(m => m.id !== medId)
      : pet.medications.map(m => m.id === medId ? { ...m, ...changes } : m)
  });
}
