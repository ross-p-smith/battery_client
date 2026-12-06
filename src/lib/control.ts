import { commandMeta } from "./topics";
import type { BatteryState, CommandNotification, InverterInfo } from "./types";

export function pauseTime(value: string | undefined): string | null {
  return value && /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value)
    ? value.slice(0, 5) : null;
}

export const pauseModes = [
  { value: "Disabled", label: "Disabled" },
  { value: "PauseCharge", label: "Pause charging" },
  { value: "PauseDischarge", label: "Pause discharging" },
  { value: "PauseBoth", label: "Pause charging and discharging" },
] as const;

export function pauseWindowPosition(start: string | null, end: string | null, clock: string | null): string {
  const match = clock?.match(/(?:T| )(\d{2}:\d{2}):\d{2}/);
  const time = pauseTime(match?.[1]);
  if (!start || !end || !time) return "Window position not reported";
  if (start === end) return "Equal start and end: effect is device-dependent";
  const inside = start < end ? time >= start && time < end : time >= start || time < end;
  return inside ? "Inside the configured pause window" : "Outside the configured pause window";
}

export function durationCommandError(command: string, payload: string): string | null {
  if (commandMeta[command]?.confirmation !== "duration" || payload === "Cancel") return null;
  const duration = Number(payload);
  return payload.trim() !== "" && Number.isInteger(duration) && duration >= 1 && duration <= 250
    ? null : "Not sent: duration must be a whole number from 1 to 250 minutes.";
}

export function controlCommandError(
  command: string,
  payload: string,
  state: Pick<BatteryState, "isConnected" | "stats" | "control" | "timeslots" | "inverter">,
): string | null {
  if (!state.isConnected) return "Not sent: MQTT is disconnected.";
  if (state.stats.status === "paused") return "Not sent: GivTCP is in a recovery pause.";
  if (command === "setBatteryPauseMode" &&
      !pauseModes.some((mode) => mode.value === state.control.Battery_pause_mode)) {
    return "Not sent: battery pause mode support has not been reported.";
  }
  if (command === "setBatteryPauseMode" && !pauseModes.some((mode) => mode.value === payload)) {
    return "Not sent: invalid battery pause mode.";
  }
  if (command === "setPauseStart" || command === "setPauseEnd") {
    const key = command === "setPauseStart" ? "Battery_pause_start_time_slot" : "Battery_pause_end_time_slot";
    if (!pauseTime(state.timeslots[key])) return "Not sent: pause timeslot support has not been reported.";
    if (!pauseTime(payload)) return "Not sent: pause time must be HH:MM.";
  }
  if (command === "tempPauseCharge" || command === "tempPauseDischarge") {
    const key = command === "tempPauseCharge" ? "Temp_Pause_Charge" : "Temp_Pause_Discharge";
    if (!["Normal", "Running"].includes(state.control[key])) {
      return "Not sent: temporary pause support has not been reported.";
    }
  }
  return durationCommandError(command, payload) ??
    rateCommandError(command, payload, state.inverter.Invertor_Max_Bat_Rate);
}

export function validMaxBatteryRate(max: unknown): max is number {
  return typeof max === "number" && Number.isFinite(max) && max > 0;
}

export function batteryRateValue(max: unknown, rate: unknown): number | null {
  return validMaxBatteryRate(max) &&
    typeof rate === "number" &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= max
    ? rate
    : null;
}

export function rateCommandError(
  command: string,
  payload: string,
  max: InverterInfo["Invertor_Max_Bat_Rate"],
): string | null {
  if (command !== "setChargeRate" && command !== "setDischargeRate") return null;
  if (!validMaxBatteryRate(max)) {
    return "Not sent: GivTCP maximum battery power is missing or invalid.";
  }
  const rate = payload.trim() === "" ? NaN : Number(payload);
  if (!Number.isFinite(rate) || rate < 0 || rate > max) {
    return `Not sent: battery rate must be between 0 and ${max} W.`;
  }
  return null;
}

export function confirmationMessage(command: string, payload: string): string | undefined {
  if (commandMeta[command]?.confirmation === "unavailable" ||
      (commandMeta[command]?.confirmation === "duration" && payload !== "Cancel")) {
    return "Sent; requested value cannot be reliably verified from telemetry.";
  }
}

export function commandMatchesTelemetry(
  notification: CommandNotification,
  category: "Control" | "Timeslots",
  key: string,
  value: string,
  max: InverterInfo["Invertor_Max_Bat_Rate"],
): boolean {
  if (notification.status !== "pending" || !notification.watchKeys.includes(key)) return false;
  const meta = commandMeta[notification.command];
  if (!meta || confirmationMessage(notification.command, notification.payload)) return false;

  const kind = meta.confirmation ?? "text";
  if (category === "Timeslots" && kind !== "time" && !key.includes("_Target_SOC_")) return false;
  const expected = notification.command === "disableChargeTarget"
    ? "disable"
    : notification.command === "enableChargeTarget"
      ? "enable"
      : notification.payload;

  if (kind === "duration") return value === "Normal" && expected === "Cancel";
  if (kind === "time") {
    const time = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;
    return time.test(value) && time.test(expected) && value.slice(0, 5) === expected.slice(0, 5);
  }
  if (kind === "number") {
    if (rateCommandError(notification.command, expected, max)) return false;
    return expected.trim() !== "" && value.trim() !== "" &&
      Number.isFinite(Number(expected)) && Number.isFinite(Number(value)) &&
      Number(value) === Number(expected);
  }
  return value === expected;
}
