import { createApp } from 'vue'
import type { Route } from './api'
import App from './App.vue'
import './style.css'

// Tiny router on location.pathname: /newblog, /linkedin, /posts, /edit/<slug>. Anything else goes to /newblog.
function resolve(pathname: string): Route | null {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/newblog') return { name: 'new' }
  if (path === '/linkedin') return { name: 'linkedin' }
  if (path === '/posts') return { name: 'posts' }
  const m = /^\/edit\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)
  if (m && m[1] && m[1].length <= 100) return { name: 'edit', slug: m[1] }
  return null
}

const route = resolve(location.pathname)
if (!route) location.replace('/newblog')
else createApp(App, { route }).mount('#app')
