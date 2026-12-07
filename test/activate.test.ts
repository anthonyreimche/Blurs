import { afterEach, describe, expect, it } from "vitest";
import { activate, deactivate } from "../src/index";
import { REST } from "../src/model";
import { BlursPanel } from "../src/Panel";
import { STAGE, allKeys, bagPatch, resetPatch } from "../src/params";
import { fakeApi } from "./support/fake-api";

afterEach(() => deactivate());

describe("activate", () => {
  it("registers a stage per effect and the Develop panel, which also edits a mask's blurs", () => {
    const rig = fakeApi();
    activate(rig.api);
    expect(rig.stages.map((s) => s.id)).toEqual(Object.values(STAGE));
    expect(rig.panels).toHaveLength(1);
    expect(rig.panels[0]).toMatchObject({
      id: "blurs.panel",
      title: "Blurs",
      component: BlursPanel,
      modules: ["develop"],
      defaultDock: { module: "develop", direction: "right", order: 10, width: 268 },
      mask: { component: BlursPanel, owns: allKeys() },
    });
  });

  it("resets every control to rest in one commit", () => {
    const rig = fakeApi(bagPatch({ ...REST, gaussian: { radius: 40, mixAmount: 50 }, orton: { ...REST.orton, mixAmount: 70 } }));
    activate(rig.api);
    rig.panels[0].onReset?.();
    expect(rig.params()).toEqual(resetPatch());
    expect(rig.commits).toEqual(["Blurs reset"]);
  });

  it("drops the stages and lets the canvas go on deactivate", () => {
    const rig = fakeApi();
    activate(rig.api);
    rig.api.develop.setCanvasTool({ overlay: () => null });
    deactivate();
    expect(rig.unregistered).toEqual(Object.values(STAGE));
    expect(rig.tool()).toBeNull();
  });
});
