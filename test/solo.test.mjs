import test from 'node:test';
import { mash } from './mash.mjs';
test('one person against the computer', () => { for (let s = 1; s <= 8; s++) mash(s, [{ team: 0 }]); });
