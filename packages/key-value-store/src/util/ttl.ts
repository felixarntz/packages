/**
 * Reject a TTL that is not a positive integer.
 *
 * @param ttlSeconds - Caller-supplied TTL, when present.
 */
export function assertTtlSeconds(ttlSeconds: number | undefined): void {
  if (
    ttlSeconds !== undefined &&
    (!Number.isInteger(ttlSeconds) || ttlSeconds < 1)
  ) {
    throw new Error(
      "`ttlSeconds` must be an integer greater than or equal to 1."
    );
  }
}
