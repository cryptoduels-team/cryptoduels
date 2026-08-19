const fs = require('fs');
const path = require('path');
const root = 'specs/step-definitions';
const dirs = [
  'game-resolution',
  'ws',
  'duel-lifecycle',
  'matchmaking',
  'events',
  'shared',
  'monitoring-reliability',
  'auth',
];
for (const dir of dirs) {
  const fpath = path.join(root, dir);
  try {
    const files = fs.readdirSync(fpath);
    for (const file of files) {
      if (!file.endsWith('.ts')) continue;
      if (file === 'types.ts') continue;
      const fp = path.join(fpath, file);
      const content = fs.readFileSync(fp, 'utf8');
      const lines = content.split('\n');

      // Only count step definition files (must have at least 1 Given/When/Then)
      if (!content.match(/^(Given|When|Then)\(/m)) continue;

      const g = content.split('\n').filter((l) => l.trim().startsWith('Given(')).length;
      const w = content.split('\n').filter((l) => l.trim().startsWith('When(')).length;
      const t = content.split('\n').filter((l) => l.trim().startsWith('Then(')).length;

      // Production code check
      const c = [
        /vault\.(seed|getBalance|deposit|withdraw|getEscrow|releaseEscrow|addEscrow|getUsdcBalance|setPlayerInDuel|addPendingDeposit|clearPending)/,
        /matchmaking\.(addPlayer|removePlayer|isInQueue|tryMatch|clearDuel|tryMatchPlayers)/,
        /CircuitBreaker|cb\.execute|cb\.currentState|CircuitOpenError/,
        /DuelReaper|reaper\.(start|stop|tick)/,
        /OperatorBalanceMonitor|balanceMonitor\.(check|start|stop|getValue)/,
        /withRetry|isTransientError/,
        /HealthServer|healthServer\.(setState|close|listen|getState)/,
        /sessionManager\.(register|closeAll|logout|extendTTL|get|remove|onlineCount)/,
        /bddAuthHelper|NonceManager|verifier\.(verify|consume|generate)/,
        /duelCreator\.|createDuel\(/,
        /pongGame|PongGameManager|this\.state\.worker\.pong/,
        /chessGame|ChessGame|antiCheat|ChessEngine/,
        /TypedEventBus|removeAllListeners|bus\.(on|emit|removeAll)/,
        /createDuel|createBDDPlayer|createFakeSocket|bootBDDWorker|bdd-helpers/,
        /worker\.vault|worker\.matchmaking|worker\.sessionManager|worker\.deliveryManager|worker\.saga/,
        /TestableVault|vault\.seedUsdcBalance|vault\.seedVaultBalance/,
        /new HealthServer|new OperatorBalanceMonitor|new DuelReaper/,
      ];

      const prod = c.map((r) => r.test(content)).filter(Boolean);
      const hasProd = prod.length > 0;
      const prodKeys = [];
      if (/vault\.(seed|getBalance|deposit|withdraw)/.test(content)) prodKeys.push('vault');
      if (/matchmaking\./i.test(content)) prodKeys.push('mm');
      if (/CircuitBreaker|cb\.execute/i.test(content)) prodKeys.push('cb');
      if (/DuelReaper|reaper\./i.test(content)) prodKeys.push('reaper');
      if (/OperatorBalanceMonitor|balanceMonitor\./i.test(content))
        prodKeys.push('balance-monitor');
      if (/withRetry|isTransientError/.test(content)) prodKeys.push('retry');
      if (/HealthServer/.test(content)) prodKeys.push('health');
      if (/sessionManager\./.test(content)) prodKeys.push('session');
      if (/bddAuthHelper|NonceManager/.test(content)) prodKeys.push('siwe');
      if (/duelCreator|createDuel/.test(content)) prodKeys.push('saga');
      if (/pongGame|PongGameManager/.test(content)) prodKeys.push('pong');
      if (/chessGame|antiCheat/.test(content)) prodKeys.push('chess');
      if (/TypedEventBus|removeAllListeners/.test(content)) prodKeys.push('events');
      if (/createBDDPlayer|createFakeSocket|bootBDDWorker/.test(content)) prodKeys.push('helpers');
      if (
        /worker\.vault|worker\.matchmaking|worker\.sessionManager|worker\.deliveryManager/.test(
          content,
        )
      )
        prodKeys.push('worker-full');
      if (/healthServer|HealthServer/.test(content)) prodKeys.push('health');
      if (/new CircuitBreaker|new DuelReaper|new OperatorBalanceMonitor/.test(content))
        prodKeys.push('new-instances');

      // Check for state-only/VOID steps by pattern
      // A step that only sets this.state.x = value without calling production code
      // This is a rough heuristic: count steps that have only state assignments
      let rawStateOnly = 0;
      const stepLines = content.split('\n');
      for (let i = 0; i < stepLines.length; i++) {
        const line = stepLines[i].trim();
        if (line.match(/^this\.state\.\w+\s*=\s*[^vV]/)) {
          // Pure state assignment (not vault, vite, vi etc)
          if (
            !line.match(
              /vault|worker|matchmaking|session|CircuitBreaker|operator|health|pong|chess|bus|duel/i,
            )
          ) {
            rawStateOnly++;
          }
        }
      }

      console.log(
        dir +
          '/' +
          file +
          '|' +
          lines.length +
          'L|G:' +
          g +
          'W:' +
          w +
          'T:' +
          t +
          '|P:' +
          hasProd +
          '|' +
          prodKeys.join(';') +
          '|raw-so:' +
          rawStateOnly,
      );
    }
  } catch (e) {
    console.log(dir + ':ERR', e.message);
  }
}
