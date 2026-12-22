import type { IndexEntry, Indexer } from "../types";

const visualPrefix = "Visuals/";

/**
 * Move generated visual stories into a sidebar folder while keeping their original CSF IDs.
 *
 * @param {readonly Indexer<Options, Entry>[]} indexers Storybook indexers to wrap.
 * @returns {Promise<Indexer<Options, Entry>[]>} Indexers with grouped Figmatic visual stories.
 */
export async function groupFigmaticVisuals<Options, Entry extends IndexEntry>(
  indexers: readonly Indexer<Options, Entry>[],
): Promise<Indexer<Options, Entry>[]> {
  return indexers.map((indexer) => ({
    ...indexer,
    /**
     * Read the existing entries and group only generated Figmatic visual stories.
     *
     * @param {string} filename Story source file.
     * @param {Options} options Options forwarded to the existing indexer.
     * @returns {Promise<Entry[]>} Story entries with the visual titles and names updated.
     */
    async createIndex(filename, options) {
      const entries = await indexer.createIndex(filename, options);
      return entries.map((entry) => {
        if (
          entry.type !== "story" ||
          !entry.title ||
          !entry.name?.startsWith(visualPrefix) ||
          !entry.tags?.includes("figmatic-visual")
        ) {
          return entry;
        }

        return {
          ...entry,
          title: `${entry.title}/Visuals`,
          name: entry.name.slice(visualPrefix.length),
        };
      });
    },
  }));
}
