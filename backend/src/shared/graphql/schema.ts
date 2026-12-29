import { buildSchema, GraphQLScalarType } from 'graphql';

export const schema = buildSchema(`
  type Query {
    devicesConnection(first: Int!, after: String): DeviceConnection!
    device(id: ID!): Device
    command(deviceId: ID!, commandId: ID!): Command
    notifications: [Notification!]!
  }

  type DeviceConnection {
    nodes: [Device!]!
    edges: [DeviceEdge!]!
    pageInfo: PageInfo!
  }

  type DeviceEdge {
    cursor: String!
    node: Device!
  }

  type PageInfo {
    hasNextPage: Boolean!
    startCursor: String
    endCursor: String
  }

  type Device {
    id: ID!
    version: SummaryVersion!
    locationName: String!
    latitude: Float!
    longitude: Float!
    mode: DeviceMode!
    modeName: String!
    freezeReason: FreezeReason
    latestReading: Reading
    ownerLanguage: Language!
    historyRevision: String!
    modeVersion: SummaryVersion
    lastModeCommandId: ID
    latestCommand: Command
    events: [DeviceEvent!]!
    notifications: [Notification!]!
  }

  type Command {
    commandId: ID!
    type: CommandType!
    status: CommandStatus!
    mode: DeviceMode
    freezeReason: FreezeReason
    expiresAt: DateTime!
    failureReason: String
    reasonCode: String
  }

  enum CommandStatus { pending applied failed expired }
  enum CommandType { setMode replaceBag simulateDoorOpen resolveIncident }
  enum Language { ro en }

  type DeviceEvent {
    eventId: ID!
    typeId: Int!
    occurredAt: DateTime!
  }

  type Notification {
    eventId: ID!
    deviceId: ID!
    recipient: String!
    occurredAt: DateTime!
    subject: String!
    body: String!
    language: Language!
    translation: Translation
  }

  type Translation {
    language: Language!
    subject: String!
    body: String!
  }

  type Reading {
    readingId: ID!
    fillPercent: Float!
    incidentLocked: Boolean!
    measuredAt: DateTime!
  }

  enum DeviceMode { active maintenance }
  enum FreezeReason { waitingForReturo }

  """Non-negative safe integer encoded as a JSON number."""
  scalar SummaryVersion

  """UTC timestamp with millisecond precision."""
  scalar DateTime
`);

function outputScalar(name: string, serialize: (value: unknown) => string | number) {
  const scalar = schema.getType(name);
  if (!(scalar instanceof GraphQLScalarType)) throw new Error(`Missing scalar ${name}`);
  scalar.serialize = serialize;
}

outputScalar('SummaryVersion', value => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('Invalid version');
  return value;
});

outputScalar('DateTime', value => {
  if (typeof value !== 'string' || new Date(value).toISOString() !== value) throw new Error('Invalid timestamp');
  return value;
});
