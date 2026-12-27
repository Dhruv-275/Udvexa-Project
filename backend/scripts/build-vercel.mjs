import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));

// Inline sanitize-html (which requires ESM-only htmlparser2@12 from CJS) so Vercel never hits ERR_REQUIRE_ESM.
const INLINE_PACKAGES = new Set(['sanitize-html']);
const external = Object.keys(pkg.dependencies ?? {}).filter((dep) => !INLINE_PACKAGES.has(dep));

await build({
  entryPoints: [join(rootDir, 'src', 'vercel.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  external,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  outfile: join(rootDir, 'dist', 'vercel.mjs'),
});
