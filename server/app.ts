import { allowance } from './quota.js'
import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { InputError } from '../shared/input.js'
import type { StreamMessage } from '../shared/types.js'
import { safeError, AnalysisError, MODEL } from './gemini.js'
import { readInputs, webRoot } from './input.js'
import { analyze } from './pipeline.js'

/** No request bodies or model replies are written to disk or logged. */
export async function createApp(development = false) {
  const app = express()
  if (process.env.K_SERVICE) app.set('trust proxy', 1)
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: development
        ? false
        : {
            directives: {
              'default-src': ["'self'"],
              'script-src': ["'self'", "'wasm-unsafe-eval'"],
              'worker-src': ["'self'"],
              'img-src': ["'self'", 'data:', 'blob:'],
              'media-src': ["'self'", 'blob:'],
              'font-src': ["'self'"],
              'connect-src': ["'self'"],
              'object-src': ["'none'"],
              'frame-ancestors': ["'none'"],
              'upgrade-insecure-requests': null,
            },
          },
      strictTransportSecurity: development ? false : undefined,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  )
  const enabled = !!process.env.GEMINI_API_KEY
  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true, live: enabled, model: MODEL })
  })
  const limit = rateLimit({
    windowMs: 10 * 60_000,
    limit: 6,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      message: 'That is the limit for this connection. Wait a few minutes or open an example.',
    },
  })
  let active = 0
  const claim = allowance()
  app.post(
    '/api/analyze',
    limit,
    (req, res, next) => {
      if (!enabled)
        throw new AnalysisError(
          503,
          'Live analysis is not configured on this server. You can still explore the examples.',
        )
      if (req.get('sec-fetch-site') === 'cross-site' || !req.is('application/json'))
        throw new AnalysisError(400, 'Use the upload form or send a JSON request.')
      if (active >= 2)
        throw new AnalysisError(429, 'Two analyses are running. Please retry shortly.', 20)
      active++
      res.once('close', () => {
        active--
      })
      next()
    },
    express.json({ limit: '18mb', inflate: false }),
    async (req, res) => {
      const control = new AbortController()
      res.once('close', () => control.abort())
      const signal = AbortSignal.any([control.signal, AbortSignal.timeout(220_000)])
      const send = (message: StreamMessage) => {
        if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(message) + '\n')
      }
      const data = await readInputs(req.body)
      req.body = null
      signal.throwIfAborted()
      await claim()
      signal.throwIfAborted()
      res.status(200).set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      })
      try {
        const report = await analyze(data, send, signal)
        send({ type: 'result', report })
      } catch (e) {
        const err = safeError(e)
        console.warn('Analysis stopped', err.code)
        send({ type: 'error', message: err.message, retryAfter: err.retryAfter })
      } finally {
        res.end()
      }
    },
  )
  app.use('/api', (_req, res) => res.status(404).json({ message: 'Unknown operation.' }))
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) {
      res.end()
      return
    }
    if (error instanceof InputError) {
      res.status(400).json({ message: error.message })
      return
    }
    if (error.type === 'entity.too.large') {
      res.status(413).json({ message: 'Upload too large. Limit combined videos to 12 MB.' })
      return
    }
    if (error.type === 'entity.parse.failed' || error.type === 'encoding.unsupported') {
      res.status(400).json({ message: 'Send an uncompressed JSON object.' })
      return
    }
    const err = safeError(error)
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter))
    res.status(err.code).json({ message: err.message, retryAfter: err.retryAfter })
  }
  app.use(errors)
  if (development) {
    const { createServer } = await import('vite')
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
    app.use(vite.middlewares)
  } else {
    app.use(
      express.static(webRoot, {
        setHeaders(res, path) {
          if (path.includes('/assets/'))
            res.setHeader('Cache-Control', 'public,max-age=31536000,immutable')
          if (path.endsWith('.mp4') || path.endsWith('.webp'))
            res.setHeader('Cache-Control', 'public,max-age=86400')
        },
      }),
    )
  }
  return app
}
