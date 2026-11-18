# Sileo 0.1.6 — Full API Reference

Catálogo completo de métodos, tipos y opciones. Extraído de la skill para mantener
`SKILL.md` bajo el budget de tokens. Fuente primaria:
[sileo aaryan.design/docs/api](https://sileo.aaryan.design/docs/api) + tipos publicados
`dist/index.d.mts` del tarball de npm 0.1.6.

## Methods

| Method | Returns | Description |
|--------|---------|-------------|
| `sileo.success(options)` | `string` | Green success toast |
| `sileo.error(options)` | `string` | Red error toast |
| `sileo.warning(options)` | `string` | Amber warning toast |
| `sileo.info(options)` | `string` | Blue info toast |
| `sileo.action(options)` | `string` | Toast with action button |
| `sileo.show(options)` | `string` | Generic toast |
| `sileo.promise(promise, opts)` | `Promise` | Loading → success/error |
| `sileo.dismiss(id)` | `void` | Dismiss by ID |
| `sileo.clear(position?)` | `void` | Clear all or by position |

## `SileoOptions` (TypeScript)

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | `string` | — | Toast heading |
| `description` | `ReactNode \| string` | — | Body content, supports JSX |
| `type` | `SileoState` | state of the method used | State override — lets `sileo.show()` render as `error`, `loading`, etc. Verified in `dist/index.d.mts`. |
| `position` | `SileoPosition` | Toaster default | Per-toast position override |
| `duration` | `number \| null` | `6000` | Auto-dismiss ms; `null` = sticky |
| `icon` | `ReactNode \| null` | State icon | Custom icon; `null` hides it |
| `fill` | `string` | `"#FFFFFF"` | SVG background fill color |
| `styles` | `SileoStyles` | — | Class overrides per sub-element |
| `roundness` | `number` | `16` | Border radius in px (default: 16) |
| `autopilot` | `boolean \| { expand?: number; collapse?: number }` | `true` | Auto expand/collapse timing |
| `button` | `SileoButton` | — | Action button config |

```ts
type SileoPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
type SileoState = "success" | "loading" | "error" | "warning" | "info" | "action";

interface SileoStyles { title?: string; description?: string; badge?: string; button?: string; }
interface SileoButton { title: string; onClick: () => void; }
interface SileoOptions {
  title?: string; description?: ReactNode | string; type?: SileoState;
  position?: SileoPosition;
  duration?: number | null; icon?: ReactNode | null; fill?: string;
  styles?: SileoStyles; roundness?: number;
  autopilot?: boolean | { expand?: number; collapse?: number }; button?: SileoButton;
}
```

## `SileoPromiseOptions<T>`

```ts
interface SileoPromiseOptions<T = unknown> {
  loading: SileoOptions;
  success: SileoOptions | ((data: T) => SileoOptions);
  error: SileoOptions | ((err: unknown) => SileoOptions);
  action?: SileoOptions | ((data: T) => SileoOptions);  // optional, replaces success toast
  position?: SileoPosition;
}
```

The optional `action` field replaces the success toast with an action state.
Source: [sileo aaryan.design/docs/api#sileepromiseoptions](https://sileo.aaryan.design/docs/api#sileepromiseoptions)

Firma publicada (`dist/index.d.mts`): `promise: <T>(promise: Promise<T> | (() => Promise<T>), opts) => Promise<T>`.
Acepta una promesa **o** un thunk; devuelve la misma promesa que recibió.

## Positioning

Six available positions: `top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`.
CryptoDuels recommendation: `bottom-right` — keeps game area unobstructed.
