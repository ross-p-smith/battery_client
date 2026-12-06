"use client";

import { useState } from "react";
import { useBattery, useBatteryFreshness } from "@/context/BatteryContext";
import { durationCommandError, pauseModes, pauseTime, pauseWindowPosition } from "@/lib/control";
import type { NotificationStatus } from "@/lib/types";

interface PauseWindowRequest {
  start: string;
  end: string;
  startId: string;
  endId: string;
  startStatus: NotificationStatus;
  endStatus: NotificationStatus;
}

function ScheduledBatteryPause() {
  const { control, timeslots, publishControl, notifications, inverterSystemTime } = useBattery();
  const { reason } = useBatteryFreshness();
  const start = pauseTime(timeslots.Battery_pause_start_time_slot);
  const end = pauseTime(timeslots.Battery_pause_end_time_slot);
  const [draft, setDraft] = useState<{ start: string; end: string } | null>(null);
  const [request, setRequest] = useState<PauseWindowRequest | null>(null);
  const pauseStart = draft?.start ?? start ?? "";
  const pauseEnd = draft?.end ?? end ?? "";
  const mode = pauseModes.find((item) => item.value === control.Battery_pause_mode);
  const changed = pauseStart !== start || pauseEnd !== end;
  const canSave = start !== null && end !== null && changed &&
    pauseTime(pauseStart) !== null && pauseTime(pauseEnd) !== null;
  if (request) {
    const startStatus = notifications.find((n) => n.id === request.startId)?.status ?? request.startStatus;
    const endStatus = notifications.find((n) => n.id === request.endId)?.status ?? request.endStatus;
    if (startStatus !== request.startStatus || endStatus !== request.endStatus) {
      setRequest({ ...request, startStatus, endStatus });
      if (startStatus === "success" && endStatus === "success" &&
          draft?.start === request.start && draft.end === request.end) {
        setDraft(null);
      }
    }
  }
  const progress = (status: NotificationStatus) => ({
    pending: "Awaiting telemetry", success: "Confirmed", timeout: "Not confirmed", error: "Not sent or failed",
  })[status];

  return (
    <section aria-labelledby="scheduled-pause-title" className="mb-4 rounded-lg bg-zinc-800 p-3">
      <h3 id="scheduled-pause-title" className="mb-2 text-sm font-medium text-zinc-200">Scheduled battery pause</h3>
      <p className="mb-3 text-xs text-zinc-400">
        The inverter applies this mode during the window, even when this dashboard is closed.
        Mode buttons apply immediately; saving the window does not change the mode.
      </p>
      <div className="flex flex-wrap gap-2">
        {pauseModes.map(({ value, label }) => (
          <button key={value}
            disabled={!mode}
            aria-pressed={control.Battery_pause_mode === value}
            onClick={() => publishControl("setBatteryPauseMode", value)}
            className={`rounded px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
              control.Battery_pause_mode === value ? "bg-amber-600 text-white" : "bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
            }`}
          >{label}</button>
        ))}
      </div>
      {!mode && <p className="mt-2 text-xs text-amber-300">Pause mode not reported; support is unknown.</p>}
      <p className="my-3 break-words text-xs text-zinc-300">
        {mode?.value === "Disabled" ? "Scheduled pause disabled."
          : mode && start && end ? `${mode.label} daily, ${start} to ${end}${start > end ? " (overnight)" : ""}.`
            : "Scheduled pause settings not reported."}
        {" "}Schedule uses inverter local time.
      </p>
      <p className="mb-3 text-xs text-zinc-400">
        {reason ? "Window position unavailable with unknown or last-known readings."
          : `At last reported inverter time: ${pauseWindowPosition(start, end, inverterSystemTime)}.`}
        {" "}Configured timing is not proof of actual battery behaviour; check measured power.
      </p>
      {start !== null && start === end && (
        <p className="mb-3 text-xs text-amber-300">Equal start and end: effect is device-dependent.</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="pause-start" className="block text-xs text-zinc-400">Start</label>
          <input id="pause-start" type="time" value={pauseStart} disabled={start === null}
            onChange={(e) => setDraft({ start: e.target.value, end: pauseEnd })}
            className="rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200 disabled:opacity-40" />
        </div>
        <div>
          <label htmlFor="pause-end" className="block text-xs text-zinc-400">End</label>
          <input id="pause-end" type="time" value={pauseEnd} disabled={end === null}
            onChange={(e) => setDraft({ start: pauseStart, end: e.target.value })}
            className="rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200 disabled:opacity-40" />
        </div>
        <button disabled={!canSave || request?.startStatus === "pending" || request?.endStatus === "pending"}
          onClick={() => {
            const startId = publishControl("setPauseStart", pauseStart);
            const endId = publishControl("setPauseEnd", pauseEnd);
            setRequest({ start: pauseStart, end: pauseEnd, startId, endId, startStatus: "pending", endStatus: "pending" });
          }}
          className="w-full rounded bg-cyan-900/60 px-3 py-1 text-xs text-cyan-300 hover:bg-cyan-800 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-500 sm:ml-auto sm:w-auto">
          Save Pause Window
        </button>
      </div>
      <p className="mt-2 text-xs text-zinc-400">Reported window: {start ?? "Not reported"} - {end ?? "Not reported"}</p>
      {draft && <button onClick={() => setDraft(null)} className="mt-2 text-xs text-cyan-300">Discard unsaved changes</button>}
      {request && (
        <div role="status" className="mt-2 text-xs text-zinc-300">
          <p>Requested window: {request.start} - {request.end}</p>
          <p>Start: {progress(request.startStatus)}. End: {progress(request.endStatus)}.</p>
          <p>{request.startStatus === "success" && request.endStatus === "success"
            ? "Pause window confirmed."
            : "Window not fully confirmed. Start and end are separate writes; check reported values before retrying."}</p>
        </div>
      )}
      <p className="mt-3 text-xs text-zinc-500">Some older firmware reports the last command rather than an independently read pause mode.</p>
    </section>
  );
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  unit,
  onCommit,
  unavailableReason,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step: number;
  unit: string;
  onCommit: (v: number) => void;
  unavailableReason?: string;
}) {
  const [local, setLocal] = useState<number | null>(null);
  const display = value === null ? null : local ?? value;
  const disabled = display === null || !!unavailableReason;

  return (
    <div className="rounded-lg bg-zinc-800 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs text-zinc-400">{label}</span>
        <span className="tabular-nums text-sm font-semibold text-zinc-200">
          {display === null ? "Unavailable" : `${display}${unit}`}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={display ?? min}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => setLocal(Number(e.target.value))}
        onMouseUp={() => {
          if (!disabled && local !== null) onCommit(local);
          setLocal(null);
        }}
        onTouchEnd={() => {
          if (!disabled && local !== null) onCommit(local);
          setLocal(null);
        }}
        className="w-full accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
      />
      {unavailableReason && <p className="mt-1 text-xs text-amber-400">{unavailableReason}</p>}
    </div>
  );
}

function DurationButton({
  label,
  command,
  publishControl,
  activeValue,
  activeNum,
}: {
  label: string;
  command: string;
  publishControl: (cmd: string, payload: string) => void;
  activeValue: string | undefined;
  activeNum: number | undefined;
}) {
  const [duration, setDuration] = useState("30");
  const isActive = activeValue === "Running";
  const available = activeValue === "Normal" || isActive;
  const error = durationCommandError(command, duration);
  const temporary = command === "tempPauseCharge" || command === "tempPauseDischarge";

  return (
    <div className="rounded-lg bg-zinc-800 p-3">
      <div className="mb-2 text-xs text-zinc-400">{label}</div>
      {isActive ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-amber-400 tabular-nums">
            {activeNum === undefined ? "Remaining time not reported" : `${activeNum} min remaining`}
          </span>
          <button
            onClick={() => publishControl(command, "Cancel")}
            className="w-full rounded bg-red-900/60 px-3 py-1 text-xs text-red-300 hover:bg-red-800 sm:ml-auto sm:w-auto"
          >
            {temporary ? "Cancel temporary pause" : "Cancel"}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min={1}
            max={250}
            step={1}
            aria-label={`${label} duration in minutes`}
            disabled={!available}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            className="w-20 shrink-0 rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200 tabular-nums"
          />
          <span className="shrink-0 text-xs text-zinc-500">min</span>
          <button
            disabled={!available || !!error}
            onClick={() => publishControl(command, duration)}
            className="w-full rounded bg-emerald-900/60 px-3 py-1 text-xs text-emerald-300 hover:bg-emerald-800 disabled:opacity-40 sm:ml-auto sm:w-auto"
          >
            Start
          </button>
        </div>
      )}
      {!available && <p className="mt-2 text-xs text-amber-300">Not reported; support is unknown.</p>}
      {available && !isActive && error && <p role="status" className="mt-2 text-xs text-amber-300">{error}</p>}
    </div>
  );
}

export default function BatteryControls() {
  const { control, publishControl, isConnected, stats } = useBattery();
  const unavailable = !isConnected || stats.status === "paused";

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
      <h2 className="mb-4 text-lg font-semibold text-zinc-100">
        Battery Controls
      </h2>
      {unavailable && <p className="mb-3 text-xs text-amber-300">
        {stats.status === "paused" ? "Commands unavailable during GivTCP recovery pause." : "Connect to MQTT to send commands."}
      </p>}
      <fieldset disabled={unavailable} className="min-w-0 disabled:opacity-60">

      {/* Battery Mode */}
      <div className="mb-4">
        <div className="mb-2 text-xs text-zinc-400">Battery Mode</div>
        <div className="flex gap-2">
          {["Eco", "Timed Demand", "Timed Export"].map((mode) => (
            <button
              aria-pressed={control.Mode === mode}
              key={mode}
              onClick={() => publishControl("setBatteryMode", mode)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                control.Mode === mode
                  ? "bg-emerald-600 text-white"
                  : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700"
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Eco Mode Toggle */}
      <div className="mb-4 flex items-center justify-between rounded-lg bg-zinc-800 p-3">
        <span className="text-sm text-zinc-300">Eco Mode</span>
        <button
          aria-label="Toggle Eco mode"
          aria-pressed={control.Eco_Mode === "enable"}
          onClick={() =>
            publishControl(
              "setEcoMode",
              control.Eco_Mode === "enable" ? "disable" : "enable",
            )
          }
          className={`relative h-6 w-11 rounded-full transition-colors ${
            control.Eco_Mode === "enable" ? "bg-emerald-600" : "bg-zinc-600"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
              control.Eco_Mode === "enable" ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      <ScheduledBatteryPause />

      {/* Reserve and Charge Target */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SliderControl
          label="Battery Reserve"
          value={control.Battery_Power_Reserve ?? 4}
          min={4}
          max={100}
          step={1}
          unit="%"
          onCommit={(v) => publishControl("setBatteryReserve", String(v))}
        />
        <SliderControl
          label="Charge Target SOC"
          value={control.Target_SOC ?? 100}
          min={0}
          max={100}
          step={1}
          unit="%"
          onCommit={(v) => publishControl("setChargeTarget", String(v))}
        />
      </div>

      {/* Force Charge / Pause */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <DurationButton
          label="Force Charge"
          command="forceCharge"
          publishControl={publishControl}
          activeValue={control.Force_Charge}
          activeNum={control.Force_Charge_Num}
        />
        <DurationButton
          label="Pause charging now"
          command="tempPauseCharge"
          publishControl={publishControl}
          activeValue={control.Temp_Pause_Charge}
          activeNum={control.Temp_Pause_Charge_Num}
        />
        <DurationButton
          label="Pause discharging now"
          command="tempPauseDischarge"
          publishControl={publishControl}
          activeValue={control.Temp_Pause_Discharge}
          activeNum={control.Temp_Pause_Discharge_Num}
        />
      </div>
      <p className="mt-3 text-xs text-zinc-400">
        Temporary pauses can coexist with the scheduled pause. Cancelling a temporary pause does not disable the schedule.
        Duration requests are sent, but the exact requested duration cannot be reliably verified from telemetry.
      </p>
      </fieldset>
    </div>
  );
}
