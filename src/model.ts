// The maths, pure. Each effect has its own controls and its own stage:
//
//  • Gaussian and Orton blur by a cascade of dilated B3-spline kernels to a
//    Gaussian whose sigma is a share of the photo's long edge (core's à trous
//    cascade draws it on the GPU; `cascade` below is the same tap for tap).
//  • Motion, Zoom and Spin are box streaks drawn as a comb: STREAK_DRAWS draws
//    of TAPS taps each, every draw's spacing TAPS times the last one's, which
//    compose to TAPS³ evenly spaced samples across the streak. Motion's taps
//    step along a line, Zoom's along each pixel's ray from the centre in log
//    scale, and Spin's around the centre in angle.
//  • Orton lays a brightened, saturated blur of the photo over it in soft
//    light or screen, in the sRGB curve's values, by Mix.
//
// Images are RGB planes read the way the GPU reads a LINEAR / CLAMP_TO_EDGE
// texture, so the SwiftShader run can hold the stages to this reference.

export const CONTROLS = {
  orton: ["blur", "brightness", "saturation", "mixAmount", "blend"],
  gaussian: ["radius", "mixAmount"],
  motion: ["travel", "angle", "mixAmount"],
  zoom: ["amount", "centreX", "centreY", "mixAmount"],
  spin: ["angle", "centreX", "centreY", "mixAmount"],
} as const;

export type Effect = keyof typeof CONTROLS;
export type Control<E extends Effect> = (typeof CONTROLS)[E][number];
export type EffectParams<E extends Effect> = Record<Control<E>, number>;
export type Params = { [E in Effect]: EffectParams<E> };

export const EFFECTS: readonly Effect[] = ["orton", "gaussian", "motion", "zoom", "spin"];

/** Orton's blend: 0 soft light, 1 screen. */
export const SOFT_LIGHT = 0;
export const SCREEN = 1;
/** The two blends as the panel names them, by stored value. */
export const BLEND_LABELS: readonly string[] = ["Soft light", "Screen"];

export const REST: Params = {
  orton: { blur: 40, brightness: 25, saturation: 20, mixAmount: 0, blend: SOFT_LIGHT },
  gaussian: { radius: 0, mixAmount: 100 },
  motion: { travel: 0, angle: 0, mixAmount: 100 },
  zoom: { amount: 0, centreX: 50, centreY: 50, mixAmount: 100 },
  spin: { angle: 0, centreX: 50, centreY: 50, mixAmount: 100 },
};

export const B3: readonly number[] = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
/** The cascade's sigma at Blur or Radius 100, as a fraction of the long edge. */
export const SIGMA_MAX = 0.05;
/** The most draws a cascade takes. */
export const MAX_DRAWS = 10;
/** Taps per streak draw. */
export const TAPS = 16;
export const STREAK_DRAWS = 3;
/** Motion's length at Distance 100, as a fraction of the long edge. */
export const TRAVEL_MAX = 0.1;
/** Zoom's spread of scales at Amount 100, in natural-log units: from e^-0.25 to e^0.25. */
export const ZOOM_SPAN = 0.5;
/** Spin's turn at its largest Angle, in degrees. */
export const SPIN_MAX = 20;
/** Orton's Brightness 100 in stops. */
export const BRIGHTNESS_STOPS = 2;
export const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

export type Rgb = readonly [number, number, number];

/** The cascade's sigma as a fraction of the long edge: the square of the
 *  slider, so the small blurs get the slider's fine end. */
export function sigmaFraction(size: number): number {
  const t = size / 100;
  return SIGMA_MAX * t * t;
}

export function travelFraction(travel: number): number {
  return (TRAVEL_MAX * travel) / 100;
}

export function zoomSpan(amount: number): number {
  return (ZOOM_SPAN * amount) / 100;
}

export function spinSpan(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Whether the effect changes the photo: its own amount and its Mix are up
 *  (Orton's Mix alone, since even an unblurred copy blends). */
export function active<E extends Effect>(effect: E, p: EffectParams<E>): boolean {
  const v = p as Readonly<Record<string, number>>;
  if (v.mixAmount <= 0) return false;
  switch (effect) {
    case "orton":
      return true;
    case "gaussian":
      return v.radius > 0;
    case "motion":
      return v.travel > 0;
    case "zoom":
      return v.amount > 0;
    case "spin":
      return v.angle > 0;
  }
  return false;
}

// ── Kernels ──────────────────────────────────────────────────────────────────

/** The finest step of a cascade of `draws` dilated B3 blurs with this sigma:
 *  level k dilates it by 2^k, and the variances sum to sigma². */
export function baseStep(sigma: number, draws: number): number {
  return sigma / Math.sqrt((4 ** draws - 1) / 3);
}

/** The offsets of draw `draw` of a streak `span` long: TAPS of them, centred,
 *  spaced by the span over TAPS to the draws still to come. */
export function streakOffsets(span: number, draw: number, draws: number): number[] {
  const spacing = span / TAPS ** (draws - draw);
  return Array.from({ length: TAPS }, (_, i) => (i - (TAPS - 1) / 2) * spacing);
}

/** Pixel position `p` scaled about the centre `c` by e^t. */
export function zoomTap(p: readonly [number, number], c: readonly [number, number], t: number): [number, number] {
  const s = Math.exp(t);
  return [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s];
}

/** Pixel position `p` turned about the centre `c` by t radians. */
export function spinTap(p: readonly [number, number], c: readonly [number, number], t: number): [number, number] {
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  return [c[0] + dx * cos - dy * sin, c[1] + dx * sin + dy * cos];
}

/** How far a cascade of this sigma moves information each way, in sigma's
 *  units: its two outer taps a draw. The bilinear read's texel a draw is
 *  core's to add, with the rounding to whole pixels. */
export function cascadeExtent(sigma: number, draws: number): number {
  return 2 * baseStep(sigma, draws) * (2 ** draws - 1);
}

/** How far a streak `length` long moves information each way, in its units. */
export function streakExtent(length: number): number {
  let extent = 0;
  for (let d = 0; d < STREAK_DRAWS; d++) extent += Math.max(...streakOffsets(length, d, STREAK_DRAWS));
  return extent;
}

// ── Orton's blend ────────────────────────────────────────────────────────────

/** The sRGB curve, extended both ways: sign kept, no ceiling. */
export function encode(v: number): number {
  const a = Math.abs(v);
  const e = a >= 0.0031308 ? 1.055 * a ** (1 / 2.4) - 0.055 : 12.92 * a;
  return Math.sign(v) * e;
}

export function decode(v: number): number {
  const a = Math.abs(v);
  const d = a >= 0.04045 ? ((a + 0.055) / 1.055) ** 2.4 : a / 12.92;
  return Math.sign(v) * d;
}

/** Soft light of `b` over `a`, both in 0…1, as the W3C Compositing and
 *  Blending specification defines it. */
export function softLight(a: number, b: number): number {
  if (b <= 0.5) return a - (1 - 2 * b) * a * (1 - a);
  const d = a <= 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(a);
  return a + (2 * b - 1) * (d - a);
}

export function screen(a: number, b: number): number {
  return a + b - a * b;
}

const unit = (v: number) => Math.min(Math.max(v, 0), 1);

/** One channel of the blend inside 0…1, where both modes are defined; what
 *  the photo holds past that range is carried through unchanged. */
export function blendChannel(mode: number, a: number, b: number): number {
  const ac = unit(a);
  const bc = unit(b);
  return (mode > 0.5 ? screen(ac, bc) : softLight(ac, bc)) + (a - ac);
}

/** A pixel of the photo with the Orton copy laid over it: the blurred pixel
 *  brightened by Brightness stops and its colour scaled about its luminance
 *  by Saturation, blended over the sharp one in the sRGB curve's values, by
 *  Mix. */
export function ortonPixel(sharp: Rgb, blurred: Rgb, p: EffectParams<"orton">): Rgb {
  const gain = 2 ** ((p.brightness / 100) * BRIGHTNESS_STOPS);
  const lifted = blurred.map((v) => v * gain);
  const Y = LUMA[0] * lifted[0] + LUMA[1] * lifted[1] + LUMA[2] * lifted[2];
  const sat = 1 + p.saturation / 100;
  const m = p.mixAmount / 100;
  const out = sharp.map((v, i) => {
    const a = encode(v);
    const r = blendChannel(p.blend, a, encode(Y + (lifted[i] - Y) * sat));
    return decode(a * (1 - m) + r * m);
  });
  return [out[0], out[1], out[2]];
}

// ── Images ───────────────────────────────────────────────────────────────────

export interface Image {
  /** RGB interleaved, top-down rows. */
  data: Float64Array;
  width: number;
  height: number;
}

/** One channel of an RGB plane at index position (px, py): bilinear between
 *  the four nearest texel centres, positions past the edge held at the edge. */
function bilinear(data: Float64Array, width: number, height: number, ch: number, px: number, py: number): number {
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const fx = px - x0;
  const fy = py - y0;
  const cx = (x: number) => (x < 0 ? 0 : x >= width ? width - 1 : x);
  const cy = (y: number) => (y < 0 ? 0 : y >= height ? height - 1 : y);
  const at = (x: number, y: number) => data[(cy(y) * width + cx(x)) * 3 + ch];
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

/** The cascade: `draws` passes of the 5×5 B3 kernel, each at twice the step
 *  of the last, from the finest step `baseStep(sigma, draws)`. */
export function cascade(plane: Float64Array, width: number, height: number, sigma: number, draws: number): Float64Array {
  let level = plane;
  const base = baseStep(sigma, draws);
  for (let k = 0; k < draws; k++) {
    const s = base * 2 ** k;
    const next = new Float64Array(plane.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              sum += B3[dx + 2] * B3[dy + 2] * bilinear(level, width, height, ch, x + dx * s, y + dy * s);
            }
          }
          next[i + ch] = sum;
        }
      }
    }
    level = next;
  }
  return level;
}

/** A streak of `span`: each draw averages TAPS reads of the last at the index
 *  positions `tap` gives for each pixel (its texel-centre position) and offset. */
function streak(
  img: Image,
  span: number,
  tap: (p: readonly [number, number], t: number) => readonly [number, number],
): Float64Array {
  const { width, height } = img;
  let level = img.data;
  for (let d = 0; d < STREAK_DRAWS; d++) {
    const offsets = streakOffsets(span, d, STREAK_DRAWS);
    const next = new Float64Array(level.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        for (const t of offsets) {
          const [qx, qy] = tap([x + 0.5, y + 0.5], t);
          for (let ch = 0; ch < 3; ch++) next[i + ch] += bilinear(level, width, height, ch, qx - 0.5, qy - 0.5) / TAPS;
        }
      }
    }
    level = next;
  }
  return level;
}

/** `blurred` over `sharp` by Mix (0…100), as GLSL's mix() lays it. */
function blendBy(sharp: Float64Array, blurred: Float64Array, mixAmount: number): Float64Array {
  const m = mixAmount / 100;
  return sharp.map((v, i) => v * (1 - m) + blurred[i] * m);
}

const longEdge = (img: Image) => Math.max(img.width, img.height);
const centreOf = (img: Image, p: { centreX: number; centreY: number }): [number, number] => [
  (p.centreX / 100) * img.width,
  (p.centreY / 100) * img.height,
];

export function applyGaussian(img: Image, p: EffectParams<"gaussian">, draws: number): Float64Array {
  if (!active("gaussian", p)) return img.data.slice();
  const blurred = cascade(img.data, img.width, img.height, sigmaFraction(p.radius) * longEdge(img), draws);
  return blendBy(img.data, blurred, p.mixAmount);
}

export function applyOrton(img: Image, p: EffectParams<"orton">, draws: number): Float64Array {
  if (!active("orton", p)) return img.data.slice();
  const blurred = cascade(img.data, img.width, img.height, sigmaFraction(p.blur) * longEdge(img), draws);
  const out = new Float64Array(img.data.length);
  for (let i = 0; i < out.length; i += 3) {
    const px = ortonPixel([img.data[i], img.data[i + 1], img.data[i + 2]], [blurred[i], blurred[i + 1], blurred[i + 2]], p);
    out.set(px, i);
  }
  return out;
}

export function applyMotion(img: Image, p: EffectParams<"motion">): Float64Array {
  if (!active("motion", p)) return img.data.slice();
  const a = (p.angle * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = -Math.sin(a);
  const blurred = streak(img, travelFraction(p.travel) * longEdge(img), (q, t) => [q[0] + dx * t, q[1] + dy * t]);
  return blendBy(img.data, blurred, p.mixAmount);
}

export function applyZoom(img: Image, p: EffectParams<"zoom">): Float64Array {
  if (!active("zoom", p)) return img.data.slice();
  const c = centreOf(img, p);
  return blendBy(img.data, streak(img, zoomSpan(p.amount), (q, t) => zoomTap(q, c, t)), p.mixAmount);
}

export function applySpin(img: Image, p: EffectParams<"spin">): Float64Array {
  if (!active("spin", p)) return img.data.slice();
  const c = centreOf(img, p);
  return blendBy(img.data, streak(img, spinSpan(p.angle), (q, t) => spinTap(q, c, t)), p.mixAmount);
}
