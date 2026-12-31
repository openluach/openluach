/** Coupe un long texte en morceaux d'au plus [max] caractères, de préférence en fin de phrase, sinon entre deux mots. */
export function splitText(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    // Des morceaux de longueur proche : pas une dernière page avec trois mots.
    const aim = Math.ceil(rest.length / Math.ceil(rest.length / max));
    const window = rest.slice(0, max + 1);
    const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("\n"), window.lastIndexOf(": "), window.lastIndexOf("? "), window.lastIndexOf("! "));
    const word = window.lastIndexOf(" ", aim);
    const cut = sentence >= aim * 0.7 ? sentence + 1 : word > 0 ? word : max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest || parts.length === 0 ? parts.concat(rest) : parts;
}
