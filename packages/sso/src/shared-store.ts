/**
 * Strongly consistent key-value storage shared by all application instances.
 * Entries are short-lived coordination data, not account or session records.
 *
 * `setIfAbsent` must be atomic. Storage failures must reject the promise;
 * `false` only means the key already exists, and `undefined` only means the
 * requested key is absent or expired.
 */
export interface SharedStore {
  /** Deletes a key if present. A missing or expired key resolves. */
  delete?: (opts: { key: string }) => Promise<void>;
  /** Resolves to `undefined` when the key is absent or has expired. */
  get: (opts: { key: string }) => Promise<string | undefined>;
  /** Writes a value that expires after `ttlSeconds`. */
  set: (opts: {
    key: string;
    value: string;
    ttlSeconds: number;
  }) => Promise<void>;
  /** Writes only when the key is absent and reports whether this call wrote it. */
  setIfAbsent: (opts: {
    key: string;
    value: string;
    ttlSeconds: number;
  }) => Promise<boolean>;
}
