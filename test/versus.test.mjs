import test from 'node:test';
import { mash } from './mash.mjs';
test('two people head to head', () => { for (let s = 20; s <= 27; s++) mash(s, [{ team: 0 }, { team: 1 }]); });
