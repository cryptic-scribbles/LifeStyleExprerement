import type {
  DayRecord,
  DayStatus,
  Habit,
  ScheduleBlock,
  ScheduleYear,
  TrackerData,
} from './types'

export const STORAGE_KEY = '100-day-year-tracker-v1'
export const REST_HABITS = ['water', 'sleep', 'diet', 'me-time']

export const DEFAULT_HABITS: Habit[] = [
  { id: 'water', emoji: '💧', name: 'Water', enabled: true, counted: true, countOnRestDays: true },
  { id: 'indoor', emoji: '💪', name: 'Indoor workout', enabled: true, counted: true },
  { id: 'outdoor', emoji: '☀️', name: 'Outdoor workout', enabled: true, counted: true },
  { id: 'sleep', emoji: '😴', name: 'Sleep', enabled: true, counted: true, countOnRestDays: true },
  { id: 'diet', emoji: '🍎', name: 'Diet followed', enabled: true, counted: true, countOnRestDays: true },
  { id: 'me-time', emoji: '📸', name: 'Me time', enabled: true, counted: true, countOnRestDays: true },
  { id: 'extra', emoji: '🏋️', name: 'Extra workout', enabled: true, counted: false },
]

export const isoDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const parseDate = (value: string) => new Date(`${value}T12:00:00`)

export const addDays = (value: string, days: number) => {
  const date = parseDate(value)
  date.setDate(date.getDate() + days)
  return isoDate(date)
}

export const inclusiveLength = (start: string, end: string) =>
  Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / 86_400_000) + 1

export const formatDate = (value: string, options: Intl.DateTimeFormatOptions = {}) =>
  parseDate(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...options,
  })

export const makeYear = (number: number, defaultHabits: Habit[] = DEFAULT_HABITS): ScheduleYear => {
  const startYear = 2026 + number - 1
  const startDate = `${startYear}-12-20`
  const nextStart = `${startYear + 1}-12-20`
  const quarterHabits = () => defaultHabits.map((habit) => ({ ...habit }))
  const blocks: ScheduleBlock[] = [
    { id: 'q1', name: 'Quarter 1', type: 'quarter', startDate, length: 100, goal: '', habits: quarterHabits() },
    { id: 'break-1', name: 'Break + FAFO', type: 'break', startDate: addDays(startDate, 100), length: 10 },
    { id: 'q2', name: 'Quarter 2', type: 'quarter', startDate: addDays(startDate, 110), length: 100, goal: '', habits: quarterHabits() },
    { id: 'break-2', name: 'Break + FAFO', type: 'break', startDate: addDays(startDate, 210), length: 10 },
    { id: 'q3', name: 'Quarter 3', type: 'quarter', startDate: addDays(startDate, 220), length: 100, goal: '', habits: quarterHabits() },
    {
      id: 'flex',
      name: 'Flex block',
      type: 'flex',
      startDate: addDays(startDate, 320),
      length: inclusiveLength(addDays(startDate, 320), addDays(nextStart, -1)),
      plans: '',
    },
  ]

  return {
    id: `year-${number}`,
    number,
    startDate,
    blocks,
    quarterClosures: {},
  }
}

export const createInitialData = (): TrackerData => ({
  version: 1,
  habits: DEFAULT_HABITS,
  years: [makeYear(1)],
  days: [],
  checkIns: [],
  fafoEntries: [],
  reminderEnabled: false,
  remindedWeekId: '',
})

export const readStoredData = (): TrackerData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialData()
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !('days' in parsed) || !Array.isArray(parsed.days)) {
      throw new Error('The saved tracker data is not a valid backup.')
    }
    return { ...createInitialData(), ...(parsed as Partial<TrackerData>) }
  } catch (error) {
    console.error('Unable to load saved tracker data.', error)
    return createInitialData()
  }
}

export const mergeData = (local: TrackerData, remote: TrackerData): TrackerData => {
  const mergeList = <T extends object,>(
    first: T[],
    second: T[],
    key: (item: T) => string,
    timestamp = (item: T) =>
      'updatedAt' in item && typeof item.updatedAt === 'string' ? item.updatedAt : '',
  ) => {
    const values = new Map<string, T>()
    for (const item of [...first, ...second]) {
      const previous = values.get(key(item))
      if (!previous || timestamp(item) >= timestamp(previous)) values.set(key(item), item)
    }
    return [...values.values()]
  }
  const rootsAreEqualOrNewer = (remote.updatedAt ?? '') >= (local.updatedAt ?? '')
  const newer = rootsAreEqualOrNewer ? remote : local
  const older = rootsAreEqualOrNewer ? local : remote
  const olderHabits = rootsAreEqualOrNewer ? local.habits : remote.habits
  const newerHabits = rootsAreEqualOrNewer ? remote.habits : local.habits
  const years = mergeList(local.years, remote.years, (year) => year.id).map((year) => {
    const localYear = local.years.find((item) => item.id === year.id)
    const remoteYear = remote.years.find((item) => item.id === year.id)
    if (!localYear || !remoteYear) return year
    const selected = rootsAreEqualOrNewer ? remoteYear : localYear
    const olderYear = rootsAreEqualOrNewer ? localYear : remoteYear
    return {
      ...selected,
      blocks: mergeList(olderYear.blocks, selected.blocks, (block) => block.id),
      quarterClosures: { ...olderYear.quarterClosures, ...selected.quarterClosures },
      yearClosure: remoteYear.yearClosure ?? localYear.yearClosure,
    }
  })

  return {
    ...older,
    ...newer,
    habits: mergeList(olderHabits, newerHabits, (habit) => habit.id),
    years,
    days: mergeList(local.days, remote.days, (day) => day.date),
    checkIns: mergeList(local.checkIns, remote.checkIns, (entry) => entry.id),
    fafoEntries: mergeList(local.fafoEntries, remote.fafoEntries, (entry) => entry.id),
    reminderEnabled: newer.reminderEnabled,
    remindedWeekId: newer.remindedWeekId,
  }
}

export const endDate = (block: ScheduleBlock) => addDays(block.startDate, Math.max(0, block.length) - 1)

export const getQuarterDay = (date: string, block: ScheduleBlock) =>
  inclusiveLength(block.startDate, date)

export const countedHabits = (habits: Habit[], status: DayStatus) =>
  habits.filter(
    (habit) =>
      habit.enabled &&
      habit.counted &&
      (status === 'normal' || habit.countOnRestDays === true || (habit.countOnRestDays === undefined && REST_HABITS.includes(habit.id))),
  )

export const visibleHabits = (habits: Habit[], status: DayStatus) =>
  habits.filter((habit) =>
    habit.enabled &&
    (status === 'normal' || habit.countOnRestDays === true || (habit.countOnRestDays === undefined && REST_HABITS.includes(habit.id))),
  )

export const dayProgress = (record: DayRecord, habits: Habit[]) => {
  const counted = countedHabits(record.habitDefinitions ?? habits, record.status)
  if (!counted.length) return 0
  return Math.round((counted.filter((habit) => record.habits[habit.id]).length / counted.length) * 100)
}

export const getBlock = (date: string, year: ScheduleYear) =>
  year.blocks.find((block) => date >= block.startDate && date <= endDate(block))

export const findYear = (date: string, years: ScheduleYear[]) =>
  years.find((year) => date >= year.startDate && date <= addDays(`${Number(year.startDate.slice(0, 4)) + 1}-12-20`, -1))

export const emptyDay = (date: string): DayRecord => ({
  date,
  status: 'normal',
  habits: {},
  note: '',
  updatedAt: new Date().toISOString(),
})
