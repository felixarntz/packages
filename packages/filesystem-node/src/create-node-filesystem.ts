import {
  type CreateNodeFilesystemAdapterOptions,
  NodeFilesystemAdapter,
} from "./node-filesystem-adapter";

export type { CreateNodeFilesystemAdapterOptions } from "./node-filesystem-adapter";

/**
 * Create a Node.js filesystem adapter.
 *
 * @param options - Adapter configuration. Omit it to use `process.cwd()`.
 * @returns An adapter for `createFilesystem`.
 */
export function createNodeFilesystem(
  options: CreateNodeFilesystemAdapterOptions = {}
): NodeFilesystemAdapter {
  return new NodeFilesystemAdapter(options);
}

/**
 * Node.js filesystem adapter rooted at `process.cwd()`.
 */
export const nodeFilesystem = createNodeFilesystem();
