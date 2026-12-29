# Astro Rush

Seven-a-side space football in the browser. Play the computer, or send a link and play with friends (up to six people, against each other or on the same team).

## Run it

```
npm install
npm run dev      # http://localhost:4190
npm test         # full games played by random button-mashing, plus rule checks
npm run build    # the finished website goes into dist/
```

`dist/` is a plain static site. Any static host works.

## How it fits together

| Folder | What it does |
| --- | --- |
| `src/sim` | The whole game with no graphics: rules, plays, AI, physics. Fixed 60 steps a second. |
| `src/render` | Stadium, players, animation, cameras. Only ever reads the game, never changes it. |
| `src/session.js` | One match: solo, hosting, or following a host. Also replays and lag hiding. |
| `src/net.js`, `src/codec.js` | Friend rooms. The host's PC runs the match, everyone else connects straight to it. |
| `src/main.js`, `src/ui.js` | Menus, play calling, scoreboard, settings. |
| `test` | `*.test.mjs` run with `npm test`. `season.mjs`, `plays.mjs`, `picks.mjs` and `pocket.mjs` print balance numbers. |

Balance lives in a few places: play designs in `playbook.js`, ratings in `teams.js`, difficulty in `DIFF` in `ai.js`.

## Credits

Player body: MakeHuman (CC0). Crowd audio: see `public/audio/CREDITS.txt`. Fonts: Barlow (OFL). Libraries: three.js, PeerJS (MIT).
