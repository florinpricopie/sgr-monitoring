export class HttpError extends Error {
  constructor(readonly status: number, path: string, readonly code?: string) {
    super(`Request to ${path} failed with status ${status}`);
  }
}

export async function getJson(
  path: string,
  options: RequestInit,
  acceptedErrorStatuses: readonly number[] = [],
): Promise<unknown> {
  const response = await fetch(path, options);

  if (!response.ok && !acceptedErrorStatuses.includes(response.status)) {
    const body = response.headers.get('content-type')?.includes('application/json')
      ? await response.json().catch(() => null) : null;
    throw new HttpError(response.status, path, typeof body?.code === 'string' ? body.code : undefined);
  }

  return response.json();
}
