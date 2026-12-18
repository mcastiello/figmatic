import { Figmatic } from "./figmatic";
import { FigmaApi, NodeStylesCollection, NodeTokensCollections } from "./utilities";
import { figmaFile, tokensFile } from "../types/mock";
import { ComponentsCollection } from "./components-collection";
import { NodesCollection } from "./nodes-collection";
import { TokensCollection } from "./tokens-collection";
import { NodeType, type FigmaFile, type PublishedVariablesFile } from "../types";
import { ColorValue } from "./parse/color";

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
    const input = { ...figmaFile, document: { ...figmaFile.document, children: [canvas] } };
    requestFile.mockResolvedValueOnce(input);

    await Figmatic.load("color-page-test", "test-token", ["Colors"]);

    const [page] = NodesCollection.getByType(NodeType.Canvas);
    expect(page.definition.backgroundColor).toBeInstanceOf(ColorValue);
    expect(page.definition.backgroundColor?.rgba).toBe("rgba(51, 102, 153, 0)");
    expect(Figmatic.fileData?.document.children?.[0]).toMatchObject({ backgroundColor: expect.any(ColorValue) });
    expect(JSON.stringify(Figmatic.fileData)).toBe(JSON.stringify(input));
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
});
