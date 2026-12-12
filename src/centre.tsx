// Zoom's and Spin's centre on the photo. The Centre switch in either section
// holds the canvas for that effect in the scope it was pressed in (the photo,
// or a mask's card): a press anywhere on the photo puts the centre there and
// a drag carries it, and a drag on the centre's handle moves it from where it
// was. Each gesture writes live and commits once, one undo step. Ctrl, Cmd
// and Space pan and zoom as always (the tool is zoomable); Escape, a second
// click on the switch, closing that panel or opening another photo lets the
// canvas go.
//
// The centre lives in source UV through the canvas's own mapping, so it stays
// on the same part of the photo through zoom, pan, crop and straighten, as the
// stages read it through sourceUv. A centre at rest sits in the middle of the
// uncropped photo, which a crop can leave outside the frame, so turning the
// effect on from the panel puts it in the middle of the frame the person sees
// instead, in the same step (centreOnTurningOn).

import type { PointerEvent } from "react";
import { REST, active, type Effect } from "./model";
import { centrePatch, readEffect, type Bag, type Patch } from "./params";
import { React, api } from "./rt";
import type { AppStore, CanvasTool, ParamScope } from "./safelight";

export type CentreEffect = "zoom" | "spin";

/** A centre as History reads it: its place across and down the photo, in percent. */
export const centreText = (x: number, y: number): string => `${x}% across · ${y}% down`;

export const CENTRE_TIP = "Put the centre on the photo: click where it goes, or drag its handle";

const NAME: Readonly<Record<CentreEffect, string>> = { zoom: "Zoom", spin: "Spin" };

interface Target {
  effect: CentreEffect;
  scope: ParamScope;
}

interface CentreState {
  target: Target | null;
  setTarget(target: Target | null): void;
}

interface Uv {
  x: number;
  y: number;
}

interface Drag {
  pointerId: number;
  /** The pointer at the press, in source UV. */
  start: Uv;
  /** The centre the drag moves from. */
  from: Uv;
  moved: boolean;
}

let instance: AppStore<CentreState> | null = null;

export function initCentre(): void {
  instance = api.stores.create<CentreState>()((set) => ({ target: null, setTarget: (target) => set({ target }) }));
}

function store(): AppStore<CentreState> {
  if (!instance) throw new Error("Blurs' centre tool is used before activate()");
  return instance;
}

export const CENTRE_TOOL: CanvasTool = {
  overlay: CentreOverlay,
  zoomable: true,
  onEscape: () => store().getState().setTarget(null),
};

export function holdCentre(effect: CentreEffect, scope: ParamScope): void {
  store().getState().setTarget({ effect, scope });
  api.develop.setCanvasTool(CENTRE_TOOL);
}

export function releaseCentre(): void {
  if (!store().getState().target) return;
  store().getState().setTarget(null);
  api.develop.setCanvasTool(null);
}

/** Lets the canvas go if the switch in this scope took it. */
export function releaseCentreFor(maskId: string | null): void {
  if (store().getState().target?.scope.maskId === maskId) releaseCentre();
}

/** Whether `effect`'s switch in this scope took the canvas last. */
export function isCentreHeld(effect: CentreEffect, maskId: string | null): boolean {
  const target = store().getState().target;
  return target?.effect === effect && target.scope.maskId === maskId;
}

/** React hook: whether `effect`'s centre is on the photo for this scope now. */
export function useCentreHeld(effect: CentreEffect, maskId: string | null): boolean {
  const held = api.develop.useCanvasToolHeld();
  const mine = store()((s) => s.target?.effect === effect && s.target.scope.maskId === maskId);
  return held && mine;
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);

/** The middle of the frame the person sees, the crop's, as a point of the
 *  photo in source UV; null while the photo's size isn't known. */
function frameCentre(): Uv | null {
  const { params, sourceSize } = api.stores.useDevelopStore.getState();
  if (!(sourceSize.width > 0 && sourceSize.height > 0)) return null;
  const { region, inverse: m } = api.develop.geometry(params, sourceSize.width / sourceSize.height);
  const x = region.x + region.width / 2;
  const y = region.y + region.height / 2;
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
}

/** What a panel edit `patch` to `bag` places as well: when it turns Zoom or
 *  Spin on with the centre at rest, the centre goes in the middle of the
 *  frame; nothing otherwise. */
export function centreOnTurningOn(effect: Effect, bag: Bag, patch: Patch): Patch {
  if (effect !== "zoom" && effect !== "spin") return {};
  const before = readEffect(effect, bag);
  if (before.centreX !== REST[effect].centreX || before.centreY !== REST[effect].centreY) return {};
  if (active(effect, before) || !active(effect, readEffect(effect, { ...bag, ...patch }))) return {};
  const at = frameCentre();
  return at ? centrePatch(effect, at) : {};
}

export function CentreOverlay() {
  const overlay = api.develop.useDevelopOverlay();
  api.stores.useDevelopStore((s) => s.paramBag);
  api.stores.useDevelopStore((s) => s.params);
  const target = store()((s) => s.target);
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const root = React.useRef<HTMLDivElement | null>(null);
  const drag = React.useRef<Drag | null>(null);
  const t = api.i18n.useT();

  const { toScreen, toImage } = overlay;
  if (!toScreen || !toImage || !target) return null;
  const { effect, scope } = target;
  const p = readEffect(effect, scope.getParams());

  const pointerUv = (e: PointerEvent<Element>): Uv | null => {
    if (!root.current) return null;
    const at = api.develop.framePoint(root.current, e.clientX, e.clientY);
    return toImage(at.x, at.y);
  };

  const place = (uv: Uv) => {
    scope.setParams(centrePatch(effect, uv));
    redraw();
  };

  const begin = (e: PointerEvent<Element>, d: Omit<Drag, "pointerId">) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { ...d, pointerId: e.pointerId };
    redraw();
  };

  const onSurfaceDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const at = pointerUv(e);
    if (!at || at.x < 0 || at.x > 1 || at.y < 0 || at.y > 1) return;
    place(at);
    begin(e, { start: at, from: at, moved: true });
  };

  const onDotDown = (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0) return;
    const at = pointerUv(e);
    if (!at) return;
    begin(e, { start: at, from: { x: p.centreX / 100, y: p.centreY / 100 }, moved: false });
  };

  const onMove = (e: PointerEvent<Element>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId || e.buttons === 0) return;
    const at = pointerUv(e);
    if (!at || (!d.moved && at.x === d.start.x && at.y === d.start.y)) return;
    d.moved = true;
    place({ x: clamp01(d.from.x + at.x - d.start.x), y: clamp01(d.from.y + at.y - d.start.y) });
  };

  const onUp = (e: PointerEvent<Element>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
    if (d.moved) {
      const at = readEffect(effect, scope.getParams());
      scope.commit(`${NAME[effect]} centre`, { detail: centreText(at.centreX, at.centreY) });
    }
    redraw();
  };

  const tracking = { onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp, onLostPointerCapture: onUp };
  const { HandleDot } = api.develop;

  return (
    <div ref={root} style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div
        data-blurs-surface=""
        style={{ position: "absolute", inset: 0, cursor: api.cursors.resolve("crosshair"), touchAction: "none" }}
        onPointerDown={onSurfaceDown}
        {...tracking}
      />
      <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
        <HandleDot
          data-blurs-centre=""
          at={toScreen(p.centreX / 100, p.centreY / 100)}
          hot={drag.current !== null}
          title={t("Drag to move the centre")}
          onPointerDown={onDotDown}
          {...tracking}
        />
      </svg>
    </div>
  );
}
