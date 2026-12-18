import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Figmatic } from "@mcastiello/figmatic";
import { HtmlPlugin } from "@mcastiello/figmatic-html-plugin";
import { HtmlStorybookPlugin } from "@mcastiello/figmatic-html-storybook-plugin";

const output = join(import.meta.dirname, "src", "generated");
const moduleName = /^[a-z\d][a-z\d-]*\.ts$/;
const storyName = /^[a-z\d][a-z\d-]*\.stories\.js$/;

async function readDebugConfig(path) {
  try {
    const config = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
    if (config && typeof config === "object" && !Array.isArray(config)) return config;
  } catch {
    // JSON parser errors can include the contents of the credential file.
  }
  throw new Error("Could not read the debug JSON configuration.");
}

async function exportFigma() {
  const config = process.argv[2] ? await readDebugConfig(process.argv[2]) : {};
  const file = process.env.FIGMA_FILE ?? config["figma-file"];
  const token = process.env.FIGMA_TOKEN ?? config["figma-token"];
  const pages = process.env.FIGMA_PAGES ?? config["figma-pages"];

  if (typeof file !== "string" || !file.trim() || typeof token !== "string" || !token.trim()) {
    throw new Error("Set FIGMA_FILE and FIGMA_TOKEN in .env.local or provide a debug JSON file.");
  }
  if (pages !== undefined && typeof pages !== "string") {
    throw new Error("Use a comma-separated string for FIGMA_PAGES or figma-pages.");
  }
  const filters = pages
    ?.split(",")
    .map((page) => page.trim())
    .filter(Boolean);

  await Figmatic.load(file.trim(), token.trim(), filters?.length ? filters : undefined, { geometry: "paths" });
  if (!Figmatic.fileData) throw new Error("Could not load the Figma file. Check the file key and token access.");

  Figmatic.registerExportPlugin(HtmlPlugin, "html");
  Figmatic.registerExportPlugin(HtmlStorybookPlugin, "storybook");
  const html = await Figmatic.generateExport("html");
  const storybook = await Figmatic.generateExport("storybook");

  const components = Object.keys(html).filter((name) => moduleName.test(name));
  const stories = Object.keys(storybook).filter((name) => storyName.test(name));
  if (!stories.length) throw new Error("No stories were exported. Check that the selected pages contain components.");
  if (typeof html["tokens.css"] !== "string") throw new Error("The HTML exporter did not produce tokens.css.");

  const files = new Map([["tokens.css", html["tokens.css"]]]);
  for (const name of components) files.set(name, html[name]);
  for (const name of stories) {
    const component = name.replace(/\.stories\.js$/, ".ts");
    if (!files.has(component)) throw new Error(`The story ${name} has no matching component module.`);
    files.set(name, storybook[name]);
  }

  await mkdir(output, { recursive: true });
  for (const [name, content] of files) {
    await writeFile(join(output, name), content, "utf8");
  }
  for (const entry of await readdir(output, { withFileTypes: true })) {
    if (entry.isFile() && !files.has(entry.name) && (moduleName.test(entry.name) || storyName.test(entry.name))) {
      await unlink(join(output, entry.name));
    }
  }

  console.log(`Exported ${components.length} component modules and ${stories.length} story files to src/generated.`);
}

try {
  await exportFigma();
} catch (error) {
  console.error(error instanceof Error ? error.message : "The Figma export failed.");
  process.exitCode = 1;
}
