export type IndexEntry = {
  type: string;
  title?: string;
  name?: string;
  tags?: readonly string[];
};

export type Indexer<Options, Entry extends IndexEntry> = {
  test: RegExp;
  /**
   * Reads the stories declared in one source file.
   * @param {string} filename Story source file.
   * @param {Options} options Storybook indexing options.
   * @returns {Promise<Entry[]>} Story entries from the source.
   */
  createIndex(filename: string, options: Options): Promise<Entry[]>;
};
