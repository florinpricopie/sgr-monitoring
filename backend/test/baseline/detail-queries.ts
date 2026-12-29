import { readFileSync } from 'node:fs';
import { detail } from './expected';

export const commandFields = 'commandId type status mode freezeReason expiresAt failureReason reasonCode';
export const mailFields = `
  deviceId eventId recipient occurredAt language subject body translation { language subject body }
`;
export const fullDetail = {
  query: `query Detail($id: ID!) {
    device(id: $id) {
      id version locationName latitude longitude mode modeName freezeReason
      latestReading { readingId measuredAt fillPercent incidentLocked }
      modeVersion lastModeCommandId ownerLanguage
      latestCommand { ${commandFields} }
      events { eventId typeId occurredAt }
      notifications { ${mailFields} }
    }
  }`,
  variables: { id: detail.id },
};
export const bootstrap = {
  query: readFileSync('../simulator/src/bootstrap.graphql', 'utf8').trim(),
  variables: { id: detail.id },
};
export const fullResult = { data: { device: { ...detail, latestCommand: { ...detail.latestCommand, reasonCode: null } } } };
export const bootstrapResult = { data: { device: {
  id: detail.id, mode: detail.mode, freezeReason: null, modeVersion: null, lastModeCommandId: null,
} } };
