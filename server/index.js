import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import express from 'express'
import { mergeData } from './data.js'

const port = Number(process.env.PORT ?? 8080)
const databasePath = process.env.DB_PATH ?? '/data/tracker.sqlite'
const appDirectory = dirname(fileURLToPath(import.meta.url))
const publicDirectory = join(appDirectory, '..', 'dist')

mkdirSync(dirname(databasePath), { recursive: true })
const database = new Database(databasePath)
database.pragma('journal_mode = WAL')
database.pragma('synchronous = FULL')
database.exec(`
  create table if not exists tracker_state (
    id integer primary key check (id = 1),
    data text not null,
    updated_at text not null
  )
`)

const readState = database.prepare('select data from tracker_state where id = 1')
const writeState = database.prepare(`
  insert into tracker_state (id, data, updated_at)
  values (1, ?, ?)
  on conflict(id) do update set data = excluded.data, updated_at = excluded.updated_at
`)
const saveTransaction = database.transaction((next) => {
  const row = readState.get()
  const current = row ? JSON.parse(row.data) : null
  const merged = mergeData(current, next)
  const serialized = JSON.stringify(merged)
  if (serialized !== row?.data) writeState.run(serialized, merged.updatedAt)
  return { data: merged, changed: serialized !== row?.data }
})

const app = express()
const subscribers = new Set()
const jsonParser = express.json({ limit: '10mb', strict: true })

function requireSameOrigin(request, response, next) {
  const origin = request.get('Origin')
  if (origin) {
    try {
      if (new URL(origin).host !== request.get('host')) {
        response.status(403).json({ error: 'Cross-origin requests are not allowed.' })
        return
      }
    } catch {
      response.status(403).json({ error: 'Invalid request origin.' })
      return
    }
  }
  next()
}

function isTrackerData(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    value.version === 1 &&
    Array.isArray(value.habits) &&
    Array.isArray(value.years) &&
    Array.isArray(value.days) &&
    Array.isArray(value.checkIns) &&
    Array.isArray(value.fafoEntries),
  )
}

function broadcastChange(updatedAt) {
  const message = `data: ${JSON.stringify({ updatedAt })}\n\n`
  for (const subscriber of subscribers) {
    if (!subscriber.destroyed) subscriber.write(message)
  }
}

app.disable('x-powered-by')
app.use('/api', requireSameOrigin)
app.get('/api/health', (_request, response) => {
  response.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

app.get('/api/data', (_request, response) => {
  const row = readState.get()
  response.set('Cache-Control', 'no-store').json({ data: row ? JSON.parse(row.data) : null })
})

app.put('/api/data', jsonParser, (request, response) => {
  if (!isTrackerData(request.body?.data)) {
    response.status(400).json({ error: 'Invalid tracker data.' })
    return
  }

  const incoming = {
    ...request.body.data,
    updatedAt: request.body.data.updatedAt ?? new Date().toISOString(),
  }
  const saved = saveTransaction(incoming)
  response.set('Cache-Control', 'no-store').json({ data: saved.data })
  if (saved.changed) broadcastChange(saved.data.updatedAt)
})

app.get('/api/events', (request, response) => {
  response.writeHead(200, {
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream',
    'X-Accel-Buffering': 'no',
  })
  response.write('retry: 3000\n: connected\n\n')
  subscribers.add(response)

  const heartbeat = setInterval(() => {
    if (!response.destroyed) response.write(': keep-alive\n\n')
  }, 20_000)

  request.on('close', () => {
    clearInterval(heartbeat)
    subscribers.delete(response)
  })
})

app.use(express.static(publicDirectory, { etag: true, maxAge: '1h' }))
app.get(/.*/, (_request, response) => {
  response.set('Cache-Control', 'no-cache').sendFile(join(publicDirectory, 'index.html'))
})

app.use((error, _request, response, _next) => {
  if (error?.type === 'entity.too.large') {
    response.status(413).json({ error: 'Backup is larger than the 10 MB limit.' })
    return
  }
  console.error('Tracker request failed:', error)
  if (!response.headersSent) response.status(500).json({ error: 'Tracker server error.' })
})

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Tracker server listening on port ${port}; database: ${databasePath}`)
})

function shutdown() {
  for (const subscriber of subscribers) subscriber.end()
  subscribers.clear()
  server.close(() => {
    database.close()
    process.exit(0)
  })
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
