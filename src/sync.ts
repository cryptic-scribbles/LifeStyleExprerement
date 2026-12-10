import type { TrackerData } from './types'

interface DataResponse {
  data: TrackerData | null
}

const DEVICE_ID_KEY = '100-day-year-tracker-device-id'

export function getDeviceId(): string {
  const saved = localStorage.getItem(DEVICE_ID_KEY)
  if (saved && /^[a-zA-Z0-9_-]{1,100}$/.test(saved)) return saved

  const deviceId = globalThis.crypto?.randomUUID?.() ??
    `device-${Date.now()}-${Math.random().toString(36).slice(2)}`
  localStorage.setItem(DEVICE_ID_KEY, deviceId)
  return deviceId
}

async function requestData(path: string, init?: RequestInit): Promise<DataResponse> {
  const response = await fetch(path, {
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })

  if (!response.ok) {
    throw new Error(`Private server returned HTTP ${response.status}.`)
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error('The private tracker API is not available at this address.')
  }

  return response.json() as Promise<DataResponse>
}

export async function loadServerData(): Promise<TrackerData | null> {
  const result = await requestData('/api/data')
  if (result.data !== null && !isTrackerData(result.data)) {
    throw new Error('The private server returned invalid tracker data.')
  }
  return result.data
}

export async function saveServerData(data: TrackerData, deviceId: string): Promise<TrackerData> {
  const result = await requestData('/api/data', {
    method: 'PUT',
    body: JSON.stringify({ data, deviceId }),
  })
  if (!isTrackerData(result.data)) {
    throw new Error('The private server did not confirm the saved tracker data.')
  }
  return result.data
}

function isTrackerData(value: unknown): value is TrackerData {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'days' in value && Array.isArray(value.days) &&
    'years' in value && Array.isArray(value.years) &&
    'habits' in value && Array.isArray(value.habits),
  )
}
