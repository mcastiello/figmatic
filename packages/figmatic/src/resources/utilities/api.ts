import type { GetImageFillsResponse } from "@figma/rest-api-spec";
import {
  type DownloadedGraphics,
  type ExportFile,
  ExportFormat,
  type FigmaFile,
  type FigmaLoadOptions,
  FigmaticSeverity,
  type GraphicExportOptions,
  type PublishedVariablesFile,
  type VariablesFile,
} from "../../types";
import { GRAPHIC_RESPONSE_TYPES } from "../../types/constants";
import { Logger } from "./log";

const FIGMA_ENDPOINT = "https://api.figma.com/v1";
const rasterMimeTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"]);

async function rasterDataUrl(link: string | undefined): Promise<string | undefined> {
  if (!link) return;
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" || url.username || url.password) return;

    const image = await fetch(url.href, { credentials: "omit", redirect: "error" });
    const mime = image.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (!image.ok || !mime || !rasterMimeTypes.has(mime)) return;

    const bytes = new Uint8Array(await image.arrayBuffer());
    if (!bytes.length) return;
    const chunks: string[] = [];
    const size = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += size) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + size)));
    }
    return `data:${mime};base64,${btoa(chunks.join(""))}`;
  } catch {
    // A missing image should not prevent the rest of the Figma export.
  }
}

class Api {
  private token: string | undefined;
  private fileName: string | undefined;
  private batchSize: number = 25;

  setToken(token: string) {
    this.token = token;
  }

  setFile(fileName: string) {
    this.fileName = fileName;
  }

  setBatchSize(batchSize: number) {
    this.batchSize = batchSize;
  }

  getBatchSize() {
    return this.batchSize;
  }

  async getFigmaFile(fileName: string, { geometry }: FigmaLoadOptions = {}): Promise<FigmaFile | undefined> {
    if (this.token) {
      this.fileName = fileName;
      const query = geometry === "paths" ? "?geometry=paths" : "";
      const file = await fetch(`${FIGMA_ENDPOINT}/files/${this.fileName}${query}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept-Charset": "UTF-8",
          "X-Figma-Token": this.token,
        },
      });

      if (!file.ok) {
        throw new Error(`Figma file request failed with HTTP ${file.status}`);
      }

      return await file.json();
    }
  }

  async getLocalVariables(): Promise<VariablesFile | undefined> {
    if (this.token) {
      const variablesFile = await fetch(`${FIGMA_ENDPOINT}/files/${this.fileName}/variables/local`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept-Charset": "UTF-8",
          "X-Figma-Token": this.token,
        },
      });

      if (variablesFile.ok) {
        return await variablesFile.json();
      }
    }
  }

  async getPublishedVariables(): Promise<PublishedVariablesFile | undefined> {
    if (this.token) {
      const variablesFile = await fetch(`${FIGMA_ENDPOINT}/files/${this.fileName}/variables/published`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Accept-Charset": "UTF-8",
          "X-Figma-Token": this.token,
        },
      });

      if (variablesFile.ok) {
        return await variablesFile.json();
      }
    }
  }

  async downloadImageFills(fileName: string, refs: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const images = new Map<string, string>();
    if (!this.token || !refs.length) return images;
    try {
      const response = await fetch(`${FIGMA_ENDPOINT}/files/${encodeURIComponent(fileName)}/images`, {
        headers: { "X-Figma-Token": this.token },
        redirect: "error",
      });
      if (!response.ok) return images;

      const links: GetImageFillsResponse = await response.json();
      const available = links.meta?.images;
      if (!available) return images;
      const batchSize = Math.max(1, this.batchSize);
      for (let offset = 0; offset < refs.length; offset += batchSize) {
        const batch = refs.slice(offset, offset + batchSize);
        const files = await Promise.all(batch.map((ref) => rasterDataUrl(available[ref])));
        batch.forEach((ref, index) => {
          const image = files[index];
          if (image) images.set(ref, image);
        });
      }
    } catch {
      // Do not leak signed image URLs from network errors.
    }
    return images;
  }

  calculateSize(image: string | ArrayBuffer): number {
    return (image instanceof ArrayBuffer ? image.byteLength : image.length) / 1024;
  }

  calculateTotalSize(images: (string | ArrayBuffer)[]): string {
    return `${images.reduce((total, image) => total + this.calculateSize(image), 0).toFixed(2)}Kb`;
  }

  private async downloadBatchOfGraphicNodes<Format extends ExportFormat = ExportFormat.SVG>(
    nodeIds: string[],
    format: Format = ExportFormat.SVG as Format,
    scale = 1,
    { svgIncludeNodeId }: GraphicExportOptions = {},
  ): Promise<DownloadedGraphics<Format>> {
    const images: DownloadedGraphics<Format> = {};

    if (this.token) {
      Logger.log(`Creating export for ${nodeIds.length} graphic nodes`, FigmaticSeverity.Debug);
      const svgOptions = format === ExportFormat.SVG && svgIncludeNodeId ? "&svg_include_node_id=true" : "";
      const response = await fetch(
        `${FIGMA_ENDPOINT}/images/${this.fileName}?ids=${nodeIds}&scale=${scale}&format=${format}${svgOptions}`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "Accept-Charset": "UTF-8",
            "X-Figma-Token": this.token,
          },
        },
      );

      Logger.log(`Export created`, FigmaticSeverity.Debug);

      const imageLinks: ExportFile = await response.json();

      Logger.log(`Preparing download of ${Object.keys(imageLinks).length} image files`, FigmaticSeverity.Debug);

      for (const [id, url] of Object.entries(imageLinks.images)) {
        Logger.log(`Download of file ${url}`, FigmaticSeverity.Debug);
        if (url) {
          const image = await fetch(url, {
            method: "GET",
            headers: {
              "Content-Type": GRAPHIC_RESPONSE_TYPES[format],
              "Accept-Charset": "UTF-8",
            },
          });

          images[id] = (
            format === ExportFormat.SVG ? await image.text() : await image.arrayBuffer()
          ) as (typeof images)[string];
          Logger.log(`Download completed: ${this.calculateTotalSize([images[id]])}`, FigmaticSeverity.Debug);
        }
      }
    }
    return images;
  }

  async downloadGraphicNodes<Format extends ExportFormat = ExportFormat.SVG>(
    nodeIds: string[],
    format: Format = ExportFormat.SVG as Format,
    scale = 1,
    options?: GraphicExportOptions,
  ): Promise<DownloadedGraphics<Format>> {
    let images: DownloadedGraphics<Format> = {};

    if (this.token) {
      const batches: string[][] = [];

      while (nodeIds.length > 0) {
        batches.push(nodeIds.splice(0, this.batchSize));
      }

      Logger.log(`Graphic nodes will be downloaded in ${batches.length} batches`, FigmaticSeverity.Debug);

      for (let i = 0; i < batches.length; i++) {
        Logger.log(`Start exporting batch ${i + 1} of ${batches.length}...`, FigmaticSeverity.Debug);
        const downloadedImages = await this.downloadBatchOfGraphicNodes(batches[i], format, scale, options);

        images = { ...images, ...downloadedImages };
      }
    }
    return images;
  }
}

export const FigmaApi = new Api();
