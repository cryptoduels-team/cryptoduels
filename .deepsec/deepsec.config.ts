import { defineConfig } from 'deepsec/config';

export default defineConfig({
  projects: [
    { id: 'cryptoduels', root: '..' },
    // <deepsec:projects-insert-above>
  ],
});
