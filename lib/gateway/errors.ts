/** One error type for every True Markets failure. Branch on `code`, fall back to `type`. */
export class GatewayError extends Error {
  constructor(
    public status: number,
    public type: string,
    public code: string | undefined,
    message: string,
    public requestId?: string,
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}

/** 503 means "send the same request again" (docs). 429 means wait. Everything else is a real answer. */
export const isRetryable = (status: number) => status === 503 || status === 429;
