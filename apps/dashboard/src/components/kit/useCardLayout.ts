import { useEffect, useState } from "react";

/** Cards replace the table below 720 px. */
export const CARD_QUERY = "(max-width: 719px)";

export function useCardLayout(): boolean {
  const [cards, setCards] = useState(() => window.matchMedia?.(CARD_QUERY)?.matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(CARD_QUERY);
    if (!mq) return;
    const onChange = () => setCards(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return cards;
}
