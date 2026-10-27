# Railway sealed variables (CryptoDuels worker)

> **Clase: R (recetario)**

**Purpose**: record which Railway environment variables must be **sealed**, and
why. Railway's *sealed* flag is a **service setting** (a write-only value: after
saving it the dashboard no longer displays it and it cannot be read back), not a
repository file. There is nothing to commit for it.

## Why not `.railwayignore`

`.railwayignore` is a **`railway up` (CLI) feature**: it excludes files from the
CLI upload, alongside `.gitignore`. This service deploys through the **GitHub
integration** (`.railway/railway.ts` uses `github("cryptoduels-team/cryptoduels")`
with `watchPatterns`), where the build context is the Git checkout. Creating a
`.railwayignore` here would be a no-op — and a no-op file that looks like a
security control is worse than none.

## Sealing

In the Railway dashboard: service → **Variables** → edit a variable → enable
**Seal**. A sealed value is write-only; rotating it means overwriting it with a
new value. Railway's own reference: <https://docs.railway.com/reference/variables>.

## Must be sealed

| Variable | Why |
|---|---|
| `OPERATOR_PRIVATE_KEY` | Signs every operator transaction (fund path). |
| `BOT_PRIVATE_KEY` | Signs bot recovery `cancelDuel` transactions. |
| `RONIN_WS_API_KEY` | Paid RPC/WebSocket key; a leak lets someone else spend it. |
| `RONIN_RPC_URL` / `RONIN_RPC_FALLBACK_URLS` / `RONIN_WS_URL` | Frequently embed an API key in the URL. |
| `REDIS_URL` | Contains the Redis password. |
| `WAYPOINT_CLIENT_ID` *(if a secret is added later)* | Currently a public client id; seal the moment a client secret exists. |

## Also seal (other services / environments)

| Variable | Where |
|---|---|
| `DEPLOYER_PRIVATE_KEY` | Contracts deploy (local `.env`, never on Railway). |
| `SAIGON_RPC_URL` / `MAINNET_RPC_URL` with embedded keys | Contracts deploy environment. |

## Checklist for a reviewer

1. The variables above are marked **sealed** in the production service.
2. No secret is duplicated into a non-sealed variable with the same value
   (sealing is per-variable, not per-value).
3. Rotating a key means overwriting the sealed variable and redeploying; there is
   no "view" step to copy from, which is the point.
