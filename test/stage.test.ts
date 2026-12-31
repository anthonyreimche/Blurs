// The GPU stages as a contract: where each runs and what it reads, the keys it
// declares with which defaults (the bag bridge relies on them), what it works
// out per frame, which may run on a zoomed view's window, that the inline
// mutates `lin` inside its gate and reads only the host's stageResult, and the
// per-draw texture-fetch budget on the real GLSL. The cascade's own draw is
// core's; the GPU suite holds that one to its budget.

import { beforeEach, describe, expect, it } from "vitest";
import { glslLiteral } from "../src/glsl";
import { BRIGHTNESS_STOPS, CONTROLS, EFFECTS, MAX_DRAWS, REST, SIGMA_MAX, STREAK_DRAWS, TAPS, TRAVEL_MAX, ZOOM_SPAN, type Effect } from "../src/model";
import { DRAWS, LABEL, RANGE, REACH, STAGE, bagPatch, drawsFor, key, reachFor, resetPatch, type Bag, type Range } from "../src/params";
import { initRuntime } from "../src/rt";
import { allStages, stageFor } from "../src/stage";
import type { ProcessingStageContribution, UniformDeclaration } from "../src/safelight";
import { fetchBudget, inlineFetches } from "./support/fetch-budget";
import { CORE_CASCADE } from "./support/passes";
import { fakeApi, type Rig } from "./support/fake-api";

let rig: Rig;
beforeEach(() => {
  rig = fakeApi();
  initRuntime(rig.api);
});

const WINDOWED: readonly Effect[] = ["orton", "gaussian", "motion"];
const CASCADED = ["orton", "gaussian"] as const;
const SIZE: Record<"orton" | "gaussian", string> = { orton: "blur", gaussian: "radius" };

describe("the stages", () => {
  it("are one scene-linear stage per effect that reads the current image, in presets and masks, idle without draws", () => {
    const stages = allStages();
    expect(stages.map((s) => s.id)).toEqual(EFFECTS.map((e) => STAGE[e]));
    for (const s of stages) {
      expect(s.phase, s.id).toBe("scene-linear");
      expect(s.reads, s.id).toBe("current");
      expect(s.presetScope, s.id).toBe("global");
      expect(s.mask, s.id).toEqual({ maskable: true });
      expect(s.dormantWhen, s.id).toEqual({ draws: 0 });
      expect(s.passes, s.id).toHaveLength(1);
      expect(s.passes?.[0].iterations, s.id).toEqual({ key: DRAWS, max: s.id === STAGE.orton || s.id === STAGE.gaussian ? MAX_DRAWS : STREAK_DRAWS });
    }
  });

  it("names the Orton blend as its segments do", () => {
    const blend = stageFor("orton").uniforms.find((u) => u.key === "blend");
    expect(blend?.display).toEqual({ options: ["Soft light", "Screen"] });
  });

  it("runs the everyday blurs ahead of the looks, and Orton just ahead of the glows", () => {
    expect(allStages().map((s) => [s.id, s.priority])).toEqual([
      ["blurs.orton", 68],
      ["blurs.gaussian", 26],
      ["blurs.motion", 27],
      ["blurs.zoom", 28],
      ["blurs.spin", 29],
    ]);
  });

  it("lets the cascades and the motion streak run on a zoomed view's window, with a reach they work out; zoom and spin keep the held size", () => {
    for (const e of EFFECTS) {
      const s = stageFor(e);
      if (WINDOWED.includes(e)) {
        expect(s.windowSafe, e).toBe(true);
        expect(s.passes?.[0].reach, e).toEqual({ key: REACH, unit: "longEdge" });
      } else {
        expect(s.windowSafe, e).toBeUndefined();
        expect(s.passes?.[0].reach, e).toBeUndefined();
      }
    }
  });

  it("carry on past an edge another extension fills, over their reach where they work one out", () => {
    for (const e of EFFECTS) {
      const fade = WINDOWED.includes(e) ? REACH : 0.04;
      expect(stageFor(e).edgeResult, e).toEqual({ as: "colour", fade });
    }
  });

  it("declares every control with its rest, range and label, then what it works out per frame", () => {
    for (const e of EFFECTS) {
      const s = stageFor(e);
      const rest = REST[e] as Readonly<Record<string, number>>;
      const range = RANGE[e] as Readonly<Record<string, Range>>;
      const label = LABEL[e] as Readonly<Record<string, string>>;
      const controls = CONTROLS[e].map(
        (c): UniformDeclaration => ({
          key: c,
          glslType: "float",
          default: rest[c],
          range: { ...range[c] },
          label: label[c],
          ...(e === "orton" && c === "blend" ? { display: { options: ["Soft light", "Screen"] } } : {}),
        }),
      );
      const derived: UniformDeclaration[] = [{ key: DRAWS, glslType: "float", default: 0, derived: true }];
      if (WINDOWED.includes(e)) derived.push({ key: REACH, glslType: "float", default: 0, derived: true });
      expect(s.uniforms, e).toEqual([...controls, ...derived]);
    }
  });

  it("gives each pass its own copy of the controls it reads", () => {
    const passKeys = (e: Effect) => (stageFor(e).passes?.[0].uniforms ?? []).map((u) => u.key);
    expect(passKeys("orton")).toEqual(["blur"]);
    expect(passKeys("gaussian")).toEqual(["radius"]);
    expect(passKeys("motion")).toEqual(["travel", "angle"]);
    expect(passKeys("zoom")).toEqual(["amount", "centreX", "centreY"]);
    expect(passKeys("spin")).toEqual(["angle", "centreX", "centreY"]);
    for (const e of EFFECTS) {
      const s = stageFor(e);
      const own = Object.fromEntries(s.uniforms.map((u) => [u.key, u]));
      for (const u of s.passes?.[0].uniforms ?? []) expect(u, `${e}.${u.key}`).toEqual(own[u.key]);
    }
  });

  it("works out its draws and its reach on every frame and never stores them", () => {
    const values = { radius: 35, mixAmount: 100 };
    expect(stageFor("gaussian").deriveUniforms?.(values)).toEqual({ [DRAWS]: drawsFor("gaussian", values), [REACH]: reachFor("gaussian", values) });
    const zoom = { amount: 20, centreX: 40, centreY: 60, mixAmount: 100 };
    expect(stageFor("zoom").deriveUniforms?.(zoom)).toEqual({ [DRAWS]: STREAK_DRAWS });
  });

  // Core keeps a stage's derived values by its values alone and hands them to
  // every photo with those values: a photo of another size, or one not yet
  // decoded, must get what it needs from the same answer.
  it("works out the same for the same values on photos of different sizes", () => {
    const values: [Effect, Record<string, number>][] = [
      ["gaussian", { radius: 35, mixAmount: 100 }],
      ["orton", { blur: 50, brightness: 25, saturation: 20, mixAmount: 60, blend: 0 }],
      ["motion", { travel: 40, angle: 20, mixAmount: 100 }],
    ];
    rig.decoded(6000, 4000);
    const first = values.map(([e, v]) => stageFor(e).deriveUniforms?.(v));
    for (const [w, h] of [[1500, 1000], [0, 0]]) {
      rig.decoded(w, h);
      expect(values.map(([e, v]) => stageFor(e).deriveUniforms?.(v)), `${w}x${h}`).toEqual(first);
    }
  });

  it("declares no uniform array, so none can pass core's 64-element cap", () => {
    for (const s of allStages()) {
      for (const u of [...s.uniforms, ...(s.passes ?? []).flatMap((p) => p.uniforms ?? [])]) expect(u.length, `${s.id}.${u.key}`).toBeUndefined();
    }
  });

  // Core's Save Preset row (collectPresetStages): the stage's uniforms but the
  // derived ones, each counting as changed off its default.
  const presetRow = (s: ProcessingStageContribution, bag: Bag) => {
    const keys = s.uniforms.filter((u) => !u.derived).map((u) => `${s.id}.${u.key}`);
    const changed = s.uniforms.some((u) => {
      const v = bag[`${s.id}.${u.key}`];
      return v !== undefined && JSON.stringify(v) !== JSON.stringify(u.default);
    });
    return { keys, changed };
  };

  it("reads as unchanged in Save Preset after a reset, and as changed once a control moves", () => {
    for (const s of allStages()) {
      expect(presetRow(s, resetPatch()).changed, s.id).toBe(false);
      expect(presetRow(s, {}).changed, s.id).toBe(false);
    }
    const moved = bagPatch({ ...REST, motion: { ...REST.motion, angle: 30 } });
    expect(presetRow(stageFor("motion"), moved).changed).toBe(true);
    expect(presetRow(stageFor("motion"), moved).keys).toEqual(CONTROLS.motion.map((c) => key("motion", c)));
  });
});

describe("the cascades", () => {
  it("blur through core's à trous cascade, the sigma measured against the whole photo's long edge", () => {
    for (const e of CASCADED) {
      const pass = stageFor(e).passes?.[0];
      expect(pass?.glsl, e).toBe(CORE_CASCADE);
      expect(pass?.helpers, e).toContain(`float slAtrousSigma() { return blursSigma(${SIZE[e]}) * blursPhotoScale(); }`);
      expect(pass?.helpers, e).toContain(`${glslLiteral(SIGMA_MAX)} * t * t`);
      expect(pass?.helpers, e).toContain("vec2 full = res / uPassRect.zw;");
    }
  });

  it("gate their inline on Mix and the draws, and read only stageResult", () => {
    for (const e of CASCADED) {
      const s = stageFor(e);
      expect(s.glsl, e).toMatch(/if \(mixAmount > 0\.0 && draws > 0\.5\)/);
      expect(s.glsl, e).toContain("stageResult");
      expect(inlineFetches(s.glsl, s.helpers ?? ""), e).toBe(0);
    }
    expect(stageFor("gaussian").glsl).toContain("lin = mix(lin, stageResult, mixAmount * 0.01);");
  });

  it("lay the Orton copy in soft light or screen in the sRGB curve's values", () => {
    const s = stageFor("orton");
    expect(s.glsl).toContain("blend > 0.5 ? blursScreen(ac, bc) : blursSoftLight(ac, bc)");
    expect(s.glsl).toContain(`exp2(brightness * ${glslLiteral(BRIGHTNESS_STOPS / 100)})`);
    expect(s.glsl).toContain("1.0 + saturation * 0.01");
    expect(s.helpers).toContain("vec3 blursEncode(vec3 v)");
    expect(s.helpers).toContain("vec3 blursDecode(vec3 v)");
  });
});

describe("the streaks", () => {
  const streaks: readonly Effect[] = ["motion", "zoom", "spin"];

  it("take TAPS reads a draw, each draw's spacing the span over TAPS to the draws still to come", () => {
    for (const e of streaks) {
      const pass = stageFor(e).passes?.[0];
      expect(pass?.glsl, e).toContain(`for (int i = 0; i < ${TAPS}; i++) {`);
      expect(pass?.glsl, e).toContain(`exp2(${glslLiteral(-Math.log2(TAPS))} * (drawCount - drawIndex))`);
      expect(pass?.glsl, e).toContain(`(float(i) - ${glslLiteral((TAPS - 1) / 2)})`);
    }
    expect(stageFor("motion").passes?.[0].glsl).toContain(`travel * ${glslLiteral(TRAVEL_MAX / 100)}`);
    expect(stageFor("zoom").passes?.[0].glsl).toContain(`amount * ${glslLiteral(ZOOM_SPAN / 100)}`);
    expect(stageFor("spin").passes?.[0].glsl).toContain("radians(angle)");
  });

  it("place themselves in the photo: zoom and spin by sourceUv, motion by the photo's long edge", () => {
    expect(stageFor("motion").passes?.[0].glsl).toContain("max(res.x / uPassRect.z, res.y / uPassRect.w)");
    for (const e of ["zoom", "spin"] as const) expect(stageFor(e).passes?.[0].glsl, e).toContain("sourceUv(vUv)");
  });

  it("build their spacings from highp float locals, not the mediump pass ints", () => {
    for (const e of streaks) {
      const glsl = stageFor(e).passes?.[0].glsl ?? "";
      expect(glsl, e).not.toMatch(/exp2\([^)]*float\(uPass/);
      expect(glsl, e).toContain("float drawCount = float(uPassCount);");
      expect(glsl, e).toContain("float drawIndex = float(uPassIndex);");
    }
  });

  it("stay within the per-draw texture-fetch budget, the inline reading nothing", () => {
    for (const e of streaks) {
      const s = stageFor(e);
      const pass = s.passes?.[0];
      expect(fetchBudget(pass?.glsl ?? "", pass?.helpers ?? ""), e).toBe(TAPS + 1);
      expect(inlineFetches(s.glsl, s.helpers ?? ""), e).toBe(0);
      expect(s.glsl, e).toMatch(/if \(mixAmount > 0\.0 && draws > 0\.5\)/);
      expect(s.glsl, e).toContain("lin = mix(lin, stageResult, mixAmount * 0.01);");
    }
  });
});
