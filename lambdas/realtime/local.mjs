import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { SQS } from '@aws-sdk/client-sqs';

export const endpoint = 'http://floci:4566';
export const config = {
  endpoint,
  region: 'us-east-1',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
};
export const db = new DynamoDB(config);
export const sqs = new SQS({ ...config, useQueueUrlAsEndpoint: false });
export const TableName = 'connections';
