import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Serve below a path prefix like the production GitHub Pages installation.
const baseURL = 'http://127.0.0.1:4179/nodenote/';
const localChrome = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    launchOptions: { executablePath:localChrome },
    viewport: {width:1280,height:800},
    trace: 'retain-on-failure'
  },
  workers:1,
  webServer: {
    command:'vite preview --base=/nodenote/ --host 127.0.0.1 --port 4179 --strictPort',
    url:baseURL
  }
});

