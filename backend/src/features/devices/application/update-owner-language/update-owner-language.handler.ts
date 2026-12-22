import type { OwnerLanguageWriter } from '../device.repository';
import type { UpdateOwnerLanguageCommand } from './update-owner-language.command';
import { UpdateOwnerLanguageRules } from './update-owner-language.rules';

export class UpdateOwnerLanguageHandler {
  constructor(private readonly writer: OwnerLanguageWriter) {}

  async execute({ deviceId, language }: UpdateOwnerLanguageCommand) {
    if (!UpdateOwnerLanguageRules.isSupported(language)) return { kind: 'invalid-language' } as const;
    if (deviceId.includes('\0') || !await this.writer.setOwnerLanguage(deviceId, language)) {
      return { kind: 'device-not-found' } as const;
    }
    return { kind: 'saved', ownerLanguage: language } as const;
  }
}
