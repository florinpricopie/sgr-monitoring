export const apiErrors = {
  deviceNotFound: { statusCode: 404, error: 'Not Found', code: 'DEVICE_NOT_FOUND', message: 'Device not found' },
  commandNotFound: { statusCode: 404, error: 'Not Found', code: 'COMMAND_NOT_FOUND', message: 'Command not found' },
  invalidCommand: { statusCode: 400, error: 'Bad Request', code: 'INVALID_COMMAND', message: 'Invalid device command' },
  invalidLanguage: { statusCode: 400, code: 'INVALID_OWNER_LANGUAGE', message: 'Expected language ro or en' },
  pendingCommand: { statusCode: 409, code: 'COMMAND_PENDING', message: 'A pending command already exists for this device' },
} as const;
