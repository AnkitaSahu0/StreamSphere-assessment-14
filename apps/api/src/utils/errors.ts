export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function badRequest(message: string, code = 'BAD_REQUEST', details?: unknown) {
  return new AppError(400, code, message, details);
}

export function unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
  return new AppError(401, code, message);
}

export function forbidden(message = 'Insufficient permissions', code = 'FORBIDDEN', details?: unknown) {
  return new AppError(403, code, message, details);
}

export function notFound(message = 'Resource not found', code = 'NOT_FOUND') {
  return new AppError(404, code, message);
}

export function conflict(message: string, code = 'CONFLICT', details?: unknown) {
  return new AppError(409, code, message, details);
}

export function tooManyRequests(message = 'Too many requests', code = 'RATE_LIMITED') {
  return new AppError(429, code, message);
}

export function serviceUnavailable(message = 'Service temporarily unavailable', code = 'SERVICE_UNAVAILABLE') {
  return new AppError(503, code, message);
}
