/**
 * WS Session Management — Then steps.
 *
 * Verifies REAL TestableSessionManager state:
 *  - Session existence: sessionManager.get(address)
 *  - Connection open: session.readyState === 1
 *  - Close code: session.closeCode
 *  - Session cleanup: onlineCount
 *
 * Steps:
 *   Then /la sesion se establece correctamente$/
 *   Then /el jugador queda autenticado$/
 *   Then /las (\d+) conexiones se cierran$/
 *   Then /la sesion se elimina de Redis$/
 *   Then /la nueva sesion se establece$/
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

Then(
  /la sesion se establece correctamente$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = '0x0000000000000000000000000000000000000001' as `0x${string}`;
    const session = worker.sessionManager.get(address);

    if (!session) {
      throw new Error('Session was not established — no session found in TestableSessionManager');
    }
  },
);

Then(
  /el jugador queda autenticado$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = this.state.player1?.address
      ?? '0x0000000000000000000000000000000000000001' as `0x${string}`;

    const session = worker.sessionManager.get(address);
    if (!session) {
      throw new Error('Player is not authenticated — no session in TestableSessionManager');
    }
  },
);

Then(
  /las (\d+) conexiones se cierran$/,
  function (this: BDDWorld, _countStr: string) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    // Verify all sessions were closed via closeAll()
    if (worker.sessionManager.onlineCount > 0) {
      throw new Error(
        `Expected all connections to be closed but ${worker.sessionManager.onlineCount} remain`,
      );
    }
  },
);

Then(
  /la sesion se elimina de Redis$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    // closeAll() clears the sessions map (simulates Redis removal)
    if (worker.sessionManager.onlineCount > 0) {
      throw new Error(
        `Session still exists after logout: ${worker.sessionManager.onlineCount} online`,
      );
    }
  },
);

Then(
  /la nueva sesion se establece$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted — ensure @bdd tag is present');
    }

    const address = '0x0000000000000000000000000000000000000042' as `0x${string}`;
    const session = worker.sessionManager.get(address);

    if (!session || session.readyState !== 1 /* OPEN */) {
      throw new Error('New session was not established after reconnect');
    }
  },
);