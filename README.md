# Rubik's Cube solver

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/aliceskyfahriz-cyber/makefun-rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/aliceskyfahriz-cyber/makefun-rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

A solver for the [make.fun "Build the best Rubik's Cube solver" bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).
It reads every scrambled cube in the input directory and writes the shortest
solution it finds for each, as `/output/<id>/solution.txt`.

## How it works

Herbert Kociemba's two-phase algorithm, implemented from scratch in
TypeScript (Node 22, standard library only, no dependencies):

- `src/cube.ts` — the cubie model (corner/edge permutation and orientation)
  and the 18 face turns, verified against the kit's cube on 3,000 random
  move sequences.
- `src/twophase.ts` — phase 1 (twist, flip and slice coordinates with
  pruning tables) and phase 2 (corner, edge and slice coordinates with
  pruning tables), searched by iterative deepening (IDA*). All tables are
  built at start-up, so the repository ships no large table files.
- `src/rotate.ts` — whole-cube rotations. The same cube is solved under
  three phase-1 axes (U/D, R/L, F/B) by conjugation, and the shortest of
  the three solutions wins.
- `main.ts` — the entry point: reads `MAKEFUN_INPUT_DIR` (default
  `/input`), writes `MAKEFUN_OUTPUT_DIR` (default `/output`).

The search budget is counted in nodes (10M per cube per axis), never the
wall clock, so two executions write identical bytes. The whole practice
set of ten cubes runs in about 19 seconds of the 60-second wall budget.

## Practice-set results

Graded with the kit's own `grade-local` (two executions, official scorer):

| cube | par | solution | points |
| ---- | --- | -------- | ------ |
| i001 | 14 | 16 | 812.5 |
| i002 | 15 | 19 | 698.6 |
| i003 | 14 | 16 | 812.5 |
| i004 | 14 | 20 | 592.0 |
| i005 | 16 | 17 | 908.7 |
| i006 | 14 | 20 | 592.0 |
| i007 | 14 | 20 | 592.0 |
| i008 | 15 | 19 | 698.6 |
| i009 | 16 | 20 | 712.0 |
| i010 | 15 | 20 | 650.0 |

Mean solution length **18.7 moves**. Score **706,888** of 1,000,000 —
above the house baseline two-phase 1.0.0 (**564,967**), so the entry is
prize-eligible. Both executions reproduced byte for byte.

## Run it locally

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=path/to/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
