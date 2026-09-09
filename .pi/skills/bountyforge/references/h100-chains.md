# H100 Proven A→B Chains

From HackerOne Top 100 Upvoted. Every chain was reported, triaged, and paid.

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
