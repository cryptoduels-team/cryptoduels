/**
 * Event registration Then + Given steps — chain/WS assertions.
 *
 * Already production-first: all steps record events via
 * this.recordChainEvent() / this.recordWSNotification() which use
 * the BDDWorld's production-capable chainEvents/notifications arrays.
 * No changes needed — these are already clean.
 */

import { Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Event recording steps (no BDD fallback needed) ───────────────────────
