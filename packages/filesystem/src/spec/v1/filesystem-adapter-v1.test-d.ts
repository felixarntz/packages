import type { FilesystemAdapterV1 } from "./filesystem-adapter-v1";

type Assert<T extends true> = T;

const requiredAdapter = {
  addDirectory: () => Promise.resolve(),
  copyFile: () => Promise.resolve(),
  cwd: "/work",
  deleteFile: () => Promise.resolve(),
  listDirectory: () => Promise.resolve([]),
  readFile: () => Promise.resolve(new Uint8Array()),
  removeDirectory: () => Promise.resolve(),
  rename: () => Promise.resolve(),
  stat: () =>
    Promise.resolve({ kind: "file" as const, mtime: new Date(), size: 0 }),
  writeFile: () => Promise.resolve(),
} satisfies FilesystemAdapterV1;

export type FilesystemAdapterCases = [
  Assert<
    undefined extends FilesystemAdapterV1["readFileStream"] ? true : false
  >,
  Assert<
    undefined extends FilesystemAdapterV1["writeFileStream"] ? true : false
  >,
  Assert<typeof requiredAdapter extends FilesystemAdapterV1 ? true : false>,
];
