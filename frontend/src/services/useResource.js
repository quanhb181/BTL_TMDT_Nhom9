import { useState, useEffect } from 'react'
import { paramsOf, request } from './apiClient'
export function useResource(path, query, version, reload, stale, delay = 0) {
  const [state, store] = useState({})
  const hash = JSON.stringify([path, paramsOf(query), version, reload])
  // Reopening a layer can reuse its last successful response for this snapshot.
  const cached = !!version && path?.startsWith('/layers/') && state.hash === hash && !!state.value
  useEffect(() => {
    if (!path || cached) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      request(path, JSON.parse(hash)[1], abort.signal, version)
        .then((value) => {
          if (!abort.signal.aborted) store({ hash, value })
        })
        .catch((err) => {
          if (abort.signal.aborted) return
          if (err.code === 'STALE') stale()
          else store({ hash, error: 'Không thể tải dữ liệu. Vui lòng thử lại.' })
        })
    }, delay)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [hash, path, version, stale, delay, cached])
  if (!path) return {}
  return hash === state.hash ? state : { loading: true }
}
