// Seeded randomness: every frame of a video must be reproducible.
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp01 = x => Math.min(1, Math.max(0, x));
export const ease = x => 1 - Math.pow(1 - clamp01(x), 3);
