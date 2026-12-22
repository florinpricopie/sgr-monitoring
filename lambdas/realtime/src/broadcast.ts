import { DynamoDB, paginateQuery } from '@aws-sdk/client-dynamodb';
import { ApiGatewayManagementApi } from '@aws-sdk/client-apigatewaymanagementapi';

const db = new DynamoDB({ endpoint: process.env.LOCAL_ENDPOINT });
const sockets = new ApiGatewayManagementApi({ endpoint: process.env.CALLBACK_URL });
const TableName = 'connections';

export async function handler(event: { Records: { body: string }[] }) {
  for (const { body } of event.Records) {
    const { type, id, deviceId, summary } = JSON.parse(body);
    if (!deviceId || deviceId === '*') continue;

    const frames = new Map<string, Buffer>();
    if (type === 'device.changed') {
      frames.set(deviceId, Buffer.from(JSON.stringify({ type: 'device.detail.updated', deviceId, id })));
      if (summary) {
        frames.set('*', Buffer.from(JSON.stringify({
          type: 'device.summary.updated', deviceId, id, version: summary.version, data: summary,
        })));
      }
    } else if (type === 'device.summary.updated' || type === 'device.detail.updated') {
      // Drain messages already queued by 7.8 during the upgrade.
      frames.set(type === 'device.summary.updated' ? '*' : deviceId, Buffer.from(body));
    } else {
      continue;
    }

    await Promise.all([...frames].map(([target, data]) => deliver(target, data)));
  }
}

async function deliver(target: string, Data: Buffer) {
  for await (const { Items } of paginateQuery(
    { client: db },
    {
      TableName,
      IndexName: 'deviceId-index',
      KeyConditionExpression: 'deviceId = :target',
      ExpressionAttributeValues: { ':target': { S: target } },
    },
  )) {
    for (const item of Items ?? []) {
      const ConnectionId = item.connectionId.S!;
      try {
        await sockets.postToConnection({ ConnectionId, Data });
      } catch (error) {
        // A client can disappear before its disconnect route runs.
        if (!(error instanceof Error) || error.name !== 'GoneException') throw error;
        await db.deleteItem({ TableName, Key: { connectionId: { S: ConnectionId } } });
      }
    }
  }
}
