import { expect, test } from 'vitest';
import { getJson, HttpError } from '../../../src/shared/api/getJson';
import { mockFetch } from '../../support/http';

const request = mockFetch();

test('forwards cancellation and cache options', async () => {
  const signal = new AbortController().signal;
  request.mockResolvedValueOnce(Response.json([1]));
  await expect(getJson('/devices', { signal, cache: 'no-store' })).resolves.toEqual([1]);
  expect(request).toHaveBeenCalledWith('/devices', { signal, cache: 'no-store' });
});

test('rejects unexpected statuses before parsing a non-JSON body', async () => {
  request.mockResolvedValueOnce(new Response('offline', { status: 503 }));
  const result = getJson('/devices', {}, [409]);
  await expect(result).rejects.toBeInstanceOf(HttpError);
  await expect(result).rejects.toMatchObject({ status: 503 });
});

test('rejects malformed success bodies', async () => {
  request.mockResolvedValueOnce(new Response('not json'));
  await expect(getJson('/devices', {})).rejects.toThrow(SyntaxError);
});
