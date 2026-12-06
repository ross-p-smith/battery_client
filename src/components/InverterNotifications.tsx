"use client";

import { useBattery, useBatteryFreshness } from "@/context/BatteryContext";
import { notificationDate, notificationText, relativeTime } from "@/lib/telemetry";

export default function InverterNotifications() {
  const { inverterNotifications: notifications } = useBattery();
  const { reason, now } = useBatteryFreshness();
  const active = notificationText(notifications.Active_Notifications);
  const last = notificationText(notifications.Last_Notification);
  const date = notificationDate(notifications.Last_Notification_Time);
  const severity = notifications.status === "Fault" ? "Fault"
    : notifications.status === "Warning" ? "Warning" : "Notification";
  const color = active && severity === "Fault" ? "border-red-800 bg-red-950/30 text-red-200"
    : active && severity === "Warning" ? "border-amber-800 bg-amber-950/30 text-amber-200"
      : "border-zinc-800 bg-zinc-900 text-zinc-300";
  const details = [
    ["Battery warnings", notifications.Battery_Warnings],
    ["Faults", notifications.Faults],
    ["Fault code", notifications.Fault_Code],
    ["Warning code", notifications.Warning_Code],
  ].filter(([, value]) => value !== undefined);

  return (
    <section aria-labelledby="inverter-notifications-title" className={`rounded-xl border p-4 ${color}`}>
      <h2 id="inverter-notifications-title" className="mb-2 text-base font-semibold">
        Inverter notifications
      </h2>
      {reason && <p className="mb-2 text-xs text-amber-300">Last-known readings: {reason}.</p>}
      <p role="status" className="break-words text-sm">
        {active === null ? "Active notifications not reported."
          : active ? `! ${severity}: ${active}`
            : reason ? "Last reported: no active notifications." : "No active notifications."}
      </p>
      <div className="mt-3 border-t border-zinc-700 pt-3 text-sm">
        <p className="text-xs text-zinc-400">Last reported notification</p>
        <p className="mt-1 break-words">{last || "No latest notification reported."}</p>
        {date && notifications.Last_Notification_Time ? (
          <div className="mt-1 text-xs text-zinc-400">
            <time dateTime={notifications.Last_Notification_Time}>{date.toLocaleString()}</time>
            <span> ({relativeTime(date, now)})</span>
            <span className="mt-1 block break-words">Reported: {notifications.Last_Notification_Time}</span>
          </div>
        ) : <p className="mt-1 text-xs text-zinc-400">Notification time not reported or invalid.</p>}
      </div>
      {details.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-zinc-400">Warnings and fault codes</summary>
          <dl className="mt-2 space-y-2">
            {details.map(([label, value]) => (
              <div key={label}><dt className="text-zinc-400">{label}</dt>
                <dd className="break-words">{notificationText(value) || value || "Not reported"}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-zinc-400">Undecoded codes are shown as reported by the inverter.</p>
        </details>
      )}
      <p className="mt-3 text-xs text-zinc-500">Current and latest events only, not the GivEnergy cloud history.</p>
    </section>
  );
}
