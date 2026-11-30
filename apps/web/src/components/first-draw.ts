// Which map parts have been drawn already. A line, node or option animates in
// once, when it first appears, and never again: not on the 1 s tick, not when
// React Flow rebuilds it, not when the map refits.
import { createContext, use, useEffect, useState } from 'react';

export const FirstDrawContext = createContext<Set<string> | null>(null);

// True for the first mount of `id` under this map.
export function useFirstDraw(id: string): boolean {
  const drawn = use(FirstDrawContext);
  const [first] = useState(() => drawn !== null && !drawn.has(id));
  useEffect(() => {
    drawn?.add(id);
  }, [drawn, id]);
  return first;
}
