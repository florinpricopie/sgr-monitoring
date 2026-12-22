import { DynamoDB } from '@aws-sdk/client-dynamodb';

const db = new DynamoDB({ endpoint: process.env.LOCAL_ENDPOINT });

export async function handler({ requestContext }: { requestContext: { connectionId: string } }) {
  await db.deleteItem({
    TableName: 'connections',
    Key: { connectionId: { S: requestContext.connectionId } },
  });
  return { statusCode: 200 };
}
