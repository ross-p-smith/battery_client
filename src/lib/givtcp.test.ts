import assert from "node:assert/strict";
import { test } from "node:test";
import { controlCommandError, durationCommandError, pauseTime, pauseWindowPosition } from "./control";
import { dataFreshness, notificationDate, notificationText } from "./telemetry";
import type { BatteryState } from "./types";

test("uses explicit empty sentinels without treating missing telemetry as all-clear", () => {
  for (const value of ["None", "No notifications", "No warnings", "No faults"]) {
    assert.equal(notificationText(value), "");
  }
  assert.equal(notificationText(undefined), null);
  assert.equal(notificationText(""), null);
  assert.equal(notificationText("Fault code 0004"), "Fault code 0004");
  assert.equal(notificationDate("not a date"), null);
  assert.equal(notificationDate("2026-02-30T10:00:00Z"), null);
  assert.equal(notificationDate("2026-12-05T15:00:00+01:00")?.toISOString(), "2026-12-05T14:00:00.000Z");
});

test("advances register age and distinguishes recovery, disconnect and unknown freshness", () => {
  const state = { isConnected: true, stats: { status: "online", Data_Age: 1 }, dataAgeReceivedAt: 1000 };
  assert.deepEqual(dataFreshness(state, 2000), { age: 2, reason: null });
  assert.equal(dataFreshness(state, 300000).reason, null);
  assert.equal(dataFreshness(state, 301001).reason, "Register data is stale");
  assert.equal(dataFreshness({ ...state, stats: { ...state.stats, status: "paused" } }, 2000).reason, "GivTCP recovery pause");
  assert.equal(dataFreshness({ ...state, isConnected: false }, 2000).reason, "MQTT disconnected");
  assert.equal(dataFreshness({ ...state, dataAgeReceivedAt: null }, 2000).age, null);
});

test("validates pause windows and compares overnight windows against inverter wall-clock time", () => {
  assert.equal(pauseTime(undefined), null);
  assert.equal(pauseTime("00:00:00"), "00:00");
  assert.equal(pauseTime("24:00"), null);
  assert.equal(pauseTime("12:00:30"), null);
  assert.equal(pauseWindowPosition("23:29", "05:31", "2026-12-05T00:00:00+00:00"), "Inside the configured pause window");
  assert.equal(pauseWindowPosition("23:29", "05:31", "2026-12-05T05:31:00+00:00"), "Outside the configured pause window");
  assert.equal(pauseWindowPosition("06:00", "07:00", "2026-12-05T06:30:00+01:00"), "Inside the configured pause window");
  assert.match(pauseWindowPosition("00:00", "00:00", "2026-12-05T06:30:00+00:00"), /device-dependent/);
});

test("blocks recovery writes and unsupported pauses while preserving valid online commands", async () => {
  const { defaultState } = await import("@/context/BatteryContext");
  const state: BatteryState = {
    ...defaultState, isConnected: true,
    stats: { ...defaultState.stats, status: "online" },
    control: { ...defaultState.control, Battery_pause_mode: "PauseDischarge", Temp_Pause_Discharge: "Normal" },
    timeslots: { ...defaultState.timeslots, Battery_pause_start_time_slot: "23:29:00" },
  };
  assert.equal(controlCommandError("setBatteryMode", "Eco", state), null);
  assert.equal(controlCommandError("setPauseStart", "23:30", state), null);
  assert.match(controlCommandError("setBatteryReserve", "10", { ...state, stats: { ...state.stats, status: "paused" } }) ?? "", /recovery pause/);
  assert.match(controlCommandError("setPauseStart", "99:00", state) ?? "", /HH:MM/);
  assert.match(controlCommandError("tempPauseCharge", "30", state) ?? "", /support has not been reported/);
  assert.equal(controlCommandError("tempPauseDischarge", "Cancel", state), null);
  for (const value of ["0", "-1", "1.5", "251", "", "bad", "Infinity"]) {
    assert.match(durationCommandError("tempPauseDischarge", value) ?? "", /whole number from 1 to 250/);
  }
  for (const value of ["1", "250", "Cancel"]) {
    assert.equal(durationCommandError("tempPauseDischarge", value), null);
  }
});
