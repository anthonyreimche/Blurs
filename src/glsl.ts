// The GPU side of model.ts, formatted from its constants. Uniform keys are
// rewritten by whole-identifier replace, so the bodies name `travel`,
// `angle`, `amount`, `centreX`, `centreY`, `mixAmount`, `blend`, `brightness`,
// `saturation`, `radius`, `blur` and `draws` only as those params. Every
// helper is prefixed `blurs`.
//
// The passes measure the photo, not the pass: on a zoomed view's window the
// pass covers uPassRect of the photo, so the photo's own size in pass texels
// is the pass's size over uPassRect.zw. The streak draws build their spacings
// from highp float locals: radeonsi runs mediump as fp16, and the pass ints
// are mediump.

import { BRIGHTNESS_STOPS, LUMA, SIGMA_MAX, TAPS, TRAVEL_MAX, ZOOM_SPAN } from "./model";

/** A GLSL float literal that always carries a decimal point, so integers do
 *  not become int literals and exponents stay valid. */
export function glslLiteral(v: number): string {
  const s = v.toPrecision(10);
  if (/e/i.test(s)) {
    const [mantissa, exponent] = s.split(/e/i);
    const m = mantissa.includes(".") ? mantissa : `${mantissa}.0`;
    return `${m}e${Number(exponent)}`;
  }
  return s.includes(".") ? s : `${s}.0`;
}

const lit = glslLiteral;

/** Helpers core's cascade gets: the sigma as a share of the photo's long
 *  edge, and how that edge compares with the pass's own (1 on the whole
 *  photo), since core's cascade measures sigma against the pass. */
export const CASCADE_HELPERS = `
float blursSigma(float size) { float t = size * 0.01; return ${lit(SIGMA_MAX)} * t * t; }
float blursPhotoScale() {
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  return max(full.x, full.y) / max(res.x, res.y);
}
`;

/** Core's cascade sigma for the size uniform `size`. */
export const cascadeSigma = (size: string): string => `blursSigma(${size}) * blursPhotoScale()`;

const SPACING = `exp2(${lit(-Math.log2(TAPS))} * (drawCount - drawIndex))`;
const TAP = `(float(i) - ${lit((TAPS - 1) / 2)})`;
const DRAW = `
  float drawCount = float(uPassCount);
  float drawIndex = float(uPassIndex);`;

export const MOTION_PASS = `
{
  vec2 res = 1.0 / uTexel;
  float edge = max(res.x / uPassRect.z, res.y / uPassRect.w);${DRAW}
  float spacing = travel * ${lit(TRAVEL_MAX / 100)} * edge * ${SPACING};
  float a = radians(angle);
  vec2 stride = vec2(cos(a), -sin(a)) * spacing * uTexel;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${TAPS}; i++) {
    sum += readPrev(vUv + ${TAP} * stride);
  }
  c = sum * ${lit(1 / TAPS)};
}
`;

/** Zoom and Spin: the pixel and the centre in the photo's texels, and each
 *  tap's photo position back to this pass's UV. */
const AROUND_CENTRE = `
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  vec2 centre = vec2(centreX, centreY) * 0.01 * full;
  vec2 offset = sourceUv(vUv) * full - centre;${DRAW}`;

const READ_TAP = "readPrev((q / full - uPassRect.xy) / uPassRect.zw)";

export const ZOOM_PASS = `
{${AROUND_CENTRE}
  float spacing = amount * ${lit(ZOOM_SPAN / 100)} * ${SPACING};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${TAPS}; i++) {
    vec2 q = centre + offset * exp(${TAP} * spacing);
    sum += ${READ_TAP};
  }
  c = sum * ${lit(1 / TAPS)};
}
`;

export const SPIN_PASS = `
{${AROUND_CENTRE}
  float spacing = radians(angle) * ${SPACING};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${TAPS}; i++) {
    float t = ${TAP} * spacing;
    float co = cos(t);
    float si = sin(t);
    vec2 q = centre + vec2(offset.x * co - offset.y * si, offset.x * si + offset.y * co);
    sum += ${READ_TAP};
  }
  c = sum * ${lit(1 / TAPS)};
}
`;

/** The blurred photo over the sharp one by Mix. */
export const MIX_INLINE = `
{
  if (mixAmount > 0.0 && draws > 0.5) {
    lin = mix(lin, stageResult, mixAmount * 0.01);
  }
}
`;

/** The sRGB curve both ways, sign kept and no ceiling, and the two blends
 *  inside 0…1 (soft light as the W3C Compositing and Blending specification
 *  defines it). */
export const ORTON_HELPERS = `
vec3 blursEncode(vec3 v) {
  vec3 a = abs(v);
  return sign(v) * mix(a * 12.92, 1.055 * pow(a, vec3(${lit(1 / 2.4)})) - 0.055, step(vec3(0.0031308), a));
}
vec3 blursDecode(vec3 v) {
  vec3 a = abs(v);
  return sign(v) * mix(a / 12.92, pow((a + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), a));
}
vec3 blursScreen(vec3 a, vec3 b) { return a + b - a * b; }
vec3 blursSoftLight(vec3 a, vec3 b) {
  vec3 d = mix(sqrt(a), ((16.0 * a - 12.0) * a + 4.0) * a, step(a, vec3(0.25)));
  vec3 lo = a - (1.0 - 2.0 * b) * a * (1.0 - a);
  vec3 hi = a + (2.0 * b - 1.0) * (d - a);
  return mix(hi, lo, step(b, vec3(0.5)));
}
`;

export const ORTON_INLINE = `
{
  if (mixAmount > 0.0 && draws > 0.5) {
    vec3 lifted = stageResult * exp2(brightness * ${lit(BRIGHTNESS_STOPS / 100)});
    float Y = dot(lifted, vec3(${LUMA.map(lit).join(", ")}));
    vec3 b = blursEncode(vec3(Y) + (lifted - Y) * (1.0 + saturation * 0.01));
    vec3 a = blursEncode(lin);
    vec3 ac = clamp(a, 0.0, 1.0);
    vec3 bc = clamp(b, 0.0, 1.0);
    vec3 r = (blend > 0.5 ? blursScreen(ac, bc) : blursSoftLight(ac, bc)) + (a - ac);
    lin = blursDecode(mix(a, r, mixAmount * 0.01));
  }
}
`;
