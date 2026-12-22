# TYPE RUN

A typing runner: type the single letter on the next floor tile to move one step forward, left or right.

Design doc: TYPE RUN 遊戲企劃書 v0.8. Every run is a new map generated from a seed; the finish screen has a link to that exact map to share.

## Play

**Play now: https://type-run-eight.vercel.app** (desktop browser with a physical keyboard only, no touch controls yet).

The `main` branch deploys to Vercel automatically on every merge, and each pull request gets its own preview URL. Vercel runs the unit tests before every build, so a failing test blocks the deploy.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (map rules, movement, key repeat filtering)
npm run build    # type check + production build
```

## Controls

- Type the letter on a highlighted tile to move there. Only forward, left and right are legal.
- Striped tiles are blocked: go around.
- Holes can be typed, but you fall in: back to the previous tile, keyboard locked for 3 seconds, timer still running.
- Barriers (×2) are jumped forward: type the letter twice within 0.5 seconds to land on the tile behind. You can't enter them from the side. A wrong key or a slow second tap fails the jump and you stay put.
- Holding a key moves once (OS auto-repeat is ignored); separate fast presses all count.
- Esc starts a new map at any time, Enter starts one after finishing.

## Layout

| File | What it does |
| --- | --- |
| `src/types.ts` | Data model from design doc §9 (tiles, obstacles, map, player) |
| `src/map.ts` | Map parsing, legal targets, validation (letter uniqueness, BFS reachability, dead ends) |
| `src/generator.ts` | Seed → 5 × 40 map: obstacles that get denser, then letters |
| `src/seed.ts` | Random seeds, and reading / writing them in shared links |
| `src/game.ts` | Pure game logic: letter → move / miss / fall / jump, lock and jump timing, run stats |
| `src/input.ts` | Keyboard → A–Z, auto-repeat filtering, no cooldown |
| `src/render.ts` | DOM renderer; CSS transitions never block input |
