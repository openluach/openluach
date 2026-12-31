import { useEffect, useState } from "react";

const RADIUS = 22;
const LENGTH = 2 * Math.PI * RADIUS;

/** Petite horloge : les secondes qui restent avant l'écran suivant. À recréer (key) à chaque écran. */
export function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const tick = setInterval(() => setLeft((s) => Math.max(1, s - 1)), 1000);
    return () => clearInterval(tick);
  }, []);

  return (
    <div className="countdown" data-testid="countdown">
      <svg viewBox="0 0 52 52" aria-hidden>
        <circle cx="26" cy="26" r="25" fill="var(--panel-solid)" />
        <circle cx="26" cy="26" r={RADIUS} fill="none" stroke="var(--border)" strokeWidth="4" opacity="0.5" />
        <circle cx="26" cy="26" r={RADIUS} fill="none" stroke="var(--clock)" strokeWidth="4" strokeLinecap="round"
          strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - left / seconds)} transform="rotate(-90 26 26)" />
      </svg>
      <span className="num">{left}</span>
    </div>
  );
}
