export interface FigmaticComponentsOptions {
  /** Directory containing the HTML plugin output. Paths are relative to the Rolldown working directory. */
  componentsDir: string;
  /** Name used to report the components' public package import paths. */
  packageName?: string;
  /** Receives one size report per output. Defaults to console.log. */
  log?: (message: string) => void;
}

export interface FigmaticBuildIdentifiers {
  /** Generated data attributes by their original names. */
  attributes: Readonly<Record<string, string>>;
  /** CSS custom properties by their original names. */
  customProperties: Readonly<Record<string, string>>;
  /** Authored variant and child enum values defined by this component. */
  enumValues: Readonly<Record<string, string>>;
  /** Authored variant host class names mapped to their compact class names. */
  variantClasses: Readonly<Record<string, string>>;
}

export interface ComponentAliases {
  attributes: ReadonlyMap<string, string>;
  customProperties: ReadonlyMap<string, string>;
  enumValues: ReadonlyMap<string, string>;
}
