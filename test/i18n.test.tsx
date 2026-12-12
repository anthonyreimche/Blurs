// Blurs in the interface's language (Safelight 3.2.11, #326). Its panel and
// centre handle read their text through api.i18n, keyed by the English, and
// what it registers (the panel's title) Safelight translates under the same
// key. Every locale file translates every key the extension shows.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CentreOverlay, holdCentre } from "../src/centre";
import { activate, deactivate } from "../src/index";
import { BlursPanel } from "../src/Panel";
import { React } from "../src/rt";
import type { ParamScope } from "../src/safelight";
import manifest from "../safelight.json";
import { fakeApi, type Rig } from "./support/fake-api";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

afterEach(() => {
  cleanup();
  deactivate();
});

/** Holds Zoom's centre on the photo, as its switch does, and draws the handle. */
function showCentre(rig: Rig) {
  act(() => rig.setImageRect({ x: 0, y: 0, w: 600, h: 400 }));
  let scope: ParamScope | null = null;
  function Arm() {
    scope = rig.api.develop.useParamScope();
    return null;
  }
  render(<Arm />);
  if (!scope) throw new Error("no scope");
  const held: ParamScope = scope;
  act(() => holdCentre("zoom", held));
  return render(<CentreOverlay />);
}

/** Every key Blurs shows: what it registers, what its panel asks for for the
 *  photo and in a mask, and the centre handle's tooltip. */
function shownKeys(): Set<string> {
  const rig = fakeApi();
  activate(rig.api);
  const keys = new Set<string>([manifest.name, ...rig.panels.map((p) => p.title)]);
  render(<BlursPanel />);
  cleanup();
  rig.editMask("m1");
  render(<BlursPanel />);
  cleanup();
  rig.editMask(null);
  showCentre(rig);
  for (const k of rig.asked) keys.add(k);
  return keys;
}

describe("Blurs in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = [...shownKeys()].sort();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels its sections, sliders and blend in the language in use, and keeps Undo's step names in English", () => {
    const de = locale("de");
    const rig = fakeApi({}, { language: "de", messages: de });
    activate(rig.api);
    const view = render(<BlursPanel />);
    const sections = [...view.container.querySelectorAll("[data-section]")].map((s) => s.getAttribute("data-section"));
    expect(sections).toEqual(["Orton", de.Gaussian, de.Motion, de.Zoom, de.Spin]);
    const sliders = rig.sliders(view.container);
    expect(sliders.map((s) => s.label)).toContain(de.Brightness);
    expect(sliders.map((s) => s.label)).not.toContain("Brightness");
    const screen = view.container.querySelector('[data-value="screen"]');
    expect(screen?.textContent).toBe(de.Screen);
    const centre = [...view.container.querySelectorAll("button")].find((b) => b.textContent === de.Centre);
    expect(centre?.title).toBe(de["Put the centre on the photo: click where it goes, or drag its handle"]);
    const radius = sliders.find((s) => s.label === de.Radius);
    radius?.onChange(10);
    radius?.onCommit?.();
    expect(rig.commits).toEqual(["Gaussian radius"]);
  });
});
