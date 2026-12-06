/**
 * A string-keyed record with no `Object.prototype` properties.
 *
 * @returns An empty record.
 */
export function createRecord<Value>(): Record<string, Value> {
  return Object.create(null) as Record<string, Value>;
}
