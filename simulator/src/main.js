import { fileURLToPath } from 'node:url';
import { connect } from 'mqtt';
import { DeviceSimulator } from './device-simulator.js';
import { EventQueue } from './event-queue.js';
import { createSimulationManager } from './simulation-manager.js';

const brokerUrl = process.env.MQTT_URL;
if (!brokerUrl) {
  throw new Error('MQTT_URL is required');
}

const queuePath = process.env.EVENT_QUEUE_PATH ?? fileURLToPath(new URL('../data/events.sqlite', import.meta.url));
const eventQueue = new EventQueue(queuePath);
const profiles = [
  { id: 'sgr-01', initialFillPercent: 0, fillIncrement: 19 },
  { id: 'sgr-02', initialFillPercent: 42, fillIncrement: 7 },
  { id: 'sgr-03', initialFillPercent: 68, fillIncrement: 1 },
];

const backendDevicesUrl = process.env.BACKEND_DEVICES_URL;
for (const profile of profiles) {
  if (!backendDevicesUrl || eventQueue.readDeviceState(profile.id)?.modeVersion != null) continue;
  const response = await fetch(`${backendDevicesUrl}/${profile.id}`, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`Could not load mode for ${profile.id}: HTTP ${response.status}`);
  const detail = await response.json();
  const { mode, freezeReason, modeVersion, lastModeCommandId } = detail;
  if (detail.id !== profile.id || !['active', 'maintenance'].includes(mode) ||
      !(freezeReason === null || (mode === 'maintenance' && freezeReason === 'waitingForReturo')) ||
      !(modeVersion === null || (Number.isSafeInteger(modeVersion) && modeVersion >= 0)) ||
      (modeVersion > 0 ? typeof lastModeCommandId !== 'string' : lastModeCommandId !== null)) {
    throw new Error(`Invalid device state for ${profile.id}`);
  }
  profile.bootstrap = { mode, freezeReason, modeVersion, lastModeCommandId };
}

const devices = profiles.map((profile) => new DeviceSimulator(profile.id, profile, eventQueue));
const client = connect(brokerUrl, {
  clean: false,
  clientId: 'sgr-simulator',
  keepalive: 15,
  reconnectPeriod: 2_000,
  reconnectOnConnackError: true,
  resubscribe: false,
});

const manager = createSimulationManager(client, devices, eventQueue);

process.once('SIGINT', manager.stop);
process.once('SIGTERM', manager.stop);
