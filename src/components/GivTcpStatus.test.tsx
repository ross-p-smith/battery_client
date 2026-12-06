import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { BatteryState, ControlData, Timeslots } from "@/lib/types";

process.env.NEXT_PUBLIC_INVERTER_SERIAL ||= "TEST-INVERTER";

async function renderDashboardState(overrides: Omit<Partial<BatteryState>, "control" | "timeslots"> & {
  control?: Partial<ControlData>;
  timeslots?: Partial<Timeslots>;
}): Promise<string> {
  const { default: InverterNotifications } = await import("./InverterNotifications");
  const { default: BatteryControls } = await import("./BatteryControls");
  const { default: ConnectionStatus } = await import("./ConnectionStatus");
  const { default: ScheduleManager } = await import("./ScheduleManager");
  const { BatteryProvider, defaultState } = await import("@/context/BatteryContext");
  const previous = { ...defaultState };
  Object.assign(defaultState, overrides, {
    control: { ...previous.control, ...overrides.control },
    timeslots: { ...previous.timeslots, ...overrides.timeslots },
  });
  try {
    return renderToStaticMarkup(
      <BatteryProvider>
        <ConnectionStatus /><InverterNotifications /><BatteryControls /><ScheduleManager />
      </BatteryProvider>,
    );
  } finally {
    Object.assign(defaultState, previous);
  }
}

test("displays active faults and keeps latest events separate from command feedback", async () => {
  const html = await renderDashboardState({
    isConnected: true,
    stats: { status: "online", Data_Age: 0, GivTCP_Version: "3.7.0", Last_Updated_Time: "", Time_Since_Last_Update: 0 },
    dataAgeReceivedAt: Date.now(),
    inverterNotifications: {
      Active_Notifications: "Fault code 0004", status: "Fault", Fault_Code: "0004",
      Last_Notification: "Battery temperature fault", Last_Notification_Time: "2026-12-05T15:00:00+00:00",
    },
  });
  assert.match(html, /! Fault: Fault code 0004/);
  assert.match(html, /Last reported notification/);
  assert.match(html, /Battery temperature fault/);
  assert.match(html, /dateTime="2026-12-05T15:00:00\+00:00"/);
  assert.match(html, /border-red-800/);
  assert.doesNotMatch(html, /Last-known readings/);
});

test("marks old all-clear readings as last-known and preserves latest cleared notification", async () => {
  const html = await renderDashboardState({
    isConnected: true,
    stats: { status: "online", Data_Age: 301, GivTCP_Version: "3.7.0", Last_Updated_Time: "", Time_Since_Last_Update: 0 },
    dataAgeReceivedAt: Date.now(),
    inverterNotifications: {
      Active_Notifications: "No notifications", Last_Notification: "Warning code 0004",
      Last_Notification_Time: "not a time",
    },
  });
  assert.match(html, /Last-known readings: Register data is stale/);
  assert.match(html, /Last reported: no active notifications/);
  assert.match(html, /Warning code 0004/);
  assert.match(html, /Notification time not reported or invalid/);
});

test("does not fabricate notification or pause values when fields have not arrived", async () => {
  const html = await renderDashboardState({});
  assert.match(html, /Active notifications not reported/);
  assert.match(html, /Data freshness unknown/);
  assert.match(html, /Pause mode not reported; support is unknown/);
  assert.match(html, /Reported window: Not reported - Not reported/);
  assert.match(html, /id="pause-start" type="time" disabled=""[^>]*value=""/);
  assert.match(html, /Not reported; support is unknown/);
});

test("shows recovery separately from battery scheduling and disables all mutating panels", async () => {
  const html = await renderDashboardState({
    isConnected: true,
    stats: { status: "paused", GivTCP_Version: "3.7.0", Last_Updated_Time: "", Time_Since_Last_Update: 0 },
    control: { Battery_pause_mode: "PauseDischarge", Temp_Pause_Discharge: "Running", Temp_Pause_Discharge_Num: 20 },
    timeslots: { Battery_pause_start_time_slot: "23:29:00", Battery_pause_end_time_slot: "05:31:00" },
  });
  assert.match(html, /MQTT connected/);
  assert.match(html, /GivTCP recovery pause/);
  assert.match(html, /This does not pause the battery/);
  assert.match(html, /Pause discharging daily, 23:29 to 05:31 \(overnight\)/);
  assert.match(html, /20 min remaining/);
  assert.match(html, /Cancel temporary pause/);
  assert.equal((html.match(/<fieldset disabled=""/g) ?? []).length, 2);
});

test("groups service status with version and MQTT status with last-message time", async () => {
  const html = await renderDashboardState({
    isConnected: true,
    lastUpdate: "2026-12-05T23:45:00+00:00",
    stats: { status: "online", GivTCP_Version: "3.7.0", Last_Updated_Time: "", Time_Since_Last_Update: 0 },
    control: { Force_Charge: "Normal", Force_Export: "Normal" },
  });
  assert.match(html, /aria-label="MQTT connection"[^]*?MQTT connected<\/span><span[^>]*>Last message:/);
  assert.match(html, /aria-label="GivTCP service"[^]*?GivTCP 3\.7\.0<\/span><span[^>]*>online<\/span><\/div>/);
  assert.doesNotMatch(html, /Last MQTT msg:|GivTCP: online|Force Export/);
  assert.match(html, /Force Charge/);
  assert.match(html, /Pause charging now/);
  assert.match(html, /Pause discharging now/);
});

test("keeps missing version and message data explicit in the grouped header", async () => {
  const html = await renderDashboardState({
    isConnected: false, lastUpdate: null,
    stats: { status: "", GivTCP_Version: "", Last_Updated_Time: "", Time_Since_Last_Update: 0 },
  });
  assert.match(html, /MQTT disconnected/);
  assert.match(html, /No messages received/);
  assert.match(html, /GivTCP version unknown/);
  assert.match(html, /Status unknown/);
});
