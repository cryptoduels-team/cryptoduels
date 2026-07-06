import { describe, it, expect } from "vitest";
import {
  createResolvablePromise,
  usePromiseOrThrow,
} from "./use-promise";

describe("createResolvablePromise", () => {
  it("returns an object with promise, resolve, and reject", () => {
    const result = createResolvablePromise<string>();
    expect(result).toHaveProperty("promise");
    expect(result).toHaveProperty("resolve");
    expect(result).toHaveProperty("reject");
    expect(result.promise).toBeInstanceOf(Promise);
    expect(typeof result.resolve).toBe("function");
    expect(typeof result.reject).toBe("function");
  });

  it("resolves with value when resolve is called", async () => {
    const { promise, resolve } = createResolvablePromise<string>();
    resolve("hello");
    await expect(promise).resolves.toBe("hello");
  });

  it("rejects with error when reject is called", async () => {
    const { promise, reject } = createResolvablePromise<string>();
    reject(new Error("failed"));
    await expect(promise).rejects.toThrow("failed");
  });

  it("resolves with undefined by default (no-arg resolve)", async () => {
    const { promise, resolve } = createResolvablePromise<void>();
    resolve();
    await expect(promise).resolves.toBeUndefined();
  });

  it("supports multiple resolve calls without error (idempotent)", async () => {
    const { promise, resolve } = createResolvablePromise<number>();
    resolve(1);
    resolve(2);
    await expect(promise).resolves.toBe(1);
  });
});

describe("usePromiseOrThrow", () => {
  it("returns data when promise resolves", async () => {
    const promise = Promise.resolve(42);
    const result = await usePromiseOrThrow(promise);
    expect(result).toBe(42);
  });

  it("returns null when promise rejects", async () => {
    const promise = Promise.reject(new Error("failed"));
    const result = await usePromiseOrThrow(promise);
    expect(result).toBeNull();
  });

  it("returns null for rejected promise with non-error reason", async () => {
    const promise = Promise.reject("string error");
    const result = await usePromiseOrThrow(promise);
    expect(result).toBeNull();
  });

  it("returns typed data for resolved promise of strings", async () => {
    const promise = Promise.resolve("hello");
    const result = await usePromiseOrThrow(promise);
    expect(result).toBe("hello");
  });
});
