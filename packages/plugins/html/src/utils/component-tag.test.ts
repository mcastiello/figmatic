import { getComponentTag } from "./component-tag";
import { getComponentTag as runtimeGetComponentTag } from "../component";

test("builds a readable kebab-case tag for release versions", () => {
  expect(getComponentTag("ProductLibraryCountryTile", "2.4.6")).toBe("product-library-country-tile-v2-4-6");
  expect(runtimeGetComponentTag).toBe(getComponentTag);
});

test("keeps prereleases and metadata distinct after normalization", () => {
  const alpha = getComponentTag("Demo", "1.2.3-beta+X");
  const lowerCase = getComponentTag("Demo", "1.2.3-beta+x");

  expect(alpha).toMatch(/^demo-v1-2-3-beta-x-x-[a-f0-9-]+$/);
  expect(lowerCase).not.toBe(alpha);
});
