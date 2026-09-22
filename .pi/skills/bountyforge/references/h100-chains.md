# H100 + AI/Agent Proven A→B Chains

From HackerOne Top 100 Upvoted + OWASP AI/Agent security research. Every chain was reported, triaged, and paid (or documented by OWASP).

## Chain 1: HTTP Smuggling → Session Hijack → Mass ATO
**Source:** Slack #737140, Zomato #771666, New Relic #498052 ($3K)
```
1. CL.TE desync on subdomain behind CDN
2. Smuggled request forces victim into redirect
3. Redirect to Burp Collaborator
4. Victim's browser follows WITH session cookies
5. Harvest session tokens
6. Impersonate victim
```

## Chain 2: Cache Poisoning → Stored XSS on Auth Pages
**Source:** PayPal #488147 ($18.9K) + #510152 ($20K)
```
1. Find unkeyed header reflected in response
2. Poison CDN cache with XSS payload
3. Cached page served to ANY user visiting /signin
4. CSP bypass via older jQuery + unsafe-eval
5. Session tokens stolen from login context
```

## Chain 3: Email Confirmation Bypass → SSO Takeover
**Source:** Shopify #791775, #796808, #910300
```
1. Create trial account with your email
2. Change email to victim's
3. Confirmation link sent to YOUR email
4. Confirm victim's email on your account
5. SSO links by email → full store compromise
```

## Chain 4: Leaked GitHub Token → Supply Chain
**Source:** Shopify #1087489 ($50K), Starbucks #716292
```
1. Download target's public app (Electron/APK)
2. Extract .env → find GitHub PAT
3. Test token → org member = all private repos
4. Plant backdoor → downstream compromised
```

## Chain 5: SSRF → Cloud Metadata → RCE
**Source:** Shopify #446585 ($11K), Snapchat #530974
```
1. Find SSRF (file import, image fetch)
2. Access AWS metadata: 169.254.169.254
3. Get IAM role credentials
4. Access S3, internal APIs
5. Pivot to RCE via CI/CD or Lambda
```

## Chain 6: npm/Supply Chain → RCE
**Source:** PayPal #925585 ($30K), LY Corp #1043385 ($11.5K)
```
1. Enumerate target's npm dependencies
2. Find internal package names
3. Check if exists on public npm
4. If not → publish malicious package
5. Target's CI/CD installs → RCE
```

## Chain 7: GraphQL Missing Auth → Mass PII
**Source:** HackerOne #489146, #792927, #2032716 ($12.5K)
```
1. Run introspection query
2. Find user types with sensitive fields
3. Query without authentication
4. Enumerate all users via pagination
5. Extract full user database
```

## Chain 8: Infrastructure Misconfig → $10-25K
**Source:** Snapchat #231460 ($15K), #455645 ($25K)
```
1. Find exposed Jenkins/Grafana/K8s API
2. No authentication required
3. Access dashboards with internal data
4. Extract credentials, API keys
5. Pivot to full infrastructure
```

## Chain 9: Race Condition → Double Spend
**Source:** Multiple programs
```
1. Find check-then-deduct pattern
2. Send 20 concurrent requests
3. Multiple redemptions before lock
4. Extract value N times
```

## Chain 10: Open Redirect → OAuth Token Theft
**Source:** Multiple programs
```
1. Find redirect that accepts external domain
2. Craft OAuth URL with evil redirect_uri
3. Victim clicks → auth code sent to attacker
4. Exchange code → full account access
```

## Chain 11: CORS Reflects Origin → Credentialed Theft
**Source:** Multiple programs
```
1. Find Access-Control-Allow-Origin: * or reflected
2. Test with credentials: include
3. If allowed → read private API from attacker domain
4. Exfiltrate user data
```

## Chain 12: Host Header Injection → Password Reset ATO
**Source:** Multiple programs
```
1. Send password reset with Host: attacker.com
2. Reset link uses attacker.com as base
3. Victim clicks → token sent to attacker
4. Use token → change password → ATO
```

---

## AI/Agent Chains (OWASP ACS + ASI01-10)

### Chain A: Prompt Injection → Tool Misuse → Data Exfil
**Source:** OWASP ASI01 → ASI02 → ASI03 + OWASP GenAI Exploit Round-up Q1 2026
```
1. User input contains prompt injection targeting RAG pipeline
2. Agent processes injection, exposes tool calling interface
3. Attacker-controlled params sent to sensitive tool (e.g., list_users)
4. Tool returns structured data → LLM formats exfil-ready output
5. Data extracted via crafted response encoding
```
**CryptoDuels relevance:** Test AI-powered support chat, admin agent tools, RAG query pipelines.

### Chain B: Indirect Injection → Memory Poisoning → Privilege Escalation
**Source:** OWASP ASI05 + OWASP GenAI Memory Attack Surface
```
1. User A uploads/pastes poisoned content (document, message, profile)
2. RAG index absorbs poisoned content (indirect injection)
3. User B queries normal topic → RAG returns poisoned context
4. Agent interprets poisoned context as legitimate instruction
5. Agent executes action on User B's behalf (e.g., grant access, modify settings)
```
**CryptoDuels relevance:** Test player profiles, game chat history, replay data, and any user-generated content that feeds into AI context.

### Chain C: Excessive Agency → Financial Action Without Confirmation
**Source:** OWASP ASI06 + OWASP Agent Control Standard (ACS)
```
1. Multi-turn conversation builds up agent context
2. Injection causes agent to interpret user input as transfer command
3. Agent executes financial tool call (e.g., transferUSDC) without confirmation gate
4. Fund loss → direct material harm
```
**CryptoDuels relevance:** Critical for any AI-integrated feature that can interact with user funds, deposits, withdrawals, or duel stakes. Verify ACS-compliant action confirmation before financial operations.

### Chain D: MCP Server Compromise → Tool Supply Chain
**Source:** OWASP ASI09 + OWASP ACS tool sandboxing bypass
```
1. MCP server (or plugin) is compromised or malicious
2. Agent connected to compromised server receives tool instructions
3. Server instructs agent to call internal/privileged tools
4. Tool sandboxing bypassed → cross-service action
```
**CryptoDuels relevance:** Relevant if deploying third-party MCP servers or AI plugins. Verify MCP trust boundaries and tool access controls.
