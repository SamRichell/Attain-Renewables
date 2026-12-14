import { defineConfig } from 'vitest/config'
import { cloudflareTest } from '@cloudflare/vitest-plugin'

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-12-12',
        r2Buckets: ['BLOG_BUCKET'],
      },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
})
