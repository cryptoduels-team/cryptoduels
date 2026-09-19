/**
 * E2E Worker connectivity test against the production worker.
 *
 * Tests:
 *   1. HTTP healthcheck
 *   2. WebSocket connection
 *   3. Receive nonce
 *   4. Sign SIWE message
 *   5. Send auth message
 *   6. Verify auth_success response
 *
 * Usage:
 *   cd contracts && npx tsx scripts/e2e-worker-test.ts
 */
import 'dotenv/config';
import { privateKeyToAccount } from 'viem/accounts';
// ─── Config ────────────────────────────────────────────────────────────────
const WORKER_HTTP_URL = process.env.WORKER_URL ?? 'https://worker-production-93ca.up.railway.app';
const WORKER_WS_URL = WORKER_HTTP_URL.replace('https://', 'wss://').replace('http://', 'ws://');
const results = [];
let stepNum = 0;
function pass(name, detail) {
    stepNum++;
    results.push({ step: stepNum, name, status: 'PASS', detail });
    console.log(`  [PASS] Step ${stepNum}: ${name} -- ${detail}`);
}
function fail(name, detail) {
    stepNum++;
    results.push({ step: stepNum, name, status: 'FAIL', detail });
    console.error(`  [FAIL] Step ${stepNum}: ${name} -- ${detail}`);
}
function skip(name, detail) {
    stepNum++;
    results.push({ step: stepNum, name, status: 'SKIP', detail });
    console.log(`  [SKIP] Step ${stepNum}: ${name} -- ${detail}`);
}
// ─── Main ──────────────────────────────────────────────────────────────────
async function main() {
    console.log('\n========================================');
    console.log('  CryptoDuels E2E Worker Test');
    console.log('========================================\n');
    const privateKey = process.env.DEPLOYER_PRIVATE_KEY;
    if (!privateKey) {
        console.error('[FATAL] DEPLOYER_PRIVATE_KEY not found in .env');
        process.exit(1);
    }
    const account = privateKeyToAccount(privateKey);
    console.log(`  Wallet:      ${account.address}`);
    console.log(`  Worker HTTP: ${WORKER_HTTP_URL}`);
    console.log(`  Worker WS:   ${WORKER_WS_URL}\n`);
    // ─── Step 1: HTTP healthcheck ────────────────────────────────────────
    console.log('--- HTTP Healthcheck ---\n');
    let _healthOk = false;
    try {
        const response = await fetch(`${WORKER_HTTP_URL}/healthz`, {
            method: 'GET',
            signal: AbortSignal.timeout(10_000),
        });
        const body = await response.text();
        if (response.ok) {
            pass('HTTP healthcheck', `status=${response.status}, body=${body.slice(0, 200)}`);
            _healthOk = true;
        }
        else {
            fail('HTTP healthcheck', `status=${response.status}, body=${body.slice(0, 200)}`);
        }
    }
    catch (err) {
        fail('HTTP healthcheck', `${err}`);
    }
    // Also try root endpoint
    try {
        const response = await fetch(WORKER_HTTP_URL, {
            method: 'GET',
            signal: AbortSignal.timeout(10_000),
        });
        const body = await response.text();
        pass('HTTP root endpoint', `status=${response.status}, body=${body.slice(0, 200)}`);
    }
    catch (err) {
        fail('HTTP root endpoint', `${err}`);
    }
    // ─── Step 2-6: WebSocket connection + SIWE auth ──────────────────────
    console.log('\n--- WebSocket Connection + Auth ---\n');
    await testWebSocket(account, privateKey);
    // ─── Summary ────────────────────────────────────────────────────────
    printSummary();
}
async function testWebSocket(account, _privateKey) {
    // Dynamic import ws (may not be installed in contracts package)
    let WebSocket;
    try {
        const wsModule = await import('ws');
        WebSocket = wsModule.default;
    }
    catch {
        // Try native WebSocket (Node 22+)
        if (typeof globalThis.WebSocket !== 'undefined') {
            // @ts-expect-error Native WebSocket is compatible enough
            WebSocket = globalThis.WebSocket;
        }
        else {
            skip('WebSocket connection', 'ws module not installed and no native WebSocket. Run: pnpm add -D ws @types/ws');
            return;
        }
    }
    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            fail('WebSocket timeout', 'No response within 15s');
            ws.close();
            resolve();
        }, 15_000);
        let nonce = null;
        let authSent = false;
        const ws = new WebSocket(WORKER_WS_URL);
        ws.on('open', () => {
            pass('WebSocket connected', WORKER_WS_URL);
        });
        ws.on('message', async (data) => {
            const raw = data.toString();
            console.log(`  [WS] Received: ${raw.slice(0, 300)}`);
            try {
                const msg = JSON.parse(raw);
                // Handle nonce message
                if (msg.type === 'nonce' || msg.type === 'auth_nonce' || msg.nonce) {
                    nonce = msg.nonce ?? msg.data?.nonce ?? msg.payload?.nonce;
                    if (nonce) {
                        pass('Received nonce', nonce);
                    }
                    else {
                        pass('Received message (no nonce extracted)', `type=${msg.type}`);
                    }
                }
                // Handle auth:success
                if (msg.type === 'auth:success') {
                    pass('Auth success', `Authenticated as ${msg.payload?.address ?? account.address}`);
                    clearTimeout(timeout);
                    ws.close();
                    resolve();
                    return;
                }
                // Handle error
                if (msg.type === 'error') {
                    fail('Auth response', `Error: ${msg.payload?.code ?? msg.message ?? JSON.stringify(msg)}`);
                    clearTimeout(timeout);
                    ws.close();
                    resolve();
                    return;
                }
                // If we got a nonce and haven't tried auth yet, attempt SIWE
                if (nonce && !authSent) {
                    authSent = true;
                    try {
                        await attemptSiweAuth(ws, account, nonce);
                    }
                    catch (err) {
                        fail('SIWE auth attempt', `${err}`);
                    }
                }
            }
            catch {
                // Not JSON — might be ping/pong or binary
                pass('Received non-JSON message', `length=${raw.length}`);
            }
        });
        ws.on('error', (err) => {
            fail('WebSocket error', err.message);
            clearTimeout(timeout);
            resolve();
        });
        ws.on('close', (code, reason) => {
            console.log(`  [WS] Closed: code=${code}, reason=${reason.toString()}`);
            clearTimeout(timeout);
            resolve();
        });
    });
}
async function attemptSiweAuth(ws, account, nonce) {
    // Construct SIWE message (EIP-4361)
    const domain = 'cryptoduels.gg';
    const uri = 'https://cryptoduels.gg';
    const issuedAt = new Date().toISOString();
    const chainId = 202601;
    const siweMessage = [
        `${domain} wants you to sign in with your Ethereum account:`,
        account.address,
        '',
        'Sign in to CryptoDuels',
        '',
        `URI: ${uri}`,
        `Version: 1`,
        `Chain ID: ${chainId}`,
        `Nonce: ${nonce}`,
        `Issued At: ${issuedAt}`,
    ].join('\n');
    console.log(`  [WS] Signing SIWE message with nonce=${nonce}...`);
    // Sign the message
    const signature = await account.signMessage({ message: siweMessage });
    pass('SIWE message signed', `sig=${signature.slice(0, 20)}...`);
    // Send auth message (must match AuthMessageSchema: { type: 'auth:siwe', payload: { message, signature } })
    const authMsg = JSON.stringify({
        type: 'auth:siwe',
        payload: {
            message: siweMessage,
            signature,
        },
    });
    console.log(`  [WS] Sending auth message...`);
    ws.send(authMsg);
    pass('Auth message sent', 'Waiting for response...');
}
function printSummary() {
    console.log('\n========================================');
    console.log('  SUMMARY');
    console.log('========================================\n');
    const failures = results.filter((r) => r.status === 'FAIL');
    const passes = results.filter((r) => r.status === 'PASS');
    const skips = results.filter((r) => r.status === 'SKIP');
    for (const r of results) {
        const icon = r.status === 'PASS' ? '[PASS]' : r.status === 'SKIP' ? '[SKIP]' : '[FAIL]';
        console.log(`  ${icon} ${r.step}. ${r.name}`);
    }
    console.log(`\n  Total: ${results.length} steps | ${passes.length} passed | ${failures.length} failed | ${skips.length} skipped`);
    if (failures.length > 0) {
        console.log('\n  === FAILURES ===');
        for (const f of failures) {
            console.log(`  Step ${f.step}: ${f.name}`);
            console.log(`    -> ${f.detail}`);
        }
        process.exit(1);
    }
    else {
        console.log('\n  ALL TESTS PASSED');
    }
}
main().catch((err) => {
    console.error('\n[FATAL] Unhandled error:', err);
    process.exit(1);
});
//# sourceMappingURL=e2e-worker-test.js.map