import { randomUUID } from 'node:crypto';
import { commandTopic, parseCommand, parseCommandDeviceId } from './commands.js';
import { createEventDelivery } from './event-delivery.js';

const sampleIntervalMs = 5_000;

export function createSimulationManager(client, devices, eventQueue) {
  const devicesById = new Map(devices.map((device) => [device.id, device]));
  const eventDelivery = createEventDelivery(client, eventQueue);
  const pendingReadings = new Set();
  let pendingResults = 0;

  function publishReading({ id, fillPercent, incidentLocked, modeState }, measuredAt) {
    // Keep at most one unacknowledged sample per device, including during reconnects.
    if (!client.connected || pendingReadings.has(id)) return;

    const reading = { readingId: randomUUID(), fillPercent, incidentLocked, measuredAt, modeState };
    pendingReadings.add(id);
    client.publish(`sgr/devices/${id}/telemetry`, JSON.stringify(reading), { qos: 1 }, (error) => {
      pendingReadings.delete(id);
      if (error) console.warn(`Could not publish telemetry for ${id}: ${error.message}`);
    });
  }

  function publishReadings() {
    const measuredAt = new Date().toISOString();
    for (const device of devicesById.values()) {
      publishReading(device, measuredAt);
    }
  }

  function sampleReadings() {
    for (const device of devicesById.values()) {
      device.step();
    }
    publishReadings();
    eventDelivery.flush();
  }

  function handleCommand(topic, payload) {
    const device = devicesById.get(parseCommandDeviceId(topic));
    if (!device) return;

    const command = parseCommand(payload);
    if (!command) return;

    const result = device.applyCommand(command);
    pendingResults += 1;
    client.publish(`sgr/devices/${device.id}/command-results`, JSON.stringify(result), { qos: 1 }, (error) => {
      pendingResults -= 1;
      if (error) console.warn(`Could not publish command result for ${device.id}: ${error.message}`);
    });
    if (result.status === 'applied') {
      publishReading(device, new Date().toISOString());
      eventDelivery.flush();
    }
  }

  client.on('connect', () => {
    client.subscribe(commandTopic, { qos: 1 }, (error, granted) => {
      if (error || granted?.[0]?.qos !== 1) {
        console.warn('Could not subscribe to commands at QoS 1.', error?.message ?? '');
        return;
      }
      console.info('Subscribed to device commands.');
    });

    console.info('Connected to MQTT broker. Publishing telemetry.');
    publishReadings();
  });
  client.on('message', handleCommand);
  client.on('error', (error) => console.warn(`MQTT connection error: ${error.message}`));
  const sampleTimer = setInterval(sampleReadings, sampleIntervalMs);

  function stop() {
    clearInterval(sampleTimer);
    client.off('message', handleCommand);
    const pendingEvents = eventDelivery.stop();
    client.end(pendingReadings.size > 0 || pendingResults > 0 || pendingEvents);
  }

  return { stop };
}
