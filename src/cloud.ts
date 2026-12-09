import { createClient } from '@supabase/supabase-js'
import type { TrackerData } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const cloud = url && anonKey ? createClient(url, anonKey) : null

export async function fetchCloudData(userId: string): Promise<TrackerData | null> {
  if (!cloud) return null
  const { data, error } = await cloud
    .from('tracker_data')
    .select('data')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return (data?.data as TrackerData | undefined) ?? null
}

export async function saveCloudData(userId: string, data: TrackerData) {
  if (!cloud) return
  const { error } = await cloud.from('tracker_data').upsert({
    user_id: userId,
    data,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export function subscribeCloudData(
  userId: string,
  onData: (data: TrackerData) => void,
  onStatus: (status: string) => void,
) {
  if (!cloud) return null
  return cloud
    .channel(`tracker-data-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tracker_data',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const row = payload.new as { data?: TrackerData } | undefined
        if (row?.data) onData(row.data)
      },
    )
    .subscribe(onStatus)
}
