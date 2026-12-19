/** Inside Claude the app has no /media files of its own: point them at the live site. */
const BASE = 'https://v2-fit.vercel.app'
export function useRemoteMedia() {
  const fix = (v: string | null) => (v && v.startsWith('/media/') ? BASE + v : null)
  const f = window.fetch.bind(window)
  window.fetch = ((i: RequestInfo | URL, o?: RequestInit) => (typeof i === 'string' && i.startsWith('/media/') ? f(BASE + i, o) : f(i, o))) as typeof fetch
  const attrs = ['src', 'poster']
  const walk = (el: Element) => { for (const a of attrs) { const n = fix(el.getAttribute(a)); if (n) el.setAttribute(a, n) } }
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'attributes') walk(m.target as Element); else m.addedNodes.forEach((n) => { if (n.nodeType === 1) { walk(n as Element); (n as Element).querySelectorAll('[src],[poster]').forEach(walk) } }) } })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: attrs })
}
