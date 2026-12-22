import { readFile, writeFile } from 'node:fs/promises';
import { ApiGatewayV2 } from '@aws-sdk/client-apigatewayv2';
import { Lambda } from '@aws-sdk/client-lambda';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { ensureConnections } from './connections.mjs';
import { config, endpoint, sqs, TableName } from './local.mjs';

const api = new ApiGatewayV2(config);
const lambda = new Lambda(config);
const apiName = 'sgr-realtime';

await ensureConnections(TableName);

const existing = (await api.getApis({})).Items.find((item) => item.Name === apiName);
const { ApiId } =
  existing ??
  (await api.createApi({
    Name: apiName,
    ProtocolType: 'WEBSOCKET',
    RouteSelectionExpression: '$request.body.action',
  }));
const functions = (await lambda.listFunctions({})).Functions;
async function deploy(name) {
  const FunctionName = `${apiName}-${name}`;
  const { outputFiles } = await build({
    entryPoints: [`src/${name}.ts`],
    platform: 'node',
    target: 'node22',
    bundle: true,
    write: false,
  });
  const ZipFile = zipSync({ 'index.js': outputFiles[0].contents });
  const Variables = { LOCAL_ENDPOINT: endpoint };
  if (name === 'broadcast') Variables.CALLBACK_URL = `${endpoint}/execute-api/${ApiId}/dev`;
  const current = functions.find(fn => fn.FunctionName === FunctionName);
  if (current) {
    await lambda.updateFunctionCode({ FunctionName, ZipFile });
    if (current.Environment?.Variables?.CALLBACK_URL !== Variables.CALLBACK_URL) {
      await lambda.updateFunctionConfiguration({ FunctionName, Environment: { Variables } });
    }
    return current.FunctionArn;
  }
  const { FunctionArn } = await lambda.createFunction({
    FunctionName,
    Runtime: 'nodejs22.x',
    Handler: 'index.handler',
    Timeout: 30,
    Role: 'arn:aws:iam::000000000000:role/local',
    Code: { ZipFile },
    Environment: { Variables },
  });
  return FunctionArn;
}

const integrations = (await api.getIntegrations({ ApiId })).Items;
const routes = (await api.getRoutes({ ApiId })).Items;
for (const RouteKey of ['$connect', '$disconnect', 'subscribe']) {
  const IntegrationUri = await deploy(RouteKey.replace('$', ''));
  const integration = integrations.find(item => item.IntegrationUri === IntegrationUri);
  const { IntegrationId } = integration ?? await api.createIntegration({
    ApiId, IntegrationType: 'AWS_PROXY', IntegrationUri,
  });
  const Target = `integrations/${IntegrationId}`;
  const route = routes.find(item => item.RouteKey === RouteKey);
  if (!route) await api.createRoute({ ApiId, RouteKey, Target });
  else if (route.Target !== Target) await api.updateRoute({ ApiId, RouteId: route.RouteId, Target });
}
if (!(await api.getStages({ ApiId })).Items.some((stage) => stage.StageName === 'dev')) {
  await api.createStage({ ApiId, StageName: 'dev', AutoDeploy: true });
}

const { QueueUrl } = await sqs.getQueueUrl({ QueueName: 'changes' });
const { Attributes } = await sqs.getQueueAttributes({ QueueUrl, AttributeNames: ['QueueArn'] });
await deploy('broadcast');
const source = { FunctionName: `${apiName}-broadcast`, EventSourceArn: Attributes.QueueArn };
if (!(await lambda.listEventSourceMappings(source)).EventSourceMappings.length) {
  await lambda.createEventSourceMapping({ ...source, BatchSize: 10, Enabled: true });
}

// Keep Floci's control plane private and expose a stable WebSocket URL.
const template = await readFile('websocket.conf', 'utf8');
await writeFile('/config/default.conf', template.replace('API_ID', ApiId));
console.log('Realtime ready', ApiId);
