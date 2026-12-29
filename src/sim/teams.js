import { mulberry } from './math.js';
// Original teams. Every roster has the same total rating; styles only move points around.
export const TEAMS = [
  { id:'orbit',  city:'Orbit',   name:'Rockets',   main:'#12b5a6', alt:'#f2f6f5', trim:'#06363a', style:'balanced' },
  { id:'nova',   city:'Nova',    name:'Flares',    main:'#ff5a36', alt:'#fff3ea', trim:'#4a1208', style:'balanced' },
  { id:'luna',   city:'Luna',    name:'Wolves',    main:'#d7dde8', alt:'#2b3350', trim:'#5f7bff', style:'speed' },
  { id:'titan',  city:'Titan',   name:'Haulers',   main:'#e0a500', alt:'#1c1a14', trim:'#fff2c2', style:'power' },
  { id:'eclipse',city:'Eclipse', name:'Ravagers',  main:'#5b2fd6', alt:'#0f0b1f', trim:'#d6c8ff', style:'defense' },
  { id:'mars',   city:'Mars',    name:'Diggers',   main:'#b3202a', alt:'#efe2d0', trim:'#2a0a0c', style:'power' },
  { id:'comet',  city:'Comet',   name:'Kings',     main:'#1f6fff', alt:'#ffffff', trim:'#0a1f55', style:'air' },
  { id:'pulsar', city:'Pulsar',  name:'Vipers',    main:'#1fae4b', alt:'#0b2413', trim:'#d9ff5a', style:'speed' },
];
const NAMES = 'Vance Okoro Reyes Holt Mercer Boone Tate Quill Adeyemi Frost Kane Sato Briggs Cole Drummond Ellis Farrow Gage Hale Ibarra Judd Knox Lowe Maddox Nash Ortega Pryce Rusk Sable Thorne Usman Voss Wilder York Zane Archer Bishop Cruz Dalton Easton'.split(' ');
// spd acc agi str(ength) cat(ch) thr(ow) tak(le) cov(erage) blk elu(sive)
const K = ['spd','agi','str','cat','thr','tak','cov','blk','elu'];
const OFF = [
  [74,78,62,55,86,30,30,40,66],[88,90,70,74,30,35,35,52,86],[93,91,55,86,30,30,35,42,80],[92,92,54,87,30,30,35,42,80],
  [50,52,88,30,20,40,20,87,30],[54,55,86,30,20,40,20,86,30],[54,55,86,30,20,40,20,86,30]];
const DEF = [
  [90,88,62,72,30,80,85,40,60],[84,82,76,62,30,87,74,50,55],[93,92,52,72,30,72,88,35,62],[93,92,52,72,30,72,88,35,62],
  [58,58,89,35,20,80,30,60,30],[68,68,84,40,20,82,35,55,35],[68,68,84,40,20,82,35,55,35]];
const STYLE = {
  balanced:{}, speed:{ spd:2, agi:1, str:-3 }, power:{ str:3, blk:2, elu:1, spd:-2, agi:-1, tak:1 },
  defense:{ cov:3, tak:2, cat:-1, thr:-2 }, air:{ thr:3, cat:2, tak:-2, blk:-1, str:-1 },
};
const POS_O = ['QB','HB','WR','WR','C','LG','RG'], POS_D = ['FS','LB','CB','CB','NT','DE','DE'];
const NUM = [[1,19],[20,39],[10,19],[80,89],[50,59],[60,69],[70,79]];
export function buildRoster(teamDef, side) {
  let h = 7; for (const c of teamDef.id) h = Math.imul(h, 31) + c.charCodeAt(0) | 0;
  const rnd = mulberry(h + side * 991), used = new Set();
  return Array.from({ length: 7 }, (_, i) => {
    const mod = STYLE[teamDef.style], mk = base => Object.fromEntries(K.map((k, j) => [k, Math.min(99, base[j] + (mod[k] || 0))]));
    let num; do num = NUM[i][0] + Math.floor(rnd() * (NUM[i][1] - NUM[i][0] + 1)); while (used.has(num)); used.add(num);
    let name; do name = NAMES[Math.floor(rnd() * NAMES.length)]; while (used.has(name)); used.add(name);
    return { num, name, posO: POS_O[i], posD: POS_D[i], o: mk(OFF[i]), d: mk(DEF[i]) };
  });
}
