import { createApp } from './app.js'
const port = Number(process.env.PORT || 8080)
const dev = process.argv.includes('--dev')
const app = await createApp(dev)
const server = app.listen(port, dev ? '127.0.0.1' : '0.0.0.0', () =>
  console.info(`Failure Lens listening on port ${port}`),
)
server.requestTimeout = 60_000
server.headersTimeout = 20_000
process.on('SIGTERM', () => server.close())
