import { expect, test } from 'vitest';
import { submitCommand } from '../../../src/features/admin/api/commandsApi';
import { createCommand } from '../../support/commands';
import { mockFetch } from '../../support/http';

const request = mockFetch();
const { commandId } = createCommand();

test.each([202, 409])('tracks the command identified by HTTP %i', async status => {
  const signal = new AbortController().signal;
  request.mockResolvedValueOnce(Response.json({ commandId }, { status }));
  await expect(submitCommand('a/b', { type: 'replaceBag' }, signal)).resolves.toBe(commandId);
  expect(request).toHaveBeenCalledWith('/api/devices/a%2Fb/commands', expect.objectContaining({
    method: 'POST', signal, body: JSON.stringify({ type: 'replaceBag' }),
  }));
});

test.each([{}, { commandId: 'invalid' }])('rejects an unusable conflict receipt %j', async body => {
  request.mockResolvedValueOnce(Response.json(body, { status: 409 }));
  await expect(submitCommand('one', { type: 'resolveIncident' }, new AbortController().signal))
    .rejects.toMatchObject({ name: 'ZodError' });
});

test('reports a pending conflict if there is no command ID to track', async () => {
  request.mockResolvedValueOnce(Response.json({ code: 'COMMAND_PENDING' }, { status: 409 }));
  await expect(submitCommand('one', { type: 'resolveIncident' }, new AbortController().signal))
    .rejects.toMatchObject({ status: 409, code: 'COMMAND_PENDING' });
});
