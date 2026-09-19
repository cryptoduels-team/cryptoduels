import * as artifacts from '../generated/artifacts/index.js';
import { extensions } from './config.js';
export { artifacts };
import { setupDeployScripts } from 'rocketh';
const { deployScript } = setupDeployScripts(extensions);
export { deployScript };
//# sourceMappingURL=deploy.js.map