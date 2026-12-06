"use client";

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useCallback,
  useState,
  type ReactNode,
} from "react";
import { useMqtt } from "@/lib/mqtt";
import { config } from "@/lib/config";
import { commandMatchesTelemetry, confirmationMessage, controlCommandError } from "@/lib/control";
import { dataFreshness, isNotificationKey, parseDataAge } from "@/lib/telemetry";
import {
  dataTopics,
  controlTopics,
  parseTopicPath,
  commandMeta,
} from "@/lib/topics";
import type {
  BatteryState,
  CommandNotification,
  PowerFlows,
  PowerReadings,
  EnergyToday,
  EnergyTotal,
  EnergyRates,
  ControlData,
  Timeslots,
  StatsData,
} from "@/lib/types";

const defaultPowerFlows: PowerFlows = {
  Battery_to_Grid: 0,
  Battery_to_House: 0,
  Grid_to_Battery: 0,
  Grid_to_House: 0,
  Solar_to_Battery: 0,
  Solar_to_Grid: 0,
  Solar_to_House: 0,
};

const defaultPowerReadings: PowerReadings = {
  AC_Charge_Power: 0,
  Battery_Power: 0,
  Battery_Voltage: 0,
  Charge_Power: 0,
  Charge_Time_Remaining: 0,
  Discharge_Power: 0,
  Discharge_Time_Remaining: 0,
  EPS_Power: 0,
  Export_Power: 0,
  Grid_Current: 0,
  Grid_Frequency: 0,
  Grid_Power: 0,
  Grid_Voltage: 0,
  Import_Power: 0,
  Invertor_Power: 0,
  Load_Power: 0,
  PV_Power: 0,
  PV_Power_String_1: 0,
  PV_Power_String_2: 0,
  SOC: 0,
  SOC_kWh: 0,
  Self_Consumption_Power: 0,
};

export const defaultState: BatteryState = {
  power: { Flows: defaultPowerFlows, Power: defaultPowerReadings },
  energy: {
    Today: {} as EnergyToday,
    Total: {} as EnergyTotal,
    Rates: {} as EnergyRates,
  },
  control: {} as ControlData,
  battery: {},
  timeslots: {} as Timeslots,
  inverter: {
    Battery_Capacity_kWh: 0,
    Battery_Type: "",
    Export_Limit: 0,
    Invertor_Firmware: "",
    Invertor_Max_Bat_Rate: null,
    Invertor_Max_Inv_Rate: 0,
    Invertor_Serial_Number: "",
    Invertor_Temperature: 0,
    Invertor_Type: "",
  },
  stats: {
    GivTCP_Version: "",
    Last_Updated_Time: "",
    Time_Since_Last_Update: 0,
    status: "offline",
  },
  isConnected: false,
  lastUpdate: null,
  inverterSystemTime: null,
  inverterNotifications: {},
  dataAgeReceivedAt: null,
  notifications: [],
};

type Action =
  | { type: "SET_CONNECTED"; connected: boolean }
  | { type: "MQTT_MESSAGE"; path: string[]; value: string; retained?: boolean }
  | {
      type: "COMMAND_SENT";
      id: string;
      command: string;
      label: string;
      watchKeys: string[];
      payload: string;
      error?: string;
    }
  | { type: "COMMAND_ERROR"; id: string; message: string }
  | { type: "COMMAND_TIMEOUT"; id: string }
  | { type: "DISMISS_NOTIFICATION"; id: string };

function tryParseValue(raw: string): string | number | boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  const num = Number(raw);
  if (!isNaN(num) && raw.trim() !== "") return num;
  return raw;
}

export function reducer(state: BatteryState, action: Action): BatteryState {
  switch (action.type) {
    case "SET_CONNECTED":
      return {
        ...state,
        isConnected: action.connected,
        dataAgeReceivedAt: action.connected ? state.dataAgeReceivedAt : null,
      };

    case "MQTT_MESSAGE": {
      const { path, value } = action;
      const parsed = tryParseValue(value);
      const now = new Date().toISOString();

      // Route based on first path segment
      const category = path[0];

      if (config.inverterSerial && category === config.inverterSerial && path.length === 2) {
        const key = path[1];
        if (isNotificationKey(key)) {
          return {
            ...state,
            lastUpdate: now,
            inverterNotifications: { ...state.inverterNotifications, [key]: value },
          };
        }
        if (!Object.hasOwn(state.inverter, key)) return state;
        const numeric = key === "Invertor_Max_Bat_Rate" ||
          typeof state.inverter[key as keyof typeof state.inverter] === "number";
        const number = value.trim() === "" ? NaN : Number(value);
        if (numeric && !Number.isFinite(number) && key !== "Invertor_Max_Bat_Rate") return state;
        return {
          ...state,
          lastUpdate: now,
          inverter: {
            ...state.inverter,
            [key]: numeric ? (Number.isFinite(number) ? number : null) : value,
          },
        };
      }

      switch (category) {
        case "Power": {
          const sub = path[1]; // "Power" or "Flows"
          const key = path[2];
          if (sub === "Flows" && key) {
            return {
              ...state,
              lastUpdate: now,
              power: {
                ...state.power,
                Flows: { ...state.power.Flows, [key]: parsed as number },
              },
            };
          }
          if (sub === "Power" && key) {
            return {
              ...state,
              lastUpdate: now,
              power: {
                ...state.power,
                Power: { ...state.power.Power, [key]: parsed },
              },
            };
          }
          return state;
        }

        case "Energy": {
          const sub = path[1]; // "Today", "Total", or "Rates"
          const key = path[2];
          if (!key) return state;
          if (sub === "Today") {
            return {
              ...state,
              lastUpdate: now,
              energy: {
                ...state.energy,
                Today: { ...state.energy.Today, [key]: parsed },
              },
            };
          }
          if (sub === "Total") {
            return {
              ...state,
              lastUpdate: now,
              energy: {
                ...state.energy,
                Total: { ...state.energy.Total, [key]: parsed },
              },
            };
          }
          if (sub === "Rates") {
            return {
              ...state,
              lastUpdate: now,
              energy: {
                ...state.energy,
                Rates: { ...state.energy.Rates, [key]: parsed },
              },
            };
          }
          return state;
        }

        case "Control": {
          const key = path[1];
          if (!key) return state;
          const updatedNotifications = state.notifications.map((n) =>
            !action.retained && state.stats.status !== "paused" &&
            commandMatchesTelemetry(n, "Control", key, value, state.inverter.Invertor_Max_Bat_Rate)
              ? { ...n, status: "success" as const }
              : n,
          );
          return {
            ...state,
            lastUpdate: now,
            control: { ...state.control, [key]: parsed },
            notifications: updatedNotifications,
          };
        }

        case "Battery_Details": {
          // Battery_Details/Battery_Stack_1/<serial>/key
          return {
            ...state,
            lastUpdate: now,
            battery: deepSet(state.battery, path.slice(1), parsed),
          };
        }

        case "Timeslots": {
          const key = path[1];
          if (!key) return state;
          const updatedNotifications = state.notifications.map((n) =>
            !action.retained && state.stats.status !== "paused" &&
            commandMatchesTelemetry(n, "Timeslots", key, value, state.inverter.Invertor_Max_Bat_Rate)
              ? { ...n, status: "success" as const }
              : n,
          );
          return {
            ...state,
            lastUpdate: now,
            timeslots: { ...state.timeslots, [key]: value },
            notifications: updatedNotifications,
          };
        }

        case "Stats": {
          const key = path[1];
          if (!key) return state;
          if (key === "Data_Age") {
            return {
              ...state,
              lastUpdate: now,
              stats: { ...state.stats, Data_Age: parseDataAge(value) },
              dataAgeReceivedAt: action.retained ? null : Date.now(),
            };
          }
          return {
            ...state,
            lastUpdate: now,
            stats: { ...state.stats, [key]: parsed } as StatsData,
            notifications: key === "status" && value === "paused"
              ? state.notifications.map((n) => n.status === "pending"
                ? { ...n, status: "timeout" as const, message: "Unconfirmed: GivTCP entered a recovery pause. Check telemetry before retrying." }
                : n)
              : state.notifications,
          };
        }

        case "raw": {
          // raw/invertor/system_time → inverter-reported wall clock
          if (path[1] === "invertor" && path[2] === "system_time") {
            return {
              ...state,
              lastUpdate: now,
              inverterSystemTime: value,
            };
          }
          return state;
        }

        default:
          return state;
      }
    }

    case "COMMAND_SENT": {
      const notification: CommandNotification = {
        id: action.id,
        command: action.command,
        label: action.label,
        status: action.error ? "error" : "pending",
        timestamp: Date.now(),
        watchKeys: action.watchKeys,
        payload: action.payload,
        message: action.error ?? confirmationMessage(action.command, action.payload),
      };
      return {
        ...state,
        notifications: [
          ...state.notifications.map((n) =>
            n.status === "pending" && n.command === action.command
              ? { ...n, status: "error" as const, message: "Superseded by a newer request." }
              : n,
          ),
          notification,
        ],
      };
    }

    case "COMMAND_ERROR":
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.id
            ? { ...n, status: "error" as const, message: action.message }
            : n,
        ),
      };

    case "COMMAND_TIMEOUT": {
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.id && n.status === "pending"
            ? { ...n, status: "timeout" as const, message: "Requested value not confirmed. Check telemetry before retrying." }
            : n,
        ),
      };
    }

    case "DISMISS_NOTIFICATION": {
      return {
        ...state,
        notifications: state.notifications.filter((n) => n.id !== action.id),
      };
    }

    default:
      return state;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function deepSet(obj: any, path: string[], value: unknown): any {
  if (path.length === 0) return value;
  if (path.length === 1) {
    return { ...obj, [path[0]]: value };
  }
  const [head, ...rest] = path;
  return {
    ...obj,
    [head]: deepSet(obj?.[head] ?? {}, rest, value),
  };
}

interface BatteryContextValue extends BatteryState {
  publishControl: (command: string, payload: string) => string;
  dismissNotification: (id: string) => void;
}

const BatteryContext = createContext<BatteryContextValue | null>(null);

export function BatteryProvider({ children }: { children: ReactNode }) {
  const { status, subscribe, publish } = useMqtt();
  const [state, dispatch] = useReducer(reducer, defaultState);

  useEffect(() => {
    dispatch({ type: "SET_CONNECTED", connected: status === "connected" });
  }, [status]);

  useEffect(() => {
    if (status !== "connected") return;

    const topics = dataTopics();
    const unsub = subscribe(topics.all, (topic, message, retained) => {
      const path = parseTopicPath(topic);
      dispatch({ type: "MQTT_MESSAGE", path, value: message, retained });
    });

    return unsub;
  }, [status, subscribe]);

  const publishControl = useCallback(
    (command: string, payload: string) => {
      const topics = controlTopics();
      const topic = topics[command as keyof typeof topics];
      const meta = commandMeta[command];
      const id = crypto.randomUUID();
      const error = !topic || !meta
        ? "Not sent: unknown control command."
        : controlCommandError(command, payload, { ...state, isConnected: status === "connected" });
      dispatch({
        type: "COMMAND_SENT",
        id,
        command,
        label: meta?.label ?? command,
        watchKeys: meta?.watchKeys ?? [],
        payload,
        error: error ?? undefined,
      });
      if (error) return id;
      publish(topic, payload, (err) => {
        if (err) dispatch({ type: "COMMAND_ERROR", id, message: `MQTT publish failed: ${err.message}` });
      });
      return id;
    },
    [publish, status, state],
  );

  const dismissNotification = useCallback((id: string) => {
    dispatch({ type: "DISMISS_NOTIFICATION", id });
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      state.notifications.forEach((n) => {
        if (n.status === "pending" && now - n.timestamp > 15000) {
          dispatch({ type: "COMMAND_TIMEOUT", id: n.id });
        }
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [state.notifications]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    state.notifications.forEach((n) => {
      if (n.status !== "pending") {
        const timer = setTimeout(() => {
          dispatch({ type: "DISMISS_NOTIFICATION", id: n.id });
        }, 5000);
        timers.push(timer);
      }
    });
    return () => timers.forEach(clearTimeout);
  }, [state.notifications]);

  return (
    <BatteryContext.Provider
      value={{ ...state, publishControl, dismissNotification }}
    >
      {children}
    </BatteryContext.Provider>
  );
}

export function useBattery(): BatteryContextValue {
  const ctx = useContext(BatteryContext);
  if (!ctx) {
    throw new Error("useBattery must be used within a BatteryProvider");
  }

  return ctx;
}

export function useBatteryFreshness() {
  const state = useBattery();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return { ...dataFreshness(state, now), now };
}
