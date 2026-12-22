import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import { StoryCode, type ParsedStory, type Playground, type PlaygroundControls, type StoryVariant } from "../types";
import { capitalizeWord, formatStoryTitle, storyNameWords, uniqueName } from "../utils";
import { PlaygroundParser } from "./playground-parser";

type StoryLocation = { name: string; title: string; importPath: string };

/**
 * Prepare the JavaScript sections for a Storybook component module.
 */
export class StorybookModuleParser {
  /**
   * Resolve the story's module, component graph, and authored variants into code sections.
   *
   * @param {HtmlComponentDescription} description Component structure shared with the HTML exporter.
   * @returns {ParsedStory} Named story module and its code sections.
   */
  parse(description: HtmlComponentDescription): ParsedStory {
    const { name, title, importPath } = this.#location(description);
    const background = this.#backgroundCode(description.background, description.backgroundModes);
    const hasBackground = background.length > 0;
    const variants = description.variants.length
      ? description.variants
      : [{ name: "Default", selections: {}, texts: [] }];
    const playground = this.#playground(description, variants);
    const controls = new PlaygroundParser(playground).parse(variants, description.pseudoClasses);
    return {
      name,
      styles: { name, rules: {} },
      markup: { tag: "" },
      code: {
        [StoryCode.Imports]: this.#imports(description.className, importPath),
        [StoryCode.Metadata]: this.#metadata(description.tagName, title, hasBackground),
        [StoryCode.Context]: this.#context(playground, controls, variants, description.visualCss),
        [StoryCode.Background]: background,
        [StoryCode.Playground]: this.#playgroundStory(controls.argTypes, hasBackground),
        [StoryCode.Visuals]: this.#visualStories(variants, hasBackground),
      },
    };
  }

  /**
   * Resolve the story title and its path beside the exported component.
   *
   * @param {HtmlComponentDescription} description Generated component's location and display name.
   * @returns {StoryLocation} Generated story filename, title, and import path.
   */
  #location(description: HtmlComponentDescription): StoryLocation {
    const componentPath = description.module.replaceAll("\\", "/");
    const directory = componentPath.slice(0, componentPath.lastIndexOf("/") + 1);
    const componentName = componentPath.slice(directory.length).replace(/\.[^.]+$/, "") || "component";
    const page = description.pageName ?? directory.slice(0, -1);
    const componentTitle = formatStoryTitle(description.displayName ?? description.name);
    return {
      name: `${directory}${componentName}.stories.js`,
      title: [page, componentTitle].filter(Boolean).join("/"),
      importPath: `./${componentName}.js`,
    };
  }

  /**
   * Get the graph for the controls, with a fallback for descriptions with only root variants.
   *
   * @param {HtmlComponentDescription} description Generated component description.
   * @param {readonly StoryVariant[]} variants Variants to render.
   * @returns {Playground} Component graph consumed by generated controls.
   */
  #playground(description: HtmlComponentDescription, variants: readonly StoryVariant[]): Playground {
    return (
      description.playground ?? {
        root: description.tagName,
        components: {
          [description.tagName]: {
            defaults: variants[0].selections,
            variantAttributes: description.variantAttributes,
            choices: variants[0].selections,
            variants: variants.map(({ selections, texts }) => ({
              selections,
              texts: texts.filter(({ instances }) => !instances?.length),
              instances: [],
            })),
          },
        },
      }
    );
  }

  /**
   * Write the dependencies of the CSF module.
   *
   * @param {string} className Exported component class name.
   * @param {string} importPath Relative path to the component module.
   * @returns {string[]} Import declarations.
   */
  #imports(className: string, importPath: string): string[] {
    return [
      'import { formatVariantAttributeValue as $formatVariantAttributeValue, matchVariantIndex as $matchVariantIndex } from "@mcastiello/figmatic-html-plugin/component";',
      'import { useArgs as $useArgs, useRef as $useRef } from "storybook/preview-api";',
      /* language=JavaScript */ `import { ${className} as $Component } from ${JSON.stringify(importPath)};`,
    ];
  }

  /**
   * Write the story's identity, grouping, and canvas layout.
   *
   * @param {string} tagName Component tag used as the CSF ID.
   * @param {string} title Storybook title including the Figma page.
   * @param {boolean} hasBackground Whether the story provides its own fullscreen background.
   * @returns {string[]} Default CSF metadata export.
   */
  #metadata(tagName: string, title: string, hasBackground: boolean): string[] {
    const layout = hasBackground ? ', parameters: { layout: "fullscreen" }' : "";
    return [
      /* language=JavaScript */ `export default { id: ${JSON.stringify(tagName)}, title: ${JSON.stringify(title)}, component: $Component.TAG${layout} };`,
    ];
  }

  /**
   * Write the lookup tables, initial controls, and authored snapshots used by the runtime.
   *
   * @param {Playground} playground Component graph.
   * @param {PlaygroundControls} controls Parsed controls and initial values.
   * @param {readonly StoryVariant[]} variants Authored variant snapshots.
   * @param {string | undefined} visualCss Styles for fixed Visuals states.
   * @returns {string[]} JavaScript declarations used by the render functions.
   */
  #context(
    playground: Playground,
    controls: PlaygroundControls,
    variants: readonly StoryVariant[],
    visualCss: string | undefined,
  ): string[] {
    const css = visualCss?.trim().replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
    const snapshots = variants.map(({ selections, modes, visual, texts, fillSize, size }) => ({
      selections,
      modes,
      visual,
      fillSize,
      size,
      texts: texts.map(({ attribute, id, instances, runs, target, value }) => ({
        attribute,
        instances,
        value,
        ...(runs?.length ? { id, runs } : {}),
        ...(target !== "text" ? { target } : {}),
      })),
    }));
    return [
      /* language=JavaScript */ `const $playground = ${JSON.stringify(playground)};`,
      /* language=JavaScript */ `const $groups = ${JSON.stringify(controls.groups)};`,
      /* language=JavaScript */ `const $defaults = ${JSON.stringify(controls.args)};`,
      /* language=JavaScript */ `const $authored = ${JSON.stringify(snapshots)};`,
      css
        ? /* language=JavaScript */ `const $visualCss = /* language=CSS */ \`\n${css}\n\`.trim();`
        : 'const $visualCss = "";',
    ];
  }

  /**
   * Write canvas CSS declarations and authored variable modes when a background is available.
   *
   * @param {Readonly<Record<string, string>>} [background] Background CSS properties.
   * @param {string} [modes] Authored variable modes for the canvas.
   * @returns {string[]} Canvas metadata or an empty section.
   */
  #backgroundCode(background?: Readonly<Record<string, string>>, modes?: string): string[] {
    if (!background || !Object.keys(background).length) return [];
    return [
      /* language=JavaScript */ `const $background = ${JSON.stringify(background, null, 2)};`,
      /* language=JavaScript */ `const $backgroundModes = ${JSON.stringify(modes ?? null)};`,
    ];
  }

  /**
   * Write the interactive story for editing root and child arguments.
   *
   * @param {PlaygroundControls["argTypes"]} argTypes Storybook control declarations.
   * @param {boolean} hasBackground Whether to wrap the story in its Figma background.
   * @returns {string[]} Playground CSF export.
   */
  #playgroundStory(argTypes: PlaygroundControls["argTypes"], hasBackground: boolean): string[] {
    const formattedArgTypes = JSON.stringify(argTypes, null, 2).replaceAll("\n", "\n  ");
    return [
      "export const Playground = {",
      '  name: "Playground",',
      "  args: $defaults,",
      `  argTypes: ${formattedArgTypes},`,
      "  parameters: { chromatic: { disableSnapshot: true } },",
      `  render: ${hasBackground ? "withBackground(renderPlayground)" : "renderPlayground"},`,
      "};",
    ];
  }

  /**
   * Write one visual story export for each authored variant or pseudo state.
   *
   * @param {readonly StoryVariant[]} variants Authored variants and pseudo states.
   * @param {boolean} hasBackground Whether to wrap each visual in its Figma background.
   * @returns {string[]} Visuals CSF exports with controls and actions disabled.
   */
  #visualStories(variants: readonly StoryVariant[], hasBackground: boolean): string[] {
    const names = new Set<string>();
    return variants.flatMap(({ name }, index) => {
      const label = name || "Default";
      const exportName = uniqueName("Visual" + storyNameWords(label).map(capitalizeWord).join(""), names);
      const render = `renderVisual(${index})`;
      return [
        `export const ${exportName} = {`,
        `  name: ${JSON.stringify(`Visuals/${label}`)},`,
        '  tags: ["figmatic-visual"],',
        "  parameters: { controls: { disable: true }, actions: { disable: true } },",
        `  render: ${hasBackground ? `withBackground(${render})` : render},`,
        "};",
        "",
      ];
    });
  }
}

/**
 * Prepare Storybook source sections directly from a component description.
 *
 * @param {HtmlComponentDescription} description Component structure shared with the HTML exporter.
 * @returns {ParsedStory} Named story module and its code sections.
 */
export function prepareStorybook(description: HtmlComponentDescription): ParsedStory {
  return new StorybookModuleParser().parse(description);
}
