import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BatteryProvider, defaultState } from "@/context/BatteryContext";
import type { Timeslots } from "@/lib/types";
import ScheduleManager from "./ScheduleManager";

function renderSlots(timeslots: Timeslots, connected = true): string {
  const previousSlots = defaultState.timeslots;
  const previousConnection = defaultState.isConnected;
  defaultState.timeslots = timeslots;
  defaultState.isConnected = connected;
  try {
    return renderToStaticMarkup(
      <BatteryProvider><ScheduleManager /></BatteryProvider>,
    );
  } finally {
    defaultState.timeslots = previousSlots;
    defaultState.isConnected = previousConnection;
  }
}

function emptySlots(): Timeslots {
  const slots: Timeslots = { ...defaultState.timeslots };
  for (const type of ["Charge", "Discharge"]) {
    for (const number of [1, 2, 3]) {
      slots[`${type}_start_time_slot_${number}`] = "00:00:00";
      slots[`${type}_end_time_slot_${number}`] = "00:00:00";
    }
  }
  return slots;
}

test("hides cleared slots and preserves configured slot numbers and midnight windows", () => {
  const slots = emptySlots();
  slots.Charge_start_time_slot_2 = "23:30:00";
  slots.Charge_end_time_slot_2 = "05:30:00";
  slots.Discharge_end_time_slot_3 = "06:00:00";
  const html = renderSlots(slots);
  assert.match(html, /Charge Slot 2/);
  assert.match(html, /Discharge Slot 3/);
  assert.doesNotMatch(html, /Charge Slot [13]|Discharge Slot [12]/);
  assert.match(html, /Add charge slot/);
  assert.match(html, /Add discharge slot/);
});

test("does not offer an occupied or unknown slot for adding", () => {
  const slots = emptySlots();
  for (const number of [1, 2, 3]) {
    slots[`Charge_start_time_slot_${number}`] = "01:00";
    slots[`Charge_end_time_slot_${number}`] = "02:00";
  }
  slots.Discharge_start_time_slot_2 = "";
  slots.Discharge_end_time_slot_2 = "";
  slots.Discharge_start_time_slot_1 = "03:00";
  slots.Discharge_end_time_slot_1 = "04:00";
  slots.Discharge_start_time_slot_3 = "05:00";
  slots.Discharge_end_time_slot_3 = "06:00";
  const html = renderSlots(slots);
  assert.doesNotMatch(html, /Add charge slot|Add discharge slot/);
  assert.doesNotMatch(html, /Discharge Slot 2/);
});

test("keeps non-midnight equal times visible and disables removal while disconnected", () => {
  const slots = emptySlots();
  slots.Charge_start_time_slot_1 = "06:00";
  slots.Charge_end_time_slot_1 = "06:00";
  const html = renderSlots(slots, false);
  assert.match(html, /Charge Slot 1/);
  assert.match(html, /disabled="" aria-label="Remove charge slot 1"/);
  assert.match(html, /Connect to MQTT to manage slots/);
});
