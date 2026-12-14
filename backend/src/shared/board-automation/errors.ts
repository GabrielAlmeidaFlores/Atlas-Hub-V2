export class AutomationError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fields?: readonly { readonly field: string; readonly message: string }[] | undefined;
  readonly retryAfterSeconds?: number | undefined;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    options?: {
      readonly fields?: readonly { readonly field: string; readonly message: string }[];
      readonly retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'AutomationError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = options?.fields;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export class AutomationNotFoundError extends AutomationError {
  constructor(message = 'Automação não encontrada') {
    super(404, 'AUTOMATION_NOT_FOUND', message);
    this.name = 'AutomationNotFoundError';
  }
}
