# TYPE RUN

A typing runner: type the single letter on the next floor tile to move one step forward, left or right.

[![A run across the rooftops: leaping a gap, sliding under a pipe and climbing a wall](docs/demo.webp)](https://type-run-eight.vercel.app)

Design doc: TYPE RUN Game Design v0.8. Every run is a new map generated from a seed; the finish screen has a link to that exact map to share.

## Play

**Play now: https://type-run-eight.vercel.app** (desktop browser with a physical keyboard only, no touch controls yet).

The `main` branch deploys to Vercel automatically on every merge, and each pull request gets its own preview URL. Vercel runs the unit tests before every build, so a failing test blocks the deploy.

## How it is drawn

The game rules (`src/game.ts` and the courses) know nothing about the picture. `src/render.ts` shows them in 3D with three.js, from behind the runner:

- `src/stage.ts`: city, light and camera, made once and shared by all runs.
- `src/motion.ts`: turns the steps of the game into one flowing run. The runner is drawn on the way to where the game already is, so animations never hold up typing.
- `src/runner.ts`: the runner's joints and poses. `src/clothes.ts`: how every item of clothing is made. `src/shapes.ts` and `src/labels.ts`: obstacles and letters.

## Tutorial

Every visit starts on the main menu. The first time, Play asks whether you want the tutorial: a short track with moving, then each of the six obstacles once, with one tip at a time and no penalties. Esc skips it, and T on the main menu plays it at any time. After that come the difficulties, or with a shared map link its map. That the question was answered is kept in the browser (`type-run-tutorial` in local storage; delete it to see the tutorial as a new player).

## Wardrobe

W on the main menu, or a click on the runner. Hat, top, pants, shoes and bag mix freely, in 8 colors each; skin and hair have colors too. Up and down pick a part, left and right change it, the numbers pick a color. Everything is free, counts at once and is kept in the browser (`type-run-outfit` in local storage). Seasonal clothes come and go by the clock of the computer: the Christmas set in December, the Lunar New Year set from two weeks before the day to two weeks after it (the dates are listed in `src/outfit.ts`, up to 2036). Afterwards the clothes from before them are back. On localhost and preview deployments, `?date=2027-02-06` in the address shows the wardrobe of that day.

To add an item, list it in `RACKS` in `src/outfit.ts` and make it in `CUTS` in `src/clothes.ts`; a test checks that both have it.

## Difficulties

- **Easy**: no article. Every run is a random map; type what you see. Two modes:
  - **Race**: get to the finish as fast as you can.
  - **Score**: 60 seconds on a map that never ends.
- **Normal / Hard / Expert**: type an everyday English article (about 15 / 40 / 80 words), which stays next to the track. What you typed is shown at the end, with the typos in red. Always a Race.

## Scoring

- **Race**: your time, plus half a second for every mistake: a typo, or a key that is on no tile in reach.
- **Score**: 10 points for every row forward, times the combo multiplier: ×1.2 from 5 steps forward in a row, ×1.5 from 10, ×1.8 from 20, ×2 from 30. A mistake costs 10 points and the combo. Steps to the side earn nothing and keep the combo.
- Falling into a hole ends the combo and locks the keyboard for 2 seconds. It adds no penalty on top. A crash does the same for 1 second: a failed hurdle jump, or a wrong key with a pipe or wall straight ahead. At a word's end in an article, where the player picks an obstacle, nothing crashes.

## Leaderboard

Every article has a board (best time), and so has Easy Score (most points). Easy Race has none, since every map is different. Type a name after the run to post it; no account needed. The browser remembers the name, and each name in a browser keeps only its best run per board.

- A ranked run takes its map from a ticket the server gave out before, signed and good for one posted run. Without one (offline, say) the game plays as usual but the run can't be posted.
- The game posts the keys and their times, not the result. The server plays them again with the same code (`src/replay.ts`) and ranks what comes out. That stops made-up results, not programs that play.
- Changing rules, points, map generation or article texts? Raise `RULES_VERSION` in `src/replay.ts`, which starts new boards. A test fails as a reminder.
- It runs on two Vercel Functions (`api/`) and a Neon Postgres database, found through `DATABASE_URL`. The tables are created on first use. Previews and production share the database but not the results.
- `npm run dev` serves no `api/`, so the game runs as if offline there.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (map rules, movement, key repeat filtering)
npm run build    # type check + production build
```

## Controls

- Enter plays, from the main menu. Then type the letter on a lane (or click it) to pick a difficulty, then an article. Esc goes back.
- Type the letter on a highlighted tile to move there. Only forward, left and right are legal.
- Striped tiles are blocked: go around.
- Three obstacles have a key of their own, written on them: Space jumps the ditch, comma slides under the low bar, period climbs the wall. They cross the whole track six times in an easy run. A guide next to the track explains every obstacle, in Easy only.
- Holes can be typed, but you fall in: back to the previous tile, keyboard locked for 2 seconds, timer still running.
- Hurdles (×2 in easy runs) are jumped forward: type the letter twice within 0.5 seconds to land on the tile behind. You can't enter them from the side. A wrong key or a slow second tap fails the jump: you fall off the hurdle backwards and stay put, dizzy for 1 second.
- Holding a key moves once (OS auto-repeat is ignored); separate fast presses all count.
- Esc starts a new map at any time, Enter starts one after finishing. Both stay in the same mode.

In an article run:

- The whole course is laid before you start, so you can read ahead. Every key takes you one row forward: ahead left, straight or ahead right. At the edge there are only two ways.
- One of the letters within reach is the next one in the article, always so if you make no mistakes. After a typo it can be out of reach from the edge, and costs you another. A wrong one still moves you on and leaves a typo.
- At a word's end the ditch, the low bar and the wall stand side by side: pick the one for the space, comma or period that comes next in the article. After a comma or period the space is a row of its own. A wrong one still lets you past and leaves a typo, without any sign of it.
- The time that mistakes add is kept for the result, which lists what was typed for what and the seconds it cost.
- The wrong letters are the keys around the right one on the keyboard: A, D, W or X around S.
- A hurdle is jumped by typing its letter and the one behind it within 0.5 seconds, so a word is typed as it is spelled. Capitals are filled in.
- Esc goes back to the article to start over.

## Layout

| File | What it does |
| --- | --- |
| `src/types.ts` | Data model from design doc §9 (tiles, obstacles, map, player) |
| `src/map.ts` | Map parsing, legal targets, validation (letter uniqueness, BFS reachability, dead ends) |
| `src/generator.ts` | Seed → map: 40 rows of obstacles that get denser, then letters, then six crossings with room to land. Also the endless map of a Score run |
| `src/tutorial.ts` | The tutorial: its map, the tip for each row, and whether this browser has shown it |
| `src/seed.ts` | Random seeds, and reading / writing them in shared links |
| `src/articles.ts` | The built-in articles |
| `src/articleCourse.ts` | Article + seed → the whole course, one row per character, and what the player wrote |
| `src/startScreen.ts` | Start screen: lanes with a key each, for the main menu, the question about the tutorial, the difficulties, and then the modes of Easy or the articles |
| `src/menuScene.ts` | The roof behind the start screen: lanes, billboards and the runner who waits |
| `src/outfit.ts` | What there is to wear and when, and the outfit kept in the browser |
| `src/clothes.ts` | The shapes of every item, hung on the joints of the runner |
| `src/wardrobeScreen.ts`, `src/wardrobeScene.ts` | The wardrobe: the panel, and the runner up close next to it |
| `src/articleScreens.ts` | The result text with typos in red |
| `src/game.ts` | Pure game logic on any course: key → move / miss / fall / jump, lock and jump timing, run stats |
| `src/scoring.ts` | Points, combo multiplier, and what a mistake costs |
| `src/replay.ts` | Plays the keys of a posted run again; what each board ranks by |
| `src/leaderboard.ts` | The board on the finish screens and the form to post a run |
| `src/boardsScreen.ts` | All the leaderboards, opened with L on the main menu |
| `src/leaderboardApi.ts`, `src/leaderboardTypes.ts` | Calls to the server, tickets fetched ahead, and what is sent |
| `src/player.ts` | Names and player ids kept in the browser |
| `server/leaderboard.ts` | The server side on any Postgres: tickets, checks, ranking |
| `api/`, `server/vercel.ts` | Vercel Functions around it. Files they load import each other with `.js`, as Node needs |
| `src/input.ts` | Keyboard → A–Z, space, comma, period; auto-repeat filtering, no cooldown |
| `src/sound.ts`, `src/effects.ts`, `src/soundSettings.ts` | Music, the sounds of a run (made with Web Audio, no files), and the two switches in the settings. The music starts over with every run, and when the player leaves one for the menu |
| `src/settingsPanel.ts` | The Settings button and its panel, where every setting goes. On every screen but the phone notice |
| `src/render.ts` | 3D renderer; it only reads the game state and never blocks input |

## Credits

"Funkorama" by Kevin MacLeod (incompetech.com), licensed under
[Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Shortened (without the
quiet intro), made quieter and compressed for the game: `src/audio/funkorama.mp3`.
