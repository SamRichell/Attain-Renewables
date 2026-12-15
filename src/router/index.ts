import { createRouter, createWebHistory } from 'vue-router'
import Home from '../views/Home.vue'
import Products from '../views/Products.vue'
import About from '../views/About.vue'
import Blog from '../views/Blog.vue'
import BlogPost from '../views/BlogPost.vue'
import Quote from '../views/Quote.vue'
import NotFound from '../views/NotFound.vue'
import { setSeo } from '../lib/seo'

const router = createRouter({
  history: createWebHistory(),
  // Every navigation starts at the top of the page; anchors still scroll to their target
  scrollBehavior(to) {
    if (to.hash) return { el: to.hash, top: 72 }
    return { top: 0, left: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'Home',
      component: Home,
      meta: { seo: {} },
    },
    {
      path: '/products',
      name: 'Products',
      component: Products,
      meta: {
        seo: {
          title: 'Battery storage, solar and wind equipment',
          description:
            'Mobile and static battery storage, solar panels, solar lighting, wind turbines and inverters, sourced direct from manufacturers for UK businesses.',
        },
      },
    },
    {
      path: '/about',
      name: 'About',
      component: About,
      meta: {
        seo: {
          title: 'About us',
          description:
            'Attain Renewables is a family business importing renewable energy systems, components and low energy products from China for UK customers.',
        },
      },
    },
    {
      path: '/blog',
      name: 'Blog',
      component: Blog,
      meta: {
        seo: {
          title: 'News and insights',
          description: 'Insights, news and tips from the renewable energy world, from Attain Renewables.',
        },
      },
    },
    // The post page sets its own title and description once the post has loaded
    { path: '/blog/:slug', name: 'BlogPost', component: BlogPost, props: true },
    {
      path: '/quote',
      name: 'Quote',
      component: Quote,
      meta: {
        seo: {
          title: 'Get a quote estimate',
          description:
            'Get a free, no-obligation hardware cost estimate for a battery storage system, with or without solar, in a few steps.',
        },
      },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: NotFound,
      meta: { seo: { title: 'Page not found', noindex: true } },
    },
  ],
})

router.afterEach((to) => {
  const seo = to.meta.seo as { title?: string; description?: string; noindex?: boolean } | undefined
  if (seo) setSeo({ ...seo, path: to.path })
})

export default router
