import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { Suspense, Component, type ReactNode } from "react";

import { usePromise } from "./use-promise";

function TestComponent({ promise }: { promise: Promise<string> }) {
  const value = usePromise(promise);
  return <div>{value}</div>;
}

class TestErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean },
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

describe("usePromise", () => {
  it("is a function that accepts a Promise", () => {
    expect(typeof usePromise).toBe("function");
  });

  it("resolves and displays value from promise", async () => {
    const promise = Promise.resolve("hello world");
    await act(async () => {
      render(
        <Suspense fallback={<div>Loading...</div>}>
          <TestComponent promise={promise} />
        </Suspense>,
      );
    });
    expect(screen.getByText("hello world")).toBeInTheDocument();
  });

  it("shows suspense fallback while promise is pending", () => {
    let _resolve: (value: string) => void = () => {};
    const pendingPromise = new Promise<string>((resolve) => {
      _resolve = resolve;
    });
    render(
      <Suspense fallback={<div>Loading...</div>}>
        <TestComponent promise={pendingPromise} />
      </Suspense>,
    );
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    _resolve("done");
  });

  it("throws error boundary when promise rejects", async () => {
    const promise = Promise.reject(new Error("promise failed"));
    await act(async () => {
      render(
        <TestErrorBoundary fallback={<div>Error caught</div>}>
          <Suspense fallback={<div>Loading...</div>}>
            <TestComponent promise={promise} />
          </Suspense>
        </TestErrorBoundary>,
      );
    });
    expect(screen.getByText("Error caught")).toBeInTheDocument();
  });

  it("suspends on first render even with already-resolved promise", () => {
    const promise = Promise.resolve("instant");
    render(
      <Suspense fallback={<div>Loading...</div>}>
        <TestComponent promise={promise} />
      </Suspense>,
    );
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });
});
