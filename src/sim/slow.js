// Slow motion on an interception, as a pure function of match time, so every player online sees the same thing.
import { smooth } from './math.js';
export const SLOW_TICKS = 50;
export function slowAt(tick, from) { const n = tick - from; if (!(from > 0) || n < 0 || n > SLOW_TICKS) return 1; return n < 7 ? 1 - .74 * smooth(0, 7, n) : .26 + .74 * smooth(18, SLOW_TICKS, n); }
