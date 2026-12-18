import {
  Figmatic,
  isTypedNode,
  NodesCollection,
  NodeType,
  type ExportedElement,
  type FigmaComponent,
  type FigmaNode,
  type InstanceNode,
  type ParsedNode,
} from "@mcastiello/figmatic";
import type { FigmaticTextBinding } from "../component";
import { matchVariantIndex } from "../variant-selection";
import { staticTemplate, type TextControl } from "./static-template";
import { templateLiteral } from "./source-template";
import { buildTemplate } from "./template";
import { tokenModes } from "./tokens";
import { planVariants } from "./variant-plan";
import { parseVariantLabel, parseVariantValue } from "./variant-values";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
export const defaultPackageJsonImport = "../../package.json";

function words(name: string): string[] {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z\d]+/gi) ?? []
  );
}

function identifier(name: string): string {
  const result = words(name)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  return /^\d/.test(result) ? `_${result}` : result || "Unnamed";
}

function uniqueNames(labels: Iterable<string>): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const label of labels) {
    const base = identifier(label);
    let name = base;
    for (let suffix = 2; used.has(name); suffix++) name = `${base}${suffix}`;
    used.add(name);
    names.set(label, name);
  }
  return names;
}

function nodeSuffix(id: string): string {
  return Array.from(id, (character) => character.codePointAt(0)?.toString(16)).join("-");
}

export function variantValues(name: string): Map<string, string[]> {
  return parseVariantLabel(name).values;
}

export type ComponentTarget = {
  id: string;
  stem: string;
  tag: string;
  className: string;
  isSet: boolean;
};

type ComponentSource = {
  definition: Pick<FigmaComponent["definition"], "nodeId" | "name" | "description" | "variants">;
  variantNodes: FigmaNode[];
};
type ParsedNodeLookup = (id: string) => ParsedNode | undefined;
type EditableText = {
  id: string;
  attribute: string;
  label: string;
  value: string;
  target: "text" | "placeholder" | "value";
  instances?: string[];
};

export type HtmlComponentDescription = {
  name: string;
  module: string;
  className: string;
  tagName: string;
  variants: {
    name: string;
    selections: Record<string, string[]>;
    texts: EditableText[];
    modes?: string;
  }[];
};

export class ComponentRegistry {
  readonly #file = Figmatic.fileData;
  readonly #targets = new Map<string, ComponentTarget>();
  readonly #owners = new Map<string, string>();
  readonly #members = new Map<string, string[]>();
  readonly #prepared = new Map<string, ReturnType<typeof prepareComponent>>();
  readonly #references = new Map<string, Set<string>>();

  constructor() {
    const file = this.#file;
    if (!file) return;

    const entries = [
      ...Object.entries(file.components ?? {}).flatMap(([id, component]) => {
        if (component.componentSetId) {
          this.#owners.set(id, component.componentSetId);
          const members = this.#members.get(component.componentSetId) ?? [];
          members.push(id);
          this.#members.set(component.componentSetId, members);
          return [];
        }
        return [{ id, name: component.name, isSet: false }];
      }),
      ...Object.entries(file.componentSets ?? {}).map(([id, set]) => ({ id, name: set.name, isSet: true })),
    ];
    const stems = new Set<string>();
    for (const { id, name, isSet } of entries) {
      let stem = words(name).join("-").toLowerCase() || "component";
      if (stems.has(stem)) {
        stem += `-${nodeSuffix(id)}`;
        while (stems.has(stem)) stem += "-component";
      }
      stems.add(stem);
      this.#targets.set(id, this.target(id, name, stem, isSet));
    }
  }

  tag(stem: string): string {
    return `figmatic-${stem}`;
  }

  target(id: string, name: string, stem: string, isSet: boolean): ComponentTarget {
    return { id, stem, tag: this.tag(stem), className: `${identifier(name)}Element`, isSet };
  }

  owner(id: string): string {
    return this.#owners.get(id) ?? id;
  }

  get(id: string): ComponentTarget | undefined {
    return this.#targets.get(id);
  }

  source(id: string): ComponentSource | undefined {
    const target = this.get(id);
    const metadata = target?.isSet ? this.#file?.componentSets?.[id] : this.#file?.components?.[id];
    if (!metadata || !target) return;
    const variants = (this.#members.get(id) ?? []).flatMap((nodeId) => {
      const variant = this.#file?.components?.[nodeId];
      return variant ? [{ nodeId, name: variant.name, description: variant.description }] : [];
    });
    const ids = variants.length ? variants.map(({ nodeId }) => nodeId) : [id];
    return {
      definition: { nodeId: id, name: metadata.name, description: metadata.description, variants },
      variantNodes: ids.map((nodeId) => NodesCollection.get(nodeId)).filter((node) => node !== undefined),
    };
  }

  #dependencies(id: string): Set<string> {
    const cached = this.#references.get(id);
    if (cached) return cached;

    const references = new Set<string>();
    const visit = (node: FigmaNode): void => {
      if (isTypedNode(node, NodeType.Instance)) {
        const target = node.definition.componentId;
        if (target) references.add(this.owner(target));
        return;
      }
      node.children.forEach(visit);
    };
    this.source(id)?.variantNodes.forEach(visit);
    this.#references.set(id, references);
    return references;
  }

  canInterpolate(parent: ComponentTarget, child: ComponentTarget): boolean {
    // A circular import can leave the child's class uninitialized when this template is evaluated.
    const pending = new Set([child.id]);
    for (const id of pending) {
      if (id === parent.id) return false;
      for (const dependency of this.#dependencies(id)) pending.add(dependency);
    }
    return true;
  }

  prepare(component: ComponentSource, getParsedNode: ParsedNodeLookup): ReturnType<typeof prepareComponent> {
    const id = component.definition.nodeId;
    const cached = this.#prepared.get(id);
    if (cached) return cached;
    const prepared = prepareComponent(component, this, getParsedNode);
    this.#prepared.set(id, prepared);
    return prepared;
  }
}

function describeInstance(node: InstanceNode, registry: ComponentRegistry) {
  const id = node.definition.componentId ?? node.id;
  const ownerId = registry.owner(id);
  const target = registry.get(ownerId);
  const selections = new Map<string, string[]>();
  if (target?.isSet) {
    const name = node.component?.name ?? Figmatic.fileData?.components?.[id]?.name ?? "";
    for (const [type, value] of variantValues(name)) selections.set(type, value);
    for (const [type, property] of Object.entries(node.definition.componentProperties ?? {})) {
      if (property.type !== "VARIANT" || typeof property.value !== "string") continue;
      const { values } = parseVariantValue(property.value);
      if (values.length) selections.set(type, values);
      else selections.delete(type);
    }
  }
  const tag = target?.tag ?? registry.tag(`external-${nodeSuffix(id)}`);
  return { target, tag, selections, ownerId };
}

function enumeration(name: string, values: Map<string, string>): string {
  return [
    `export enum ${name} {`,
    ...Array.from(values, ([label, member]) => `  ${member} = ${JSON.stringify(label)},`),
    "}",
  ].join("\n");
}

function prepareComponent(definition: ComponentSource, registry: ComponentRegistry, getParsedNode: ParsedNodeLookup) {
  const { nodeId, name, description, variants } = definition.definition;
  const target =
    registry.get(nodeId) ?? registry.target(nodeId, name, `component-${nodeSuffix(nodeId)}`, variants.length > 0);
  const dimensions = new Map<string, Set<string>>();
  const defaults = new Map<string, readonly string[]>();
  const children = new Map<string, Set<ComponentTarget | undefined>>();
  const instanceTags = new Set<string>();
  const set = NodesCollection.get(nodeId);
  const mentionsInput = (description?: string) => /\binput\b/i.test(description ?? "");
  const inputComponent = mentionsInput(description);
  const inputVariants = new Set(
    variants.filter((variant) => mentionsInput(variant.description)).map(({ nodeId }) => nodeId),
  );
  if (isTypedNode(set, NodeType.ComponentSet)) {
    for (const [type, property] of Object.entries(set.definition.componentPropertyDefinitions ?? {})) {
      if (property.type !== "VARIANT") continue;
      const values = new Set((property.variantOptions ?? []).flatMap((option) => parseVariantValue(option).values));
      if (typeof property.defaultValue === "string") {
        const selected = parseVariantValue(property.defaultValue).values;
        if (selected.length) {
          for (const value of selected) values.add(value);
          defaults.set(type, selected);
        }
      }
      if (values.size) dimensions.set(type, values);
    }
  }

  const instanceMarkup = (node: InstanceNode) => {
    const name = node.name || node.id;
    const instance = describeInstance(node, registry);
    instanceTags.add(instance.tag);
    const references = children.get(name) ?? new Set();
    references.add(instance.target);
    children.set(name, references);
    const selections = Object.fromEntries(instance.selections);
    const attributes: Record<string, string> = { "data-figma-instance": name };
    if (instance.selections.size) attributes["data-figma-variants"] = JSON.stringify(selections);
    const modes = tokenModes(node.definition.explicitVariableModes);
    if (modes) attributes["data-figma-modes"] = modes;
    return { tag: instance.tag, attributes };
  };

  const templates = definition.variantNodes.map((node) => {
    const { values, pseudoClasses } = parseVariantLabel(target.isSet ? (node.name ?? "") : "");
    for (const [type, selected] of values) {
      const options = dimensions.get(type) ?? new Set();
      for (const value of selected) options.add(value);
      dimensions.set(type, options);
    }
    const input = inputComponent || inputVariants.has(node.id);
    return { node, values, pseudoClasses, element: buildTemplate(node, getParsedNode, instanceMarkup, { input }) };
  });
  const plan = planVariants(templates);
  for (const option of plan.options) {
    for (const [type, selected] of Object.entries(option ?? {})) {
      if (!defaults.has(type)) defaults.set(type, selected);
    }
  }
  const template = staticTemplate(
    target.tag,
    templates.map(({ element }) => element),
    plan.selectors,
  );
  return { target, templates, template, plan, dimensions, defaults, children, instanceTags };
}

function declaredModes(node: FigmaNode): string | undefined {
  const modes = new Map<string, string>();
  for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
    for (const [collection, mode] of Object.entries(ancestor.definition.explicitVariableModes ?? {})) {
      if (!modes.has(collection)) modes.set(collection, mode);
    }
  }
  return tokenModes(Object.fromEntries(modes));
}

function instanceOverrides(instance?: InstanceNode): Map<string, FigmaNode> {
  const overrides = new Map<string, FigmaNode>();
  const visit = (node: FigmaNode): void => {
    const sourceId = node.id.split(";").at(-1) ?? node.id;
    overrides.set(sourceId, node);
    node.children.forEach(visit);
  };
  instance?.overrides?.forEach(visit);
  return overrides;
}

function nestedTextValue(
  nodeId: string | undefined,
  fallback: string,
  instance: InstanceNode | undefined,
  overrides: Map<string, FigmaNode>,
): string {
  if (!nodeId || !instance) return fallback;
  const layer = NodesCollection.get(nodeId);
  const propertyRef = layer?.definition.componentPropertyReferences?.characters;
  const property = propertyRef ? instance.definition.componentProperties?.[propertyRef] : undefined;
  if (property?.type === "TEXT" && typeof property.value === "string") return property.value;
  const override = overrides.get(nodeId);
  return isTypedNode(override, NodeType.Text) ? override.content : fallback;
}

export function describeComponent(
  source: ComponentSource,
  registry: ComponentRegistry,
  getParsedNode: ParsedNodeLookup,
): HtmlComponentDescription {
  const component = registry.prepare(source, getParsedNode);
  type Prepared = typeof component;

  const collectTexts = (
    prepared: Prepared,
    variant: number,
    instances: string[],
    names: string[],
    visited: Set<string>,
    occurrence?: InstanceNode,
  ): EditableText[] => {
    const key = `${prepared.target.tag}:${variant}`;
    if (visited.has(key)) return [];
    const seen = new Set(visited).add(key);
    const overrides = instanceOverrides(occurrence);
    const texts = (prepared.template.texts[variant] ?? []).map(({ id, attribute, label, value, target, nodeId }) => ({
      id,
      attribute,
      label: [...names, label].join(" / "),
      value: nestedTextValue(nodeId, value, occurrence, overrides),
      target,
      ...(instances.length ? { instances } : {}),
    }));

    for (const { id, nodeId, name } of prepared.template.instances[variant] ?? []) {
      const instance = NodesCollection.get(nodeId);
      if (!isTypedNode(instance, NodeType.Instance)) continue;
      const { ownerId, selections } = describeInstance(instance, registry);
      const child = registry.source(ownerId);
      if (!child) continue;

      const nested = registry.prepare(child, getParsedNode);
      const selected = new Map([...nested.defaults, ...selections]);
      const index = matchVariantIndex(nested.plan.options, selected);
      const override = overrides.get(nodeId);
      texts.push(
        ...collectTexts(
          nested,
          index,
          [...instances, id],
          [...names, name],
          seen,
          isTypedNode(override, NodeType.Instance) ? override : instance,
        ),
      );
    }
    return texts;
  };

  const variants = component.templates.map(({ node, values }, index) => {
    const modes = declaredModes(node);
    const selections = component.plan.options[component.plan.storyBaselines[index]] ?? Object.fromEntries(values);
    return {
      name: component.target.isSet && node.name ? node.name : "Default",
      selections: Object.fromEntries(Object.entries(selections).map(([type, values]) => [type, [...values]])),
      texts: collectTexts(component, index, [], [], new Set()),
      ...(modes ? { modes } : {}),
    };
  });
  return {
    name: source.definition.name,
    module: `${component.target.stem}.ts`,
    className: component.target.className,
    tagName: component.target.tag,
    variants,
  };
}

function textBindings(variants: readonly TextControl[][]) {
  type Field = {
    property: string;
    targets: Map<string, FigmaticTextBinding["targets"][number]>;
    defaults: Record<number, string>;
  };
  const fields = new Map<string, Field>();
  for (const [variant, texts] of variants.entries()) {
    for (const { id, attribute, property, target, value } of texts) {
      const field: Field = fields.get(attribute) ?? { property, targets: new Map(), defaults: {} };
      field.targets.set(id, { id, target, value });
      field.defaults[variant] = value;
      fields.set(attribute, field);
    }
  }
  return Array.from(fields, ([attribute, { property, targets, defaults }]) => ({
    property,
    binding: { attribute, targets: Array.from(targets.values()), defaults },
  }));
}

export function generateComponent(
  definition: FigmaComponent,
  registry: ComponentRegistry,
  getParsedNode: ParsedNodeLookup,
  packageJsonImport = defaultPackageJsonImport,
): ExportedElement {
  const { target, template, plan, dimensions, defaults, children, instanceTags } = registry.prepare(
    definition,
    getParsedNode,
  );
  const { html, css } = template;
  const prefix = identifier(definition.definition.name);
  const variantType = `${prefix}VariantType`;
  const variantMap = `${prefix}Variants`;
  const childMap = `${prefix}ChildInstances`;
  const templateName = `${prefix}Template`;
  const stylesName = `${prefix}Styles`;
  const typeNames = uniqueNames(dimensions.keys());
  const valueNames = new Map(Array.from(dimensions, ([type, values]) => [type, uniqueNames(values)]));
  const typeEnums = Array.from(typeNames, ([type, member]) =>
    enumeration(`${prefix}${member}Value`, valueNames.get(type)!),
  );
  const selection = (type: string, value: string) => {
    const member = typeNames.get(type);
    return `${prefix}${member}Value.${valueNames.get(type)?.get(value)}`;
  };

  const imports = new Map<ComponentTarget, string>();
  const childType = (child: ComponentTarget | undefined): string => {
    if (!child) return "HTMLElement";
    if (child === target) return target.className;
    const alias = imports.get(child) ?? `ChildElement${imports.size + 1}`;
    imports.set(child, alias);
    return alias;
  };
  const childEntries = Array.from(children, ([name, references]) => {
    const types = Array.from(references, childType);
    return `  ${JSON.stringify(name)}: ${types.join(" | ")};`;
  });
  const variantEntries = plan.options.map((values) => {
    if (!values) return "  undefined,";
    const properties = Object.entries(values).map(
      ([type, selected]) =>
        `[${variantType}.${typeNames.get(type)}]: [${selected.map((value) => selection(type, value)).join(", ")}]`,
    );
    return `  { ${properties.join(", ")} },`;
  });
  const defaultEntries = Array.from(defaults, ([type, selected]) => {
    return `      [${variantType}.${typeNames.get(type)}]: [${selected.map((value) => selection(type, value)).join(", ")}],`;
  });
  const tagAliases = new Map([[target.tag, "$tag"]]);
  const childImports = Array.from(imports, ([child, alias]) => {
    const binding = `{ ${child.className} as ${alias} } from "./${child.stem}.js";`;
    if (registry.canInterpolate(target, child)) {
      tagAliases.set(child.tag, alias);
      return [`import ${binding}`];
    }
    return [`import "./${child.stem}.js";`, `import type ${binding}`];
  }).flat();
  const localTags = Array.from(instanceTags).flatMap((tag, index) => {
    if (tagAliases.has(tag)) return [];
    const alias = `$instanceTag${index}`;
    tagAliases.set(tag, alias);
    return [`const ${alias} = getComponentTag(${JSON.stringify(tag)}, $version);`];
  });
  const stylesSource = templateLiteral(css).replace(`@scope (${target.tag})`, "@scope (${$tag})");
  const fields = textBindings(template.texts);

  return {
    name: `${target.stem}.ts`,
    content: [
      `import { FigmaticComponent, getComponentTag } from "${runtimeImport}";`,
      `import $manifest from ${JSON.stringify(packageJsonImport)} with { type: "json" };`,
      ...childImports,
      "",
      enumeration(variantType, typeNames),
      ...typeEnums,
      enumeration(`${prefix}ChildName`, uniqueNames(children.keys())),
      "",
      `export type ${variantMap} = {`,
      ...Array.from(typeNames, ([type, member]) => `  ${JSON.stringify(type)}: ${prefix}${member}Value;`),
      "};",
      `export type ${childMap} = {`,
      ...childEntries,
      "};",
      "",
      `const $name = ${JSON.stringify(target.tag)};`,
      'const $version = ($manifest as { version?: string }).version?.trim() || "1";',
      "const $tag = getComponentTag($name, $version);",
      ...localTags,
      "",
      `export const ${templateName}: HTMLTemplateElement = document.createElement("template");`,
      `${templateName}.innerHTML = /* language=HTML */ ${templateLiteral(html, tagAliases)};`,
      `export const ${stylesName} = /* language=CSS */ ${stylesSource};`,
      "",
      "const variantOptions = [",
      ...variantEntries,
      "] as const;",
      ...(plan.selectors ? [`const variantSelectors = ${JSON.stringify(plan.selectors)} as const;`] : []),
      "",
      `export class ${target.className} extends FigmaticComponent<${variantMap}, ${childMap}> {`,
      "  static readonly NAME = $name;",
      "  static readonly VERSION = $version;",
      "  static readonly TAG = $tag;",
      "  static readonly tagName = this.TAG;",
      ...(fields.length
        ? [
            "  static override readonly textBindings = [",
            ...fields.map(({ binding }) => `    ${JSON.stringify(binding)},`),
            "  ] as const;",
          ]
        : []),
      "",
      "  static toString(): string {",
      "    return this.TAG;",
      "  }",
      "",
      "  constructor() {",
      "    super({",
      ...defaultEntries,
      "    });",
      "  }",
      ...fields.flatMap(({ property, binding: { attribute } }) => [
        "",
        `  get ${property}(): string | undefined {`,
        `    return this.getTextValue(${JSON.stringify(attribute)});`,
        "  }",
        "",
        `  set ${property}(value: string | null | undefined) {`,
        `    this.setTextValue(${JSON.stringify(attribute)}, value);`,
        "  }",
      ]),
      "",
      "  protected override get template(): HTMLTemplateElement {",
      `    return ${templateName};`,
      "  }",
      "",
      "  protected override get styles(): string {",
      `    return ${stylesName};`,
      "  }",
      "",
      "  protected override selectVariant(): number {",
      "    return this.matchVariant(variantOptions);",
      "  }",
      ...(plan.selectors
        ? [
            "",
            "  protected override get variantSelectors(): readonly (readonly string[])[] {",
            "    return variantSelectors;",
            "  }",
          ]
        : []),
      "}",
      "",
      `if (!customElements.get(${target.className}.TAG)) {`,
      `  customElements.define(${target.className}.TAG, ${target.className});`,
      "}",
      "",
    ].join("\n"),
  };
}
