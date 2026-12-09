import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const serverPath = fileURLToPath(new URL('./index.js', import.meta.url))

async function unusedPort() {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()))
  return port
}

async function startServer(port, databasePath) {
  const child = spawn(process.execPath, [serverPath], {
    env: {
      ...process.env,
      DB_PATH: databasePath,
      PORT: String(port),
    },
    stdio: 'ignore',
  })

  const baseUrl = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Tracker server exited before becoming ready.')
    try {
      const response = await fetch(`${baseUrl}/api/health`)
      if (response.ok) return { child, baseUrl }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  child.kill('SIGTERM')
  throw new Error('Tracker server did not become ready.')
}

async function stopServer(child) {
  if (child.exitCode !== null) return
  child.kill('SIGTERM')
  await once(child, 'exit')
}

async function readWithin(reader) {
  let timer
  try {
    return await Promise.race([
      reader.read(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out waiting for server event.')), 2_000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

test('serves the API, rejects cross-origin requests, persists data, and notifies connected devices', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), '100-day-tracker-'))
  const databasePath = join(directory, 'tracker.sqlite')
  const port = await unusedPort()
  let instance

  t.after(async () => {
    if (instance) await stopServer(instance.child)
    rmSync(directory, { recursive: true, force: true })
  })

  instance = await startServer(port, databasePath)
  const { baseUrl } = instance

  assert.equal((await fetch(`${baseUrl}/api/data`)).status, 200)
  assert.equal((await fetch(`${baseUrl}/api/data`, {
    headers: { Origin: 'https://other.example' },
  })).status, 403)

  const initial = await fetch(`${baseUrl}/api/data`)
  assert.equal((await initial.json()).data, null)

  const events = await fetch(`${baseUrl}/api/events`)
  assert.equal(events.status, 200)
  const reader = events.body.getReader()
  await readWithin(reader)

  const savedData = {
    version: 1,
    updatedAt: new Date().toISOString(),
    habits: [],
    years: [],
    days: [],
    checkIns: [],
    fafoEntries: [],
    reminderEnabled: false,
    remindedWeekId: '',
  }
  const save = await fetch(`${baseUrl}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: savedData }),
  })
  assert.equal(save.status, 200)
  assert.match(new TextDecoder().decode((await readWithin(reader)).value), /"updatedAt"/)
  await reader.cancel()

  await stopServer(instance.child)
  instance = await startServer(port, databasePath)
  const restored = await fetch(`${instance.baseUrl}/api/data`)
  assert.deepEqual((await restored.json()).data, savedData)
})
