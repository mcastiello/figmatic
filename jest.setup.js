Object.defineProperty(globalThis, "crypto", {
  value: {
    randomUUID: jest.fn(() => Math.round(Math.random() * 100000000000).toString()),
  },
});

// jsdom can expose attachInternals without implementing form association.
const internals = globalThis.ElementInternals?.prototype;
if (
  globalThis.HTMLElement &&
  (typeof internals?.setFormValue !== "function" || typeof internals?.setValidity !== "function")
) {
  delete globalThis.HTMLElement.prototype.attachInternals;
}
