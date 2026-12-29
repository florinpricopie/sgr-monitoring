export class ReadinessHandler {
  constructor(private readonly database: { checkReadiness(): Promise<void> }) {}

  async execute(): Promise<boolean> {
    try {
      await this.database.checkReadiness();
      return true;
    } catch {
      return false;
    }
  }
}
