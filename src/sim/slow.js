// Slow motion on catches and interceptions, as a pure function of match time, so every player online sees the same thing.
// `from` is the tick it began: positive for an interception, negative for a catch. Both ease in the same way, so a throw that slows down for the receiver and is picked off instead just keeps going.
import { smooth } from './math.js';
export const SLOW_TICKS = 60, CATCH_TICKS = 42;
export function slowAt(tick, from) {
  const pick = from > 0, n = tick - Math.abs(from); if (!from || n < 0 || n > (pick ? SLOW_TICKS : CATCH_TICKS)) return 1; const into = 1 - .62 * smooth(0, 12, n);
  return pick ? into - .13 * smooth(12, 19, n) + .75 * smooth(26, SLOW_TICKS, n) : into + .62 * smooth(19, CATCH_TICKS, n);
}
