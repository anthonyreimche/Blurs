// Core's shared passes as the unit suite sees them: the cascade hands back
// the GLSL the caller gave it, around a placeholder for core's own draw, and
// the draw count is core's formula. The GPU suite runs the real ones.

import type { AtrousCascadeOptions, SafelightAPI, StagePass } from "../../src/safelight";

type Passes = SafelightAPI["develop"]["passes"];

export interface FakePasses {
  passes: Pick<Passes, "atrousCascade" | "atrousDrawCount">;
  cascades: AtrousCascadeOptions[];
}

export const CORE_CASCADE = "{ c = slAtrousCascade(); }";

/** Core's atrousDrawCount: the fewest draws whose finest step is at most a
 *  texel at an 8192-pixel long edge, from 1 to `max`. */
export function atrousDrawCount(sigma: number, max: number): number {
  const s = sigma * 8192;
  if (s <= 0) return 1;
  return Math.min(max, Math.max(1, Math.ceil(Math.log(3 * s * s + 1) / Math.log(4))));
}

export function fakePasses(): FakePasses {
  const cascades: AtrousCascadeOptions[] = [];
  const atrousCascade = (o: AtrousCascadeOptions): StagePass => {
    cascades.push(o);
    return {
      glsl: CORE_CASCADE,
      helpers: `${o.helpers ?? ""}
float slAtrousSigma() { return ${o.sigma}; }
vec3 slAtrousLight(vec3 p) {
${o.light ?? "return p;"}
}
`,
      iterations: o.iterations,
      ...(o.uniforms ? { uniforms: o.uniforms } : {}),
    };
  };
  return { passes: { atrousCascade, atrousDrawCount }, cascades };
}
