// A two-phase Rubik's Cube solver, written for this bounty.
//
// For every cube in the input directory it writes the shortest solution it
// finds as /output/<id>/solution.txt: moves separated by white space, each
// a face letter with 2 for a half turn or ' for a counter-clockwise turn.
//
// How it solves: Herbert Kociemba's two-phase algorithm (see src/twophase.ts)
// drives the cube into the subgroup G1 and then solves inside it, by
// iterative deepening guided by pruning tables the program builds at
// start-up. The same cube is solved under three whole-cube rotations
// (U/D, R/L, F/B axes, see src/rotate.ts) and the shortest of the three
// solutions wins, which beats a single-axis two-phase solver. The search
// budget is counted in nodes, never the wall clock, so two executions of
// this program write identical bytes.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './src/cube.ts';
import { solve } from './src/twophase.ts';
import { ROTATIONS, conjugate, mapMoveBack } from './src/rotate.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search budget: nodes per cube per axis, and the longest solution kept.
// 10M nodes an axis is about half a second a cube on one CPU, so the whole
// set of ten cubes in three axes stays well inside the 60-second wall.
const NODES_PER_AXIS = 10000000;
const MAX_LENGTH = 22;

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  let best: number[] | null = null;
  if (cube !== null) {
    for (const rot of ROTATIONS) {
      const target = rot.name === 'UD' ? cube : conjugate(cube, rot);
      const r = solve(target, { maxLength: MAX_LENGTH, nodes: NODES_PER_AXIS });
      if (r.moves !== null) {
        const back = rot.name === 'UD' ? r.moves : r.moves.map((m) => mapMoveBack(m, rot));
        if (best === null || back.length < best.length) best = back;
      }
    }
    if (best === null) {
      // Fallback, only reached when the budgeted search found nothing at
      // all: one deeper, wider search on the plain axis.
      const r = solve(cube, { maxLength: 24, nodes: 50000000 });
      if (r.moves !== null) best = r.moves;
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best === null ? '\n' : best.map(moveName).join(' ') + '\n');
}
