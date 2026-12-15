export const SITE_URL = 'https://www.attainrenewables.com'
export const SITE_NAME = 'Attain Renewables'
export const DEFAULT_DESCRIPTION =
  'Attain Renewables supplies battery energy storage, solar panels and wind turbines direct from manufacturers to UK businesses.'

interface SeoOptions {
  /** Page title without the site name; omit for the home page. */
  title?: string
  description?: string
  /** Path including the leading slash, used for the canonical URL. */
  path: string
  noindex?: boolean
}

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

/** Update the document title and the meta tags that search engines and link previews read. */
export function setSeo({ title, description = DEFAULT_DESCRIPTION, path, noindex = false }: SeoOptions) {
  const fullTitle = title ? `${title} | ${SITE_NAME}` : `${SITE_NAME} | Battery storage, solar and wind supplied direct`
  const url = SITE_URL + (path === '/' ? '/' : path.replace(/\/+$/, ''))

  document.title = fullTitle
  setMeta('name', 'description', description)
  setMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow')
  setMeta('property', 'og:title', fullTitle)
  setMeta('property', 'og:description', description)
  setMeta('property', 'og:url', url)
  setMeta('property', 'og:type', 'website')
  setMeta('property', 'og:site_name', SITE_NAME)
  setMeta('property', 'og:locale', 'en_GB')
  setMeta('name', 'twitter:card', 'summary')
  setMeta('name', 'twitter:title', fullTitle)
  setMeta('name', 'twitter:description', description)

  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'canonical'
    document.head.appendChild(link)
  }
  link.href = url
}
