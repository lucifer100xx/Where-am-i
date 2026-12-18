import { mulberry32 } from './rng';

/**
 * Periodic 1D fractal value noise. f(x) === f(x + period), so ridgelines
 * and treelines tile seamlessly while scrolling.
 * Returns values roughly in [-1, 1].
 */
export function periodicNoise1D(seed: number, period: number, baseCells = 6, octaves = 4, persistence = 0.5) {
  const tables: Float32Array[] = [];
  const rand = mulberry32(seed);
  for (let o = 0; o < octaves; o++) {
    const cells = baseCells * 2 ** o;
    const t = new Float32Array(cells);
    for (let i = 0; i < cells; i++) t[i] = rand() * 2 - 1;
    tables.push(t);
  }
  return (x: number) => {
    const u = (((x / period) % 1) + 1) % 1;
    let sum = 0;
    let amp = 1;
    let norm = 0;
    for (const t of tables) {
      const n = t.length;
      const p = u * n;
      const i0 = Math.floor(p);
      const f = p - i0;
      const a = t[i0 % n] ?? 0;
      const b = t[(i0 + 1) % n] ?? 0;
      const s = (1 - Math.cos(f * Math.PI)) * 0.5;
      sum += (a + (b - a) * s) * amp;
      norm += amp;
      amp *= persistence;
    }
    return sum / norm;
  };
}
