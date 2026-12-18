import { ExportFormat, FigmaticSeverity, type ParsedComponent } from "../../types";
import { FigmaApi } from "../utilities/api";
import { Logger } from "../utilities/log";
import { GraphicParser } from "./parser";

class TestGraphicParser extends GraphicParser {
  async parse(): Promise<ParsedComponent> {
    return { styles: { name: "Graphic", rules: {} }, markup: { tag: "svg" } };
  }

  readSvg(id: string, scale?: number) {
    return this.getSvgData(id, scale);
  }

  readImage(id: string, format: ExportFormat.JPG | ExportFormat.PNG, scale?: number) {
    return this.getImageData(id, format, scale);
  }
}

describe("GraphicParser", () => {
  const parser = new TestGraphicParser();

  afterEach(() => jest.restoreAllMocks());

  test("downloads SVG markup at the default or requested scale", async () => {
    const markup = "<svg />";
    const download = jest.spyOn(FigmaApi, "downloadGraphicNodes").mockResolvedValue({ graphic: markup });

    await expect(parser.readSvg("graphic")).resolves.toBe(markup);
    await expect(parser.readSvg("graphic", 2)).resolves.toBe(markup);

    expect(download).toHaveBeenNthCalledWith(1, ["graphic"], ExportFormat.SVG, 1);
    expect(download).toHaveBeenNthCalledWith(2, ["graphic"], ExportFormat.SVG, 2);
  });

  test.each([ExportFormat.JPG, ExportFormat.PNG] as const)("downloads %s image data in binary form", async (format) => {
    const data = new Uint8Array([5, 10]).buffer;
    const download = jest.spyOn(FigmaApi, "downloadGraphicNodes").mockResolvedValue({ graphic: data });

    await expect(parser.readImage("graphic", format, 3)).resolves.toBe(data);

    expect(download).toHaveBeenCalledWith(["graphic"], format, 3);
  });

  test("ignores missing and unexpected graphic formats", async () => {
    jest
      .spyOn(FigmaApi, "downloadGraphicNodes")
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ graphic: new ArrayBuffer(4) })
      .mockResolvedValueOnce({ graphic: "<svg />" });

    await expect(parser.readSvg("missing")).resolves.toBeUndefined();
    await expect(parser.readSvg("graphic")).resolves.toBeUndefined();
    await expect(parser.readImage("graphic", ExportFormat.PNG)).resolves.toBeUndefined();
  });

  test("reports failed graphic downloads with their original error", async () => {
    const error = new Error("Download failed");
    jest.spyOn(FigmaApi, "downloadGraphicNodes").mockRejectedValue(error);
    const log = jest.spyOn(Logger, "log");

    await expect(parser.readSvg("vector")).resolves.toBeUndefined();
    await expect(parser.readImage("raster", ExportFormat.JPG)).resolves.toBeUndefined();

    expect(log).toHaveBeenNthCalledWith(
      1,
      'Download of graphic node "vector" failed',
      FigmaticSeverity.Error,
      expect.any(Number),
      { error },
    );
    expect(log).toHaveBeenNthCalledWith(
      2,
      'Download of graphic node "raster" failed',
      FigmaticSeverity.Error,
      expect.any(Number),
      { error },
    );
  });
});
