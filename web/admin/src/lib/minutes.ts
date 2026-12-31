export type Range = [min: number, max: number];

export function validMinutes(text: string, [min, max]: Range): boolean {
  return /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;
}

/** Ce qui diffère vraiment de [before], prêt à envoyer ; les champs de [minutes] deviennent des nombres. Null si rien. */
export function changedFields(before: object, changes: object, minutes: readonly string[]): Record<string, unknown> | null {
  const old = before as Record<string, unknown>;
  const out = Object.entries(changes)
    .filter(([k, v]) => (minutes.includes(k) ? v.trim() === "" || Number(v) !== Number(old[k]) : v !== old[k]))
    .map(([k, v]) => [k, minutes.includes(k) ? Number(v) : v]);
  return out.length > 0 ? Object.fromEntries(out) : null;
}
