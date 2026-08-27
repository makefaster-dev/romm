#!/usr/bin/env node
// Precompress compressible dist assets into .gz and .br siblings so nginx can
// serve them with gzip_static/brotli_static instead of compressing at runtime.
import { promises as fs } from "node:fs";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

const DIST_DIR = new URL("../dist", import.meta.url).pathname;
const COMPRESSIBLE = new Set([
  ".js",
  ".mjs",
  ".css",
  ".html",
  ".json",
  ".svg",
  ".xml",
  ".txt",
  ".webmanifest",
  ".map",
  ".wasm",
]);
// Below this size compression saves less than a typical network frame.
const MIN_SIZE_BYTES = 1024;

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

let files = 0;
for await (const path of walk(DIST_DIR)) {
  if (!COMPRESSIBLE.has(extname(path))) continue;
  const source = await fs.readFile(path);
  if (source.length < MIN_SIZE_BYTES) continue;
  const [gz, br] = await Promise.all([
    gzipAsync(source, { level: constants.Z_BEST_COMPRESSION }),
    brotliAsync(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    }),
  ]);
  await Promise.all([
    fs.writeFile(`${path}.gz`, gz),
    fs.writeFile(`${path}.br`, br),
  ]);
  files += 1;
}
console.log(`precompress: wrote .gz and .br siblings for ${files} files`);
