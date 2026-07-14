import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

vi.mock("next/error", () => ({
  unstable_catchError: (Component: React.ComponentType) => Component,
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    QueryErrorResetBoundary: ({
      children,
    }: {
      children: (props: { reset: () => void }) => ReactNode;
    }) => children({ reset: vi.fn() }),
  };
});

import { QueryBoundary, QueryErrorFallback, createErrorFallback } from "./query-error-boundary";

function renderFallback(props: { title?: string; retry?: () => void }) {
  const retry = props.retry ?? vi.fn();
  function Wrapper() {
    return QueryErrorFallback(
      { title: props.title },
      { error: new Error('test'), reset: vi.fn(), unstable_retry: retry },
    ) as ReactNode;
  }
  return { retry, ...render(<Wrapper />) };
}

describe("QueryBoundary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is a React component (function)", () => {
    expect(typeof QueryBoundary).toBe("function");
  });
});

describe("QueryErrorFallback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders default title when no title prop", () => {
    renderFallback({ title: undefined });
    expect(screen.getByText("Error cargando datos")).toBeInTheDocument();
  });

  it("renders custom title when provided", () => {
    renderFallback({ title: "Error al cargar el duelo" });
    expect(screen.getByText("Error al cargar el duelo")).toBeInTheDocument();
  });

  it("renders retry button with accessible name", () => {
    renderFallback({ title: undefined });
    expect(
      screen.getByRole("button", { name: /reintentar/i }),
    ).toBeInTheDocument();
  });

  it("calls retry when button is clicked", async () => {
    const retry = vi.fn();
    renderFallback({ title: undefined, retry });
    await userEvent.click(
      screen.getByRole("button", { name: /reintentar/i }),
    );
    expect(retry).toHaveBeenCalledOnce();
  });

  it("has role=alert for accessibility", () => {
    renderFallback({ title: undefined });
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

describe("createErrorFallback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a function (component)", () => {
    const Fallback = createErrorFallback({ title: "Error personalizado" });
    expect(typeof Fallback).toBe("function");
  });

  it("renders custom title from factory config", () => {
    const Fallback = createErrorFallback({ title: "Error al cargar el duelo" });
    function Wrapper() {
      return Fallback(
        {},
        { error: new Error('test'), reset: vi.fn(), unstable_retry: vi.fn() },
      ) as ReactNode;
    }
    render(<Wrapper />);
    expect(screen.getByText("Error al cargar el duelo")).toBeInTheDocument();
  });

  it("calls onError callback when provided", () => {
    const onError = vi.fn();
    const Fallback = createErrorFallback({ title: "Error", onError });
    function Wrapper() {
      return Fallback(
        {},
        { error: new Error('test'), reset: vi.fn(), unstable_retry: vi.fn() },
      ) as ReactNode;
    }
    render(<Wrapper />);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("renders custom retry button label from factory config", () => {
    const Fallback = createErrorFallback({
      title: "Error",
      retryLabel: "Intentar de nuevo",
    });
    function Wrapper() {
      return Fallback(
        {},
        { error: new Error('test'), reset: vi.fn(), unstable_retry: vi.fn() },
      ) as ReactNode;
    }
    render(<Wrapper />);
    expect(
      screen.getByRole("button", { name: /intentar de nuevo/i }),
    ).toBeInTheDocument();
  });

  it("uses default retry label 'Reintentar' when not provided", () => {
    const Fallback = createErrorFallback({ title: "Error" });
    function Wrapper() {
      return Fallback(
        {},
        { error: new Error('test'), reset: vi.fn(), unstable_retry: vi.fn() },
      ) as ReactNode;
    }
    render(<Wrapper />);
    expect(
      screen.getByRole("button", { name: /reintentar/i }),
    ).toBeInTheDocument();
  });
});
