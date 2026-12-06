# Battery Dashboard

A real-time GivEnergy All-in-One V2 battery monitoring and control dashboard built with Next.js, TypeScript, and Tailwind CSS. Connects directly to GivTCP via MQTT over WebSocket.

## Features

- **Live Power Flows**: Real-time visualization of battery, grid, and house power flows. Solar is omitted from this section for the non-solar installation.
- **Battery SOC Gauge** — State of charge with kWh display, charge/discharge status
- **Energy Statistics**: Today's and cumulative totals for grid import/export, battery charge/discharge, and consumption.
- **Battery Controls** — Mode selection, reserve, charge target, force charge, pause.
- **Schedule Manager**: Shows configured charge and discharge slots (up to 3 each). Slots with both times at `00:00` are hidden. Add opens an unsaved editor; Cancel discards it. Removing a configured slot requires confirmation and clears both inverter times to `00:00`; it disappears after telemetry confirms the reset. MQTT must be connected to save or remove configured slots.
- **Connection Status** — Groups MQTT connectivity with the last-message time, and GivTCP version with its communication status.

## Notifications and pauses

The inverter notifications panel sits below the main dashboard so battery charge
and power information stay at the top. It shows current alerts and the last reported
notification with its timestamp. Active alerts remain visible until inverter
telemetry clears them. This is separate from temporary command feedback and is
not a complete history from the GivEnergy cloud. Fault codes without confirmed
descriptions are displayed as reported.

Readings are marked last-known when MQTT is disconnected, GivTCP is recovering,
or register data is more than five minutes old. Missing, invalid, or retained-only
Data Age telemetry is shown as unknown freshness, not a live all-clear.
Register age advances between publications; the inverter clock and the last MQTT
message time are not proof of fresh inverter readings.

The dashboard distinguishes three pause behaviours:

* Scheduled battery pause applies the selected mode during an inverter-managed
  daily window. It continues when the dashboard is closed and uses the inverter's
  local clock, not your browser's timezone. Overnight windows are supported;
  equal start/end behaviour is device-dependent.
* Temporary battery pause pauses charging or discharging now for 1 to 250 whole
  minutes. Cancelling it does not disable the scheduled pause. The exact requested
  duration cannot be reliably confirmed from telemetry.
* GivTCP recovery pause stops communication requests while the inverter recovers.
  It does not stop battery operation. Inverter commands are disabled and blocked
  centrally during recovery; they are not queued or replayed afterwards.

Pause controls remain unavailable until their supporting fields are reported.
Some older firmware reports the last pause-mode command instead of reading it
independently. Saving the pause window sends separate start/end writes, with
confirmation for each; a partial confirmation is not a successful window save.
Unsaved edits survive incoming telemetry, and can be discarded explicitly.

## Prerequisites

- Docker and Docker Compose
- VS Code with the Dev Containers extension
- A GivEnergy inverter accessible on the local network
- GivTCP configured to publish MQTT data

## Quick Start

1. Clone this repository and open it in VS Code.

2. Copy the app environment template and configure it:

   ```bash
   cp .env.example .env
   ```

   Edit `.env`:

   ```env
   NEXT_PUBLIC_INVERTER_SERIAL=YOUR_SERIAL_HERE
   NEXT_PUBLIC_MQTT_URL=ws://localhost:9001
   ```

3. Create local GivTCP settings from the tracked template:

   ```bash
   cp givtcp-config/allsettings.template.json givtcp-config/allsettings.json
   ```

   Edit `givtcp-config/allsettings.json` and set at least these fields:
   - `invertorIP_1`: your inverter IP on LAN (for example `192.168.1.4`)
   - `inverter_enable_1`: `true`
   - `serial_number_1`: your inverter serial
   - `MQTT_Output`: `true`
   - `MQTT_Address`: `mosquitto`
   - `MQTT_Port`: `1883`
   - `MQTT_Topic`: `GivEnergy`
   - `self_run`: `true`

   Notes:
   - `givtcp-config/allsettings.json` is ignored by git so local IP/serial values are not committed.
   - `givtcp-config/allsettings.template.json` is safe to commit and share.

4. Open the command palette (`Ctrl+Shift+P`) and select **Dev Containers: Rebuild and Reopen in Container**.

5. The devcontainer starts three services:
   - **app** — Next.js dev server on port 8080
   - **mosquitto** — MQTT broker (port 1883) with WebSocket (port 9001)
   - **givtcp** — GivTCP container reading config from `givtcp-config/allsettings.json`

6. Validate the setup:
   - `http://localhost:8099/settings` should show your configured inverter IP/serial and MQTT fields
   - `http://localhost:8080` should load the dashboard

7. If you need to inspect MQTT traffic:

   ```bash
   mosquitto_sub -h mosquitto -p 1883 -t "GivEnergy/#" -v
   ```

## GivTCP Configuration

GivTCP uses `givtcp-config/allsettings.json` at startup.

The UI at `http://localhost:8099/config.html` can still be used, but if it fails to save due to frontend errors, edit `givtcp-config/allsettings.json` directly and restart/rebuild.

Recommended baseline values:

1. Set inverter IP (`invertorIP_1`)
2. Set inverter serial (`serial_number_1`)
3. Enable MQTT (`MQTT_Output: true`) and point broker to `mosquitto:1883`
4. Enable `self_run`
5. Restart GivTCP (or rebuild devcontainer)

## Architecture

```
Browser ──WebSocket──> Mosquitto (port 9001)
                         │
GivTCP ──MQTT──────────> Mosquitto (port 1883)
  │
  └── Modbus ──> GivEnergy Inverter (LAN)
```

The browser connects directly to the Mosquitto MQTT broker over WebSocket. GivTCP publishes inverter data to MQTT topics under `GivEnergy/<serial>/`. The browser subscribes to these topics for real-time updates and publishes control commands to `GivEnergy/control/<serial>/`.

## MQTT Topics

### Data (subscribed by the dashboard)

| Topic Pattern                       | Data                                                    |
| ----------------------------------- | ------------------------------------------------------- |
| `GivEnergy/<serial>/Power/Power/#`  | Real-time power readings (SOC, load, PV, grid, battery) |
| `GivEnergy/<serial>/Power/Flows/#`  | Power flow directions (solar→house, battery→grid, etc.) |
| `GivEnergy/<serial>/Energy/Today/#` | Today's energy totals                                   |
| `GivEnergy/<serial>/Energy/Total/#` | Cumulative energy totals                                |
| `GivEnergy/<serial>/Control/#`      | Current control settings                                |
| `GivEnergy/<serial>/Timeslots/#`    | Charge/discharge schedule timeslots                     |
| `GivEnergy/<serial>/<serial>/#`   | Inverter notifications, status, and device details       |
| `GivEnergy/<serial>/Stats/#`      | GivTCP communication status and register data age       |

### Control (published by the dashboard)

| Topic                                          | Payload Example                                            |
| ---------------------------------------------- | ---------------------------------------------------------- |
| `GivEnergy/control/<serial>/setBatteryMode`    | `{"mode":"Eco"}`                                           |
| `GivEnergy/control/<serial>/setBatteryReserve` | `{"reservePercent":"4"}`                                   |
| `GivEnergy/control/<serial>/forceCharge`       | `30` or `Cancel`                                           |
| `GivEnergy/control/<serial>/setChargeSlot1`    | `{"start":"2330","finish":"0400","chargeToPercent":"100"}` |

## Development

> **Always use the Makefile.** All deploy, log, lint, MQTT, and SmartThings
> operations are wrapped by `make` targets so they pick up `.env`,
> `REMOTE_HOST`/`REMOTE_USER`, and the correct script paths. Do not call
> `docker compose`, `npx tsx ...`, or the `smartthings` CLI directly — add a
> Makefile target instead and document it here.

Common targets:

| Target                               | What it does                                                                                                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `make deploy`                        | Sync code and bring up the docker compose stack on `REMOTE_HOST`                                                                                                                                     |
| `make deploy-status`                 | `docker compose ps` on the remote host                                                                                                                                                               |
| `make deploy-logs`                   | Tail `docker compose logs -f` on the remote host                                                                                                                                                     |
| `make deploy-down`                   | Stop the remote docker compose stack                                                                                                                                                                 |
| `make mqtt-monitor`                  | Subscribe to `GivEnergy/#` on the broker                                                                                                                                                             |
| `make smart-login`                   | Generate + store a SmartThings PAT in `.env` (PATs expire after 24 h)                                                                                                                                |
| `make smart-deploy`                  | Register capabilities/presentations, package + install the edge driver                                                                                                                               |
| `make smart-update`                  | Re-upload the driver only (no capability changes)                                                                                                                                                    |
| `make smart-redeploy CAPS="cap1..."` | Drop and recreate the named capabilities + presentations, then re-upload the driver. Use this whenever a `*.presentation.json` changes (SmartThings won't accept a PUT to an existing presentation). |
| `make smart-logs`                    | Stream cloud logcat for the installed driver                                                                                                                                                         |
| `make smart-clean`                   | Print manual cleanup commands for orphaned capabilities and drivers                                                                                                                                  |
| `make lint`                          | Run `npm run lint` and `luacheck src/` for the edge driver                                                                                                                                           |

For local Next.js work inside the devcontainer:

```bash
# Install dependencies (runs automatically in devcontainer)
npm install

# Start dev server
npm run dev

# Build for production
npm run build
```

## Project Structure

```
src/
├── app/
│   ├── globals.css          # Tailwind dark theme styles
│   ├── layout.tsx           # Root layout with BatteryProvider
│   └── page.tsx             # Main dashboard page
├── components/
│   ├── BatteryControls.tsx  # Inverter control panel
│   ├── BatteryGauge.tsx     # SOC gauge visualization
│   ├── ConnectionStatus.tsx # MQTT connection indicator
│   ├── EnergyStats.tsx      # Energy statistics cards
│   ├── PowerFlowDiagram.tsx # Real-time power flow display
│   └── ScheduleManager.tsx  # Charge/discharge schedule editor
├── context/
│   └── BatteryContext.tsx   # React context aggregating MQTT state
└── lib/
    ├── config.ts            # Environment configuration
    ├── mqtt.ts              # MQTT WebSocket client
    ├── topics.ts            # GivTCP MQTT topic definitions
    └── types.ts             # TypeScript interfaces for GivTCP data
```
