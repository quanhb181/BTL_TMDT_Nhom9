import express from 'express'
import cors from 'cors'
import { answer, fault } from '../../../shared/query.js'
import { allowed } from '../config.js'

export function createApp(snapshot) {
  const app = express()
  app.disable('x-powered-by')
  app.use(cors({ origin: allowed, methods: ['GET'] }))
  app.use('/api/v1', (req, res, next) => {
    try {
      if (req.method !== 'GET') throw fault(405, 'METHOD_NOT_ALLOWED', 'Chỉ hỗ trợ GET')
      if (!snapshot) throw fault(503, 'NOT_READY', 'Chưa có bộ dữ liệu hợp lệ. Kiểm tra máy chủ.')
      res.set('Cache-Control', 'no-cache').json(answer(snapshot, req.path, req.query))
    } catch (e) {
      next(e)
    }
  })
  app.use((_req, _res, next) => next(fault(404, 'NOT_FOUND', 'Sai đường dẫn API')))
  app.use((error, _req, res, _next) => {
    if (error.status && error.code)
      return res.status(error.status).json({ error: { code: error.code, message: error.message } })
    res
      .status(500)
      .json({ error: { code: 'INTERNAL_ERROR', message: 'Máy chủ không thể xử lý yêu cầu' } })
  })
  return app
}
