import { createApp } from 'vue'
import NewBlog from './NewBlog.vue'
import './style.css'

// Only /newblog exists; `/` (and anything else the SPA fallback serves) goes there.
if (location.pathname.replace(/\/+$/, '') !== '/newblog') {
  location.replace('/newblog')
} else {
  createApp(NewBlog).mount('#app')
}
