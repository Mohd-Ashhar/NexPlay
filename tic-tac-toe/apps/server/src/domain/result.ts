/**
 * Explicit success/failure value for expected domain outcomes (an occupied cell is not exceptional;
 * it is a normal answer to a move request). Exceptions are reserved for programmer errors and
 * broken invariants.
 */
export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
