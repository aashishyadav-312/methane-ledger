// Builds the app for the site root, /methane-ledger/ (v2 is the default site; v1 lives under /v1/). Sets BASE_PATH, then
// runs vite (no extra dependency needed on Windows).
import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vite', 'build'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, BASE_PATH: '/methane-ledger/' },
});
process.exit(result.status ?? 1);
