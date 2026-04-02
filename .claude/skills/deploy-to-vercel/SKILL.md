---
name: deploy-to-vercel
description: Deploy applications and websites to Vercel. Use when the user requests deployment actions like "deploy my app", "deploy and give me the link", "push this live", or "create a preview deployment".
metadata:
  author: vercel (adapted for CryptoDuels)
  version: "4.0.0"
---

# Deploy to Vercel — CryptoDuels

Deploy the CryptoDuels frontend (`apps/web/`) to Vercel from a Turborepo monorepo. **Always deploy as preview** unless the user explicitly asks for production.

---

## CryptoDuels Monorepo Configuration

> Verificado: 2026-04-02. Vercel CLI Q1 2026: AI agent CLI (`discover`/`guide` commands, `--format=json`), OAuth 2.0 Device Flow login (legacy methods removed Feb 26), Sandboxes con filesystem persistence. Alerta: axios supply chain attack (Mar 31) — `axios@1.14.1`/`0.30.4` afectados.

```
cryptoduels/              ← monorepo root
├── apps/
│   └── web/             ← Next.js frontend — this is what Vercel builds
├── packages/
│   └── shared/
├── turbo.json
└── pnpm-workspace.yaml
```

### Vercel Project Settings (Dashboard → Settings → Build & Deployment)

| Setting | Value |
|---------|-------|
| **Root Directory** | `apps/web` |
| **Build Command** | `cd ../.. && npx turbo run build --filter=web` |
| **Install Command** | `pnpm install` (auto-detected from root) |
| **Node.js Version** | 22 (required — v20 causes vague build errors) |

> Why `cd ../..`? Vercel sets the working directory to `apps/web`. We must navigate to the monorepo root to run `turbo`, which reads `turbo.json` and resolves workspace dependencies.

### Turborepo Cache — Environment Variable Declarations

`NEXT_PUBLIC_*` variables are inlined at build time by Next.js. Declare them in `turbo.json` so Turborepo invalidates cache when they change:

```json
{
  "$schema": "https://turborepo.com/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "env": [
        "NEXT_PUBLIC_WS_URL",
        "NEXT_PUBLIC_CHAIN_ID",
        "NEXT_PUBLIC_USDC_ADDRESS",
        "NEXT_PUBLIC_VAULT_ADDRESS"
      ],
      "outputs": [".next/**", "!.next/cache/**"]
    }
  }
}
```

Without these declarations, Turborepo may serve a stale cached build with old env values baked in — a hard-to-debug issue.

---

## Required Environment Variables

Set in Vercel Dashboard → Settings → Environment Variables. Each variable can have different values per environment (Production / Preview / Development).

| Variable | Environments | Description |
|----------|-------------|-------------|
| `NEXT_PUBLIC_WS_URL` | Production, Preview | Worker WebSocket URL (`wss://ws.cryptoduels.gg` in prod) |
| `NEXT_PUBLIC_CHAIN_ID` | Production, Preview | `2020` (mainnet) or `202601` (Saigon testnet) |
| `NEXT_PUBLIC_USDC_ADDRESS` | Production, Preview | USDC contract address per network |
| `NEXT_PUBLIC_VAULT_ADDRESS` | Production, Preview | Vault contract address per network |
| `SENTRY_DSN` | Production, Preview | Sentry error tracking DSN |
| `SENTRY_AUTH_TOKEN` | Production, Preview | Sentry source maps upload token |
| `SENTRY_ORG` | Production, Preview | Sentry organization slug |
| `SENTRY_PROJECT` | Production, Preview | Sentry project slug |

**Tip:** Use different values for Preview vs Production — e.g., point Preview at the Saigon testnet worker, Production at mainnet.

After adding or changing any environment variable, **redeploy** — variables are baked into the Next.js build and don't hot-reload.

To sync local dev environment from Vercel:
```bash
vercel env pull .env.local
```

---

## CSP / Nonce Note

Our `proxy.ts` middleware generates a per-request nonce injected into CSP headers. This means:

- **All pages are dynamically rendered** — no static HTML shell at CDN edge.
- `unsafe-eval` is allowed in dev/preview (for Turbopack HMR); **blocked in production**.
- **Do NOT enable `cacheComponents: true`** in `next.config.ts` — nonce-based CSP and PPR/Cache Components are fundamentally incompatible (static shell scripts have no access to the per-request nonce). See `next-cache-components` skill for details.

---

## Step 1: Gather Project State

```bash
# 1. Check for a git remote
git remote get-url origin 2>/dev/null

# 2. Check if locally linked to a Vercel project
cat .vercel/project.json 2>/dev/null || cat .vercel/repo.json 2>/dev/null

# 3. Check if the Vercel CLI is installed and authenticated
vercel whoami 2>/dev/null

# 4. List available teams
vercel teams list --format json 2>/dev/null
```

### Team selection

If the user belongs to multiple teams, present all team slugs as a bulleted list and ask which one. Once selected, pass `--scope <team-slug>` on all subsequent CLI commands.

If already linked (`.vercel/project.json` or `.vercel/repo.json` exists), the `orgId` in those files determines the team — no need to ask.

**Do NOT** use `vercel project inspect`, `vercel ls`, or `vercel link` to detect state in an unlinked directory — they will prompt interactively. Only `vercel whoami` is safe to run anywhere.

---

## Step 2: Choose a Deploy Method

### Linked + has git remote → Git Push (preferred)

1. Ask the user before pushing:
   ```
   This project is connected to Vercel via git. I can commit and push to
   trigger a deployment. Want me to proceed?
   ```

2. Commit and push:
   ```bash
   git add .
   git commit -m "deploy: <description>"
   git push
   ```
   Non-production branches → Preview deployment. `main` → Production deployment.

3. Retrieve the preview URL (if CLI authenticated):
   ```bash
   sleep 5
   vercel ls --format json
   ```
   Find the latest entry in the `deployments` array — its `url` field is the preview URL.

---

### Linked + no git remote → `vercel deploy`

```bash
vercel deploy apps/web -y --no-wait
```

For production (only if user explicitly asks):
```bash
vercel deploy apps/web --prod -y --no-wait
```

Check status:
```bash
vercel inspect <deployment-url>
```

---

### Not linked + CLI authenticated → Link first, then deploy

1. Ask which team (if multiple).

2. Link with repo-based linking (preferred — matches by git remote URL):
   ```bash
   vercel link --repo --scope <team-slug>
   ```
   If no git remote:
   ```bash
   vercel link --scope <team-slug>
   ```

3. Verify Vercel project settings (Root Directory = `apps/web`, build command as above).

4. Deploy using the best available method (git push if remote exists, else `vercel deploy`).

---

### Not linked + CLI not authenticated → Install, auth, link, deploy

```bash
# Install CLI (pnpm, as per project convention)
pnpm add -g vercel

# Authenticate
vercel login
```

Then link and deploy as above.

---

### No-Auth Fallback (Claude Code terminal)

```bash
bash ~/.claude/skills/deploy-to-vercel/resources/deploy.sh apps/web
```

**Tell the user:** "Your deployment is ready at [previewUrl]. Claim it at [claimUrl] to manage your deployment."

---

## Output

Always show the user the deployment URL.

- **Git push:** Use `vercel ls --format json` to find the preview URL. If CLI isn't authenticated, tell the user to check the Vercel dashboard or commit status checks.
- **CLI deploy:** Show the URL returned by `vercel deploy --no-wait`. Use `vercel inspect <url>` to check build status.
- **No-auth fallback:** Show both preview URL and claim URL.

**Do not** curl or fetch the deployed URL to verify it works. Just return the link.

---

## Troubleshooting

### Build fails with "Cannot find module" or workspace resolution errors

Cause: Vercel ran `npm install` instead of `pnpm install`, or install ran inside `apps/web` instead of the monorepo root.

Fix: In Vercel Dashboard → Settings → Build & Deployment:
- Install Command: `pnpm install` (run from root, Vercel handles this automatically when Root Directory is `apps/web`)
- Ensure `pnpm-workspace.yaml` is in the monorepo root

### Env variables appear stale after redeploy

Cause: Turborepo served a cached build with old inlined `NEXT_PUBLIC_*` values.

Fix: Declare all `NEXT_PUBLIC_*` variables in `turbo.json` under `tasks.build.env`. After adding new variables, always trigger a fresh deploy (not from cache).

### Network Egress Error (claude.ai sandbox)

```
Deployment failed due to network restrictions. To fix this:
1. Go to https://claude.ai/settings/capabilities
2. Add *.vercel.com to the allowed domains
3. Try deploying again
```

### CLI Auth Failure

Fall back to the no-auth deploy script (see above).
