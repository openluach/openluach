/** L'écart entre l'heure du tableau, donnée par le serveur, et celle de l'appareil qui affiche la page. */
let offset = 0;

/** Un petit écart vient du trajet de la réponse : le suivre ferait trembler les secondes. */
const JITTER_MS = 1500;

export function syncBoardTime(serverNow: string): void {
  const next = new Date(serverNow).getTime() - Date.now();
  if (!Number.isNaN(next) && Math.abs(next - offset) > JITTER_MS) offset = next;
}

/** L'heure du tableau, en millisecondes. À utiliser partout à la place de Date.now(). */
export function boardNow(): number {
  return Date.now() + offset;
}
