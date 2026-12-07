// The centre on the photo while Zoom's or Spin's switch holds the canvas: a
// press anywhere on the photo puts the centre there and a drag carries it; a
// drag on the handle moves it from where it was. One undo step per gesture,
// in the scope the switch was pressed in.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CentreOverlay, holdCentre, isCentreHeld } from "../src/centre";
import { activate, deactivate } from "../src/index";
import { key } from "../src/params";
import { React } from "../src/rt";
import type { ParamScope } from "../src/safelight";
import { fakeApi } from "./support/fake-api";

const RECT = { x: 100, y: 50, w: 600, h: 400 };
const at = (u: number, v: number) => ({ x: RECT.x + u * RECT.w, y: RECT.y + v * RECT.h });

const captured = new Set<number>();
Object.assign(Element.prototype, {
  setPointerCapture: (id: number) => void captured.add(id),
  releasePointerCapture: (id: number) => void captured.delete(id),
  hasPointerCapture: (id: number) => captured.has(id),
});

type Kind = "pointerDown" | "pointerMove" | "pointerUp";
const press = (el: Element, pt: { x: number; y: number }, type: Kind) =>
  fireEvent[type](el, { clientX: pt.x, clientY: pt.y, pointerId: 1, button: 0, buttons: type === "pointerUp" ? 0 : 1 });

function setup(effect: "zoom" | "spin", bag: Record<string, unknown> = {}, mask: string | null = null) {
  const rig = fakeApi(bag);
  activate(rig.api);
  rig.editMask(mask);
  act(() => rig.setImageRect(RECT));
  let scope: ParamScope | null = null;
  function Arm() {
    scope = rig.api.develop.useParamScope();
    return null;
  }
  render(<Arm />);
  act(() => holdCentre(effect, scope as unknown as ParamScope));
  const view = render(<CentreOverlay />);
  const q = (sel: string) => {
    const el = view.container.querySelector(sel);
    if (!el) throw new Error(`no ${sel}`);
    return el;
  };
  return { rig, view, dot: () => q("[data-blurs-centre]"), surface: () => q("[data-blurs-surface]") };
}

afterEach(() => {
  cleanup();
  deactivate();
});

describe("the centre overlay", () => {
  it("marks the centre with core's handle, at the effect's own centre", () => {
    const { dot } = setup("spin", { [key("spin", "centreX")]: 25, [key("spin", "centreY")]: 75 });
    expect(dot().getAttribute("data-handle")).toBe("dot");
    expect(Number(dot().getAttribute("cx"))).toBeCloseTo(at(0.25, 0.75).x, 9);
    expect(Number(dot().getAttribute("cy"))).toBeCloseTo(at(0.25, 0.75).y, 9);
    expect(dot().querySelector("title")?.textContent).toBe("Drag to move the centre");
  });

  it("puts the centre where the photo is pressed and carries it with the drag, one undo step", () => {
    const { rig, surface } = setup("zoom");
    press(surface(), at(0.2, 0.3), "pointerDown");
    expect(rig.params()[key("zoom", "centreX")]).toBe(20);
    expect(rig.params()[key("zoom", "centreY")]).toBe(30);
    press(surface(), at(0.4, 0.35), "pointerMove");
    press(surface(), at(0.4, 0.35), "pointerUp");
    expect(rig.params()[key("zoom", "centreX")]).toBe(40);
    expect(rig.params()[key("zoom", "centreY")]).toBe(35);
    expect(rig.commits).toEqual(["Zoom centre"]);
    expect(rig.details).toEqual(["40% across · 35% down"]);
    expect(rig.params()[key("spin", "centreX")]).toBeUndefined();
  });

  it("moves the centre by the drag from where it was when its handle is pressed", () => {
    const { rig, dot } = setup("spin");
    press(dot(), at(0.52, 0.5), "pointerDown");
    expect(dot().getAttribute("data-hot")).toBe("true");
    press(dot(), at(0.62, 0.4), "pointerMove");
    press(dot(), at(0.62, 0.4), "pointerUp");
    expect(rig.params()[key("spin", "centreX")]).toBe(60);
    expect(rig.params()[key("spin", "centreY")]).toBe(40);
    expect(rig.commits).toEqual(["Spin centre"]);
    expect(dot().getAttribute("data-hot")).toBe("false");
  });

  it("makes no step for a press on the handle that doesn't move it", () => {
    const { rig, dot } = setup("spin");
    press(dot(), at(0.5, 0.5), "pointerDown");
    press(dot(), at(0.5, 0.5), "pointerUp");
    expect(rig.commits).toEqual([]);
  });

  it("ignores a press outside the photo, and keeps a drag inside it", () => {
    const { rig, surface } = setup("zoom");
    press(surface(), at(1.1, 0.5), "pointerDown");
    expect(rig.params()[key("zoom", "centreX")]).toBeUndefined();
    press(surface(), at(0.9, 0.5), "pointerDown");
    press(surface(), at(1.3, -0.2), "pointerMove");
    press(surface(), at(1.3, -0.2), "pointerUp");
    expect(rig.params()[key("zoom", "centreX")]).toBe(100);
    expect(rig.params()[key("zoom", "centreY")]).toBe(0);
  });

  it("writes to the mask it was held for", () => {
    const { rig, surface } = setup("zoom", {}, "m1");
    press(surface(), at(0.3, 0.6), "pointerDown");
    press(surface(), at(0.3, 0.6), "pointerUp");
    expect(rig.maskParams("m1")[key("zoom", "centreX")]).toBe(30);
    expect(rig.params()[key("zoom", "centreX")]).toBeUndefined();
    expect(rig.maskCommits).toEqual([{ mask: "m1", label: "Zoom centre" }]);
  });

  it("is let go with Escape", () => {
    const { rig } = setup("zoom");
    act(() => rig.tool()?.onEscape?.());
    act(() => rig.takeCanvas());
    expect(isCentreHeld("zoom", null)).toBe(false);
  });

  it("is let go when another photo opens", () => {
    const { rig } = setup("zoom");
    act(() => rig.openPhoto("photo-2", {}));
    expect(rig.tool()).toBeNull();
  });
});
