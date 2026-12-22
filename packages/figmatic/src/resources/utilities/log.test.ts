import { Logger } from "./log";
import { FigmaticEvents, FigmaticSeverity } from "../../types";

describe("Logger", () => {
  afterEach(() => {
    Logger.channel.clearCache(FigmaticEvents.Message);
    jest.restoreAllMocks();
  });

  test("publishes a message with the default severity and timestamp", async () => {
    const timestamp = 123456;
    jest.spyOn(Date, "now").mockReturnValue(timestamp);
    const message = Logger.channel.once(FigmaticEvents.Message);
    Logger.log("Hello World!");

    await expect(message).resolves.toEqual({
      message: "Hello World!",
      severity: FigmaticSeverity.Info,
      timestamp,
    });
  });

  test("preserves explicit severity, timestamp, and data in the published event", async () => {
    const details = { count: 2 };
    const message = Logger.channel.once(FigmaticEvents.Message);

    Logger.log("Processing nodes", FigmaticSeverity.Debug, 42, details);

    await expect(message).resolves.toEqual({
      message: "Processing nodes",
      severity: FigmaticSeverity.Debug,
      timestamp: 42,
      data: details,
    });
  });
});
