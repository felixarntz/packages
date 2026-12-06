/**
 * Input for `mapWithConcurrency`.
 */
interface MapWithConcurrencyOptions<T, R> {
  /**
   * When this signal is already aborted, no `run` call starts. Before each new
   * call, an aborted signal rejects the whole map with the abort reason.
   * Calls already in flight keep this same signal.
   */
  abortSignal?: AbortSignal;
  /**
   * Maximum number of `run` calls in flight. An integer greater than or equal to 1.
   */
  concurrency: number;
  /**
   * Values to pass to `run`, in result order.
   */
  items: readonly T[];
  /**
   * Maps one item. `index` is the position of `item` in `items`.
   */
  run: (item: T, index: number) => Promise<R>;
}

/**
 * Map `items` with at most `concurrency` calls in flight.
 *
 * Result order matches `items`. The first rejection rejects the returned
 * promise and no further `run` calls start. This does not call `Promise.all`
 * over the full list.
 *
 * @param options - Map configuration.
 * @returns One result per input item, in input order.
 */
export async function mapWithConcurrency<T, R>(
  options: MapWithConcurrencyOptions<T, R>
): Promise<R[]> {
  const { abortSignal, concurrency, items, run } = options;
  if (items.length === 0) {
    return [];
  }
  if (abortSignal?.aborted) {
    throw abortSignal.reason;
  }

  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let stopped = false;

  const worker = async (): Promise<void> => {
    while (!stopped) {
      if (abortSignal?.aborted) {
        throw abortSignal.reason;
      }
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) {
        return;
      }
      try {
        const item = items[index];
        if (item === undefined) {
          throw new Error(`Missing item at index ${index}.`);
        }
        // biome-ignore lint/performance/noAwaitInLoops: each worker must finish its current call before taking another slot
        results[index] = await run(item, index);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
