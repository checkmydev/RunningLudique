import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1, // WebGL logiciel en headless : deux navigateurs en parallèle ralentissent trop les animations
  use: { baseURL: 'http://localhost:5199' },
  projects: [{ name: 'tablette', use: { ...devices['Galaxy Tab S4'] } }],
  webServer: { command: 'npm run dev -- --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: true },
});
