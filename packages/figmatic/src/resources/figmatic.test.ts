import { Figmatic } from "./figmatic";
import { FigmaApi, NodeStylesCollection, NodeTokensCollections, ParsedNodesCollection } from "./utilities";
import { figmaFile, tokensFile } from "../types/mock";
import { ComponentsCollection } from "./components-collection";
import { NodesCollection } from "./nodes-collection";
import { TokensCollection } from "./tokens-collection";
import {
  ExportFormat,
  FigmaticEvents,
  NodeType,
  StyleType,
  type FigmaFile,
  type GenericNode,
  type PublishedVariablesFile,
} from "../types";
import { ColorValue } from "./parse/color";
import { Parser } from "./parse/parser";
import { Processor } from "./parse/processor";
import { Logger } from "./utilities/log";

const pageScopedFile: FigmaFile = {
  ...figmaFile,
  document: {
    ...figmaFile.document,
    children: [
      {
        id: "exports-page",
        name: "Exportable components",
        type: NodeType.Canvas,
        children: [
          {
            id: "button-set",
            name: "Button",
            type: NodeType.ComponentSet,
            children: [{ id: "button-default", name: "State=Default", type: NodeType.Component }],
          },
          {
            id: "excluded-instance",
            name: "Draft button instance",
            type: NodeType.Instance,
            componentId: "draft-default",
          },
          {
            id: "external-instance",
            name: "Remote instance",
            type: NodeType.Instance,
            componentId: "external-default",
          },
        ],
      },
      {
        id: "drafts-page",
        name: "Work in Progress",
        type: NodeType.Canvas,
        children: [
          {
            id: "draft-set",
            name: "Draft button",
            type: NodeType.ComponentSet,
            children: [{ id: "draft-default", name: "State=Default", type: NodeType.Component }],
          },
          { id: "draft-icon", name: "Draft icon", type: NodeType.Component },
        ],
      },
    ],
  } as GenericNode<NodeType.Document>,
  components: {
    "button-default": { key: "button", name: "State=Default", description: "", componentSetId: "button-set" },
    "draft-default": { key: "draft", name: "State=Default", description: "", componentSetId: "draft-set" },
    "draft-icon": { key: "draft-icon", name: "Draft icon", description: "" },
    "external-default": {
      key: "external",
      name: "Default",
      description: "",
      componentSetId: "external-set",
      remote: true,
    },
    "unused-external": { key: "unused-external", name: "Unused remote", description: "", remote: true },
  },
  componentSets: {
    "button-set": { key: "button-set", name: "Button", description: "" },
    "draft-set": { key: "draft-set", name: "Draft button", description: "" },
    "external-set": { key: "external-set", name: "Remote component set", description: "" },
  },
};

describe("Figmatic", () => {
  const requestFile = jest.spyOn(FigmaApi, "getFigmaFile").mockResolvedValue(figmaFile);
  const requestLocalVariables = jest.spyOn(FigmaApi, "getLocalVariables").mockResolvedValue(tokensFile);
  const requestPublicVariables = jest.spyOn(FigmaApi, "getPublishedVariables").mockResolvedValue(undefined);

  beforeEach(() => {
    Figmatic.clear();
    requestFile.mockClear();
  });

  test("Load Figma file", async () => {
    await Figmatic.load("test", "token123");

    expect(requestFile).toHaveBeenCalledWith("test", { geometry: undefined });
    expect(requestLocalVariables).toHaveBeenCalled();
    expect(requestPublicVariables).toHaveBeenCalled();

    expect(ComponentsCollection.size).toEqual(2);
    expect(NodesCollection.size).toEqual(23);
    expect(TokensCollection.size).toEqual(2);
    expect(NodeTokensCollections.size).toEqual(1);
    expect(NodeStylesCollection.size).toEqual(1);

    expect(NodesCollection.getByType(NodeType.Frame).length).toEqual(3);
    expect(NodesCollection.getByName(/Graphic/).length).toEqual(10);
    expect(NodesCollection.getByName("Graphic").length).toEqual(9);
  });

  test("reports graphic download progress around the underlying request", async () => {
    requestFile.mockResolvedValueOnce(pageScopedFile);
    await Figmatic.load("graphic-progress", "test-token");

    const graphic = NodesCollection.get("button-default")!;
    const images = { "button-default": "<svg />" };
    const response = Promise.withResolvers<typeof images>();
    const download = jest.spyOn(FigmaApi, "downloadGraphicNodes").mockReturnValueOnce(response.promise);
    const started = jest.fn();
    const completed = jest.fn();
    const payload = { nodes: ["State=Default"], format: ExportFormat.SVG, scale: 2 };
    Logger.channel.clearCache(FigmaticEvents.GraphicDownloadStarted);
    Logger.channel.clearCache(FigmaticEvents.GraphicDownloadCompleted);
    const unsubscribeStarted = Figmatic.subscribe(FigmaticEvents.GraphicDownloadStarted, started, { sync: true });
    const unsubscribeCompleted = Figmatic.subscribe(FigmaticEvents.GraphicDownloadCompleted, completed, { sync: true });

    try {
      const pending = Figmatic.downloadGraphics([graphic], ExportFormat.SVG, 2);
      expect(started).toHaveBeenCalledWith(payload);
      expect(completed).not.toHaveBeenCalled();

      response.resolve(images);
      await expect(pending).resolves.toEqual(images);
      expect(completed).toHaveBeenCalledWith(payload);
    } finally {
      response.resolve(images);
      unsubscribeStarted();
      unsubscribeCompleted();
      download.mockRestore();
    }
  });

  test("reports a variable download failure without dropping the loaded document", async () => {
    const error = new Error("Variable endpoint unavailable");
    const failed = jest.fn();
    requestFile.mockResolvedValueOnce(pageScopedFile);
    requestLocalVariables.mockRejectedValueOnce(error);
    Logger.channel.clearCache(FigmaticEvents.TokensDownloadFailed);
    const unsubscribe = Figmatic.subscribe(FigmaticEvents.TokensDownloadFailed, failed, { sync: true });

    try {
      await Figmatic.load("token-download-failure", "test-token");
      expect(failed).toHaveBeenCalledTimes(1);
      expect(failed).toHaveBeenCalledWith(error);
      expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["exports-page", "drafts-page"]);
      expect(TokensCollection.size).toBe(0);
    } finally {
      unsubscribe();
    }
  });

  test("keeps published variable metadata separate from local token values", async () => {
    const updatedAt = "2025-01-01T00:00:00Z";
    const published: PublishedVariablesFile = {
      status: 200,
      error: false,
      meta: {
        variables: {
          "published-token": {
            id: "published-token",
            name: "Published token",
            key: "published-token-key",
            subscribed_id: "subscribed-token",
            variableCollectionId: "published-collection",
            resolvedDataType: "FLOAT",
            updatedAt,
          },
        },
        variableCollections: {
          "published-collection": {
            id: "published-collection",
            name: "Published collection",
            key: "published-collection-key",
            subscribed_id: "subscribed-collection",
            updatedAt,
          },
        },
      },
    };
    requestFile.mockResolvedValueOnce({ ...figmaFile, branches: undefined, linkAccess: "view" });
    requestLocalVariables.mockResolvedValueOnce(undefined);
    requestPublicVariables.mockResolvedValueOnce(published);

    await Figmatic.load("published-metadata-test", "test-token");

    expect(Figmatic.fileData?.linkAccess).toBe("view");
    expect(Figmatic.publishedVariables).toEqual(published);
    expect(TokensCollection.size).toBe(0);
    expect(NodeStylesCollection.size).toBe(1);
    await expect(Figmatic.selectBranch("absent-branch")).resolves.toBeUndefined();
    expect(Figmatic.publishedVariables).toEqual(published);
  });

  test("exposes downloaded colors as ColorValue in both the file and its page wrapper", async () => {
    const canvas = {
      ...figmaFile.document,
      id: "synthetic-color-page",
      name: "Colors",
      type: NodeType.Canvas,
      children: [],
      backgroundColor: { r: 0.2, g: 0.4, b: 0.6, a: 0 },
    };
    const input = {
      ...figmaFile,
      document: { ...figmaFile.document, children: [canvas] },
      components: {},
      componentSets: {},
    };
    requestFile.mockResolvedValueOnce(input);

    await Figmatic.load("color-page-test", "test-token", ["Colors"]);

    const [page] = NodesCollection.getByType(NodeType.Canvas);
    expect(page.definition.backgroundColor).toBeInstanceOf(ColorValue);
    expect(page.definition.backgroundColor?.rgba).toBe("rgba(51, 102, 153, 0)");
    expect(Figmatic.fileData?.document.children?.[0]).toMatchObject({ backgroundColor: expect.any(ColorValue) });
    expect(JSON.stringify(Figmatic.fileData)).toBe(JSON.stringify(input));
  });

  test("scopes file data, component lookups and graphics to selected pages", async () => {
    const file = "restricted-pages-and-instances";
    requestFile.mockResolvedValueOnce(pageScopedFile);

    await Figmatic.load(file, "test-token");
    const excluded = NodesCollection.get("draft-default")!;
    await Figmatic.load(file, "test-token", ["exportable COMPONENTS"]);

    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["exports-page"]);
    expect(Object.keys(Figmatic.fileData?.componentSets ?? {})).toEqual(["button-set", "external-set"]);
    expect(Object.keys(Figmatic.fileData?.components ?? {})).toEqual(["button-default", "external-default"]);
    expect(Array.from(ComponentsCollection.keys())).toEqual(["button-set", "external-set"]);
    expect(ComponentsCollection.get("button-set")?.variantNodes.map(({ id }) => id)).toEqual(["button-default"]);

    expect(NodesCollection.get("drafts-page")).toBeUndefined();
    expect(NodesCollection.get("draft-default")).toBeUndefined();
    expect(NodesCollection.getByName("Draft button")).toEqual([]);
    const [instance, external] = NodesCollection.getByType(NodeType.Instance);
    expect(instance.definition.componentId).toBe("draft-default");
    expect(instance.component).toBeUndefined();
    expect(external.definition.componentId).toBe("external-default");
    expect(external.component).toBeUndefined();

    expect(Figmatic.fileData?.styles).toEqual(pageScopedFile.styles);
    expect(TokensCollection.size).toBe(2);

    const download = jest.spyOn(FigmaApi, "downloadGraphicNodes").mockResolvedValue({});
    try {
      const settings = { svgIncludeNodeId: true };
      await Figmatic.downloadGraphics(
        [excluded, NodesCollection.get("button-default")!],
        ExportFormat.SVG,
        1,
        settings,
      );
      expect(download).toHaveBeenCalledWith(["button-default"], ExportFormat.SVG, 1, settings);
    } finally {
      download.mockRestore();
    }
  });

  test("samples saved styles without exposing the pages where they are used", async () => {
    const color = { r: 0.25, g: 0.5, b: 1, a: 1 };
    const stroke = {
      type: NodeType.Rectangle,
      name: "Excluded stroke",
      styles: { stroke: "saved-paint" },
      strokes: [
        { type: "PATTERN", sourceNodeId: "private-pattern-node" },
        { type: "SOLID", color },
      ],
      boundVariables: { strokes: [null, { type: "VARIABLE_ALIAS", id: "paint-variable" }] },
    };
    const sampleFile: FigmaFile = {
      ...pageScopedFile,
      styles: {
        "saved-paint": {
          name: "Dark/Stroke",
          key: "stroke-key",
          styleType: StyleType.Fill,
          description: "",
          remote: false,
        },
        "saved-effects": {
          name: "Dark/Shadow",
          key: "shadow-key",
          styleType: StyleType.Effect,
          description: "",
          remote: false,
        },
        "saved-text": { name: "Dark/Note", key: "note-key", styleType: StyleType.Text, description: "", remote: false },
      },
      document: {
        ...pageScopedFile.document,
        children: [
          { type: NodeType.Canvas, id: "included", name: "Exportable components", children: [] },
          {
            type: NodeType.Canvas,
            id: "excluded",
            name: "Work in Progress",
            children: [
              { ...stroke, id: "private-stroke", size: { x: 30, y: 30 } },
              { ...stroke, id: "private-stroke-copy", size: { x: 60, y: 30 } },
              {
                type: NodeType.Text,
                id: "private-label",
                name: "Excluded label",
                characters: "Private label content",
                styles: { effect: "saved-effects", text: "saved-text" },
                effects: [{ type: "DROP_SHADOW", color, offset: { x: 1, y: 2 }, radius: 3 }],
                style: { fontSize: 14, fontFamily: "Inter", hyperlink: { type: "NODE", nodeID: "private-stroke" } },
              },
            ],
          },
        ],
      } as unknown as FigmaFile["document"],
    };
    requestFile.mockResolvedValueOnce(sampleFile);
    await Figmatic.load("shared-style-values", "test-token", ["Exportable components"]);

    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["included"]);
    expect(NodesCollection.get("excluded")).toBeUndefined();
    expect(NodesCollection.get("private-stroke")).toBeUndefined();
    expect(NodesCollection.getByType(NodeType.Text)).toEqual([]);
    expect(TokensCollection.getStyle("saved-paint")).toBeUndefined();

    const paint = TokensCollection.getStyleSamples("saved-paint");
    expect(paint).toEqual([
      {
        fills: [{ type: "SOLID", color: new ColorValue(color) }],
        boundVariables: { fills: [{ type: "VARIABLE_ALIAS", id: "paint-variable" }] },
      },
    ]);
    expect(TokensCollection.getStyleSamples("saved-effects")).toEqual([
      { effects: [{ type: "DROP_SHADOW", color: new ColorValue(color), offset: { x: 1, y: 2 }, radius: 3 }] },
    ]);
    expect(TokensCollection.getStyleSamples("saved-text")).toEqual([{ style: { fontSize: 14, fontFamily: "Inter" } }]);

    Figmatic.clear();
    expect(TokensCollection.getStyleSamples("saved-paint")).toEqual([]);
    await Figmatic.load("shared-style-values", "test-token", ["Exportable components"]);
    expect(TokensCollection.getStyleSamples("saved-paint")).toEqual(paint);
    expect(NodesCollection.get("private-stroke")).toBeUndefined();
  });

  test.each([undefined, "paths"] as const)(
    "replaces the page scope on cached loads with geometry %s",
    async (geometry) => {
      const file = `cached-page-scope-${geometry ?? "default"}`;
      const options = { geometry };
      requestFile.mockResolvedValueOnce(pageScopedFile);

      await Figmatic.load(file, "test-token", undefined, options);
      expect(NodesCollection.getByType(NodeType.Canvas).map(({ id }) => id)).toEqual(["exports-page", "drafts-page"]);
      expect(ComponentsCollection.has("draft-set")).toBe(true);

      await Figmatic.load(file, "test-token", ["Exportable components"], options);
      expect(NodesCollection.getByName("Work in Progress")).toEqual([]);
      expect(ComponentsCollection.has("draft-set")).toBe(false);

      await Figmatic.load(file, "test-token", [/^Work in Progress$/], options);
      expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["drafts-page"]);
      expect(NodesCollection.getByName("Exportable components")).toEqual([]);
      expect(Object.keys(Figmatic.fileData?.components ?? {})).toEqual(["draft-default", "draft-icon"]);
      expect(Array.from(ComponentsCollection.keys())).toEqual(["draft-icon", "draft-set"]);

      await Figmatic.load(file, "test-token", ["No matching page"], options);
      expect(Figmatic.fileData?.document.children).toEqual([]);
      expect(Figmatic.fileData?.components).toEqual({});
      expect(Figmatic.fileData?.componentSets).toEqual({});
      expect(NodesCollection.getByType(NodeType.Canvas)).toEqual([]);
      expect(NodesCollection.getByName("Draft icon")).toEqual([]);
      expect(ComponentsCollection.size).toBe(0);

      await Figmatic.load(file, "test-token", [], options);
      expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["exports-page", "drafts-page"]);
      expect(ComponentsCollection.has("button-set")).toBe(true);
      expect(ComponentsCollection.has("draft-set")).toBe(true);
      expect(requestFile.mock.calls).toEqual([[file, options]]);
    },
  );

  test("reapplies the page filter when switching to a cached branch or main file", async () => {
    const file = "scoped-branch-file";
    const branch = "scoped-branch";
    const branchFile = {
      ...pageScopedFile,
      document: {
        ...pageScopedFile.document,
        children: pageScopedFile.document.children?.map((page) =>
          page.id === "exports-page" ? { ...page, id: "branch-exports-page" } : page,
        ),
      },
    };
    requestFile
      .mockResolvedValueOnce({
        ...pageScopedFile,
        branches: [{ name: branch, key: branch, thumbnail_url: "", last_modified: "", link_access: "view" }],
      })
      .mockResolvedValueOnce(branchFile);

    await Figmatic.load(file, "test-token", ["Exportable components"]);
    await Figmatic.selectBranch(branch);
    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["branch-exports-page"]);
    expect(NodesCollection.getByType(NodeType.Canvas).map(({ id }) => id)).toEqual(["branch-exports-page"]);
    expect(ComponentsCollection.has("draft-set")).toBe(false);

    await Figmatic.selectBranch();
    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["exports-page"]);
    expect(NodesCollection.getByType(NodeType.Canvas).map(({ id }) => id)).toEqual(["exports-page"]);
    expect(ComponentsCollection.has("draft-set")).toBe(false);

    await Figmatic.selectBranch(branch);
    expect(NodesCollection.getByType(NodeType.Canvas).map(({ id }) => id)).toEqual(["branch-exports-page"]);
    expect(requestFile.mock.calls).toEqual([
      [file, { geometry: undefined }],
      [branch, { geometry: undefined }],
    ]);
  });

  test("upgrades cached file and branch geometry and reuses the richer data on later selections", async () => {
    const fileKey = "geometry-file";
    const branchName = "geometry-branch";
    const options = { geometry: "paths" } as const;
    const path = { path: "M 0 0 L 10 0 L 10 10 Z", windingRule: "NONZERO" };
    const snapshot = (name: string, includePaths = false): FigmaFile => {
      const vector = {
        ...figmaFile.document,
        id: `${name}-vector`,
        name,
        type: NodeType.Vector,
        children: [],
        fillGeometry: includePaths ? [path] : undefined,
      };
      return { ...figmaFile, name, document: { ...figmaFile.document, children: [vector] } };
    };
    const branches = [{ key: branchName, name: branchName, thumbnail_url: "", last_modified: "", link_access: "view" }];
    const mainFile = { ...snapshot(fileKey), branches };
    const mainWithPaths = { ...snapshot(fileKey, true), branches };
    requestFile
      .mockResolvedValueOnce(mainFile)
      .mockResolvedValueOnce(snapshot(branchName))
      .mockRejectedValueOnce(new Error("Path geometry temporarily unavailable"))
      .mockResolvedValueOnce(mainWithPaths)
      .mockResolvedValueOnce(snapshot(branchName, true));

    await Figmatic.load(fileKey, "test-token");
    await Figmatic.selectBranch(branchName);
    expect(Figmatic.fileData?.name).toBe(branchName);
    const branchVector = NodesCollection.getByType(NodeType.Vector).find(({ name }) => name === branchName);
    expect(branchVector?.definition.fillGeometry).toBeUndefined();

    await Figmatic.load(fileKey, "test-token", undefined, options);
    expect(Figmatic.fileData?.name).toBe(fileKey);
    expect(NodesCollection.getByType(NodeType.Vector)[0]?.definition.fillGeometry).toBeUndefined();

    await Figmatic.load(fileKey, "test-token", undefined, options);
    expect(NodesCollection.getByType(NodeType.Vector)[0]?.definition.fillGeometry).toEqual([path]);
    await Figmatic.selectBranch(branchName);
    expect(Figmatic.fileData?.name).toBe(branchName);
    expect(NodesCollection.getByType(NodeType.Vector).map(({ name }) => name)).toEqual([branchName]);
    expect(NodesCollection.getByType(NodeType.Vector)[0]?.definition.fillGeometry).toEqual([path]);

    await Figmatic.selectBranch();
    expect(NodesCollection.getByType(NodeType.Vector).map(({ name }) => name)).toEqual([fileKey]);
    await Figmatic.selectBranch(branchName);
    expect(NodesCollection.getByType(NodeType.Vector).map(({ name }) => name)).toEqual([branchName]);
    await Figmatic.load(fileKey, "test-token");
    expect(NodesCollection.getByType(NodeType.Vector)[0]?.definition.fillGeometry).toEqual([path]);
    expect(requestFile.mock.calls).toEqual([
      [fileKey, { geometry: undefined }],
      [branchName, { geometry: undefined }],
      [fileKey, options],
      [fileKey, options],
      [branchName, options],
    ]);
  });

  test("discards a pending export when the page selection narrows", async () => {
    const file = "page-scope-export-race";
    const pluginName = "deferred-page-export";
    const parsing = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const parser = new (class extends Parser<NodeType.Component> {
      async parse({ id }: { id: string }) {
        if (id === "draft-default") {
          parsing.resolve();
          await resume.promise;
        }
        return { styles: { name: id, rules: {} }, markup: { tag: "button" } };
      }
    })();
    const processor = new (class extends Processor {
      generateTokens = jest.fn(async () => ({ name: "tokens.css", content: "" }));
      generateStyles = jest.fn(async () => []);
      generateComponent = jest.fn(async () => ({ name: "button.html", content: "<button></button>" }));
    })();

    requestFile.mockResolvedValueOnce(pageScopedFile);
    await Figmatic.load(file, "test-token");
    Figmatic.registerExportPlugin({ parsers: { [NodeType.Component]: parser }, processor }, pluginName);

    const pending = Figmatic.generateExport(pluginName);
    await parsing.promise;
    try {
      await Figmatic.load(file, "test-token", ["Exportable components"]);
    } finally {
      resume.resolve();
    }

    await expect(pending).resolves.toEqual({});
    expect(ParsedNodesCollection.has("draft-default")).toBe(false);
    expect(processor.generateComponent).not.toHaveBeenCalled();
  });

  test("can retry a download superseded during variable retrieval", async () => {
    const started = Promise.withResolvers<void>();
    const delayed = Promise.withResolvers<typeof tokensFile>();
    const draftFile = "superseded-page-download";
    const exportFile = "replacement-page-download";
    requestFile.mockResolvedValueOnce(pageScopedFile).mockResolvedValueOnce(pageScopedFile);
    requestLocalVariables.mockImplementationOnce(() => {
      started.resolve();
      return delayed.promise;
    });

    const pending = Figmatic.load(draftFile, "test-token", ["Work in Progress"]);
    await started.promise;
    try {
      await Figmatic.load(exportFile, "test-token", ["Exportable components"]);
    } finally {
      delayed.resolve(tokensFile);
    }
    await pending;

    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["exports-page"]);
    expect(NodesCollection.get("drafts-page")).toBeUndefined();

    requestFile.mockResolvedValueOnce(pageScopedFile);
    await Figmatic.load(draftFile, "test-token", ["Work in Progress"]);
    expect(Figmatic.fileData?.document.children?.map(({ id }) => id)).toEqual(["drafts-page"]);
    expect(TokensCollection.size).toBe(2);
    expect(requestFile.mock.calls.map(([file]) => file)).toEqual([draftFile, exportFile, draftFile]);
  });
});
