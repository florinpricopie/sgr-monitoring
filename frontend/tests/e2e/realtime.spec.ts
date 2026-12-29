import { expect, test, type WebSocketRoute } from '@playwright/test';

test('map follows another client through live delivery, fallback and reconnection', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  let catalogReads = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/graphql' && request.postDataJSON().operationName === 'DeviceCatalog') catalogReads++;
  });

  // Forward real frames unchanged. Gate only the map's next handshake during the outage.
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  let offline = false;
  const connections: WebSocketRoute[] = [];
  const modes: string[] = [];
  await page.routeWebSocket(/\/ws\?/, async socket => {
    if (offline) await gate;
    const server = socket.connectToServer();
    connections.push(socket);
    server.onMessage(payload => {
      const frame = JSON.parse(payload.toString());
      if (frame.type === 'device.summary.updated' && frame.deviceId === 'sgr-03') {
        modes.push(frame.data.mode);
      }
      socket.send(payload);
    });
  });

  await page.goto('/');
  const row = page.getByRole('list').getByRole('button', { name: /sgr-03/ });
  await expect(row).toContainText('Disponibil');
  await expect.poll(() => modes.at(-1), { timeout: 45_000 }).toBe('active');

  const operator = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await operator.goto('/admin/devices/sgr-03');
    const article = operator.getByRole('article');
    const freeze = article.getByRole('button', { name: 'Suspendă colectarea', exact: true });
    const unfreeze = article.getByRole('button', { name: 'Reia colectarea' });
    await expect(freeze).toBeEnabled();
    const before = catalogReads;
    await freeze.click();
    await expect(row).toContainText('Colectare oprită');
    expect(modes.at(-1)).toBe('maintenance');
    expect(catalogReads).toBe(before);

    offline = true;
    const count = connections.length;
    await connections[count - 1].close({ code: 4000, reason: 'test outage' });
    // The disconnect triggers an immediate read followed by a scheduled poll.
    await expect.poll(() => catalogReads).toBeGreaterThanOrEqual(before + 2);
    await unfreeze.click();
    await expect(row).toContainText('Disponibil');
    expect(modes.at(-1)).toBe('maintenance');

    const atRecovery = catalogReads;
    offline = false;
    resume();
    await expect.poll(() => connections.length).toBeGreaterThan(count);
    await expect.poll(() => catalogReads).toBeGreaterThan(atRecovery);
    await expect.poll(() => modes.at(-1), { timeout: 30_000 }).toBe('active');
    const after = catalogReads;
    await freeze.click();
    await expect(row).toContainText('Colectare oprită');
    expect(modes.at(-1)).toBe('maintenance');
    expect(catalogReads).toBe(after);
  } finally {
    resume();
    await operator.close();
  }
});
