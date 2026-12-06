import type { StatsData, InverterNotificationData } from "./types";

const notificationKeys = [
  "Active_Notifications", "Last_Notification", "Last_Notification_Time",
  "Battery_Warnings", "Fault_Code", "Warning_Code", "Faults", "status",
] as const;

export function isNotificationKey(key: string): key is keyof InverterNotificationData {
  return notificationKeys.some((candidate) => candidate === key);
}

export function notificationText(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  return ["None", "No notifications", "No warnings", "No faults"].includes(value.trim())
    ? ""
    : value;
}

export function parseDataAge(value: string): number | null {
  const number = value.trim() === "" ? NaN : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function dataFreshness(
  state: { stats: Pick<StatsData, "status" | "Data_Age">; isConnected: boolean; dataAgeReceivedAt: number | null },
  now: number,
): { age: number | null; reason: string | null } {
  const age = state.dataAgeReceivedAt !== null &&
    typeof state.stats.Data_Age === "number" &&
    Number.isFinite(state.stats.Data_Age) && state.stats.Data_Age >= 0
    ? state.stats.Data_Age + Math.max(0, now - state.dataAgeReceivedAt) / 1000
    : null;
  const reason = !state.isConnected
    ? "MQTT disconnected"
    : state.stats.status === "paused"
      ? "GivTCP recovery pause"
      : state.stats.status !== "online"
        ? "GivTCP is not reporting online"
        : age === null
          ? "Data freshness unknown"
          : age > 300 ? "Register data is stale" : null;
  return { age, reason };
}

export function notificationDate(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function relativeTime(date: Date, now: number): string {
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (Math.abs(seconds) < 60) return seconds < 0 ? "In less than a minute" : "Less than a minute ago";
  const minutes = Math.round(Math.abs(seconds) / 60);
  const value = minutes < 60 ? minutes : Math.round(minutes / 60);
  const unit = minutes < 60 ? "minute" : "hour";
  return seconds < 0
    ? `In ${value} ${unit}${value === 1 ? "" : "s"}`
    : `${value} ${unit}${value === 1 ? "" : "s"} ago`;
}
