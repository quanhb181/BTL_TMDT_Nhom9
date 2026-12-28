const base = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api/v1').replace(/\/+$/, '')
export const isMock = import.meta.env.VITE_USE_MOCK === 'true'
export function paramsOf(filters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v != null && v !== '' && v !== 'all'),
  )
}
export async function request(path, filters = {}, signal, version) {
  const params = paramsOf(filters)
  let result
  if (import.meta.env.MODE === 'offline') {
    const { answer } = await import('../../../shared/query.js')
    const snapshot = await window.hpSnapshot
    signal?.throwIfAborted()
    result = answer(snapshot, path, params)
  } else if (isMock) {
    const [{ default: snapshot }, { answer }] = await Promise.all([
      import('../../../fixtures/demo.json'),
      import('../../../shared/query.js'),
    ])
    signal?.throwIfAborted()
    result = answer(snapshot, path, params)
  } else {
    const timer = AbortSignal.timeout(30000)
    const combined = signal ? AbortSignal.any([signal, timer]) : timer
    const qs = new URLSearchParams(params).toString()
    let resp
    try {
      resp = await fetch(base + path + (qs ? '?' + qs : ''), { signal: combined })
    } catch (e) {
      if (signal?.aborted) throw e
      throw Error(
        timer.aborted
          ? 'API phản hồi quá chậm.'
          : 'Không kết nối được API. Kiểm tra backend và cổng 3001.',
      )
    }
    try {
      result = await resp.json()
    } catch {
      throw Error('API chưa trả về JSON hợp lệ.')
    }
    if (resp.status === 409 && result?.error?.code === 'STALE')
      throw Object.assign(Error('Dữ liệu vừa được cập nhật.'), { code: 'STALE' })
    if (!resp.ok) throw Error(result.error?.message || 'Lỗi máy chủ.')
  }
  if (version && result.dataset_version !== version)
    throw Object.assign(Error('Đang đồng bộ phiên bản dữ liệu…'), { code: 'STALE' })
  return result.data
}
