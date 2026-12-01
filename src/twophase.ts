// Herbert Kociemba's two-phase algorithm, written fresh for this entry.
//
// Phase 1 drives the cube into the subgroup G1 (every edge oriented, every
// corner oriented, the four middle-layer edges in the middle layer) with the
// coordinates twist (corner orientation, 3^7), flip (edge orientation, 2^11)
// and slice (which four positions hold the middle-layer edges, C(12,4)).
// Phase 2 solves inside G1, where only U, U2, U', D, D2, D', R2, F2, L2, B2
// are used, with the coordinates URFtoDLF (six corners in eight positions),
// URtoDF (six up/down edges in eight positions) and the middle-layer
// permutation, plus the corner parity. Both phases search by iterative
// deepening (IDA*) guided by pruning tables that bound the distance left.
// The search counts nodes, never the clock, so two runs write the same bytes.
//
// Coordinates are combinadic + Lehmer ranks: a coordinate names a set of
// cubies by which positions hold them (a combination) and in which order
// (a permutation). `fromEnd` counts the combination from the far end, which
// makes the solved middle layer rank 0.

import { BASIC, Cube } from './cube.ts';

const cnk = (n: number, k: number): number => {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

/** Rank of a sorted choice of k positions out of n (colex order). */
function combRank(pos: number[]): number {
  let r = 0;
  for (let i = 0; i < pos.length; i++) r += cnk(pos[i], i + 1);
  return r;
}
/** The sorted choice of k positions out of n with the given rank. */
function combUnrank(rank: number, k: number, n: number): number[] {
  const pos = new Array<number>(k);
  let r = rank;
  for (let i = k - 1; i >= 0; i--) {
    let p = i;
    while (cnk(p + 1, i + 1) <= r) p++;
    pos[i] = p;
    r -= cnk(p, i + 1);
  }
  return pos;
}
/** Lehmer rank of a sequence against its sorted order. */
function lehmerRank(seq: number[], sorted: number[]): number {
  const rest = sorted.slice();
  let r = 0;
  for (let i = 0; i < seq.length; i++) {
    const j = rest.indexOf(seq[i]);
    r = r * (seq.length - i) + j;
    rest.splice(j, 1);
  }
  return r;
}
/** The sequence with the given Lehmer rank over the sorted values. */
function lehmerUnrank(rank: number, sorted: number[]): number[] {
  const rest = sorted.slice();
  const out = new Array<number>(sorted.length);
  let r = rank;
  for (let i = 0; i < sorted.length; i++) {
    const f = factorial(sorted.length - 1 - i);
    const j = (r / f) | 0;
    r = r % f;
    out[i] = rest.splice(j, 1)[0];
  }
  return out;
}

/**
 * One permutation coordinate: the cubies `start..end` (k of them) among the
 * `total` positions of the corners or the edges. The index is
 * combination * k! + Lehmer. `fromEnd` mirrors the positions before ranking
 * the combination, so the home placement ranks 0 for the middle layer.
 * Non-tracked positions are written -1 by set() and ignored by get().
 */
class PermCoord {
  readonly size: number;
  k: number;
  fact: number;
  total: number;
  start: number;
  fromEnd: boolean;
  corners: boolean;

  constructor(corners: boolean, start: number, end: number, fromEnd: boolean) {
    this.corners = corners;
    this.start = start;
    this.fromEnd = fromEnd;
    this.k = end - start + 1;
    this.fact = factorial(this.k);
    this.total = corners ? 8 : 12;
    // The combination counts placements of k cubies in `total` positions,
    // except the six up/down edges, which phase 2 only ever holds inside the
    // eight up/down positions: their placements are the P(8,6) = 20160 of
    // eight. The other sizes: three edges P(12,3) = 1320, four middle edges
    // C(12,4)*4! = 11880, six corners P(8,6) = 20160.
    const nComb = !corners && this.k === 6 ? cnk(8, this.k) : cnk(this.total, this.k);
    this.size = nComb * this.fact;
  }

  get(cube: Cube): number {
    const perm = this.corners ? cube.cp : cube.ep;
    const pos: number[] = [];
    const seq: number[] = [];
    for (let j = 0; j < this.total; j++) {
      const v = perm[j];
      if (v >= this.start && v < this.start + this.k) {
        pos.push(j);
        seq.push(v);
      }
    }
    const sorted: number[] = [];
    for (let i = 0; i < this.k; i++) sorted.push(this.start + i);
    const combPos = this.fromEnd ? pos.map((p) => this.total - 1 - p).sort((a, b) => a - b) : pos;
    return combRank(combPos) * this.fact + lehmerRank(seq, sorted);
  }

  set(cube: Cube, index: number): Cube {
    const perm = this.corners ? cube.cp : cube.ep;
    for (let j = 0; j < this.total; j++) perm[j] = -1;
    const comb = (index / this.fact) | 0;
    const leh = index % this.fact;
    const sorted: number[] = [];
    for (let i = 0; i < this.k; i++) sorted.push(this.start + i);
    const seq = lehmerUnrank(leh, sorted);
    const mirrored = combUnrank(comb, this.k, this.total);
    const pos = this.fromEnd
      ? mirrored.map((p) => this.total - 1 - p).sort((a, b) => a - b)
      : mirrored;
    for (let i = 0; i < this.k; i++) perm[pos[i]] = seq[i];
    return cube;
  }
}

// Coordinates.
const N_TWIST = 2187; // 3^7
const N_FLIP = 2048; // 2^11
const N_SLICE = 495; // C(12,4)
const N_SLICE2 = 24; // 4!
const N_URFtoDLF = 20160; // P(8,6)
const N_URtoDF = 20160; // P(8,6)
const N_URtoUL = 1320; // P(12,3)
const N_UBtoDF = 1320; // P(12,3)

const twistCoord = {
  get(cube: Cube): number {
    let v = 0;
    for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
    return v;
  },
  set(cube: Cube, twist: number): Cube {
    let parity = 0;
    for (let i = 6; i >= 0; i--) {
      const ori = twist % 3;
      twist = (twist / 3) | 0;
      cube.co[i] = ori;
      parity += ori;
    }
    cube.co[7] = (3 - (parity % 3)) % 3;
    return cube;
  },
};
const flipCoord = {
  get(cube: Cube): number {
    let v = 0;
    for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
    return v;
  },
  set(cube: Cube, flip: number): Cube {
    let parity = 0;
    for (let i = 10; i >= 0; i--) {
      const ori = flip % 2;
      flip = (flip / 2) | 0;
      cube.eo[i] = ori;
      parity += ori;
    }
    cube.eo[11] = (2 - (parity % 2)) % 2;
    return cube;
  },
};

const frToBr = new PermCoord(false, 8, 11, true);
const urfToDlf = new PermCoord(true, 0, 5, false);
const urToDf = new PermCoord(false, 0, 5, false);
const urToUl = new PermCoord(false, 0, 2, false);
const ubToDf = new PermCoord(false, 3, 5, false);

const cornerParity = (cube: Cube): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/**
 * The moves allowed after a move of face `last` (6 for the start): no face
 * twice running, and opposite faces only in the order U D, R L, F B, so no
 * sequence is searched twice through a commuting pair.
 */
function nextMoves(moves: number[], last: number): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
  }
  return out;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
const NEXT1: number[][] = [];
const NEXT2: number[][] = [];
for (let last = 0; last <= 6; last++) {
  NEXT1[last] = nextMoves(ALL_MOVES, last);
  NEXT2[last] = nextMoves(MOVES2, last);
}

interface Tables {
  twist: Int32Array;
  flip: Int32Array;
  frToBr: Int32Array;
  urfToDlf: Int32Array;
  urToDf: Int32Array;
  urToUl: Int32Array;
  ubToDf: Int32Array;
  merge: Int32Array;
  sliceTwist: Uint8Array;
  sliceFlip: Uint8Array;
  sliceUrfParity: Uint8Array;
  sliceUrParity: Uint8Array;
}
let T: Tables | null = null;

function moveTable(corners: boolean, coord: { get(c: Cube): number; set(c: Cube, i: number): Cube }, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    coord.set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (corners) cube.cornerMultiply(BASIC[j]);
        else cube.edgeMultiply(BASIC[j]);
        table[i * 18 + j * 3 + k] = coord.get(cube);
      }
      if (corners) cube.cornerMultiply(BASIC[j]);
      else cube.edgeMultiply(BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) {
        table[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return table;
}

/** Builds every table once. */
export function initTables(): void {
  if (T !== null) return;
  const twist = moveTable(true, twistCoord, N_TWIST);
  const flip = moveTable(false, flipCoord, N_FLIP);
  const frToBrT = moveTable(false, frToBr, 11880);
  const urfToDlfT = moveTable(true, urfToDlf, N_URFtoDLF);
  const urToDfT = moveTable(false, urToDf, N_URtoDF);
  const urToUlT = moveTable(false, urToUl, N_URtoUL);
  const ubToDfT = moveTable(false, ubToDf, N_UBtoDF);
  // Merge the two three-edge coordinates into the six-edge one: 336 is the
  // count of placements of three edges inside eight positions.
  const merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      urToUl.set(a, x);
      ubToDf.set(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = bad ? -1 : urToDf.get(b);
    }
  }
  const sliceTwist = pruningTable(N_SLICE * N_TWIST, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE;
    const tw = (i / N_SLICE) | 0;
    return twist[tw * 18 + m] * N_SLICE + ((frToBrT[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceFlip = pruningTable(N_SLICE * N_FLIP, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE;
    const fl = (i / N_SLICE) | 0;
    return flip[fl * 18 + m] * N_SLICE + ((frToBrT[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceUrfParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urfToDlfT[c * 18 + m] * N_SLICE2 + frToBrT[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
  });
  const sliceUrParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urToDfT[c * 18 + m] * N_SLICE2 + frToBrT[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
  });
  T = {
    twist, flip, frToBr: frToBrT, urfToDlf: urfToDlfT, urToDf: urToDfT,
    urToUl: urToUlT, ubToDf: ubToDfT, merge,
    sliceTwist, sliceFlip, sliceUrfParity, sliceUrParity,
  };
}

export interface SolveResult {
  moves: number[] | null;
  nodes: number;
}

/**
 * The shortest solution of `cube` the search finds within `maxLength` moves
 * and `nodes` search nodes: phase 1 by iterative deepening into G1, then for
 * each phase-1 solution phase 2 inside the moves left, keeping the shortest
 * total. Deterministic: the budget is counted in nodes, never the clock.
 */
export function solve(cube: Cube, { maxLength = 22, nodes = 10000000 } = {}): SolveResult {
  initTables();
  const t = T as Tables;
  const flip0 = flipCoord.get(cube);
  const twist0 = twistCoord.get(cube);
  const frToBr0 = frToBr.get(cube);
  const slice0 = (frToBr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urfToDlf0 = urfToDlf.get(cube);
  const urToUl0 = urToUl.get(cube);
  const ubToDf0 = ubToDf.get(cube);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip: number, twist: number, slice: number): number =>
    Math.max(t.sliceFlip[N_SLICE * flip + slice], t.sliceTwist[N_SLICE * twist + slice]);
  const dist2 = (urToDfV: number, urfToDlfV: number, sub: number, parity: number): number =>
    Math.max(
      t.sliceUrParity[(N_SLICE2 * urToDfV + sub) * 2 + parity],
      t.sliceUrfParity[(N_SLICE2 * urfToDlfV + sub) * 2 + parity],
    );

  function phase2(depth: number, togo: number, urToDfV: number, urfToDlfV: number, sub: number, parity: number, last: number): boolean {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urToDfV, urfToDlfV, sub, parity) === 0;
    if (dist2(urToDfV, urfToDlfV, sub, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (
        phase2(
          depth + 1, togo - 1,
          t.urToDf[urToDfV * 18 + m], t.urfToDlf[urfToDlfV * 18 + m], t.frToBr[sub * 18 + m],
          parity ^ (m % 3 === 1 ? 0 : 1), (m / 3) | 0,
        )
      ) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urfToDlfV = urfToDlf0;
    let frToBrV = frToBr0;
    let parity = parity0;
    let urToUlV = urToUl0;
    let ubToDfV = ubToDf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urfToDlfV = t.urfToDlf[urfToDlfV * 18 + m];
      frToBrV = t.frToBr[frToBrV * 18 + m];
      parity = parity ^ (m % 3 === 1 ? 0 : 1);
      urToUlV = t.urToUl[urToUlV * 18 + m];
      ubToDfV = t.ubToDf[ubToDfV * 18 + m];
    }
    const urToDfV = t.merge[urToUlV * 336 + ubToDfV];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const sub = frToBrV % N_SLICE2;
    const d2min = dist2(urToDfV, urfToDlfV, sub, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urToDfV, urfToDlfV, sub, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1, togo - 1,
        t.flip[flip * 18 + m], t.twist[twist * 18 + m],
        (t.frToBr[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}
