import { bootstrapDevices, bootstrapUrl } from './bootstrap.js';
import { fileURLToPath } from 'node:url';
import { connect } from 'mqtt';
import { DeviceSimulator } from './device-simulator.js';
import { EventQueue } from './event-queue.js';
import { createSimulationManager } from './simulation-manager.js';

const brokerUrl = process.env.MQTT_URL;
if (!brokerUrl) {
  throw new Error('MQTT_URL is required');
}

const graphqlUrl = bootstrapUrl(process.env);
const queuePath = process.env.EVENT_QUEUE_PATH ?? fileURLToPath(new URL('../data/events.sqlite', import.meta.url));
const eventQueue = new EventQueue(queuePath);
const profiles = [
  { id: 'sgr-01', initialFillPercent: 0, fillIncrement: 19 },
  { id: 'sgr-02', initialFillPercent: 42, fillIncrement: 7 },
  { id: 'sgr-03', initialFillPercent: 68, fillIncrement: 1 },
];

await bootstrapDevices(profiles, eventQueue, graphqlUrl);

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
