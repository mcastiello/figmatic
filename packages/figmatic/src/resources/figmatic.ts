import type { EventOf, SubscriptionConfig, SubscriptionOf } from "@mcastiello/event-bus";
import {
  type DownloadedGraphics,
  ExportFormat,
  type FigmaFile,
  type FigmaLoadOptions,
  FigmaticEvents,
  FigmaticSeverity,
  NodeType,
  type PublishedVariablesFile,
  type VariablesFile,
} from "../types";
import { NodesCollection } from "./nodes-collection";
import { ComponentsCollection } from "./components-collection";
import { TokensCollection } from "./tokens-collection";
import { CollectionParser } from "./utilities/parser";
import { FigmaApi } from "./utilities/api";
import { Logger } from "./utilities/log";
import { ParsedNodesCollection } from "./utilities/maps";
import { Channels, type FigmaticBusDefinition } from "../types/events";
import type { FigmaNode } from "../nodes";
import type { ExportPlugin } from "./parse";
import { parseColors, type WithColorValues } from "./parse/color";

type CachedFigmaFile = {
  file: WithColorValues<FigmaFile>;
  geometry?: FigmaLoadOptions["geometry"];
};

class FigmaLoader {
  private file: string | undefined;
  private branch: string | undefined;
  private pageFilters: (string | RegExp)[] | undefined;
  private geometry: FigmaLoadOptions["geometry"];

  private data: Map<string, CachedFigmaFile> = new Map();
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
    const replaceExisting = this.geometry === "paths" || geometry === "paths";
    this.file = file;
    this.branch = undefined;
    this.pageFilters = pageFilters;
    this.geometry = geometry;

    FigmaApi.setToken(token);

    const start = Date.now();

    Logger.channel.publish(FigmaticEvents.LoadStarted);
    Logger.log(`Load Figma file "${file}" started`, FigmaticSeverity.Info, start);

    if (!this.hasCachedFile(file)) {
      await this.downloadSelectedBranch();
    }

    this.parseFigmaFile(replaceExisting);

    const end = Date.now();

    Logger.channel.publish(FigmaticEvents.LoadCompleted);
    Logger.log(`Loading completed:\n\t- Duration: ${this.getDuration(start, end)}`, FigmaticSeverity.Info, end);
  }

  get selectedBranch() {
    return this.branch || this.file;
  }

  get fileData(): WithColorValues<FigmaFile> | undefined {
    return this.selectedBranch ? this.data.get(this.selectedBranch)?.file : undefined;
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
    const entry = this.data.get(fileName);
    return entry !== undefined && (!this.geometry || entry.geometry === this.geometry);
  }

  private async downloadBranch(fileName: string): Promise<void> {
    const geometry = this.geometry;
    try {
      Logger.channel.publish(FigmaticEvents.BranchDownloadStarted, { branch: fileName });
      Logger.log(`Download of branch "${fileName}" started`, FigmaticSeverity.Debug);

      const data = await FigmaApi.getFigmaFile(fileName, { geometry });

      if (data) {
        if (geometry === "paths" || this.data.get(fileName)?.geometry !== "paths") {
          this.data.set(fileName, { file: parseColors(data), geometry });
        }

        Logger.channel.publish(FigmaticEvents.BranchDownloadCompleted, { branch: fileName });
        Logger.log(`Download of branch "${fileName}" completed`, FigmaticSeverity.Debug);
      } else {
        throw new Error("File not downloaded");
      }
    } catch (error) {
      Logger.channel.publish(FigmaticEvents.BranchDownloadFailed, error as Error);
      Logger.log(`Download of branch "${fileName}" failed`, FigmaticSeverity.Error, Date.now(), { error });
    }

    try {
      Logger.channel.publish(FigmaticEvents.TokensDownloadStarted, { branch: fileName });
      Logger.log(`Download of tokens for "${fileName}" started`, FigmaticSeverity.Debug);

      const localVariables = await FigmaApi.getLocalVariables();

      const publishedVariables = await FigmaApi.getPublishedVariables();

      if (localVariables) {
        this.variables.set(fileName, localVariables);
      }
      if (publishedVariables) {
        this.publishedVariableFiles.set(fileName, publishedVariables);
      }

      Logger.channel.publish(FigmaticEvents.TokensDownloadCompleted, { branch: fileName });
      Logger.log(`Download of tokens for branch "${fileName}" completed`, FigmaticSeverity.Debug);
    } catch (error) {
      Logger.channel.publish(FigmaticEvents.TokensDownloadFailed, error as Error);
      Logger.log(`Download of tokens for branch "${fileName}" failed`, FigmaticSeverity.Error, Date.now(), { error });
    }
  }

  private async downloadSelectedBranch(): Promise<void> {
    if (this.selectedBranch) {
      return this.downloadBranch(this.selectedBranch);
    }
  }

  private parseFigmaFile(replaceExisting = false) {
    if (replaceExisting) {
      this.clear();
      ParsedNodesCollection.clear();
    }

    if (this.selectedBranch) {
      const data = this.fileData;
      const variables = this.variables.get(this.selectedBranch);

      if (data) {
        try {
          const start = Date.now();
          Logger.channel.publish(FigmaticEvents.ParseNodesStarted);
          Logger.log(`Parsing of nodes for "${this.selectedBranch}" started`, FigmaticSeverity.Debug, start, {
            filters: this.pageFilters,
          });

          CollectionParser.parseNodes(data.document, this.pageFilters);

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
    NodesCollection.clear();
    ComponentsCollection.clear();
    TokensCollection.clear();
  }

  async downloadGraphics<Format extends ExportFormat = ExportFormat.SVG>(
    nodes: FigmaNode[],
    format: Format = ExportFormat.SVG as Format,
    scale: number = 1,
  ): Promise<DownloadedGraphics<Format>> {
    if (this.selectedBranch) {
      try {
        const start = Date.now();
        const nodeNames = nodes.map(({ name, id }) => name || id).filter((value): value is string => !!value);
        Logger.channel.publish(FigmaticEvents.GraphicDownloadStarted, {
          nodes: nodeNames,
          format,
          scale,
        });
        Logger.log(`Download of graphic elements started`, FigmaticSeverity.Info, start);
        const nodeIds = nodes.map((node) => node.id).filter((id): id is string => !!id);

        const images = await FigmaApi.downloadGraphicNodes(nodeIds, format, scale);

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
    if (nextBranch && !this.data.get(this.file)?.file.branches?.some(({ name }) => name === nextBranch)) {
      return;
    }

    const branchChanged = nextBranch !== this.branch;
    const includePaths = this.geometry === "paths";
    if (!branchChanged && !includePaths) return;
    this.branch = nextBranch;

    if (this.selectedBranch && !this.hasCachedFile(this.selectedBranch)) {
      const start = Date.now();
      Logger.channel.publish(FigmaticEvents.SwitchBranchStarted, { branch: this.selectedBranch });
      Logger.log(`Switch to branch "${this.selectedBranch}" started`, FigmaticSeverity.Info, start);

      await this.downloadSelectedBranch();

      this.parseFigmaFile(includePaths);

      const end = Date.now();

      Logger.channel.publish(FigmaticEvents.SwitchBranchCompleted, { branch: this.selectedBranch });
      Logger.log(
        `Switch to branch "${this.selectedBranch}" completed: ${this.getDuration(start, end)}`,
        FigmaticSeverity.Info,
        end,
      );
    } else if (branchChanged && includePaths) {
      this.parseFigmaFile(true);
    }
  }

  registerExportPlugin(plugin: ExportPlugin, name = "default") {
    ComponentsCollection.registerExportPlugin(plugin, name);
  }

  async generateExport(pluginName: string = "default"): Promise<Record<string, string>> {
    const plugin = ComponentsCollection.getPlugin(pluginName);

    if (plugin && this.selectedBranch) {
      const start = Date.now();

      Logger.log(`Start parsing nodes`, FigmaticSeverity.Info, start);

      await CollectionParser.generateParsedNodes(plugin);

      const complete = Date.now();
      Logger.log(
        `Parsing of nodes completed\n\t- Total nodes parsed: ${ParsedNodesCollection.size}\n\t- Duration: ${this.getDuration(start, complete)}`,
        FigmaticSeverity.Info,
        complete,
      );

      Logger.log(`Start generating exported files`, FigmaticSeverity.Info, complete);

      const exports = await ComponentsCollection.generateExport(pluginName);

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
