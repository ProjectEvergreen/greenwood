import { expect } from "chai";
import { glob, readFile } from "node:fs/promises";

// Join the contents of all matching chunks so tests can search for generated code
// without assuming which chunk contains it or which file glob returns first.
async function readChunks(directory, pattern) {
  const contents = await Array.fromAsync(glob(pattern, { cwd: directory }), (file) =>
    readFile(new URL(file, directory), "utf-8"),
  );

  return contents.join("\n");
}

// Check for the SSR entry point and at least one chunk. Rollup can split lazy
// dependencies into more chunks, so check each filename instead of a fixed count.
async function expectSsrBundle(directory, id) {
  const files = await Array.fromAsync(glob(`${id}.route*.js`, { cwd: directory }));
  const entry = `${id}.route.js`;
  const chunks = files.filter((file) => file !== entry);

  expect(files).to.include(entry);
  expect(chunks).not.to.be.empty;
  for (const chunk of chunks) {
    expect(chunk).to.match(new RegExp(`^${id}\\.route\\.chunk\\.[\\w-]+\\.js$`));
  }
}

// Verify that the build emitted at least one matching chunk and the adapter
// packaged exactly the same filenames, regardless of directory listing order.
async function expectPackagedChunks(source, destination, pattern) {
  const emitted = await Array.fromAsync(glob(pattern, { cwd: source }));
  const packaged = await Array.fromAsync(glob(pattern, { cwd: destination }));

  expect(emitted).not.to.be.empty;
  expect(packaged).to.have.members(emitted);
}

export { readChunks, expectSsrBundle, expectPackagedChunks };
