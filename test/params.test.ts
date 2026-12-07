// The bag bridge as a contract: the keys, what a foreign or partial bag reads
// as, the clamps, and the draw counts and reaches the stages work out.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONTROLS, EFFECTS, MAX_DRAWS, REST, STREAK_DRAWS, cascadeExtent, sigmaFraction, streakExtent, travelFraction } from "../src/model";
import {
  EXT_ID,
  RANGE,
  STAGE,
  allKeys,
  bagPatch,
  centrePatch,
  drawsFor,
  effectPatch,
  key,
  readEffect,
  readParams,
  reachFor,
  resetPatch,
} from "../src/params";
import { initRuntime } from "../src/rt";
import { atrousDrawCount } from "./support/passes";
import { fakeApi, type Rig } from "./support/fake-api";

let rig: Rig;
beforeEach(() => {
  rig = fakeApi();
  initRuntime(rig.api);
});
afterEach(() => rig.decoded(6000, 4000));

describe("keys", () => {
  it("live under one stage per effect", () => {
    expect(EXT_ID).toBe("blurs");
    expect(EFFECTS).toEqual(["orton", "gaussian", "motion", "zoom", "spin"]);
    expect(STAGE).toEqual({
      orton: "blurs.orton",
      gaussian: "blurs.gaussian",
      motion: "blurs.motion",
      zoom: "blurs.zoom",
      spin: "blurs.spin",
    });
    expect(key("gaussian", "radius")).toBe("blurs.gaussian.radius");
    expect(allKeys()).toEqual(EFFECTS.flatMap((e) => CONTROLS[e].map((c) => `${STAGE[e]}.${c}`)));
  });

  it("holds the controls each effect has", () => {
    expect(CONTROLS).toEqual({
      orton: ["blur", "brightness", "saturation", "mixAmount", "blend"],
      gaussian: ["radius", "mixAmount"],
      motion: ["travel", "angle", "mixAmount"],
      zoom: ["amount", "centreX", "centreY", "mixAmount"],
      spin: ["angle", "centreX", "centreY", "mixAmount"],
    });
  });

  it("pins the ranges", () => {
    const pct = { min: 0, max: 100, step: 1 };
    const signed = { min: -100, max: 100, step: 1 };
    const centre = { min: 0, max: 100, step: 0.1 };
    expect(RANGE).toEqual({
      orton: { blur: pct, brightness: signed, saturation: signed, mixAmount: pct, blend: { min: 0, max: 1, step: 1 } },
      gaussian: { radius: pct, mixAmount: pct },
      motion: { travel: pct, angle: { min: -90, max: 90, step: 1 }, mixAmount: pct },
      zoom: { amount: pct, centreX: centre, centreY: centre, mixAmount: pct },
      spin: { angle: { min: 0, max: 20, step: 0.5 }, centreX: centre, centreY: centre, mixAmount: pct },
    });
  });

  it("rests where the photo is unchanged: Orton at Mix 0, the blurs at 0 with a full Mix and a centred centre", () => {
    expect(REST).toEqual({
      orton: { blur: 40, brightness: 25, saturation: 20, mixAmount: 0, blend: 0 },
      gaussian: { radius: 0, mixAmount: 100 },
      motion: { travel: 0, angle: 0, mixAmount: 100 },
      zoom: { amount: 0, centreX: 50, centreY: 50, mixAmount: 100 },
      spin: { angle: 0, centreX: 50, centreY: 50, mixAmount: 100 },
    });
  });
});

describe("readParams", () => {
  it("reads rest from an empty bag", () => {
    expect(readParams({})).toEqual(REST);
  });

  it("reads each key, defaulting foreign values and clamping", () => {
    const p = readParams({
      [key("gaussian", "radius")]: 40,
      [key("gaussian", "mixAmount")]: "x",
      [key("motion", "angle")]: -400,
      [key("orton", "brightness")]: Number.NaN,
      [key("spin", "angle")]: 35,
    });
    expect(p.gaussian).toEqual({ radius: 40, mixAmount: 100 });
    expect(p.motion.angle).toBe(-90);
    expect(p.orton.brightness).toBe(25);
    expect(p.spin.angle).toBe(20);
    expect(readEffect("zoom", { [key("zoom", "centreX")]: 12.5 })).toEqual({ ...REST.zoom, centreX: 12.5 });
  });
});

describe("bagPatch / effectPatch / resetPatch", () => {
  it("round-trips through the bag", () => {
    const p = { ...REST, gaussian: { radius: 12, mixAmount: 80 }, zoom: { amount: 30, centreX: 20, centreY: 70.5, mixAmount: 100 } };
    expect(readParams(bagPatch(p))).toEqual(p);
    expect(effectPatch("gaussian", p.gaussian)).toEqual({ "blurs.gaussian.radius": 12, "blurs.gaussian.mixAmount": 80 });
  });

  it("resets every key to rest", () => {
    expect(resetPatch()).toEqual(bagPatch(REST));
    expect(Object.keys(resetPatch()).sort()).toEqual([...allKeys()].sort());
  });

  it("writes a centre from a point in the photo, as 0…100 at its step, clamped to the photo", () => {
    expect(centrePatch("zoom", { x: 0.25, y: 0.62345 })).toEqual({ "blurs.zoom.centreX": 25, "blurs.zoom.centreY": 62.3 });
    expect(centrePatch("spin", { x: -0.2, y: 1.4 })).toEqual({ "blurs.spin.centreX": 0, "blurs.spin.centreY": 100 });
  });
});

describe("drawsFor", () => {
  it("is core's cascade count for Radius while Mix is up, and none at Radius 0 or Mix 0", () => {
    expect(drawsFor("gaussian", { radius: 40, mixAmount: 100 })).toBe(atrousDrawCount(sigmaFraction(40), MAX_DRAWS));
    expect(drawsFor("gaussian", { radius: 100, mixAmount: 1 })).toBe(MAX_DRAWS);
    expect(drawsFor("gaussian", { radius: 0, mixAmount: 100 })).toBe(0);
    expect(drawsFor("gaussian", { radius: 40, mixAmount: 0 })).toBe(0);
  });

  it("runs Orton whenever Mix is up, a single draw at Blur 0", () => {
    expect(drawsFor("orton", { blur: 50, mixAmount: 30 })).toBe(atrousDrawCount(sigmaFraction(50), MAX_DRAWS));
    expect(drawsFor("orton", { blur: 0, mixAmount: 30 })).toBe(1);
    expect(drawsFor("orton", { blur: 50, mixAmount: 0 })).toBe(0);
  });

  it("gives the streaks their three draws while they move anything", () => {
    expect(drawsFor("motion", { travel: 10, angle: 0, mixAmount: 100 })).toBe(STREAK_DRAWS);
    expect(drawsFor("motion", { travel: 0, angle: 30, mixAmount: 100 })).toBe(0);
    expect(drawsFor("zoom", { amount: 10, centreX: 50, centreY: 50, mixAmount: 100 })).toBe(STREAK_DRAWS);
    expect(drawsFor("zoom", { amount: 10, centreX: 50, centreY: 50, mixAmount: 0 })).toBe(0);
    expect(drawsFor("spin", { angle: 0.5, centreX: 50, centreY: 50, mixAmount: 100 })).toBe(STREAK_DRAWS);
    expect(drawsFor("spin", { angle: 0, centreX: 50, centreY: 50, mixAmount: 100 })).toBe(0);
  });

  it("clamps what it reads, as the panel does", () => {
    expect(drawsFor("gaussian", { radius: 400, mixAmount: 100 })).toBe(MAX_DRAWS);
    expect(drawsFor("motion", { travel: -3, angle: 0, mixAmount: 100 })).toBe(0);
  });
});

// Core keeps one stage's derived values per set of values, shared by every
// photo, and measures a reach in shares of the long edge against the photo it
// draws: the share of its edge rounded up, and a pixel for each draw.
const inPixels = (share: number, edge: number, draws: number) => Math.ceil(share * edge) + draws;

describe("reachFor", () => {
  it("is the same for the same values whatever photo is open, so two photo sizes can share it", () => {
    const gaussian = { radius: 30, mixAmount: 100 };
    const motion = { travel: 40, angle: 20, mixAmount: 100 };
    rig.decoded(6000, 4000);
    const big = [reachFor("gaussian", gaussian), reachFor("motion", motion)];
    rig.decoded(1500, 1000);
    expect([reachFor("gaussian", gaussian), reachFor("motion", motion)]).toEqual(big);
    rig.decoded(0, 0);
    expect([reachFor("gaussian", gaussian), reachFor("motion", motion)]).toEqual(big);
  });

  it("comes to the cascade's reach in each photo's own pixels", () => {
    const draws = atrousDrawCount(sigmaFraction(30), MAX_DRAWS);
    for (const edge of [6000, 4500, 1500]) {
      const pixels = Math.ceil(cascadeExtent(sigmaFraction(30) * edge, draws)) + draws;
      expect(inPixels(reachFor("gaussian", { radius: 30, mixAmount: 100 }), edge, draws), `${edge}`).toBe(pixels);
      expect(inPixels(reachFor("orton", { blur: 30, mixAmount: 50 }), edge, draws), `${edge}`).toBe(pixels);
    }
  });

  it("comes to a streak's reach in each photo's own pixels", () => {
    for (const edge of [6000, 1500]) {
      const pixels = Math.ceil(streakExtent(travelFraction(40) * edge)) + STREAK_DRAWS;
      expect(inPixels(reachFor("motion", { travel: 40, angle: 20, mixAmount: 100 }), edge, STREAK_DRAWS), `${edge}`).toBe(pixels);
    }
  });

  it("is nothing while the effect is off", () => {
    expect(reachFor("gaussian", { radius: 0, mixAmount: 100 })).toBe(0);
    expect(reachFor("motion", { travel: 40, angle: 0, mixAmount: 0 })).toBe(0);
  });
});
