// WS message validation schemas live in apps/worker/src/ws/schemas.ts (Zod).
// Kept in worker because it's the only consumer — the frontend sends messages
// but doesn't validate inbound WS (server-authoritative model).
// If the frontend ever needs to validate server messages, move schemas here
// and add zod as a dependency to this package.
export {};
