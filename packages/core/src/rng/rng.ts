// THE randomness source for the whole simulator. Pure + deterministic: the same
// seed always yields the same stream. mulberry32 (public-domain PRNG) — fast and
// adequate for simulated data; NOT cryptographic, never used for secrets.
// Math.imul / bitwise ops are allowed here (core/rng is exempt from the lint ban
// on Math.random); everywhere else must inject an Rng instead.

export interface Rng {
  /** Next float in [0, 1). */
  next(): number;
  /** Random integer in [min, max). Throws unless min/max are integers, min < max. */
  int(min: number, max: number): number;
  /** A random element. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** A new Fisher–Yates shuffle (does not mutate the input). */
  shuffle<T>(items: readonly T[]): T[];
}

export interface RngOptions {
  /** Integer seed (SimState.rngSeed). Same seed => identical stream. */
  seed: number;
}

export function createRng(opts: RngOptions): Rng {
  let a = opts.seed >>> 0;

  function next(): number {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max <= min) {
        throw new Error(`int requires integer min < max, got [${min}, ${max})`);
      }
      return min + Math.floor(next() * (max - min));
    },
    pick(items) {
      if (items.length === 0) throw new Error("pick from an empty array");
      return items[Math.floor(next() * items.length)]!;
    },
    shuffle(items) {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}