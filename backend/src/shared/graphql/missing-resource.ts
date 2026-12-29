export class MissingResource extends Error {
  constructor(readonly code: 'DEVICE_NOT_FOUND' | 'COMMAND_NOT_FOUND') {
    super(code === 'DEVICE_NOT_FOUND' ? 'Device not found' : 'Command not found');
  }
}
