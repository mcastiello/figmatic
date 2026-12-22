import { realpath, rm } from "node:fs/promises";
import { join, relative } from "node:path";

const outputs = new Map([
  ["storybook", ["dist", "storybook"]],
  ["components", ["dist", "components"]],
  ["generated", ["src", "generated"]],
]);

const output = outputs.get(process.argv[2]);
if (!output) throw new Error("Choose the storybook, components, or generated output to clean.");

const target = join(await realpath(import.meta.dirname), ...output);
try {
  if (relative(target, await realpath(target))) {
    throw new Error(`The example output must be located at ${target}.`);
  }
  await rm(target, { recursive: true, force: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
