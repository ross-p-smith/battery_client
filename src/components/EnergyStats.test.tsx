import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BatteryProvider, defaultState } from "@/context/BatteryContext";
import EnergyStats from "./EnergyStats";

test("omits solar and GivTCP rates while preserving energy statistics", () => {
  const previousEnergy = defaultState.energy;
  defaultState.energy = {
    Today: {
      ...previousEnergy.Today,
      PV_Energy_Today_kWh: 123.4,
      Import_Energy_Today_kWh: 12.3,
    },
    Total: {
      ...previousEnergy.Total,
      PV_Energy_Total_kWh: 567.8,
      Import_Energy_Total_kWh: 45.6,
    },
    Rates: {
      ...previousEnergy.Rates,
      Current_Rate: 99,
      Current_Rate_Type: "Day",
      Import_ppkwh_Today: 88,
    },
  };
  try {
    const html = renderToStaticMarkup(
      <BatteryProvider><EnergyStats /></BatteryProvider>,
    );
    assert.doesNotMatch(html, /Solar|123\.4|567\.8|Current Rate|Import avg|p\/kWh/);
    for (const label of [
      "Grid Import",
      "Grid Export",
      "Battery Charge",
      "Battery Discharge",
      "House Load",
      "Self Consumption",
      "Inverter Output",
      "Battery Throughput",
    ]) {
      assert.match(html, new RegExp(label));
    }
    assert.match(html, /12\.3 kWh/);
    assert.match(html, /Total: 45\.6 kWh/);
  } finally {
    defaultState.energy = previousEnergy;
  }
});
