export interface ExpireCommand {
  readonly remainingMs: number;
  readonly resultInFlight: boolean;
}
