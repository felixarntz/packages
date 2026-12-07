/**
 * Kind of filesystem entry reported by `stat` and `listDirectory`.
 */
export type FilesystemEntryKindV1 = "file" | "directory" | "other";

/**
 * Metadata for one filesystem path.
 *
 * Symlinks are followed. `kind` is the target: `"file"`, `"directory"`, or
 * `"other"`.
 */
export interface FilesystemStatV1 {
  /**
   * Cache-control directive when the store records one.
   */
  cacheControl?: string;
  /**
   * Content-disposition directive when the store records one.
   */
  contentDisposition?: string;
  /**
   * MIME type when the store records one.
   */
  contentType?: string;
  /**
   * Entity tag when the store records one.
   */
  etag?: string;
  /**
   * Kind of the target. Symlinks are followed, so this is not the link itself.
   */
  kind: FilesystemEntryKindV1;
  /**
   * Last modification time of the entry.
   */
  mtime: Date;
  /**
   * Entry size in bytes.
   */
  size: number;
}

/**
 * One entry from `listDirectory`.
 */
export interface FilesystemDirectoryEntryV1 {
  /**
   * Kind of the target. Symlinks are followed, so this is not the link itself.
   */
  kind: FilesystemEntryKindV1;
  /**
   * Final path segment of this entry.
   */
  name: string;
  /**
   * Path of this entry. A symlink path is followed, and `kind` describes the target.
   */
  path: string;
}
