import sys

with open('Y:/cryptoduels/docs/constitutions/SIWE-CONSTITUTION.md', 'r', encoding='utf-8') as f:
    content = f.read()

old = '| **Cleanup interval 1 min** | Cleanup on-access (lazy) o on-generate | Lazy cleanup deja el store creciendo si las generaciones son densas y los consumes raros. On-generate añade un walk del Map cada N inserts — peor amortizado. 1 min interval con `unref()` no bloquea shutdown y mantiene store acotado |'

new = '| **Cleanup interval 1 min** | ~~Cleanup on-access (lazy) o on-generate~~ → **DESCARTADO**. TTL 300s + GETDEL atómico manejan expiración sin timer. `nonce.ts:6` declara "TTL handles expiry automatically — no cleanup timer needed". `unref()` no aplica porque no hay timer. |'

if old not in content:
    print("Pattern not found!", file=sys.stderr)
    sys.exit(1)

content = content.replace(old, new)

with open('Y:/cryptoduels/docs/constitutions/SIWE-CONSTITUTION.md', 'w', encoding='utf-8') as f:
    f.write(content)

print('Done')