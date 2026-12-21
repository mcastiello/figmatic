import { ExportFormat } from "../../types";
import { FigmaApi } from "./api";

const endpoint = "https://api.figma.com/v1";
const fileKey = "test-file";
const token = "test-only-token";

const jsonResponse = (value: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: jest.fn().mockResolvedValue(value),
});

describe("FigmaApi", () => {
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const fetch = jest.fn();
  const defaultBatchSize = FigmaApi.getBatchSize();

  beforeEach(() => {
    fetch.mockReset();
    Object.defineProperty(globalThis, "fetch", { value: fetch, configurable: true });
    FigmaApi.setToken(token);
  });

  afterEach(() => {
    if (originalFetch) {
      Object.defineProperty(globalThis, "fetch", originalFetch);
    } else {
      Reflect.deleteProperty(globalThis, "fetch");
    }
    FigmaApi.setBatchSize(defaultBatchSize);
    FigmaApi.setToken("");
  });

  test("skips requests until an access token is set", async () => {
    FigmaApi.setToken("");

    await expect(FigmaApi.getFigmaFile(fileKey)).resolves.toBeUndefined();
    await expect(FigmaApi.getLocalVariables()).resolves.toBeUndefined();
    await expect(FigmaApi.getPublishedVariables()).resolves.toBeUndefined();
    await expect(FigmaApi.downloadGraphicNodes(["1:2"])).resolves.toEqual({});
    expect(fetch).not.toHaveBeenCalled();
  });

  test("loads a file and its local and published variables with authenticated requests", async () => {
    const file = { document: { id: "0:0", type: "DOCUMENT" } };
    const localVariables = { meta: { variables: { local: { valuesByMode: { mode: 4 } } } } };
    const publishedVariables = { meta: { variables: { published: { subscribed_id: "public-id" } } } };
    fetch
      .mockResolvedValueOnce(jsonResponse(file))
      .mockResolvedValueOnce(jsonResponse(localVariables))
      .mockResolvedValueOnce(jsonResponse(publishedVariables));

    await expect(FigmaApi.getFigmaFile(fileKey)).resolves.toBe(file);
    await expect(FigmaApi.getLocalVariables()).resolves.toBe(localVariables);
    await expect(FigmaApi.getPublishedVariables()).resolves.toBe(publishedVariables);

    const request = expect.objectContaining({
      method: "GET",
      headers: expect.objectContaining({ "X-Figma-Token": token }),
    });
    expect(fetch).toHaveBeenNthCalledWith(1, `${endpoint}/files/${fileKey}`, request);
    expect(fetch).toHaveBeenNthCalledWith(2, `${endpoint}/files/${fileKey}/variables/local`, request);
    expect(fetch).toHaveBeenNthCalledWith(3, `${endpoint}/files/${fileKey}/variables/published`, request);
  });

  test("requests path geometry when opted in without changing the related endpoint URLs", async () => {
    fetch.mockResolvedValueOnce(jsonResponse({})).mockResolvedValueOnce(jsonResponse({}));

    await FigmaApi.getFigmaFile(fileKey, { geometry: "paths" });
    await FigmaApi.getLocalVariables();

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${endpoint}/files/${fileKey}?geometry=paths`,
      `${endpoint}/files/${fileKey}/variables/local`,
    ]);
  });

  test("rejects unsuccessful file requests and skips unsuccessful variable responses", async () => {
    const missingFile = jsonResponse({}, 404);
    const inaccessibleLocalVariables = jsonResponse({}, 403);
    const inaccessiblePublishedVariables = jsonResponse({}, 403);
    fetch
      .mockResolvedValueOnce(missingFile)
      .mockResolvedValueOnce(inaccessibleLocalVariables)
      .mockResolvedValueOnce(inaccessiblePublishedVariables);

    await expect(FigmaApi.getFigmaFile(fileKey)).rejects.toThrow("Figma file request failed with HTTP 404");
    await expect(FigmaApi.getLocalVariables()).resolves.toBeUndefined();
    await expect(FigmaApi.getPublishedVariables()).resolves.toBeUndefined();
    expect(missingFile.json).not.toHaveBeenCalled();
    expect(inaccessibleLocalVariables.json).not.toHaveBeenCalled();
    expect(inaccessiblePublishedVariables.json).not.toHaveBeenCalled();
  });

  test("downloads SVGs in batches and skips nodes without an image URL", async () => {
    const firstUrl = "https://assets.example.invalid/first.svg";
    const lastUrl = "https://assets.example.invalid/last.svg";
    const firstImage = { text: jest.fn().mockResolvedValue('<svg id="first" />') };
    const lastImage = { text: jest.fn().mockResolvedValue('<svg id="last" />') };
    fetch.mockResolvedValueOnce(jsonResponse({}));
    await FigmaApi.getFigmaFile(fileKey);
    fetch.mockClear();
    fetch
      .mockResolvedValueOnce(jsonResponse({ images: { "1:1": firstUrl, "1:2": null } }))
      .mockResolvedValueOnce(firstImage)
      .mockResolvedValueOnce(jsonResponse({ images: { "1:3": lastUrl } }))
      .mockResolvedValueOnce(lastImage);
    FigmaApi.setBatchSize(2);

    await expect(FigmaApi.downloadGraphicNodes(["1:1", "1:2", "1:3"])).resolves.toEqual({
      "1:1": '<svg id="first" />',
      "1:3": '<svg id="last" />',
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${endpoint}/images/${fileKey}?ids=1:1,1:2&scale=1&format=svg`,
      firstUrl,
      `${endpoint}/images/${fileKey}?ids=1:3&scale=1&format=svg`,
      lastUrl,
    ]);
    expect(fetch.mock.calls[1][1].headers).toEqual({
      "Content-Type": "image/svg+xml",
      "Accept-Charset": "UTF-8",
    });
    expect(firstImage.text).toHaveBeenCalledTimes(1);
    expect(lastImage.text).toHaveBeenCalledTimes(1);
  });

  test("requests layer IDs only for SVG batches with the option enabled", async () => {
    fetch.mockResolvedValue(jsonResponse({ images: {} }));
    await FigmaApi.getFigmaFile(fileKey);
    fetch.mockClear();
    FigmaApi.setBatchSize(1);

    const options = { svgIncludeNodeId: true };
    await FigmaApi.downloadGraphicNodes(["1:1", "1:2"], ExportFormat.SVG, 2, options);
    await FigmaApi.downloadGraphicNodes(["1:3"], ExportFormat.PNG, 2, options);
    await FigmaApi.downloadGraphicNodes(["1:4"], ExportFormat.SVG, 1, { svgIncludeNodeId: false });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${endpoint}/images/${fileKey}?ids=1:1&scale=2&format=svg&svg_include_node_id=true`,
      `${endpoint}/images/${fileKey}?ids=1:2&scale=2&format=svg&svg_include_node_id=true`,
      `${endpoint}/images/${fileKey}?ids=1:3&scale=2&format=png`,
      `${endpoint}/images/${fileKey}?ids=1:4&scale=1&format=svg`,
    ]);
  });

  test("returns binary images as ArrayBuffers and uses the requested format and scale", async () => {
    const imageUrl = "https://assets.example.invalid/image.png";
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer;
    const binary = { arrayBuffer: jest.fn().mockResolvedValue(bytes) };
    fetch
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ images: { "2:1": imageUrl } }))
      .mockResolvedValueOnce(binary);
    await FigmaApi.getFigmaFile(fileKey);

    const images = await FigmaApi.downloadGraphicNodes(["2:1"], ExportFormat.PNG, 2);

    expect(images["2:1"]).toBe(bytes);
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      `${endpoint}/images/${fileKey}?ids=2:1&scale=2&format=png`,
      expect.objectContaining({ headers: expect.objectContaining({ "X-Figma-Token": token }) }),
    );
    expect(fetch).toHaveBeenNthCalledWith(3, imageUrl, {
      method: "GET",
      headers: { "Content-Type": "image/png", "Accept-Charset": "UTF-8" },
    });
    expect(binary.arrayBuffer).toHaveBeenCalledTimes(1);
  });

  test("formats the total size of text and binary images", () => {
    const text = "x".repeat(1024);
    const buffer = new ArrayBuffer(512);

    expect(FigmaApi.calculateSize(text)).toBe(1);
    expect(FigmaApi.calculateSize(buffer)).toBe(0.5);
    expect(FigmaApi.calculateTotalSize([text, buffer])).toBe("1.50Kb");
    expect(FigmaApi.calculateTotalSize([])).toBe("0.00Kb");
  });
});
