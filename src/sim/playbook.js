// Everything is described for a team attacking +z with the ball at (0,0).
// x+ is the right side. The simulation mirrors for flips and for the other team.
// Offense slots: 0 QB, 1 RB, 2 WR (left), 3 WR (right), 4 C, 5 LG, 6 RG
// Defense slots: 0 FS, 1 LB, 2 CB (left of offense), 3 CB (right), 4 NT, 5 DE, 6 DE
export const FORMATIONS = {
  gun:    { name: 'Shotgun',    p: [[0,-5],[2.3,-5.2],[-13,-.7],[13,-.7]] },
  single: { name: 'Singleback', p: [[0,-1.7],[0,-6.5],[-12,-.7],[12,-.7]] },
  iform:  { name: 'I-Form',     p: [[0,-1.7],[0,-7.2],[-5,-.9],[11.5,-.7]] },
  trips:  { name: 'Trips',      p: [[0,-5],[6,-1.4],[13.5,-.7],[9.6,-1.4]] },
  bunch:  { name: 'Bunch',      p: [[0,-5],[5.6,-1.8],[7.2,-.7],[8.8,-1.8]] },
  empty:  { name: 'Empty',      p: [[0,-5],[-7,-1.3],[-14,-.7],[13,-.7]] },
};
export const LINE = [[0,-.75],[-1.75,-1],[1.75,-1]];

const go = (...p) => ({ p, end: 'go' });
const sit = (...p) => ({ p, end: 'sit' });
const block = { block: true };
// Route points are offsets from where the receiver lines up. `read` is the QB's progression.
export const OFFENSE = [
  // Quick
  { id:'slants',  name:'Quick Slants',  cat:'Quick', form:'gun',    tip:'Fast inside breaks. Beats blitz and off coverage.', r:{1:go([3,1.5],[9,3]),2:go([0,2.5],[9,9]),3:go([0,2.5],[-9,9])}, read:[2,3,1] },
  { id:'stick',   name:'Stick',         cat:'Quick', form:'trips',  tip:'Turn and sit in the soft spot of the zone.',        r:{1:sit([0,5.5],[.6,5]),2:go([0,14],[0,30]),3:go([3,1.5],[8,2.5])}, read:[1,3,2] },
  { id:'curls',   name:'Double Curls',  cat:'Quick', form:'gun',    tip:'Both receivers turn back at the sticks.',           r:{1:go([3,2],[4,8]),2:sit([0,10],[1,8.2]),3:sit([0,10],[-1,8.2])}, read:[2,3,1] },
  { id:'mesh',    name:'Mesh',          cat:'Quick', form:'bunch',  tip:'Crossers rub defenders. Beats man coverage.',       r:{1:go([-3,3.6],[-20,4.6]),2:go([0,9],[5,17]),3:go([-2,6],[-10,6.4],[-18,7])}, read:[1,3,2] },
  // Medium
  { id:'cross',   name:'Drive Cross',   cat:'Medium', form:'gun',   tip:'Shallow under a deep dig. Read high to low.',       r:{1:sit([2,2],[3,4]),2:go([0,3.5],[14,5.5],[22,6.5]),3:go([0,12],[-14,13])}, read:[2,3,1] },
  { id:'outs',    name:'Out Breakers',  cat:'Medium', form:'single', tip:'Attack the sideline. Beats inside leverage.',      r:{1:sit([1.5,6],[1.5,6.5]),2:go([1,9.5],[-6,10.2]),3:go([-1,9.5],[6,10.2])}, read:[2,3,1] },
  { id:'flood',   name:'Flood',         cat:'Medium', form:'trips', tip:'Three levels on one side. Overloads a zone.',        r:{1:go([1.5,1.5],[10,3]),2:go([0,16],[-1,34]),3:go([0,10],[8,12.5])}, read:[3,1,2] },
  { id:'comeback',name:'Comebacks',     cat:'Medium', form:'empty', tip:'Sell deep, snap back to the sideline.',             r:{1:go([0,6],[8,7]),2:sit([.5,14],[-1.8,11.5]),3:sit([-.5,14],[1.8,11.5])}, read:[2,3,1] },
  { id:'texas',   name:'Texas',         cat:'Medium', form:'gun',   tip:'The back angles inside behind a clearing post.',    r:{1:go([3.5,2.5],[-3,9],[-6,14]),2:go([0,12],[7,26]),3:go([0,10],[-1.5,24])}, read:[1,2,3] },
  // Deep
  { id:'verts',   name:'Four Seams',    cat:'Deep', form:'empty',   tip:'Everyone deep. Find the seam between safeties.',    r:{1:go([1,10],[2.5,40]),2:go([0,10],[1,40]),3:go([0,10],[-1.5,40])}, read:[1,3,2] },
  { id:'postcorner',name:'Post Corner', cat:'Deep', form:'gun',     tip:'One breaks in, one breaks out. Make the safety choose.', r:{1:go([3,1.5],[8,3]),2:go([0,11],[8,27]),3:go([-2,10],[4.6,19],[4.8,26])}, read:[3,2,1] },
  { id:'doublemove',name:'Sluggo',      cat:'Deep', form:'single',  tip:'Fake the slant and go. Punishes aggressive man.',   r:{1:block,2:go([0,3],[2.8,5.2],[1.5,9],[.5,38]),3:go([0,11],[-9,14])}, read:[2,3,1] },
  { id:'pawheel', name:'Wheel',         cat:'Deep', form:'gun',     tip:'The back leaks out and up the sideline.',           r:{1:go([6,1.5],[11,5],[11.5,32]),2:go([0,12],[12,14]),3:go([0,4],[-10,11])}, read:[1,3,2] },
  { id:'pa',      name:'PA Bomb',       cat:'Deep', form:'iform', pa:true, tip:'Fake the handoff, then launch it.',          r:{1:block,2:go([0,8],[8,14],[18,16]),3:go([0,12],[-6,32])}, read:[3,2,1] },
  // Screens
  { id:'screen',  name:'RB Screen',     cat:'Quick', form:'gun', screen:true, tip:'Let the rush come, dump it over the top.', r:{1:sit([1,.5],[5.5,1.2]),2:go([0,14],[0,30]),3:go([0,12],[-3,28])}, read:[1,2,3] },
  // Runs: `lane` is where the back aims at the line, `at` is handoff time.
  { id:'dive',    name:'HB Dive',       cat:'Run', form:'single', run:true, lane:.8,  at:.55, tip:'Straight ahead. Reliable short yardage.' },
  { id:'power',   name:'Power',         cat:'Run', form:'iform',  run:true, lane:-3.4,at:.65, pull:6, tip:'A guard pulls to lead you off tackle.' },
  { id:'stretch', name:'Outside Zone',  cat:'Run', form:'single', run:true, lane:6.5, at:.6,  tip:'Press the edge, then cut upfield.' },
  { id:'counter', name:'Counter',       cat:'Run', form:'iform',  run:true, lane:3.8, at:.7,  fake:-1, pull:5, tip:'Step one way, hit the other.' },
  { id:'draw',    name:'Draw',          cat:'Run', form:'gun',    run:true, lane:-.9, at:1.1, draw:true, tip:'Looks like a pass. Beats the blitz.' },
  { id:'toss',    name:'Toss Sweep',    cat:'Run', form:'iform',  run:true, lane:9,   at:.45, toss:true, tip:'Get outside with speed.' },
  { id:'qbdraw',  name:'QB Power',      cat:'Run', form:'empty',  run:true, qb:true, lane:1.2, at:.35, tip:'Your quarterback keeps it. Spread the box first.' },
];
export const SPECIAL = {
  punt: { id:'punt', name:'Punt', cat:'Special', special:'punt', tip:'Flip the field.' },
  fg:   { id:'fg', name:'Field Goal', cat:'Special', special:'fg', tip:'Three points.' },
  xp:   { id:'xp', name:'Extra Point', cat:'Special', special:'xp', tip:'One point.' },
};
const man = (m, press) => ({ t:'man', m, press });
const zone = (x, z, r=8) => ({ t:'zone', x, z, r });
const deep = (x, z=15, w=9) => ({ t:'deep', x, z, w });
const blitz = gap => ({ t:'blitz', gap });
export const DEFENSE = [
  { id:'cover1', name:'Cover 1 Man', cat:'Man',  tip:'Man across the board with a safety over the top.', a:[deep(0,14,18),man(1),man(2),man(3)] },
  { id:'press',  name:'Man Press',   cat:'Man',  tip:'Jam receivers at the line. Risky deep.',           a:[deep(0,12,18),man(1),man(2,true),man(3,true)] },
  { id:'spy',    name:'QB Spy',      cat:'Man',  tip:'A linebacker mirrors the quarterback.',             a:[man(1),{t:'spy'},man(2),man(3)] },
  { id:'cover2', name:'Cover 2',     cat:'Zone', tip:'Corners own the flats. Two deep halves.',           a:[deep(-8,14,10),deep(8,14,10),zone(-11,5),zone(11,5)] },
  { id:'cover3', name:'Cover 3',     cat:'Zone', tip:'Three deep, linebacker in the hook.',               a:[deep(0,16,7),zone(0,6,9),deep(-12,13,7),deep(12,13,7)] },
  { id:'robber', name:'Robber',      cat:'Zone', tip:'Safety jumps crossing routes underneath.',          a:[zone(0,9,9),zone(0,4,7),deep(-9,13,9),deep(9,13,9)] },
  { id:'prevent',name:'Prevent',     cat:'Zone', tip:'Nothing over your head.',                           a:[deep(0,23,8),zone(0,11,11),deep(-12,20,8),deep(12,20,8)] },
  { id:'lbblitz',name:'LB Blitz',    cat:'Blitz',tip:'Send the linebacker up the middle.',                a:[man(1),blitz(-.9),man(2),man(3)] },
  { id:'cbblitz',name:'Corner Fire', cat:'Blitz',tip:'Heat off the edge, zone behind it.',                a:[deep(0,13,16),zone(0,5,10),blitz(-5),man(3)] },
  { id:'zero',   name:'Cover 0',     cat:'Blitz',tip:'Everyone comes. Get home or get burned.',           a:[blitz(3.2),blitz(-1),man(2),man(3)], zero:true },
  { id:'runstop',name:'Run Commit',  cat:'Run',  tip:'Load the box. Weak against play action.',           a:[{t:'box',x:-3,z:4},{t:'box',x:2.5,z:3.5},man(2),man(3)] },
];
export const byId = Object.fromEntries([...OFFENSE, ...Object.values(SPECIAL), ...DEFENSE].map(p => [p.id, p]));
