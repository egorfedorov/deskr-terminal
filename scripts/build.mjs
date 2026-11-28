// Builds ESM + CJS (+ React wrapper), a minified UMD/IIFE bundle for <script> tags, and .d.ts types.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { rmSync, statSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
const common = { bundle: true, target: "es2020", sourcemap: true, legalComments: "none", logLevel: "warning" };
await Promise.all([
  build({ ...common, entryPoints: ["src/index.ts"], format: "esm", outfile: "dist/index.js" }),
  build({ ...common, entryPoints: ["src/index.ts"], format: "cjs", outfile: "dist/index.cjs" }),
  build({ ...common, entryPoints: ["src/react.tsx"], format: "esm", outfile: "dist/react.js", external: ["react", "react/jsx-runtime"], jsx: "automatic" }),
  build({ ...common, entryPoints: ["src/react.tsx"], format: "cjs", outfile: "dist/react.cjs", external: ["react", "react/jsx-runtime"], jsx: "automatic" }),
  build({ ...common, entryPoints: ["src/index.ts"], format: "iife", globalName: "DeskrTerminal", minify: true, outfile: "dist/deskr-terminal.umd.js" }),
]);
execSync("npx tsc -p tsconfig.json --emitDeclarationOnly", { stdio: "inherit" });
for (const f of ["dist/index.js", "dist/deskr-terminal.umd.js", "dist/react.js"]) console.log(`${f}  ${(statSync(f).size / 1024).toFixed(1)} KB`);
