// The stages: one scene-linear stage per effect on the host's stage/prepass
// framework, each reading the current image. Each stage's pass draws as many
// times as it works out per frame (the derived `draws`) and none while the
// effect is off, so the stage is dormant there; the host caches the result
// until a pass key, the source or anything upstream changes, so dragging Mix,
// Brightness or Saturation is a cache hit.
//
// Gaussian, Orton and Motion are correct on a crop of the photo and run on a
// zoomed view's window, reaching as far as reachFor works out. Zoom and Spin
// reach up to half the photo and keep the view on the held size in v1.

import { CASCADE_HELPERS, MIX_INLINE, MOTION_PASS, ORTON_HELPERS, ORTON_INLINE, SPIN_PASS, ZOOM_PASS, cascadeSigma } from "./glsl";
import { BLEND_LABELS, EFFECTS, MAX_DRAWS, REST, STREAK_DRAWS, type Control, type Effect } from "./model";
import { DRAWS, LABEL, RANGE, REACH, STAGE, controlsOf, drawsFor, reachFor } from "./params";
import { api } from "./rt";
import type { PassReachKey, ProcessingStageContribution, StagePass, UniformDeclaration, UniformValue } from "./safelight";

type Windowed = "orton" | "gaussian" | "motion";

const isWindowed = (effect: Effect): effect is Windowed => effect === "orton" || effect === "gaussian" || effect === "motion";

const NAME: Readonly<Record<Effect, string>> = {
  orton: "Orton",
  gaussian: "Gaussian blur",
  motion: "Motion blur",
  zoom: "Zoom blur",
  spin: "Spin blur",
};

// The everyday blurs run ahead of the looks, so those see the blurred photo
// (Lens Blur sits at 30); Orton is a look of its own, after local contrast
// (60) and just ahead of Glow (70).
const PRIORITY: Readonly<Record<Effect, number>> = { orton: 68, gaussian: 26, motion: 27, zoom: 28, spin: 29 };

/** The controls each effect's pass reads. */
const PASS_CONTROLS: { readonly [E in Effect]: readonly Control<E>[] } = {
  orton: ["blur"],
  gaussian: ["radius"],
  motion: ["travel", "angle"],
  zoom: ["amount", "centreX", "centreY"],
  spin: ["angle", "centreX", "centreY"],
};

// A control is declared on the stage and again on the pass that reads it:
// core builds a stage's preset fields from its top-level uniforms, and the
// pass binds its own copy.
function control<E extends Effect>(effect: E, c: Control<E>): UniformDeclaration {
  const range = RANGE[effect][c];
  const declared: UniformDeclaration = { key: c, glslType: "float", default: REST[effect][c], range: { ...range }, label: LABEL[effect][c] };
  return effect === "orton" && c === "blend" ? { ...declared, display: { options: [...BLEND_LABELS] } } : declared;
}

const derived = (key: string): UniformDeclaration => ({ key, glslType: "float", default: 0, derived: true });

const REACH_KEY: PassReachKey = { key: REACH, unit: "longEdge" };

const cascade = (size: string, uniforms: UniformDeclaration[]): StagePass => ({
  ...api.develop.passes.atrousCascade({
    sigma: cascadeSigma(size),
    helpers: CASCADE_HELPERS,
    iterations: { key: DRAWS, max: MAX_DRAWS },
    uniforms,
  }),
  reach: REACH_KEY,
});

function passFor<E extends Effect>(effect: E): StagePass {
  const uniforms = PASS_CONTROLS[effect].map((c) => control(effect, c));
  const streak = { iterations: { key: DRAWS, max: STREAK_DRAWS }, uniforms };
  switch (effect) {
    case "orton":
      return cascade("blur", uniforms);
    case "gaussian":
      return cascade("radius", uniforms);
    case "motion":
      return { glsl: MOTION_PASS, ...streak, reach: REACH_KEY };
    case "zoom":
      return { glsl: ZOOM_PASS, ...streak };
    default:
      return { glsl: SPIN_PASS, ...streak };
  }
}

/** Zoom and Spin reach further the further out a pixel is, so theirs is fixed:
 *  a share of the photo's long edge. */
const WIDE_FADE = 0.04;

export function stageFor<E extends Effect>(effect: E): ProcessingStageContribution {
  const windowed = isWindowed(effect);
  return {
    id: STAGE[effect],
    name: NAME[effect],
    phase: "scene-linear",
    priority: PRIORITY[effect],
    reads: "current",
    glsl: effect === "orton" ? ORTON_INLINE : MIX_INLINE,
    ...(effect === "orton" ? { helpers: ORTON_HELPERS } : {}),
    uniforms: [...controlsOf(effect).map((c) => control(effect, c)), derived(DRAWS), ...(windowed ? [derived(REACH)] : [])],
    passes: [passFor(effect)],
    deriveUniforms: (values): Record<string, UniformValue> =>
      isWindowed(effect) ? { [DRAWS]: drawsFor(effect, values), [REACH]: reachFor(effect, values) } : { [DRAWS]: drawsFor(effect, values) },
    presetScope: "global",
    // Past the photo's edge, where another extension fills the frame, the blur
    // of the photo goes on over its reach before the copy's own takes over.
    edgeResult: { as: "colour", fade: windowed ? REACH : WIDE_FADE },
    // A mask's copy runs its own chain with the mask's values; it draws
    // nothing until its effect is on, so an untouched mask is skipped.
    mask: { maskable: true },
    dormantWhen: { [DRAWS]: 0 },
    ...(windowed ? { windowSafe: true } : {}),
  };
}

export function allStages(): ProcessingStageContribution[] {
  return EFFECTS.map((e) => stageFor(e));
}
