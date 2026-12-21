import type { ExportedElement } from "@mcastiello/figmatic";
import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import { prepareStorybook } from "./parsers/storybook-module-parser";
import { StoryCode, type ParsedStory } from "./types";

const renderer = /* language=JavaScript */ `/**
 * @typedef {import("@mcastiello/figmatic-html-plugin").HtmlComponentDescription} StoryDescription
 * @typedef {NonNullable<StoryDescription["playground"]>["components"][string]} StoryComponent
 * @typedef {StoryDescription["variants"][number]} StoryVariant
 * @typedef {NonNullable<StoryVariant["size"]>} ComponentSize
 * @typedef {StoryVariant["selections"]} VariantSelections
 * @typedef {ReadonlyArray<readonly [string, number]>} InstancePath
 * @typedef {WeakMap<Element, Map<string, Element>>} InstanceIndex
 * @typedef {Map<string, string | null>} AttributeValues
 * @typedef {{
 *   component: HTMLElement | null,
 *   automatic: Map<string, string | undefined>,
 *   instances: InstanceIndex,
 *   originals: Map<Element, AttributeValues>,
 *   revision: number
 * }} PlaygroundState
 * @typedef {Record<string, unknown>} StoryArgs
 * @typedef {{ hooks?: object }} StoryContext
 * @typedef {{
 *   variants: Record<string, { arg: string, options: VariantSelections }>,
 *   texts: Record<string, string | null>
 * }} StoryControls
 * @typedef {{
 *   selections: VariantSelections,
 *   controls: StoryControls | undefined,
 *   index: number,
 *   matchesDesign: boolean,
 *   model: StoryComponent,
 *   row: StoryComponent["variants"][number] | undefined
 * }} ComponentSelection
 * @typedef {(args: StoryArgs, context?: StoryContext) => HTMLElement} StoryRender
 */

/**
 * Index the slots owned by a component without descending into other components.
 *
 * @param {Element} parent Current container in the component's static template.
 * @param {Map<string, Element>} slots Child elements by their slot IDs.
 * @returns {void}
 */
function indexChildInstances(parent, slots) {
  for (const child of parent.children) {
    const id = child.getAttribute("data-figma-instance-id");
    if (id === null) indexChildInstances(child, slots);
    else if (!slots.has(id)) slots.set(id, child);
  }
}

/**
 * Find the component mounted in a slot owned by the current component.
 *
 * @param {Element} scope Component element that owns the slot.
 * @param {string} id Instance slot ID.
 * @param {InstanceIndex} instances Slots already indexed for this render tree.
 * @returns {Element | undefined} Matching child instance element.
 */
function findChildInstance(scope, id, instances) {
  let slots = instances.get(scope);
  if (!slots) {
    slots = new Map();
    indexChildInstances(scope, slots);
    instances.set(scope, slots);
  }
  return slots.get(id);
}

/**
 * Follow a sequence of instance slots from the root component.
 *
 * @param {Element} component Root component element.
 * @param {readonly string[]} instances Instance slot IDs in nesting order.
 * @param {InstanceIndex} index Slots already indexed for this render tree.
 * @returns {Element | undefined} Element in the final slot, when available.
 */
function findInstance(component, instances, index) {
  let scope = component;
  for (const id of instances) {
    scope = findChildInstance(scope, id, index);
    if (!scope) return;
  }
  return scope;
}

/**
 * Run an update after the component mounts its template.
 *
 * @param {HTMLElement} component Element whose template is being mounted.
 * @param {() => void} update Work to run once the template becomes available.
 * @returns {void}
 */
function afterMount(component, update) {
  const observer = new MutationObserver(() => {
    observer.disconnect();
    update();
  });
  observer.observe(component, { childList: true });
}

/**
 * Check whether two variant selections contain the same ordered values.
 *
 * @param {readonly string[] | undefined} left Current or default selection.
 * @param {readonly string[]} right Selection to compare.
 * @returns {boolean} Whether the selections match.
 */
function sameSelection(left, right) {
  return left?.length === right.length && right.every((value, index) => value === left[index]);
}

/**
 * Resolve variant selections to the attributes of a generated component.
 *
 * @param {VariantSelections} selections Values by Figma variant type.
 * @param {StoryComponent} model Component metadata with attribute names and defaults.
 * @returns {AttributeValues} Attribute values, with null for selections using their defaults.
 */
function variantAttributes(selections, model) {
  const attributes = new Map();
  for (const [type, values] of Object.entries(selections)) {
    const attribute = model.variantAttributes?.[type];
    if (!attribute) continue;
    const value = sameSelection(model.defaults[type], values)
      ? null
      : values.map($formatVariantAttributeValue).join(",");
    attributes.set(attribute, value);
  }
  return attributes;
}

/**
 * Write an attribute when its current value differs.
 *
 * @param {Element} element Element receiving the attribute.
 * @param {string} attribute Attribute to update.
 * @param {string | null} value Value to set, or null to remove the attribute.
 * @returns {void}
 */
function setAttributeValue(element, attribute, value) {
  if (element.getAttribute(attribute) === value) return;
  if (value === null) element.removeAttribute(attribute);
  else element.setAttribute(attribute, value);
}

/**
 * Update the story's attributes and restore any previous values it no longer controls.
 *
 * @param {Element} element Component being updated.
 * @param {AttributeValues} attributes Attributes needed by the current selection.
 * @param {Map<Element, AttributeValues>} originals Values from the template before story overrides.
 * @returns {void}
 */
function patchAttributes(element, attributes, originals) {
  const initial = originals.get(element) ?? new Map();
  for (const [attribute, value] of initial) {
    if (attributes.has(attribute)) continue;
    setAttributeValue(element, attribute, value);
    initial.delete(attribute);
  }
  for (const [attribute, value] of attributes) {
    const current = element.getAttribute(attribute);
    if (current === value) continue;
    if (!initial.has(attribute)) initial.set(attribute, current);
    setAttributeValue(element, attribute, value);
  }
  if (initial.size) originals.set(element, initial);
  else originals.delete(element);
}

/**
 * Apply or clear the canvas dimensions for the active snapshot.
 *
 * @param {HTMLElement} component Element that displays the authored dimensions.
 * @param {ComponentSize} [size] Authored dimensions in Figma pixels.
 * @returns {void}
 */
function applySize(component, size) {
  const { style } = component;
  const display = size ? "inline-block" : "";
  if (style.display !== display) style.display = display;
  for (const axis of ["width", "height"]) {
    const value = size?.[axis];
    const dimension = value === undefined ? "" : value / 16 + "rem";
    if (style[axis] !== dimension) style[axis] = dimension;
    const property = "--figmatic-instance-" + axis;
    const fill = dimension ? "100%" : "";
    if (style.getPropertyValue(property) !== fill) style.setProperty(property, fill);
  }
}

/**
 * Create the root custom element for a fixed Visuals snapshot.
 *
 * @param {VariantSelections} selections Root variant values.
 * @param {string} [modes] Authored variable mode attributes.
 * @param {number} [visual] Authored visual state index.
 * @param {ComponentSize} [size] Authored dimensions in Figma pixels.
 * @returns {HTMLElement} Component ready to mount in the story.
 */
function createComponent(selections, modes, visual, size) {
  const component = document.createElement($Component.TAG);
  applySize(component, size);
  for (const [attribute, value] of variantAttributes(selections, $playground.components[$playground.root])) {
    setAttributeValue(component, attribute, value);
  }
  if (modes) component.setAttribute("data-figma-modes", modes);
  if (visual !== undefined) component.setAttribute("data-figma-visual", String(visual));
  return component;
}

/**
 * Build a renderer for one authored variant snapshot.
 *
 * @param {number} index Snapshot position in the exported variants.
 * @returns {() => HTMLElement} Renderer that restores root and nested text values.
 */
function renderVisual(index) {
  return () => {
    const { selections, modes, visual, texts, fillSize, size } = $authored[index];
    const component = createComponent(selections, modes, visual, size ?? fillSize);
    const nested = [];
    for (const { attribute, instances, value } of texts) {
      if (instances?.length) nested.push({ attribute, instances, value });
      else component.setAttribute(attribute, value);
    }
    if (nested.length) {
      afterMount(component, () => {
        const indexBySlot = new WeakMap();
        for (const { attribute, instances, value } of nested) {
          findInstance(component, instances, indexBySlot)?.setAttribute(attribute, value);
        }
      });
    }
    return component;
  };
}

/**
 * Resolve the active variant and controls for one component occurrence.
 *
 * @param {string} id Component registry ID.
 * @param {VariantSelections} design Authored values for this occurrence.
 * @param {InstancePath} path Figma instance names and their occurrence indexes.
 * @param {StoryArgs} args Current Playground control values.
 * @param {Map<string, string | undefined>} automatic Last control values supplied by the renderer.
 * @param {Record<string, string | undefined>} updates Pending control updates for Storybook.
 * @returns {ComponentSelection} Resolved selections and authored row.
 */
function selectComponent(id, design, path, args, automatic, updates) {
  const model = $playground.components[id];
  const controls = $groups[JSON.stringify(path)];
  const selections = { ...model.defaults, ...design };
  for (const [type, { arg, options }] of Object.entries(controls?.variants ?? {})) {
    const value = args[arg];
    const values = typeof value === "string" && Object.hasOwn(options, value) ? options[value] : undefined;
    const designed = selections[type];
    const authored = values && model.variants.some(({ selections, authoredSelections }) =>
      selections && sameSelection((authoredSelections ?? selections)[type], values));
    if (!path.length) {
      if (authored) selections[type] = values;
      continue;
    }

    const active = Object.entries(options).find(([, candidate]) => sameSelection(designed, candidate))?.[0];
    const previous = automatic.has(arg) ? automatic.get(arg) : $defaults[arg];
    if (value !== previous && value !== active && values &&
        (authored || sameSelection(model.defaults[type], values))) {
      selections[type] = values;
      continue;
    }

    automatic.set(arg, active);
    if (value !== active) updates[arg] = active;
  }
  const options = model.variants.map(({ selections }) => selections);
  const index = $matchVariantIndex(options, new Map(Object.entries(selections)));
  const designed = $matchVariantIndex(options, new Map(Object.entries({ ...model.defaults, ...design })));
  return { selections, controls, index, matchesDesign: index === designed, model, row: model.variants[index] };
}

/**
 * Create state for a Playground's mounted DOM and synchronized control values.
 *
 * @returns {PlaygroundState} State isolated to one invocation or Storybook canvas.
 */
function createPlaygroundState() {
  return { component: null, automatic: new Map(), instances: new WeakMap(), originals: new Map(), revision: 0 };
}

/**
 * Resolve text overrides for the active component occurrence.
 *
 * @param {AttributeValues} attributes Attributes being applied to the component.
 * @param {ComponentSelection} current Resolved variant and controls for the occurrence.
 * @param {readonly string[]} slots Template slot IDs from the root to this occurrence.
 * @param {StoryArgs} args Current control values.
 * @param {ReadonlyMap<string, string>} authored Authored text values by slot path and attribute.
 * @param {boolean} matchesDesign Whether the branch uses its authored variant rows.
 * @returns {void}
 */
function collectTextAttributes(attributes, current, slots, args, authored, matchesDesign) {
  for (const [attribute, arg] of Object.entries(current.controls?.texts ?? {})) {
    const value = arg === null ? undefined : args[arg];
    const isOverride = arg !== null && typeof value === "string" && value !== $defaults[arg];
    if (isOverride && !current.row?.texts.some((text) => text.attribute === attribute && text.target === "value")) {
      attributes.set(attribute, value);
    } else if (matchesDesign) {
      const original = authored.get(JSON.stringify([slots, attribute]));
      if (original !== undefined) attributes.set(attribute, original);
    }
  }
}

/**
 * Patch the mounted Playground or create its first component.
 *
 * @param {StoryArgs} args Current control values.
 * @param {StoryContext} [context] Storybook runtime context when hooks are available.
 * @returns {HTMLElement} Root component for this canvas.
 */
function renderPlayground(args, context) {
  const updateArgs = context?.hooks ? $useArgs()[1] : undefined;
  const ref = context?.hooks ? $useRef(null) : { current: null };
  const state = ref.current ??= createPlaygroundState();
  const component = state.component?.isConnected ? state.component : document.createElement($Component.TAG);
  if (component !== state.component) {
    state.component = component;
    state.instances = new WeakMap();
    state.originals.clear();
  }

  const revision = ++state.revision;
  const updates = {};
  const root = selectComponent($playground.root, {}, [], args, state.automatic, updates);
  const snapshot = $authored[root.index];
  const authored = new Map();
  for (const { instances, attribute, value } of snapshot?.texts ?? []) {
    authored.set(JSON.stringify([instances ?? [], attribute]), value);
  }

  /**
   * Patch an occurrence and visit only the child slots in its current authored row.
   *
   * @param {Element} element Current component element.
   * @param {ComponentSelection} current Resolved variant and controls for the occurrence.
   * @param {InstancePath} path Figma instance names and their occurrence indexes.
   * @param {readonly string[]} slots Template slot IDs from the root to this occurrence.
   * @param {ReadonlySet<string>} seen Component IDs in the current branch.
   * @param {boolean} matchesDesign Whether the branch uses its authored variant rows.
   * @param {Set<Element>} active Elements in the current selection tree.
   * @returns {void}
   */
  const apply = (element, current, path, slots, seen, matchesDesign, active) => {
    active.add(element);
    const attributes = variantAttributes(current.selections, current.model);
    if (!path.length) attributes.set("data-figma-modes", snapshot?.modes || null);
    collectTextAttributes(attributes, current, slots, args, authored, matchesDesign);
    patchAttributes(element, attributes, state.originals);
    if (!element.isConnected) return;

    for (const child of current.row?.instances ?? []) {
      if (seen.has(child.component)) continue;
      const instance = findChildInstance(element, child.slot, state.instances);
      if (!instance) continue;
      const childPath = [...path, [child.name, child.occurrence]];
      const childState = selectComponent(child.component, child.selections, childPath, args, state.automatic, updates);
      apply(instance, childState, childPath, [...slots, child.slot], new Set([...seen, child.component]),
        matchesDesign && childState.matchesDesign, active);
    }
  };

  /**
   * Bring active elements up to date and release overrides from previous branches.
   *
   * @returns {void}
   */
  const applyTree = () => {
    const active = new Set();
    apply(component, root, [], [], new Set([$playground.root]), true, active);
    for (const element of state.originals.keys()) {
      if (!active.has(element)) patchAttributes(element, new Map(), state.originals);
    }
  };

  /**
   * Synchronize child dropdowns after the DOM update.
   *
   * @returns {void}
   */
  const publish = () => {
    if (state.revision === revision && component.isConnected && Object.keys(updates).length) updateArgs?.(updates);
  };

  applySize(component, snapshot?.fillSize);
  applyTree();
  if (component.isConnected) {
    if (Object.keys(updates).length) queueMicrotask(publish);
  } else if (root.row?.instances.length) {
    afterMount(component, () => {
      if (state.revision !== revision) return;
      applyTree();
      publish();
    });
  }
  return component;
}`;

const backgroundRenderer = /* language=JavaScript */ `/**
 * Wrap a story renderer with the component set's Figma background.
 *
 * @param {StoryRender} render Renderer for the story's component.
 * @returns {StoryRender} Renderer that mounts the component in its Figma canvas background.
 */
function withBackground(render) {
  const canvases = new WeakMap();
  return (args, context) => {
    const component = render(args, context);
    const mounted = canvases.get(component);
    if (mounted) return mounted;
    const canvas = document.createElement("div");
    canvas.setAttribute("data-figma-story-background", "");
    if ($backgroundModes) canvas.setAttribute("data-figma-modes", $backgroundModes);
    Object.assign(canvas.style, {
      boxSizing: "border-box",
      display: "grid",
      minHeight: "100vh",
      padding: "1rem",
      placeItems: "center",
    });
    for (const [property, value] of Object.entries($background)) {
      canvas.style.setProperty(property, value);
    }
    canvas.append(component);
    canvases.set(component, canvas);
    return canvas;
  };
}`;

/**
 * Assemble the fixed CSF module from the parsed code sections.
 *
 * @param {ParsedStory} story Named story and its prepared JavaScript sections.
 * @returns {ExportedElement} Storybook module ready to write to disk.
 */
export function assembleStories({ name, code }: ParsedStory): ExportedElement {
  const background = code[StoryCode.Background].length
    ? /* language=JavaScript */ `${code[StoryCode.Background].join("\n")}

${backgroundRenderer}

`
    : "";
  const content = /* language=JavaScript */ `${code[StoryCode.Imports].join("\n")}

${code[StoryCode.Metadata].join("\n")}

${code[StoryCode.Context].join("\n")}

${renderer}

${background}${code[StoryCode.Playground].join("\n")}

${code[StoryCode.Visuals].join("\n")}`;
  return { name, content };
}

/**
 * Generate a Storybook module directly from a component description.
 *
 * @param {HtmlComponentDescription} component Shared description of the generated component.
 * @returns {ExportedElement} Generated Storybook source file.
 */
export function generateStories(component: HtmlComponentDescription): ExportedElement {
  return assembleStories(prepareStorybook(component));
}
