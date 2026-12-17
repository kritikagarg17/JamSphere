/** Categories used in places.json. Labels only; which places belong is always decided by the API. */
export const CATEGORIES = [
  { id: 'food', label: 'Food' },
  { id: 'heritage', label: 'Heritage' },
  { id: 'nature', label: 'Nature' },
  { id: 'family', label: 'Family' },
  { id: 'adventure', label: 'Adventure' },
] as const

export function categoryLabel(id: string): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? id[0].toUpperCase() + id.slice(1)
}
