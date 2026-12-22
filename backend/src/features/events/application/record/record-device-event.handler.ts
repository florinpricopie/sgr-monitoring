import type { EventUnitOfWork } from '../event-unit-of-work';
import { tamperingEmail } from '../notification-templates';
import type { RecordDeviceEventCommand } from './record-device-event.command';
import { RecordDeviceEventRules } from './record-device-event.rules';

export type RecordDeviceEventResult = 'unknown' | 'duplicate' | 'recorded';

export class RecordDeviceEventHandler {
  constructor(private readonly unitOfWork: EventUnitOfWork) {}

  execute(command: RecordDeviceEventCommand): Promise<RecordDeviceEventResult> {
    const { deviceId, ...event } = command;
    return this.unitOfWork.run(deviceId, async ({ repository, markDetailChanged }) => {
      const result = await repository.insertEvent(event);
      if (result.kind !== 'inserted') return result.kind;

      const { target } = result;
      const recipient = RecordDeviceEventRules.notificationRecipient(target);
      if (recipient !== null) {
        const { original, translation } = tamperingEmail(deviceId, target.location, target.ownerLanguage);
        await repository.insertNotification({
          eventId: event.eventId, occurredAt: event.occurredAt, recipient, ...original, translation,
        });
      }
      markDetailChanged();
      return 'recorded';
    });
  }
}
