/**
 * One successful result, or the error from producing it.
 *
 * `OkOrError<undefined>` is `{ ok: true }` or `{ ok: false, error }`.
 * The `value` property is omitted because there is nothing to return.
 * Any other `Value` includes `value` on success.
 */
export type OkOrError<Value> = [Value] extends [undefined]
  ?
      | {
          /**
           * This entry succeeded.
           */
          ok: true;
        }
      | {
          /**
           * The failure from this entry.
           */
          error: unknown;
          /**
           * This entry failed.
           */
          ok: false;
        }
  :
      | {
          /**
           * This entry succeeded.
           */
          ok: true;
          /**
           * The produced value.
           */
          value: Value;
        }
      | {
          /**
           * The failure from this entry.
           */
          error: unknown;
          /**
           * This entry failed.
           */
          ok: false;
        };

/**
 * Result of a batch operation.
 *
 * When `Value` is `undefined` and `stopOnError` is `true`, the call resolves
 * to `void` because success has no payload and any failure rejects the call.
 * When `Value` is present and `stopOnError` is `true`, the call resolves to
 * one value per present key.
 * Any other `stopOnError` resolves to one `OkOrError` per key that succeeded
 * or failed. `getMany` still omits a key that is absent.
 */
export type BatchResult<Value, StopOnError extends boolean | undefined> = [
  StopOnError,
] extends [true]
  ? [Value] extends [undefined]
    ? // biome-ignore lint/suspicious/noConfusingVoidType: this alias is the function return when a batch succeeds with no payload
      void
    : Record<string, Value>
  : Record<string, OkOrError<Value>>;
