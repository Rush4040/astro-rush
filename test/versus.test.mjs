import test from 'node:test';
import { mash } from './mash.mjs';
test('two people head to head', () => { for (let s = 20; s <= 27; s++) mash(s, [{ team: 0 }, { team: 1 }]); });
test('head to head with one side lagging badly', () => { for (let s = 60; s <= 62; s++) mash(s, [{ team: 0 }, { team: 1 }], { late: 14 }); });
