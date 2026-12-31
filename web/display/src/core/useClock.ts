import { useEffect, useState } from "react";
import { boardNow } from "./boardTime";

export function useClock(): Date {
  const [now, setNow] = useState<Date>(() => new Date(boardNow()));

  useEffect(() => {
    const id = setInterval(() => setNow(new Date(boardNow())), 1000);
    return () => clearInterval(id);
  }, []);

  return now;
}
