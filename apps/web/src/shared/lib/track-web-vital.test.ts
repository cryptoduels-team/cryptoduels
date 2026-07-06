/** track-web-vital.test.ts — Core Web Vitals tracking with threshold ratings.
 *  Verifies LCP/INP/CLS thresholds, rating assignment, callback invocation,
 *  and graceful handling of unknown metric names. */

import { describe, expect, it, vi } from "vitest";
import { rateWebVital, trackWebVital } from "@/shared/lib/track-web-vital";

describe("rateWebVital", () => {
  it("rates LCP as good when value < 2500ms", () => {
    expect(rateWebVital("LCP", 1200)).toBe("good");
    expect(rateWebVital("LCP", 2499)).toBe("good");
  });

  it("rates LCP as needs-improvement when 2500ms <= value < 4000ms", () => {
    expect(rateWebVital("LCP", 2500)).toBe("needs-improvement");
    expect(rateWebVital("LCP", 3999)).toBe("needs-improvement");
  });

  it("rates LCP as poor when value >= 4000ms", () => {
    expect(rateWebVital("LCP", 4000)).toBe("poor");
    expect(rateWebVital("LCP", 8000)).toBe("poor");
  });

  it("rates INP as good when value < 200ms", () => {
    expect(rateWebVital("INP", 100)).toBe("good");
    expect(rateWebVital("INP", 199)).toBe("good");
  });

  it("rates INP as poor when value >= 500ms", () => {
    expect(rateWebVital("INP", 500)).toBe("poor");
    expect(rateWebVital("INP", 1000)).toBe("poor");
  });

  it("rates CLS as good when value < 0.1", () => {
    expect(rateWebVital("CLS", 0.05)).toBe("good");
    expect(rateWebVital("CLS", 0.09)).toBe("good");
  });

  it("rates CLS as poor when value >= 0.25", () => {
    expect(rateWebVital("CLS", 0.25)).toBe("poor");
    expect(rateWebVital("CLS", 0.5)).toBe("poor");
  });

  it("returns needs-improvement for unknown metric names", () => {
    expect(rateWebVital("FCP", 1800)).toBe("needs-improvement");
    expect(rateWebVital("TTFB", 500)).toBe("needs-improvement");
  });

  it("accepts custom thresholds override", () => {
    const custom = rateWebVital("FCP", 500, { FCP: { good: 1000, poor: 3000 } });
    expect(custom).toBe("good");
    const needsWork = rateWebVital("FCP", 2000, { FCP: { good: 1000, poor: 3000 } });
    expect(needsWork).toBe("needs-improvement");
    const poor = rateWebVital("FCP", 3500, { FCP: { good: 1000, poor: 3000 } });
    expect(poor).toBe("poor");
  });

  it("uses default thresholds when custom thresholds don't include the metric", () => {
    const result = rateWebVital("LCP", 3500, { FCP: { good: 1000, poor: 3000 } });
    expect(result).toBe("needs-improvement");
  });
});

describe("trackWebVital", () => {
  it("calls callback with rated metric", () => {
    const cb = vi.fn();
    trackWebVital(
      { name: "LCP", value: 3000, id: "v1-1234567890-1" },
      cb,
    );
    expect(cb).toHaveBeenCalledWith({
      name: "LCP",
      value: 3000,
      id: "v1-1234567890-1",
      rating: "needs-improvement",
    });
  });

  it("does not throw when callback is not provided", () => {
    expect(() => {
      trackWebVital({ name: "CLS", value: 0.05, id: "cls-1" });
    }).not.toThrow();
  });

  it("produces structured JSON log entry for production analytics", () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    trackWebVital({ name: "INP", value: 150, id: "inp-1" });
    expect(logSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(logSpy.mock.calls[0][0] as string);
    expect(logged).toMatchObject({
      event: "web-vital",
      name: "INP",
      value: 150,
      rating: "good",
    });
    logSpy.mockRestore();
  });
});
