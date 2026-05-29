# Sentry AI Agent Monitoring — Reference

> Extraido del skill principal para mantenerlo bajo 500 lineas. Leer cuando se implemente AI agent monitoring.
> Verificado: 2026-05-29.

## Overview

Sentry AI Agent Monitoring proporciona observabilidad full-stack para pipelines de AI: token usage, latency, tool calls, error rates, agent-to-agent handoffs, y MCP server tracking. Los datos se conectan con logs, errors, y traces existentes de Sentry.

## Frameworks soportados (2026)

Auto-instrumentation Python + Node.js: **OpenAI, Anthropic, Google GenAI, LangChain, LangGraph, Pydantic AI, OpenAI Agents SDK, Vercel AI SDK v6**. Multi-agent systems: extender con custom spans + tags reflejando arquitectura.

## Seer (AI debugging) — pricing 2026

Desde **enero 2026** Seer dejó de ser add-on legacy. Modelo nuevo: **$40/active contributor/mes** (active = quien hace ≥2 PRs/mes a un Seer-Enabled repo). Features: Issue Fix (root cause + PR automático), trace analysis multi-agente. Útil cuando un duel falla atravesando matchmaking → operator → VRF → resolve — Seer surface el origen probable.

## Setup con OpenAI Integration (auto-instrumentacion)

```typescript
import * as Sentry from '@sentry/nextjs'
import { openAIIntegration } from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
  integrations: [
    openAIIntegration(), // Auto-instrumenta llamadas a OpenAI
  ],
})
```

Tambien soporta Vercel AI SDK v6, Anthropic, LangChain, Google GenAI — auto-detecta el SDK instalado.

## Instrumentacion Manual (gen_ai.* semantic conventions)

Para agentes custom o SDKs no soportados automaticamente:

```typescript
import * as Sentry from '@sentry/nextjs'

// Wrappear ejecucion del agente
await Sentry.startSpan(
  {
    op: 'gen_ai.invoke_agent',
    name: 'invoke_agent Weather Agent',
    attributes: {
      'gen_ai.operation.name': 'invoke_agent',
      'gen_ai.request.model': 'gpt-4o-mini',
      'gen_ai.agent.name': 'Weather Agent',
    },
  },
  async (span) => {
    const result = await myAgent.run()

    // Response y token usage
    span.setAttribute('gen_ai.response.text', JSON.stringify([result.output]))
    span.setAttribute('gen_ai.usage.input_tokens', result.usage.inputTokens)
    span.setAttribute('gen_ai.usage.output_tokens', result.usage.outputTokens)

    return result
  }
)
```

### Semantic Attributes (gen_ai.*)

| Attribute | Tipo | Descripcion |
|-----------|------|-------------|
| `gen_ai.operation.name` | string | `invoke_agent`, `chat`, `generate` |
| `gen_ai.request.model` | string | Modelo usado (gpt-4o, claude-3.5, etc) |
| `gen_ai.agent.name` | string | Nombre del agente |
| `gen_ai.response.text` | string | JSON array con output |
| `gen_ai.usage.input_tokens` | number | Tokens de entrada |
| `gen_ai.usage.output_tokens` | number | Tokens de salida |

## AI Agents Dashboard

El dashboard muestra:
- **Executions**: runs de agentes con duracion y status
- **Model Cost**: coste estimado basado en token usage y pricing del modelo
- **Token Usage**: input/output por modelo y version
- **Tool Calls**: herramientas invocadas, duracion, errores
- **Recent Errors**: errores recientes con stack traces completos

Acceso: Sentry UI → Insights → AI → Agents

## Features Avanzadas

### MCP Server Tracking
Si construyes MCP servers, Sentry trackea automaticamente tool executions, prompt retrievals, y resource access.

### Agent-to-Agent Handoffs
Sentry trackea transiciones de span entre agentes — cuando un agente delega a otro. Visible en el trace view.

### Vercel AI SDK v6 Integration
Auto-instrumentacion con Vercel AI SDK v6. No requiere setup extra mas alla de `tracesSampleRate > 0`.

## streamGenAiSpans (≥10.53.0)

Nueva opción que envía los spans `gen_ai` como items v2 separados en lugar de incluirlos en la transacción. Obligatorio si los spans de AI se descartan por exceder el límite de payload, y **requerido para que Conversations funcione**:

```typescript
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 0.1,
  streamGenAiSpans: true,  // recommended para todos los setups de AI monitoring
  integrations: [openAIIntegration()],
})
```

## Conversations (multi-turn)

`setConversationId()` vincula todos los spans AI de la misma conversación. Requiere `streamGenAiSpans: true` y `sendDefaultPii: true` (los inputs/outputs se capturan solo con PII activo):

```typescript
import * as Sentry from '@sentry/nextjs'

// Al iniciar una conversación con el usuario
const conversationId = crypto.randomUUID()
Sentry.setConversationId(conversationId)

// Todos los spans gen_ai dentro de este scope se etiquetan con gen_ai.conversation.id
// Visible en Sentry UI → Insights → AI → Conversations
```

> ⚠️ CryptoDuels: si activas Conversations, `sendDefaultPii: true` expone inputs del usuario. Evaluar si el contexto (lobby chat, soporte) justifica el riesgo antes de activar.

## Array Attributes en spans y logs (v10.x)

Arrays de primitivos (`string`, `number`, `boolean`) son ahora valores válidos en `setAttributes`. Arrays con elementos no-primitivos se descartan silenciosamente:

```typescript
span.setAttributes({
  'duel.player_addresses': ['0xAbCd…1234', '0xEfGh…5678'],  // válido
  'duel.game_types': [0, 1, 2],  // válido
})
```

## Anti-patrones AI Monitoring

```typescript
// MAL: no settear gen_ai attributes en spans manuales
Sentry.startSpan({ name: 'ai-call' }, async () => { ... })
// BIEN: usar op: 'gen_ai.invoke_agent' + gen_ai.* attributes

// MAL: loggear tokens como console.log
console.log('Tokens used:', tokens)
// BIEN: span.setAttribute('gen_ai.usage.input_tokens', tokens)

// MAL: tracesSampleRate: 0 con AI monitoring
// BIEN: tracesSampleRate > 0 (minimo 0.1) — AI monitoring requiere tracing

// MAL: streamGenAiSpans omitido con AI monitoring activo
// BIEN: streamGenAiSpans: true — previene que spans grandes se descarten
```
