import { setTimeout as sleep } from 'node:timers/promises';
import { db } from './local.mjs';

export const IndexName = 'deviceId-index';
const index = {
  IndexName,
  KeySchema: [
    { AttributeName: 'deviceId', KeyType: 'HASH' },
    { AttributeName: 'connectionId', KeyType: 'RANGE' },
  ],
  Projection: { ProjectionType: 'KEYS_ONLY' },
};
const AttributeDefinitions = index.KeySchema.map(({ AttributeName }) => ({
  AttributeName, AttributeType: 'S',
}));

async function describeIndex(TableName) {
  const { Table } = await db.describeTable({ TableName });
  return Table.GlobalSecondaryIndexes?.find(item => item.IndexName === IndexName);
}

export async function ensureConnections(TableName) {
  if (!(await db.listTables({})).TableNames.includes(TableName)) {
    await db.createTable({
      TableName,
      BillingMode: 'PAY_PER_REQUEST',
      KeySchema: [{ AttributeName: 'connectionId', KeyType: 'HASH' }],
      AttributeDefinitions,
      GlobalSecondaryIndexes: [index],
    });
  } else if (!(await describeIndex(TableName))) {
    await db.updateTable({
      TableName,
      AttributeDefinitions,
      GlobalSecondaryIndexUpdates: [{ Create: index }],
    });
  }

  const deadline = Date.now() + 60_000;
  while ((await describeIndex(TableName))?.IndexStatus !== 'ACTIVE') {
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${TableName}/${IndexName}`);
    await sleep(500);
  }
}
