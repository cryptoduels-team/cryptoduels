# Container DI Testing Reference

> Complemento de `SKILL.md` sec. 6b. Verificado 2026-05-30.
> Patrón para testear servicios con inyección de dependencias mediante container swap.

## When to Use Each Approach

| Approach | Use When | Pros | Cons |
|----------|----------|------|------|
| `vi.mock()` | Module-level mocking, quick isolation | Simple, well-known | Hoisted, fragile paths |
| `vi.spyOn()` | Spy on specific methods | Non-invasive | Can't replace entire deps |
| Container DI | Service with multiple deps, ports/adapters | Type-safe, explicit | Requires container setup |
| Constructor injection | Class with 1-2 deps | Simple, no framework | Verbose for many deps |

## Container Swap Pattern

Replace real bindings with test doubles per test, restore in teardown.

```typescript
// test-utils/container.ts
import { container } from '@/lib/container'

const originalBindings = new Map()

export function replaceInContainer<T>(token: string, impl: T): void {
  originalBindings.set(token, container.get(token))
  container.bind(token, impl)
}

export function restoreContainer(): void {
  for (const [token, impl] of originalBindings) {
    container.bind(token, impl)
  }
  originalBindings.clear()
}
```

## Usage in Tests

```typescript
import { replaceInContainer, restoreContainer } from '@/test-utils/container'

describe('EstudioService', () => {
  afterEach(() => restoreContainer())

  it('should calculate savings', async () => {
    // Arrange — swap port with test double
    replaceInContainer('PricingPort', {
      getPrice: vi.fn().mockResolvedValue(0.15),
    })

    // Act
    const result = await estudioService.calculate(input)

    // Assert
    expect(result.savings).toBeGreaterThan(0)
  })
})
```

## Anti-Patterns

| Don't | Why | Do |
|-------|-----|----|
| Mix `vi.mock()` + container DI | Double-mock, inconsistent state | Pick one approach per test file |
| Forget `afterEach(restoreContainer)` | State leaks between tests | Always restore in teardown |
| Mock ports you don't own | Fragile, couples to implementation | Use fakes for external APIs |

> **Cross-references:** `clean-architecture` (ports/adapters), `vitest` (mock API), `testing-patterns` sec. 8 (test data factories for building test doubles).
