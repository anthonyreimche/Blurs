// The maths, pure: the mappings from the sliders, the cascade's Gaussian, the
// streak kernels' tap positions, the Orton blend, and the reaches a zoomed
// view's window is cut by. The GPU suite holds the stages to these.

import { describe, expect, it } from "vitest";
import {
  REST,
  SIGMA_MAX,
  STREAK_DRAWS,
  TAPS,
  applyGaussian,
  applyMotion,
  applyOrton,
  applySpin,
  applyZoom,
  blendChannel,
  cascade,
  cascadeExtent,
  decode,
  encode,
  ortonPixel,
  screen,
  sigmaFraction,
  softLight,
  spinSpan,
  spinTap,
  streakOffsets,
  streakExtent,
  travelFraction,
  zoomSpan,
  zoomTap,
  type EffectParams,
} from "../src/model";
import { atrousDrawCount } from "./support/passes";
import { channelSum, fill, flat, pixel, varianceX } from "./support/scenes";

const close = (a: readonly number[], b: readonly number[], digits = 12) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

describe("slider mappings", () => {
  it("grows the blur's sigma with the square of Blur or Radius, to 5 % of the long edge", () => {
    expect(sigmaFraction(0)).toBe(0);
    expect(sigmaFraction(100)).toBeCloseTo(SIGMA_MAX, 15);
    expect(SIGMA_MAX).toBe(0.05);
    expect(sigmaFraction(50)).toBeCloseTo(0.0125, 15);
    expect(sigmaFraction(10)).toBeCloseTo(0.0005, 15);
  });

  it("makes Distance 100 a tenth of the long edge, Zoom 100 half a natural-log unit of scale and Spin degrees radians", () => {
    expect(travelFraction(100)).toBeCloseTo(0.1, 15);
    expect(travelFraction(25)).toBeCloseTo(0.025, 15);
    expect(zoomSpan(100)).toBeCloseTo(0.5, 15);
    expect(spinSpan(20)).toBeCloseTo((20 * Math.PI) / 180, 15);
  });
});

describe("streak offsets", () => {
  it("spaces each draw's taps by the span over TAPS to the draws still to come, centred", () => {
    expect(TAPS).toBe(16);
    expect(STREAK_DRAWS).toBe(3);
    const last = streakOffsets(32, STREAK_DRAWS - 1, STREAK_DRAWS);
    expect(last).toHaveLength(TAPS);
    expect(last[0]).toBeCloseTo(-7.5 * 2, 12);
    expect(last[TAPS - 1]).toBeCloseTo(7.5 * 2, 12);
    expect(streakOffsets(32, 0, STREAK_DRAWS)[1] - streakOffsets(32, 0, STREAK_DRAWS)[0]).toBeCloseTo(32 / 4096, 15);
  });

  it("composes over the draws to an even comb of TAPS³ offsets across the span", () => {
    const span = 10;
    let sums = [0];
    for (let d = 0; d < STREAK_DRAWS; d++) {
      const offs = streakOffsets(span, d, STREAK_DRAWS);
      sums = sums.flatMap((s) => offs.map((o) => s + o));
    }
    sums.sort((a, b) => a - b);
    expect(sums).toHaveLength(TAPS ** 3);
    const pitch = span / TAPS ** 3;
    for (let i = 1; i < sums.length; i++) expect(sums[i] - sums[i - 1]).toBeCloseTo(pitch, 9);
    expect(sums[0]).toBeCloseTo(-sums[sums.length - 1], 12);
    expect(sums[sums.length - 1]).toBeCloseTo((span - pitch) / 2, 12);
  });
});

describe("zoom and spin taps", () => {
  it("scales a pixel's distance from the centre by e^t along its own ray", () => {
    const [x, y] = zoomTap([30, 10], [10, 20], Math.log(1.5));
    close([x, y], [10 + 20 * 1.5, 20 - 10 * 1.5]);
    expect(zoomTap([10, 20], [10, 20], 0.3)).toEqual([10, 20]);
  });

  it("turns a pixel about the centre by t, keeping its distance", () => {
    const [x, y] = spinTap([20, 10], [10, 10], Math.PI / 2);
    close([x, y], [10, 20]);
    const q = spinTap([17, 3], [10, 10], 0.4);
    expect(Math.hypot(q[0] - 10, q[1] - 10)).toBeCloseTo(Math.hypot(7, -7), 12);
  });
});

describe("cascade", () => {
  it("is a Gaussian of the asked sigma: a spot's variance comes to sigma²", () => {
    const img = fill(129, 129, (x, y) => (x === 64 && y === 64 ? [1, 1, 1] : [0, 0, 0]));
    const sigma = 6;
    const out = cascade(img.data, img.width, img.height, sigma, 6);
    expect(channelSum(out, 0)).toBeCloseTo(1, 9);
    expect(Math.sqrt(varianceX(out, img.width, img.height, 0, 64))).toBeCloseTo(sigma, 0);
  });

  it("leaves a flat field as it is", () => {
    const img = flat(40, 30, [0.3, 0.2, 0.1]);
    const out = cascade(img.data, img.width, img.height, 3, 4);
    close(Array.from(out), Array.from(img.data));
  });
});

describe("the everyday blurs", () => {
  const g = (over: Partial<EffectParams<"gaussian">>) => ({ ...REST.gaussian, ...over });
  const m = (over: Partial<EffectParams<"motion">>) => ({ ...REST.motion, ...over });
  const z = (over: Partial<EffectParams<"zoom">>) => ({ ...REST.zoom, ...over });
  const s = (over: Partial<EffectParams<"spin">>) => ({ ...REST.spin, ...over });
  const scene = fill(48, 32, (x, y) => [0.1 + 0.01 * x, 0.05 + 0.02 * y, (x * y) % 7 === 0 ? 0.8 : 0.2]);

  it("leaves the photo exactly as it is at rest", () => {
    for (const out of [
      applyGaussian(scene, REST.gaussian, 1),
      applyMotion(scene, REST.motion),
      applyZoom(scene, REST.zoom),
      applySpin(scene, REST.spin),
    ]) {
      expect(Array.from(out)).toEqual(Array.from(scene.data));
    }
  });

  it("leaves the photo as it is at Mix 0", () => {
    expect(Array.from(applyGaussian(scene, g({ radius: 40, mixAmount: 0 }), 5))).toEqual(Array.from(scene.data));
    expect(Array.from(applyMotion(scene, m({ travel: 40, mixAmount: 0 })))).toEqual(Array.from(scene.data));
  });

  it("blends the blurred photo over the sharp one by Mix", () => {
    const full = applyGaussian(scene, g({ radius: 60, mixAmount: 100 }), atrousDrawCount(sigmaFraction(60), 10));
    const half = applyGaussian(scene, g({ radius: 60, mixAmount: 50 }), atrousDrawCount(sigmaFraction(60), 10));
    for (let i = 0; i < half.length; i++) expect(half[i]).toBeCloseTo((scene.data[i] + full[i]) / 2, 12);
  });

  it("streaks a spot along the angle only, as a box Distance long", () => {
    const W = 101;
    const H = 41;
    const spot = fill(W, H, (x, y) => (x === 50 && y === 20 ? [1, 1, 1] : [0, 0, 0]));
    const out = applyMotion(spot, m({ travel: 30 }));
    const length = travelFraction(30) * W;
    expect(channelSum(out, 0)).toBeCloseTo(1, 9);
    for (let x = 0; x < W; x++) for (const y of [19, 21]) expect(pixel(out, W, x, y)[0]).toBe(0);
    expect(varianceX(out, W, H, 0, 50)).toBeCloseTo(length ** 2 / 12, 0);

    const upright = applyMotion(spot, m({ travel: 30, angle: 90 }));
    for (let y = 0; y < H; y++) for (const x of [49, 51]) expect(pixel(upright, W, x, y)[0]).toBeCloseTo(0, 12);
  });

  it("leaves a flat field flat, and the zoom and spin centre's own pixel as it is", () => {
    const field = flat(30, 20, [0.4, 0.3, 0.2]);
    for (const out of [applyMotion(field, m({ travel: 50, angle: 30 })), applyZoom(field, z({ amount: 70 })), applySpin(field, s({ angle: 15 }))]) {
      close(Array.from(out), Array.from(field.data));
    }
    const centred = { centreX: (100 * 24.5) / 48, centreY: (100 * 16.5) / 32 };
    close(pixel(applyZoom(scene, z({ amount: 80, ...centred })), 48, 24, 16), pixel(scene.data, 48, 24, 16));
    close(pixel(applySpin(scene, s({ angle: 20, ...centred })), 48, 24, 16), pixel(scene.data, 48, 24, 16));
  });

  it("moves the zoom with its centre", () => {
    const a = applyZoom(scene, z({ amount: 60, centreX: 20, centreY: 30 }));
    const b = applyZoom(scene, z({ amount: 60, centreX: 70, centreY: 60 }));
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });
});

describe("Orton blend", () => {
  it("encodes through the sRGB curve, sign kept, with no ceiling, and back", () => {
    for (const v of [-2, -0.5, -0.001, 0, 0.002, 0.18, 0.5, 1, 3.7]) expect(decode(encode(v))).toBeCloseTo(v, 12);
    expect(encode(0.18)).toBeCloseTo(0.4613561, 6);
    expect(encode(-0.18)).toBeCloseTo(-0.4613561, 6);
  });

  it("soft-lights as the compositing standard does", () => {
    for (const a of [0, 0.1, 0.25, 0.4, 0.8, 1]) expect(softLight(a, 0.5)).toBeCloseTo(a, 15);
    expect(softLight(0.4, 0)).toBeCloseTo(0.4 - 0.4 * 0.6, 15);
    expect(softLight(0.2, 1)).toBeCloseTo(((16 * 0.2 - 12) * 0.2 + 4) * 0.2, 15);
    expect(softLight(0.64, 1)).toBeCloseTo(0.8, 15);
  });

  it("screens as a + b - ab", () => {
    expect(screen(0.3, 0.6)).toBeCloseTo(0.3 + 0.6 - 0.18, 15);
    expect(screen(0, 0.6)).toBeCloseTo(0.6, 15);
  });

  it("blends inside 0…1 and carries what lies past it through", () => {
    expect(blendChannel(1, 1.5, 0.7)).toBeCloseTo(1.5, 15);
    expect(blendChannel(0, 1.5, 0.7)).toBeCloseTo(1.5, 15);
    expect(blendChannel(1, -0.2, 0.3)).toBeCloseTo(0.3 - 0.2, 15);
    expect(blendChannel(0, 0.4, 2)).toBeCloseTo(softLight(0.4, 1), 15);
  });

  const o = (over: Partial<EffectParams<"orton">>) => ({ ...REST.orton, ...over });

  it("is the photo at Mix 0", () => {
    close(ortonPixel([0.2, 0.3, 0.4], [0.9, 0.1, 0.5], o({ mixAmount: 0 })), [0.2, 0.3, 0.4]);
  });

  it("screens or soft-lights the brightened, saturated blur over the photo by Mix", () => {
    const sharp = [0.12, 0.2, 0.05] as const;
    const blurred = [0.1, 0.15, 0.08] as const;
    const p = o({ mixAmount: 100, brightness: 50, saturation: 40, blend: 1 });
    const lifted = blurred.map((v) => v * 2);
    const Y = 0.2126 * lifted[0] + 0.7152 * lifted[1] + 0.0722 * lifted[2];
    const coloured = lifted.map((v) => Y + (v - Y) * 1.4);
    const want = sharp.map((v, i) => decode(screen(encode(v), encode(coloured[i]))));
    close(ortonPixel(sharp, blurred, p), want);

    const half = ortonPixel(sharp, blurred, { ...p, mixAmount: 50 });
    close(half, sharp.map((v, i) => decode((encode(v) + encode(want[i])) / 2)));
  });

  it("deepens the darks and lifts the lights in soft light, and only ever lightens in screen", () => {
    const dark = [0.03, 0.03, 0.03] as const;
    const light = [0.5, 0.5, 0.5] as const;
    const soft = o({ mixAmount: 100, brightness: 0, saturation: 0, blend: 0 });
    expect(ortonPixel(dark, dark, soft)[0]).toBeLessThan(dark[0]);
    expect(ortonPixel(light, light, soft)[0]).toBeGreaterThan(light[0]);
    const scr = { ...soft, blend: 1 };
    expect(ortonPixel(dark, dark, scr)[0]).toBeGreaterThan(dark[0]);
    expect(ortonPixel(light, light, scr)[0]).toBeGreaterThan(light[0]);
  });

  it("applies to an image through the cascade", () => {
    const img = fill(24, 16, (x, y) => [0.05 + 0.02 * x, 0.1, 0.05 + 0.01 * y]);
    const p = o({ mixAmount: 70, blur: 30 });
    const draws = atrousDrawCount(sigmaFraction(30), 10);
    const blurred = cascade(img.data, 24, 16, sigmaFraction(30) * 24, draws);
    const out = applyOrton(img, p, draws);
    close(pixel(out, 24, 5, 7), ortonPixel(pixel(img.data, 24, 5, 7), pixel(blurred, 24, 5, 7), p));
  });
});

// Core counts a reach in shares of the long edge as the share of the photo's
// edge rounded up, and a texel more per draw for the bilinear read.
const inPixels = (extent: number, draws: number) => Math.ceil(extent) + draws;

describe("reach", () => {
  it("covers a cascade's taps: about 3.5 sigma, a texel more per draw", () => {
    for (const [sigma, draws] of [
      [4, 5],
      [100, 10],
      [0.5, 1],
    ]) {
      const reach = inPixels(cascadeExtent(sigma, draws), draws);
      expect(Number.isInteger(reach)).toBe(true);
      expect(reach).toBeGreaterThanOrEqual(3 * sigma);
      expect(reach).toBeLessThanOrEqual(Math.ceil(2 * Math.sqrt(3) * sigma) + draws);
    }
    expect(cascadeExtent(0, 1)).toBe(0);
    expect(cascadeExtent(2 * sigmaFraction(30), 6)).toBeCloseTo(2 * cascadeExtent(sigmaFraction(30), 6), 12);
  });

  it("covers half a streak each way, a texel more per draw", () => {
    expect(inPixels(streakExtent(100), STREAK_DRAWS)).toBe(Math.ceil(50 * (1 - 1 / TAPS ** 3)) + STREAK_DRAWS);
    expect(streakExtent(0)).toBe(0);
    expect(streakExtent(0.04)).toBeCloseTo(streakExtent(100) * 0.0004, 12);
  });
});
