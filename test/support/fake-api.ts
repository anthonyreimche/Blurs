// A stand-in Safelight API for unit tests, over real React and zustand. It has
// only what this extension uses: reading any other member throws, naming it,
// so a test shows what to add here when the extension starts using more.
//
// The develop store is a real zustand store holding the photo's param bag and
// the decoded size, with setDynParams and commitEdit, so the panel and the
// overlay re-render when it changes. Core's Slider is a stub that keeps the
// props it was last drawn with, so a test can drive a drag and its release.
// The param scope is the photo's, or a mask's bag after `editMask`. The canvas
// mapping is a plain rectangle (no crop or rotation): source UV (u, v) sits at
// (x + u·w, y + v·h). The photo's geometry is the whole image, unchanged,
// until `frame` gives it one, and each call to it is recorded. The canvas tool
// is recorded.

import * as React from "react";
import { create } from "zustand";
import type {
  ButtonProps,
  CanvasTool,
  DevelopOverlayState,
  DevelopParams,
  HandleDotProps,
  OverlayHandleProps,
  PanelContribution,
  ParamScope,
  PhotoGeometry,
  ProcessingStageContribution,
  RowProps,
  SafelightAPI,
  SectionProps,
  SegmentedControlProps,
  SliderProps,
  StackProps,
} from "../../src/safelight";
import { EXT_ID } from "../../src/params";
import { fakePasses } from "./passes";

export interface FakeDevelop {
  photoId: string | null;
  params: DevelopParams;
  paramBag: Record<string, unknown>;
  masks: Record<string, Record<string, unknown>>;
  sourceSize: { width: number; height: number; fullWidth: number; fullHeight: number; native: boolean };
  setDynParams(patch: Record<string, unknown>): void;
  commitEdit(label: string, options?: { detail?: string }): Promise<void>;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Rig {
  api: SafelightAPI;
  panels: PanelContribution[];
  stages: ProcessingStageContribution[];
  unregistered: string[];
  /** The photo's param bag, without defaults. */
  params(): Readonly<Record<string, unknown>>;
  /** A mask's bag. */
  maskParams(id: string): Readonly<Record<string, unknown>>;
  /** Undo steps, in order, with the mask they were made in (null: the photo). */
  commits: string[];
  /** The detail of each commit that gave one, in order. */
  details: string[];
  maskCommits: { mask: string | null; label: string }[];
  sliders(root: ParentNode): SliderProps[];
  /** Panels drawn from now on edit this mask's bag, or the photo's with null. */
  editMask(id: string | null): void;
  /** Opens another photo. */
  openPhoto(id: string, bag: Record<string, unknown>): void;
  /** The decoded photo's size, as Develop's sourceSize holds it. */
  decoded(width: number, height: number): void;
  /** The canvas tool held, or null. */
  tool(): CanvasTool | null;
  /** Another extension takes the canvas. */
  takeCanvas(): void;
  setImageRect(rect: Rect | null, imageAspect?: number): void;
  /** The photo's geometry from now on. */
  frame(geometry: PhotoGeometry): void;
  /** What api.develop.geometry was asked for. */
  geometryAsked: { params: DevelopParams; imageAspect: number }[];
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

/** Fills `{name}` placeholders the way core does; plural forms aren't needed here. */
const fill = (text: string, values?: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** The core develop params the store holds: only ever handed back to
 *  api.develop.geometry, so a marker stands in for them. */
export const DEVELOP_PARAMS = { exposure: 0 } as unknown as DevelopParams;

export function fakeApi(
  initial: Record<string, unknown> = {},
  { language = "en", messages = {} as Record<string, string> } = {},
): Rig {
  const asked = new Set<string>();
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return fill(messages[key] ?? key, values);
  };
  const panels: PanelContribution[] = [];
  const stages: ProcessingStageContribution[] = [];
  const unregistered: string[] = [];
  const commits: string[] = [];
  const details: string[] = [];
  const maskCommits: { mask: string | null; label: string }[] = [];
  const sliderProps = new Map<number, SliderProps>();
  let nextSlider = 0;
  let editing: string | null = null;
  let geometry: PhotoGeometry = { region: { x: 0, y: 0, width: 1, height: 1 }, inverse: IDENTITY, forward: IDENTITY };
  const geometryAsked: { params: DevelopParams; imageAspect: number }[] = [];

  const develop = create<FakeDevelop>()((set) => ({
    photoId: "photo-1",
    params: DEVELOP_PARAMS,
    paramBag: { ...initial },
    masks: {},
    sourceSize: { width: 3072, height: 2048, fullWidth: 6000, fullHeight: 4000, native: true },
    setDynParams: (patch) => set((s) => ({ paramBag: { ...s.paramBag, ...patch } })),
    commitEdit: async (label, options) => {
      commits.push(label);
      if (options?.detail) details.push(options.detail);
      maskCommits.push({ mask: null, label });
    },
  }));

  const scopeFor = (maskId: string | null): ParamScope =>
    maskId === null
      ? {
          maskId: null,
          getParam: (k) => develop.getState().paramBag[k],
          getParams: () => develop.getState().paramBag,
          setParams: (patch) => develop.getState().setDynParams(patch),
          commit: (label, options) => void develop.getState().commitEdit(label, options),
        }
      : {
          maskId,
          getParam: (k) => develop.getState().masks[maskId]?.[k],
          getParams: () => develop.getState().masks[maskId] ?? {},
          setParams: (patch) =>
            develop.setState((s) => ({ masks: { ...s.masks, [maskId]: { ...s.masks[maskId], ...patch } } })),
          commit: (label, options) => {
            maskCommits.push({ mask: maskId, label });
            if (options?.detail) details.push(options.detail);
          },
        };

  const tool = create<{ held: CanvasTool | null }>()(() => ({ held: null }));
  const layout = create<{ rect: Rect | null; aspect: number; nonce: number }>()(() => ({ rect: null, aspect: 1.5, nonce: 0 }));

  function useDevelopOverlay(): DevelopOverlayState {
    const { rect, aspect, nonce } = layout();
    if (!rect) {
      return {
        rect: null,
        imageRect: null,
        nonce,
        toScreen: null,
        toImage: null,
        radiusToScreen: null,
        radiusToImage: null,
        region: null,
        imageAspect: aspect,
        zoomScale: 1,
      };
    }
    return {
      rect,
      imageRect: rect,
      nonce,
      toScreen: (u, v) => ({ x: rect.x + u * rect.w, y: rect.y + v * rect.h }),
      toImage: (x, y) => ({ x: (x - rect.x) / rect.w, y: (y - rect.y) / rect.h }),
      radiusToScreen: (r) => r * rect.h,
      radiusToImage: (px) => px / rect.h,
      region: { x: 0, y: 0, width: 1, height: 1 },
      imageAspect: aspect,
      zoomScale: 1,
    };
  }

  function Slider(props: SliderProps) {
    const id = React.useRef(nextSlider++).current;
    sliderProps.set(id, props);
    return React.createElement("div", { "data-slider": id, title: props.title }, `${props.label} ${props.value}`);
  }

  const e = React.createElement;
  const grab = (kind: string, { hot, selected, cursor, title, ...rest }: OverlayHandleProps) => ({
    props: { "data-handle": kind, "data-hot": String(hot === true), "data-selected": String(selected === true), "data-cursor": cursor ?? "", ...rest },
    title: title ? e("title", null, title) : null,
  });
  const HandleDot = ({ at, ...props }: HandleDotProps) => {
    const g = grab("dot", props);
    return e("circle", { cx: at.x, cy: at.y, ...g.props }, g.title);
  };
  const tokens = new Proxy({}, { get: (_t, k) => `var(--${String(k)})` });
  const ui = {
    Stack: ({ children, gap, style }: StackProps) => e("div", { "data-stack-gap": gap, style }, children),
    Row: ({ children, gap, wrap, style }: RowProps) => e("div", { "data-row-gap": gap, "data-wrap": wrap, style }, children),
    Button: ({ active, variant: _variant, size, full: _full, ...rest }: ButtonProps) =>
      e("button", { type: "button", "aria-pressed": active === undefined ? undefined : active, "data-size": size, ...rest }),
    Section: ({ title, right, children }: SectionProps) =>
      e("section", { "data-section": String(title) }, e("header", null, title, right), children),
    SegmentedControl: ({ value, onChange, options, size }: SegmentedControlProps) =>
      e(
        "div",
        { "data-segmented": value, "data-size": size },
        options.map((o) =>
          e("button", { key: o.value, type: "button", "data-value": o.value, title: o.title, "aria-pressed": o.value === value, onClick: () => onChange(o.value) }, o.label),
        ),
      ),
    tokens,
  };

  const members = {
    version: 1,
    extensionId: EXT_ID,
    react: React,
    registerPanel: (c: PanelContribution) => void panels.push(c),
    registerProcessingStage: (c: ProcessingStageContribution) => void stages.push(c),
    unregisterProcessingStage: (id: string) => void unregistered.push(id),
    i18n: {
      t,
      useT: () => t,
      language: () => language,
      useLanguage: () => language,
      onChange: () => () => {},
    },
    components: { Slider },
    cursors: { resolve: (token: string) => token },
    develop: {
      passes: fakePasses().passes,
      // Core's hook re-renders its panel when the scope's values change.
      useParamScope: () => {
        develop((s) => s.paramBag);
        develop((s) => s.masks);
        return scopeFor(editing);
      },
      useDevelopOverlay,
      geometry: (params: DevelopParams, imageAspect: number): PhotoGeometry => {
        geometryAsked.push({ params, imageAspect });
        return structuredClone(geometry);
      },
      HandleDot,
      framePoint: (el: Element, clientX: number, clientY: number) => {
        const r = el.getBoundingClientRect();
        return { x: clientX - r.left, y: clientY - r.top };
      },
      setCanvasTool: (t: CanvasTool | null) => tool.setState({ held: t }),
      useCanvasToolHeld: () => tool((s) => s.held !== null),
    },
    ui,
    stores: { create, useDevelopStore: develop },
  };

  return {
    // The fake implements only what the extension reads; the strict proxy
    // throws, naming the member, on anything else.
    api: strict(members, "api") as unknown as SafelightAPI,
    panels,
    stages,
    unregistered,
    params: () => develop.getState().paramBag,
    maskParams: (id) => develop.getState().masks[id] ?? {},
    commits,
    details,
    maskCommits,
    editMask: (id) => {
      editing = id;
    },
    openPhoto: (id, bag) => develop.setState({ photoId: id, paramBag: { ...bag } }),
    decoded: (width, height) =>
      develop.setState({ sourceSize: { width: Math.min(width, 3072), height: Math.min(height, 3072), fullWidth: width, fullHeight: height, native: true } }),
    tool: () => tool.getState().held,
    takeCanvas: () => tool.setState({ held: null }),
    setImageRect: (rect, aspect = 1.5) => layout.setState((s) => ({ rect, aspect, nonce: s.nonce + 1 })),
    frame: (g) => {
      geometry = g;
    },
    geometryAsked,
    asked,
    sliders: (root) =>
      [...root.querySelectorAll("[data-slider]")].map((el) => {
        const props = sliderProps.get(Number(el.getAttribute("data-slider")));
        if (!props) throw new Error("a slider without props");
        return props;
      }),
  };
}

/** Wraps a plain object so reading a member it lacks throws, naming the member. */
function strict<T extends object>(target: T, path: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      if (typeof key === "symbol" || key === "then" || key === "toJSON") return Reflect.get(obj, key, receiver);
      if (!(key in obj)) throw new Error(`The fake API has no ${path}.${key}. Add it to test/support/fake-api.ts.`);
      const value: unknown = Reflect.get(obj, key, receiver);
      const isPlainObject = typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
      return isPlainObject && key !== "react" && key !== "tokens" ? strict(value, `${path}.${key}`) : value;
    },
  });
}
