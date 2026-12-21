# TYPE RUN

A typing runner: type the single letter on the next floor tile to move one step forward, left or right.

Design doc: TYPE RUN 遊戲企劃書 v0.8. Phase 1 is the core movement prototype on a hand-made test map.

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
- Holding a key moves once (OS auto-repeat is ignored); separate fast presses all count.
- Esc restarts at any time, Enter restarts after finishing.

## Layout

| File | What it does |
| --- | --- |
| `src/types.ts` | Data model from design doc §9 (tiles, obstacles, map, player) |
| `src/map.ts` | Map parsing, legal targets, validation (letter uniqueness, BFS reachability, dead ends) |
| `src/maps/testMap.ts` | Hand-made 5 × 38 test map |
| `src/game.ts` | Pure game logic: letter → move / miss, combo, run stats |
| `src/input.ts` | Keyboard → A–Z, auto-repeat filtering, no cooldown |
| `src/render.ts` | DOM renderer; CSS transitions never block input |
