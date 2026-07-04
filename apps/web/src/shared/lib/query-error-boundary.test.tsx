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

import { QueryBoundary, QueryErrorFallback } from "./query-error-boundary";

function renderFallback(props: { title?: string; retry?: () => void }) {
  const retry = props.retry ?? vi.fn();
  function Wrapper() {
    return QueryErrorFallback(
      { title: props.title },
      { unstable_retry: retry },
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
