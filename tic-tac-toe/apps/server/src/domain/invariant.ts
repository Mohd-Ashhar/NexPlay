/**
 * Thrown when data that should be impossible is encountered (e.g. a corrupted board read from the
 * database). These indicate a bug, not a user mistake, so they are never mapped to a client error
 * code other than INTERNAL_ERROR.
 */
export class InvariantViolationError extends Error {
  override readonly name = 'InvariantViolationError';
}

export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new InvariantViolationError(message);
  }
}
