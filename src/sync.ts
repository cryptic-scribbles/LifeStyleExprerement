import type { TrackerData } from './types'

interface DataResponse {
  data: TrackerData | null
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

export async function saveServerData(data: TrackerData): Promise<TrackerData> {
  const result = await requestData('/api/data', {
    method: 'PUT',
    body: JSON.stringify({ data }),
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
