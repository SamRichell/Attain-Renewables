export interface Env {
  BLOG_BUCKET: R2Bucket
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
  ALLOWED_EMAILS: string
  ADMIN_ORIGIN: string
  PUBLIC_SITE_URL: string
}

type WorkerEnv = Env

declare global {
  namespace Cloudflare {
    // Lets `import { env } from 'cloudflare:workers'` know our bindings.
    interface Env extends WorkerEnv {}
  }
}
