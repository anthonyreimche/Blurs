// Blurs — Safelight extension (MIT).
//
// An Orton glow and four everyday blurs: Gaussian, Motion, Zoom and Spin.
// Registers a scene-linear GPU stage per effect (stage.ts), the Develop panel
// (Panel.tsx), which also edits a mask's blurs, and the centre tool Zoom and
// Spin place their centre with (centre.tsx).

import { initCentre, releaseCentre } from "./centre";
import { BlursPanel } from "./Panel";
import { PANEL_ID, STAGE, allKeys, resetPatch } from "./params";
import { initRuntime } from "./rt";
import type { SafelightAPI } from "./safelight";
import { allStages } from "./stage";

let host: SafelightAPI | null = null;
let stops: (() => void)[] = [];

export function activate(api: SafelightAPI): void {
  initRuntime(api);
  initCentre();
  host = api;

  // An untouched photo's stages work out no draws, so they are dormant and
  // their inline gates keep them bit-exact where they still run.
  for (const stage of allStages()) api.registerProcessingStage(stage);

  api.registerPanel({
    id: PANEL_ID,
    title: "Blurs",
    component: BlursPanel,
    defaultDock: { module: "develop", direction: "right", order: 10, width: 268 },
    modules: ["develop"],
    onReset: () => {
      const dev = api.stores.useDevelopStore.getState();
      dev.setDynParams(resetPatch());
      void dev.commitEdit("Blurs reset", { detail: "All settings" });
    },
    mask: { component: BlursPanel, owns: allKeys() },
  });

  // Another photo has its own centres.
  stops = [
    api.stores.useDevelopStore.subscribe((s, prev) => {
      if (s.photoId !== prev.photoId) releaseCentre();
    }),
  ];
}

export function deactivate(): void {
  const api = host;
  if (!api) return;
  host = null;
  // A throw here would skip the host's sweep of this extension's
  // registrations, so a failure is logged instead.
  try {
    for (const stop of stops) stop();
    stops = [];
    api.develop.setCanvasTool(null);
    for (const id of Object.values(STAGE)) api.unregisterProcessingStage(id);
  } catch (err) {
    console.warn("[blurs] deactivate failed:", err);
  }
}
