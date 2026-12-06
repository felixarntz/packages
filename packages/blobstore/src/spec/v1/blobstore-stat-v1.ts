/**
 * Byte length and the metadata that both a filesystem stat and a blob object
 * can provide.
 *
 * Filesystem identity (`dev`, `ino`, `mode`, `uid`, `gid`, directory checks)
 * is omitted. A blob is addressed by filePath.
 */
export interface BlobstoreStatV1 {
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
   * Last modification time of the object.
   */
  mtime: Date;
  /**
   * Object size in bytes.
   */
  size: number;
}
