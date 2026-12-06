const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

/**
 * Encode a string as UTF-8 bytes.
 *
 * @param text - String to encode.
 * @returns UTF-8 bytes for `text`.
 */
export function encodeUtf8(text: string): Uint8Array {
  return textEncoder.encode(text);
}

/**
 * Decode UTF-8 bytes into a string.
 *
 * @param data - Bytes to decode.
 * @returns The decoded string.
 */
export function decodeUtf8(data: Uint8Array): string {
  return textDecoder.decode(data);
}
