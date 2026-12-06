"use client";

import { useBattery, useBatteryFreshness } from "@/context/BatteryContext";

export default function ConnectionStatus() {
  const { isConnected, lastUpdate, inverterSystemTime, stats } = useBattery();
  const { age, reason } = useBatteryFreshness();

  const statusColor = isConnected ? "bg-emerald-500" : "bg-red-500";
  const statusText = isConnected ? "MQTT connected" : "MQTT disconnected";

  const inverterDate = inverterSystemTime ? new Date(inverterSystemTime) : null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-sm">
      <div
        role="group"
        aria-label="MQTT connection"
        className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1"
      >
        <span
          className={`inline-block h-2.5 w-2.5 rounded-full ${statusColor} ${
            isConnected ? "animate-pulse" : ""
          }`}
        />
        <span className="text-zinc-300">{statusText}</span>
        <span className="text-xs text-zinc-400">
          {lastUpdate
            ? `Last message: ${new Date(lastUpdate).toLocaleTimeString()}`
            : "No messages received"}
        </span>
      </div>

      <div
        role="group"
        aria-label="GivTCP service"
        className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1"
        title={
          stats.GivTCP_Version
            ? "Last GivTCP version reported via MQTT; retained messages may reflect a previous instance."
            : "GivTCP has not reported its version via MQTT."
        }
      >
        <span className="font-medium text-zinc-200">
          {stats.GivTCP_Version
            ? `GivTCP ${stats.GivTCP_Version}`
            : "GivTCP version unknown"}
        </span>
        <span className={`text-xs ${
          stats.status === "paused" ? "text-amber-400"
            : stats.status === "online" ? "text-emerald-400" : "text-red-400"
        }`}>
          {stats.status === "paused" ? "Recovery pause" : stats.status || "Status unknown"}
        </span>
      </div>

      {inverterDate && !Number.isNaN(inverterDate.getTime()) && (
        <span
          className="text-zinc-500"
          title="Inverter system time; this clock is not proof of fresh data."
        >
          Inverter time: {inverterDate.toLocaleString()}
        </span>
      )}

      <span className={reason ? "text-amber-400" : "text-zinc-500"}>
        {age === null ? "Data freshness unknown" : `Register data age: ${Math.floor(age)}s`}
      </span>
      {stats.status === "paused" && (
        <p role="status" className="w-full text-xs text-amber-300">
          GivTCP is letting the inverter recover. Readings may be out of date.
          This does not pause the battery. Commands are not sent during recovery.
        </p>
      )}
    </div>
  );
}
