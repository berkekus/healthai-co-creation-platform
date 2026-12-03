import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Opens each new page at its top. Without it the window kept the previous
 * page's scroll position, so following a link from the bottom of a long page
 * landed at the bottom of the next one. Back/forward (POP) is left to the
 * browser, and query-only changes such as list filters keep their position.
 *
 * A link with a hash ("/#how") opens at that section instead, whether it
 * comes from another page or from the same one, and every click counts —
 * following the same section link twice scrolls there twice, as a plain
 * anchor would.
 */
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  const navigationType = useNavigationType()
  const previous = useRef({ pathname, hash })

  useEffect(() => {
    const pathChanged = pathname !== previous.current.pathname
    const hashCleared = !hash && Boolean(previous.current.hash)
    previous.current = { pathname, hash }
    if (navigationType === 'POP') return

    if (hash) {
      // The target page may still be rendering; look for the section on the next frame.
      const frame = requestAnimationFrame(() => {
        let id = hash.slice(1)
        try { id = decodeURIComponent(id) } catch { /* a malformed hash is used as typed */ }
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
      return () => cancelAnimationFrame(frame)
    }
    if (pathChanged || hashCleared) window.scrollTo(0, 0)
    // `key` is new on every navigation, so clicking the same link again runs this too.
  }, [pathname, hash, key, navigationType])

  return null
}
