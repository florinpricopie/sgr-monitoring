import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { IndexName, ensureConnections } from './connections.mjs';
import { Lambda } from '@aws-sdk/client-lambda';
import { config, db, sqs, TableName } from './local.mjs';

async function until(label, check) {
  const end = Date.now() + 45000;
  while (Date.now() < end) {
    if (await check()) return console.log('PASS', label);
    await sleep(200);
  }
  throw new Error('Timeout waiting for ' + label);
}

async function subscribers(deviceId, table = TableName) {
  const { Items } = await db.query({
    TableName: table, IndexName,
    KeyConditionExpression: 'deviceId = :id',
    ExpressionAttributeValues: { ':id': { S: deviceId } },
  });
  return Items.map(item => item.connectionId.S);
}

async function subscriptions() {
  const targets = ['*', 'sgr-01', 'sgr-02', 'sgr-03'];
  const groups = await Promise.all(targets.map(async id => (await subscribers(id)).map(() => id)));
  return groups.flat().join(',');
}

async function verifyUpgrade() {
  const table = 'legacy-connections';
  await db.createTable({
    TableName: table,
    BillingMode: 'PAY_PER_REQUEST',
    KeySchema: [{ AttributeName: 'connectionId', KeyType: 'HASH' }],
    AttributeDefinitions: [{ AttributeName: 'connectionId', AttributeType: 'S' }],
  });
  try {
    await db.putItem({
      TableName: table,
      Item: { connectionId: { S: 'existing' }, deviceId: { S: 'sgr-01' } },
    });
    await ensureConnections(table);
    await ensureConnections(table);
    await until('existing subscriptions indexed after repeated provisioning', async () =>
      (await subscribers('sgr-01', table)).includes('existing'));
  } finally {
    await db.deleteTable({ TableName: table });
  }
}

async function readDevice(id, fields) {
  const response = await fetch('http://backend:3000/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      query: `query Verify($id: ID!) { device(id: $id) { ${fields} } }`,
      variables: { id },
    }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.errors, undefined);
  assert.ok(result.data.device);
  return result.data.device;
}

async function createCommand(deviceId) {
  const response = await fetch(`http://backend:3000/devices/${deviceId}/commands`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'replaceBag' }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 202);
  return response.json();
}

// Exercise the deployed handler and SQS independently of the live event-source mapping.
async function verifyFailures() {
  const lambda = new Lambda(config);
  const invoke = body => lambda.invoke({
    FunctionName: 'sgr-realtime-broadcast',
    Payload: Buffer.from(JSON.stringify({ Records: [{ body }] })),
  });
  const dlq = (await sqs.createQueue({ QueueName: 'test-dead' })).QueueUrl;
  const { Attributes } = await sqs.getQueueAttributes({ QueueUrl: dlq, AttributeNames: ['QueueArn'] });
  const { QueueUrl } = await sqs.createQueue({
    QueueName: 'test-redelivery',
    Attributes: { VisibilityTimeout: '30', RedrivePolicy: JSON.stringify({
      deadLetterTargetArn: Attributes.QueueArn, maxReceiveCount: '2',
    }) },
  });
  const receive = async url => (await sqs.receiveMessage({ QueueUrl: url, MaxNumberOfMessages: 1 })).Messages?.[0];
  const poison = 'invalid-json';
  await sqs.sendMessage({ QueueUrl, MessageBody: poison });
  for (let attempt = 0; attempt < 2; attempt++) {
    const message = await receive(QueueUrl);
    assert.equal(message?.Body, poison);
    assert.equal(await receive(QueueUrl), undefined);
    const failed = await invoke(message.Body);
    assert.ok(failed.FunctionError, 'malformed record must fail Lambda');
    await sqs.changeMessageVisibility({ QueueUrl, ReceiptHandle: message.ReceiptHandle, VisibilityTimeout: 0 });
  }
  let dead;
  await until('failed Lambda record isolated after SQS visibility retry', async () => {
    await receive(QueueUrl);
    dead = await receive(dlq);
    return dead?.Body === poison;
  });
  // Operator-style redrive after correcting the malformed payload.
  const corrected = JSON.stringify({ type: 'device.changed', deviceId: 'sgr-01', id: crypto.randomUUID() });
  await sqs.sendMessage({ QueueUrl, MessageBody: corrected });
  const retried = await receive(QueueUrl);
  assert.equal(retried.Body, corrected);
  const valid = await invoke(retried.Body);
  assert.equal(valid.StatusCode, 200);
  assert.equal(valid.FunctionError, undefined);
  await sqs.deleteMessage({ QueueUrl, ReceiptHandle: retried.ReceiptHandle });
  await sqs.deleteMessage({ QueueUrl: dlq, ReceiptHandle: dead.ReceiptHandle });
  console.log('PASS broadcast Lambda accepts valid records after failures');
}

async function verify({ QueueUrl, url }) {
  console.log('Testing', url);
  const { Table } = await db.describeTable({ TableName });
  const index = Table.GlobalSecondaryIndexes.find(item => item.IndexName === IndexName);
  assert.equal(index.IndexStatus, 'ACTIVE');
  assert.equal(index.Projection.ProjectionType, 'KEYS_ONLY');
  assert.deepEqual(index.KeySchema, [
    { AttributeName: 'deviceId', KeyType: 'HASH' },
    { AttributeName: 'connectionId', KeyType: 'RANGE' },
  ]);
  const clients = ['*', 'sgr-01', 'sgr-02', 'sgr-01'].map((deviceId) => {
    const socket = new WebSocket(url + '?deviceId=' + (deviceId === '*' ? 'sgr-03' : deviceId));
    const messages = [];
    socket.binaryType = 'arraybuffer';
    socket.onmessage = ({ data }) => messages.push(JSON.parse(Buffer.from(data).toString()));
    socket.onerror = (event) => console.error(event.message);
    return {
      socket,
      messages,
      deviceId,
    };
  });
  const [catalog, ...details] = clients;
  catalog.socket.onopen = () => catalog.socket.send(JSON.stringify({ action: 'subscribe', deviceId: '*' }));
  try {
    await until(
      'subscriptions in DynamoDB',
      async () => (await subscriptions()) === '*,sgr-01,sgr-01,sgr-02',
    );
    for (const deviceId of new Set(details.map(client => client.deviceId))) {
      await createCommand(deviceId);
    }
    await until('command updates reach details', () => details.every(c => c.messages.length));
    assert.deepEqual(catalog.messages, []);
    for (const { messages, deviceId } of details) {
      const { id } = messages[0];
      assert.match(id, /^[0-9a-f-]{36}$/);
      assert.deepEqual(messages, [{ type: 'device.detail.updated', deviceId, id }]);
    }
    assert.notEqual(details[0].messages[0].id, details[1].messages[0].id);
    const data = await readDevice('sgr-01', `
      id version locationName latitude longitude mode modeName freezeReason
      latestReading { readingId measuredAt fillPercent incidentLocked }
    `);
    assert.ok(Number.isSafeInteger(data.version));
    const change = { type: 'device.changed', deviceId: data.id, id: crypto.randomUUID(), summary: data };
    await sqs.sendMessage({ QueueUrl, MessageBody: JSON.stringify(change) });
    await until('one change reaches catalog and matching detail', () =>
      catalog.messages.length > 0 && details[0].messages.length > 1 && details[2].messages.length > 1);
    await until('queue drained', async () => {
      const { Attributes } = await sqs.getQueueAttributes({
        QueueUrl,
        AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible'],
      });
      return (
        Attributes.ApproximateNumberOfMessages === '0' &&
        Attributes.ApproximateNumberOfMessagesNotVisible === '0'
      );
    });
    assert.deepEqual(catalog.messages, [{
      type: 'device.summary.updated', deviceId: data.id, id: change.id, version: data.version, data,
    }]);
    assert.deepEqual(details[0].messages.slice(1), [{
      type: 'device.detail.updated', deviceId: data.id, id: change.id,
    }]);
    assert.deepEqual(details[2].messages, details[0].messages);
    assert.equal(details[1].messages.length, 1);
    console.log('PASS device isolation and payloads');
  } finally {
    for (const { socket } of clients) socket.close();
  }
  await until('disconnect cleanup', async () => (await subscriptions()) === '');
}

async function verifyRecovery(id) {
  const socket = new WebSocket('ws://websocket/ws?deviceId=sgr-03');
  socket.binaryType = 'arraybuffer';
  const messages = [];
  socket.onmessage = ({ data }) => messages.push(JSON.parse(Buffer.from(data).toString()));
  try {
    await until('recovery subscription', async () => (await subscriptions()) === 'sgr-03');
    await sqs.createQueue({ QueueName: 'changes' });
    await until('original outbox ID received after backend restart', () =>
      messages.some(message =>
        message.id === id && message.deviceId === 'sgr-03' && message.type === 'device.detail.updated'));
  } finally {
    socket.close();
  }
}

if (process.env.RECOVERY_ID) {
  await verifyRecovery(process.env.RECOVERY_ID);
} else {
  await verifyUpgrade();
  await verifyFailures();
  const { QueueUrl } = await sqs.getQueueUrl({ QueueName: 'changes' });
  await verify({ QueueUrl, url: 'ws://websocket/ws' });

  // This queue belongs exclusively to the disposable test stack.
  await sqs.deleteQueue({ QueueUrl });
  const { commandId } = await createCommand('sgr-03');
  const detail = await readDevice('sgr-03', 'latestCommand { commandId }');
  assert.ok(commandId);
  assert.equal(detail.latestCommand.commandId, commandId);
  console.log('PASS command persists when the queue is unavailable');
}
