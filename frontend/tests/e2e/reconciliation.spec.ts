import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const run = promisify(execFile);

test('a persisted Freeze without a result recovers on reconnect and remains expired', async ({ page, context }) => {
  test.setTimeout(90_000);
  const simulator = process.env.SGR_E2E_SIMULATOR;
  if (!simulator || !/^[a-f0-9]{12,64}$/.test(simulator)) throw new Error('Missing isolated simulator ID');
  const { stdout } = await run('docker', ['inspect', '-f', '{{.Image}}', simulator]);
  const path = '/api/devices/sgr-01';
  await page.goto('/admin/devices/sgr-01');
  const article = page.getByRole('article');
  const wait = article.getByRole('button', { name: /Suspendă colectarea · Așteaptă RetuRO/ });
  await expect(wait).toBeEnabled();
  const map = await context.newPage();
  await map.route('https://tile.openstreetmap.org/**', route => route.abort());
  const liveModes: string[] = [];
  map.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
    const event = JSON.parse(payload.toString());
    if (event.type === 'device.summary.updated' && event.deviceId === 'sgr-01') {
      liveModes.push(event.data.mode);
    }
  }));
  await map.goto('/');
  const row = map.getByRole('list').getByRole('button', { name: /sgr-01/ });
  await expect(row.locator('time')).toBeVisible();

  await run('docker', ['stop', simulator]);
  try {
    const submitted = page.waitForResponse(r => r.url().endsWith(path + '/commands') && r.status() === 202);
    await wait.click();
    const { commandId } = await (await submitted).json();
    const response = await page.request.post('/api/graphql', { data: {
      query: `query Pending($id: ID!) {
        command(deviceId: "sgr-01", commandId: $id) { commandId type mode freezeReason expiresAt }
      }`,
      variables: { id: commandId },
    } });
    expect(response.ok()).toBe(true);
    const result = await response.json();
    expect(result.errors).toBeUndefined();
    const command = result.data.command;
    expect(command.commandId).toBe(commandId);
    // Execute the real state transition without a network. Only SQLite survives this process.
    await run('docker', ['run', '--rm', '--network', 'none', '--volumes-from', simulator,
      stdout.trim(), 'node', '--input-type=module', '-e', `
        import { EventQueue } from './src/event-queue.js';
        import { DeviceSimulator } from './src/device-simulator.js';
        const store = new EventQueue('/app/data/events.sqlite');
        const device = new DeviceSimulator('sgr-01', {}, store);
        const command = JSON.parse(process.argv[1]);
        const result = device.applyCommand({ ...command, expiresAt: Date.parse(command.expiresAt) });
        store.close();
        if (result.status !== 'applied') throw Error(JSON.stringify(result));
      `, JSON.stringify(command)]);
    await expect(article.getByRole('status')).toHaveText('Expirată', { timeout: 20_000 });
    await expect(row).not.toContainText('Așteaptă RetuRO');
  } finally {
    await run('docker', ['start', simulator]);
  }
  await expect(row).toContainText('Așteaptă RetuRO', { timeout: 30_000 });
  if (process.env.SGR_E2E_MODE === 'realtime') {
    await expect.poll(() => liveModes.at(-1)).toBe('maintenance');
  }
  await expect(article.getByRole('status')).toContainText('Expirată');
  await expect(article.getByRole('status')).toContainText('telemetrie');
  await expect(article.getByRole('button', { name: 'Reia colectarea' })).toBeEnabled();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await expect(article.getByRole('status')).toContainText('reported applying this command');
  await article.getByRole('button', { name: 'Unfreeze' }).click();
  await expect(article.getByRole('status')).toHaveText('Applied');
});
