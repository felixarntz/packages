import {
  NodeFilesystemAdapter,
  type NodeFilesystemAdapterOptions,
} from "./node-filesystem-adapter";

/**
 * Create a Node.js filesystem adapter.
 *
 * @param options - Adapter configuration. Omit it to use `process.cwd()`.
 * @returns An adapter for `filesystem`.
 */
export function createNodeFilesystem(
  options: NodeFilesystemAdapterOptions = {}
): NodeFilesystemAdapter {
  return new NodeFilesystemAdapter(options);
}

/**
 * Node.js filesystem adapter rooted at `process.cwd()`.
 */
export const nodeFilesystem = createNodeFilesystem();
