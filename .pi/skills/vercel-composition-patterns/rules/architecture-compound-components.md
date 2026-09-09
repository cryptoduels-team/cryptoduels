---
title: Use Compound Components
impact: HIGH
impactDescription: enables flexible composition without prop drilling
tags: composition, compound-components, architecture
---

## Use Compound Components

Structure complex components as compound components with a shared context. Each
subcomponent accesses shared state via context, not props. Consumers compose the
pieces they need.

**Incorrect (monolithic component with render props):**

```tsx
function Composer({
  renderHeader,
  renderFooter,
  renderActions,
  showAttachments,
  showFormatting,
  showEmojis,
}: Props) {
  return (
    <form>
      {renderHeader?.()}
      <Input />
      {showAttachments && <Attachments />}
      {renderFooter ? (
        renderFooter()
      ) : (
        <Footer>
          {showFormatting && <Formatting />}
          {showEmojis && <Emojis />}
          {renderActions?.()}
        </Footer>
      )}
    </form>
  )
}
```

**Correct (compound components with shared context):**

```tsx
const ComposerContext = createContext<ComposerContextValue | null>(null)

function ComposerProvider({ children, state, actions, meta }: ProviderProps) {
  return (
    <ComposerContext value={{ state, actions, meta }}>
      {children}
    </ComposerContext>
  )
}

function ComposerFrame({ children }: { children: React.ReactNode }) {
  return <form>{children}</form>
}

function ComposerInput() {
  const {
    state,
    actions: { update },
    meta: { inputRef },
  } = use(ComposerContext)
  return (
    <TextInput
      ref={inputRef}
      value={state.input}
      onChangeText={(text) => update((s) => ({ ...s, input: text }))}
    />
  )
}

function ComposerSubmit() {
  const {
    actions: { submit },
  } = use(ComposerContext)
  return <Button onPress={submit}>Send</Button>
}

// ✅ Named exports — required for Next.js 16 RSC compatibility
export {
  ComposerProvider,
  ComposerFrame,
  ComposerInput,
  ComposerSubmit,
  ComposerHeader,
  ComposerFooter,
  ComposerAttachments,
  ComposerFormatting,
  ComposerEmojis,
}
```

**Usage:**

```tsx
import {
  ComposerProvider,
  ComposerFrame,
  ComposerHeader,
  ComposerInput,
  ComposerFooter,
  ComposerFormatting,
  ComposerSubmit,
} from '@/lobby/composer'

<ComposerProvider state={state} actions={actions} meta={meta}>
  <ComposerFrame>
    <ComposerHeader />
    <ComposerInput />
    <ComposerFooter>
      <ComposerFormatting />
      <ComposerSubmit />
    </ComposerFooter>
  </ComposerFrame>
</ComposerProvider>
```

Consumers explicitly compose exactly what they need. No hidden conditionals. And the state, actions and meta are dependency-injected by a parent provider, allowing multiple usages of the same component structure.

### Next.js 16 gotcha: namespace exports rompen RSC

**NUNCA** exportar compound components como namespace object en Next.js 16+:

```tsx
// ❌ ROMPE en Server Components — el namespace resuelve a `undefined` durante SSR
const Composer = {
  Provider: ComposerProvider,
  Input: ComposerInput,
}
export { Composer }

// ✅ Named exports — funcionan en Server y Client Components
export { ComposerProvider, ComposerInput }
```

La sintaxis `<Composer.Provider>` es idiomática pero causa que el módulo exporte `undefined` al pre-renderizar en Next.js 16. Usar named exports y renombrar en el import si se quiere mantener la claridad de namespace:

```tsx
import { ComposerProvider as Composer_Provider } from '@/lobby/composer'
// o simplemente usar el nombre completo — es más explícito y Screaming Architecture lo refuerza
```
