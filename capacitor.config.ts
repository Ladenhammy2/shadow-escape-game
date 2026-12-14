import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.devin.shadowescape',
  appName: 'Shadow Escape',
  webDir: 'www',
  // Game is fully bundled — no remote server.
  backgroundColor: '#02070a',
  android: {
    allowMixedContent: false,
  },
};

export default config;
