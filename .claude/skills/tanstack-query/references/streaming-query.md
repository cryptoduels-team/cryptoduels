# Streaming Queries — experimental_streamedQuery

`experimental_streamedQuery` permite un `queryFn` que recibe datos como `AsyncIterable` (chunks), ideal para respuestas de LLMs o feeds continuos. **No usar para datos on-chain** — allí el patrón es polling/invalidación.

## API

```ts
import { experimental_streamedQuery as streamedQuery, queryOptions } from "@tanstack/react-query";

export const searchResultsStreamOptions = (query: string) =>
  queryOptions({
    queryKey: ["search", "stream", query],
    queryFn: streamedQuery({
      // streamFn devuelve Promise<AsyncIterable<TChunk>>
      streamFn: ({ signal }) => fetchStreamedSearch(query, signal),
      // refetchMode: 'reset' (default) | 'append' | 'replace'
      refetchMode: "reset",
      // reducer: opcional — reduce chunks al tipo final
      reducer: (acc: string[], chunk: string) => [...acc, chunk],
    }),
    enabled: query.length > 2,
  });
```

## Opciones de refetchMode

| Modo | Comportamiento |
|------|---------------|
| `reset` (default) | Borra todo y vuelve a `pending` al refetch |
| `append` | Añade nuevos chunks a los datos existentes |
| `replace` | Escribe todos los datos al final del stream |

## Cuándo NO usar en CryptoDuels

- Balances on-chain → `useReadContract` (Wagmi) + polling
- Estado de duel → `useQuery` + `refetchInterval` / WS invalidation
- Historial de transacciones → `useInfiniteQuery` cursor-based

## Cuándo SÍ (futuro)

Si se añade chat LLM, asistente de juego, o notificaciones en tiempo real streaming desde el worker.

> Estado: experimental — API puede cambiar sin semver guarantee. Feedback oficial en [#9065](https://github.com/TanStack/query/discussions/9065).
