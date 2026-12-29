import { readFileSync } from 'node:fs';
import { parse, print, separateOperations, stripIgnoredCharacters } from 'graphql';
import { detail } from './expected';

const operations = separateOperations(parse(readFileSync('../frontend/src/features/devices/api/devices.graphql', 'utf8')));

export const catalogRequest = {
  operationName: 'DeviceCatalog',
  query: stripIgnoredCharacters(print(operations.DeviceCatalog)),
  variables: {},
};

export function adminQuery(operationName: 'DeviceDetail' | 'DeviceStatus' | 'DeviceHistory') {
  return {
    operationName,
    query: stripIgnoredCharacters(print(operations[operationName])),
    variables: { id: detail.id },
  };
}
