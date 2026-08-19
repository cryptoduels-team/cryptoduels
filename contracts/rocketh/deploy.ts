import * as artifacts from '../generated/artifacts/index.js';
import { type Accounts, type Data, type Extensions, extensions } from './config.js';

export { artifacts };

import { setupDeployScripts } from 'rocketh';

const { deployScript } = setupDeployScripts<Extensions, Accounts, Data>(extensions);

export { deployScript };
