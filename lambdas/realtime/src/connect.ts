import { DynamoDB } from '@aws-sdk/client-dynamodb';

const db = new DynamoDB({ endpoint: process.env.LOCAL_ENDPOINT });

export async function handler(event: {
  requestContext: { connectionId: string };
  queryStringParameters?: { deviceId?: string };
}) {
  const { connectionId } = event.requestContext;
  const deviceId = event.queryStringParameters?.deviceId;
  if (!deviceId?.trim()) return { statusCode: 400 };

  await db.putItem({
    TableName: 'connections',
    Item: { connectionId: { S: connectionId }, deviceId: { S: deviceId } },
  });
  return { statusCode: 200 };
}
