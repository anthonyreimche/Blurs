// The panel: a section per effect, core sliders only with their tooltips,
// Orton's blend, and the Centre switch Zoom and Spin put the centre on the
// photo with. One undo step per drag or pick.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CENTRE_TIP, isCentreHeld } from "../src/centre";
import { activate, deactivate } from "../src/index";
import { EFFECTS, REST } from "../src/model";
import { BLEND_OPTIONS, BlursPanel, SECTIONS, commitLabel } from "../src/Panel";
import { LABEL, STAGE, allKeys, key } from "../src/params";
import { React } from "../src/rt";
import { DEVELOP_PARAMS, fakeApi } from "./support/fake-api";

function setup(bag: Record<string, unknown> = {}, mask: string | null = null) {
  const rig = fakeApi(bag);
  activate(rig.api);
  rig.editMask(mask);
  const view = render(<BlursPanel />);
  const section = (title: string) => {
    const el = view.container.querySelector<HTMLElement>(`[data-section="${title}"]`);
    if (!el) throw new Error(`no ${title} section`);
    return el;
  };
  const slider = (title: string, label: string) => {
    const s = rig.sliders(section(title)).find((x) => x.label === label);
    if (!s) throw new Error(`no ${title} ${label} slider`);
    return s;
  };
  const centre = (title: string) => {
    const b = section(title).querySelector("header button");
    if (!b) throw new Error(`no centre switch in ${title}`);
    return b as HTMLButtonElement;
  };
  return { rig, view, section, slider, centre };
}

afterEach(() => {
  cleanup();
  deactivate();
});

describe("layout", () => {
  it("has a section per effect, Orton first, each with its controls' sliders and tooltips", () => {
    const { rig, view, section } = setup();
    expect([...view.container.querySelectorAll("[data-section]")].map((s) => s.getAttribute("data-section"))).toEqual([
      "Orton",
      "Gaussian",
      "Motion",
      "Zoom",
      "Spin",
    ]);
    expect(SECTIONS.map((s) => s.effect)).toEqual(EFFECTS);
    const labels = (title: string) => rig.sliders(section(title)).map((s) => s.label);
    expect(labels("Orton")).toEqual(["Blur", "Brightness", "Saturation", "Mix"]);
    expect(labels("Gaussian")).toEqual(["Radius", "Mix"]);
    expect(labels("Motion")).toEqual(["Distance", "Angle", "Mix"]);
    expect(labels("Zoom")).toEqual(["Amount", "Mix"]);
    expect(labels("Spin")).toEqual(["Angle", "Mix"]);
    for (const s of rig.sliders(view.container)) expect(s.title?.length ?? 0, s.label).toBeGreaterThan(10);
  });

  it("labels each slider as the stage does", () => {
    for (const s of SECTIONS) for (const sl of s.sliders) expect(sl.label).toBe((LABEL[s.effect] as Record<string, string>)[sl.control]);
  });

  it("shows rest over an empty bag, each slider resetting to its rest value", () => {
    const { slider } = setup();
    for (const s of SECTIONS) {
      for (const sl of s.sliders) {
        const props = slider(s.title, sl.label);
        const rest = (REST[s.effect] as Record<string, number>)[sl.control];
        expect(props.value, `${s.title} ${sl.label}`).toBe(rest);
        expect(props.defaultValue, `${s.title} ${sl.label}`).toBe(rest);
      }
    }
  });

  it("insets itself in the dock, and not in a mask's card", () => {
    expect((setup().view.container.firstElementChild as HTMLElement).style.padding).toBe("12px");
    cleanup();
    deactivate();
    expect((setup({}, "m1").view.container.firstElementChild as HTMLElement).style.padding).toBe("");
  });
});

describe("editing", () => {
  it("writes a slider's value live and commits once on release, naming the section", () => {
    const { rig, slider } = setup();
    act(() => slider("Gaussian", "Radius").onChange(24));
    act(() => slider("Gaussian", "Radius").onChange(30));
    expect(rig.params()[key("gaussian", "radius")]).toBe(30);
    expect(rig.commits).toEqual([]);
    act(() => slider("Gaussian", "Radius").onCommit?.());
    expect(rig.commits).toEqual(["Gaussian radius"]);
    expect(commitLabel("Orton", "Mix")).toBe("Orton mix");
  });

  it("shows the bag's values", () => {
    const { slider } = setup({ [key("motion", "angle")]: -35, [key("orton", "mixAmount")]: 60 });
    expect(slider("Motion", "Angle").value).toBe(-35);
    expect(slider("Orton", "Mix").value).toBe(60);
  });

  it("edits a mask's bag in a mask's card", () => {
    const { rig, slider } = setup({}, "m1");
    act(() => slider("Spin", "Angle").onChange(7.5));
    act(() => slider("Spin", "Angle").onCommit?.());
    expect(rig.maskParams("m1")[key("spin", "angle")]).toBe(7.5);
    expect(rig.params()[key("spin", "angle")]).toBeUndefined();
    expect(rig.maskCommits).toEqual([{ mask: "m1", label: "Spin angle" }]);
  });
});

// Zoom and Spin keep their centre in source UV, a point of the photo, so a
// placed centre stays on its subject through a later crop. One never placed
// starts on the middle of the frame the person sees, the crop's, rather than
// the uncropped photo's, which a crop can leave outside the frame.
describe("turning Zoom or Spin on", () => {
  const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const cropTopRight = { region: { x: 0.5, y: 0, width: 0.5, height: 0.5 }, inverse: IDENTITY, forward: IDENTITY };

  it("puts a centre that was never placed on the cropped frame's centre, in the same step", () => {
    const { rig, slider } = setup();
    rig.frame(cropTopRight);
    act(() => slider("Zoom", "Amount").onChange(20));
    expect(rig.params()).toEqual({ [key("zoom", "amount")]: 20, [key("zoom", "centreX")]: 75, [key("zoom", "centreY")]: 25 });
    act(() => slider("Zoom", "Amount").onCommit?.());
    expect(rig.commits).toEqual(["Zoom amount"]);
    expect(rig.details).toEqual(["Amount 20 · Centre 75% across · 25% down"]);
    expect(rig.geometryAsked).toEqual([{ params: DEVELOP_PARAMS, imageAspect: 1.5 }]);
  });

  it("finds the frame's centre on the photo through its geometry", () => {
    const { rig, slider } = setup();
    // A quarter turn: the frame's (x, y) reads the photo at (y, 1 − x).
    rig.frame({ ...cropTopRight, inverse: [0, 1, 0, -1, 0, 1, 0, 0, 1] });
    act(() => slider("Spin", "Angle").onChange(5));
    expect(rig.params()).toMatchObject({ [key("spin", "centreX")]: 25, [key("spin", "centreY")]: 25 });
  });

  it("divides through a perspective geometry's third row", () => {
    const { rig, slider } = setup();
    rig.frame({ ...cropTopRight, inverse: [1, 0, 0, 0, 1, 0, 0, 0, 2] });
    act(() => slider("Zoom", "Amount").onChange(20));
    expect(rig.params()).toMatchObject({ [key("zoom", "centreX")]: 37.5, [key("zoom", "centreY")]: 12.5 });
  });

  it("gives a plain step to a slider that left the centre alone", () => {
    const { rig, slider } = setup({ [key("zoom", "centreX")]: 30, [key("zoom", "centreY")]: 60 });
    act(() => slider("Zoom", "Amount").onChange(20));
    act(() => slider("Zoom", "Amount").onCommit?.());
    expect(rig.commits).toEqual(["Zoom amount"]);
    expect(rig.details).toEqual([]);
  });

  it("leaves a centre that was placed", () => {
    const placed = { [key("zoom", "centreX")]: 30, [key("zoom", "centreY")]: 60 };
    const { rig, slider } = setup(placed);
    rig.frame(cropTopRight);
    act(() => slider("Zoom", "Amount").onChange(20));
    expect(rig.params()).toEqual({ ...placed, [key("zoom", "amount")]: 20 });
  });

  it("leaves the centre while the effect was already on, and when a slider leaves it off", () => {
    const { rig, slider } = setup({ [key("spin", "angle")]: 4 });
    rig.frame(cropTopRight);
    act(() => slider("Spin", "Angle").onChange(6));
    act(() => slider("Zoom", "Mix").onChange(50));
    expect(rig.params()).toEqual({ [key("spin", "angle")]: 6, [key("zoom", "mixAmount")]: 50 });
  });

  it("places a mask's centre in the mask's bag", () => {
    const { rig, slider } = setup({}, "m1");
    rig.frame(cropTopRight);
    act(() => slider("Spin", "Angle").onChange(5));
    expect(rig.maskParams("m1")).toEqual({ [key("spin", "angle")]: 5, [key("spin", "centreX")]: 75, [key("spin", "centreY")]: 25 });
    expect(rig.params()).toEqual({});
  });

  it("stays at rest while the photo's size isn't known", () => {
    const { rig, slider } = setup();
    rig.frame(cropTopRight);
    rig.decoded(0, 0);
    act(() => slider("Zoom", "Amount").onChange(20));
    expect(rig.params()).toEqual({ [key("zoom", "amount")]: 20 });
  });
});

describe("Orton's blend", () => {
  it("offers soft light, the default, and screen, each explained", () => {
    const { section } = setup();
    const control = section("Orton").querySelector("[data-segmented]");
    expect(control?.getAttribute("data-segmented")).toBe("soft-light");
    expect(BLEND_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ["soft-light", "Soft light"],
      ["screen", "Screen"],
    ]);
    for (const o of BLEND_OPTIONS) expect(o.title?.length ?? 0).toBeGreaterThan(10);
  });

  it("writes the blend and commits it", () => {
    const { rig, section } = setup();
    const screen = section("Orton").querySelector<HTMLButtonElement>('[data-value="screen"]');
    act(() => screen?.click());
    expect(rig.params()[key("orton", "blend")]).toBe(1);
    expect(rig.commits).toEqual(["Orton blend"]);
    expect(section("Orton").querySelector("[data-segmented]")?.getAttribute("data-segmented")).toBe("screen");
  });
});

describe("the centre switch", () => {
  it("sits in the Zoom and Spin headers only, as a small toggle with its tooltip", () => {
    const { section, centre } = setup();
    for (const t of ["Orton", "Gaussian", "Motion"]) expect(section(t).querySelector("header button")).toBeNull();
    for (const t of ["Zoom", "Spin"]) {
      expect(centre(t).textContent).toBe("Centre");
      expect(centre(t).title).toBe(CENTRE_TIP);
      expect(centre(t).getAttribute("data-size")).toBe("sm");
      expect(centre(t).getAttribute("aria-pressed")).toBe("false");
    }
  });

  it("holds the canvas for its effect, and lets it go on a second click", () => {
    const { rig, centre } = setup();
    fireEvent.click(centre("Zoom"));
    expect(rig.tool()).not.toBeNull();
    expect(isCentreHeld("zoom", null)).toBe(true);
    expect(centre("Zoom").getAttribute("aria-pressed")).toBe("true");
    expect(centre("Spin").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(centre("Spin"));
    expect(centre("Zoom").getAttribute("aria-pressed")).toBe("false");
    expect(centre("Spin").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(centre("Spin"));
    expect(rig.tool()).toBeNull();
    expect(centre("Spin").getAttribute("aria-pressed")).toBe("false");
  });

  it("shows off once another tool takes the canvas", () => {
    const { rig, centre } = setup();
    fireEvent.click(centre("Zoom"));
    act(() => rig.takeCanvas());
    expect(centre("Zoom").getAttribute("aria-pressed")).toBe("false");
  });

  it("lets the canvas go when the panel that took it closes", () => {
    const { rig, view, centre } = setup();
    fireEvent.click(centre("Spin"));
    view.unmount();
    expect(rig.tool()).toBeNull();
  });

  it("keeps every control its own: the sliders cover every control but the blend and the centres", () => {
    const covered = SECTIONS.flatMap((s) => s.sliders.map((sl) => `${STAGE[s.effect]}.${sl.control}`));
    const rest = allKeys().filter((k) => !covered.includes(k));
    expect(rest).toEqual([key("orton", "blend"), key("zoom", "centreX"), key("zoom", "centreY"), key("spin", "centreX"), key("spin", "centreY")]);
  });
});
