import { useState, useEffect } from 'react'
import { paramsOf, request } from './apiClient'
export function useResource(path, query, version, reload, stale, delay = 0) {
  const [state, store] = useState({})
  const hash = JSON.stringify([path, paramsOf(query), version, reload])
  useEffect(() => {
    if (!path) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      request(path, JSON.parse(hash)[1], abort.signal, version)
        .then((value) => {
          if (!abort.signal.aborted) store({ hash, value })
        })
        .catch((err) => {
          if (abort.signal.aborted) return
          if (err.code === 'STALE') stale()
          else store({ hash, error: err.message })
        })
    }, delay)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [hash, path, version, stale, delay])
  if (!path) return {}
  return hash === state.hash ? state : { loading: true }
}
