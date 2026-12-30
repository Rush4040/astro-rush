// Every key and mouse button the player can change. Two slots per action, saved in the browser.
export const ACTIONS = [
  ['Moving', [['up', 'Run forward', 'KeyW', 'ArrowUp'], ['down', 'Run back', 'KeyS', 'ArrowDown'], ['left', 'Run left', 'KeyA', 'ArrowLeft'], ['right', 'Run right', 'KeyD', 'ArrowRight'], ['sprint', 'Sprint', 'ShiftLeft', 'ShiftRight']]],
  ['Moves', [['a', 'Snap, hurdle, jump', 'Space', ''], ['j', 'Juke, tackle', 'Mouse2', ''], ['b', 'Spin, tackle', 'KeyE', ''], ['c', 'Stiff-arm', 'KeyQ', ''], ['d', 'Dive', 'Mouse0', 'KeyC'], ['q', 'Truck, switch player', 'KeyF', 'Mouse1']]],
  ['Passing', [['lob', 'Lob on or off', 'KeyG', ''], ['away', 'Throw it away', 'KeyT', ''], ['r1', 'Receiver 1', 'Digit1', ''], ['r2', 'Receiver 2', 'Digit2', ''], ['r3', 'Receiver 3', 'Digit3', '']]],
  ['Game', [['audible', 'Change the play', 'KeyB', ''], ['replay', 'Watch the replay', 'KeyI', ''], ['timeout', 'Timeout', 'KeyO', ''], ['camera', 'Change camera', 'KeyV', '']]],
];
export const FLAT = ACTIONS.flatMap(g => g[1]);
export const defaults = () => Object.fromEntries(FLAT.map(([a, , x, y]) => [a, [x, y]]));
const OK = c => typeof c === 'string' && (c === '' || /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Shift\w+|Control\w+|Alt\w+|Space|Tab|Enter|Backspace|CapsLock|Mouse[0-4]|Backquote|Minus|Equal|Bracket\w+|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|Page\w+|F\d+)$/.test(c));
export const bindable = c => !!c && OK(c);
export function clean(b) { const d = defaults(); for (const a in d) if (Array.isArray(b?.[a]) && b[a].length === 2 && b[a].every(OK)) d[a] = [...b[a]]; return d; }
// Give a key to an action. Whatever used it before gets this slot's old key, so nothing is lost by accident.
export function assign(b, act, slot, code) { const old = b[act][slot]; for (const a in b) for (const i of [0, 1]) if (b[a][i] === code && !(a === act && i === slot)) b[a][i] = old; b[act][slot] = code; return b; }
export const table = b => { const m = {}; for (const a in b) for (const c of b[a]) if (c) m[c] = a; return m; };
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
export const label = c => !c ? '' : NAMES[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
export const main = (b, a) => label(b[a][0] || b[a][1]) || '–';
