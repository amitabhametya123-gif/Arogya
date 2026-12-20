export class NotConfiguredError extends Error {
  public readonly code = 'NOT_CONFIGURED';
  public readonly service: string;
  public readonly setupDoc: string;

  constructor(service: string, message?: string, setupDoc = 'docs/SETUP.md') {
    super(
      message ??
        `${service} is not configured. Add the required credentials to your server environment (see ${setupDoc}).`
    );
    this.name = 'NotConfiguredError';
    this.service = service;
    this.setupDoc = setupDoc;
  }
}

export class ProviderError extends Error {
  public readonly code: string;
  public readonly service: string;
  public readonly statusCode?: number;

  constructor(service: string, code: string, message: string, statusCode?: number) {
    super(message);
    this.name = 'ProviderError';
    this.service = service;
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class CircuitOpenError extends Error {
  public readonly code = 'CIRCUIT_OPEN';
  public readonly service: string;

  constructor(service: string) {
    super(`${service} is temporarily paused due to repeated errors. Please try again shortly or enter details manually.`);
    this.name = 'CircuitOpenError';
    this.service = service;
  }
}
