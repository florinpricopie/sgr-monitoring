import { z } from 'zod';

const id = z.string().min(1);
const time = z.iso.datetime({ offset: true });
const mode = z.enum(['active', 'maintenance']);
const freezeReason = z.literal('waitingForReturo').nullable();

export const deviceSchema = z.object({
  id, version: z.int().nonnegative(), locationName: z.string(),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  mode, modeName: z.string(), freezeReason,
  latestReading: z.object({
    readingId: id, fillPercent: z.number(), measuredAt: time, incidentLocked: z.boolean(),
  }).nullable(),
});

export const commandReceipt = z.object({ commandId: z.guid() });

const language = z.enum(['ro', 'en']);
export const ownerPreference = z.object({ ownerLanguage: language });

export const detailSchema = deviceSchema.extend({
  ownerLanguage: language.optional(),
  modeVersion: z.int().nonnegative().nullish(),
  lastModeCommandId: z.guid().nullish(),
  latestCommand: commandReceipt.extend({
    type: z.enum(['setMode', 'replaceBag', 'simulateDoorOpen', 'resolveIncident']),
    status: z.enum(['pending', 'applied', 'failed', 'expired']),
    mode: mode.nullable(), freezeReason, expiresAt: time, failureReason: z.string().nullable(),
    reasonCode: z.string().nullish(),
  }).nullable(),
  events: z.array(z.object({ eventId: id, typeId: z.int(), occurredAt: time })),
  notifications: z.array(z.object({
    language: language.optional(),
    translation: z.object({ language, subject: z.string(), body: z.string() }).nullish(),
    eventId: id, deviceId: id, recipient: z.string(), subject: z.string(), body: z.string(), occurredAt: time,
  })),
});
