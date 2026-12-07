// The stages on the real renderer. Run via `npm run test:gpu` (test/gpu/run.cjs
// copies this file into a SafeLight checkout and runs it under its headless
// Chromium + SwiftShader rig). What the CPU suite cannot check:
//
//  • core's cascade and the streak passes compile and link on a real GLSL
//    ES 3.00 driver with the host's namespacing, and core's cascade draw keeps
//    to the per-draw fetch budget;
//  • at rest, and with every effect's other controls moved but the effect
//    off, the photo renders bit for bit as without the extension;
//  • each effect matches the CPU model on half-float targets;
//  • a mask's copy blurs inside the mask only;
//  • Gaussian, Orton and Motion on a zoomed view's native window draw what an
//    export of that window draws, so the sigma and the streak are measured
//    against the photo, not the window; Zoom and Spin keep the held size.
//
// The timings it prints are SwiftShader (CPU) numbers, only useful relative
// to each other.

import { describe, expect, it } from "vitest";
import {
  REST,
  applyGaussian,
  applyMotion,
  applyOrton,
  applySpin,
  applyZoom,
  sigmaFraction,
  type EffectParams,
  type Image,
  type Params,
} from "@blurs/model";
import { bagPatch, effectPatch } from "@blurs/params";
import { initRuntime } from "@blurs/rt";
import type { SafelightAPI } from "@blurs/safelight";
import { allStages, stageFor } from "@blurs/stage";
import { fetchBudget } from "@blurs-test/support/fetch-budget";
import { fill, type Rgb } from "@blurs-test/support/scenes";
import { defaultMaskAdjustments, type DevelopParams, type Mask } from "@/catalog/types";
import { encodeCachedPreview } from "@/raw/cache-encode";
import { lumaHalves } from "@/raw/frame-job";
import { halfBits } from "@/raw/half-float";
import { cutWindow, type NativeFrame } from "@/raw/native-frame";
import { derivedUniformEntries } from "@/rendering/stage-derived-uniforms";
import type { Float16Source } from "@/rendering/source-sample";
import { denoiseBag } from "@/rendering/webgl/builtin-denoise";
import { atrousCascade, atrousDrawCount } from "@/rendering/webgl/pass-helpers";
import type { WebGLRenderer } from "@/rendering/webgl/renderer";
import {
  LINEAR_PROBE_PIPELINE,
  type Frame,
  type FloatImage,
  builtinStages,
  floatImage,
  identityParams,
  liveFrame,
  toHalf,
  withRenderer,
} from "@/rendering/webgl/webgl.test-support";

initRuntime({ develop: { passes: { atrousCascade, atrousDrawCount } } } as unknown as SafelightAPI);

const at = (over: { [E in keyof Params]?: Partial<EffectParams<E>> }): Params => ({
  orton: { ...REST.orton, ...over.orton },
  gaussian: { ...REST.gaussian, ...over.gaussian },
  motion: { ...REST.motion, ...over.motion },
  zoom: { ...REST.zoom, ...over.zoom },
  spin: { ...REST.spin, ...over.spin },
});

/** A frame's bag as the app makes it: the edit's keys, and what each stage
 *  works out for the photo and each mask copy. */
function frameBag(p: Params, masks: Mask[] = []): Record<string, unknown> {
  const bag = bagPatch(p);
  return { ...bag, ...derivedUniformEntries(allStages(), masks, bag) };
}

// ── Scene ────────────────────────────────────────────────────────────────────

/** A darker field with a gentle gradient, discs of grey and colour, a bright
 *  bar and fine stripes, so every blur has edges to move. Peaks stay at 0.5. */
function scene(w: number, h: number): Image {
  const discs: [number, number, number, Rgb][] = [
    [0.22 * w, 0.3 * h, 0.05 * w, [0.5, 0.5, 0.5]],
    [0.7 * w, 0.25 * h, 0.04 * w, [0.45, 0.2, 0.1]],
    [0.5 * w, 0.72 * h, 0.07 * w, [0.15, 0.3, 0.45]],
  ];
  return fill(w, h, (x, y) => {
    for (const [cx, cy, r, v] of discs) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return v;
    if (y > 0.88 * h && y < 0.92 * h && x > 0.1 * w && x < 0.6 * w) return [0.45, 0.45, 0.4];
    if (x > 0.8 * w && x < 0.95 * w && y > 0.45 * h && y < 0.8 * h) return Math.floor(x / 3) % 2 === 0 ? [0.4, 0.38, 0.3] : [0.05, 0.05, 0.06];
    const field = 0.06 + 0.08 * (x / w) + 0.04 * (y / h);
    return [field, field * 0.95, field * 0.85];
  });
}

const toFloatImage = (img: Image) =>
  floatImage(img.width, img.height, (x, y) => {
    const i = (y * img.width + x) * 3;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  });

/** float32 → binary16 → float32, round to nearest even: the source upload is
 *  RGBA16F, so this is the value the GPU actually receives. */
function f16round(v: number): number {
  if (v === 0 || !Number.isFinite(v)) return v;
  const sign = v < 0 ? -1 : 1;
  const a = Math.abs(v);
  const e = Math.floor(Math.log2(a));
  const stepSize = Math.pow(2, Math.max(e, -14) - 10);
  const q = a / stepSize;
  const f = Math.floor(q);
  const frac = q - f;
  const r = frac > 0.5 || (frac === 0.5 && f % 2 === 1) ? f + 1 : f;
  return sign * r * stepSize;
}

// ── Reference and comparison ─────────────────────────────────────────────────

type Model = (img: Image) => Float64Array;

function reference(img: Image, model: Model): { input: Float64Array; output: Float64Array } {
  const input = img.data.map(f16round);
  return { input, output: model({ ...img, data: input }) };
}

interface Comparison {
  rmse: number;
  changeRms: number;
  max: number;
  clipped: number;
  outliers: number;
  worst: string;
}

// Beyond these the probe pipeline's knee and clamp make a sample incomparable.
const CLIP_LO = 0.002;
const CLIP_HI = 0.8;

/** The GPU's change against the model's, over the columns `inside` picks. */
function compare(
  on: Frame,
  off: Frame,
  ref: { input: Float64Array; output: Float64Array },
  w: number,
  inside = (_x: number) => true,
): Comparison {
  let n = 0;
  let se = 0;
  let change = 0;
  let count = 0;
  let clipped = 0;
  let max = 0;
  let outliers = 0;
  let worst = "";
  for (let p = 0; p < on.width * on.height; p++) {
    if (!inside(p % w)) continue;
    n++;
    const out = [ref.output[p * 3], ref.output[p * 3 + 1], ref.output[p * 3 + 2]];
    if (out.some((v) => v < CLIP_LO || v > CLIP_HI)) {
      clipped++;
      continue;
    }
    for (let ch = 0; ch < 3; ch++) {
      const g = on.data[p * 4 + ch] - off.data[p * 4 + ch];
      const r = out[ch] - ref.input[p * 3 + ch];
      const e = g - r;
      se += e * e;
      change += r * r;
      count++;
      if (Math.abs(e) > 0.01) outliers++;
      if (Math.abs(e) > max) {
        max = Math.abs(e);
        worst = `x=${p % w} y=${Math.floor(p / w)} ch=${ch} in=${ref.input[p * 3 + ch].toFixed(4)} ref=${out[ch].toFixed(4)} gpu=${on.data[p * 4 + ch].toFixed(4)} off=${off.data[p * 4 + ch].toFixed(4)}`;
      }
    }
  }
  return {
    rmse: Math.sqrt(se / Math.max(1, count)),
    changeRms: Math.sqrt(change / Math.max(1, count)),
    max,
    clipped: clipped / n,
    outliers,
    worst,
  };
}

const MAX_ERROR_FRACTION = 0.02;
const MAX_ERROR_FLOOR = 1e-4;

function expectMatch(name: string, s: Comparison, ms?: number): void {
  console.log(
    `[blurs-gpu] ${name}: ${ms === undefined ? "" : `${ms.toFixed(0)} ms; `}model change rms ${s.changeRms.toExponential(2)}; ` +
      `error rms ${s.rmse.toExponential(2)} (${((100 * s.rmse) / s.changeRms).toFixed(2)}%), ` +
      `max ${s.max.toExponential(2)}, ${s.outliers} outliers, ${(100 * s.clipped).toFixed(2)}% clipped; worst ${s.worst}`,
  );
  expect(s.changeRms).toBeGreaterThan(1e-3);
  expect(s.clipped).toBeLessThan(0.1);
  expect(s.outliers).toBe(0);
  expect(s.rmse).toBeLessThan(Math.max(s.changeRms * MAX_ERROR_FRACTION, MAX_ERROR_FLOOR));
}

function expectBitExact(a: Frame | null, b: Frame | null): void {
  expect(a).not.toBeNull();
  expect(b).not.toBeNull();
  let differing = 0;
  for (let i = 0; i < a!.data.length; i++) if (a!.data[i] !== b!.data[i]) differing++;
  expect(differing).toBe(0);
}

const CURRENT = { processVersion: 2 } as const;
const cascadeDraws = (size: number) => atrousDrawCount(sigmaFraction(size), 10);

const CASES: [string, Params, Model][] = [
  ["gaussian", at({ gaussian: { radius: 45 } }), (img) => applyGaussian(img, { radius: 45, mixAmount: 100 }, cascadeDraws(45))],
  ["gaussian at half mix", at({ gaussian: { radius: 25, mixAmount: 50 } }), (img) => applyGaussian(img, { radius: 25, mixAmount: 50 }, cascadeDraws(25))],
  ["orton, soft light", at({ orton: { mixAmount: 80 } }), (img) => applyOrton(img, { ...REST.orton, mixAmount: 80 }, cascadeDraws(REST.orton.blur))],
  [
    "orton, screen, dimmed and muted",
    at({ orton: { mixAmount: 60, blend: 1, blur: 60, brightness: -40, saturation: -50 } }),
    (img) => applyOrton(img, { blur: 60, brightness: -40, saturation: -50, mixAmount: 60, blend: 1 }, cascadeDraws(60)),
  ],
  ["motion, level", at({ motion: { travel: 40 } }), (img) => applyMotion(img, { travel: 40, angle: 0, mixAmount: 100 })],
  ["motion, rising", at({ motion: { travel: 60, angle: 30 } }), (img) => applyMotion(img, { travel: 60, angle: 30, mixAmount: 100 })],
  ["motion, falling", at({ motion: { travel: 30, angle: -60, mixAmount: 70 } }), (img) => applyMotion(img, { travel: 30, angle: -60, mixAmount: 70 })],
  [
    "zoom, off centre",
    at({ zoom: { amount: 60, centreX: 35, centreY: 60 } }),
    (img) => applyZoom(img, { amount: 60, centreX: 35, centreY: 60, mixAmount: 100 }),
  ],
  [
    "spin, off centre",
    at({ spin: { angle: 12, centreX: 60, centreY: 40 } }),
    (img) => applySpin(img, { angle: 12, centreX: 60, centreY: 40, mixAmount: 100 }),
  ],
];

// A linear gradient whose step sits at u = 0.5: the right half is covered.
const RIGHT_HALF: Mask["components"][number] = {
  id: "right",
  kind: "linear",
  mode: "add",
  invert: false,
  linear: { x0: 0.5, y0: 0, x1: 0.5001, y1: 0 },
};

describe("Blurs stages on the real renderer", () => {
  const W = 256;
  const H = 256;
  const SCENE = scene(W, H);
  const SCENE_IMAGE = toFloatImage(SCENE);

  it("keeps core's cascade draw within the per-draw fetch budget", () => {
    for (const e of ["orton", "gaussian"] as const) {
      const pass = stageFor(e).passes?.[0];
      expect(fetchBudget(pass?.glsl ?? "", pass?.helpers ?? ""), e).toBe(26);
    }
  });

  it("is a bit-exact no-op at rest, also with every effect's other controls moved", () => {
    const bare = withRenderer({ stages: builtinStages(), pipeline: LINEAR_PROBE_PIPELINE }, (r) => {
      r.setImage(SCENE_IMAGE);
      r.setParams(identityParams(CURRENT));
      return r.captureFloatFrame();
    });
    const idle = withRenderer({ stages: [...builtinStages(), ...allStages()], pipeline: LINEAR_PROBE_PIPELINE }, (r) => {
      r.setImage(SCENE_IMAGE);
      r.setParams(identityParams(CURRENT));
      r.setContributedParams({});
      const empty = r.captureFloatFrame();
      r.setContributedParams(frameBag(REST));
      const rest = r.captureFloatFrame();
      r.setContributedParams(
        frameBag(
          at({
            orton: { blur: 80, brightness: 60, saturation: -30, blend: 1 },
            gaussian: { radius: 0, mixAmount: 40 },
            motion: { travel: 50, mixAmount: 0 },
            zoom: { amount: 0, centreX: 10 },
            spin: { angle: 10, mixAmount: 0 },
          }),
        ),
      );
      const moved = r.captureFloatFrame();
      return { empty, rest, moved };
    });
    expectBitExact(idle.empty, bare);
    expectBitExact(idle.rest, bare);
    expectBitExact(idle.moved, bare);
  });

  it("matches the model for every effect", () => {
    withRenderer({ stages: [...builtinStages(), ...allStages()], pipeline: LINEAR_PROBE_PIPELINE }, (renderer) => {
      renderer.setImage(SCENE_IMAGE);
      renderer.setParams(identityParams(CURRENT));
      renderer.setContributedParams(frameBag(REST));
      const off = renderer.captureFloatFrame();
      expect(off).not.toBeNull();
      expect([off!.width, off!.height]).toEqual([W, H]);
      for (const [name, p, model] of CASES) {
        renderer.setContributedParams(frameBag(p));
        const t0 = performance.now();
        const on = renderer.captureFloatFrame();
        const ms = performance.now() - t0;
        expect(on).not.toBeNull();
        expectMatch(name, compare(on!, off!, reference(SCENE, model), W), ms);
      }
    });
  });

  it("matches the model on a frame that isn't square, the long edge across", () => {
    const w = 160;
    const h = 96;
    const small = scene(w, h);
    const frames = withRenderer({ stages: [...builtinStages(), ...allStages()], pipeline: LINEAR_PROBE_PIPELINE }, (renderer) => {
      renderer.setImage(toFloatImage(small));
      renderer.setParams(identityParams(CURRENT));
      renderer.setContributedParams(frameBag(REST));
      const off = renderer.captureFloatFrame();
      const shots = [CASES[0], CASES[5], CASES[7]].map(([name, p, model]) => {
        renderer.setContributedParams(frameBag(p));
        return { name, model, on: renderer.captureFloatFrame() };
      });
      return { off, shots };
    });
    for (const { name, model, on } of frames.shots) expectMatch(`${w}x${h} ${name}`, compare(on!, frames.off!, reference(small, model), w));
  });

  it("blurs a mask's copy inside the mask, and leaves the photo's own everywhere else", () => {
    const params = at({ gaussian: { radius: 45 } });
    const mask: Mask = {
      id: "m",
      name: "Mask",
      visible: true,
      invert: false,
      opacity: 100,
      adj: defaultMaskAdjustments(),
      panels: ["blurs.panel"],
      bag: effectPatch("gaussian", params.gaussian),
      components: [RIGHT_HALF],
    };
    withRenderer({ stages: [...builtinStages(), ...allStages()], pipeline: LINEAR_PROBE_PIPELINE }, (renderer) => {
      renderer.setImage(SCENE_IMAGE);
      renderer.setContributedParams(frameBag(REST));
      renderer.setParams(identityParams(CURRENT));
      const off = renderer.captureFloatFrame();
      renderer.setContributedParams(frameBag(REST, [mask]));
      renderer.setParams(identityParams({ ...CURRENT, masks: [mask] }));
      const on = renderer.captureFloatFrame();
      expect(off).not.toBeNull();
      expect(on).not.toBeNull();
      const left = (x: number) => x < W / 2 - 1;
      const right = (x: number) => x > W / 2 + 2;
      for (let p = 0; p < W * H; p++) {
        if (!left(p % W)) continue;
        for (let ch = 0; ch < 3; ch++) expect(on!.data[p * 4 + ch]).toBe(off!.data[p * 4 + ch]);
      }
      expectMatch("masked gaussian", compare(on!, off!, reference(SCENE, CASES[0][2]), W, right));
    });
  });
});

// ── The zoomed view's native window ──────────────────────────────────────────
// As core's native-window.webgl.test.ts lays it out: a RAW-like half-float
// photo held at a 128-px preview, a zoomed view at native 1:1 over its middle,
// and the window the renderer asks for cut from the native frame. The oracle
// is the export of that window: the native frame drawn as the source.

// The native frame's size: the renderer measures the stages' reach, in
// shares of the long edge, against it.
const NATIVE_W = 256;
const NATIVE_H = 192;
const KEY = "photo:0";
const IMAGE: FloatImage = floatImage(NATIVE_W, NATIVE_H, (x, y) => {
  const ramp = 0.12 + 0.5 * (x / NATIVE_W) + 0.1 * (y / NATIVE_H);
  const bar = (x >= 100 && x < 108) || (y >= 90 && y < 94) ? 2.2 : 1;
  const v = ramp * bar * ((x + y) % 2 === 0 ? 1.25 : 0.75);
  return [toHalf(v * 1.05), toHalf(v), toHalf(v * 0.92)];
});

function nativeFrameOf(image: FloatImage): NativeFrame {
  const rgb = new Uint16Array(image.width * image.height * 3);
  for (let p = 0; p < image.width * image.height; p++) {
    for (let c = 0; c < 3; c++) rgb[p * 3 + c] = halfBits(image.data[p * 4 + c]);
  }
  return { data: lumaHalves(image.data), width: image.width, height: image.height, rgb };
}

const NATIVE = nativeFrameOf(IMAGE);

function base(): Float16Source {
  const preview = encodeCachedPreview(IMAGE.data, NATIVE_W, NATIVE_H, 128);
  return { kind: "float16", data: preview.data, width: preview.width, height: preview.height, fullWidth: NATIVE_W, fullHeight: NATIVE_H };
}

const ROI = { x: 0.25, y: 0.375, w: 0.25, h: 0.25 };
const OUT = { w: 64, h: 48 };
const NEUTRAL: DevelopParams = identityParams({ processVersion: 2 });

interface Frame8 {
  data: Uint8Array;
  width: number;
  height: number;
}

const frame8 = (r: WebGLRenderer): Frame8 => ({ data: liveFrame(r), width: r.bufferWidth, height: r.bufferHeight });

function withDeveloper<T>(fn: (r: WebGLRenderer) => T): T {
  return withRenderer({ stages: [...builtinStages(2), ...allStages()] }, (r) => {
    r.keepNativeFrame = true;
    return fn(r);
  });
}

function show(r: WebGLRenderer, bag: Record<string, unknown>): void {
  r.uploadSource(KEY, base());
  r.setParams(NEUTRAL);
  r.setContributedParams({ ...denoiseBag(NEUTRAL), ...bag });
  r.setViewport(ROI, OUT.w, OUT.h);
}

/** The settled window frame and the native pixels its cut covers. */
function windowFrame(bag: Record<string, unknown>): { frame: Frame8; cutWidth: number } {
  return withDeveloper((r) => {
    show(r, bag);
    expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
    r.render();
    expect(r.windowWanted).toBe(true);
    const want = r.requestWindow();
    if (!want) throw new Error("no window request");
    const cut = cutWindow(NATIVE, want);
    if (!cut) throw new Error("no cut");
    expect(r.setWindowSource(want.request, cut)).toBe("taken");
    let frame = frame8(r);
    for (let i = 0; i < 16 && r.prepassPending; i++) frame = frame8(r);
    expect(r.prepassPending).toBe(false);
    return { frame, cutWidth: cut.width };
  });
}

function oracleFrame(bag: Record<string, unknown>, size: { w: number; h: number }): Frame8 {
  return withDeveloper((r) => {
    r.uploadSource("native", IMAGE, Math.max(NATIVE_W, NATIVE_H));
    r.setParams(NEUTRAL);
    r.setContributedParams({ ...denoiseBag(NEUTRAL), ...bag });
    r.setViewport(ROI, size.w, size.h);
    return frame8(r);
  });
}

function compare8(a: Frame8, b: Frame8): { worst: number; beyondOne: number; differing: number } {
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let worst = 0;
  let beyondOne = 0;
  let differing = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a.data[i + c] - b.data[i + c]);
      worst = Math.max(worst, d);
      if (d > 1) beyondOne++;
      if (d > 0) differing++;
    }
  }
  return { worst, beyondOne, differing };
}

const WINDOWED: [string, Params][] = [
  ["gaussian", at({ gaussian: { radius: 50 } })],
  ["orton", at({ orton: { mixAmount: 100, blur: 30, blend: 1 } })],
  ["motion", at({ motion: { travel: 60, angle: 25 } })],
];

describe("a settled zoomed window is the export of that window", () => {
  for (const [name, p] of WINDOWED) {
    it(name, () => {
      const bag = frameBag(p);
      const { frame, cutWidth } = windowFrame(bag);
      expect(cutWidth).toBeLessThan(NATIVE_W);
      const oracle = oracleFrame(bag, { w: frame.width, h: frame.height });
      const plain = oracleFrame(frameBag(REST), { w: frame.width, h: frame.height });
      const toOracle = compare8(frame, oracle);
      console.info(`[blurs-gpu] window ${name} ${frame.width}x${frame.height} (cut ${cutWidth} px wide): worst ${toOracle.worst}, beyond one ${toOracle.beyondOne}`);
      expect([frame.width, frame.height]).toEqual([OUT.w, OUT.h]);
      expect(toOracle.worst).toBeLessThanOrEqual(2);
      expect(toOracle.beyondOne).toBeLessThan(OUT.w * OUT.h * 3 * 0.02);
      expect(compare8(oracle, plain).differing).toBeGreaterThan(OUT.w * OUT.h);
    });
  }

  it("keeps the held size for Zoom and Spin", () => {
    for (const p of [at({ zoom: { amount: 50 } }), at({ spin: { angle: 10 } })]) {
      withDeveloper((r) => {
        show(r, frameBag(p));
        expect(r.setNativeFrame(KEY, NATIVE)).toBe(true);
        r.render();
        expect(r.windowWanted).toBe(false);
        expect(r.requestWindow()).toBeNull();
      });
    }
  });
});
