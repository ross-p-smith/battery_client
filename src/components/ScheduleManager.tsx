"use client";

import { useMemo, useState } from "react";
import { useBattery } from "@/context/BatteryContext";

const slotNumbers = [1, 2, 3];
type SlotType = "charge" | "discharge";

interface SlotData {
  start: string;
  finish: string;
  targetSoc: string;
}

function parseTimeSlot(timeStr: string): string {
  // GivTCP format: "HH:MM:SS" → "HH:MM"
  if (!timeStr || timeStr === "00:00:00") return "00:00";
  return timeStr.slice(0, 5);
}

function formatTimeForCommand(time: string): string {
  // GivTCP expects "HH:MM" format via MQTT
  return time.slice(0, 5);
}

function SlotEditor({
  slotNumber,
  type,
  startTime,
  endTime,
  currentTargetSoc,
  onSave,
  onRemove,
  configured,
  isConnected,
}: {
  slotNumber: number;
  type: SlotType;
  startTime: string;
  endTime: string;
  currentTargetSoc: string;
  onSave: (slot: SlotData) => void;
  onRemove: () => void;
  configured: boolean;
  isConnected: boolean;
}) {
  const currentStart = useMemo(() => parseTimeSlot(startTime), [startTime]);
  const currentFinish = useMemo(() => parseTimeSlot(endTime), [endTime]);
  const [start, setStart] = useState(currentStart);
  const [finish, setFinish] = useState(currentFinish);
  const [targetSoc, setTargetSoc] = useState(currentTargetSoc);
  const [savedValues, setSavedValues] = useState<SlotData | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [prevProps, setPrevProps] = useState({
    currentStart,
    currentFinish,
    currentTargetSoc,
  });
  if (
    currentStart !== prevProps.currentStart ||
    currentFinish !== prevProps.currentFinish ||
    currentTargetSoc !== prevProps.currentTargetSoc
  ) {
    setPrevProps({ currentStart, currentFinish, currentTargetSoc });
    setStart(currentStart);
    setFinish(currentFinish);
    setTargetSoc(currentTargetSoc);
    setSavedValues(null);
  }

  const baselineStart = savedValues ? savedValues.start : currentStart;
  const baselineFinish = savedValues ? savedValues.finish : currentFinish;
  const baselineSoc = savedValues ? savedValues.targetSoc : currentTargetSoc;
  const modified =
    start !== baselineStart ||
    finish !== baselineFinish ||
    targetSoc !== baselineSoc;

  const label = type === "charge" ? "Charge" : "Discharge";
  const canSave = modified && isConnected && start !== "" && finish !== "";
  const inputId = `${type}-slot-${slotNumber}`;

  return (
    <div className="rounded-lg bg-zinc-800 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className={type === "charge" ? "text-xs text-emerald-400" : "text-xs text-amber-400"}>
          {label} Slot {slotNumber}
        </span>
        <button
          onClick={() => configured ? setConfirmRemove(true) : onRemove()}
          disabled={configured && !isConnected}
          aria-label={`${configured ? "Remove" : "Cancel new"} ${type} slot ${slotNumber}`}
          className="text-xs text-zinc-400 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {configured ? "Remove" : "Cancel"}
        </button>
      </div>
      {confirmRemove && (
        <div
          role="alertdialog"
          aria-label={`Remove ${type} slot ${slotNumber}`}
          aria-describedby={`${inputId}-remove-message`}
          className="mb-3 rounded border border-red-900 p-2"
        >
          <p id={`${inputId}-remove-message`} className="mb-2 text-xs text-zinc-300">
            Clear this slot on the inverter? Both times will be set to 00:00.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                onRemove();
                setConfirmRemove(false);
              }}
              disabled={!isConnected}
              className="rounded bg-red-900 px-2 py-1 text-xs text-red-200 disabled:opacity-50"
            >
              Clear {type} slot {slotNumber}
            </button>
            <button
              onClick={() => setConfirmRemove(false)}
              className="rounded bg-zinc-700 px-2 py-1 text-xs text-zinc-200"
            >
              Keep slot
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={`${inputId}-start`} className="block text-xs text-zinc-500">Start</label>
          <input
            id={`${inputId}-start`}
            type="time"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
            }}
            className="rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200"
          />
        </div>
        <div>
          <label htmlFor={`${inputId}-end`} className="block text-xs text-zinc-500">End</label>
          <input
            id={`${inputId}-end`}
            type="time"
            value={finish}
            onChange={(e) => {
              setFinish(e.target.value);
            }}
            className="rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200"
          />
        </div>
        <div>
          <label htmlFor={`${inputId}-target`} className="block text-xs text-zinc-500">Target %</label>
          <input
            id={`${inputId}-target`}
            type="number"
            min={0}
            max={100}
            value={targetSoc}
            onChange={(e) => {
              setTargetSoc(e.target.value);
            }}
            className="w-16 rounded bg-zinc-700 px-2 py-1 text-sm text-zinc-200 tabular-nums"
          />
        </div>
        <button
          onClick={() => {
            onSave({
              start: formatTimeForCommand(start),
              finish: formatTimeForCommand(finish),
              targetSoc,
            });
            setSavedValues({ start, finish, targetSoc });
          }}
          disabled={!canSave}
          className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
            canSave
              ? type === "charge"
                ? "bg-emerald-900/60 text-emerald-300 hover:bg-emerald-800"
                : "bg-amber-900/60 text-amber-300 hover:bg-amber-800"
              : "bg-zinc-700 text-zinc-500 cursor-not-allowed"
          }`}
        >
          Save
        </button>
      </div>
      <div className="mt-1 text-xs text-zinc-600">
        Current: {currentStart} — {currentFinish} · {currentTargetSoc}%
      </div>
    </div>
  );
}

function ScheduleSection({ type }: { type: SlotType }) {
  const { timeslots, control, publishControl, isConnected } = useBattery();
  const [draftSlots, setDraftSlots] = useState<number[]>([]);
  const label = type === "charge" ? "Charge" : "Discharge";
  const commandPrefix = type === "charge" ? "setCharge" : "setDischarge";
  const scheduleCommand = type === "charge" ? "enableChargeSchedule" : "enableDischargeSchedule";
  const enabled = (type === "charge" ? control.Enable_Charge_Schedule : control.Enable_Discharge_Schedule) === "enable";
  const slots = slotNumbers.map((number) => {
    const start = timeslots[`${label}_start_time_slot_${number}`] ?? "";
    const finish = timeslots[`${label}_end_time_slot_${number}`] ?? "";
    const loaded = start !== "" && finish !== "";
    return {
      number,
      start,
      finish,
      loaded,
      configured: loaded && (parseTimeSlot(start) !== "00:00" || parseTimeSlot(finish) !== "00:00"),
      targetSoc: timeslots[`${label}_Target_SOC_${number}`] ?? "100",
    };
  });
  const remainingDrafts = draftSlots.filter((number) =>
    !slots.some((slot) => slot.number === number && slot.configured),
  );
  if (remainingDrafts.length !== draftSlots.length) {
    setDraftSlots(remainingDrafts);
  }
  const visibleSlots = slots.filter((slot) => slot.configured || remainingDrafts.includes(slot.number));
  const availableSlot = slots.find((slot) => slot.loaded && !slot.configured && !remainingDrafts.includes(slot.number));

  const saveSlot = (number: number, data: SlotData) => {
    publishControl(`${commandPrefix}Start${number}`, data.start);
    publishControl(`${commandPrefix}End${number}`, data.finish);
    if (data.targetSoc) {
      publishControl(`${commandPrefix}Target${number}`, data.targetSoc);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className={type === "charge" ? "text-sm font-medium text-emerald-400" : "text-sm font-medium text-amber-400"}>
          {label} Slots
        </h3>
        <button
          onClick={() => publishControl(scheduleCommand, enabled ? "disable" : "enable")}
          disabled={!isConnected}
          className={`relative h-5 w-9 rounded-full transition-colors disabled:opacity-50 ${
            enabled ? "bg-emerald-600" : "bg-zinc-600"
          }`}
          aria-label={`Toggle ${type} schedule`}
          aria-pressed={enabled}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
              enabled ? "translate-x-4" : "translate-x-0"
            }`}
          />
        </button>
      </div>
      <div className="space-y-2">
        {visibleSlots.map((slot) => (
          <SlotEditor
            key={slot.number}
            slotNumber={slot.number}
            type={type}
            startTime={slot.start}
            endTime={slot.finish}
            currentTargetSoc={slot.targetSoc}
            configured={slot.configured}
            isConnected={isConnected}
            onSave={(data) => saveSlot(slot.number, data)}
            onRemove={() => {
              setDraftSlots((drafts) => drafts.filter((number) => number !== slot.number));
              if (slot.configured) {
                publishControl(`${commandPrefix}Start${slot.number}`, "00:00");
                publishControl(`${commandPrefix}End${slot.number}`, "00:00");
              }
            }}
          />
        ))}
        {visibleSlots.length === 0 && (
          <p className="text-xs text-zinc-500">
            {slots.every((slot) => slot.loaded)
              ? `No ${type} slots set.`
              : `Waiting for ${type} slot data...`}
          </p>
        )}
        {availableSlot && (
          <button
            onClick={() => setDraftSlots((drafts) => [...drafts, availableSlot.number])}
            disabled={!isConnected}
            className="rounded border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add {type} slot
          </button>
        )}
        {!isConnected && (
          <p className="text-xs text-amber-400">Connect to MQTT to manage slots.</p>
        )}
      </div>
    </div>
  );
}

export default function ScheduleManager() {
  const { stats } = useBattery();
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
      <h2 className="mb-4 text-lg font-semibold text-zinc-100">
        Schedule Manager
      </h2>
      {stats.status === "paused" && <p className="mb-3 text-xs text-amber-300">Commands unavailable during GivTCP recovery pause.</p>}
      <fieldset disabled={stats.status === "paused"} className="space-y-4 disabled:opacity-60">
        <ScheduleSection type="charge" />
        <ScheduleSection type="discharge" />
      </fieldset>
    </div>
  );
}
