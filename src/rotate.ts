// Whole-cube rotations, for solving one cube under three different phase-1
// axes (U/D, R/L, F/B).
//
// A rotation is NOT a face-turn sequence: turning the whole cube also moves
// the centres, so the facelet string of a rotated cube parses to a cubie
// state whose corner and edge parities disagree, and no face turns solve
// it. The sound way to change axis is conjugation: with rho the rotation
// as a cubie permutation, C' = rho . C . rho^-1 is a reachable cube, and
// solving C' in the U/D axis solves C in the rotated axis. The solution
// moves of C' map back to C through rho's face map. A rotation preserves
// turn direction, so only the face of a move changes, never its power.
//
// Facelet geometry follows the Kociemba net: within a face the nine
// facelets run row by row, top to bottom, left to right as seen from
// outside that face. Faces are indexed 0=U, 1=R, 2=F, 3=D, 4=L, 5=B.

import { Cube } from './cube.ts';

export interface Rotation {
  name: string;
  /** The face that becomes up after this rotation (the phase-1 axis). */
  axisFace: number;
  /** Forward rotation of a 3D point. */
  fwd: (x: number, y: number, z: number) => [number, number, number];
  /** Inverse rotation of a 3D point. */
  inv: (x: number, y: number, z: number) => [number, number, number];
}

const FACE_NORMAL: [number, number, number][] = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];

/** Position of facelet (face, row, col) in the net. */
function faceletPos(face: number, row: number, col: number): [number, number, number] {
  switch (face) {
    case 0: return [col - 1, 1, row - 1]; // U
    case 1: return [1, 1 - row, 1 - col]; // R
    case 2: return [col - 1, 1 - row, 1]; // F
    case 3: return [col - 1, -1, 1 - row]; // D
    case 4: return [-1, 1 - row, col - 1]; // L
    default: return [1 - col, 1 - row, -1]; // B
  }
}

// The 54 facelets: index = face * 9 + row * 3 + col. For each, its position
// and its outward normal, plus a lookup from (position, normal) back to index.
const POS: [number, number, number][] = [];
const NRM: [number, number, number][] = [];
const BY_POS_NRM = new Map<string, number>();
for (let face = 0; face < 6; face++) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const i = face * 9 + row * 3 + col;
      POS[i] = faceletPos(face, row, col);
      NRM[i] = FACE_NORMAL[face];
      BY_POS_NRM.set(POS[i].join(',') + '|' + NRM[i].join(','), i);
    }
  }
}

function faceIndexOfNormal(n: [number, number, number]): number {
  for (let f = 0; f < 6; f++) {
    if (FACE_NORMAL[f][0] === n[0] && FACE_NORMAL[f][1] === n[1] && FACE_NORMAL[f][2] === n[2]) return f;
  }
  return -1;
}

export const ROTATIONS: Rotation[] = [
  {
    name: 'UD',
    axisFace: 0,
    fwd: (x, y, z) => [x, y, z],
    inv: (x, y, z) => [x, y, z],
  },
  {
    // (x,y,z) -> (-y,x,z): a quarter turn about the front axis. R becomes up.
    name: 'RL',
    axisFace: 1,
    fwd: (x, y, z) => [-y, x, z],
    inv: (x, y, z) => [y, -x, z],
  },
  {
    // (x,y,z) -> (x,z,-y): a quarter turn about the right axis. F becomes up.
    name: 'FB',
    axisFace: 2,
    fwd: (x, y, z) => [x, z, -y],
    inv: (x, y, z) => [x, -z, y],
  },
];

/**
 * The facelet string of the cube after the whole cube is rotated: the
 * facelet now at (position, normal) carries the colour that was at the
 * inverse-rotated (position, normal).
 */
export function rotateFacelets(facelets: string, rot: Rotation): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    const p = rot.inv(POS[i][0], POS[i][1], POS[i][2]);
    const n = rot.inv(NRM[i][0], NRM[i][1], NRM[i][2]);
    out[i] = facelets[BY_POS_NRM.get(p.join(',') + '|' + n.join(',')) as number];
  }
  return out.join('');
}

const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
const ROTATION_CUBES = new Map<string, Cube>();

/** The rotation as a cubie permutation: the solved cube turned by `rot`. */
export function rotationCube(rot: Rotation): Cube {
  const cached = ROTATION_CUBES.get(rot.name);
  if (cached !== undefined) return cached;
  const c = Cube.fromFacelets(rotateFacelets(SOLVED, rot));
  if (c === null) throw new Error(`rotation ${rot.name} does not parse`);
  ROTATION_CUBES.set(rot.name, c);
  return c;
}

/** a . b: the cube state of b applied after a (right multiplication). */
export function compose(a: Cube, b: Cube): Cube {
  return a.clone().cornerMultiply(b).edgeMultiply(b);
}

/** The inverse cube state: a . inverse(a) is the solved cube. */
export function inverse(a: Cube): Cube {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    cp[a.cp[i]] = i;
    co[a.cp[i]] = (3 - a.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[a.ep[i]] = i;
    eo[a.ep[i]] = a.eo[i];
  }
  return new Cube({ cp, co, ep, eo });
}

/**
 * The cube conjugated by the rotation: rho . cube . rho^-1. Reachable
 * whenever `cube` is, and solving it in the U/D axis solves `cube` in the
 * rotated axis.
 */
export function conjugate(cube: Cube, rot: Rotation): Cube {
  const rho = rotationCube(rot);
  return compose(compose(rho, cube), inverse(rho));
}

/** The face a face moves to under the rotation (rho's face map). */
export function mapFaceFwd(face: number, rot: Rotation): number {
  const n = FACE_NORMAL[face];
  return faceIndexOfNormal(rot.fwd(n[0], n[1], n[2]));
}

/** The face a face comes from under the rotation. */
export function mapFaceBack(face: number, rot: Rotation): number {
  const n = FACE_NORMAL[face];
  return faceIndexOfNormal(rot.inv(n[0], n[1], n[2]));
}

/** Map a move (face * 3 + power) from the conjugated frame to the original frame. */
export function mapMoveBack(move: number, rot: Rotation): number {
  return mapFaceFwd((move / 3) | 0, rot) * 3 + (move % 3);
}

/** The same map through the inverse face map (kept for testing). */
export function mapMoveBackInv(move: number, rot: Rotation): number {
  return mapFaceBack((move / 3) | 0, rot) * 3 + (move % 3);
}
