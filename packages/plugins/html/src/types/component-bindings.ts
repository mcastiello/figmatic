export type FigmaticTextBinding = {
  attribute: string;
  targets: readonly { id: string; target: "text" | "placeholder" | "value"; value?: string }[];
  defaults?: Readonly<Record<number, string | undefined>>;
};

export type FigmaticInstanceAttributes = Readonly<
  Record<number, Readonly<Record<string, Readonly<Record<string, string>>>>>
>;

export type FigmaticPaintBinding = {
  layer: string;
  property: "background" | "color" | "fill" | "stroke";
};
