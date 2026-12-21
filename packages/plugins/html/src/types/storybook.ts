export type EditableText = {
  id: string;
  attribute: string;
  label: string;
  value: string;
  target: "text" | "placeholder" | "value";
  instances?: string[];
};

export type StorySelections = Record<string, readonly string[]>;

export type StoryInstance = {
  slot: string;
  name: string;
  occurrence: number;
  component: string;
  selections: StorySelections;
};

export type StoryComponent = {
  defaults: StorySelections;
  choices: StorySelections;
  variantAttributes?: Readonly<Record<string, string>>;
  variants: {
    selections?: StorySelections;
    authoredSelections?: StorySelections;
    texts: EditableText[];
    instances: StoryInstance[];
  }[];
};

export type HtmlComponentDescription = {
  name: string;
  pageName?: string;
  displayName?: string;
  playground?: { root: string; components: Record<string, StoryComponent> };
  module: string;
  className: string;
  tagName: string;
  variantAttributes?: Readonly<Record<string, string>>;
  background?: Readonly<Record<string, string>>;
  backgroundModes?: string;
  variants: {
    name: string;
    selections: StorySelections;
    texts: EditableText[];
    modes?: string;
    visual?: number;
    fillSize?: { width?: number; height?: number };
    size?: { width?: number; height?: number };
  }[];
};
