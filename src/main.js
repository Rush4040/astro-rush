import { World } from './render/world.js';
import { VIEWS } from './render/camera.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { LocalMatch, RemoteMatch } from './session.js';
import { Host, Guest } from './net.js';
import { ACT, BTN, dirOf, kickBar, kickSwing } from './sim/core.js';
import { FULL, SLING, charge, pull, quality, reachable, slingRange } from './sim/qb.js';
import { ACTIONS, assign, bindable, clean as cleanBinds, defaults, label, main as keyOf } from './binds.js';
import { TEAMS } from './sim/teams.js';
import { byId } from './sim/playbook.js';
import { clamp, hyp } from './sim/math.js';
import { $, boxScore, books, card, clockStr, club, el, esc, ord, seg, show, slider, slotColor, teamVars, toast } from './ui.js';

/* ================= saved settings ================= */
const S = { name: '', view: 'standard', dview: 'behind', quality: 'auto', master: .8, crowd: .7, fx: .9, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, art: true, replays: true, fps: false, pass: 'hold', aimSens: 1, lookSens: 1, padSens: 1, lock: true, binds: null, home: 0, away: 1, diff: 1, qlen: 180 };
try { Object.assign(S, JSON.parse(localStorage.getItem('astrorush2') || '{}')); } catch { /* private window */ }
const save = () => { try { localStorage.setItem('astrorush2', JSON.stringify(S)); } catch { /* private window */ } };
const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'); document.body.classList.toggle('is-touch', touch);

/* ================= state ================= */
const world = new World($('#view'), { small: touch }), sound = new Sound({ master: S.master, crowd: S.crowd, fx: S.fx });
let dressed = '', match = null, demo = null, net = null, role = '', lobby = null, paused = false, screen = 'menu', me = null, stickNow = { mx: 0, mz: 0 }, lobNext = false, callUI = null, lastSerial = -1, keymap = {}, meter = null, aimPt = null, shot = null, pads = null, listen = null;
const M = () => match || demo, V = () => M().view;
const seedNow = () => crypto.getRandomValues(new Uint32Array(1))[0] | 0;
const applyDir = () => { world.dir.view = match ? S.view : 'broadcast'; world.dir.dview = S.dview; };

/* ================= input meaning ================= */
const canThrow = () => { if (!match || paused || match.replaying) return false; const v = V(), p = me; return !!p && v.phase === 'live' && v.car === p.id && p.slot === 0 && p.team === v.off && v.live.kind === 'scrim' && !v.live.thrown && !v.live.ran && !v.live.turnover && !v.live.caught && !byId[v.play]?.run && p.act !== ACT.THROW && p.eng < 0 && (p.z - v.los) * dirOf(p.team) < -.2; };
const offense = () => { const v = V(); return !!me && (v.car >= 0 ? v.p[v.car].team === me.team : v.off === me.team); };
const kicking = () => { const v = V(); return !!match && v.phase === 'kickset' && v.kick && v.kick.stage < 3 && match.mine?.team === v.kick.team && match.captain; };
const input = new Input($('#view'), {
  canThrow, offense, running: () => !!me && V().phase === 'live' && V().car === me.id,
  // Hold: wherever the circle is. Slingshot: opposite the pull. Buttons: to that receiver, led by the stick.
  throw(c) {
    if (c.num) { const s = keymap[c.n]; if (s) match.command({ t: 'throw', to: V().off * 7 + s, type: lobNext ? 'lob' : c.t >= .2 ? 'bullet' : 'touch', lx: stickNow.mx, lz: stickNow.mz }); lobNext = false; return; }
    const a = aimAt(c); if (!a) return; if (c.sling) match.command({ t: 'throw', sling: 1, ax: a.ax, az: a.az, pow: a.pow, type: lobNext ? 'lob' : 'bullet' }); else match.command({ t: 'throw', x: a.x, z: a.z, hold: Math.min(FULL, c.t) });
  },
  lob() { lobNext = !lobNext; }, charging(on) { if (match && role !== 'gone') match.command({ t: 'charge', on }); },
  aiming: () => !!match && (canThrow() || !!me && me.slot === 0 && V().phase === 'set' && V().off === me.team), look(a) { if (S.view !== 'broadcast') world.dir.turn(a); },
  wantLock: () => !!match && !paused && screen === 'game' && !callUI && !match.replaying && !touch && !['over', 'half'].includes(V().phase), escaped() { if (screen === 'game' && !paused && match) { togglePause(); escAt = performance.now(); } }, away() { if (canThrow()) match.command({ t: 'away' }); },
  click() { const v = V(); return v.phase === 'set' && offense() || v.phase === 'kickset' ? BTN.A : v.phase !== 'live' || me && me.slot === 0 && me.team === v.off && v.live.thrown && !v.live.caught ? -1 : 0; },
  button(b) { // true when the press belongs to the menus or the kick meter rather than a player
    if (!match || paused || screen !== 'game') return true; if (match.replaying) { if (b === BTN.A) match.skip(); return true; } if (role === 'guest' && kicking()) { guestMeter(b); return true; } return false;
  },
  key(e, act) {
    const c = e.code; if (listen) { listen(c); return true; } if (c === 'Escape' || c === 'KeyP' && !act) { if (c === 'Escape' && performance.now() - escAt < 400) return true; if (screen === 'game' && !e.repeat) togglePause(); else if (paused && !e.repeat) togglePause(); else if (back) back(); return true; }
    if (screen === 'game' && !paused) { if (callUI && callUI.key(e)) return true; if (act === 'camera' && !e.repeat) { const k = Object.keys(VIEWS); S.view = k[(k.indexOf(S.view) + 1) % k.length]; save(); applyDir(); toast('Camera: ' + VNAME[S.view]); return true; } if (act === 'replay' && !e.repeat) { if (match.replaying) match.skip(); else if (match.watchAgain?.()) { closeCall(); H.called = -1; } return true; } if (act === 'audible' && !e.repeat && V().phase === 'set') { match.command({ t: 'audible' }); return true; } if (act === 'timeout' && !e.repeat) { match.command({ t: 'timeout' }); return true; } if (/^Arrow/.test(c)) return !!callUI && nav(c); return false; }
    if (/^Arrow/.test(c)) return nav(c); return screen !== 'game' || paused;
  },
  padMenu(hit) {
    if (hit(9)) { if (screen === 'game') togglePause(); return true; } const inMenu = screen !== 'game' || paused || callUI; if (!inMenu) { if (hit(8)) { const k = Object.keys(VIEWS); S.view = k[(k.indexOf(S.view) + 1) % k.length]; save(); applyDir(); toast('Camera: ' + VNAME[S.view]); } return false; }
    if (hit(12)) nav('ArrowUp'); if (hit(13)) nav('ArrowDown'); if (hit(14)) nav('ArrowLeft'); if (hit(15)) nav('ArrowRight'); if (hit(0)) document.activeElement?.click?.(); if (hit(1)) paused ? togglePause() : back?.(); if (callUI) { if (hit(4)) callUI.tab(-1); if (hit(5)) callUI.tab(1); if (hit(3)) callUI.flip(); } return true;
  },
});
let back = null; const applyInput = () => { if (S.bv !== 2) { S.binds = null; S.bv = 2; } input.bind(S.binds || {}); input.style = S.pass; input.sens = { aim: S.aimSens, look: S.lookSens, pad: S.padSens }; input.capture = S.lock; }; applyInput();
// Where a throw in progress would come down, and how big its landing circle is.
function aimAt(c) {
  const v = V(), p = { ...me, r: match.rosters[me.team][me.slot].o }; let t, type, power, ax, az, pow;
  if (c?.sling) {
    const P = world.project(p.x, 0, p.z, sc), len = Math.hypot(c.dx, c.dy); if (len < 10) return null; const px = P.x, py = P.y, k = Math.min(10, py - 4) / len, A = world.ground(px, py), B = world.ground(px - c.dx * k, py - c.dy * k); if (!A || !B) return null;
    const w = pull(B.x - A.x, B.z - A.z, len, clamp(innerHeight * .28, 80, SLING)); if (!w) return null; ({ ax, az, pow } = w); const R = slingRange(pow); t = reachable(p, p.x + ax * R, p.z + az * R); type = lobNext ? 'lob' : 'bullet'; power = Math.min(1, pow);
  } else { const g = world.ground(input.mouse.x, input.mouse.y) || { x: p.x + (.5 - input.mouse.x / innerWidth) * 50 * (world.dir.d || 1), z: p.z + 60 * (world.dir.d || 1) }; t = reachable(p, g.x, g.z); const h = charge(c ? c.t : 0); type = h.type; power = c ? h.power : 0; }
  const q = quality(v.p, p, t, c?.t || 0); return { ...t, ...q, type, power, ax, az, pow, live: !!c };
}
// Arrow keys and D-pad move the focus to the nearest control in that direction.
function nav(code) {
  const all = [...$('#screen').querySelectorAll('button:not(:disabled),input,select')].filter(b => b.offsetParent), cur = all.includes(document.activeElement) ? document.activeElement : null; if (!all.length) return false; if (!cur) { all[0].focus(); return true; } if (cur.type === 'range' && /Left|Right/.test(code)) return false;
  const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2, d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[code]; let b = null, m = 1e9; for (const q of all) { if (q === cur) continue; const r = q.getBoundingClientRect(), x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy, f = x * d[0] + y * d[1], s = Math.abs(x * d[1]) + Math.abs(y * d[0]); if (f < 4) continue; const k = f + s * 2.4; if (k < m) { m = k; b = q; } } b?.focus(); return true;
}
const readInput = dt => { const v = V(), n = input.read(dt, world.dir.d || 1, world.dir.view === 'broadcast', world.dir.yaw); if (match.replaying || paused) return { mx: 0, mz: 0, sp: false, a: 0 }; stickNow = n; if (kicking() && role === 'guest') { return { ...n, a: 0 }; } return n; };

/* ================= kick meter on a guest's own clock ================= */
function guestMeter(b) { const m = meter; if (!m) return; if (m.stage === 0) { if (b === BTN.B && V().kick.type === 'kickoff') m.onside = !m.onside; if (b === BTN.A) { match.command({ t: 'meter', stage: 0, aim: m.aim, onside: m.onside }); m.stage = 1; m.t = 0; } } else if (b === BTN.A && m.stage === 1 && m.t > .12) { m.pow = m.val; m.stage = 3; match.command({ t: 'meter', stage: 1, v: m.pow }); } }
function runMeter(dt) { if (role !== 'guest' || !kicking()) { meter = null; return; } const m = meter ||= { stage: 0, t: 0, aim: 0, val: 0, pow: 0, onside: false }; m.t += dt; if (m.stage === 0) m.aim = kickSwing(m.t, /fg|xp/.test(V().kick.type)); else if (m.stage === 1) { m.val = kickBar(m.t); if (m.t > 5) { m.pow = m.val; m.stage = 3; match.command({ t: 'meter', stage: 1, v: m.pow }); } } }

/* ================= starting and ending ================= */
function setTeams(m) { const k = m.teams.join(); if (k === dressed) return; dressed = k; world.dress(m.teams.map(i => TEAMS[i]), m.rosters); }
function begin(m) { match = m; demo = null; screen = 'game'; paused = false; back = null; setTeams(m); applyDir(); world.dir.cut(); buildHud(); closeCall(); show(); lastSerial = -1; document.activeElement?.blur?.(); endShown = false; world.athletes.forEach(a => a.motion?.reset?.()); }
function startDemo() { match = null; demo = new LocalMatch({ seed: seedNow(), teams: [S.home, S.away], qlen: 300, diff: 1 }, { me: -1, replays: false }); setTeams(demo); applyDir(); world.dir.cut(); $('#hud').hidden = true; closeCall(); }
function quit() { if (net) { net.close(); net = null; } role = ''; lobby = null; clearHash(); startDemo(); menu(); }
const clearHash = () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
const names = () => S.name.trim().slice(0, 14) || 'Player';

/* ================= menus ================= */
const VNAME = { standard: 'Standard', close: 'Close', wide: 'Wide', coach: 'All-22', broadcast: 'Sideline' };
const row = (t, s, f) => el('button.row', { click: () => { sound.ui(); f(); } }, t, el('small', {}, s));
const head = (t, f = menu) => { back = f; return el('div.top', {}, el('h2', {}, t), el('button.btn', { click: () => { sound.ui(1); f(); } }, 'Back')); };
function menu() { screen = 'menu'; back = null; paused = false; show(el('div.full', {}, el('div.menu', {}, el('h1', {}, 'ASTRO', el('span', {}, 'RUSH')), el('nav', { 'aria-label': 'Main menu' }, row('Quick match', 'You against the computer', setup), row('Play a friend', 'Send a link, up to 6 players', online), row('Practice', 'Run any play, no clock', () => begin(new LocalMatch({ seed: seedNow(), teams: [S.home, S.away], qlen: 600, diff: S.diff, practice: true, humans: [{ team: 0, name: names() }] }))), row('How to play', 'Controls and rules', howto), row('Settings', 'Controls, camera, graphics, sound', () => settings(menu))), el('div.sub', {}, el('button.link', { click: credits }, 'Credits'))))); }
const cyc = (i, d, not) => { do i = (i + d + TEAMS.length) % TEAMS.length; while (i === not); return i; };
const QL = [[120, '2 min'], [180, '3 min'], [300, '5 min']], DF = [[0, 'Rookie'], [1, 'Pro'], [2, 'All-Pro']];
function setup() { screen = 'setup'; const draw = () => { save(); show(el('div.full.solid', {}, el('div.page', {}, head('Quick match'), el('div.versus', {}, club(S.home, null, d => { S.home = cyc(S.home, d, S.away); draw(); }), el('b', {}, 'at'), club(S.away, null, d => { S.away = cyc(S.away, d, S.home); draw(); })), el('div.opts', {}, seg('Difficulty', DF, S.diff, v => { S.diff = v; save(); }), seg('Quarter length', QL, S.qlen, v => { S.qlen = v; save(); })), el('div.acts', {}, el('button.btn.go', { click: solo, autofocus: true }, 'Kick off'))))); }; draw(); }
const solo = () => begin(new LocalMatch({ seed: seedNow(), teams: [S.home, S.away], qlen: S.qlen, diff: S.diff, humans: [{ team: 0, name: names() }] }, { replays: S.replays }));
function settings(ret, tab = 'Controls') {
  screen = paused ? 'game' : 'settings'; listen = null; const set = (k, f) => v => { S[k] = v; save(); f?.(v); }, io = k => set(k, applyInput), pct = v => Math.round(v * 100) + '%';
  const body = {
    Controls: () => { S.binds = cleanBinds(S.binds); return [el('div.opts', {},
      seg('Throwing', [['hold', 'Click and hold'], ['sling', 'Slingshot'], ['num', 'Receiver buttons']], S.pass, set('pass', () => { applyInput(); say(); })), seg('Keep the mouse in the game', [[true, 'On'], [false, 'Off']], S.lock, io('lock')),
      slider('Aiming sensitivity', S.aimSens, io('aimSens'), { min: .2, max: 3, step: .05, fmt: pct }), slider('Camera sensitivity', S.lookSens, io('lookSens'), { min: .2, max: 3, step: .05, fmt: pct }), slider('Controller stick sensitivity', S.padSens, io('padSens'), { min: .2, max: 3, step: .05, fmt: pct })), note, 
      el('div.cols', {}, ACTIONS.map(([g, L]) => el('div.binds', {}, el('h3', {}, g), L.map(([a, n]) => [el('span', {}, n), [0, 1].map(i => key(a, i, n))])))), el('div.acts', {}, el('button.btn', { click: () => { S.binds = defaults(); save(); applyInput(); draw(); toast('Keys are back to the originals'); } }, 'Reset keys'))]; },
    Camera: () => el('div.opts', {}, seg('Camera', Object.entries(VNAME), S.view, set('view', () => applyDir())), seg('On defence, stand behind', [['behind', 'My defence'], ['offense', 'Their offence']], S.dview, set('dview', () => applyDir())), slider('Camera sensitivity', S.lookSens, io('lookSens'), { min: .2, max: 3, step: .05, fmt: pct }), seg('Camera shake', [[false, 'On'], [true, 'Off']], S.reduced, set('reduced')), seg('Replays', [[true, 'On'], [false, 'Off']], S.replays, set('replays', v => { if (match) match.replays = v; }))),
    Graphics: () => el('div.opts', {}, seg('Quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], S.quality, set('quality', v => world.quality(v))), seg('Routes on the field', [[true, 'Show'], [false, 'Hide']], S.art, set('art')), seg('Frame rate counter', [[true, 'Show'], [false, 'Hide']], S.fps, set('fps'))),
    Sound: () => el('div.opts', {}, slider('Overall volume', S.master, set('master', v => sound.levels({ master: v }))), slider('Crowd', S.crowd, set('crowd', v => sound.levels({ crowd: v }))), slider('Hits and whistles', S.fx, set('fx', v => sound.levels({ fx: v })))),
  };
  const note = el('p.tip'), say = () => { note.textContent = { hold: 'Point at the spot, hold left click to charge, let go to throw. Quick click: lob. Longer: normal. Full charge: bullet.', sling: 'Hold left click and pull back, like a slingshot. The arrow shows where it goes. Let go to throw. Right click switches between bullet and lob.', num: 'Press 1, 2 or 3 to throw to that receiver. Hold for a bullet.' }[S.pass]; }; say();
  // Click a key, then press the new one. Esc leaves it alone, Delete clears it.
  const key = (a, i, n) => { const b = el('button.kb', { 'aria-label': n + ', key ' + (i + 1) }, label(S.binds[a][i]) || '–'); b.addEventListener('click', () => { if (listen) return; b.classList.add('on'); b.textContent = 'Press a key'; const stop = () => { listen = null; removeEventListener('pointerdown', mouse, true); }, mouse = e => { e.preventDefault(); e.stopPropagation(); listen?.('Mouse' + e.button); };
    listen = c => { if (c !== 'Escape' && c !== 'Delete' && !bindable(c)) { toast('That key cannot be used'); return; } stop(); if (c === 'Delete') S.binds[a][i] = ''; else if (c !== 'Escape') assign(S.binds, a, i, c); save(); applyInput(); setTimeout(() => { draw(); [...document.querySelectorAll('.kb')].find(x => x.getAttribute('aria-label') === n + ', key ' + (i + 1))?.focus({ preventScroll: true }); }, 0); }; setTimeout(() => addEventListener('pointerdown', mouse, true), 0); }); return b; };
  const box = el('div.setbody'), tabs = el('nav.tabs', { 'aria-label': 'Settings' }), draw = () => { const y = $('.full')?.scrollTop || 0; tabs.replaceChildren(...Object.keys(body).map(t => el('button.tab', { 'aria-pressed': String(t === tab), click: () => { tab = t; sound.ui(); draw(); } }, t))); box.replaceChildren(...[body[tab]()].flat()); const f = $('.full'); if (f) f.scrollTop = y; }; draw();
  show(el('div.full.solid', { on: { contextmenu: e => e.preventDefault() } }, el('div.page', {}, head('Settings', () => { listen = null; ret(); }), tabs, box)));
}
const K = (...r) => el('div.keys', {}, r.map(([k, t]) => [el('span', {}, k.split('|').map(x => [el('kbd', {}, x), ' '])), el('span', {}, t)]));
const kb = a => keyOf(input.binds, a);
function howto(ret = menu) { if (typeof ret !== 'function') ret = menu; if (!paused) screen = 'how'; show(el('div.full.solid', {}, el('div.page', {}, head('How to play', ret), el('div.cols', {},
  el('div.seats', {}, el('h3', {}, 'Moving'), K([`${kb('up')}|${kb('left')}|${kb('down')}|${kb('right')}`, 'Run'], [kb('sprint'), 'Sprint. Watch the green bar.'], ['Mouse', 'Turn the camera'], [kb('camera'), 'Change camera'], ['Esc', 'Pause'])),
  el('div.seats', {}, el('h3', {}, 'Passing'), K([kb('a'), 'Snap the ball'], ['Mouse', 'Put the circle where you want the ball'], ['Hold click', 'Charge. A quick click is a lob, a bit longer is a normal pass, a full charge is a bullet.'], ['Let go', 'Throw'], ['Right click', 'Cancel the throw'], [kb('away'), 'Throw it away'], [kb('audible'), 'Change the play before the snap']), el('p', {}, 'The ball lands inside the circle. Set your feet and stay away from pressure to keep it small. Aim ahead of a moving receiver. You can pick the slingshot or receiver buttons instead in Settings.')),
  el('div.seats', {}, el('h3', {}, 'With the ball'), K([kb('j'), 'Juke'], [kb('b'), 'Spin'], [kb('c'), 'Stiff-arm: turns to the closest tackler and shoves him away'], [kb('q'), 'Truck: lower your shoulder and run them over'], [kb('a'), 'Hurdle'], [kb('d'), 'Dive for the extra yard'])),
  el('div.seats', {}, el('h3', {}, 'Defence'), K([kb('q'), 'Switch to the closest defender'], [`${kb('j')}|${kb('b')}`, 'Tackle. Break free of a block. You need this or a dive to sack the quarterback.'], [kb('d'), 'Dive tackle, or dive at a pass'], [kb('a'), 'Jump. Pick it off if you beat them to the spot.'])),
  el('div.seats', {}, el('h3', {}, 'Kicking'), el('p', {}, 'An arrow swings left and right. Press ' + kb('a') + ' to stop it: that is where the ball goes. Press again to stop the power bar. A full bar on a kickoff lands around the 10 and bounces towards the goal line. The gold mark on field goals shows the power you need. Press ' + kb('b') + ' before a kickoff to try an onside kick.')),
  el('div.seats', {}, el('h3', {}, 'The rules'), el('p', {}, 'Seven a side. Four downs to gain ten yards. Touchdowns are 6, the extra point is 1, going for two is 2, field goals are 3 and a safety is 2. A tie goes to overtime.'), el('p', {}, 'Controllers and touch screens work too.')))))); }
function credits() { screen = 'credits'; show(el('div.full.solid', {}, el('div.page', {}, head('Credits'), el('div.cols', {}, el('div.seats', {}, el('p', {}, 'Player body made with MakeHuman, released under CC0.'), el('p', {}, 'Player movement uses motion capture from mocap.cs.cmu.edu, created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.'), el('p', {}, 'Crowd recordings: Quistard (CC BY 3.0) and Nox_Sound (CC0). The full list is in ', el('a', { href: 'audio/CREDITS.txt', target: '_blank', style: 'color:var(--lime)' }, 'the audio credits'), '.'), el('p', {}, 'Built with three.js, PeerJS and the Barlow typeface.'), el('p', {}, 'All teams and players are made up.')))))); }

/* ================= online ================= */
const nameField = () => el('label.field', {}, el('span', {}, 'Your name'), el('input', { type: 'text', maxlength: 14, value: S.name, autocomplete: 'nickname', placeholder: 'Player', on: { input: e => { S.name = e.target.value; save(); } } }));
function online(code = '') {
  if (typeof code !== 'string') code = ''; screen = 'online'; const err = el('p.err', { role: 'alert' }); let ci; const busy = (b, on, t) => { b.disabled = on; b.textContent = t; };
  const hostB = el('button.btn.go', { click: async () => { busy(hostB, true, 'Opening room…'); err.textContent = ''; try { await openRoom(); } catch (e) { err.textContent = e.message; busy(hostB, false, 'Create a room'); } } }, 'Create a room');
  const go = async () => { const c = ci.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length !== 5) { err.textContent = 'Room codes have 5 letters or numbers.'; ci.focus(); return; } busy(joinB, true, 'Joining…'); err.textContent = ''; try { await joinRoom(c); } catch (e) { err.textContent = e.message; busy(joinB, false, 'Join'); } }; const joinB = el(code ? 'button.btn.go' : 'button.btn', { click: go }, 'Join');
  show(el('div.full.solid', {}, el('div.page', {}, head('Play a friend', () => { net?.close(); net = null; clearHash(); menu(); }), el('div.cols', {}, el('div.seats', { style: 'gap:16px' }, nameField(), err), el('div.seats', { style: 'gap:16px' }, el('h3', {}, 'Join a room'), el('label.field', {}, el('span', {}, 'Room code'), ci = el('input', { type: 'text', maxlength: 7, value: code, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', on: { keydown: e => { if (e.key === 'Enter') go(); } } })), joinB), code ? null : el('div.seats', { style: 'gap:16px' }, el('h3', {}, 'Start a room'), el('p', {}, 'You get a link to send. Play against each other, or team up against the computer.'), hostB))))); if (code) joinB.focus();
}
const token = (() => { try { let t = sessionStorage.getItem('ar-id'); if (!t) sessionStorage.setItem('ar-id', t = Math.random().toString(36).slice(2)); return t; } catch { return Math.random().toString(36).slice(2); } })();
const clean = s => String(s || 'Player').replace(/[^\p{L}\p{N} _.'-]/gu, '').slice(0, 14).trim() || 'Player';
async function openRoom() {
  const h = new Host({
    fast: (l, d) => { if (match && l.ci !== undefined) match.fast(l.ci, d); },
    data: (l, m) => {
      if (m.k === 'hello') { if (l.seat) return; l.token = String(m.id || ''); const s = lobby.seats.find(s => s.token === l.token && s.gone); if (s) { s.gone = false; l.seat = s; if (match) { l.ci = lobby.seats.indexOf(s); match.gone(l.ci, false); l.send({ k: 'start', o: match.o, you: l.ci }); match.publish(true); toast(s.name + ' is back'); } } else if (match) { l.send({ k: 'busy' }); return; } else { const n = lobby.seats.filter(q => q.team === 1).length < lobby.seats.filter(q => q.team === 0).length ? 1 : 0; l.seat = { name: clean(m.name), team: n, token: l.token }; lobby.seats.push(l.seat); toast(l.seat.name + ' joined'); } if (!match) pushLobby(); }
      else if (!l.seat) return; else if (m.k === 'side' && !match) { l.seat.team = l.seat.team ? 0 : 1; pushLobby(); } else if (m.k === 'club' && !match) { const t = l.seat.team; lobby.teams[t] = cyc(lobby.teams[t], m.d > 0 ? 1 : -1, lobby.teams[1 - t]); pushLobby(); } else if (m.k === 'cmd' && match && m.m && typeof m.m === 'object') match.g.command(l.ci, m.m); else if (m.k === 'skip') match?.skip();
    },
    leave: l => { if (!lobby || !l.seat) return; if (match) { l.seat.gone = true; match.gone(l.ci, true); toast(l.seat.name + ' left. The computer takes over.'); } else { lobby.seats = lobby.seats.filter(s => s !== l.seat); pushLobby(); } },
  });
  net = h; try { await h.open(); } catch (e) { net = null; throw e; } role = 'host'; lobby = { code: h.code, seats: [{ name: clean(S.name), team: 0, host: true }], teams: [S.home, S.away], diff: S.diff, qlen: S.qlen }; drawLobby();
}
function pushLobby() { net.send({ k: 'lobby', code: lobby.code, teams: lobby.teams, diff: lobby.diff, qlen: lobby.qlen }); for (const l of net.links) if (l.seat) l.send({ k: 'seats', seats: lobby.seats.map(s => ({ name: s.name, team: s.team, you: s === l.seat, host: !!s.host })) }); if (!match) drawLobby(); }
function hostStart() { const seats = lobby.seats = lobby.seats.filter(s => !s.gone), o = { seed: seedNow(), teams: [...lobby.teams], qlen: lobby.qlen, diff: lobby.diff, humans: seats.map(s => ({ team: s.team, name: s.name })) }; for (const l of net.links) if (l.seat) { l.ci = seats.indexOf(l.seat); l.send({ k: 'start', o, you: l.ci }); } begin(new LocalMatch(o, { net, replays: S.replays, me: 0 })); }
async function joinRoom(code, again) {
  const g = new Guest({
    fast: d => { if (match && role === 'guest') match.fast(d); },
    data: m => { if (m.k === 'full') { toast('That room is full.'); quit(); } else if (m.k === 'busy') { toast('That match has already started.'); quit(); } else if (m.k === 'lobby') { if (match) { startDemo(); } lobby = { ...lobby, ...m }; screen = 'lobby'; drawLobby(); } else if (m.k === 'seats') { lobby = { ...lobby, seats: m.seats }; if (!match) drawLobby(); } else if (m.k === 'start') { setTimeout(() => {}, 0); begin(new RemoteMatch(m.o, m.you, g)); } else match?.data?.(m); },
    close: async () => { if (net !== g) return; if (match) { toast('Connection lost. Reconnecting…', 9000); for (let i = 0; i < 4 && net === g; i++) { await new Promise(r => setTimeout(r, 1200 + i * 1500)); try { await joinRoom(code, true); toast('Back in the match'); return; } catch { /* try again */ } } } if (net === g) { quit(); toast('The room has closed.', 5000); } },
  });
  const old = net; await g.join(code); if (again && net !== old) { g.close(); return; } net = g; role = 'guest'; if (!again) lobby = { code, seats: [], teams: [0, 1], diff: 1, qlen: 180 }; g.send({ k: 'hello', name: clean(S.name), id: token }); if (!again) drawLobby();
}
function drawLobby() {
  screen = 'lobby'; const L = lobby, host = role === 'host', mine = L.seats.find(s => host ? s.host : s.you), link = location.origin + location.pathname + '#' + L.code, share = { text: link };
  const side = t => { const c = club(L.teams[t], L.seats.filter(s => s.team === t).map(s => s.name).join(', ') || 'Computer', mine && (host || mine.team === t) ? d => { if (host) { L.teams[t] = cyc(L.teams[t], d, L.teams[1 - t]); pushLobby(); } else net.send({ k: 'club', d }); } : null); return c; };
  const focus = document.activeElement?.textContent; back = () => quit();
  show(el('div.full.solid', {}, el('div.page', {}, head('Match room', quit), el('div.cols', {}, el('div', {}, el('p', { style: 'color:var(--dim)' }, 'Room code'), el('div.code', {}, L.code)), el('div.seats', { style: 'gap:12px;align-content:end' }, el('p', {}, host ? 'Send this link. They click it and they are in.' : 'You are in. The host starts the match.'), el('div.acts', {}, el('button.btn', { click: async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(link); b.textContent = 'Copied'; } catch { prompt('Copy this link', link); } } }, 'Copy link'), navigator.share && touch ? el('button.btn', { click: () => navigator.share({ url: link, title: 'Astro Rush' }).catch(() => {}) }, 'Share') : null))),
    el('div.versus', {}, side(0), el('b', {}, 'at'), side(1)), host ? el('div.opts', {}, seg('Computer players', DF, L.diff, v => { L.diff = v; pushLobby(); }), seg('Quarter length', QL, L.qlen, v => { L.qlen = v; pushLobby(); })) : el('p', { style: 'color:var(--dim)' }, `${QL.find(q => q[0] === L.qlen)?.[1]} quarters, ${DF[L.diff][1]} computer players`),
    el('div.acts', {}, host ? el('button.btn.go', { click: hostStart }, L.seats.length > 1 ? 'Start match' : 'Start alone') : null, el('button.btn', { click: () => { if (host) { mine.team = mine.team ? 0 : 1; pushLobby(); } else net.send({ k: 'side' }); } }, 'Switch sides')))));
  if (focus) [...$('#screen').querySelectorAll('button')].find(b => b.textContent === focus)?.focus({ preventScroll: true });
}

/* ================= pause and result ================= */
function togglePause() {
  if (!match) return; paused = !paused; input.k = {}; if (!paused) { if (H) H.called = -1; show(); if (endShown) result(); return; } closeCall(); const solo = role === ''; const b = (t, f) => el('button.row', { click: () => { sound.ui(); f(); } }, t);
  show(el('div.pause', {}, el('div.box', {}, el('h2', {}, solo ? 'Paused' : 'Menu'), solo ? null : el('p', { style: 'color:var(--dim);margin-bottom:8px' }, 'The match keeps going for everyone.'), b('Resume', togglePause), match.o?.practice ? b('Reset the ball', () => { match.command({ t: 'reset' }); togglePause(); }) : null, b('Settings', () => settings(reopen)), b('How to play', () => howto(reopen)), role === 'host' ? b('End match, back to room', backToRoom) : null, b(solo ? 'Quit to menu' : 'Leave room', quit))));
}
const reopen = () => { paused = false; togglePause(); };
function backToRoom() { match = null; startDemo(); paused = false; lobby.seats = lobby.seats.filter(s => !s.gone); pushLobby(); }
let endShown = false; // one press of Escape both frees the mouse and arrives as a key: count it once
var escAt = -1e9;
function result() { const v = V(); if (!v.stats) return; endShown = true; closeCall(); const [a, b] = match.teams.map(i => TEAMS[i]); const w = v.score[0] === v.score[1] ? 'Tie game' : TEAMS[match.teams[v.score[0] > v.score[1] ? 0 : 1]].city + ' win'; show(el('div.full.solid', {}, el('div.page', {}, el('h2', {}, w), el('div.final', {}, el('div', {}, el('small', {}, a.name), String(v.score[0])), el('div', {}, el('small', {}, b.name), String(v.score[1]))), el('div.acts', {}, role === '' ? [el('button.btn.go', { click: solo }, 'Play again'), el('button.btn', { click: setup0 }, 'Change teams')] : role === 'host' ? el('button.btn.go', { click: backToRoom }, 'Back to the room') : el('p', {}, 'Waiting for the host…'), el('button.btn', { click: quit }, role ? 'Leave' : 'Main menu')), boxScore(v, match.rosters, match.teams)))); }
const setup0 = () => { startDemo(); setup(); };

/* ================= play calling ================= */
function closeCall() { if (callUI) { callUI = null; if (!paused) show(); } document.body.classList.remove('calling'); }
function openCall() {
  const v = V(), off = match.team === v.off, B = books(v, off), tabs = Object.keys(B); let tab = 0, flip = 1, sent = false; const pc = el('span.pc.num', {}, ''), tip = el('p.tip', {}), cards = el('div.cards'), th = el('span', { style: 'display:contents' }); const L = () => B[tabs[tab]];
  const pick = i => { const p = L()[i]; if (!p || sent) return; sent = true; sound.ui(1); match.command({ t: 'call', id: p.id, flip }); callUI = { sent: true, key: () => false, tab() {}, flip() {}, pc: null }; document.body.classList.remove('calling'); show(el('div.wait', {}, p.name + ' called')); };
  const draw = f => { th.replaceChildren(...tabs.map((t, i) => el('button.tab', { 'aria-pressed': String(i === tab), click: () => { tab = i; draw(true); } }, t))); cards.style.setProperty('--n', Math.max(5, Math.min(6, L().length))); cards.replaceChildren(...L().map((p, i) => { const c = el(p.a ? 'button.card.def' : 'button.card', { click: () => pick(i), 'aria-label': p.name + '. ' + p.tip }); c.innerHTML = card(p, p.special ? 1 : flip); c.append(el('span', {}, p.name, el('i', {}, String(i + 1)))); const say = () => tip.textContent = p.tip; c.addEventListener('pointerenter', say); c.addEventListener('focus', say); return c; })); tip.textContent = L()[0].tip; if (f !== false) cards.firstChild?.focus({ preventScroll: true }); };
  const flipIt = () => { flip = -flip; draw(true); }, turnTab = d => { tab = (tab + d + tabs.length) % tabs.length; draw(true); };
  callUI = { pc, tab: turnTab, flip: flipIt, key(e) { if (e.repeat && !/Arrow/.test(e.code)) return false; const n = +e.code.replace('Digit', ''); if (n >= 1 && n <= 9) { pick(n - 1); return true; } if (e.code === 'KeyQ') { turnTab(-1); return true; } if (e.code === 'KeyE') { turnTab(1); return true; } if (e.code === 'KeyF') { flipIt(); return true; } if (e.code === 'Space') { const i = [...cards.children].indexOf(document.activeElement); pick(Math.max(0, i)); return true; } return false; } };
  document.body.classList.add('calling'); show(el('section.call', { 'aria-label': 'Choose a play' }, el('header', {}, el('h3', {}, v.conv ? (off ? 'Extra point or go for two' : 'Stop the try') : off ? 'Your ball' : 'Defence'), th, el('span.r', {}, off ? el('button.tab', { click: flipIt }, touch ? 'Flip' : 'Flip (F)') : null, pc)), cards, tip)); draw();
}

/* ================= heads-up display ================= */
let H = null;
function buildHud() {
  const [a, b] = match.teams.map(i => TEAMS[i]), hud = $('#hud'); hud.hidden = false; H = { cache: {} }; const t = (T, k) => H['t' + k] = el('div.t', { style: teamVars(T) }, el('span', {}, T.city.toUpperCase()), H['to' + k] = el('div.to', {}, el('i'), el('i')), H['s' + k] = el('b.num', {}, '0'));
  H.bug = el('div.bug', { role: 'group', 'aria-label': 'Scoreboard' }, t(a, 0), t(b, 1), H.ck = el('div.ck'), H.dn = el('div.dn'), H.pl = el('div.pl')); H.ic = [1, 2, 3].map(s => { const i = el('i'), e = el('div.ic', { hidden: true, style: `--c:${slotColor(s)}`, on: { pointerdown: () => { const n = +Object.keys(keymap).find(n => keymap[n] === s); if (n) input.begin({ n, tp: true }); }, pointerup: () => input.end(), pointercancel: () => input.end() } }, el('span'), i); return { e, n: e.firstChild, i, o: {} }; });
  H.tags = Array.from({ length: 5 }, () => el('div.tag', { hidden: true })); H.arrow = el('div.arrow', { hidden: true }); H.big = el('div.big', { 'aria-live': 'polite' }); H.res = el('div.res', { hidden: true }); H.me = el('div.me', {}, H.mn = el('b'), el('div', {}, H.st = el('i'))); H.hint = el('div.hint'); H.rep = el('div.rep', { hidden: true }, el('b', {}, 'REPLAY'), el('span', {}, touch ? 'Tap the big button to skip' : kb('a') + ' to skip')); H.dbg = el('div.dbg', { hidden: true }); H.ret = el('div.ret', { hidden: true }, H.rb = el('b'), H.rs = el('span')); H.slow = el('div.slow');
  H.kick = el('div.kick', { hidden: true }, H.kt = el('div'), H.meter = el('div.meter', {}, H.mf = el('div.fill'), el('div.hit'), H.mneed = el('div.need'), H.mc = el('div.cur')), H.ks = el('div'));
  hud.replaceChildren(H.slow, H.ret, touch ? touchPad() : '', H.arrow, ...H.tags, ...H.ic.map(i => i.e), H.big, H.res, H.me, H.hint, H.kick, H.rep, H.bug, H.dbg);
}
const put = (k, v, f) => { if (H.cache[k] !== v) { H.cache[k] = v; f(v); } }, text = (n, k, v) => put(k, v, () => { n.textContent = v; }), vis = (n, k, v) => put(k, !!v, () => { n.hidden = !v; });
function touchPad() {
  const nub = el('i', { hidden: true }), kn = el('b', { hidden: true }); let id = null, ox = 0, oy = 0; const mv = e => { if (e.pointerId !== id) return; let x = (e.clientX - ox) / 50, y = (e.clientY - oy) / 50; const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; } input.stick.x = n < .15 ? 0 : x; input.stick.y = n < .15 ? 0 : y; input.tSprint = n > 1.25 || input.tLock; kn.style.left = ox + x * 50 + 'px'; kn.style.top = oy - zone.getBoundingClientRect().top + y * 50 + 'px'; }, up = e => { if (e.pointerId !== id) return; id = null; input.stick.x = input.stick.y = 0; input.tSprint = false; nub.hidden = kn.hidden = true; };
  const zone = el('div.stick', { on: { pointerdown: e => { if (id !== null) return; id = e.pointerId; zone.setPointerCapture(id); ox = e.clientX; oy = e.clientY; const t = zone.getBoundingClientRect().top; nub.style.left = kn.style.left = ox + 'px'; nub.style.top = kn.style.top = oy - t + 'px'; nub.hidden = kn.hidden = false; }, pointermove: mv, pointerup: up, pointercancel: up } }, nub, kn);
  const b = (l, m, c = '') => { const e = el('button' + c, { on: { pointerdown: ev => { ev.preventDefault(); input.press(H.tb === 'run' && m === BTN.A ? BTN.J : H.tb === 'pass' && m === BTN.D ? 0 : m); if (H.tb === 'pass' && m === BTN.D && canThrow()) match.command({ t: 'away' }); } } }, l); return e; }; H.tbtn = [b('', BTN.A, '.main'), b('', BTN.B), b('', BTN.C), b('', BTN.D), b('', BTN.H), b('', BTN.Q)]; return el('div.touch', {}, zone, el('div.pads', {}, H.tbtn), el('button.pz', { 'aria-label': 'Menu', click: togglePause }, 'II'));
}
const LBL = { set: ['Snap', '', '', '', '', ''], dset: ['', '', '', '', '', 'Switch'], pass: ['', '', 'Lob', 'Away', '', ''], run: ['Juke', 'Spin', 'Stiff', 'Dive', 'Hurdle', 'Truck'], after: ['', '', '', '', '', ''], wait: ['', '', '', '', '', ''], def: ['Jump', 'Tackle', '', 'Dive', '', 'Switch'], kick: ['Kick', '', '', '', '', ''], block: ['Jump', '', '', 'Dive', '', 'Switch'] };
const hints = mode => { const k = kb, H = { set: [[k('a'), 'Snap'], [k('audible'), 'Change play']], dset: [[k('q'), 'Switch player'], [[k('up'), k('left'), k('down'), k('right')].join(' '), 'Move']], pass: S.pass === 'hold' ? [['Hold click', 'Charge, let go to throw'], [k('b'), 'Spin'], [k('away'), 'Away']] : S.pass === 'sling' ? [['Pull back', 'Let go to throw'], ['Right click', 'Lob'], [k('away'), 'Away']] : [[['r1', 'r2', 'r3'].map(k).join(' '), 'Throw (hold: bullet)'], [k('lob'), 'Lob'], [k('away'), 'Away']], run: [[k('sprint'), 'Sprint'], [k('j'), 'Juke'], [k('d'), 'Dive'], [k('a'), 'Hurdle'], [k('c'), 'Stiff-arm'], [k('b'), 'Spin'], [k('q'), 'Truck']], def: [[k('d'), 'Dive tackle'], [k('j'), 'Tackle'], [k('a'), 'Jump for the ball'], [k('q'), 'Switch player']], block: [[k('q'), 'Switch player'], [k('a'), 'Jump'], [k('d'), 'Dive']] }; return H[mode] || []; };
const EXTRA = m => m === 'after' ? [[kb('replay'), 'Watch replay'], [kb('timeout'), 'Timeout'], [kb('camera'), 'Camera'], ['Esc', 'Pause']] : m === 'set' || m === 'dset' ? [[kb('camera'), 'Camera'], ['Esc', 'Pause']] : [];
const sc = { x: 0, y: 0, on: false };
function hud(dt) {
  const v = V(), rep = match.replaying, live = v.phase === 'live'; if (v.serial !== lastSerial) { lastSerial = v.serial; keymap = {}; H.setFor = -1; }
  text(H.s0, 's0', v.score[0]); text(H.s1, 's1', v.score[1]); for (const k of [0, 1]) { put('pos' + k, v.off === k, x => H['t' + k].classList.toggle('pos', x)); put('to' + k, v.to[k], n => [...H['to' + k].children].forEach((i, j) => i.classList.toggle('u', j >= n))); }
  text(H.ck, 'ck', v.practice ? 'Practice' : v.phase === 'half' ? 'Half' : v.phase === 'over' ? 'Final' : `${v.q > 4 ? 'OT' : 'Q' + v.q} ${clockStr(v.clock)}`); const to = Math.abs(v.first - v.los); text(H.dn, 'dn', v.conv ? 'Try' : v.phase === 'kickset' || v.live.kind === 'kick' && (live || v.phase === 'dead') ? 'Kick' : ['coin', 'half', 'over'].includes(v.phase) ? '' : `${ord(v.down)} & ${Math.abs(v.first) >= 49.9 ? 'Goal' : to < .7 ? 'Inches' : Math.max(1, Math.round(to))}`); const pc = v.phase === 'call' || v.phase === 'set' ? Math.ceil(v.pt) : ''; text(H.pl, 'pl', pc === '' ? '' : pc); put('low', pc !== '' && pc <= 5, x => H.pl.classList.toggle('low', x)); vis(H.pl, 'plv', pc !== '');
  if (callUI?.pc) { text(callUI.pc, 'cpc' + v.serial, pc); callUI.pc.classList.toggle('low', pc <= 5); }
  // receivers keep the same number for the whole play, counted left to right as you see them
  if ((v.phase === 'set' || live) && H.setFor !== v.serial && v.live.kind !== 'kick' && v.rt) { H.setFor = v.serial; const d = world.dir.view === 'broadcast' ? 0 : world.dir.d || 1; [1, 2, 3].sort((a, b) => d ? (v.rt[b].h[0] - v.rt[a].h[0]) * d : v.rt[b].h[0] - v.rt[a].h[0]).forEach((s, i) => keymap[i + 1] = s); }
  const passing = !!me && me.team === v.off && !byId[v.play]?.run && v.live.kind !== 'kick' && !rep && (v.phase === 'set' || canThrow()) && (S.pass === 'num' || input.device === 'pad'); H.ic.forEach((I, j) => { const s = j + 1, p = v.p[v.off * 7 + s], n = Object.keys(keymap).find(n => keymap[n] === s); let on = passing && !!n; if (on) { world.project(p.x, 2.55, p.z, sc); let x = sc.x, y = sc.y; x = clamp(x, 30, world.vp.w - 30); y = clamp(y, 40, world.vp.h - 120); I.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; text(I.n, 'n' + s, input.device === 'pad' ? { 1: 'X', 2: 'Y', 3: 'B' }[n] : n); let near = 99; if (live) for (const q of v.p) if (q.team !== p.team) near = Math.min(near, hyp(q.x - p.x, q.z - p.z)); put('op' + s, live && near > 2.6, x => I.e.classList.toggle('open', x)); const c = input.chg; put('k' + s, c && +c.n === +n ? Math.round(clamp(c.t / .2, 0, 1) * 10) * 10 : 0, k => I.i.style.setProperty('--k', k + '%')); } vis(I.e, 'ic' + s, on); });
  // the aiming reticle: a charge ring round the pointer, and what will happen if you let go now
  const A = shot, showR = !rep && !paused && (A && !(input.chg?.sling) || !match.replaying && !touch && S.pass === 'hold' && v.phase === 'set' && input.h.aiming()); vis(H.ret, 'rv', showR); put('cur', !!showR && !input.locked, x => $('#view').style.cursor = x ? 'none' : '');
  if (showR) { H.ret.style.transform = `translate(${input.mouse.x.toFixed(1)}px,${input.mouse.y.toFixed(1)}px)`; put('rp', A ? Math.round(A.power * 50) : 0, k => H.ret.style.setProperty('--k', k * 2 + '%')); text(H.rb, 'rb', A?.live ? { lob: 'LOB', touch: 'NORMAL', bullet: 'BULLET' }[A.type] : ''); put('rt', A?.live ? A.type : '', t => { H.ret.dataset.type = t; }); text(H.rs, 'rs', A ? A.pressure > .6 ? 'Heavy pressure' : A.pressure > .25 ? 'Pressure' : A.movement > .5 ? 'On the run' : A.live ? A.accuracy + '% accuracy' : '' : ''); }
  put('slo', v.slow < .9, x => H.slow.classList.toggle('on', x));
  // names over friends, arrow over you
  const inPlay = ['set', 'live', 'kickset'].includes(v.phase) && !rep; H.tags.forEach((t, i) => { const c = v.ctl.filter((c, j) => j !== match.me && !c.gone)[i], p = c && v.p[c.pid]; if (p && inPlay) { world.project(p.x, 2.5, p.z, sc); t.style.transform = `translate(-50%,-50%) translate(${sc.x.toFixed(1)}px,${sc.y.toFixed(1)}px)`; text(t, 'tg' + i, c.name); } vis(t, 'tv' + i, p && inPlay && sc.on); });
  const arrow = me && inPlay && v.phase !== 'kickset'; if (arrow) { world.project(me.x, 2.35 + me.y, me.z, sc); H.arrow.style.transform = `translate(${sc.x.toFixed(1)}px,${(sc.y - 18).toFixed(1)}px)`; } vis(H.arrow, 'ar', arrow && sc.on && !(passing && me.slot === 0 && live));
  vis(H.me, 'mev', me && inPlay && !kicking()); if (me) { const R = match.rosters[me.team][me.slot], pos = me.team === v.off ? R.posO : R.posD; text(H.mn, 'mn', `${pos} ${R.name} #${R.num}`); put('st', Math.round(me.st), x => H.st.style.transform = `scaleX(${x / 100})`); }
  const mode = me && !rep && (v.phase === 'dead' || v.phase === 'call') ? 'after' : !me || !inPlay || live && v.live.kind === 'kick' && /fg|xp/.test(v.live.type) ? 'wait' : kicking() ? 'kick' : v.phase === 'kickset' ? 'wait' : v.phase === 'set' ? me.team === v.off ? (match.captain ? 'set' : 'wait') : 'dset' : canThrow() ? 'pass' : v.car === me.id ? 'run' : offense() ? 'block' : 'def'; put('hint', mode + input.device + S.pass, () => { H.hint.replaceChildren(...(input.device === 'pad' ? [] : [...hints(mode), ...EXTRA(mode)]).map(([k, t]) => el('span', {}, el('kbd', {}, k), t))); }); if (H.tbtn) { H.tb = mode; put('tb', mode, m => H.tbtn.forEach((b, i) => { b.textContent = LBL[m][i]; b.style.visibility = LBL[m][i] ? '' : 'hidden'; })); } put('lob', lobNext && mode === 'pass', x => { H.tbtn?.[2].classList.toggle('on', x); if (x) toast('Next throw: lob', 1200); });
  // big calls and the line that explains the play
  if (v.noteId !== H.note) { H.note = v.noteId; if (v.note && !/^(TACKLE|INCOMPLETE|WHISTLE|GOOD)$/.test(v.note)) { H.big.textContent = v.note; H.big.style.fontSize = v.note.length > 14 ? 'clamp(34px,6.4vw,84px)' : ''; H.big.classList.remove('on'); void H.big.offsetWidth; H.big.classList.add('on'); H.bigT = /TOUCH|INTER|OVERT/.test(v.note) ? 2.6 : 1.5; } } H.bigT = (H.bigT || 0) - dt; put('bigv', H.bigT > 0 && !rep, x => { H.big.style.visibility = x ? '' : 'hidden'; });
  const line = v.phase === 'dead' && !rep ? (v.result && v.result.toUpperCase() !== v.note ? v.result : '') : v.phase === 'coin' ? `${TEAMS[match.teams[v.recv]].name} win the toss and will receive` : v.phase === 'half' ? `Halftime: ${TEAMS[match.teams[0]].name} ${v.score[0]}, ${TEAMS[match.teams[1]].name} ${v.score[1]}` : ''; text(H.res, 'res', line); vis(H.res, 'resv', line); vis(H.rep, 'rep', rep);
  // kick meter
  const k = v.kick, show1 = v.phase === 'kickset' && k && !rep; vis(H.kick, 'kv', show1); if (show1) { const mine = kicking() || match.mine?.team === k.team && match.captain, m = role === 'guest' && mine && meter ? meter : k, goal = k.type === 'fg' || k.type === 'xp'; text(H.kt, 'kt', goal ? `${k.type === 'xp' ? 'Extra point' : 'Field goal'}, ${Math.round(k.dist)} yards` : k.type === 'punt' ? 'Punt' : m.onside ? 'Onside kick' : 'Kickoff'); const x = z => z * 100; H.mc.style.left = x(clamp(m.stage === 0 ? 0 : m.val, 0, 1)) + '%'; H.mf.style.transform = `scaleX(${m.stage === 1 ? clamp(m.val, 0, 1) : m.pow})`; const need = goal ? clamp((k.dist * k.dist / (k.dist - 3.9) - 34) / 39, 0, 1) : -1; vis(H.mneed, 'nd', need > 0); put('ndx', need, n => { H.mneed.style.left = x(n) + '%'; }); vis(H.meter, 'mtv', mine); text(H.ks, 'ks', !mine ? 'Get ready' : touch ? ['Press Kick to stop the arrow', 'Press again for power', '', ''][m.stage] : [`${kb('a')} to stop the arrow.` + (k.type === 'kickoff' ? ` ${kb('b')} for onside.` : ''), kb('a') + (goal ? ' to set the power. Get past the mark.' : ' to set the power'), '', ''][m.stage]); }
  vis(H.dbg, 'dbg', S.fps || net); if (S.fps || net) { H.dt = (H.dt || 0) + dt; if (H.dt > .5) { H.dt = 0; H.dbg.textContent = [S.fps ? Math.round(1000 / world.frameAvg) + ' fps' : '', net ? ping() : ''].filter(Boolean).join('\n'); H.dbg.style.whiteSpace = 'pre'; } }
}
const ping = () => { const r = role === 'guest' ? net.link?.rtt : Math.max(0, ...net.links.map(l => l.rtt)); return r ? Math.round(r) + ' ms ping' : ''; };

/* ================= stadium scoreboard ================= */
function jumbo() { const v = V(), [a, b] = M().teams.map(i => TEAMS[i]); world.stadium.board([v.score, v.q, Math.ceil(v.clock), v.noteId, M().teams].join(), (x, w, h) => { x.fillStyle = '#04090c'; x.fillRect(0, 0, w, h); [[a, 0], [b, w / 2]].forEach(([t, l], i) => { x.fillStyle = t.main; x.fillRect(l + 12, 12, w / 2 - 24, 250); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(l + 12, 12, w / 2 - 24, 70); x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = '900 58px BC'; x.fillText(t.name.toUpperCase(), l + w / 4, 67); x.font = '900 190px BC'; x.fillText(v.score[i], l + w / 4, 246); }); x.fillStyle = '#d6ff4a'; x.font = '900 84px BC'; x.fillText(v.phase === 'over' ? 'FINAL' : `${v.q > 4 ? 'OT' : 'Q' + v.q}   ${clockStr(v.clock)}`, w / 2, 352); }); }

/* ================= loop ================= */
let last = 0; world.frameAvg = 16;
function frame(now, hidden) {
  const dt = Math.min(.25, Math.max(0, (now - last) / 1000)); last = now; if (!hidden) { world.adapt(dt * 1000); world.frameAvg += (dt * 1000 - world.frameAvg) * .06; }
  if (!(match || demo)) { input.release(); return; } if (paused) input.sync(); if (paused && role === '') { input.padButtons(); return; }
  const m = M(), k = m.update(dt, match ? readInput : idle), v = m.view; if (m === M()) { const ev = m.take(); me = match ? m.player : null; shot = match && !hidden && canThrow() && (input.chg ? !input.chg.num : S.pass === 'hold') ? aimAt(input.chg) : null; if (match) { runMeter(dt); input.sync(); } for (const e of ev) { if (!m.replaying) world.event(e, v); if (match) sound.event(e); if (match && e.t === 'half') lobNext = false; } if (hidden) { return; }
    world.update(v, v.replay ? null : me, dt * k, { art: match && S.art && me && me.team === v.off, reduced: S.reduced, aim: shot, kick: match && !v.replay && v.kick && v.kick.stage < 3 && match.mine?.team === v.kick.team ? (kicking() && meter || v.kick) : null }); jumbo(); sound.update(dt); if (match && H) { hud(dt); if (!paused) { const want = v.phase === 'call' && match.captain && !m.replaying && !v.called[match.team] && !(v.conv && match.team !== v.off && !v.conv.two && false); if (want && !callUI) { if (H.called !== v.serial) { H.called = v.serial; openCall(); } } else if (callUI && v.phase !== 'call') closeCall(); if (v.phase === 'over' && v.stats && !m.replaying && !endShown) { overT += dt; if (overT > 3.2) result(); } else if (v.phase !== 'over') overT = 0; } } else if (demo && v.phase === 'over') startDemo(); world.render(); }
}
let overT = 0; const idle = () => ({ mx: 0, mz: 0, sp: false, a: 0 });
const raf = t => { requestAnimationFrame(raf); frame(t, false); };
// A hosted match must keep running for friends when this tab is in the background.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }))); ticker.onmessage = () => { if (document.hidden && role) frame(performance.now(), true); };
const fit = () => { world.resize(innerWidth, innerHeight); if (paused) world.render(); }; addEventListener('resize', fit);
addEventListener('beforeunload', e => { if (role && match) e.preventDefault(); }); addEventListener('hashchange', () => { const c = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{5}$/.test(c) && !match) online(c); });
$('#view').addEventListener('webglcontextlost', e => { e.preventDefault(); toast('Graphics paused. Reloading…'); setTimeout(() => location.reload(), 1500); });

(async () => {
  try { await Promise.all([world.load('models/athlete-hi.glb', touch), document.fonts.load('900 40px BC'), document.fonts.load('800 20px BC')]); } catch (e) { $('#boot p').textContent = 'The game could not load. Check your connection and refresh.'; $('#boot i').remove(); throw e; }
  startDemo(); fit(); world.quality(S.quality); await world.warm(); const c = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{5}$/.test(c)) online(c); else menu(); last = performance.now(); requestAnimationFrame(raf); $('#boot').classList.add('done'); setTimeout(() => $('#boot').remove(), 600); document.body.dataset.ready = 1;
})();
// Used by the automated tests.
globalThis.__astro = { get match() { return match; }, get demo() { return demo; }, get view() { return V(); }, get me() { return me; }, world, input, S, get net() { return net; }, get lobby() { return lobby; }, get keymap() { return keymap; }, set hold(v) { paused = v; }, frame };
