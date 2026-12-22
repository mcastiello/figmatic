import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { parse } from "node:path";
import { defineConfig } from "rolldown";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const entries = Array.isArray(manifest.source) ? manifest.source : [manifest.source];
const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });
const bundleOutput = { codeSplitting: false, minify: true, sourcemap: false };

export default defineConfig(
  entries.map((input) => {
    const file = "dist/" + parse(input).name;
    return {
      input,
      platform: "neutral",
      tsconfig: "tsconfig.build.json",
      transform: { target: "es2022" },
      external: (id) => isBuiltin(id) || dependencies.some((name) => id === name || id.startsWith(name + "/")),
      output: [
        { ...bundleOutput, file: file + ".modern.mjs", format: "es" },
        { ...bundleOutput, file: file + ".cjs", format: "cjs", exports: "named" },
      ],
    };
  }),
);
