import { Injectable } from '@nestjs/common';
import type { GraphQLResolveInfo } from 'graphql';
import { CatalogLimitExceeded, InvalidCatalogPage } from '../../../shared/graphql/limits';
import { MissingResource } from '../../../shared/graphql/missing-resource';
import { GetDeviceDetailHandler } from '../application/get-device-detail/get-device-detail.handler';
import { GetDevicesHandler } from '../application/get-devices/get-devices.handler';
import { deviceSelection } from './device-selection';

const catalogBudget = 50_000;
const prefix = 'device:v1:';

function cursorFor(id: string) {
  return Buffer.from(prefix + id).toString('base64url');
}

function deviceId(cursor: string) {
  const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  const id = decoded.slice(prefix.length);
  if (id.includes('\0') || cursorFor(id) !== cursor) throw new InvalidCatalogPage();
  return id;
}

@Injectable()
export class DevicesResolver {
  constructor(
    private readonly catalog: GetDevicesHandler,
    private readonly details: GetDeviceDetailHandler,
  ) {}

  async devicesConnection(
    { first, after }: { first: number; after?: string | null }, _context: unknown, info: GraphQLResolveInfo,
  ) {
    if (first < 1 || first > 100) throw new InvalidCatalogPage();
    const afterId = after == null ? undefined : deviceId(after);
    const { cost, selection } = deviceSelection(info);
    if (first * cost > catalogBudget) throw new CatalogLimitExceeded();
    const rows = await this.catalog.execute(selection, { afterId, limit: first + 1 });
    const nodes = rows.slice(0, first);
    const edges = nodes.map(node => ({ node, cursor: cursorFor(node.id) }));
    return {
      nodes, edges,
      pageInfo: {
        hasNextPage: rows.length > first,
        startCursor: edges[0]?.cursor ?? null,
        endCursor: edges.at(-1)?.cursor ?? null,
      },
    };
  }

  async device({ id }: { id: string }, _context: unknown, info: GraphQLResolveInfo) {
    if (id.includes('\0')) throw new MissingResource('DEVICE_NOT_FOUND');
    const { selection } = deviceSelection(info);
    const device = await this.details.execute({ deviceId: id }, selection);
    if (!device) throw new MissingResource('DEVICE_NOT_FOUND');
    return device;
  }
}
