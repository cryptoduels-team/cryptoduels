# data-validation-patterns — reference material

## 14. Env Var Validation (Boundary #6)

`process.env` is untrusted input. Validate once at boot with `parse` (fail-fast — crash early, not mid-request).

```typescript
// packages/shared/src/env.ts — imported by both apps/worker and apps/web
import { z } from "zod";

const EnvSchema = z.object({
  PORT:              z.coerce.number().int().min(1024).max(65535).default(3001),
  NODE_ENV:          z.enum(["development", "production", "test"]).default("development"),
  OPERATOR_PK:       z.string().min(1, "OPERATOR_PK required"),
  USDC_ADDRESS:      z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  CONTRACT_ADDRESS:  z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  REDIS_URL:         z.url().default("redis://localhost:6379"),
  LOG_LEVEL:         z.enum(["debug","info","warn","error"]).default("info"),
  ENABLE_METRICS:    z.stringbool().default("false"),
});

export type Env = z.infer<typeof EnvSchema>;
// Parse once at process start — any missing var throws and stops the process
export const env = EnvSchema.parse(process.env);
```

Use `z.url()` (top-level, v4) not `z.string().url()`. Use `z.stringbool()` for boolean env vars (avoids `"false"` → `true` footgun from `z.coerce.boolean()`). Export a typed `env` singleton — never access `process.env` directly in app code.

---

## 15. Reference Map

| Topic | Skill / Reference |
|-------|-------------------|
| Zod v3→v4 breaking changes | `.pi/skills/zod-4` |
| WS protocol structure | `.pi/skills/ws-protocol` |
| WS message protocol envelope + safeParse boundary | `.pi/skills/message-protocol-design` §3 (Q2 refresh — boundary pattern) |
| USDC decimal handling | `.pi/skills/money-decimal-handling` |
| SIWE message validation | `.pi/skills/siwe-authentication` |
| Idempotency on WS handlers | `.pi/skills/idempotency-patterns` |
| TypeScript advanced types | `.pi/skills/typescript-expert` |
| Full schema code examples | `references/schema-examples.md` |
| Zod v4 docs | https://zod.dev/v4 |
| Zod v4 changelog | https://zod.dev/v4/changelog |
| Zod API reference | https://zod.dev/api |
| Error customization | https://zod.dev/error-customization |
| Standard Schema spec | https://standardschema.dev/ |
