import test from 'node:test';
import { mash } from './mash.mjs';
test('co-op and full rooms', () => { mash(40, [{ team: 0 }, { team: 0 }]); mash(41, [{ team: 0 }, { team: 0 }, { team: 0 }, { team: 1 }, { team: 1 }, { team: 1 }]); mash(42, [{ team: 1 }, { team: 1 }, { team: 1 }, { team: 1 }, { team: 1 }, { team: 1 }]); });
