import { ConditionalCheckFailedException, DynamoDB } from '@aws-sdk/client-dynamodb';

const db = new DynamoDB({ endpoint: process.env.LOCAL_ENDPOINT });

export async function handler(event: { requestContext: { connectionId: string }; body: string }) {
  let deviceId: unknown;
  try {
    deviceId = JSON.parse(event.body)?.deviceId;
  } catch {
    return { statusCode: 400 };
  }
  if (typeof deviceId !== 'string' || !deviceId.trim()) return { statusCode: 400 };

  try {
    await db.updateItem({
      TableName: 'connections',
      Key: { connectionId: { S: event.requestContext.connectionId } },
      ConditionExpression: 'attribute_exists(connectionId)',
      UpdateExpression: 'SET deviceId = :id',
      ExpressionAttributeValues: { ':id': { S: deviceId } },
    });
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return { statusCode: 410 };
    throw error;
  }
  return { statusCode: 200 };
}
