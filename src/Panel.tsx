// The Develop panel: a section per effect, core sliders only, each explained
// in its tooltip; Orton's blend above its sliders, and the Centre switch in
// the Zoom and Spin headers. Sliders write the bag live and commit on release
// with their own label; one that turns Zoom or Spin on places a centre at rest
// in the middle of the frame with it.
//
// It edits whatever useParamScope hands it: the photo's bag in the dock, a
// mask's in the Masking panel's Adjust tab.

import { CENTRE_TIP, centreOnTurningOn, centreText, holdCentre, releaseCentre, releaseCentreFor, useCentreHeld, type CentreEffect } from "./centre";
import { BLEND_LABELS, EFFECTS, SCREEN, SOFT_LIGHT, type Effect } from "./model";
import { LABEL, RANGE, STAGE, key, readControl, readEffect, type Range } from "./params";
import { React, api } from "./rt";
import type { SegmentedOption } from "./safelight";

export interface SliderSpec {
  control: string;
  label: string;
  tip: string;
}

export interface SectionSpec {
  effect: Effect;
  title: string;
  sliders: readonly SliderSpec[];
}

const TITLE: Readonly<Record<Effect, string>> = { orton: "Orton", gaussian: "Gaussian", motion: "Motion", zoom: "Zoom", spin: "Spin" };

const MIX_TIP = "How much of the blurred photo shows over the sharp one";

const TIPS: { readonly [E in Effect]: readonly (readonly [string, string])[] } = {
  orton: [
    ["blur", "How soft the glowing copy is"],
    ["brightness", "Brightens or darkens the glowing copy, up to two stops"],
    ["saturation", "Strengthens or mutes the glowing copy's colour"],
    ["mixAmount", "How much of the glowing copy lies over the photo. 0 is off."],
  ],
  gaussian: [
    ["radius", "How far the blur spreads. 0 is off."],
    ["mixAmount", MIX_TIP],
  ],
  motion: [
    ["travel", "How long the streaks are, up to a tenth of the photo's long edge. 0 is off."],
    ["angle", "The streaks' direction, in degrees from level"],
    ["mixAmount", MIX_TIP],
  ],
  zoom: [
    ["amount", "How far the streaks run out from the centre. 0 is off."],
    ["mixAmount", MIX_TIP],
  ],
  spin: [
    ["angle", "How far the photo turns around the centre, in degrees. 0 is off."],
    ["mixAmount", MIX_TIP],
  ],
};

export const SECTIONS: readonly SectionSpec[] = EFFECTS.map((effect) => ({
  effect,
  title: TITLE[effect],
  sliders: TIPS[effect].map(([control, tip]) => ({ control, label: (LABEL[effect] as Readonly<Record<string, string>>)[control], tip })),
}));

export const BLEND_OPTIONS: readonly (SegmentedOption & { label: string })[] = [
  { value: "soft-light", label: BLEND_LABELS[SOFT_LIGHT], title: "Glows in the light areas and deepens the dark ones, as the classic slide sandwich does" },
  { value: "screen", label: BLEND_LABELS[SCREEN], title: "Only ever lightens: a brighter, hazier glow" },
];

export function commitLabel(title: string, label: string): string {
  return `${title} ${label.toLowerCase()}`;
}

/** Core's Slider prints its value raw, so a bag value off the step is shown
 *  snapped; the bag keeps what it holds. */
const snap = (v: number, r: Range): number => {
  const decimals = (String(r.step).split(".")[1] ?? "").length;
  return Number((Math.round((v - r.min) / r.step) * r.step + r.min).toFixed(decimals));
};

const rangeOf = (effect: Effect, control: string): Range => (RANGE[effect] as Readonly<Record<string, Range>>)[control];

export function BlursPanel() {
  const { Slider } = api.components;
  const { Button, Section, SegmentedControl, Stack } = api.ui;
  const scope = api.develop.useParamScope();
  const bag = scope.getParams();
  const t = api.i18n.useT();
  const held: Readonly<Record<CentreEffect, boolean>> = {
    zoom: useCentreHeld("zoom", scope.maskId),
    spin: useCentreHeld("spin", scope.maskId),
  };

  const maskId = scope.maskId;
  const centred = React.useRef(false);
  React.useEffect(() => () => releaseCentreFor(maskId), [maskId]);

  const slider = (spec: SectionSpec, s: SliderSpec) => {
    const range = rangeOf(spec.effect, s.control);
    const qualified = `${STAGE[spec.effect]}.${s.control}`;
    return (
      <Slider
        key={s.control}
        label={t(s.label)}
        title={t(s.tip)}
        value={snap(readControl(spec.effect, s.control, bag), range)}
        min={range.min}
        max={range.max}
        step={range.step}
        defaultValue={readControl(spec.effect, s.control, {})}
        onChange={(v: number) => {
          const patch = { [qualified]: v };
          const centre = centreOnTurningOn(spec.effect, scope.getParams(), patch);
          if (Object.keys(centre).length > 0) centred.current = true;
          scope.setParams({ ...patch, ...centre });
        }}
        // Undo's step names are stored with the edit, so they stay English.
        onCommit={() => {
          const { effect } = spec;
          const label = commitLabel(spec.title, s.label);
          const placed = centred.current;
          centred.current = false;
          if (!placed || (effect !== "zoom" && effect !== "spin")) return scope.commit(label);
          const at = readEffect(effect, scope.getParams());
          const shown = snap(readControl(effect, s.control, scope.getParams()), range);
          scope.commit(label, { detail: `${s.label} ${shown} · Centre ${centreText(at.centreX, at.centreY)}` });
        }}
      />
    );
  };

  const centre = (effect: CentreEffect) => (
    <Button size="sm" active={held[effect]} title={t(CENTRE_TIP)} onClick={() => (held[effect] ? releaseCentre() : holdCentre(effect, scope))}>
      {t("Centre")}
    </Button>
  );

  const blend = (
    <SegmentedControl
      size="sm"
      value={readControl("orton", "blend", bag) > 0.5 ? "screen" : "soft-light"}
      options={BLEND_OPTIONS.map((o) => ({ ...o, label: t(o.label), title: o.title && t(o.title) }))}
      onChange={(v) => {
        scope.setParams({ [key("orton", "blend")]: v === "screen" ? SCREEN : SOFT_LIGHT });
        scope.commit("Orton blend");
      }}
    />
  );

  const section = (spec: SectionSpec) => {
    const sliders = <Stack gap={2}>{spec.sliders.map((s) => slider(spec, s))}</Stack>;
    const right = spec.effect === "zoom" || spec.effect === "spin" ? centre(spec.effect) : undefined;
    return (
      <Section key={spec.effect} title={t(spec.title)} right={right}>
        {spec.effect === "orton" ? (
          <Stack gap={8}>
            {blend}
            {sliders}
          </Stack>
        ) : (
          sliders
        )}
      </Section>
    );
  };

  // The dock's core panels inset 12 px; a mask's section card insets for us.
  const inset = scope.maskId === null ? { padding: 12 } : undefined;
  return (
    <Stack gap={8} style={inset}>
      {SECTIONS.map(section)}
    </Stack>
  );
}

