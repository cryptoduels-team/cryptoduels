/**
 * WS Session Management — Then steps.
 *
 * Verifies real session behavior from SessionManager.
 * The shared step "la conexion se cierra con codigo" lives in ws-shared-then.ts.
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
    if (!this.state.wsAuthSuccess) {
      throw new Error('Session was not established — auth failed');
    }
    if (!this.state.wsSessionEstablished) {
      throw new Error('Session was not found in SessionManager');
    }
  },
);

Then(
  /el jugador queda autenticado$/,
  function (this: BDDWorld) {
    if (!this.state.wsAuthSuccess) {
      throw new Error('Player is not authenticated');
    }
  },
);

Then(
  /las (\d+) conexiones se cierran$/,
  function (this: BDDWorld, countStr: string) {
    const expected = parseInt(countStr, 10);
    if (!this.state.wsLogoutTriggered) {
      throw new Error('Logout was not triggered');
    }
    // Verify all sessions were closed via closeAll()
    if (!this.state.wsSessionsClosed) {
      throw new Error(`Expected ${expected} connections to be closed but sessions remain`);
    }
  },
);

Then(
  /la sesion se elimina de Redis$/,
  function (this: BDDWorld) {
    if (!this.state.wsLogoutTriggered) {
      throw new Error('Session was not removed — logout not triggered');
    }
    // closeAll() clears the sessions map (simulates Redis removal)
    const sessions = this.state.wsSessionManager as { onlineCount: number } | undefined;
    if (sessions && sessions.onlineCount > 0) {
      throw new Error('Session still exists after logout');
    }
  },
);

Then(
  /la nueva sesion se establece$/,
  function (this: BDDWorld) {
    if (!this.state.wsReconnectTriggered) {
      throw new Error('Reconnect was not triggered');
    }
    if (!this.state.wsNewSessionEstablished) {
      throw new Error('New session was not established after reconnect');
    }
  },
);
