import { describe, it, expect } from "vitest";
import { createRng } from "./rng";

describe("seeded RNG (mulberry32)", () => {
  it("matches verified golden values for seed 42", () => {
    const r = createRng({ seed: 42 });
    expect(r.next()).toBeCloseTo(0.6011037519201636, 12);
    expect(r.next()).toBeCloseTo(0.44829055899754167, 12);
    expect(r.next()).toBeCloseTo(0.8524657934904099, 12);
  });

  it("is deterministic per seed and differs across seeds", () => {
    const seq = (seed: number) =>
      Array.from({ length: 20 }, () => createRng({ seed }).next());
    // same seed => identical stream (build two independent generators)
    const a = createRng({ seed: 42 });
    const b = createRng({ seed: 42 });
    const c = createRng({ seed: 43 });
    const sa = Array.from({ length: 20 }, () => a.next());
    const sb = Array.from({ length: 20 }, () => b.next());
    const sc = Array.from({ length: 20 }, () => c.next());
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
    expect(seq(7)).toEqual(seq(7));
  });

  it("next() always stays in [0, 1)", () => {
    const r = createRng({ seed: 7 });
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("int/pick/shuffle are valid, deterministic, and guard bad input", () => {
    const r = createRng({ seed: 99 });
    for (let i = 0; i < 500; i++) {
      const n = r.int(3, 9);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(9);
    }
    const items = ["a", "b", "c", "d", "e"];
    expect(items).toContain(createRng({ seed: 1 }).pick(items));
    const s1 = createRng({ seed: 5 }).shuffle(items);
    const s2 = createRng({ seed: 5 }).shuffle(items);
    expect(s1).toEqual(s2); // deterministic
    expect([...s1].sort()).toEqual([...items].sort()); // permutation, input untouched
    expect(items).toEqual(["a", "b", "c", "d", "e"]);
    expect(() => createRng({ seed: 1 }).int(5, 5)).toThrow();
    expect(() => createRng({ seed: 1 }).pick([])).toThrow();
  });
});