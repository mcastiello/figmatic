import type { ExportedElement } from "@mcastiello/figmatic";
import type { HtmlComponentDescription } from "@mcastiello/figmatic-html-plugin";
import { prepareStorybook } from "./parsers/storybook-module-parser";
import { StoryCode, type ParsedStory } from "./types";

const renderer = /* language=JavaScript */ `/**
 * @typedef {import("@mcastiello/figmatic-html-plugin").HtmlComponentDescription} StoryDescription
 * @typedef {NonNullable<StoryDescription["playground"]>["components"][string]} StoryComponent
 * @typedef {StoryDescription["variants"][number]} StoryVariant
 * @typedef {StoryVariant["texts"][number]} StoryText
 * @typedef {Pick<StoryText, "id" | "runs" | "value">} TextSample
 * @typedef {NonNullable<StoryText["runs"]>} TextRuns
 * @typedef {{ layer: Element, firstChild: ChildNode | null, runs: TextRuns }} SampleFormatting
 * @typedef {NonNullable<StoryVariant["size"]>} ComponentSize
 * @typedef {StoryVariant["selections"]} VariantSelections
 * @typedef {ReadonlyArray<readonly [string, number]>} InstancePath
 * @typedef {StoryComponent["variants"][number]} ComponentRow
 * @typedef {WeakMap<Element, Map<string, Element>>} InstanceIndex
 * @typedef {Map<string, string | null>} AttributeValues
 * @typedef {Element & {
 *   readonly activeVariantIndex?: number,
 *   readonly hasInteractiveVariants?: boolean
 * }} StatefulComponent
 * @typedef {{
 *   component: HTMLElement | null,
 *   automatic: Map<string, string | undefined>,
 *   manual: Map<string, string>,
 *   instances: InstanceIndex,
 *   variants: Map<Element, AttributeValues>,
 *   originals: Map<Element, AttributeValues>,
 *   interactive: WeakMap<StatefulComponent, number>,
 *   watching: boolean,
 *   refresh?: () => void,
 *   revision: number
 * }} PlaygroundState
 * @typedef {Record<string, unknown>} StoryArgs
 * @typedef {{ hooks?: object }} StoryContext
 * @typedef {{
 *   variants: Record<string, { arg: string, options: VariantSelections }>,
 *   texts: Record<string, string | null>,
 *   toggles?: Record<string, { arg: string, value: string }>
 * }} StoryControls
 * @typedef {{
 *   selections: VariantSelections,
 *   controls: StoryControls | undefined,
 *   index: number,
 *   matchesDesign: boolean,
 *   model: StoryComponent,
 *   row: ComponentRow | undefined,
 *   overrides: VariantSelections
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

const visualStylesByDocument = new WeakSet();

/**
 * Select a fixed authored row and install its preview-only styles in the current document.
 *
 * @param {HTMLElement & StatefulComponent} component Root host rendered by the Visuals story.
 * @param {number} index Authored state row shown in the snapshot.
 * @returns {void}
 */
function forceVisualState(component, index) {
  component.setAttribute("data-figma-story-variant", String(index));
  if (component.hasInteractiveVariants) component.style.setProperty("--figmatic-active-variant", String(index));

  const document = component.ownerDocument;
  if ($visualCss && !visualStylesByDocument.has(document)) {
    const styles = document.createElement("style");
    const tag = component.localName;
    styles.setAttribute("data-figma-story-styles", tag);
    styles.textContent = $visualCss
      .replaceAll("__FIGMATIC_STORY_HOST__", tag + "[data-figma-story-variant]")
      .replaceAll("__FIGMATIC_STORY_TAG__", tag);
    document.head.append(styles);
    visualStylesByDocument.add(document);
  }

  const originalClasses = new Set(component.classList);
  afterMount(component, () => {
    for (const name of [...component.classList]) {
      if (!originalClasses.has(name) && /^(?:variant-|fv[0-9a-z]+$|v[0-9]+$)/.test(name)) component.classList.remove(name);
    }
  });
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
  if (visual !== undefined) forceVisualState(component, visual);
  return component;
}

/** @type {WeakMap<Element, Map<string, SampleFormatting>>} */
const sampleFormatting = new WeakMap();

/**
 * Render one authored text range with its Figma typography.
 *
 * @param {Document} document Owner of the Storybook preview.
 * @param {string} text Text within the Figma range.
 * @param {Record<string, string>} styles CSS declarations for the range.
 * @returns {Node} Styled span or unstyled text node.
 */
function createSampleRun(document, text, styles) {
  const rules = Object.entries(styles);
  if (!rules.length) return document.createTextNode(text);
  const span = document.createElement("span");
  span.append(document.createTextNode(text));
  for (const [name, value] of rules) span.style.setProperty(name, value);
  return span;
}

/**
 * Apply authored range formatting to a sample that was already set through its data attribute.
 *
 * @param {Element} component Host that owns the text layer.
 * @param {TextSample} sample Reflected text and its optional authored style ranges.
 * @returns {void}
 */
function formatSample(component, { id, value, runs }) {
  const current = sampleFormatting.get(component);
  const previous = current?.get(id);
  if (!runs && !previous) return;

  const layer = previous && component.contains(previous.layer) ? previous.layer : findSampleLayer(component, id);
  if (!layer || layer.localName === "input") return;
  if (layer.textContent !== value || layer.ownerDocument.activeElement === layer) return;
  if (previous?.runs === runs && previous?.firstChild === layer.firstChild) return;

  const formatted = current ?? new Map();
  if (runs) {
    let offset = 0;
    const children = runs.map(({ length, styles }) => {
      const text = value.slice(offset, offset + length);
      offset += length;
      return createSampleRun(layer.ownerDocument, text, styles);
    });
    if (offset !== value.length) return;
    layer.replaceChildren(...children);
    formatted.set(id, { layer, firstChild: layer.firstChild, runs });
  } else {
    if (previous?.firstChild === layer.firstChild) layer.replaceChildren(value);
    formatted.delete(id);
  }
  if (formatted.size) sampleFormatting.set(component, formatted);
  else sampleFormatting.delete(component);
}

/**
 * Find the text marker in the component's own template.
 *
 * @param {Element} component Host that owns the text layer.
 * @param {string} id Generated text marker ID.
 * @returns {Element | undefined} Matching layer outside child instances.
 */
function findSampleLayer(component, id) {
  const liveInstance = "[data-figma-instance]:not([data-figma-instance-snapshot])";
  const boundary = component.closest(liveInstance);
  const layers = component.querySelectorAll('[data-figma-text="' + id + '"]');
  return Array.from(layers).find((layer) => layer.closest(liveInstance) === boundary);
}

/**
 * Pair an input value or placeholder with its unique binding in another row.
 *
 * @param {readonly StoryText[] | undefined} texts Text layers in the row.
 * @param {StoryText["target"] | undefined} target Input binding role.
 * @returns {StoryText | undefined} The matching input layer when unambiguous.
 */
function findInputText(texts, target) {
  if (!target || target === "text") return;
  const matches = texts?.filter((text) => text.target === target);
  if (matches?.length === 1) return matches[0];
}

/**
 * Find the active input binding when a Visual uses a different editor layer.
 *
 * @param {StatefulComponent} component Component displaying the fixed state.
 * @param {string} attribute Resting text's data attribute.
 * @param {StoryText["target"] | undefined} target Input binding role.
 * @returns {StoryText | undefined} Alternate binding in the displayed row.
 */
function activeInputText(component, attribute, target) {
  if (!target) return;
  const model = $playground.components[component.constructor.NAME];
  const texts = model?.variants[component.activeVariantIndex]?.texts;
  if (!texts?.some((text) => text.attribute === attribute)) return findInputText(texts, target);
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
    const deferred = [];
    for (const text of texts) {
      if (!text.instances?.length) component.setAttribute(text.attribute, text.value);
      if (text.instances?.length || text.runs || text.target) deferred.push(text);
    }
    if (deferred.length) {
      afterMount(component, () => {
        const indexBySlot = new WeakMap();
        for (const { attribute, id, instances, runs, target, value } of deferred) {
          const owner = instances?.length ? findInstance(component, instances, indexBySlot) : component;
          if (!owner) continue;
          const alternate = activeInputText(owner, attribute, target);
          if (instances?.length) owner.setAttribute(attribute, value);
          if (alternate) owner.setAttribute(alternate.attribute, value);
          const marker = alternate?.id ?? id;
          if (runs && marker) formatSample(owner, { id: marker, runs, value });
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
 * @param {Map<string, string>} manual Explicit child control values retained through CSS states.
 * @param {Record<string, string | undefined>} updates Pending control updates for Storybook.
 * @returns {ComponentSelection} Resolved selections and authored row.
 */
function selectComponent(id, design, path, args, automatic, manual, updates) {
  const model = $playground.components[id];
  const controls = $groups[JSON.stringify(path)];
  const selections = { ...model.defaults, ...design };
  const overrides = {};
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
    const explicit = manual.get(arg) === value || (value !== previous && value !== active);
    if (explicit && typeof value === "string" && values &&
        (authored || sameSelection(model.defaults[type], values))) {
      selections[type] = values;
      overrides[type] = values;
      manual.set(arg, value);
      continue;
    }

    manual.delete(arg);
    automatic.set(arg, active);
    if (value !== active) updates[arg] = active;
  }
  const index = componentRowIndex(model, selections);
  const designed = componentRowIndex(model, { ...model.defaults, ...design });
  return { selections, controls, index, matchesDesign: index === designed, model, row: model.variants[index], overrides };
}

/**
 * Find the ordinary authored row for an occurrence's resolved variant choices.
 *
 * @param {StoryComponent} model Component variant metadata.
 * @param {VariantSelections} selections Requested variant values by type.
 * @returns {number} Selected row index.
 */
function componentRowIndex(model, selections) {
  const options = model.variants.map((row) => row.selections);
  return $matchVariantIndex(options, new Map(Object.entries(selections)));
}

/**
 * Find the child's resting row independently of the parent CSS state's child selections.
 *
 * @param {ComponentSelection} current Child selection used for live styling.
 * @param {ComponentRow | undefined} resting Parent's row used for text.
 * @param {ComponentRow | undefined} active Parent's visual row.
 * @param {ComponentRow["instances"][number]} child Child placement in the visual row.
 * @returns {{ row: ComponentRow, matchesDesign: boolean } | undefined} Resting row and whether controls changed its selections.
 */
function restingChildCopy(current, resting, active, child) {
  if (!resting) return;
  if (resting === active) {
    if (current.row && !current.row.cssState) return { row: current.row, matchesDesign: current.matchesDesign };
    return;
  }
  const placement = resting.instances.find(({ slot }) => slot === child.slot);
  if (!placement || placement.component !== child.component) return;
  const { model, overrides } = current;
  const selections = { ...model.defaults, ...placement.selections };
  const designed = componentRowIndex(model, selections);
  const index = Object.keys(overrides).length ? componentRowIndex(model, { ...selections, ...overrides }) : designed;
  const row = model.variants[index];
  if (row && !row.cssState) return { row, matchesDesign: index === designed };
}

/**
 * Create state for a Playground's mounted DOM and synchronized control values.
 *
 * @returns {PlaygroundState} State isolated to one invocation or Storybook canvas.
 */
function createPlaygroundState() {
  return {
    component: null, automatic: new Map(), manual: new Map(), instances: new WeakMap(), variants: new Map(),
    originals: new Map(), interactive: new WeakMap(), watching: false, revision: 0
  };
}

/**
 * Check affected components after browser events that can change their CSS state.
 *
 * @param {HTMLElement} component Mounted Playground root.
 * @param {PlaygroundState} state Current preview state and effective variant indices.
 * @returns {void}
 */
function watchPlaygroundStates(component, state) {
  const events = ["pointerover", "pointerout", "pointerdown", "pointerup", "pointercancel",
    "focusin", "focusout", "keydown", "keyup", "input", "change", "toggle"];
  const affected = new Set();
  let pending = false;
  /**
   * Schedule one state check for the interactive hosts on an event's propagation path.
   *
   * @param {Event} event Preview interaction that may update a CSS selector.
   * @returns {void}
   */
  const check = (event) => {
    for (const host of event.composedPath()) {
      if (state.interactive.has(host)) affected.add(host);
      if (host === component) break;
    }
    if (pending || !affected.size) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      const changed = Array.from(affected).some((host) => state.interactive.has(host) &&
        state.interactive.get(host) !== host.activeVariantIndex);
      affected.clear();
      if (changed && state.component === component && component.isConnected) state.refresh?.();
    });
  };
  for (const event of events) component.addEventListener(event, check);
}

/**
 * Resolve the active row once its programmatic variants and state attributes have been applied.
 *
 * @param {StatefulComponent} element Current preview component.
 * @param {ComponentSelection} current Selection from the Playground controls.
 * @param {WeakMap<StatefulComponent, number>} interactive Indices of active interactive elements.
 * @returns {number} Authored row currently shown in the preview.
 */
function effectiveStoryRow(element, current, interactive) {
  if (!element.isConnected || !element.hasInteractiveVariants) return current.index;
  const index = element.activeVariantIndex;
  if (index === undefined || !current.model.variants[index]) return current.index;
  interactive.set(element, index);
  return index;
}

/**
 * Populate the active component occurrence with authored text and Playground edits.
 *
 * @param {AttributeValues} attributes Attributes being applied to the component.
 * @param {ComponentSelection} current Resolved variant and controls for the occurrence.
 * @param {ComponentRow | undefined} resting Row that supplies authored sample copy.
 * @param {ComponentRow | undefined} active Row that supplies the visible text layer markers.
 * @param {readonly string[]} slots Template slot IDs from the root to this occurrence.
 * @param {StoryArgs} args Current control values.
 * @param {ReadonlyMap<string, TextSample>} authored Authored samples by slot path and attribute.
 * @param {boolean} matchesDesign Whether the branch uses its authored variant rows.
 * @param {ReadonlyMap<string, SampleFormatting> | undefined} formatted Previously styled sample layers.
 * @returns {TextSample[]} Samples that need their range styles applied or cleared.
 */
function collectTextAttributes(attributes, current, resting, active, slots, args, authored, matchesDesign, formatted) {
  const layers = new Map();
  const alternateLayers = active === resting ? [] : active?.texts ?? [];
  for (const { attribute, id, target } of alternateLayers) layers.set(attribute, { id, target });
  for (const text of resting?.texts ?? []) {
    const { attribute, id, target } = text;
    const layer = layers.get(attribute) ?? { id, target };
    const placed = matchesDesign ? authored.get(JSON.stringify([slots, attribute])) : undefined;
    layers.set(attribute, { ...layer, sample: placed ?? text });
  }

  const samples = [];
  for (const [attribute, { id, target, sample }] of layers) {
    const alternate = !sample && findInputText(active?.texts, target)?.id === id
      ? findInputText(resting?.texts, target)
      : undefined;
    const source = sample ?? (alternate && layers.get(alternate.attribute)?.sample);
    const edit = target === "value" ? undefined : textControlValue(current, attribute, args) ??
      (alternate && textControlValue(current, alternate.attribute, args));
    const text = edit ?? source?.value;
    if (text === undefined) continue;
    const runs = text === source?.value ? source.runs : undefined;
    attributes.set(attribute, text);
    if (runs || formatted?.has(id)) samples.push({ id, runs, value: text });
  }
  applyCssTextEdits(attributes, current, args);
  return samples;
}

/** @type {WeakMap<StoryComponent, ReadonlySet<string>>} */
const cssTextFields = new WeakMap();

/**
 * Apply explicit edits to CSS-only text layers without tracking their visibility.
 *
 * @param {AttributeValues} attributes Attributes being applied to the component.
 * @param {ComponentSelection} current Variant and controls for this occurrence.
 * @param {StoryArgs} args Current control values.
 * @returns {void}
 */
function applyCssTextEdits(attributes, current, args) {
  const { model } = current;
  let fields = cssTextFields.get(model);
  if (!fields) {
    fields = new Set(model.variants.flatMap(({ cssState, texts }) =>
      cssState ? texts.filter(({ target }) => target !== "value").map(({ attribute }) => attribute) : []));
    cssTextFields.set(model, fields);
  }
  for (const attribute of fields) {
    if (attributes.has(attribute)) continue;
    const value = textControlValue(current, attribute, args);
    if (value !== undefined) attributes.set(attribute, value);
  }
}

/**
 * Read an explicit Playground text edit for a text attribute.
 *
 * @param {ComponentSelection} current Variant and controls for the occurrence.
 * @param {string} attribute Text attribute controlled in the story.
 * @param {StoryArgs} args Current control values.
 * @returns {string | undefined} Text supplied through Controls, when edited.
 */
function textControlValue(current, attribute, args) {
  const arg = current.controls?.texts[attribute];
  const value = arg ? args[arg] : undefined;
  return typeof value === "string" && value !== $defaults[arg] ? value : undefined;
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
    state.variants.clear();
    state.originals.clear();
    state.interactive = new WeakMap();
    state.watching = false;
  }

  const revision = ++state.revision;
  const updates = {};
  const root = selectComponent($playground.root, {}, [], args, state.automatic, state.manual, updates);
  const rootCopy = root.row?.cssState ? undefined : root.row;
  const authored = new Map(($authored[root.index]?.texts ?? []).map((sample) =>
    [JSON.stringify([sample.instances ?? [], sample.attribute]), sample]));

  /**
   * Patch an occurrence and visit only the child slots in its current authored row.
   *
   * @param {StatefulComponent} element Current component element.
   * @param {ComponentSelection} current Resolved variant and controls for the occurrence.
   * @param {ComponentRow | undefined} resting Variant row used for sample text.
   * @param {InstancePath} path Figma instance names and their occurrence indexes.
   * @param {readonly string[]} slots Template slot IDs from the root to this occurrence.
   * @param {ReadonlySet<string>} seen Component IDs in the current branch.
   * @param {boolean} matchesDesign Whether the branch uses its authored variant rows.
   * @param {Set<Element>} mounted Elements in the current selection tree.
   * @returns {void}
   */
  const apply = (element, current, resting, path, slots, seen, matchesDesign, mounted) => {
    mounted.add(element);
    const variants = variantAttributes(current.selections, current.model);
    if (!path.length) {
      for (const [attribute, { arg, value }] of Object.entries(current.controls?.toggles ?? {})) {
        variants.set(attribute, args[arg] === true ? value : null);
      }
    }
    patchAttributes(element, variants, state.variants);
    const index = effectiveStoryRow(element, current, state.interactive);
    if (!state.watching && state.interactive.has(element)) {
      state.watching = true;
      watchPlaygroundStates(component, state);
    }
    const attributes = new Map();
    if (!path.length) {
      const snapshot = $authored[index] ?? $authored[current.index];
      attributes.set("data-figma-modes", snapshot?.modes || null);
      applySize(component, snapshot?.fillSize);
    }
    const active = current.model.variants[index];
    const samples = collectTextAttributes(attributes, current, resting, active, slots, args, authored, matchesDesign,
      sampleFormatting.get(element));
    patchAttributes(element, attributes, state.originals);
    if (!element.isConnected) return;
    for (const sample of samples) formatSample(element, sample);

    for (const child of active?.instances ?? []) {
      if (seen.has(child.component)) continue;
      const instance = findChildInstance(element, child.slot, state.instances);
      if (!instance) continue;
      const childPath = [...path, [child.name, child.occurrence]];
      const childState = selectComponent(child.component, child.selections, childPath, args, state.automatic, state.manual, updates);
      const childCopy = restingChildCopy(childState, resting, active, child);
      apply(instance, childState, childCopy?.row, childPath, [...slots, child.slot], new Set([...seen, child.component]),
        matchesDesign && childCopy?.matchesDesign === true, mounted);
    }
  };

  /**
   * Bring active elements up to date and release overrides from previous branches.
   *
   * @returns {void}
   */
  const applyTree = () => {
    const active = new Set();
    state.interactive = new WeakMap();
    apply(component, root, rootCopy, [], [], new Set([$playground.root]), true, active);
    for (const originals of [state.variants, state.originals]) {
      for (const element of originals.keys()) {
        if (!active.has(element)) patchAttributes(element, new Map(), originals);
      }
    }
  };

  /**
   * Synchronize child dropdowns after the DOM update.
   *
   * @returns {void}
   */
  const publish = () => {
    if (state.revision !== revision || !component.isConnected || !Object.keys(updates).length) return;
    updateArgs?.({ ...updates });
    for (const name of Object.keys(updates)) delete updates[name];
  };

  state.refresh = () => {
    applyTree();
    publish();
  };
  applyTree();
  if (component.isConnected) {
    if (Object.keys(updates).length) queueMicrotask(publish);
  } else if (component.hasInteractiveVariants || root.row?.instances.length ||
      root.row?.texts.some(({ runs }) => runs?.length)) {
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
