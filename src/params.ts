// The bridge between the panel's params and the develop param bag. Every
// control is a scalar under its effect's stage id. The draw counts and the
// reaches aren't among them: each stage works them out on every frame from
// its values alone (drawsFor, reachFor), none while the effect is off, so an
// untouched photo runs nothing. Core shares what they work out between every
// photo with the same values, so neither reads the open photo.

import {
  CONTROLS,
  EFFECTS,
  MAX_DRAWS,
  REST,
  SPIN_MAX,
  STREAK_DRAWS,
  active,
  cascadeExtent,
  sigmaFraction,
  streakExtent,
  travelFraction,
  type Control,
  type Effect,
  type EffectParams,
  type Params,
} from "./model";
import { api } from "./rt";
import type { UniformValue } from "./safelight";

export const EXT_ID = "blurs";
export const PANEL_ID = `${EXT_ID}.panel`;

export const STAGE: Readonly<Record<Effect, string>> = {
  orton: `${EXT_ID}.orton`,
  gaussian: `${EXT_ID}.gaussian`,
  motion: `${EXT_ID}.motion`,
  zoom: `${EXT_ID}.zoom`,
  spin: `${EXT_ID}.spin`,
};

/** The stages' derived uniforms: the pass's draw count, and for a stage that
 *  runs on a zoomed view's window, how far it reaches in shares of the photo's
 *  long edge, which core measures against each photo. */
export const DRAWS = "draws";
export const REACH = "reach";

export interface Range {
  min: number;
  max: number;
  step: number;
}

const PERCENT: Range = { min: 0, max: 100, step: 1 };
const SIGNED: Range = { min: -100, max: 100, step: 1 };
const CENTRE: Range = { min: 0, max: 100, step: 0.1 };

export const RANGE: { readonly [E in Effect]: Readonly<Record<Control<E>, Range>> } = {
  orton: { blur: PERCENT, brightness: SIGNED, saturation: SIGNED, mixAmount: PERCENT, blend: { min: 0, max: 1, step: 1 } },
  gaussian: { radius: PERCENT, mixAmount: PERCENT },
  motion: { travel: PERCENT, angle: { min: -90, max: 90, step: 1 }, mixAmount: PERCENT },
  zoom: { amount: PERCENT, centreX: CENTRE, centreY: CENTRE, mixAmount: PERCENT },
  spin: { angle: { min: 0, max: SPIN_MAX, step: 0.5 }, centreX: CENTRE, centreY: CENTRE, mixAmount: PERCENT },
};

export const LABEL: { readonly [E in Effect]: Readonly<Record<Control<E>, string>> } = {
  orton: { blur: "Blur", brightness: "Brightness", saturation: "Saturation", mixAmount: "Mix", blend: "Blend" },
  gaussian: { radius: "Radius", mixAmount: "Mix" },
  motion: { travel: "Distance", angle: "Angle", mixAmount: "Mix" },
  zoom: { amount: "Amount", centreX: "Centre X", centreY: "Centre Y", mixAmount: "Mix" },
  spin: { angle: "Angle", centreX: "Centre X", centreY: "Centre Y", mixAmount: "Mix" },
};

export function key<E extends Effect>(effect: E, control: Control<E>): string {
  return `${STAGE[effect]}.${control}`;
}

export const controlsOf = <E extends Effect>(effect: E): readonly Control<E>[] => CONTROLS[effect];

/** Every qualified key. */
export function allKeys(): string[] {
  return EFFECTS.flatMap((e) => controlsOf(e).map((c) => key(e, c)));
}

export type Bag = Readonly<Record<string, unknown>>;
export type Patch = Record<string, number>;

function num(v: unknown, range: Range, fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return v < range.min ? range.min : v > range.max ? range.max : v;
}

function readWith<E extends Effect>(effect: E, value: (control: Control<E>) => unknown): EffectParams<E> {
  const range: Readonly<Record<Control<E>, Range>> = RANGE[effect];
  const rest: EffectParams<E> = REST[effect];
  return Object.fromEntries(controlsOf(effect).map((c) => [c, num(value(c), range[c], rest[c])])) as EffectParams<E>;
}

/** An effect's params from a bag; rest for anything missing or foreign. */
export function readEffect<E extends Effect>(effect: E, bag: Bag): EffectParams<E> {
  return readWith(effect, (c) => bag[key(effect, c)]);
}

export function readParams(bag: Bag): Params {
  return {
    orton: readEffect("orton", bag),
    gaussian: readEffect("gaussian", bag),
    motion: readEffect("motion", bag),
    zoom: readEffect("zoom", bag),
    spin: readEffect("spin", bag),
  };
}

export function effectPatch<E extends Effect>(effect: E, p: EffectParams<E>): Patch {
  return Object.fromEntries(controlsOf(effect).map((c) => [key(effect, c), p[c]]));
}

export function bagPatch(p: Params): Patch {
  return {
    ...effectPatch("orton", p.orton),
    ...effectPatch("gaussian", p.gaussian),
    ...effectPatch("motion", p.motion),
    ...effectPatch("zoom", p.zoom),
    ...effectPatch("spin", p.spin),
  };
}

export function resetPatch(): Patch {
  return bagPatch(REST);
}

const toCentre = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 1000) / 10;

/** Zoom's or Spin's centre at a point of the photo in source UV, at the
 *  centre's step, kept inside the photo. */
export function centrePatch(effect: "zoom" | "spin", uv: { x: number; y: number }): Patch {
  return { [key(effect, "centreX")]: toCentre(uv.x), [key(effect, "centreY")]: toCentre(uv.y) };
}

type Values = Readonly<Record<string, UniformValue>>;

/** The draws a frame takes for the stage's uniform values, by key: core's
 *  cascade count for the blur's sigma, or the streak's fixed draws; none
 *  while the effect is off. */
export function drawsFor(effect: Effect, values: Values): number {
  const p = readWith(effect, (c) => values[c]);
  if (!active(effect, p)) return 0;
  if (effect === "orton" || effect === "gaussian") return api.develop.passes.atrousDrawCount(sigmaFraction(cascadeSize(effect, values)), MAX_DRAWS);
  return STREAK_DRAWS;
}

function cascadeSize(effect: "orton" | "gaussian", values: Values): number {
  return effect === "orton" ? readWith("orton", (c) => values[c]).blur : readWith("gaussian", (c) => values[c]).radius;
}

/** How far a window-safe stage reaches, in shares of the photo's long edge,
 *  for the stage's uniform values: nothing while the effect is off. The blur
 *  and the streak are shares of the long edge too, so this is the same for
 *  every photo. */
export function reachFor(effect: "orton" | "gaussian" | "motion", values: Values): number {
  const draws = drawsFor(effect, values);
  if (draws === 0) return 0;
  if (effect === "motion") return streakExtent(travelFraction(readWith("motion", (c) => values[c]).travel));
  return cascadeExtent(sigmaFraction(cascadeSize(effect, values)), draws);
}

/** One control's value in a bag, as readEffect reads it: for tables of
 *  controls that name them by string. */
export function readControl(effect: Effect, control: string, bag: Bag): number {
  return (readEffect(effect, bag) as Readonly<Record<string, number>>)[control];
}
