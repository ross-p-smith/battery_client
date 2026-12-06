import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BatteryProvider, defaultState } from "@/context/BatteryContext";
import PowerFlowDiagram from "./PowerFlowDiagram";

test("omits solar while preserving grid, battery and house flows", () => {
  const previousPower = defaultState.power;
  defaultState.power = {
    Flows: {
      ...previousPower.Flows,
      Solar_to_House: 300,
      Solar_to_Battery: 200,
      Solar_to_Grid: 100,
      Grid_to_House: 250,
      Battery_to_House: 500,
    },
    Power: {
      ...previousPower.Power,
      Import_Power: 250,
      Load_Power: 750,
    },
  };
  try {
    const html = renderToStaticMarkup(
      <BatteryProvider><PowerFlowDiagram /></BatteryProvider>,
    );
    assert.doesNotMatch(html, /Solar/);
    assert.match(html, /Grid/);
    assert.match(html, /Battery/);
    assert.match(html, /House Load/);
    assert.match(html, /250 W/);
    assert.match(html, /500 W/);
    assert.match(html, /750 W/);
  } finally {
    defaultState.power = previousPower;
  }
});
