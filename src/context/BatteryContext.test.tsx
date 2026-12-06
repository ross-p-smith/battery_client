import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NEXT_PUBLIC_INVERTER_SERIAL ||= "TEST-INVERTER";

test("routes notifications as text and retains the latest event after active alerts clear", async () => {
  const { defaultState, reducer } = await import("./BatteryContext");
  const { config } = await import("@/lib/config");
  let state = defaultState;
  for (const [key, value] of Object.entries({
    Active_Notifications: "Fault code 0004",
    Last_Notification: "Fault code 0004",
    Last_Notification_Time: "2026-12-05T15:00:00+00:00",
    Fault_Code: "0004", Warning_Code: "0000", status: "Fault",
  })) {
    state = reducer(state, { type: "MQTT_MESSAGE", path: [config.inverterSerial, key], value, retained: true });
  }
  assert.equal(state.inverterNotifications.Fault_Code, "0004");
  assert.equal(state.inverterNotifications.status, "Fault");
  assert.equal(state.stats.status, "offline");
  state = reducer(state, {
    type: "MQTT_MESSAGE", path: [config.inverterSerial, "Active_Notifications"], value: "No notifications",
  });
  assert.equal(state.inverterNotifications.Last_Notification, "Fault code 0004");
  assert.equal(state.inverterNotifications.Last_Notification_Time, "2026-12-05T15:00:00+00:00");
  assert.deepEqual(state.notifications, []);
});

test("retained ages are unknown and a disconnect invalidates the live age baseline", async () => {
  const { defaultState, reducer } = await import("./BatteryContext");
  const { dataFreshness } = await import("@/lib/telemetry");
  let state = { ...defaultState, isConnected: true, stats: { ...defaultState.stats, status: "online" } };
  state = reducer(state, { type: "MQTT_MESSAGE", path: ["Stats", "Data_Age"], value: "0.7", retained: true });
  assert.equal(dataFreshness(state, Date.now()).age, null);
  state = reducer(state, { type: "MQTT_MESSAGE", path: ["Stats", "Data_Age"], value: "0.7" });
  assert.equal(state.stats.Data_Age, 0.7);
  assert.ok(state.dataAgeReceivedAt !== null);
  state = reducer(state, { type: "SET_CONNECTED", connected: false });
  state = reducer(state, { type: "SET_CONNECTED", connected: true });
  assert.equal(dataFreshness(state, Date.now()).reason, "Data freshness unknown");
  for (const value of ["-1", "bad", "", "Infinity"]) {
    state = reducer(state, { type: "MQTT_MESSAGE", path: ["Stats", "Data_Age"], value });
    assert.equal(dataFreshness(state, Date.now()).age, null);
  }
});

test("confirms separate window writes only from non-retained telemetry and does not revive interrupted commands", async () => {
  const { defaultState, reducer } = await import("./BatteryContext");
  let state = { ...defaultState, stats: { ...defaultState.stats, status: "online" } };
  state = reducer(state, {
    type: "COMMAND_SENT", id: "start", command: "setPauseStart", label: "Start",
    watchKeys: ["Battery_pause_start_time_slot"], payload: "23:29",
  });
  state = reducer(state, {
    type: "COMMAND_SENT", id: "end", command: "setPauseEnd", label: "End",
    watchKeys: ["Battery_pause_end_time_slot"], payload: "05:31",
  });
  state = reducer(state, {
    type: "MQTT_MESSAGE", path: ["Timeslots", "Battery_pause_start_time_slot"], value: "23:29:00", retained: true,
  });
  assert.equal(state.notifications[0].status, "pending");
  state = reducer(state, {
    type: "MQTT_MESSAGE", path: ["Timeslots", "Battery_pause_start_time_slot"], value: "23:29:00",
  });
  assert.equal(state.notifications[0].status, "success");
  assert.equal(state.notifications[1].status, "pending");
  state = reducer(state, { type: "MQTT_MESSAGE", path: ["Stats", "status"], value: "paused" });
  assert.equal(state.notifications[1].status, "timeout");
  state = reducer(state, { type: "MQTT_MESSAGE", path: ["Stats", "status"], value: "online" });
  state = reducer(state, {
    type: "MQTT_MESSAGE", path: ["Timeslots", "Battery_pause_end_time_slot"], value: "05:31:00",
  });
  assert.equal(state.notifications[1].status, "timeout");
  assert.match(state.notifications[1].message ?? "", /recovery pause/);
});
