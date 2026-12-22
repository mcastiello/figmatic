import { HtmlCode } from "../types";
import type { TemplateElement } from "../types";
import {
  AxisAlign,
  ColorValue,
  LayoutMode,
  LayoutPositioning,
  LayoutSizing,
  NodeStyles,
  NodeStylesCollection,
  NodeType,
  PaintType,
  PropertyTypes,
  StyleType,
  TokensCollection,
  VariableType,
  type FigmaNode,
  type ParsedComponent,
  type ParsedNode,
  type TextNode,
  type VariableAlias,
} from "@mcastiello/figmatic";

import { StaticTemplateParser } from "./static-template-parser";
import { TemplateParser } from "./template-parser";
import { escapeHtml } from "../utils/variant-attribute";
import { TextParser } from "../nodes/text-parser";
import { fontStyleTokenReference, tokenReference, visibilityTokenReference } from "../utils/tokens";

function node(id: string, type: NodeType, children: FigmaNode[] = [], fields: Record<string, unknown> = {}): FigmaNode {
  return { id, type, children, definition: {}, ...fields } as unknown as FigmaNode;
}

function parsed(definition: ParsedComponent): ParsedNode {
  return { definition } as ParsedNode;
}

describe("buildTemplate", () => {
  test("walks unparsed containers and replaces instances with a component reference", () => {
    const overridden = node("override", NodeType.Text, [], { content: "Instance override" });
    const instance = node("instance", NodeType.Instance, [overridden], { overrides: [overridden] });
    const container = node("container", NodeType.Frame, [instance]);
    const root = node("root", NodeType.Component, [container]);
    const definitions = new Map([
      [
        "root",
        parsed({
          markup: { tag: "section", attributes: { class: "example" } },
          styles: { name: "example", rules: { display: "flex" } },
        }),
      ],
      [
        "instance",
        parsed({
          markup: { tag: "div", content: "Parsed instance override" },
          styles: { name: "instance", rules: { opacity: "0.5", width: "2rem" } },
        }),
      ],
    ]);
    const getParsedNode = jest.fn((id: string) => definitions.get(id));
    const describeInstance = jest.fn(() => ({ tag: "example-child", attributes: { "data-figma-instance": "Child" } }));
    const template = TemplateParser.parse(root, getParsedNode, describeInstance);

    expect(template).toMatchObject({ tag: "section", attributes: { class: "example" }, styles: { display: "flex" } });
    expect(template?.children[0].children[0]).toMatchObject({
      tag: "example-child",
      attributes: { "data-figma-instance": "Child" },
      styles: { opacity: "0.5", width: "2rem" },
      content: "",
      children: [],
    });
    expect(describeInstance).toHaveBeenCalledTimes(1);
    expect(describeInstance).toHaveBeenCalledWith(instance);
    expect(getParsedNode).not.toHaveBeenCalledWith(overridden.id);
  });

  test("passes pointer hit-testing through nested instance-only layout and empty spacers", () => {
    const toggle = node("toggle", NodeType.Instance);
    const spread = node("spread", NodeType.Instance);
    const toggleWrapper = node("toggle-wrapper", NodeType.Frame, [toggle, node("spacer", NodeType.Frame)]);
    const overlay = node("overlay", NodeType.Frame, [toggleWrapper, spread]);
    const caption = node("caption", NodeType.Text, [], { content: "Visible label" });
    const mixed = node("mixed", NodeType.Frame, [caption, node("price", NodeType.Instance)]);
    const root = node("root", NodeType.Component, [overlay, mixed]);
    const overlayStyles = parsed({
      markup: { tag: "div" },
      styles: { name: "overlay", rules: { "background-color": "#123456", display: "flex" } },
    });

    const template = TemplateParser.parse(
      root,
      (id) => (id === overlay.id ? overlayStyles : undefined),
      (instance) => ({ tag: "example-child", attributes: { "data-figma-instance": instance.id } }),
    );
    const [overlayElement, mixedElement] = template?.children ?? [];
    const [toggleGroup, spreadElement] = overlayElement?.children ?? [];
    expect(overlayElement?.styles).toMatchObject({
      "pointer-events": "none",
      "background-color": "#123456",
      display: "flex",
    });
    expect(toggleGroup?.styles["pointer-events"]).toBe("none");
    expect(toggleGroup?.children[0]?.styles["pointer-events"]).toBe("auto");
    expect(toggleGroup?.children[1]?.styles["pointer-events"]).toBeUndefined();
    expect(spreadElement?.styles["pointer-events"]).toBe("auto");
    expect(template?.styles["pointer-events"]).toBeUndefined();
    expect(mixedElement?.styles["pointer-events"]).toBeUndefined();
    expect(mixedElement?.children[1]?.styles["pointer-events"]).toBeUndefined();

    const output = StaticTemplateParser.parse("example-root", [template]);
    expect(output.css).toContain("pointer-events: none;");
    expect(output.css).toContain("pointer-events: auto;");
  });

  test("keeps explicitly disabled pointer subtrees disabled", () => {
    const instance = node("instance", NodeType.Instance);
    const wrapper = node("wrapper", NodeType.Frame, [instance]);
    const root = node("root", NodeType.Component, [wrapper]);
    const disabled = parsed({
      markup: { tag: "section" },
      styles: { name: "disabled", rules: { "pointer-events": "none" } },
    });
    const template = TemplateParser.parse(
      root,
      (id) => (id === root.id ? disabled : undefined),
      () => ({ tag: "example-child", attributes: { "data-figma-instance": "Child" } }),
    );

    expect(template?.styles["pointer-events"]).toBe("none");
    expect(template?.children[0]?.children[0]?.styles["pointer-events"]).toBeUndefined();
  });

  test("renders the selected instance snapshot when its source definition is unavailable", () => {
    const snapshot = node("vector", NodeType.Rectangle, [], { definition: { size: { x: 16, y: 16 } } });
    const instance = node("instance", NodeType.Instance, [], {
      overrides: [snapshot],
      definition: { layoutMode: LayoutMode.Horizontal, size: { x: 16, y: 16 } },
    });
    const root = node("root", NodeType.Component, [instance]);
    const tree = TemplateParser.parse(
      root,
      () => undefined,
      () => ({
        tag: "example-unavailable",
        attributes: { "data-figma-instance": "Icon" },
        resolved: false,
      }),
    );
    expect(tree?.children[0]).toMatchObject({
      tag: "div",
      attributes: { "data-figma-instance": "Icon", "data-figma-instance-snapshot": "" },
      styles: { display: "flex" },
      children: [{ styles: { width: "1rem", height: "1rem" } }],
    });
    const output = StaticTemplateParser.parse("example-root", [tree]);
    expect(output.html).not.toContain("<example-unavailable");
    expect(output.css).toContain("[data-figma-instance]:not([data-figma-instance-snapshot])");
  });

  test.each(["parsed", "unparsed"])("keeps %s partial character overrides in Storybook metadata", async (mode) => {
    const text = node("text", NodeType.Text, [], {
      content: "Hi<&\n",
      definition: {
        characterStyleOverrides: [0, 0, 1, 1],
        styleOverrideTable: { 1: { fontWeight: 700, fontSize: 13 } },
      },
    });
    const definition = mode === "parsed" ? parsed(await new TextParser().parse(text as TextNode)) : undefined;
    const tree = TemplateParser.parse(text, () => definition, jest.fn());
    const output = StaticTemplateParser.parse("example-text", [tree]);
    expect(output.html).toMatch(/<span[^>]*data-figma-text="t0"><\/span>/);
    expect(output.css).not.toContain("font-weight: 700;");
    expect(output.texts[0][0]).toMatchObject({
      value: "Hi<&\n",
      runs: [
        { length: 2, styles: {} },
        { length: 2, styles: { "font-weight": "700", "font-size": "0.8125rem" } },
        { length: 1, styles: {} },
      ],
    });
  });

  test("escapes text content and leaves attribute values and CSS rules available for serialization", () => {
    const content = "Label <em> & \"quotes\" 'apostrophe'";
    const definition = parsed({
      markup: { tag: "span", attributes: { title: content } },
      styles: { name: "label", rules: { "font-family": '"My Font"' } },
    });
    const text = node("text", NodeType.Text, [], { content });
    const template = TemplateParser.parse(text, () => definition, jest.fn());

    expect(template).toMatchObject({
      tag: "span",
      attributes: { title: content },
      content: "Label &lt;em&gt; &amp; &quot;quotes&quot; &#39;apostrophe&#39;",
      styles: { "font-family": '"My Font"' },
      children: [],
    });
    expect(template?.attributes.style).toBeUndefined();
  });

  test("omits a hidden subtree and falls back to a span for unparsed text", () => {
    const hiddenInstance = node("instance", NodeType.Instance);
    const hidden = node("hidden", NodeType.Frame, [hiddenInstance], { definition: { visible: false } });
    const visible = node("text", NodeType.Text, [], { content: "Visible" });
    const root = node("root", NodeType.Component, [hidden, visible]);
    const describeInstance = jest.fn();

    expect(TemplateParser.parse(root, () => undefined, describeInstance)).toMatchObject({
      tag: "div",
      children: [{ tag: "span", content: "Visible" }],
    });
    expect(describeInstance).not.toHaveBeenCalled();
  });

  test("gives equivalent Figma layers the same key across variants", () => {
    const first = node("first", NodeType.Text, [], { name: "Label & details", content: "First" });
    const second = node("second", NodeType.Text, [], { name: "Label & details", content: "Second" });
    const firstLayer = TemplateParser.parse(first, () => undefined, jest.fn());
    const secondLayer = TemplateParser.parse(second, () => undefined, jest.fn());

    expect(firstLayer?.key).toBe(secondLayer?.key);
    expect(firstLayer?.content).toBe("First");
    expect(secondLayer?.content).toBe("Second");
  });

  test("lays out auto-layout children and preserves free positioning relative to the parent", () => {
    const fill = node("fill", NodeType.Rectangle, [], {
      definition: {
        absoluteBoundingBox: { x: 108, y: 58, width: 120, height: 24 },
        layoutSizingHorizontal: LayoutSizing.Fill,
        layoutSizingVertical: LayoutSizing.Fill,
        fills: [{ type: PaintType.Solid, color: new ColorValue({ r: 0, g: 0, b: 1 }), opacity: 0.6 }],
      },
    });
    const accent = node("accent", NodeType.Ellipse, [], {
      definition: {
        absoluteBoundingBox: { x: 143, y: 56, width: 6, height: 10 },
        layoutPositioning: LayoutPositioning.Absolute,
      },
    });
    const root = node("root", NodeType.Component, [fill, accent], {
      definition: {
        absoluteBoundingBox: { x: 100, y: 50, width: 136, height: 40 },
        layoutMode: LayoutMode.Horizontal,
        primaryAxisAlignItems: AxisAlign.Center,
        counterAxisAlignItems: AxisAlign.Min,
        itemSpacing: 4,
        paddingLeft: 8,
        paddingRight: 8,
        paddingTop: 8,
        paddingBottom: 8,
        clipsContent: true,
        cornerRadius: 4,
      },
    });
    const frame = TemplateParser.parse(root, () => undefined, jest.fn());
    const [layoutChild, absoluteChild] = frame?.children ?? [];

    expect(frame?.styles).toMatchObject({
      display: "flex",
      "flex-direction": "row",
      "justify-content": "center",
      "align-items": "flex-start",
      "column-gap": "0.25rem",
      padding: "0.5rem 0.5rem 0.5rem 0.5rem",
      width: "var(--figmatic-instance-width, 8.5rem)",
      height: "var(--figmatic-instance-height, 2.5rem)",
      "border-radius": "0.25rem",
      overflow: "hidden",
    });
    expect(frame?.styles.left).toBeUndefined();
    expect(frame?.styles.top).toBeUndefined();
    expect(layoutChild?.styles).toMatchObject({
      flex: "1 0 0rem",
      "align-self": "stretch",
      width: "100%",
      height: "100%",
      "background-color": "rgba(0, 0, 255, 0.6)",
    });
    expect(absoluteChild?.styles).toMatchObject({
      position: "absolute",
      left: "2.6875rem",
      top: "0.375rem",
      "border-radius": "50%",
    });
  });

  test("preserves parsed SVG inside its own box and omits the vector source layers", () => {
    const source = node("operand", NodeType.Rectangle);
    const vector = node("vector", NodeType.BooleanOperation, [source], {
      definition: {
        absoluteBoundingBox: { x: 8, y: 6, width: 10, height: 6 },
        relativeTransform: [
          [0, -1, 18],
          [1, 0, 6],
        ],
        size: { x: 6, y: 10 },
      },
    });
    const root = node("root", NodeType.Component, [vector]);
    const svg: TemplateElement = {
      key: "svg",
      tag: "svg",
      attributes: { viewBox: "0 0 6 10" },
      styles: { overflow: "visible" },
      content: "",
      children: [
        {
          key: "fill-0-0",
          tag: "path",
          attributes: { d: "M 0 0 L 6 10" },
          styles: { fill: "#123456" },
          content: "",
          children: [],
        },
      ],
    };
    const vectorMarkup = parsed({
      markup: { tag: "div" },
      styles: { name: "vector", rules: { width: "0.375rem", height: "0.625rem" } },
      code: { [HtmlCode.Vector]: [JSON.stringify(svg)] },
    });
    const getParsedNode = jest.fn((id: string) => (id === vector.id ? vectorMarkup : undefined));
    const wrapper = TemplateParser.parse(root, getParsedNode, jest.fn())?.children[0];

    expect(wrapper?.content).toBe("");
    expect(wrapper?.children).toEqual([svg]);
    expect(wrapper?.styles).toMatchObject({
      position: "absolute",
      left: "1.125rem",
      top: "0.375rem",
      transform: "matrix(0, 1, -1, 0, 0, 0)",
    });
    expect(getParsedNode).not.toHaveBeenCalledWith(source.id);
  });

  test("layers radial and linear gradients over a solid fill", () => {
    const white = new ColorValue({ r: 1, g: 1, b: 1 });
    const red = new ColorValue({ r: 1, g: 0, b: 0 });
    const transparent = new ColorValue({ r: 0, g: 0, b: 0, a: 0 });
    const shape = node("shape", NodeType.Rectangle, [], {
      definition: {
        absoluteBoundingBox: { x: 0, y: 0, width: 200, height: 80 },
        fills: [
          { type: PaintType.Solid, color: white },
          {
            type: PaintType.GradientLinear,
            gradientHandlePositions: [
              { x: 0, y: 0 },
              { x: 1, y: 0 },
            ],
            gradientStops: [
              { color: red, position: 0 },
              { color: white, position: 1 },
            ],
          },
          {
            type: PaintType.GradientRadial,
            opacity: 0.5,
            gradientHandlePositions: [
              { x: 0.25, y: 0.5 },
              { x: 0.75, y: 0.5 },
              { x: 0.25, y: 0.75 },
            ],
            gradientStops: [
              { color: red, position: 0.25 },
              { color: transparent, position: 1 },
            ],
          },
          { type: PaintType.Solid, color: red, visible: false },
        ],
      },
    });
    const template = TemplateParser.parse(shape, () => undefined, jest.fn());

    expect(template?.styles["background-color"]).toBe("#ffffff");
    const radial =
      "radial-gradient(ellipse 6.25rem 1.25rem at 25% 50%, rgba(255, 0, 0, 0.5) 25%, rgba(0, 0, 0, 0) 100%)";
    const linear = "linear-gradient(90deg, #ff0000 0%, #ffffff 100%)";
    expect(template?.styles["background-image"]).toBe(`${radial}, ${linear}`);
  });

  test("styles one native input with separate authored placeholder and entered-text typography", () => {
    const label = node("label", NodeType.Text, [], { name: "Label", content: "Account name" });
    const placeholder = node("placeholder", NodeType.Text, [], {
      name: "Placeholder",
      content: 'Enter "your" name & title',
    });
    const value = node("value", NodeType.Text, [], { name: "Sample Account", content: "Example value" });
    const icon = node("icon", NodeType.Instance);
    const frame = node("frame", NodeType.Frame, [placeholder, value, icon]);
    const root = node("root", NodeType.Component, [label, frame]);
    const definitions = new Map(
      Object.entries({
        frame: parsed({ markup: { tag: "div" }, styles: { name: "frame", rules: { "background-color": "#f0f0f0" } } }),
        placeholder: parsed({
          markup: { tag: "span", attributes: { class: "placeholder" } },
          styles: {
            name: "placeholder",
            rules: { color: "#555555", "font-size": "0.875rem", width: "7.5rem", "text-align": "center" },
          },
        }),
        value: parsed({
          markup: { tag: "span" },
          styles: {
            name: "value",
            rules: { color: "#111111", "font-size": "1rem", width: "5rem", "text-align": "left" },
          },
        }),
      }),
    );
    const describeInstance = () => ({ tag: "example-icon", attributes: {} });
    const props = [root, (id: string) => definitions.get(id), describeInstance] as const;
    const template = TemplateParser.parse(...props, { input: true });
    const [input, nestedIcon] = template?.children[1].children ?? [];

    expect(template?.children[0].attributes["data-figma-input-label"]).toBe("");
    expect(input).toMatchObject({
      tag: "input",
      attributes: { type: "text", "data-figma-input": "" },
      text: { value: "", target: "value" },
      styles: { color: "#111111", "font-size": "1rem", width: "7.5rem", "text-align": "left" },
      placeholderStyles: { color: "#555555", "font-size": "0.875rem", opacity: "1" },
      placeholderShownStyles: { "text-align": "center" },
      placeholderText: {
        label: "Placeholder",
        value: 'Enter "your" name & title',
        target: "placeholder",
        nodeId: "placeholder",
      },
      content: "",
      children: [],
    });
    expect(input?.attributes["aria-label"]).toBeUndefined();
    expect(input?.attributes.placeholder).toBeUndefined();
    const exported = StaticTemplateParser.parse("figmatic-field", [template]);
    expect(exported.html).not.toContain("Enter");
    expect(exported.html).not.toContain("</input>");
    expect(exported.css).toContain("::placeholder");
    expect(exported.css).toContain(":placeholder-shown {\n    text-align: center;");
    const editorBindings = exported.texts[0].filter(({ target }) => target !== "text");
    expect(editorBindings).toHaveLength(2);
    expect(editorBindings[0].id).toBe(editorBindings[1].id);
    expect(editorBindings[0].attribute).not.toBe(editorBindings[1].attribute);
    expect(input?.attributes.style).toBeUndefined();
    expect(nestedIcon?.tag).toBe("example-icon");
    expect(template?.children[1].children).toHaveLength(2);
    expect(TemplateParser.parse(...props)?.children[1].children[1]).toMatchObject({
      tag: "span",
      content: "Example value",
    });
  });

  test("uses a visible typed variant sample as the input default", () => {
    const hidden = node("placeholder", NodeType.Text, [], {
      name: "Placeholder text",
      content: "Your address",
      definition: { visible: false },
    });
    const value = node("value", NodeType.Text, [], { name: "Value", content: '42 "Main" Street' });
    const root = node("root", NodeType.Component, [hidden, value]);
    const input = TemplateParser.parse(root, () => undefined, jest.fn(), { input: true })?.children[0];
    expect(input?.tag).toBe("input");
    expect(input?.attributes.type).toBe("text");
    expect(input?.attributes.placeholder).toBeUndefined();
    expect(input?.content).toBe("");
    expect(input?.text).toEqual({ label: "Value", value: '42 "Main" Street', target: "value", nodeId: "value" });
  });

  test("keeps local centered alignment on an editor using a left-aligned text style", () => {
    const id = "shared-left-input-style";
    NodeStylesCollection.set(id, {
      id,
      key: id,
      name: "Default",
      description: "",
      remote: false,
      styleType: StyleType.Text,
    });
    NodeStyles.set(id, { textAlignHorizontal: "LEFT", textAlignVertical: "TOP" });
    try {
      const field = node("text", NodeType.Text, [], {
        name: "Default",
        content: "Label",
        definition: {
          styles: { text: id },
          style: { textAlignHorizontal: "CENTER", textAlignVertical: "CENTER" },
        },
      });
      const root = node("root", NodeType.Component, [field]);
      const layer = parsed({
        markup: { tag: "span", content: "Label" },
        styles: {
          name: "default",
          rules: {
            width: "100%",
            height: "1.625rem",
            "text-align": "center",
            "align-content": "center",
            "font-size": "0.75rem",
          },
        },
      });
      const styleTokens = new Map([
        [
          id,
          new Map([
            ["text-align", "--shared-alignment"],
            ["font-size", "--shared-font-size"],
          ]),
        ],
      ]);

      const editor = TemplateParser.parse(root, () => layer, jest.fn(), { input: true, styleTokens })?.children[0];

      expect(editor?.tag).toBe("input");
      expect(editor?.styles).toMatchObject({
        width: "100%",
        height: "1.625rem",
        "text-align": "center",
        "align-content": "center",
        "font-size": "var(--shared-font-size, 0.75rem)",
      });
    } finally {
      NodeStyles.delete(id);
      NodeStylesCollection.delete(id);
    }
  });

  test("applies explicit variable modes to generated layers, including inputs", () => {
    const text = node("text", NodeType.Text, [], {
      name: "Placeholder",
      content: "Search",
      definition: { explicitVariableModes: { typography: "large" } },
    });
    const outerParent = node("parent", NodeType.Frame, [], {
      definition: { explicitVariableModes: { outer: "unexported" } },
    });
    const root = node("root", NodeType.Component, [text], {
      definition: { explicitVariableModes: { theme: "dark" } },
      parent: outerParent,
    });
    const params = [root, () => undefined, jest.fn()] as const;
    const ordinary = TemplateParser.parse(...params);
    const inputTemplate = TemplateParser.parse(...params, { input: true });
    expect(ordinary?.children[0].attributes["data-figma-modes"]).toBe("typography-large");
    expect(inputTemplate?.attributes["data-figma-modes"]).toBe("theme-dark");
    expect(inputTemplate?.children[0].attributes["data-figma-modes"]).toBe("typography-large");
  });

  test("keeps layers that can be shown by a visibility token", () => {
    const id = "show-layer";
    TokensCollection.set(id, {
      id,
      key: id,
      name: id,
      description: "",
      variableCollectionId: "test-visibility",
      resolvedType: VariableType.Boolean,
      scopes: [],
      valuesByMode: { default: false, expanded: true },
    });

    try {
      const text = node("text", NodeType.Text, [], {
        content: "Hidden in the default mode",
        definition: { visible: false, boundVariables: { visible: { id, type: PropertyTypes.VariableAlias } } },
      });
      const root = node("root", NodeType.Component, [text]);
      const layer = TemplateParser.parse(root, () => undefined, jest.fn())?.children[0];

      expect(layer?.content).toBe("Hidden in the default mode");
      expect(layer?.styles.display).toBe(visibilityTokenReference(id, "inline"));
    } finally {
      TokensCollection.delete(id);
    }
  });
});

describe("TextParser", () => {
  test("parses local typography and raw text without a shared style", async () => {
    const text = node("text", NodeType.Text, [], {
      name: "Heading",
      content: "Title & description",
      definition: { style: { fontFamily: "Arial", fontSize: 24 } },
    }) as TextNode;

    await expect(new TextParser().parse(text)).resolves.toEqual({
      code: { [HtmlCode.Node]: [JSON.stringify({ key: JSON.stringify([NodeType.Text, "Heading"]) })] },
      markup: { tag: "span", attributes: { class: "heading" }, content: "Title & description" },
      styles: {
        name: "heading",
        rules: { "white-space": "pre-wrap", "font-family": '"Arial"', "font-size": "1.5rem" },
      },
    });
  });

  test("embeds shared typography with local overrides and preserves body line breaks", async () => {
    const id = "shared-body";
    NodeStylesCollection.set(id, {
      id,
      key: id,
      name: "Body Copy",
      description: "",
      remote: false,
      styleType: StyleType.Text,
    });
    NodeStyles.set(id, {
      fontFamily: "Body Sans",
      fontStyle: "Medium Italic",
      fontWeight: 500,
      fontSize: 16,
      lineHeightPx: 23.5,
      letterSpacing: 0.1,
      textAlignVertical: "CENTER",
      fills: [{ type: PaintType.Solid, blendMode: "NORMAL", color: { r: 0, g: 0.2, b: 0.4, a: 1 } }],
    });

    try {
      const content = "First <line>\n  second & line\n";
      const text = node("text", NodeType.Text, [], {
        name: "Body",
        content,
        definition: { styles: { text: id }, style: { letterSpacing: 0, textAlignHorizontal: "RIGHT" } },
      }) as TextNode;
      const definition = parsed(await new TextParser().parse(text));
      const element = TemplateParser.parse(text, () => definition, jest.fn());

      expect(element?.attributes.class.split(" ")).toContain("body-copy");
      expect(element?.content).toBe(escapeHtml(content));
      expect(element?.text).toEqual({ label: "Body", value: content, target: "text", nodeId: "text" });
      expect(element?.styles).toMatchObject({
        "font-family": '"Body Sans"',
        "font-style": "italic",
        "font-weight": "500",
        "font-size": "1rem",
        "line-height": "1.46875rem",
        "letter-spacing": "0rem",
        "text-align": "right",
        "align-content": "center",
        "white-space": "pre-wrap",
        color: "#003366",
      });
    } finally {
      NodeStyles.delete(id);
      NodeStylesCollection.delete(id);
    }
  });

  test("uses bound variables in text rules and retains resolved literals when a token is unavailable", async () => {
    const addToken = (id: string, resolvedType: VariableType, value: string | number | ColorValue) => {
      TokensCollection.set(id, {
        id,
        key: id,
        name: id,
        description: "",
        variableCollectionId: "test-typography",
        resolvedType,
        scopes: [],
        valuesByMode: { default: value },
      });
    };
    const alias = (id: string): VariableAlias => ({ type: PropertyTypes.VariableAlias, id });
    addToken("size-token", VariableType.Float, 16);
    addToken("family-token", VariableType.String, "Roboto");
    addToken("style-token", VariableType.String, "Bold Italic");
    addToken("weight-token", VariableType.Float, 500);
    addToken("line-token", VariableType.Float, 24);
    const ink = new ColorValue({ r: 0.2, g: 0.4, b: 0.8 });
    addToken("ink-token", VariableType.Color, ink);

    try {
      const text = node("text", NodeType.Text, [], {
        name: "Body",
        content: "Text",
        definition: {
          style: {
            fontSize: 17,
            fontFamily: "Arial",
            fontStyle: "Italic",
            fontWeight: 400,
            lineHeightPx: 22,
            letterSpacing: 0.25,
            fills: [{ type: PaintType.Solid, color: ink }],
            boundVariables: { fontSize: alias("size-token") },
          },
          boundVariables: {
            fontSize: [alias("line-token")],
            fontFamily: [alias("family-token")],
            fontStyle: [alias("style-token")],
            fontWeight: [alias("weight-token")],
            lineHeight: [alias("line-token")],
            letterSpacing: [alias("missing-token")],
            textRangeFills: [alias("ink-token")],
          },
        },
      }) as TextNode;

      const parsed = await new TextParser().parse(text);
      expect(parsed.styles.rules).toMatchObject({
        "font-size": `calc(${tokenReference("size-token", "17")} * 0.0625rem)`,
        "font-family": tokenReference("family-token", '"Arial"'),
        "font-style": fontStyleTokenReference("style-token", "italic"),
        "font-weight": tokenReference("weight-token", "400"),
        "line-height": `calc(${tokenReference("line-token", "22")} * 0.0625rem)`,
        "letter-spacing": "0.015625rem",
        color: tokenReference("ink-token", ink.hex),
      });
    } finally {
      for (const id of ["size-token", "family-token", "style-token", "weight-token", "line-token", "ink-token"]) {
        TokensCollection.delete(id);
      }
    }
  });
});
