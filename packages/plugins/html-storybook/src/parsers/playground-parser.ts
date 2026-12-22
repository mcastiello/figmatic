import { matchVariantIndex } from "@mcastiello/figmatic-html-plugin";
import type { Playground, PlaygroundControls, SerializedGroup, StoryVariant } from "../types";
import { capitalizeWord, storyNameWords, uniqueName } from "../utils";

type PlaygroundModel = Playground["components"][string];
type PlaygroundRow = PlaygroundModel["variants"][number];
type StoryInstance = PlaygroundRow["instances"][number];

type Selections = Readonly<Record<string, readonly string[]>>;
type InstancePath = ReadonlyArray<readonly [string, number]>;
type InitialOccurrence = {
  component: string;
  selections: Selections;
  path: InstancePath;
  slots: readonly string[];
};

type Field = { arg: string; label: string };
type VariantField = Field & { options: Map<string, string[]> };
type ToggleField = Field & { value: string };
type ControlGroup = {
  instanceNames: readonly string[];
  category: string;
  components: Set<string>;
  variants: Map<string, VariantField>;
  texts: Map<string, Field | null>;
  toggles?: Map<string, ToggleField>;
};

const formToggles = {
  invalid: { label: "Invalid", attribute: "aria-invalid", value: "true" },
  required: { label: "Required", attribute: "required", value: "" },
  "read-only": { label: "Readonly", attribute: "readonly", value: "" },
  disabled: { label: "Disabled", attribute: "disabled", value: "" },
} as const;

/**
 * Parse a component graph into Storybook controls and their initial authored values.
 */
export class PlaygroundParser {
  readonly #playground: Playground;
  readonly #groups = new Map<string, ControlGroup>();
  readonly #names = new Set<string>();
  readonly #defaults = new Map<string, string | boolean>();

  /**
   * Create a controls parser for one story module.
   *
   * @param {Playground} playground Root component and child component descriptions.
   */
  constructor(playground: Playground) {
    this.#playground = playground;
  }

  /**
   * Collect the available controls and initialize those in the selected variant tree.
   *
   * @param {readonly StoryVariant[]} variants Authored root snapshots used for text defaults.
   * @param {readonly string[]} [pseudoClasses] Authored CSS states of the root component.
   * @returns {PlaygroundControls} Control groups, argument types, and initial arguments.
   */
  parse(variants: readonly StoryVariant[], pseudoClasses: readonly string[] = []): PlaygroundControls {
    const { root, components } = this.#playground;
    const rootModel = components[root];
    this.#collect(root, [], new Set(), {});
    this.#collectRootToggles(pseudoClasses);
    const argTypes = this.#buildArgTypes(rootModel.defaults);

    const rootSnapshot = variants[this.#selectIndex(rootModel, {})];
    const initialText = new Map(
      rootSnapshot?.texts.map(({ instances, attribute, value }) => [
        JSON.stringify([instances ?? [], attribute]),
        value,
      ]),
    );
    this.#initialize({ component: root, selections: {}, path: [], slots: [] }, new Set([root]), initialText);

    return {
      args: Object.fromEntries(this.#defaults),
      argTypes,
      groups: Object.fromEntries(Array.from(this.#groups, ([path, group]) => [path, this.#serializeGroup(group)])),
    };
  }

  /**
   * Visit the controls for a component that can occupy a named instance path.
   *
   * @param {string} componentId Component registry ID.
   * @param {InstancePath} path Names and occurrence indexes.
   * @param {ReadonlySet<string>} ancestors Components already in the current branch.
   * @param {Selections} design Authored variant selections for the occurrence.
   * @returns {void}
   */
  #collect(componentId: string, path: InstancePath, ancestors: ReadonlySet<string>, design: Selections): void {
    if (ancestors.has(componentId)) return;
    const group = this.#group(path);
    const visited = group.components.has(componentId);
    group.components.add(componentId);

    const model = this.#playground.components[componentId];
    if (path.length <= 1) {
      if (!visited) this.#collectVariantOptions(group, model);
      if (path.length === 1) this.#includeInstanceSelections(group, model.defaults, design);
    }
    if (visited) return;

    const seen = new Set([...ancestors, componentId]);
    for (const row of model.variants) {
      this.#collectTextFields(group, row.texts);
      for (const child of row.instances) {
        this.#collect(child.component, this.#childPath(path, child), seen, child.selections);
      }
    }
  }

  /**
   * Get or create a group shared by the components at the same named path.
   *
   * @param {InstancePath} path Names and occurrence indexes.
   * @returns {ControlGroup} Group and Storybook category for this path.
   */
  #group(path: InstancePath): ControlGroup {
    const key = JSON.stringify(path);
    const existing = this.#groups.get(key);
    if (existing) return existing;

    const instanceNames = path.map(([name, count]) => (count > 1 ? `${name} (${count})` : name));
    const group: ControlGroup = {
      instanceNames,
      category: instanceNames.length ? `Instance / ${instanceNames[0]}` : "Component",
      components: new Set(),
      variants: new Map(),
      texts: new Map(),
    };
    this.#groups.set(key, group);
    return group;
  }

  /**
   * Allocate an editable field with a unique story argument name.
   *
   * @param {ControlGroup} group Component or instance group.
   * @param {string} label Figma field label.
   * @returns {Field} Storybook key and label relative to the first-level section.
   */
  #field(group: ControlGroup, label: string): Field {
    const [first, ...rest] = storyNameWords([...group.instanceNames, label].join(" "));
    const name = first ? first.toLowerCase() + rest.map(capitalizeWord).join("") : "text";
    return {
      arg: uniqueName(/^\d/.test(name) ? `text${name}` : name, this.#names),
      label: [...group.instanceNames.slice(1), label].join(" / "),
    };
  }

  /**
   * Add the authored variant choices to a component's controls.
   *
   * @param {ControlGroup} group Destination controls.
   * @param {PlaygroundModel} model Component with its selectable rows.
   * @returns {void}
   */
  #collectVariantOptions(group: ControlGroup, model: PlaygroundModel): void {
    for (const row of model.variants) {
      if (!row.selections) continue;
      for (const [type, values] of Object.entries(row.authoredSelections ?? row.selections)) {
        if (!values.length) continue;
        const control = group.variants.get(type) ?? { ...this.#field(group, type), options: new Map() };
        group.variants.set(type, control);
        this.#addChoice(control, values);
      }
    }
  }

  /**
   * Include the values an instance can receive from its parent or its component defaults.
   *
   * @param {ControlGroup} group Destination controls.
   * @param {Selections} defaults Component variant defaults.
   * @param {Selections} design Authored variant selections for the occurrence.
   * @returns {void}
   */
  #includeInstanceSelections(group: ControlGroup, defaults: Selections, design: Selections): void {
    for (const [type, control] of group.variants) {
      const selected = design[type] ?? defaults[type];
      if (selected?.length) this.#addChoice(control, selected);
    }
  }

  /**
   * Add an authored variant selection and disambiguate any repeated display label.
   *
   * @param {VariantField} field Control that owns the selection choices.
   * @param {readonly string[]} values Ordered Figma variant values.
   * @returns {void}
   */
  #addChoice(field: VariantField, values: readonly string[]): void {
    if (this.#choiceLabel(field.options, values) !== undefined) return;
    const name = values.join(", ");
    let label = name;
    for (let suffix = 2; field.options.has(label); suffix++) label = `${name} (${suffix})`;
    field.options.set(label, [...values]);
  }

  /**
   * Find the display label assigned to an exact ordered variant selection.
   *
   * @param {ReadonlyMap<string, string[]>} options Display labels and their Figma selections.
   * @param {readonly string[]} values Ordered selection to look up.
   * @returns {string | undefined} Label when that selection was collected.
   */
  #choiceLabel(options: ReadonlyMap<string, string[]>, values: readonly string[]): string | undefined {
    const serialized = JSON.stringify(values);
    for (const [label, option] of options) {
      if (JSON.stringify(option) === serialized) return label;
    }
  }

  /**
   * Collect text bindings and seed arguments for text that can be edited in Controls.
   *
   * @param {ControlGroup} group Destination controls.
   * @param {PlaygroundRow["texts"]} texts Editable text nodes in this variant row.
   * @returns {void}
   */
  #collectTextFields(group: ControlGroup, texts: PlaygroundRow["texts"]): void {
    for (const { attribute, label, value, target } of texts) {
      if (group.texts.get(attribute)) continue;
      if (target === "value") {
        group.texts.set(attribute, null);
        continue;
      }
      const field = this.#field(group, label);
      group.texts.set(attribute, field);
      this.#defaults.set(field.arg, value);
    }
  }

  /**
   * Adds boolean controls for states authored on the root.
   *
   * @param {readonly string[]} pseudoClasses CSS states from the root variants.
   * @returns {void}
   */
  #collectRootToggles(pseudoClasses: readonly string[]): void {
    const root = this.#group([]);
    for (const [state, { attribute, value, label }] of Object.entries(formToggles)) {
      if (!pseudoClasses.includes(state)) continue;
      const field = this.#field(root, label);
      (root.toggles ??= new Map()).set(attribute, { ...field, value });
      this.#defaults.set(field.arg, false);
    }
  }

  /**
   * Order controls by section, with variant dropdowns and toggles before text controls.
   * Explicit argument types preserve this order during Storybook type inference.
   *
   * @param {Selections} rootDefaults Variant defaults for the root component.
   * @returns {PlaygroundControls["argTypes"]} Storybook controls in display order.
   */
  #buildArgTypes(rootDefaults: Selections): PlaygroundControls["argTypes"] {
    const sections = new Map<string, Map<string, object>>();
    for (const [path, group] of this.#groups) {
      const { category } = group;
      const section = sections.get(category) ?? new Map<string, object>();
      this.#registerVariantControls(section, group, path === "[]" ? rootDefaults : undefined);
      for (const { arg, label } of group.toggles?.values() ?? []) {
        section.set(arg, { name: label, type: { name: "boolean" }, control: "boolean", table: { category } });
      }
      for (const field of group.texts.values()) {
        if (!field) continue;
        const { arg, label } = field;
        section.set(arg, { name: label, type: { name: "string" }, control: "text", table: { category } });
      }
      sections.set(category, section);
    }
    return Object.fromEntries(Array.from(sections.values()).flatMap((section) => [...section]));
  }

  /**
   * Register a group's variant dropdowns and initialize root variant arguments.
   *
   * @param {Map<string, object>} section Ordered controls for the Storybook section.
   * @param {ControlGroup} group Controls at the component's instance path.
   * @param {Selections} [rootDefaults] Variant defaults when the group belongs to the root.
   * @returns {void}
   */
  #registerVariantControls(section: Map<string, object>, group: ControlGroup, rootDefaults?: Selections): void {
    for (const [type, { arg, label, options }] of group.variants) {
      const initial = rootDefaults?.[type];
      const selected = initial ? this.#choiceLabel(options, initial) : undefined;
      const needsDefaultOption = rootDefaults !== undefined && selected === undefined;
      const choices = needsDefaultOption ? ["", ...options.keys()] : [...options.keys()];
      if (choices.length < 2) {
        group.variants.delete(type);
        continue;
      }
      if (rootDefaults) this.#defaults.set(arg, selected ?? "");
      section.set(arg, {
        name: label,
        type: { name: "string" },
        control: { type: "select", ...(needsDefaultOption ? { labels: { "": "As designed" } } : {}) },
        options: choices,
        table: { category: group.category },
      });
    }
  }

  /**
   * Resolve a component's baseline row from its defaults and authored selections.
   *
   * @param {PlaygroundModel} model Component variants and defaults.
   * @param {Selections} design Authored selections for the occurrence.
   * @returns {number} Index of the selected variant row.
   */
  #selectIndex(model: PlaygroundModel, design: Selections): number {
    return matchVariantIndex(
      model.variants.map(({ selections }) => selections),
      new Map(Object.entries({ ...model.defaults, ...design })),
    );
  }

  /**
   * Initialize the controls for the selected component row and its nested instances.
   *
   * @param {InitialOccurrence} occurrence Component with its authored selections and paths.
   * @param {ReadonlySet<string>} seen Components already encountered along the path.
   * @param {ReadonlyMap<string, string>} initialText Authored text values by slot path and attribute.
   * @returns {void}
   */
  #initialize(
    occurrence: InitialOccurrence,
    seen: ReadonlySet<string>,
    initialText: ReadonlyMap<string, string>,
  ): void {
    const { component, selections, path, slots } = occurrence;
    const group = this.#groups.get(JSON.stringify(path));
    const model = this.#playground.components[component];
    const row = model.variants[this.#selectIndex(model, selections)];
    if (!group || !row) return;

    if (path.length === 1) this.#initializeVariants(group, model.defaults, selections);
    this.#initializeTexts(group, slots, initialText);
    for (const child of row.instances) {
      if (seen.has(child.component)) continue;
      this.#initialize(
        {
          component: child.component,
          selections: child.selections,
          path: this.#childPath(path, child),
          slots: [...slots, child.slot],
        },
        new Set([...seen, child.component]),
        initialText,
      );
    }
  }

  /**
   * Initialize an instance dropdown to the selection used by the rendered component.
   *
   * @param {ControlGroup} group Instance controls.
   * @param {Selections} defaults Component variant defaults.
   * @param {Selections} selections Authored variant selections for the occurrence.
   * @returns {void}
   */
  #initializeVariants(group: ControlGroup, defaults: Selections, selections: Selections): void {
    for (const [type, { arg, options }] of group.variants) {
      const values = selections[type] ?? defaults[type];
      const selected = values && this.#choiceLabel(options, values);
      if (selected !== undefined) this.#defaults.set(arg, selected);
    }
  }

  /**
   * Initialize text controls from the authored root snapshot.
   *
   * @param {ControlGroup} group Component or instance controls.
   * @param {readonly string[]} slots Exported instance IDs along the path.
   * @param {ReadonlyMap<string, string>} initialText Authored text values by slot path and attribute.
   * @returns {void}
   */
  #initializeTexts(group: ControlGroup, slots: readonly string[], initialText: ReadonlyMap<string, string>): void {
    for (const [attribute, field] of group.texts) {
      if (!field) continue;
      const value = initialText.get(JSON.stringify([slots, attribute]));
      if (value !== undefined) this.#defaults.set(field.arg, value);
    }
  }

  /**
   * Append the child's name and occurrence to the current controls path.
   *
   * @param {InstancePath} path Parent instance path.
   * @param {StoryInstance} child Child instance in the selected variant.
   * @returns {InstancePath} Path used to group the child's controls.
   */
  #childPath(path: InstancePath, child: StoryInstance): InstancePath {
    return [...path, [child.name, child.occurrence]];
  }

  /**
   * Convert a group to the argument lookup consumed by the generated renderer.
   *
   * @param {ControlGroup} group Component or instance controls.
   * @returns {SerializedGroup} Argument keys by variant type or text attribute.
   */
  #serializeGroup(group: ControlGroup): SerializedGroup {
    const variants = Array.from(
      group.variants,
      ([type, { arg, options }]) => [type, { arg, options: Object.fromEntries(options) }] as const,
    );
    const texts = Array.from(group.texts, ([attribute, field]) => [attribute, field?.arg ?? null] as const);
    const toggles =
      group.toggles && Array.from(group.toggles, ([attribute, { arg, value }]) => [attribute, { arg, value }] as const);
    return {
      variants: Object.fromEntries(variants),
      texts: Object.fromEntries(texts),
      ...(toggles && { toggles: Object.fromEntries(toggles) }),
    };
  }
}
