import type { EventOf, SubscriptionConfig, SubscriptionOf } from "@mcastiello/event-bus";
import {
  type DownloadedGraphics,
  ExportFormat,
  type FigmaFile,
  type FigmaLoadOptions,
  FigmaticEvents,
  FigmaticSeverity,
  type GraphicExportOptions,
  NodeType,
  type Paint,
  PaintType,
  type PublishedVariablesFile,
  type VariablesFile,
} from "../types";
import { NodesCollection } from "./nodes-collection";
import { ComponentsCollection } from "./components-collection";
import { setSavedStyleSamples, TokensCollection } from "./tokens-collection";
import { CollectionParser } from "./utilities/parser";
import { scopeFileToPages } from "./utilities/page-scope";
import { collectSavedStyleSamples, type SavedStyleSamples } from "./utilities/saved-style-samples";
import { FigmaApi } from "./utilities/api";
import { Logger } from "./utilities/log";
import { ParsedNodesCollection } from "./utilities/maps";
import { Channels, type FigmaticBusDefinition } from "../types/events";
import type { FigmaNode } from "../nodes";
import type { ExportPlugin } from "./parse";
import { parseColors, type WithColorValues } from "./parse/color";

type CachedFigmaFile = {
  file: WithColorValues<FigmaFile>;
  styleSamples: SavedStyleSamples;
  geometry?: FigmaLoadOptions["geometry"];
};

class FigmaLoader {
  private file: string | undefined;
  private branch: string | undefined;
  private pageFilters: (string | RegExp)[] | undefined;
  private geometry: FigmaLoadOptions["geometry"];

  readonly #data = new Map<string, CachedFigmaFile>();
  private activeFile: WithColorValues<FigmaFile> | undefined;
  #imageFills: Promise<ReadonlyMap<string, string>> | undefined;
  private loadVersion = 0;
  private variables: Map<string, VariablesFile> = new Map();
  private publishedVariableFiles: Map<string, PublishedVariablesFile> = new Map();

  private getDuration(start: number, end: number): string {
    const duration = end - start;
    const minutes = Math.floor(duration / 1000 / 60)
      .toString()
      .padStart(2, "0");
    const seconds = Math.floor((duration / 1000) % 60)
      .toString()
      .padStart(2, "0");
    const ms = Math.floor(duration % 1000)
      .toString()
      .padStart(3, "0");

    return `${minutes}:${seconds}.${ms}`;
  }

  subscribe<Event extends EventOf<FigmaticBusDefinition, Channels.Figmatic>>(
    event: Event,
    subscription: SubscriptionOf<FigmaticBusDefinition, Channels.Figmatic, Event>,
    options?: SubscriptionConfig,
  ): () => void {
    return Logger.channel.subscribe(event, subscription, options);
  }

  async load(
    file: string,
    token: string,
    pageFilters?: (string | RegExp)[],
    { geometry }: FigmaLoadOptions = {},
  ): Promise<void> {
    this.clear();
    const version = this.loadVersion;
    this.file = file;
    this.branch = undefined;
    this.pageFilters = pageFilters?.slice();
    this.geometry = geometry;

    FigmaApi.setToken(token);

    const start = Date.now();

    Logger.channel.publish(FigmaticEvents.LoadStarted);
    Logger.log(`Load Figma file "${file}" started`, FigmaticSeverity.Info, start);

    if (!this.hasCachedFile(file)) {
      await this.downloadBranch(file, version);
    }
    if (version !== this.loadVersion) return;

    this.parseFigmaFile();

    const end = Date.now();

    Logger.channel.publish(FigmaticEvents.LoadCompleted);
    Logger.log(`Loading completed:\n\t- Duration: ${this.getDuration(start, end)}`, FigmaticSeverity.Info, end);
  }

  get selectedBranch() {
    return this.branch || this.file;
  }

  get fileData(): WithColorValues<FigmaFile> | undefined {
    return this.activeFile;
  }

  get publishedVariables(): PublishedVariablesFile | undefined {
    return this.selectedBranch ? this.publishedVariableFiles.get(this.selectedBranch) : undefined;
  }

  get graphicBatchSize() {
    return FigmaApi.getBatchSize();
  }

  set graphicBatchSize(batchSize: number) {
    FigmaApi.setBatchSize(batchSize);
  }

  private hasCachedFile(fileName: string): boolean {
    const entry = this.#data.get(fileName);
    return entry !== undefined && (!this.geometry || entry.geometry === this.geometry);
  }

  private async downloadBranch(fileName: string, version: number): Promise<void> {
    const geometry = this.geometry;
    let entry: CachedFigmaFile | undefined;
    try {
      Logger.channel.publish(FigmaticEvents.BranchDownloadStarted, { branch: fileName });
      Logger.log(`Download of branch "${fileName}" started`, FigmaticSeverity.Debug);

      const data = await FigmaApi.getFigmaFile(fileName, { geometry });
      if (version !== this.loadVersion) return;

      if (data) {
        if (geometry === "paths" || this.#data.get(fileName)?.geometry !== "paths") {
          entry = { file: parseColors(data), styleSamples: collectSavedStyleSamples(data), geometry };
        }

        Logger.channel.publish(FigmaticEvents.BranchDownloadCompleted, { branch: fileName });
        Logger.log(`Download of branch "${fileName}" completed`, FigmaticSeverity.Debug);
      } else {
        throw new Error("File not downloaded");
      }
    } catch (error) {
      if (version !== this.loadVersion) return;
      Logger.channel.publish(FigmaticEvents.BranchDownloadFailed, error as Error);
      Logger.log(`Download of branch "${fileName}" failed`, FigmaticSeverity.Error, Date.now(), { error });
    }

    try {
      Logger.channel.publish(FigmaticEvents.TokensDownloadStarted, { branch: fileName });
      Logger.log(`Download of tokens for "${fileName}" started`, FigmaticSeverity.Debug);

      const localVariables = await FigmaApi.getLocalVariables();
      if (version !== this.loadVersion) return;

      const publishedVariables = await FigmaApi.getPublishedVariables();
      if (version !== this.loadVersion) return;

      if (localVariables) {
        this.variables.set(fileName, localVariables);
      }
      if (publishedVariables) {
        this.publishedVariableFiles.set(fileName, publishedVariables);
      }

      Logger.channel.publish(FigmaticEvents.TokensDownloadCompleted, { branch: fileName });
      Logger.log(`Download of tokens for branch "${fileName}" completed`, FigmaticSeverity.Debug);
    } catch (error) {
      if (version !== this.loadVersion) return;
      Logger.channel.publish(FigmaticEvents.TokensDownloadFailed, error as Error);
      Logger.log(`Download of tokens for branch "${fileName}" failed`, FigmaticSeverity.Error, Date.now(), { error });
    }

    if (entry) this.#data.set(fileName, entry);
  }

  private parseFigmaFile() {
    if (this.selectedBranch) {
      const cached = this.#data.get(this.selectedBranch);
      const variables = this.variables.get(this.selectedBranch);

      if (cached) {
        const data = scopeFileToPages(cached.file, this.pageFilters);
        this.activeFile = data;
        FigmaApi.setFile(this.selectedBranch);
        try {
          const start = Date.now();
          Logger.channel.publish(FigmaticEvents.ParseNodesStarted);
          Logger.log(`Parsing of nodes for "${this.selectedBranch}" started`, FigmaticSeverity.Debug, start, {
            filters: this.pageFilters,
          });

          CollectionParser.parseNodes(data.document);

          const end = Date.now();
          Logger.channel.publish(FigmaticEvents.ParseNodesCompleted);
          Logger.log(
            `Parsing of nodes for "${this.selectedBranch}" completed:\n\t- Total nodes: ${NodesCollection.size}\n\t- Pages: ${NodesCollection.getByType(NodeType.Canvas).length}\n\t- Duration: ${this.getDuration(start, end)}`,
            FigmaticSeverity.Info,
            end,
            { filters: this.pageFilters },
          );
        } catch (error) {
          Logger.channel.publish(FigmaticEvents.ParseNodesFailed, error as Error);
          Logger.log(
            `Parsing of nodes for branch "${this.selectedBranch}" failed`,
            FigmaticSeverity.Error,
            Date.now(),
            { error },
          );
        }

        try {
          Logger.channel.publish(FigmaticEvents.ParseComponentsStarted);
          Logger.log(`Parsing of components for "${this.selectedBranch}" started`, FigmaticSeverity.Debug);

          CollectionParser.parseComponents(this.selectedBranch, data.componentSets, data.components);

          Logger.channel.publish(FigmaticEvents.ParseComponentsCompleted);
          Logger.log(
            `Parsing of components for "${this.selectedBranch}" completed:\n\t- Total components: ${ComponentsCollection.size}`,
          );
        } catch (error) {
          Logger.channel.publish(FigmaticEvents.ParseComponentsFailed, error as Error);
          Logger.log(
            `Parsing of components for branch "${this.selectedBranch}" failed`,
            FigmaticSeverity.Error,
            Date.now(),
            { error },
          );
        }

        try {
          Logger.channel.publish(FigmaticEvents.ParseTokensStarted);
          Logger.log(`Parsing of tokens for "${this.selectedBranch}" started`, FigmaticSeverity.Debug);

          CollectionParser.parseTokens(variables, data.styles);
          setSavedStyleSamples(cached.styleSamples);

          Logger.channel.publish(FigmaticEvents.ParseTokensCompleted);
          Logger.log(
            `Parsing of tokens for "${this.selectedBranch}" completed:\n\t- Total tokens: ${TokensCollection.size}\n\t- Collections: ${TokensCollection.getCollections().length}\n\t- Styles: ${TokensCollection.getStyles().length}`,
            FigmaticSeverity.Info,
          );
        } catch (error) {
          Logger.channel.publish(FigmaticEvents.ParseTokensFailed, error as Error);
          Logger.log(
            `Parsing of tokens for branch "${this.selectedBranch}" failed`,
            FigmaticSeverity.Error,
            Date.now(),
            { error },
          );
        }
      }
    }
  }

  clear() {
    this.loadVersion++;
    this.activeFile = undefined;
    this.#imageFills = undefined;
    NodesCollection.clear();
    ComponentsCollection.clear();
    ParsedNodesCollection.clear();
    TokensCollection.clear();
  }

  async downloadImageFills(): Promise<ReadonlyMap<string, string>> {
    const file = this.selectedBranch;
    if (!file || !this.fileData) return new Map();

    const version = this.loadVersion;
    if (!this.#imageFills) {
      const refs = new Set<string>();
      for (const { definition } of NodesCollection.values()) {
        const { fills, background } = definition as { fills?: Paint[]; background?: Paint[] };
        for (const paint of fills?.length ? fills : (background ?? [])) {
          if (paint.type === PaintType.Image && paint.imageRef && paint.visible !== false && paint.opacity !== 0) {
            refs.add(paint.imageRef);
          }
        }
      }

      this.#imageFills = FigmaApi.downloadImageFills(file, [...refs].sort());
    }

    const images = await this.#imageFills;
    return version === this.loadVersion ? images : new Map();
  }

  async downloadGraphics<Format extends ExportFormat = ExportFormat.SVG>(
    nodes: FigmaNode[],
    format: Format = ExportFormat.SVG as Format,
    scale: number = 1,
    options?: GraphicExportOptions,
  ): Promise<DownloadedGraphics<Format>> {
    const selected = this.pageFilters?.length ? nodes.filter(({ id }) => NodesCollection.has(id)) : nodes;
    if (this.fileData && selected.length) {
      try {
        const start = Date.now();
        const nodeNames = selected.map(({ name, id }) => name || id).filter((value): value is string => !!value);
        Logger.channel.publish(FigmaticEvents.GraphicDownloadStarted, {
          nodes: nodeNames,
          format,
          scale,
        });
        Logger.log(`Download of graphic elements started`, FigmaticSeverity.Info, start);
        const nodeIds = selected.map((node) => node.id).filter((id): id is string => !!id);

        const images = await FigmaApi.downloadGraphicNodes(nodeIds, format, scale, options);

        const end = Date.now();
        Logger.channel.publish(FigmaticEvents.GraphicDownloadCompleted, {
          nodes: nodeNames,
          format,
          scale,
        });
        Logger.log(
          `Download of graphic elements completed:\n\t- Total downloads: ${Object.keys(images).length}\n\t- Duration: ${this.getDuration(start, end)}\n\t- Total Size: ${FigmaApi.calculateTotalSize(Object.values(images))}`,
          FigmaticSeverity.Info,
          start,
        );

        return images;
      } catch (error) {
        Logger.channel.publish(FigmaticEvents.GraphicDownloadFailed, error as Error);
        Logger.log(`Download of graphic elements failed`, FigmaticSeverity.Error, Date.now(), { error });
      }
    }
    return {};
  }

  async selectBranch(branch?: string): Promise<void> {
    if (!this.file) return;
    const nextBranch = branch || undefined;
    if (nextBranch && !this.#data.get(this.file)?.file.branches?.some(({ name }) => name === nextBranch)) {
      return;
    }

    const key = nextBranch ?? this.file;
    const cached = this.hasCachedFile(key);
    if (nextBranch === this.branch && cached && this.fileData) return;

    this.clear();
    const version = this.loadVersion;
    this.branch = nextBranch;
    const start = cached ? undefined : Date.now();
    if (start !== undefined) {
      Logger.channel.publish(FigmaticEvents.SwitchBranchStarted, { branch: key });
      Logger.log(`Switch to branch "${key}" started`, FigmaticSeverity.Info, start);
      await this.downloadBranch(key, version);
      if (version !== this.loadVersion) return;
    }

    this.parseFigmaFile();

    if (start !== undefined) {
      const end = Date.now();
      Logger.channel.publish(FigmaticEvents.SwitchBranchCompleted, { branch: key });
      Logger.log(`Switch to branch "${key}" completed: ${this.getDuration(start, end)}`, FigmaticSeverity.Info, end);
    }
  }

  registerExportPlugin(plugin: ExportPlugin, name = "default") {
    ComponentsCollection.registerExportPlugin(plugin, name);
  }

  async generateExport(pluginName: string = "default"): Promise<Record<string, string>> {
    const plugin = ComponentsCollection.getPlugin(pluginName);

    if (plugin && this.fileData) {
      const version = this.loadVersion;
      const isCurrent = () => version === this.loadVersion;
      const start = Date.now();

      Logger.log(`Start parsing nodes`, FigmaticSeverity.Info, start);

      await CollectionParser.generateParsedNodes(plugin, isCurrent);
      if (!isCurrent()) return {};

      const complete = Date.now();
      Logger.log(
        `Parsing of nodes completed\n\t- Total nodes parsed: ${ParsedNodesCollection.size}\n\t- Duration: ${this.getDuration(start, complete)}`,
        FigmaticSeverity.Info,
        complete,
      );

      Logger.log(`Start generating exported files`, FigmaticSeverity.Info, complete);

      const exports = await ComponentsCollection.generateExport(pluginName, isCurrent);
      if (!isCurrent()) return {};

      const end = Date.now();
      Logger.log(
        `Export completed\n\t- Total files generated: ${Object.values(exports).length}\n\t- Duration: ${this.getDuration(complete, end)}`,
        FigmaticSeverity.Info,
        end,
      );

      return exports;
    }
    return {};
  }
}

export const Figmatic = new FigmaLoader();
