import { lstat, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Figmatic, FigmaticEvents } from "@mcastiello/figmatic";
import { createHtmlPlugin, getStyleThemes, getTokenThemes } from "@mcastiello/figmatic-html-plugin";
import { createHtmlStorybookPlugin } from "@mcastiello/figmatic-html-storybook-plugin";
import { Temporal } from "temporal-polyfill";

const output = join(import.meta.dirname, "src", "generated");
const folderName = /^[a-z\d][a-z\d-]*$/;
const moduleName = /^(?:[a-z\d][a-z\d-]*\/)?[a-z\d][a-z\d-]*\.ts$/;
const storyName = /^(?:[a-z\d][a-z\d-]*\/)?[a-z\d][a-z\d-]*\.stories\.js$/;
const deviceName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/;

function artifactNames(files, pattern, extension) {
  return Object.keys(files)
    .filter((name) => name !== "tokens.css")
    .map((name) => {
      if (!name.endsWith(extension) || !pattern.test(name) || name.split("/").some((part) => deviceName.test(part))) {
        throw new Error(`Invalid generated file path: ${JSON.stringify(name)}.`);
      }
      return name;
    });
}

async function statIfPresent(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function ensureDirectory(path) {
  try {
    await mkdir(path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  if (!(await lstat(path)).isDirectory()) throw new Error(`Expected a generated directory at ${path}.`);
}

function isGeneratedSource(name, source) {
  if (name.endsWith(".stories.js")) {
    return (
      source.includes("as $Component } from ") &&
      (source.includes("function renderPlayground(") ||
        source.includes("function createRender(selections, modes, fields)"))
    );
  }
  return (
    source.includes('from "@mcastiello/figmatic-html-plugin/component";') &&
    source.includes("const $tag = getComponentTag($name, $version);") &&
    source.includes('document.createElement("template")')
  );
}

async function cleanStaleFiles(files, directory = output, folder = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const name = `${folder}${entry.name}`;
    if (!folder && entry.isDirectory() && folderName.test(entry.name) && (await statIfPresent(path))?.isDirectory()) {
      await cleanStaleFiles(files, path, `${entry.name}/`);
    } else if (entry.isFile() && !files.has(name) && (moduleName.test(name) || storyName.test(name))) {
      if (!(await statIfPresent(path))?.isFile()) continue;
      const source = await readFile(path, "utf8");
      if (isGeneratedSource(name, source)) await unlink(path);
    }
  }
}

async function writeGeneratedFiles(files) {
  await ensureDirectory(dirname(output));
  await ensureDirectory(output);
  const directories = new Set([output]);
  for (const name of files.keys()) {
    const path = join(output, name);
    const directory = dirname(path);
    if (!directories.has(directory)) {
      await ensureDirectory(directory);
      directories.add(directory);
    }
    const existing = await statIfPresent(path);
    if (existing && (!existing.isFile() || existing.nlink > 1)) {
      throw new Error(`Unsafe generated file destination: ${path}.`);
    }
  }
  for (const [name, content] of files) await writeFile(join(output, name), content, "utf8");
  await cleanStaleFiles(files);
}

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
  const variantSeparator = process.env.FIGMA_VARIANT_SEPARATOR ?? config["figma-variant-separator"] ?? ";";
  const defaultVariant = process.env.FIGMA_DEFAULT_VARIANT ?? config["figma-default-variant"] ?? "Default";
  const tagPrefix = process.env.FIGMA_TAG_PREFIX ?? config["figma-tag-prefix"] ?? "figmatic";
  const tokenThemeCollection = process.env.FIGMA_TOKEN_THEME_COLLECTION ?? config["figma-token-theme-collection"];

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

  const options = { variantSeparator, defaultVariant, tagPrefix, tokenThemeCollection };
  const htmlPlugin = createHtmlPlugin(options);
  const storybookPlugin = createHtmlStorybookPlugin(options);

  // Log messages coming from the library
  const timeZone = Temporal.Now.timeZoneId();
  Figmatic.subscribe(FigmaticEvents.Message, (event) => {
    const time = Temporal.Instant.fromEpochMilliseconds(event.timestamp)
      .toZonedDateTimeISO(timeZone)
      .toPlainDateTime()
      .toString({ smallestUnit: "milliseconds" })
      .replace("T", " ");
    console[event.severity]?.(`[${time}] ${event.message}`);
  });

  await Figmatic.load(file.trim(), token.trim(), filters?.length ? filters : undefined, { geometry: "paths" });
  if (!Figmatic.fileData) throw new Error("Could not load the Figma file. Check the file key and token access.");
  const tokenThemes = getTokenThemes(tokenThemeCollection);

  Figmatic.registerExportPlugin(htmlPlugin, "html");
  Figmatic.registerExportPlugin(storybookPlugin, "storybook");
  const html = await Figmatic.generateExport("html");
  const storybook = await Figmatic.generateExport("storybook");

  const components = artifactNames(html, moduleName, ".ts");
  const stories = artifactNames(storybook, storyName, ".stories.js");
  if (!stories.length) throw new Error("No stories were exported. Check that the selected pages contain components.");
  if (typeof html["tokens.css"] !== "string") throw new Error("The HTML exporter did not produce tokens.css.");

  const files = new Map([
    ["tokens.css", html["tokens.css"]],
    ["themes.json", `${JSON.stringify(tokenThemes, null, 2)}\n`],
    ["style-themes.json", `${JSON.stringify(getStyleThemes(), null, 2)}\n`],
  ]);
  for (const name of components) files.set(name, html[name]);
  for (const name of stories) {
    const component = name.replace(/\.stories\.js$/, ".ts");
    if (!files.has(component)) throw new Error(`The story ${name} has no matching component module.`);
    files.set(name, storybook[name]);
  }

  await writeGeneratedFiles(files);

  console.log(`Exported ${components.length} component modules and ${stories.length} story files to src/generated.`);
}

try {
  await exportFigma();
} catch (error) {
  console.error(error instanceof Error ? error.message : "The Figma export failed.");
  process.exitCode = 1;
}
