# TYPE RUN

A typing runner: type the single letter on the next floor tile to move one step forward, left or right.

Design doc: TYPE RUN Game Design v0.8. Every run is a new map generated from a seed; the finish screen has a link to that exact map to share.

## Play

**Play now: https://type-run-eight.vercel.app** (desktop browser with a physical keyboard only, no touch controls yet).

The `main` branch deploys to Vercel automatically on every merge, and each pull request gets its own preview URL. Vercel runs the unit tests before every build, so a failing test blocks the deploy.

## Difficulties

- **Easy**: no article. Every run is a random map; type what you see.
- **Normal / Hard / Expert**: type an everyday English article (about 15 / 40 / 80 words), which stays next to the track. What you typed is shown at the end, with the typos in red.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (map rules, movement, key repeat filtering)
npm run build    # type check + production build
```

## Controls

- On the start screen, type the letter on a lane (or click it) to pick a difficulty, then an article. Esc goes back.
- Type the letter on a highlighted tile to move there. Only forward, left and right are legal.
- Striped tiles are blocked: go around.
- Three obstacles have a key of their own, written on them: Space jumps the ditch, comma slides under the low bar, period climbs the wall. They cross the whole track six times in an easy run. A guide next to the track explains every obstacle.
- Holes can be typed, but you fall in: back to the previous tile, keyboard locked for 3 seconds, timer still running.
- Hurdles (×2 in easy runs) are jumped forward: type the letter twice within 0.5 seconds to land on the tile behind. You can't enter them from the side. A wrong key or a slow second tap fails the jump and you stay put.
- Holding a key moves once (OS auto-repeat is ignored); separate fast presses all count.
- Esc starts a new map at any time, Enter starts one after finishing.

In an article run:

- The whole course is laid before you start, so you can read ahead. Every key takes you one row forward: ahead left, straight or ahead right. At the edge there are only two ways.
- One of the letters within reach is the next one in the article, always so if you make no mistakes. After a typo it can be out of reach from the edge, and costs you another. A wrong one still moves you on and leaves a typo.
- At a word's end the ditch, the low bar and the wall stand side by side: pick the one for the space, comma or period that comes next in the article. A wrong one still lets you past and leaves a typo.
- A hurdle is jumped by typing its letter and the one behind it within 1 second, so a word is typed as it is spelled. Capitals and the space after a comma or period are filled in too.
- Esc goes back to the article to start over.

## Layout

| File | What it does |
| --- | --- |
| `src/types.ts` | Data model from design doc §9 (tiles, obstacles, map, player) |
| `src/map.ts` | Map parsing, legal targets, validation (letter uniqueness, BFS reachability, dead ends) |
| `src/generator.ts` | Seed → map: 40 rows of obstacles that get denser, then letters, then six crossings with room to land |
| `src/seed.ts` | Random seeds, and reading / writing them in shared links |
| `src/articles.ts` | The built-in articles |
| `src/articleCourse.ts` | Article + seed → the whole course, one row per character, and what the player wrote |
| `src/startScreen.ts` | Start screen: lanes with a letter each, for the difficulties and then the articles |
| `src/articleScreens.ts` | The result text with typos in red |
| `src/game.ts` | Pure game logic on any course: key → move / miss / fall / jump, lock and jump timing, run stats |
| `src/input.ts` | Keyboard → A–Z, space, comma, period; auto-repeat filtering, no cooldown |
| `src/render.ts` | DOM renderer; CSS transitions never block input |
