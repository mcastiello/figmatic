import { posix } from "node:path";
import type { ParsedComponent } from "@mcastiello/figmatic";
import { HtmlCode } from "../types";
import type {
  FigmaticPaintBinding,
  FigmaticTextBinding,
  ComponentTarget,
  ParsedNodeLookup,
  PreparedComponent,
  InstanceVariantBinding,
  TextControl,
  TemplateElement,
} from "../types";
import { escapeHtml, escapeVariantAttributeValue } from "../utils/variant-attribute";
import type { ComponentRegistry } from "../component-registry";
import { identifier, uniqueIdentifier, uniqueNames } from "../utils/export-names";
import { resolveImageFills } from "../utils/image-fills";
import { InstanceParser } from "../nodes/instance-parser";
import { instanceStyleCss } from "../utils/instance-style-css";
import { templateAttributeKey, templateLiteral } from "../utils/source-template";
import { TextParser } from "../nodes/text-parser";

const runtimeImport = "@mcastiello/figmatic-html-plugin/component";
export const defaultPackageJsonImport = "../../package.json";
const reservedClassNames = [
  "CustomElementConstructor",
  "FigmaticComponent",
  "FigmaticInputComponent",
  "HTMLElement",
  "HTMLTemplateElement",
  "InstanceType",
  "Readonly",
  "Record",
  "ReturnType",
];

type ModuleNames = {
  prefix: string;
  template: string;
  styles: string;
  variantType: string;
  variantMap: string;
  childName: string;
  childMap: string;
};

type VariantCode = {
  enums: Map<string, string>;
  declarations: string[];
  options: string[];
  defaults: string[];
  type: string;
};

type ChildCode = {
  declarations: string[];
  type: string;
};

type TextBinding = {
  property: string;
  binding: FigmaticTextBinding;
};

type ImportContext = {
  target: ComponentTarget;
  usedNames: Set<string>;
  reservedNames: Set<string>;
  classes: Map<ComponentTarget, string>;
  enums: Map<ComponentTarget, Map<string, string>>;
  localEnums: Map<string, { name: string; members: Map<string, string> }>;
};

type TemplateImports = {
  statements: string[];
  tags: Map<string, string>;
  attributes: Map<string, readonly string[]>;
  locals: string[];
  escapesAttribute: boolean;
};

type AttributeBinding = Pick<InstanceVariantBinding, "child" | "enumName" | "members">;

/**
 * Builds the variable TypeScript, HTML, and CSS fragments for a parsed component module.
 */
export class ComponentModuleParser {
  /**
   * Builds the source fragments that fill the shared module template.
   * @param {string} componentName Authored component name.
   * @param {PreparedComponent} prepared Parsed component and instance references.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @param {string | undefined} packageJsonImport Optional package manifest import.
   * @returns {ParsedComponent} Component markup, styles, and keyed module fragments.
   */
  parse(
    componentName: string,
    prepared: PreparedComponent,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
    packageJsonImport?: string,
  ): ParsedComponent {
    const { target, template } = prepared;
    const names = this.#names(componentName);
    const variants = this.#variantCode(prepared, names);
    const imports = this.#importContext(prepared, names, variants);
    const children = this.#childCode(prepared, names, imports);
    const templateImports = this.#templateImports(prepared, registry, imports);
    const fields = this.#textBindings(template.texts);
    const runtimeClass = template.hasInput ? "FigmaticInputComponent" : "FigmaticComponent";
    const paintBindings = this.#paintBindings(prepared, registry, getParsedNode);
    const manifest = packageJsonImport ?? "../".repeat(target.module.split("/").length - 1) + defaultPackageJsonImport;
    const css = this.#styles(prepared, registry);
    return {
      markup: { tag: target.tag, content: template.html },
      styles: { name: names.styles, rules: {} },
      code: {
        [HtmlCode.Module]: [target.module],
        [HtmlCode.ClassName]: [target.className],
        [HtmlCode.RuntimeClass]: [runtimeClass],
        [HtmlCode.TagName]: [JSON.stringify(target.tag)],
        [HtmlCode.TemplateName]: [names.template],
        [HtmlCode.StylesName]: [names.styles],
        [HtmlCode.VariantType]: [variants.type],
        [HtmlCode.ChildType]: [children.type],
        [HtmlCode.Imports]: this.#importStatements(templateImports, manifest, runtimeClass),
        [HtmlCode.Declarations]: [...variants.declarations, ...children.declarations],
        [HtmlCode.Locals]: templateImports.locals,
        [HtmlCode.Html]: [this.#markup(template.html, templateImports)],
        [HtmlCode.Css]: [css],
        [HtmlCode.VariantOptions]: variants.options,

        [HtmlCode.Attributes]: [
          ...this.#attributeCode(prepared, names, paintBindings, fields, variants.enums),
          ...this.#instanceAttributeCode(template.instanceAttributes, templateImports),
          ...(template.tracksVariantState
            ? ["  protected static override readonly hasInteractiveVariants = true;"]
            : []),
        ],
        [HtmlCode.Defaults]: variants.defaults,
        [HtmlCode.InputMethods]: template.hasInput ? [this.#inputAccessor()] : [],
        [HtmlCode.TextMethods]: fields.flatMap(({ property, binding }) =>
          TextParser.sourceAccessors(property, binding.attribute),
        ),
        [HtmlCode.VariantMethods]: variants.options.length ? [this.#variantOptionsMethod()] : [],
      },
    };
  }

  /**
   * Assigns the module-local names derived from the component name.
   * @param {string} name Authored component name.
   * @returns {ModuleNames} Names used by the module.
   */
  #names(name: string): ModuleNames {
    const prefix = identifier(name);
    return {
      prefix,
      template: `${prefix}Template`,
      styles: `${prefix}Styles`,
      variantType: `${prefix}VariantType`,
      variantMap: `${prefix}Variants`,
      childName: `${prefix}ChildName`,
      childMap: `${prefix}ChildInstances`,
    };
  }

  /**
   * Writes a TypeScript string enum.
   * @param {string} name Enum identifier.
   * @param {ReadonlyMap<string, string>} values Labels and enum member identifiers.
   * @param {boolean} exported Whether to export the enum.
   * @returns {string} Enum declaration.
   */
  #enumeration(name: string, values: ReadonlyMap<string, string>, exported = true): string {
    return /* language=TypeScript */ `${exported ? "export " : ""}enum ${name} {
${Array.from(values, ([label, member]) => `  ${member} = ${JSON.stringify(label)},`).join("\n")}
}`;
  }

  /**
   * Writes the source fragments for enums and variant selection.
   * @param {PreparedComponent} prepared Component variant model.
   * @param {ModuleNames} names Reserved module names.
   * @returns {VariantCode} Declarations, selection methods, and constructor defaults.
   */
  #variantCode(prepared: PreparedComponent, names: ModuleNames): VariantCode {
    const { dimensions, defaults, plan } = prepared;
    const enums = uniqueNames(dimensions.keys());
    if (!enums.size) {
      return {
        enums,
        declarations: [],
        options:
          plan.interactive || plan.options.length > 1
            ? [
                "const variantOptions = [" +
                  plan.options.map((values) => (values ? "{}" : "undefined")).join(", ") +
                  "] as const;",
                "",
              ]
            : [],
        defaults: ["    super();"],
        type: "Record<never, never>",
      };
    }

    const valueNames = new Map(Array.from(dimensions, ([type, values]) => [type, uniqueNames(values)]));
    const optionFields = (values: Readonly<Record<string, readonly string[]>>) =>
      Object.entries(values).map(([type, selections]) =>
        this.#variantField(names, enums, valueNames, type, selections),
      );

    const options = plan.options.map((values) =>
      values ? `  { ${optionFields(values).join(", ")} },` : "  undefined,",
    );
    const initial = optionFields(Object.fromEntries(defaults)).map((field) => `      ${field},`);
    return {
      enums,
      declarations: this.#variantDeclarations(names, enums, valueNames),
      options: ["const variantOptions = [", ...options, "] as const;", ""],
      defaults: initial.length ? ["    super({", ...initial, "    });"] : ["    super();"],
      type: names.variantMap,
    };
  }

  /**
   * Writes one variant type and its selected enum values.
   * @param {ModuleNames} names Reserved module names.
   * @param {Map<string, string>} types Variant type member names.
   * @param {Map<string, Map<string, string>>} values Variant value member names by type.
   * @param {string} type Figma variant type.
   * @param {readonly string[]} selections Selected Figma values.
   * @returns {string} Object field with enum references.
   */
  #variantField(
    names: ModuleNames,
    types: Map<string, string>,
    values: Map<string, Map<string, string>>,
    type: string,
    selections: readonly string[],
  ): string {
    const member = types.get(type);
    const selected = selections.map((value) => `${names.prefix}${member}Value.${values.get(type)?.get(value)}`);
    return `[${names.variantType}.${member}]: [${selected.join(", ")}]`;
  }

  /**
   * Writes the variant enums and their type map.
   * @param {ModuleNames} names Reserved module names.
   * @param {Map<string, string>} enums Variant type member names.
   * @param {Map<string, Map<string, string>>} values Variant value member names.
   * @returns {string[]} Ordered source fragments for the variant declarations.
   */
  #variantDeclarations(
    names: ModuleNames,
    enums: Map<string, string>,
    values: Map<string, Map<string, string>>,
  ): string[] {
    const entries = Array.from(
      enums.values(),
      (member) => `  [${names.variantType}.${member}]: ${names.prefix}${member}Value,`,
    );
    const exportedMap = /* language=TypeScript */ `export const ${names.variantMap} = {
${entries.join("\n")}
} as const satisfies Record<${names.variantType}, Readonly<Record<string, string>>>;
export type ${names.variantMap} = {
  [Type in ${names.variantType} as \`\${Type}\`]: (typeof ${names.variantMap})[Type][keyof (typeof ${names.variantMap})[Type]];
};`;
    return [
      this.#enumeration(names.variantType, enums),
      ...Array.from(enums, ([type, member]) => this.#enumeration(`${names.prefix}${member}Value`, values.get(type)!)),
      "",
      exportedMap,
      "",
    ];
  }

  /**
   * Reserves local and referenced identifiers before allocating import aliases.
   * @param {PreparedComponent} prepared Component and its references.
   * @param {ModuleNames} names Reserved module names.
   * @param {VariantCode} variants Parsed variant source fragments.
   * @returns {ImportContext} Import scope for the module.
   */
  #importContext(prepared: PreparedComponent, names: ModuleNames, variants: VariantCode): ImportContext {
    const variantNames = variants.enums.size
      ? [
          names.variantType,
          names.variantMap,
          ...Array.from(variants.enums.values(), (member) => `${names.prefix}${member}Value`),
        ]
      : [];
    const childNames = prepared.children.size ? [names.childName, names.childMap] : [];
    const usedNames = new Set([
      ...reservedClassNames,
      prepared.target.className,
      names.template,
      names.styles,
      ...variantNames,
      ...childNames,
    ]);
    const reservedNames = new Set(usedNames);
    for (const references of prepared.children.values()) {
      references.forEach((child) => {
        if (child) reservedNames.add(child.className);
      });
    }
    prepared.snapshotImports.forEach((child) => reservedNames.add(child.className));
    prepared.instanceVariants.forEach(({ enumName }) => reservedNames.add(enumName));
    return {
      target: prepared.target,
      usedNames,
      reservedNames,
      classes: new Map(),
      enums: new Map(),
      localEnums: new Map(),
    };
  }

  /**
   * Reserves a local alias for an imported symbol.
   * @param {string} name Imported name.
   * @param {ImportContext} imports Current import scope.
   * @returns {string} Local identifier.
   */
  #alias(name: string, imports: ImportContext): string {
    const alias = imports.usedNames.has(name) ? uniqueIdentifier(name, imports.reservedNames) : name;
    imports.usedNames.add(alias);
    return alias;
  }

  /**
   * Registers a child class and returns its local constructor name.
   * @param {ComponentTarget | undefined} child Referenced component.
   * @param {ImportContext} imports Current import scope.
   * @returns {string} Local constructor identifier.
   */
  #childConstructor(child: ComponentTarget | undefined, imports: ImportContext): string {
    if (!child) return "HTMLElement";
    if (child === imports.target) return imports.target.className;
    const alias = imports.classes.get(child) ?? this.#alias(child.className, imports);
    imports.classes.set(child, alias);
    return alias;
  }

  /**
   * Writes the child name enum and typed constructor map.
   * @param {PreparedComponent} prepared Component and its child references.
   * @param {ModuleNames} names Reserved module names.
   * @param {ImportContext} imports Current import scope.
   * @returns {ChildCode} Child declarations and generated type.
   */
  #childCode(prepared: PreparedComponent, names: ModuleNames, imports: ImportContext): ChildCode {
    const childNames = uniqueNames(prepared.children.keys());
    const entries = Array.from(prepared.children, ([name, references]) => {
      const constructors = Array.from(references, (child) => this.#childConstructor(child, imports)).join(", ");
      return `  [${names.childName}.${childNames.get(name)}]: () => [${constructors}] as const,`;
    });
    prepared.snapshotImports.forEach((child) => this.#childConstructor(child, imports));
    if (!childNames.size) return { declarations: [], type: "Record<never, never>" };
    const exportedMap = /* language=TypeScript */ `export const ${names.childMap} = {
${entries.join("\n")}
} as const satisfies Record<${names.childName}, () => readonly CustomElementConstructor[]>;
export type ${names.childMap} = {
  [Name in ${names.childName} as \`\${Name}\`]: InstanceType<ReturnType<(typeof ${names.childMap})[Name]>[number]>;
};`;
    return {
      declarations: [this.#enumeration(names.childName, childNames), "", exportedMap, ""],
      type: names.childMap,
    };
  }

  /**
   * Resolves the symbols referenced by a static component template.
   * @param {PreparedComponent} prepared Component and its instance references.
   * @param {ComponentRegistry} registry Registry used to detect import cycles.
   * @param {ImportContext} imports Current import scope.
   * @returns {TemplateImports} Imports, local fallbacks, and template interpolation aliases.
   */
  #templateImports(prepared: PreparedComponent, registry: ComponentRegistry, imports: ImportContext): TemplateImports {
    const attributes = new Map<string, readonly string[]>();
    const tags = new Map([[prepared.target.tag, "$tag"]]);
    let escapesAttribute = false;
    for (const [key, binding] of prepared.instanceVariants) {
      const alias = this.#enumAlias(binding, registry, imports);
      const expressions = Array.from(binding.members, ([value, member]) => {
        const expression = `${alias}.${member}`;
        if (escapeVariantAttributeValue(value) === value) return expression;
        escapesAttribute = true;
        return `escapeVariantAttributeValue(${expression})`;
      });
      attributes.set(key, expressions);
    }

    const statements = Array.from(imports.classes, ([child, alias]) => {
      if (registry.canInterpolate(prepared.target, child)) tags.set(child.tag, alias);
      return this.#childImport(child, alias, imports);
    });
    const locals = Array.from(prepared.instanceTags).flatMap((tag, index) => {
      if (tags.has(tag)) return [];
      const alias = `$instanceTag${index}`;
      tags.set(tag, alias);
      return [`const ${alias} = getComponentTag(${JSON.stringify(tag)}, $version);`];
    });
    for (const { name, members } of imports.localEnums.values()) locals.push(this.#enumeration(name, members, false));
    return { statements, tags, attributes, locals, escapesAttribute };
  }

  /**
   * Imports a variant enum or assigns an equivalent local enum when the import is circular.
   * @param {AttributeBinding} binding Child enum and its used members.
   * @param {ComponentRegistry} registry Registry used to detect import cycles.
   * @param {ImportContext} imports Current import scope.
   * @returns {string} Enum identifier used by the template.
   */
  #enumAlias(
    { child, enumName, members }: AttributeBinding,
    registry: ComponentRegistry,
    imports: ImportContext,
  ): string {
    if (child === imports.target) return enumName;
    if (registry.canInterpolate(imports.target, child)) {
      const bindings = imports.enums.get(child) ?? new Map<string, string>();
      const alias = bindings.get(enumName) ?? this.#alias(enumName, imports);
      bindings.set(enumName, alias);
      imports.enums.set(child, bindings);
      return alias;
    }

    const localKey = JSON.stringify([child.id, enumName]);
    const local = imports.localEnums.get(localKey) ?? {
      name: uniqueIdentifier(`$${enumName}`, imports.usedNames),
      members: new Map<string, string>(),
    };
    members.forEach((member, value) => local.members.set(value, member));
    imports.localEnums.set(localKey, local);
    return local.name;
  }

  /**
   * Writes the import statement for one child component.
   * @param {ComponentTarget} child Referenced component.
   * @param {string} alias Local constructor name.
   * @param {ImportContext} imports Current import scope.
   * @returns {string} TypeScript import declaration.
   */
  #childImport(child: ComponentTarget, alias: string, imports: ImportContext): string {
    const path = posix.relative(posix.dirname(imports.target.module), child.module).replace(/\.ts$/, ".js");
    const specifier = path.startsWith("../") ? path : `./${path}`;
    const names = new Map([[child.className, alias], ...(imports.enums.get(child) ?? [])]);
    const bindings = Array.from(names, ([name, local]) => (name === local ? name : `${name} as ${local}`));
    return `import { ${bindings.join(", ")} } from ${JSON.stringify(specifier)};`;
  }

  /**
   * Writes the runtime, manifest, and child imports.
   * @param {TemplateImports} imports Referenced child imports.
   * @param {string} manifest Relative package manifest path.
   * @param {string} runtimeClass Component runtime for the generated class.
   * @returns {string[]} Module imports in output order.
   */
  #importStatements(imports: TemplateImports, manifest: string, runtimeClass: string): string[] {
    const escape = imports.escapesAttribute ? ", escapeVariantAttributeValue" : "";
    return [
      `import { ${runtimeClass}, getComponentTag${escape} } from ${JSON.stringify(runtimeImport)};`,
      `import $manifest from ${JSON.stringify(manifest)} with { type: "json" };`,
      ...imports.statements,
    ];
  }

  /**
   * Produces a syntax-highlightable HTML literal with versioned child tags.
   * @param {string} html Rendered static HTML.
   * @param {TemplateImports} imports Interpolation aliases.
   * @returns {string} HTML template literal source.
   */
  #markup(html: string, imports: TemplateImports): string {
    if (!html) return templateLiteral("");
    return templateLiteral(`\n${html}\n`, imports.tags, imports.attributes);
  }

  /**
   * Produces a CSS literal with individual instance styles and the versioned component scope.
   * @param {PreparedComponent} prepared Rendered component and its layer templates.
   * @param {ComponentRegistry} registry Document export registry.
   * @returns {string} CSS template literal source.
   */
  #styles(prepared: PreparedComponent, registry: ComponentRegistry): string {
    const { target, template, templates } = prepared;
    const scopedCss = instanceStyleCss(
      target.tag,
      template.css,
      templates.map(({ element }) => element),
      registry.instanceStyles,
      template.instances,
      prepared.plan.selectors,
    );
    const css = resolveImageFills(scopedCss, registry.imageFills);
    if (!css) return templateLiteral("");
    return templateLiteral(`\n${css}\n`)
      .replaceAll(`@scope (${target.tag})`, "@scope (${$tag})")
      .replaceAll(`to (:scope ${target.tag})`, "to (:scope ${$tag})");
  }

  /**
   * Groups editable text controls by their generated data attribute.
   * @param {readonly TextControl[][]} variants Text controls for every variant.
   * @returns {TextBinding[]} Text bindings and accessor names.
   */
  #textBindings(variants: readonly TextControl[][]): TextBinding[] {
    type Field = {
      property: string;
      targets: Map<string, FigmaticTextBinding["targets"][number]>;
    };
    const fields = new Map<string, Field>();
    for (const texts of variants) {
      for (const { id, attribute, property, target } of texts) {
        const field: Field = fields.get(attribute) ?? { property, targets: new Map() };
        field.targets.set(id, { id, target });
        fields.set(attribute, field);
      }
    }
    return Array.from(fields, ([attribute, { property, targets }]) => ({
      property,
      binding: { attribute, targets: [...targets.values()] },
    }));
  }

  /**
   * Collects reactive paint bindings exposed by rendered layers.
   * @param {PreparedComponent} prepared Rendered component templates.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @returns {Map<string, FigmaticPaintBinding>} Paint bindings by HTML attribute.
   */
  #paintBindings(
    prepared: PreparedComponent,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
  ): Map<string, FigmaticPaintBinding> {
    const bindings = new Map<string, FigmaticPaintBinding>();
    for (const { element } of prepared.templates) {
      this.#collectPaints(element, prepared.target.id, bindings, registry, getParsedNode);
    }
    return bindings;
  }

  /**
   * Adds paint bindings from one rendered subtree.
   * @param {TemplateElement | undefined} element Template subtree root.
   * @param {string} owner Exported component ID.
   * @param {Map<string, FigmaticPaintBinding>} bindings Mutable paint binding map.
   * @param {ComponentRegistry} registry Document export registry.
   * @param {ParsedNodeLookup} getParsedNode Lookup for layer parser output.
   * @returns {void}
   */
  #collectPaints(
    element: TemplateElement | undefined,
    owner: string,
    bindings: Map<string, FigmaticPaintBinding>,
    registry: ComponentRegistry,
    getParsedNode: ParsedNodeLookup,
  ): void {
    if (!element) return;
    const layer = element.attributes["data-figma-layer"];
    for (const { attribute, layer, property } of element.svgPaintAttributes ?? [])
      bindings.set(attribute, { layer, property });
    if (layer && !element.svgPaintAttributes) {
      const property = InstanceParser.paintProperty(layer, getParsedNode);
      const attribute = registry.paintAttribute(owner, layer, property);
      if (attribute) bindings.set(attribute, { layer, property });
    }
    element.children.forEach((child) => this.#collectPaints(child, owner, bindings, registry, getParsedNode));
  }

  /**
   * Writes the static variant, paint, and text bindings for the custom element.
   * @param {PreparedComponent} prepared Component variant model.
   * @param {ModuleNames} names Reserved module names.
   * @param {Map<string, FigmaticPaintBinding>} paints Collected paint bindings.
   * @param {TextBinding[]} fields Collected text bindings.
   * @param {Map<string, string>} types Enum member names for variants.
   * @returns {string[]} Static members for the generated class.
   */
  #attributeCode(
    prepared: PreparedComponent,
    names: ModuleNames,
    paints: Map<string, FigmaticPaintBinding>,
    fields: TextBinding[],
    types: Map<string, string>,
  ): string[] {
    const variants = Array.from(
      prepared.variantAttributes,
      ([type, attribute]) => `    ${JSON.stringify(attribute)}: ${names.variantType}.${types.get(type)},`,
    );
    return [
      ...(variants.length
        ? [
            "  protected static override readonly variantAttributes = {",
            ...variants,
            `  } as const satisfies Record<string, ${names.variantType}>;`,
          ]
        : []),
      ...(paints.size
        ? [
            `  protected static override readonly paintAttributes = ${JSON.stringify(Object.fromEntries(paints))} as const;`,
          ]
        : []),
      ...(fields.length
        ? [
            "  static override readonly textBindings = [",
            ...fields.map(({ binding }) => `    ${JSON.stringify(binding)},`),
            "  ] as const;",
          ]
        : []),
    ];
  }

  /**
   * Writes variant-specific attributes for shared layers and child instances.
   *
   * @param {PreparedComponent["template"]["instanceAttributes"]} variants Child attributes by variant and slot.
   * @param {TemplateImports} imports Bindings for generated child variant enums.
   * @returns {string[]} Static members for component instance overrides.
   */
  #instanceAttributeCode(
    variants: PreparedComponent["template"]["instanceAttributes"],
    imports: TemplateImports,
  ): string[] {
    if (!variants || !Object.keys(variants).length) return [];
    const rows = Object.entries(variants).flatMap(([variant, slots]) => [
      `    ${variant}: {`,
      ...Object.entries(slots).flatMap(([slot, { tag, attributes }]) => [
        `      ${JSON.stringify(slot)}: {`,
        ...Object.entries(attributes).map(([name, value]) => {
          const enums = imports.attributes.get(templateAttributeKey(tag, name, escapeHtml(value)));
          const expression = enums?.length
            ? enums.length === 1
              ? enums[0]
              : `[${enums.join(", ")}].join(",")`
            : JSON.stringify(value);
          return `        ${JSON.stringify(name)}: ${expression},`;
        }),
        "      },",
      ]),
      "    },",
    ]);
    return ["  protected static override readonly instanceAttributes = {", ...rows, "  } as const;"];
  }

  /**
   * Exposes the native input on generated components that own one.
   * @returns {string} The generated public input accessor.
   */
  #inputAccessor(): string {
    return /* language=TypeScript */ `
  /**
   * Returns the active native input once the component mounts.
   * @returns {globalThis.HTMLInputElement | undefined} The current native input.
   */
  get input(): globalThis.HTMLInputElement | undefined {
    return this.nativeInput;
  }`;
  }

  /**
   * Writes the getter used by the shared runtime to select a row and its CSS classes.
   * @returns {string} The generated variant-options getter.
   */
  #variantOptionsMethod(): string {
    return /* language=TypeScript */ `
  /**
   * Reads selectable rows in authored variant order.
   * @returns {typeof variantOptions} Authored options for the runtime.
   */
  protected override get variantOptions(): typeof variantOptions {
    return variantOptions;
  }`;
  }
}
