import { z } from 'zod';
import { getJson } from './getJson';

export class GraphQLRequestError extends Error {
  constructor(readonly code?: string) {
    super('GraphQL read failed');
  }
}

const envelope = z.object({
  errors: z.array(z.object({ extensions: z.object({ code: z.string().optional() }).optional() })).optional(),
  data: z.unknown(),
});

export async function readGraphQL(operation: { query: string; operationName: string }, variables: object, signal: AbortSignal) {
  const path = '/api/graphql';
  const response = envelope.parse(await getJson(path, {
    method: 'POST', signal, cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...operation, variables }),
  }));
  // A GraphQL response can contain partial data alongside errors on HTTP 200.
  if (response.errors?.length) throw new GraphQLRequestError(response.errors[0].extensions?.code);
  return response.data;
}
