import { z } from 'zod';

const id = z.string().min(1);
const time = z.iso.datetime({ offset: true });
const mode = z.enum(['active', 'maintenance']);
const freezeReason = z.literal('waitingForReturo').nullable();

const reading = z.object({ fillPercent: z.number(), incidentLocked: z.boolean() });
export const deviceCore = z.object({
  id, locationName: z.string(), mode, freezeReason, latestReading: reading.nullable(),
});

const catalogReading = reading.extend({ measuredAt: time });
export const deviceSchema = deviceCore.extend({
  version: z.int().nonnegative(),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  latestReading: catalogReading.nullable(),
});

// Validate the full WebSocket contract before projecting it onto the catalog.
export const summaryFrameSchema = deviceSchema.extend({
  modeName: z.string(),
  latestReading: catalogReading.extend({ readingId: id }).nullable(),
}).transform(({ modeName, latestReading, ...device }) => {
  if (!latestReading) return { ...device, latestReading: null };
  const { readingId, ...reading } = latestReading;
  return { ...device, latestReading: reading };
});

export const commandReceipt = z.object({ commandId: z.guid() });

const language = z.enum(['ro', 'en']);
export const ownerPreference = z.object({ ownerLanguage: language });

export const statusSchema = deviceCore.extend({
  historyRevision: id,
  ownerLanguage: language,
  lastModeCommandId: z.guid().nullable(),
  latestCommand: commandReceipt.extend({
    type: z.enum(['setMode', 'replaceBag', 'simulateDoorOpen', 'resolveIncident']),
    status: z.enum(['pending', 'applied', 'failed', 'expired']),
    expiresAt: time, failureReason: z.string().nullable(),
    reasonCode: z.string().nullable(),
  }).nullable(),
});

export const detailSchema = statusSchema.extend({
  events: z.array(z.object({ eventId: id, typeId: z.int(), occurredAt: time })),
  notifications: z.array(z.object({
    language: language,
    translation: z.object({ language, subject: z.string(), body: z.string() }).nullable(),
    eventId: id, deviceId: id, recipient: z.string(), subject: z.string(), body: z.string(), occurredAt: time,
  })),
});

export const historySchema = detailSchema.pick({ id: true, historyRevision: true, events: true, notifications: true });
