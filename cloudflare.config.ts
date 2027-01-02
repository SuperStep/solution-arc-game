// Deploy target for sa.gordeev.dev. The site is static, so the Worker has no
// entrypoint: `cf deploy ./dist` uploads the staged files as its assets.
// Plain object, not defineConfig(), to keep the repo free of npm dependencies.
export default {
  worker: {
    name: 'solution-arc-game',
    compatibilityDate: '2026-12-17',
  },
};
