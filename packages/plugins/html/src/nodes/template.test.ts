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
import { buildTemplate, escapeHtml, type TemplateElement } from "./template";
import { TextParser } from "./text-parser";
import { fontStyleTokenReference, tokenReference, visibilityTokenReference } from "./tokens";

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
    const template = buildTemplate(root, getParsedNode, describeInstance);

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

  test("escapes text content and leaves attribute values and CSS rules available for serialization", () => {
    const content = "Label <em> & \"quotes\" 'apostrophe'";
    const definition = parsed({
      markup: { tag: "span", attributes: { title: content } },
      styles: { name: "label", rules: { "font-family": '"My Font"' } },
    });
    const text = node("text", NodeType.Text, [], { content });
    const template = buildTemplate(text, () => definition, jest.fn());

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

    expect(buildTemplate(root, () => undefined, describeInstance)).toMatchObject({
      tag: "div",
      children: [{ tag: "span", content: "Visible" }],
    });
    expect(describeInstance).not.toHaveBeenCalled();
  });

  test("gives equivalent Figma layers the same key across variants", () => {
    const first = node("first", NodeType.Text, [], { name: "Label & details", content: "First" });
    const second = node("second", NodeType.Text, [], { name: "Label & details", content: "Second" });
    const firstLayer = buildTemplate(first, () => undefined, jest.fn());
    const secondLayer = buildTemplate(second, () => undefined, jest.fn());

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
    const frame = buildTemplate(root, () => undefined, jest.fn());
    const [layoutChild, absoluteChild] = frame?.children ?? [];

    expect(frame?.styles).toMatchObject({
      display: "flex",
      "flex-direction": "row",
      "justify-content": "center",
      "align-items": "flex-start",
      "column-gap": "4px",
      padding: "8px 8px 8px 8px",
      width: "136px",
      height: "40px",
      "border-radius": "4px",
      overflow: "hidden",
    });
    expect(frame?.styles.left).toBeUndefined();
    expect(frame?.styles.top).toBeUndefined();
    expect(layoutChild?.styles).toMatchObject({
      flex: "1 0 0px",
      "align-self": "stretch",
      height: "auto",
      "background-color": "rgba(0, 0, 255, 0.6)",
    });
    expect(absoluteChild?.styles).toMatchObject({
      position: "absolute",
      left: "43px",
      top: "6px",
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
      styles: { name: "vector", rules: { width: "6px", height: "10px" } },
      code: { vector: [JSON.stringify(svg)] },
    });
    const getParsedNode = jest.fn((id: string) => (id === vector.id ? vectorMarkup : undefined));
    const wrapper = buildTemplate(root, getParsedNode, jest.fn())?.children[0];

    expect(wrapper?.content).toBe("");
    expect(wrapper?.children).toEqual([svg]);
    expect(wrapper?.styles).toMatchObject({
      position: "absolute",
      left: "18px",
      top: "6px",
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
    const template = buildTemplate(shape, () => undefined, jest.fn());

    expect(template?.styles["background-color"]).toBe("#ffffff");
    const radial = "radial-gradient(ellipse 100px 20px at 25% 50%, rgba(255, 0, 0, 0.5) 25%, rgba(0, 0, 0, 0) 100%)";
    const linear = "linear-gradient(90deg, #ff0000 0%, #ffffff 100%)";
    expect(template?.styles["background-image"]).toBe(`${radial}, ${linear}`);
  });

  test("renders a native input with separate placeholder and entered-text styles", () => {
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
          styles: { name: "placeholder", rules: { color: "#555555", "font-size": "14px", width: "120px" } },
        }),
        value: parsed({
          markup: { tag: "span" },
          styles: { name: "value", rules: { color: "#111111", "font-size": "16px", width: "80px" } },
        }),
      }),
    );
    const describeInstance = () => ({ tag: "example-icon", attributes: {} });
    const props = [root, (id: string) => definitions.get(id), describeInstance] as const;
    const template = buildTemplate(...props, { input: true });
    const [input, nestedIcon] = template?.children[1].children ?? [];

    expect(input).toMatchObject({
      key: "native-input",
      tag: "input",
      attributes: {
        type: "text",
        "data-figma-input": "",
        "aria-label": "Account name",
        placeholder: 'Enter "your" name & title',
      },
      text: {
        label: "Placeholder",
        value: 'Enter "your" name & title',
        target: "placeholder",
        nodeId: "placeholder",
      },
      styles: { color: "#111111", "font-size": "16px", width: "120px" },
      placeholderStyles: { opacity: "1", color: "#555555", "font-size": "14px" },
    });
    expect(input?.attributes.value).toBeUndefined();
    expect(input?.attributes.style).toBeUndefined();
    expect(nestedIcon?.tag).toBe("example-icon");
    expect(template?.children[1].children).toHaveLength(2);
    expect(buildTemplate(...props)?.children[1].children[1]).toMatchObject({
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
    const input = buildTemplate(root, () => undefined, jest.fn(), { input: true })?.children[0];
    expect(input?.key).toBe("native-input");
    expect(input?.attributes.value).toBe('42 "Main" Street');
    expect(input?.attributes.placeholder).toBeUndefined();
    expect(input?.text).toEqual({ label: "Value", value: '42 "Main" Street', target: "value", nodeId: "value" });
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
    const ordinary = buildTemplate(...params);
    const inputTemplate = buildTemplate(...params, { input: true });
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
      const layer = buildTemplate(root, () => undefined, jest.fn())?.children[0];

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
      markup: { tag: "span", attributes: { class: "heading" }, content: "Title & description" },
      styles: { name: "heading", rules: { "white-space": "pre-wrap", "font-family": '"Arial"', "font-size": "24px" } },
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
      const element = buildTemplate(text, () => definition, jest.fn());

      expect(element?.attributes.class.split(" ")).toContain("body-copy");
      expect(element?.content).toBe(escapeHtml(content));
      expect(element?.text).toEqual({ label: "Body", value: content, target: "text", nodeId: "text" });
      expect(element?.styles).toMatchObject({
        "font-family": '"Body Sans"',
        "font-style": "italic",
        "font-weight": "500",
        "font-size": "16px",
        "line-height": "23.5px",
        "letter-spacing": "0px",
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
        "font-size": `calc(${tokenReference("size-token", "17")} * 1px)`,
        "font-family": tokenReference("family-token", '"Arial"'),
        "font-style": fontStyleTokenReference("style-token", "italic"),
        "font-weight": tokenReference("weight-token", "400"),
        "line-height": `calc(${tokenReference("line-token", "22")} * 1px)`,
        "letter-spacing": "0.25px",
        color: tokenReference("ink-token", ink.hex),
      });
    } finally {
      for (const id of ["size-token", "family-token", "style-token", "weight-token", "line-token", "ink-token"]) {
        TokensCollection.delete(id);
      }
    }
  });
});
