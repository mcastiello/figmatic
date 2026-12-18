import type { ExportedElement } from "@mcastiello/figmatic";
import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";

const renderer = `function findChildInstance(scope, id) {
  for (const candidate of scope.querySelectorAll("[data-figma-instance-id]")) {
    const owner = candidate.parentElement?.closest("[data-figma-instance-id]");
    if ((!owner || owner === scope) && candidate.getAttribute("data-figma-instance-id") === id) return candidate;
  }
}

function findInstance(component, instances) {
  let scope = component;
  for (const id of instances) {
    scope = findChildInstance(scope, id);
    if (!scope) return;
  }
  return scope;
}

function createRender(selections, modes, fields) {
  return (args) => {
    const component = document.createElement($Component.TAG);
    component.setAttribute("data-figma-variants", JSON.stringify(selections));
    if (modes) component.setAttribute("data-figma-modes", modes);

    const nested = [];
    for (const { arg, attribute, instances } of fields) {
      const value = args[arg];
      if (typeof value !== "string") continue;
      if (instances?.length) {
        nested.push({ attribute, instances, value });
      } else {
        component.setAttribute(attribute, value);
      }
    }

    if (nested.length) {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        for (const { attribute, instances, value } of nested) {
          findInstance(component, instances)?.setAttribute(attribute, value);
        }
      });
      observer.observe(component, { childList: true });
    }

    return component;
  };
}`;

function words(value: string): string[] {
  const normalized = value.normalize("NFKD").replace(/\p{M}/gu, "");
  return normalized.match(/[a-z\d]+/gi) ?? [];
}

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function uniqueName(base: string, names: Set<string>): string {
  let name = base;
  for (let suffix = 2; names.has(name); suffix++) name = `${base}${suffix}`;
  names.add(name);
  return name;
}

function storyName(label: string, names: Set<string>): string {
  const name = words(label).map(titleCase).join("") || "Default";
  return uniqueName(/^\d/.test(name) ? `Variant${name}` : name, names);
}

function argName(label: string, names: Set<string>): string {
  const [first, ...rest] = words(label);
  const name = first ? first.toLowerCase() + rest.map(titleCase).join("") : "text";
  return uniqueName(/^\d/.test(name) ? `text${name}` : name, names);
}

function formatValue(value: unknown): string {
  return JSON.stringify(value, null, 2).replaceAll("\n", "\n  ");
}

export function generateStories(component: HtmlComponentDescription): ExportedElement {
  const fileName = component.module.replaceAll("\\", "/").split("/").at(-1);
  const moduleName = fileName?.replace(/\.[^.]+$/, "") || "component";
  const storyNames = new Set<string>();
  const variants: HtmlComponentDescription["variants"] = component.variants.length
    ? component.variants
    : [{ name: "Default", selections: {}, texts: [] }];
  const stories = variants.map(({ name, selections, modes, texts }) => {
    const argNames = new Set<string>();
    const controls = texts.map(({ attribute, label, value, instances }) => ({
      arg: argName(label, argNames),
      attribute,
      label,
      value,
      instances,
    }));
    const args = Object.fromEntries(controls.map(({ arg, value }) => [arg, value]));
    const argTypes = Object.fromEntries(controls.map(({ arg, label }) => [arg, { name: label, control: "text" }]));
    const fields = controls.map(({ arg, attribute, instances }) => ({ arg, attribute, instances }));
    const label = name || "Default";

    return [
      `export const ${storyName(label, storyNames)} = {`,
      `  name: ${JSON.stringify(label)},`,
      `  args: ${formatValue(args)},`,
      `  argTypes: ${formatValue(argTypes)},`,
      `  render: createRender(${formatValue(selections)}, ${JSON.stringify(modes ?? null)}, ${formatValue(fields)}),`,
      "};",
    ].join("\n");
  });

  return {
    name: `${moduleName}.stories.js`,
    content: [
      `import { ${component.className} as $Component } from ${JSON.stringify(`./${moduleName}.js`)};`,
      "",
      `export default { id: ${JSON.stringify(`figmatic-${moduleName}`)}, title: ${JSON.stringify(component.name)}, component: $Component.TAG };`,
      "",
      renderer,
      "",
      ...stories.flatMap((story) => [story, ""]),
    ].join("\n"),
  };
}
