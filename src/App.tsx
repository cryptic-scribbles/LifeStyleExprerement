import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode, SetStateAction } from 'react'
import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Cloud,
  CloudOff,
  Compass,
  Download,
  Feather,
  Flame,
  Heart,
  Home,
  LogOut,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sprout,
  Sun,
  Upload,
  X,
} from 'lucide-react'
import { cloud, fetchCloudData, saveCloudData, subscribeCloudData } from './cloud'
import {
  addDays,
  createInitialData,
  countedHabits,
  dayProgress,
  emptyDay,
  endDate,
  findYear,
  formatDate,
  getBlock,
  getQuarterDay,
  inclusiveLength,
  isoDate,
  makeYear,
  mergeData,
  parseDate,
  readStoredData,
  STORAGE_KEY,
  visibleHabits,
} from './data'
import type {
  DayRecord,
  DayStatus,
  FafoEntry,
  Habit,
  ScheduleBlock,
  ScheduleYear,
  TrackerData,
  WeeklyCheckIn,
} from './types'

type Screen = 'Today' | 'Calendar' | 'Quarter' | 'Check-in' | 'FAFO' | 'Record' | 'Settings' | 'Flex'
type AuthUser = { id: string; email?: string }

const today = () => isoDate(new Date())
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
const screenIcons = {
  Today: Home,
  Calendar: CalendarDays,
  Quarter: Sprout,
  'Check-in': Heart,
  FAFO: Sparkles,
  Record: Archive,
  Settings,
  Flex: Compass,
}

function yearNumberForDate(date: string) {
  const parsed = parseDate(date)
  const year = parsed.getFullYear()
  const afterStart = parsed.getMonth() > 11 || (parsed.getMonth() === 11 && parsed.getDate() >= 20)
  return year - 2026 + (afterStart ? 1 : 0)
}

function fullYearLabel(year: ScheduleYear) {
  return `Year ${year.number}`
}

function endOfYear(year: ScheduleYear) {
  return addDays(`${Number(year.startDate.slice(0, 4)) + 1}-12-20`, -1)
}

function formatLongDate(value: string) {
  return parseDate(value).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function getStats(data: TrackerData, year: ScheduleYear, block: ScheduleBlock, now = today()) {
  const lastDay = endDate(block)
  const through = now < block.startDate ? addDays(block.startDate, -1) : now > lastDay ? lastDay : now
  const elapsed = Math.max(0, Math.min(block.length, inclusiveLength(block.startDate, through)))
  const records = new Map(data.days.map((day) => [day.date, day]))
  const completedDays: string[] = []
  let restDays = 0
  let travelDays = 0
  let totalProgress = 0
  const missed = new Map<string, number>()
  const weeklyTotals = new Map<number, { progress: number; days: number }>()

  for (let offset = 0; offset < elapsed; offset += 1) {
    const date = addDays(block.startDate, offset)
    const record = records.get(date) ?? emptyDay(date)
    const progress = dayProgress(record, data.habits)
    totalProgress += progress
    if (progress === 100) completedDays.push(date)
    if (record.status !== 'normal') restDays += 1
    if (record.status === 'travel') travelDays += 1
    const week = Math.floor(offset / 7) + 1
    const summary = weeklyTotals.get(week) ?? { progress: 0, days: 0 }
    summary.progress += progress
    summary.days += 1
    weeklyTotals.set(week, summary)

    for (const habit of countedHabits(data.habits, record.status)) {
      if (!record.habits[habit.id]) missed.set(habit.id, (missed.get(habit.id) ?? 0) + 1)
    }
  }

  let longestStreak = 0
  let runningStreak = 0
  for (let offset = 0; offset < elapsed; offset += 1) {
    const date = addDays(block.startDate, offset)
    if (dayProgress(records.get(date) ?? emptyDay(date), data.habits) === 100) {
      runningStreak += 1
      longestStreak = Math.max(longestStreak, runningStreak)
    } else {
      runningStreak = 0
    }
  }

  let currentStreak = 0
  for (let offset = elapsed - 1; offset >= 0; offset -= 1) {
    const date = addDays(block.startDate, offset)
    if (dayProgress(records.get(date) ?? emptyDay(date), data.habits) !== 100) break
    currentStreak += 1
  }

  const weeks = [...weeklyTotals.entries()].map(([week, value]) => ({
    week,
    progress: value.days ? value.progress / value.days : 0,
  }))
  const best = [...weeks].sort((a, b) => b.progress - a.progress)[0]
  const worst = [...weeks].sort((a, b) => a.progress - b.progress)[0]
  const missedHabitId = [...missed.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const missedHabit = data.habits.find((habit) => habit.id === missedHabitId)

  return {
    elapsed,
    completedDays: completedDays.length,
    completionPercent: elapsed ? Math.round((completedDays.length / elapsed) * 100) : 0,
    restDays,
    travelDays,
    averageProgress: elapsed ? Math.round(totalProgress / elapsed) : 0,
    longestStreak,
    currentStreak,
    mostMissedHabit: missedHabit ? `${missedHabit.emoji} ${missedHabit.name}` : '—',
    bestWeek: best ? `Week ${best.week}` : '—',
    worstWeek: worst ? `Week ${worst.week}` : '—',
    elapsedDays: elapsed,
    block,
    year,
  }
}

function ProgressBar({ value, label }: { value: number; label?: string }) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className="progress-wrap" aria-label={`${label ?? 'Progress'} ${clamped}%`}>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${clamped}%` }} />
      </div>
      {label && <span className="progress-value">{clamped}%</span>}
    </div>
  )
}

function Stat({ label, value, icon }: { label: string; value: ReactNode; icon?: ReactNode }) {
  return (
    <div className="stat-card">
      {icon && <span className="stat-icon">{icon}</span>}
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  )
}

function SectionTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="section-title">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
      </div>
      {children}
    </div>
  )
}

function dateForCalendarCell(year: number, month: number, offset: number) {
  const first = new Date(year, month, 1)
  const mondayOffset = (first.getDay() + 6) % 7
  const date = new Date(year, month, offset - mondayOffset + 1, 12)
  return isoDate(date)
}

function App() {
  const [data, setDataState] = useState<TrackerData>(() => readStoredData())
  const setData = (action: SetStateAction<TrackerData>) => {
    setDataState((current) => {
      const next = typeof action === 'function' ? action(current) : action
      return { ...next, updatedAt: new Date().toISOString() }
    })
  }
  const [viewDate, setViewDate] = useState(today)
  const [screen, setScreen] = useState<Screen>(() => {
    const date = today()
    const saved = readStoredData()
    const number = yearNumberForDate(date)
    const year = findYear(date, saved.years) ?? (number > 0 ? makeYear(number) : undefined)
    const block = year && getBlock(date, year)
    return block?.type === 'break' ? 'FAFO' : block?.type === 'flex' ? 'Flex' : 'Today'
  })
  const [selectedYearId, setSelectedYearId] = useState('')
  const [selectedQuarterId, setSelectedQuarterId] = useState('')
  const [calendarMonth, setCalendarMonth] = useState(() => new Date().getMonth())
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear())
  const [notice, setNotice] = useState('')
  const [syncStatus, setSyncStatus] = useState<'local' | 'synced' | 'syncing' | 'offline' | 'error'>(
    cloud ? 'offline' : 'local',
  )
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [authLoading, setAuthLoading] = useState(Boolean(cloud))
  const [cloudReady, setCloudReady] = useState(!cloud)
  const [authMessage, setAuthMessage] = useState('')
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [showAuth, setShowAuth] = useState(false)
  const [calendarSelected, setCalendarSelected] = useState('')
  const [closeQuarterOpen, setCloseQuarterOpen] = useState(false)
  const [closeYearOpen, setCloseYearOpen] = useState(false)
  const [quarterVerdict, setQuarterVerdict] = useState({
    verdict: '',
    biggestSurprise: '',
    keepTweakDrop: '',
    nextQuestion: '',
  })
  const [yearSummary, setYearSummary] = useState({
    patterns: '',
    nextYearQuestions: '',
  })
  const [fafoDraft, setFafoDraft] = useState({ tried: '', rating: '3', notes: '' })
  const [checkinDraft, setCheckinDraft] = useState({ worked: '', annoying: '', change: '', surprise: '' })
  const [editingHabitId, setEditingHabitId] = useState('')
  const [reminderMessage, setReminderMessage] = useState('')
  const dataRef = useRef(data)

  useEffect(() => {
    dataRef.current = data
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch (error) {
      setNotice(`Could not save your changes on this device: ${String(error)}`)
    }
  }, [data])

  useEffect(() => {
    if (!cloud) return
    let active = true
    cloud.auth.getSession().then(({ data: sessionData, error }) => {
      if (!active) return
      if (error) setAuthMessage(error.message)
      setAuthUser(sessionData.session?.user ?? null)
      setAuthLoading(false)
      setCloudReady(!sessionData.session)
    })
    const { data: subscription } = cloud.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      const user = session?.user ?? null
      setAuthUser(user)
      if (!user) {
        setCloudReady(true)
        setSyncStatus('offline')
      } else {
        setCloudReady(false)
      }
    })
    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const client = cloud
    if (!client || !authUser) return
    let active = true
    const channel = subscribeCloudData(
      authUser.id,
      (remote) => {
        if (!active) return
        setDataState((current) => {
          const merged = mergeData(current, remote)
          return JSON.stringify(merged) === JSON.stringify(current) ? current : merged
        })
        setCloudReady(true)
        setSyncStatus('synced')
      },
      (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setSyncStatus('error')
          setNotice('Live sync could not connect. Your changes are still saved on this device.')
        } else if (status === 'SUBSCRIBED') {
          setSyncStatus(navigator.onLine ? 'synced' : 'offline')
        }
      },
    )
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline')
    fetchCloudData(authUser.id)
      .then(async (remote) => {
        if (!active) return
        const merged = remote ? mergeData(dataRef.current, remote) : dataRef.current
        setData(merged)
        if (!remote && navigator.onLine) await saveCloudData(authUser.id, merged)
        if (active) {
          setCloudReady(true)
          setSyncStatus(navigator.onLine ? 'synced' : 'offline')
        }
      })
      .catch((error: unknown) => {
        if (!active) return
        setCloudReady(true)
        setSyncStatus('error')
        setNotice(`Cloud sync could not load your data: ${String(error)}`)
      })
    return () => {
      active = false
      if (channel) void client.removeChannel(channel)
    }
  }, [authUser])

  useEffect(() => {
    if (!cloud || !authUser || !cloudReady) return
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline')
    const timer = window.setTimeout(() => {
      if (!navigator.onLine) {
        setSyncStatus('offline')
        return
      }
      saveCloudData(authUser.id, data)
        .then(() => setSyncStatus('synced'))
        .catch((error: unknown) => {
          setSyncStatus('error')
          setNotice(`Cloud sync failed. Your changes are still saved on this device: ${String(error)}`)
        })
    }, 750)
    return () => window.clearTimeout(timer)
  }, [data, authUser, cloudReady])

  useEffect(() => {
    const online = () => {
      if (!authUser) {
        setSyncStatus(cloud ? 'offline' : 'local')
        return
      }
      setSyncStatus('syncing')
      saveCloudData(authUser.id, dataRef.current)
        .then(() => setSyncStatus('synced'))
        .catch((error: unknown) => {
          setSyncStatus('error')
          setNotice(`Cloud sync failed. Your changes are still saved on this device: ${String(error)}`)
        })
    }
    const offline = () => setSyncStatus(authUser ? 'offline' : cloud ? 'offline' : 'local')
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [authUser])

  useEffect(() => {
    const handleAction = (event: Event) => {
      const { type, detail } = event as CustomEvent<string>
      if (type === 'tracker-screen') setScreen(detail as Screen)
      if (type === 'tracker-edit-date' || type === 'tracker-milestone') {
        setViewDate(detail)
        setScreen('Today')
      }
      if (type === 'tracker-close-year') {
        const target = dataRef.current.years.find((year) => year.id === detail)
        if (!target) return
        setSelectedYearId(target.id)
        setViewDate(endOfYear(target))
        setYearSummary({
          patterns: target.yearClosure?.patterns ?? '',
          nextYearQuestions: target.yearClosure?.nextYearQuestions ?? '',
        })
        setCloseYearOpen(true)
      }
    }
    window.addEventListener('tracker-screen', handleAction)
    window.addEventListener('tracker-edit-date', handleAction)
    window.addEventListener('tracker-milestone', handleAction)
    window.addEventListener('tracker-close-year', handleAction)
    return () => {
      window.removeEventListener('tracker-screen', handleAction)
      window.removeEventListener('tracker-edit-date', handleAction)
      window.removeEventListener('tracker-milestone', handleAction)
      window.removeEventListener('tracker-close-year', handleAction)
    }
  }, [])

  const ensureYear = (date: string) => {
    const number = yearNumberForDate(date)
    if (number < 1) return
    setData((current) => {
      const years = [...current.years]
      for (let index = 1; index <= number; index += 1) {
        if (!years.some((year) => year.number === index)) years.push(makeYear(index))
      }
      return years.length === current.years.length ? current : { ...current, years: years.sort((a, b) => a.number - b.number) }
    })
  }

  const yearForView = findYear(viewDate, data.years)
  const activeYear = yearForView ?? data.years.find((year) => year.id === selectedYearId) ?? data.years[0]
  const activeBlock = activeYear ? getBlock(viewDate, activeYear) : undefined
  const quarterBlocks = activeYear?.blocks.filter((block) => block.type === 'quarter') ?? []
  const selectedQuarter =
    quarterBlocks.find((block) => block.id === selectedQuarterId) ??
    (activeBlock?.type === 'quarter' ? activeBlock : quarterBlocks[0])
  const currentRecord = data.days.find((day) => day.date === viewDate) ?? emptyDay(viewDate)
  const currentProgress = dayProgress(currentRecord, data.habits)
  const stats = activeYear && selectedQuarter ? getStats(data, activeYear, selectedQuarter) : null
  const quarterDay = activeBlock?.type === 'quarter' ? getQuarterDay(viewDate, activeBlock) : 0
  const currentWeek = activeBlock?.type === 'quarter' ? Math.ceil(Math.max(1, getQuarterDay(viewDate, activeBlock)) / 7) : 1
  const currentCheckInId = activeYear && activeBlock?.type === 'quarter'
    ? `${activeYear.id}-${activeBlock.id}-week-${currentWeek}`
    : ''
  const currentCheckIn = data.checkIns.find((item) => item.id === currentCheckInId)
  useEffect(() => {
    ensureYear(viewDate)
    // Year creation is idempotent and only depends on the selected calendar date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewDate])

  useEffect(() => {
    if (!data.reminderEnabled || !('Notification' in window) || Notification.permission !== 'granted') return
    const currentYear = findYear(today(), data.years)
    const block = currentYear && getBlock(today(), currentYear)
    if (block?.type !== 'quarter' || !currentYear) return
    const week = Math.ceil(getQuarterDay(today(), block) / 7)
    const checkInId = `${currentYear.id}-${block.id}-week-${week}`
    const alreadyDone = data.checkIns.some((entry) => entry.id === checkInId)
    if (alreadyDone || data.remindedWeekId === checkInId) return
    if (data.remindedWeekId) {
      const lastReminder = data.checkIns.find((entry) => entry.id === data.remindedWeekId)
      if (!lastReminder && data.remindedWeekId === checkInId) return
    }
    new Notification('A little weekly check-in', {
      body: `Week ${week} is a good time to notice what worked and what you want to change.`,
      icon: '/icon.svg',
    })
    setData((current) => ({ ...current, remindedWeekId: checkInId }))
  }, [data.reminderEnabled, data.remindedWeekId, data.checkIns, data.years])

  const updateDay = (patch: Partial<DayRecord>) => {
    setData((current) => {
      const existing = current.days.find((day) => day.date === viewDate) ?? emptyDay(viewDate)
      const updated: DayRecord = {
        ...existing,
        ...patch,
        yearId: yearForView?.id,
        quarterId: activeBlock?.type === 'quarter' ? activeBlock.id : undefined,
        habitDefinitions: existing.habitDefinitions ?? data.habits,
        habits: patch.habits ? { ...existing.habits, ...patch.habits } : existing.habits,
        updatedAt: new Date().toISOString(),
      }
      const days = current.days.filter((day) => day.date !== viewDate)
      days.push(updated)
      return { ...current, days }
    })
  }

  const changeDayStatus = (status: DayStatus) => {
    if (status === currentRecord.status) return
    const resetHabits = Object.fromEntries(
      [...new Set([...data.habits.map((habit) => habit.id), ...Object.keys(currentRecord.habits)])]
        .map((id) => [id, false]),
    )
    updateDay({ status, habits: resetHabits })
  }

  const goToDate = (date: string) => {
    setViewDate(date)
    setCalendarSelected(date)
    const parsed = parseDate(date)
    setCalendarMonth(parsed.getMonth())
    setCalendarYear(parsed.getFullYear())
    const number = yearNumberForDate(date)
    const year = findYear(date, data.years) ?? (number > 0 ? makeYear(number) : undefined)
    const block = year && getBlock(date, year)
    if (block?.type === 'break') setScreen('FAFO')
    else if (block?.type === 'flex') setScreen('Flex')
    else setScreen('Today')
  }

  const updateYear = (yearId: string, update: (year: ScheduleYear) => ScheduleYear) => {
    setData((current) => ({
      ...current,
      years: current.years.map((year) => year.id === yearId ? update(year) : year),
    }))
  }

  const updateBlock = (yearId: string, blockId: string, patch: Partial<ScheduleBlock>) => {
    updateYear(yearId, (year) => ({
      ...year,
      blocks: year.blocks.map((block) => {
        if (block.id !== blockId) return block
        const next = { ...block, ...patch }
        if (patch.startDate !== undefined && block.type === 'flex') {
          const nextYearStart = addDays(`${Number(year.startDate.slice(0, 4)) + 1}-12-20`, -1)
          next.length = Math.max(1, inclusiveLength(next.startDate, nextYearStart))
        }
        return next
      }),
    }))
  }

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault()
    if (!cloud) return
    setAuthMessage('')
    setAuthLoading(true)
    const result = authMode === 'signup'
      ? await cloud.auth.signUp({ email: authEmail, password: authPassword })
      : await cloud.auth.signInWithPassword({ email: authEmail, password: authPassword })
    setAuthLoading(false)
    if (result.error) {
      setAuthMessage(result.error.message)
      return
    }
    if (authMode === 'signup' && !result.data.session) {
      setAuthMessage('Check your email to confirm your account, then sign in.')
    } else {
      setShowAuth(false)
      setAuthPassword('')
    }
  }

  const saveCheckIn = (event: FormEvent) => {
    event.preventDefault()
    if (!activeYear || !activeBlock || activeBlock.type !== 'quarter') return
    const id = `${activeYear.id}-${activeBlock.id}-week-${currentWeek}`
    const saved: WeeklyCheckIn = {
      id,
      yearId: activeYear.id,
      quarterId: activeBlock.id,
      week: currentWeek,
      ...checkinDraft,
      updatedAt: new Date().toISOString(),
    }
    setData((current) => ({
      ...current,
      checkIns: [...current.checkIns.filter((entry) => entry.id !== id), saved],
    }))
    setNotice('Your weekly reflection is tucked away.')
  }

  const saveFafo = (event: FormEvent) => {
    event.preventDefault()
    if (!activeYear || !fafoDraft.tried.trim()) return
    const entry: FafoEntry = {
      id: makeId(),
      yearId: activeYear.id,
      date: viewDate,
      tried: fafoDraft.tried.trim(),
      rating: Number(fafoDraft.rating),
      notes: fafoDraft.notes.trim(),
    }
    setData((current) => ({ ...current, fafoEntries: [entry, ...current.fafoEntries] }))
    setFafoDraft({ tried: '', rating: '3', notes: '' })
    setNotice('Added to your FAFO log.')
  }

  const closeQuarter = (event: FormEvent) => {
    event.preventDefault()
    if (!activeYear || !selectedQuarter || !stats) return
    const closure = {
      id: `${activeYear.id}-${selectedQuarter.id}`,
      completedDays: stats.completedDays,
      completionPercent: stats.completionPercent,
      prediction: activeYear.prediction[selectedQuarter.id] ?? 80,
      restDays: stats.restDays,
      travelDays: stats.travelDays,
      averageProgress: stats.averageProgress,
      longestStreak: stats.longestStreak,
      mostMissedHabit: stats.mostMissedHabit,
      bestWeek: stats.bestWeek,
      worstWeek: stats.worstWeek,
      ...quarterVerdict,
      closedAt: new Date().toISOString(),
    }
    updateYear(activeYear.id, (year) => ({
      ...year,
      quarterClosures: { ...year.quarterClosures, [selectedQuarter.id]: closure },
    }))
    setCloseQuarterOpen(false)
    setNotice(`${selectedQuarter.name} has been saved to your Year Record.`)
  }

  const closeYear = (event: FormEvent) => {
    event.preventDefault()
    if (!activeYear) return
    const quarterStats = activeYear.blocks
      .filter((block) => block.type === 'quarter')
      .map((block) => ({
        block,
        stats: getStats(data, activeYear, block, endDate(block)),
      }))
    const totalDays = quarterStats.reduce((sum, item) => sum + item.stats.completedDays, 0)
    const totalPercent = quarterStats.length
      ? Math.round(quarterStats.reduce((sum, item) => sum + item.stats.completionPercent, 0) / quarterStats.length)
      : 0
    const sorted = [...quarterStats].sort((a, b) => b.stats.completionPercent - a.stats.completionPercent)
    updateYear(activeYear.id, (year) => ({
      ...year,
      yearClosure: {
        id: activeYear.id,
        completedDays: totalDays,
        averageCompletion: totalPercent,
        strongestQuarter: sorted[0]?.block.name ?? '—',
        weakestQuarter: sorted.at(-1)?.block.name ?? '—',
        ...yearSummary,
        closedAt: new Date().toISOString(),
      },
    }))
    setCloseYearOpen(false)
    setNotice(`${fullYearLabel(activeYear)} is safely archived.`)
  }

  const addHabit = () => {
    const id = `custom-${makeId()}`
    setData((current) => ({
      ...current,
      habits: [...current.habits, { id, emoji: '🌿', name: 'New habit', enabled: true, counted: true }],
    }))
    setEditingHabitId(id)
  }

  const exportJson = () => {
    downloadFile(
      `100-day-year-backup-${today()}.json`,
      JSON.stringify(data, null, 2),
      'application/json',
    )
    setNotice('Your JSON backup is ready.')
  }

  const exportCsv = () => {
    const rows = [
      ['date', 'status', 'progress_percent', ...data.habits.map((habit) => habit.name), 'note'],
      ...data.days
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((day) => [
          day.date,
          day.status,
          String(dayProgress(day, data.habits)),
          ...data.habits.map((habit) => day.habits[habit.id] ? 'true' : 'false'),
          day.note,
        ]),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    downloadFile(`100-day-year-days-${today()}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8')
    setNotice('Your daily-record CSV is ready.')
  }

  const importJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const imported: unknown = JSON.parse(await file.text())
      if (!isTrackerData(imported)) throw new Error('This file does not look like a tracker JSON backup.')
      setData((current) => mergeData(current, imported))
      setNotice('Backup imported. Existing records were kept.')
    } catch (error) {
      setNotice(`Import failed: ${String(error)}`)
    } finally {
      event.target.value = ''
    }
  }

  const enableReminders = async () => {
    if (!('Notification' in window)) {
      setReminderMessage('This browser does not support notifications.')
      return
    }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      setReminderMessage('Notifications are off. You can turn them on in your browser settings.')
      return
    }
    setData((current) => ({ ...current, reminderEnabled: true }))
    setReminderMessage('Weekly check-in reminders are on.')
  }

  const authLabel = authUser?.email ?? (cloud ? 'Sign in to sync' : 'Saved on this device')
  const syncLabel = !authUser && cloud
    ? 'Sign in'
    : syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'syncing'
        ? 'Syncing'
        : syncStatus === 'error'
          ? 'Sync issue'
          : cloud
            ? 'Offline'
            : 'On this device'
  const syncIcon = syncStatus === 'synced' ? <Cloud size={15} /> :
    syncStatus === 'syncing' ? <Cloud size={15} className="spin" /> : <CloudOff size={15} />

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setScreen('Today')} aria-label="Go to Today">
          <span className="brand-mark"><Feather size={20} /></span>
          <span className="brand-copy"><strong>100 day year</strong><small>little by little, a life in bloom</small></span>
        </button>
        <div className="topbar-actions">
          <button className="checkin-shortcut" onClick={() => setScreen('Check-in')}><Heart size={15} /> Weekly pause</button>
          <button className={`sync-pill sync-${syncStatus}`} onClick={() => setScreen('Settings')} title={authLabel}>
            {syncIcon}<span>{syncLabel}</span>
          </button>
          <button className="icon-button settings-shortcut" onClick={() => setScreen('Settings')} aria-label="Settings"><Settings size={19} /></button>
        </div>
      </header>

      <main className="main-content">
        {notice && (
          <div className="notice" role="status">
            <CheckCircle2 size={17} /><span>{notice}</span>
            <button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}
        {screen === 'Today' && (
          <TodayScreen
            date={viewDate}
            todayDate={today()}
            year={yearForView}
            block={activeBlock}
            record={currentRecord}
            habits={data.habits}
            progress={currentProgress}
            streak={stats?.currentStreak ?? 0}
            dayNumber={quarterDay}
            onStatus={changeDayStatus}
            onHabit={(id, value) => updateDay({ habits: { [id]: value } })}
            onNote={(note) => updateDay({ note })}
            onMilestone={(note) => updateDay({ milestoneNote: note })}
            onDate={goToDate}
            milestone={quarterDay > 0 && [25, 50, 75, 100].includes(quarterDay)}
            locked={Boolean(yearForView?.quarterClosures[activeBlock?.id ?? ''])}
          />
        )}
        {screen === 'Calendar' && (
          <CalendarScreen
            month={calendarMonth}
            year={calendarYear}
            todayDate={today()}
            selected={calendarSelected || viewDate}
            days={data.days}
            habits={data.habits}
            years={data.years}
            onMonth={(month, year) => { setCalendarMonth(month); setCalendarYear(year) }}
            onSelect={(date) => { setCalendarSelected(date); setViewDate(date) }}
          />
        )}
        {screen === 'Quarter' && activeYear && selectedQuarter && stats && (
          <QuarterScreen
            year={activeYear}
            blocks={quarterBlocks}
            block={selectedQuarter}
            stats={stats}
            todayDate={today()}
            prediction={activeYear.prediction[selectedQuarter.id] ?? 80}
            onPrediction={(prediction) => updateYear(activeYear.id, (year) => ({
              ...year,
              prediction: { ...year.prediction, [selectedQuarter.id]: Math.max(0, Math.min(100, prediction)) },
            }))}
            onQuarter={(id) => setSelectedQuarterId(id)}
            onClose={() => {
              const saved = activeYear.quarterClosures[selectedQuarter.id]
              if (!saved) {
                setQuarterVerdict({ verdict: '', biggestSurprise: '', keepTweakDrop: '', nextQuestion: '' })
                setCloseQuarterOpen(true)
              }
            }}
          />
        )}
        {screen === 'Check-in' && (
          <CheckInScreen
            year={activeYear}
            block={activeBlock}
            week={currentWeek}
            existing={currentCheckIn}
            draft={checkinDraft}
            onDraft={setCheckinDraft}
            onSave={saveCheckIn}
            history={data.checkIns.filter((entry) => !activeYear || entry.yearId === activeYear.id)}
          />
        )}
        {screen === 'FAFO' && (
          <FafoScreen
            date={viewDate}
            year={activeYear}
            block={activeBlock}
            entries={data.fafoEntries.filter((entry) => !activeYear || entry.yearId === activeYear.id)}
            draft={fafoDraft}
            onDraft={setFafoDraft}
            onDate={goToDate}
            onSave={saveFafo}
          />
        )}
        {screen === 'Flex' && activeYear && activeBlock?.type === 'flex' && (
          <FlexScreen
            year={activeYear}
            block={activeBlock}
            onPlans={(plans) => updateBlock(activeYear.id, activeBlock.id, { plans })}
            onBrowse={() => setScreen('Record')}
          />
        )}
        {screen === 'Record' && (
          <RecordScreen
            years={data.years}
            days={data.days}
            habits={data.habits}
            selectedYearId={selectedYearId || yearForView?.id || data.years[0]?.id || ''}
            onYear={(id) => setSelectedYearId(id)}
            onCloseYear={(id) => window.dispatchEvent(new CustomEvent('tracker-close-year', { detail: id }))}
          />
        )}
        {screen === 'Settings' && (
          <SettingsScreen
            data={data}
            cloudEnabled={Boolean(cloud)}
            authUser={authUser}
            authLoading={authLoading}
            authMessage={authMessage}
            authEmail={authEmail}
            authPassword={authPassword}
            authMode={authMode}
            showAuth={showAuth}
            reminderMessage={reminderMessage}
            onAuthEmail={setAuthEmail}
            onAuthPassword={setAuthPassword}
            onAuthMode={setAuthMode}
            onAuthSubmit={submitAuth}
            onAuthOpen={() => { setShowAuth(!showAuth); setAuthMessage('') }}
            onSignOut={async () => { await cloud?.auth.signOut(); setAuthUser(null); setAuthMessage('Signed out.') }}
            onHabit={updateHabit}
            onAddHabit={addHabit}
            editingHabitId={editingHabitId}
            onEditHabit={setEditingHabitId}
            onBlock={updateBlock}
            onExportJson={exportJson}
            onExportCsv={exportCsv}
            onImport={importJson}
            onReminder={enableReminders}
            onReminderOff={() => setData((current) => ({ ...current, reminderEnabled: false }))}
          />
        )}
      </main>

      {closeQuarterOpen && selectedQuarter && stats && (
        <Modal title={`Close ${selectedQuarter.name}`} onClose={() => setCloseQuarterOpen(false)}>
          <p className="modal-intro">A small pause to notice the season you just lived. These final numbers will be saved to your Year Record.</p>
          <div className="close-summary"><strong>{stats.completionPercent}%</strong><span>{stats.completedDays} complete days · prediction {activeYear?.prediction[selectedQuarter.id] ?? 80}%</span></div>
          <form onSubmit={closeQuarter}>
            <label>Your verdict<textarea required value={quarterVerdict.verdict} onChange={(event) => setQuarterVerdict({ ...quarterVerdict, verdict: event.target.value })} placeholder="How did this quarter feel?" /></label>
            <label>Biggest surprise<textarea value={quarterVerdict.biggestSurprise} onChange={(event) => setQuarterVerdict({ ...quarterVerdict, biggestSurprise: event.target.value })} placeholder="What did you not expect?" /></label>
            <label>What will you keep, tweak, or drop?<textarea value={quarterVerdict.keepTweakDrop} onChange={(event) => setQuarterVerdict({ ...quarterVerdict, keepTweakDrop: event.target.value })} placeholder="Keep / tweak / drop..." /></label>
            <label>A question for the next quarter<textarea value={quarterVerdict.nextQuestion} onChange={(event) => setQuarterVerdict({ ...quarterVerdict, nextQuestion: event.target.value })} placeholder="What do you want to find out?" /></label>
            <button className="primary-button full-button" type="submit"><Archive size={16} /> Save permanent record</button>
          </form>
        </Modal>
      )}

      {closeYearOpen && activeYear && (
        <Modal title={`Close ${fullYearLabel(activeYear)}`} onClose={() => setCloseYearOpen(false)}>
          <p className="modal-intro">Gather the year into a few words, and leave a note for the next one.</p>
          <form onSubmit={closeYear}>
            <label>Patterns across your quarter verdicts<textarea required value={yearSummary.patterns} onChange={(event) => setYearSummary({ ...yearSummary, patterns: event.target.value })} placeholder="What kept showing up?" /></label>
            <label>Three questions for next year<textarea required value={yearSummary.nextYearQuestions} onChange={(event) => setYearSummary({ ...yearSummary, nextYearQuestions: event.target.value })} placeholder="1. ...&#10;2. ...&#10;3. ..." /></label>
            <button className="primary-button full-button" type="submit"><Archive size={16} /> Save year record</button>
          </form>
        </Modal>
      )}

      <nav className="bottom-nav" aria-label="Main navigation">
        {(['Today', 'Calendar', 'Quarter', 'Check-in', 'FAFO', 'Record', 'Settings'] as Screen[]).map((item) => {
          const Icon = screenIcons[item]
          return (
            <button key={item} className={screen === item ? 'nav-item active' : 'nav-item'} onClick={() => setScreen(item)}>
              <Icon size={19} strokeWidth={screen === item ? 2.2 : 1.7} /><span>{item}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )

  function updateHabit(id: string, patch: Partial<Habit>) {
    setData((current) => ({
      ...current,
      habits: current.habits.map((habit) => habit.id === id ? { ...habit, ...patch } : habit),
    }))
  }
}

function TodayScreen(props: {
  date: string
  todayDate: string
  year?: ScheduleYear
  block?: ScheduleBlock
  record: DayRecord
  habits: Habit[]
  progress: number
  streak: number
  dayNumber: number
  onStatus: (status: DayStatus) => void
  onHabit: (id: string, value: boolean) => void
  onNote: (value: string) => void
  onMilestone: (value: string) => void
  onDate: (date: string) => void
  milestone: boolean
  locked: boolean
}) {
  const { date, todayDate, year, block, record, habits, progress, streak, dayNumber } = props
  const restDay = record.status !== 'normal'
  const counted = countedHabits(habits, record.status)
  const dayTotal = block?.type === 'quarter' ? block.length : 100
  const left = block?.type === 'quarter' ? Math.max(0, dayTotal - dayNumber) : 0
  const complete = progress === 100 && counted.length > 0
  const future = date > todayDate

  return (
    <>
      <SectionTitle eyebrow={`${year ? fullYearLabel(year) : 'A new season is near'}${block?.type === 'quarter' ? ` · ${block.name}` : ''}`} title={date === todayDate ? 'Today, gently.' : formatLongDate(date)}>
        <div className="date-stepper">
          <button className="icon-button" onClick={() => props.onDate(addDays(date, -1))} aria-label="Previous day"><ArrowLeft size={17} /></button>
          <input type="date" value={date} onChange={(event) => event.target.value && props.onDate(event.target.value)} aria-label="Choose a day" />
          <button className="icon-button" onClick={() => props.onDate(addDays(date, 1))} aria-label="Next day"><ArrowRight size={17} /></button>
        </div>
      </SectionTitle>

      {block?.type === 'quarter' ? (
        <div className="today-layout">
          <section className="today-main">
            <div className="status-panel card">
              <div className="card-heading">
                <div><span className="eyebrow">HOW ARE YOU SHOWING UP?</span><h2>Choose your kind of day</h2></div>
                <span className="status-hint"><CircleHelp size={15} /> Rest days count too</span>
              </div>
              <div className="status-options">
                <StatusChoice active={record.status === 'normal'} icon="✅" title="Normal day" subtitle="All 6 habits" onClick={() => props.onStatus('normal')} disabled={props.locked} />
                <StatusChoice active={record.status === 'period'} icon="🌸" title="Period" subtitle="Rest day · 4 habits" onClick={() => props.onStatus('period')} disabled={props.locked} />
                <StatusChoice active={record.status === 'travel'} icon="✈️" title="Travel day" subtitle="Rest day · 4 habits" onClick={() => props.onStatus('travel')} disabled={props.locked} />
              </div>
            </div>

            <div className="habit-panel card">
              <div className="card-heading checklist-heading">
                <div><span className="eyebrow">{restDay ? 'A REST DAY, STILL YOURS' : 'YOUR DAILY PRACTICE'}</span><h2>{restDay ? 'Care counts.' : 'The little things.'}</h2></div>
                <div className={`day-result ${complete ? 'done' : ''}`}>{complete ? <CheckCircle2 size={16} /> : <span>{counted.filter((habit) => record.habits[habit.id]).length}/{counted.length}</span>}{complete ? ' Complete' : ' done'}</div>
              </div>
              {future && <p className="quiet-note">This day is still ahead. Your check-in will be saved when you make it.</p>}
              <div className="habit-list">
                {visibleHabits(habits, record.status).map((habit) => {
                  const isCounted = counted.some((item) => item.id === habit.id)
                  return (
                    <label className={`habit-row ${record.habits[habit.id] ? 'checked' : ''} ${!isCounted ? 'bonus-row' : ''} ${props.locked ? 'locked' : ''}`} key={habit.id}>
                      <input
                        type="checkbox"
                        checked={Boolean(record.habits[habit.id])}
                        onChange={(event) => props.onHabit(habit.id, event.target.checked)}
                        disabled={props.locked}
                      />
                      <span className="habit-emoji">{habit.emoji}</span>
                      <span className="habit-name">{habit.name}</span>
                      {!isCounted && <span className="bonus-tag">bonus</span>}
                      <span className="check-mark"><Check size={16} /></span>
                    </label>
                  )
                })}
              </div>
              <div className="daily-progress">
                <div className="progress-caption"><span>Today's progress</span><strong>{progress}%</strong></div>
                <ProgressBar value={progress} />
                {restDay && <p className="rest-message">Your workouts are resting. Four little habits keep your streak alive.</p>}
              </div>
              {props.milestone && (
                <label className="milestone-note"><span>✨ Day {dayNumber} milestone · log a photo or measurement</span>
                  <textarea value={record.milestoneNote ?? ''} disabled={props.locked} onChange={(event) => props.onMilestone(event.target.value)} placeholder="A photo, a measurement, or just how this moment feels..." />
                </label>
              )}
              <label className="note-field"><span>A note for this day <small>· just for you</small></span>
                <textarea value={record.note} disabled={props.locked} onChange={(event) => props.onNote(event.target.value)} placeholder="Anything you want to remember..." rows={2} />
              </label>
              {props.locked && <p className="quiet-note">This quarter is closed. Its daily entries are read-only.</p>}
            </div>
          </section>

          <aside className="today-side">
            <div className="quarter-progress-card card">
              <div className="quarter-number">{dayNumber > 0 ? String(dayNumber).padStart(2, '0') : '—'}<span> / {dayTotal}</span></div>
              <p>{dayNumber > 0 ? `Day ${dayNumber} of your quarter` : 'Your quarter begins soon'}</p>
              <ProgressBar value={dayTotal ? (dayNumber / dayTotal) * 100 : 0} />
              <div className="quarter-dates"><span>{formatDate(block.startDate)}</span><span>{formatDate(endDate(block))}</span></div>
              <div className="side-divider" />
              <div className="side-stat"><span><Moon size={16} /> Days left</span><strong>{dayNumber > 0 ? left : 100}</strong></div>
              <div className="side-stat"><span><Flame size={16} /> Current streak</span><strong>{streak} <small>days</small></strong></div>
            </div>
            <div className="gentle-card">
              <span className="gentle-icon">🍂</span>
              <p>Progress is a practice, not a performance.</p>
              <span>One day at a time.</span>
            </div>
          </aside>
        </div>
      ) : block?.type === 'break' ? (
        <div className="empty-season card"><span className="season-emoji">🌸</span><span className="eyebrow">A LITTLE SPACE BETWEEN</span><h2>It’s break time.</h2><p>No daily checklist now. Let yourself wander, experiment, and notice what pulls you in.</p><div className="season-date">{formatDate(block.startDate)} — {formatDate(endDate(block))}</div><button className="primary-button" onClick={() => window.dispatchEvent(new CustomEvent('tracker-screen', { detail: 'FAFO' }))}>Open your FAFO log <ArrowRight size={16} /></button></div>
      ) : block?.type === 'flex' ? (
        <div className="empty-season card"><span className="season-emoji">🧳</span><span className="eyebrow">ROOM FOR REAL LIFE</span><h2>Make room for the good stuff.</h2><p>Your flex block is for planned trips, family, and anything that deserves a little space.</p><div className="season-date">{formatDate(block.startDate)} — {formatDate(endDate(block))}</div><p>Open the Flex screen to add your plans.</p></div>
      ) : (
        <div className="empty-season card"><span className="season-emoji">🌱</span><span className="eyebrow">BEFORE THE FIRST DAY</span><h2>Your year starts soon.</h2><p>The first 100-day quarter begins on December 20, 2026. Until then, take your time setting things up.</p><div className="season-date">A new year of becoming is just around the corner.</div></div>
      )}
    </>
  )
}

function StatusChoice({ active, icon, title, subtitle, onClick, disabled }: {
  active: boolean
  icon: string
  title: string
  subtitle: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button type="button" aria-pressed={active} className={`status-choice ${active ? 'selected' : ''} ${title !== 'Normal day' ? 'rest-choice' : ''}`} onClick={onClick} disabled={disabled}>
      <span className="status-emoji">{icon}</span><span className="status-copy"><strong>{title}</strong><small>{subtitle}</small></span>
      <span className="status-radio">{active && <span />}</span>
    </button>
  )
}

function CalendarScreen(props: {
  month: number
  year: number
  todayDate: string
  selected: string
  days: DayRecord[]
  habits: Habit[]
  years: ScheduleYear[]
  onMonth: (month: number, year: number) => void
  onSelect: (date: string) => void
}) {
  const firstDay = new Date(props.year, props.month, 1)
  const monthName = firstDay.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const recordByDate = new Map(props.days.map((day) => [day.date, day]))
  const selectedRecord = recordByDate.get(props.selected) ?? emptyDay(props.selected)
  const selectedProgress = dayProgress(selectedRecord, props.habits)
  const monthLength = new Date(props.year, props.month + 1, 0).getDate()
  const cells = Math.ceil(((firstDay.getDay() + 6) % 7 + monthLength) / 7) * 7

  const shift = (delta: number) => {
    const date = new Date(props.year, props.month + delta, 1)
    props.onMonth(date.getMonth(), date.getFullYear())
  }

  return (
    <>
      <SectionTitle eyebrow="A MONTH AT A GLANCE" title="Your calendar">
        <div className="month-stepper">
          <button className="icon-button" onClick={() => shift(-1)} aria-label="Previous month"><ArrowLeft size={17} /></button>
          <strong>{monthName}</strong>
          <button className="icon-button" onClick={() => shift(1)} aria-label="Next month"><ArrowRight size={17} /></button>
        </div>
      </SectionTitle>
      <div className="calendar-layout">
        <section className="calendar-card card">
          <div className="calendar-grid weekday-row">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => <span key={`${day}-${i}`}>{day}</span>)}</div>
          <div className="calendar-grid day-grid">
            {Array.from({ length: cells }, (_, index) => {
              const date = dateForCalendarCell(props.year, props.month, index)
              const inMonth = parseDate(date).getMonth() === props.month
              const record = recordByDate.get(date)
              const isTrackedDay = props.years.some((scheduleYear) =>
                scheduleYear.blocks.some((block) =>
                  block.type === 'quarter' && date >= block.startDate && date <= endDate(block),
                ),
              )
              const elapsedTrackedDay = isTrackedDay && date <= props.todayDate
              const progress = record ? dayProgress(record, props.habits) : 0
              const rest = record?.status !== undefined && record.status !== 'normal'
              const classes = [
                'calendar-day',
                !inMonth && 'outside',
                date === props.todayDate && 'today-cell',
                date === props.selected && 'selected-cell',
                date > props.todayDate && !record && 'upcoming',
                record && date <= props.todayDate && progress === 100 && 'complete-cell',
                record && date <= props.todayDate && progress > 0 && progress < 100 && 'partial-cell',
                elapsedTrackedDay && !record && 'missed-cell',
                record && elapsedTrackedDay && progress === 0 && 'missed-cell',
                record?.status === 'period' && 'period-cell',
                record?.status === 'travel' && 'travel-cell',
                rest && 'rest-cell',
              ].filter(Boolean).join(' ')
              return (
                <button key={date} className={classes} onClick={() => inMonth && props.onSelect(date)} disabled={!inMonth} title={`${formatDate(date, { year: 'numeric' })}${record ? ` · ${progress}%` : ''}`}>
                  <span>{parseDate(date).getDate()}</span>
                  {record && <i />}
                </button>
              )
            })}
          </div>
          <div className="calendar-legend">
            <span><i className="legend-dot complete" /> Complete</span><span><i className="legend-dot partial" /> Partial</span><span><i className="legend-dot missed" /> Missed</span><span><i className="legend-dot travel" /> Travel / period</span>
          </div>
        </section>
        <aside className="selected-day-card card">
          <span className="eyebrow">DAY AT A GLANCE</span>
          <h2>{formatLongDate(props.selected)}</h2>
          <div className="selected-day-progress"><strong>{selectedProgress}%</strong><span>{selectedProgress === 100 ? 'A complete day' : selectedRecord.status === 'normal' ? 'Progress so far' : `A gentle ${selectedRecord.status} day`}</span></div>
          <ProgressBar value={selectedProgress} />
          {selectedRecord.status !== 'normal' && <span className={`calendar-status-pill ${selectedRecord.status}`}>{selectedRecord.status === 'period' ? '🌸 Period rest day' : '✈️ Travel rest day'}</span>}
          {selectedRecord.note && <p className="selected-note">“{selectedRecord.note}”</p>}
          <button className="primary-button full-button" onClick={() => window.dispatchEvent(new CustomEvent('tracker-edit-date', { detail: props.selected }))}>Open this day <ArrowRight size={16} /></button>
        </aside>
      </div>
    </>
  )
}

function QuarterScreen(props: {
  year: ScheduleYear
  blocks: ScheduleBlock[]
  block: ScheduleBlock
  stats: ReturnType<typeof getStats>
  todayDate: string
  prediction: number
  onPrediction: (value: number) => void
  onQuarter: (id: string) => void
  onClose: () => void
}) {
  const { year, block, stats } = props
  const dayIndex = Math.max(0, Math.min(block.length, stats.elapsed))
  const closure = year.quarterClosures[block.id]
  const closeAvailable = props.todayDate >= endDate(block)
  const daysUntilStart = props.todayDate < block.startDate
    ? Math.max(0, inclusiveLength(props.todayDate, block.startDate) - 1)
    : 0
  const milestoneDays = [25, 50, 75, 100]

  return (
    <>
      <SectionTitle eyebrow={`${fullYearLabel(year)} · THE BIG PICTURE`} title="Quarterly notes">
        {closure && <span className="archived-tag"><Archive size={14} /> Permanently archived</span>}
      </SectionTitle>
      <div className="quarter-tabs">
        {props.blocks.map((item) => <button key={item.id} className={item.id === block.id ? 'quarter-tab active' : 'quarter-tab'} onClick={() => props.onQuarter(item.id)}>{item.name}</button>)}
      </div>
      <section className="quarter-hero card">
        <div className="quarter-hero-copy">
          <span className="eyebrow">{block.name.toUpperCase()} · {dayIndex > 0 ? `DAY ${dayIndex} OF ${block.length}` : 'COMING UP'}</span>
          <h2>{formatDate(block.startDate, { year: 'numeric' })} <span>—</span> {formatDate(endDate(block), { year: 'numeric' })}</h2>
          <p>A hundred days to build a life that feels a little more like yours.</p>
        </div>
        <div className="prediction-box"><label htmlFor="prediction">My prediction</label><div><input id="prediction" type="number" min="0" max="100" value={props.prediction} disabled={Boolean(closure)} onChange={(event) => props.onPrediction(Number(event.target.value))} /><span>%</span></div><small>of days complete</small></div>
      </section>
      <section className="stats-grid">
        <Stat label="Days complete" value={`${stats.completedDays} / ${stats.elapsed}`} icon={<CheckCircle2 size={17} />} />
        <Stat label="Completion" value={`${stats.completionPercent}%`} icon={<Sparkles size={17} />} />
        <Stat label="Average progress" value={`${stats.averageProgress}%`} icon={<Sprout size={17} />} />
        <Stat label="Longest streak" value={`${stats.longestStreak} days`} icon={<Flame size={17} />} />
        <Stat label="Rest days" value={stats.restDays} icon={<Moon size={17} />} />
        <Stat label="Travel days" value={stats.travelDays} icon={<Compass size={17} />} />
      </section>
      <section className="quarter-detail-grid">
        <div className="card detail-card">
          <div className="card-heading"><div><span className="eyebrow">YOUR RHYTHM</span><h2>A hundred small steps</h2></div><strong className="large-percent">{stats.completionPercent}%</strong></div>
          <ProgressBar value={stats.completionPercent} />
          <div className="rhythm-stats"><span>Most-missed habit<strong>{stats.mostMissedHabit}</strong></span><span>Best week<strong>{stats.bestWeek}</strong></span><span>Hardest week<strong>{stats.worstWeek}</strong></span></div>
        </div>
        <div className="card milestone-card">
          <span className="eyebrow">MILESTONES</span><h2>Little things worth noticing</h2>
          <div className="milestone-list">{milestoneDays.map((day) => {
            const reached = stats.elapsed >= day
            return <div key={day} className={reached ? 'milestone reached' : 'milestone'}>
              <span className="milestone-dot">{reached ? <Check size={13} /> : day}</span>
              <span><strong>Day {day}</strong><small>{reached ? 'A moment worth remembering' : 'Still on the way'}</small></span>
              {reached && <button className="text-button" onClick={() => window.dispatchEvent(new CustomEvent('tracker-milestone', { detail: addDays(block.startDate, day - 1) }))}>Log a photo / note</button>}
            </div>
          })}</div>
        </div>
      </section>
      <div className="quarter-close-row">
        <div><span className="eyebrow">{closure ? 'SAFELY SAVED' : closeAvailable ? 'THE LAST PAGE' : daysUntilStart ? `STARTS IN ${daysUntilStart} DAYS` : `DAY ${dayIndex} OF ${block.length}`}</span><p>{closure ? 'Your reflection and numbers are part of your permanent Year Record.' : closeAvailable ? 'Take a breath, look back, and close this chapter when you are ready.' : daysUntilStart ? `The first day is ${daysUntilStart} days away.` : `${Math.max(0, block.length - dayIndex)} days until this quarter closes.`}</p></div>
        {closeAvailable && !closure && <button className="primary-button" onClick={props.onClose}>Close this quarter <ArrowRight size={16} /></button>}
      </div>
    </>
  )
}

function CheckInScreen(props: {
  year?: ScheduleYear
  block?: ScheduleBlock
  week: number
  existing?: WeeklyCheckIn
  draft: { worked: string; annoying: string; change: string; surprise: string }
  onDraft: (value: { worked: string; annoying: string; change: string; surprise: string }) => void
  onSave: (event: FormEvent) => void
  history: WeeklyCheckIn[]
}) {
  useEffect(() => {
    props.onDraft(props.existing
      ? { worked: props.existing.worked, annoying: props.existing.annoying, change: props.existing.change, surprise: props.existing.surprise }
      : { worked: '', annoying: '', change: '', surprise: '' })
    // A check-in is reloaded when the week changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.existing?.id])

  return (
    <>
      <SectionTitle eyebrow={`${props.year ? fullYearLabel(props.year) : 'YOUR PERSONAL PRACTICE'} · WEEKLY PAUSE`} title="Check in with yourself">
        <span className="week-pill"><CalendarDays size={15} /> Week {props.week}</span>
      </SectionTitle>
      <div className="checkin-layout">
        <form className="card checkin-form" onSubmit={props.onSave}>
          <p className="form-intro">No grades, no perfect answers. Just a little room to notice.</p>
          <label>🌿 What worked this week?<textarea value={props.draft.worked} onChange={(event) => props.onDraft({ ...props.draft, worked: event.target.value })} placeholder="The small things that helped..." /></label>
          <label>🪵 What was annoying?<textarea value={props.draft.annoying} onChange={(event) => props.onDraft({ ...props.draft, annoying: event.target.value })} placeholder="Anything that felt harder than it needed to..." /></label>
          <label>🧭 What will I change next week?<textarea value={props.draft.change} onChange={(event) => props.onDraft({ ...props.draft, change: event.target.value })} placeholder="One gentle adjustment..." /></label>
          <label>✨ Surprise of the week<textarea value={props.draft.surprise} onChange={(event) => props.onDraft({ ...props.draft, surprise: event.target.value })} placeholder="Something you didn't see coming..." /></label>
          <button className="primary-button full-button" type="submit"><Check size={17} /> {props.existing ? 'Update this check-in' : 'Save this check-in'}</button>
        </form>
        <aside className="card checkin-aside"><span className="aside-icon">☕</span><h2>A pause is part of the practice.</h2><p>Once a week, look back without judgment. It all counts: the wins, the friction, and the surprises.</p>
          <div className="history-mini"><span className="eyebrow">PAST PAUSES</span>{props.history.length ? props.history.slice().sort((a, b) => b.week - a.week).slice(0, 5).map((entry) => <div key={entry.id}><span>Week {entry.week}</span><strong>{entry.worked || entry.surprise || 'A quiet check-in'}</strong></div>) : <span className="quiet-note">Your weekly reflections will gather here.</span>}</div>
        </aside>
      </div>
    </>
  )
}

function FafoScreen(props: {
  date: string
  year?: ScheduleYear
  block?: ScheduleBlock
  entries: FafoEntry[]
  draft: { tried: string; rating: string; notes: string }
  onDraft: (value: { tried: string; rating: string; notes: string }) => void
  onDate: (date: string) => void
  onSave: (event: FormEvent) => void
}) {
  const topItems = [...props.entries]
    .reduce<{ name: string; ratings: number[]; count: number }[]>((items, entry) => {
      const item = items.find((current) => current.name.toLowerCase() === entry.tried.toLowerCase())
      if (item) {
        item.ratings.push(entry.rating)
        item.count += 1
      } else items.push({ name: entry.tried, ratings: [entry.rating], count: 1 })
      return items
    }, [])
    .map((item) => ({ ...item, average: item.ratings.reduce((sum, rating) => sum + rating, 0) / item.ratings.length }))
    .sort((a, b) => b.average - a.average)

  return (
    <>
      <SectionTitle eyebrow={`${props.year ? fullYearLabel(props.year) : 'YOUR YEAR'} · A LITTLE ROOM TO WANDER`} title="The FAFO log">
        <div className="date-stepper"><input type="date" value={props.date} onChange={(event) => event.target.value && props.onDate(event.target.value)} aria-label="Log date" /></div>
      </SectionTitle>
      <div className="season-banner fafo-banner"><span>🌷</span><div><strong>{props.block?.name ?? 'Break + FAFO'}</strong><p>Try a thing. Notice how it feels. You don't need to turn it into a goal.</p></div><small>{props.block ? `${formatDate(props.block.startDate)} – ${formatDate(endDate(props.block))}` : 'Your curiosity counts'}</small></div>
      <div className="fafo-layout">
        <form className="card fafo-form" onSubmit={props.onSave}>
          <span className="eyebrow">A NEW LITTLE EXPERIMENT</span><h2>What did you try?</h2>
          <label>Thing I tried<input required value={props.draft.tried} onChange={(event) => props.onDraft({ ...props.draft, tried: event.target.value })} placeholder="A pottery class, early walks,..." /></label>
          <label>How much did it pull me in?<span className="rating-control">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" className={Number(props.draft.rating) >= rating ? 'star active' : 'star'} onClick={() => props.onDraft({ ...props.draft, rating: String(rating) })} aria-label={`${rating} out of 5`}>★</button>)}<small>{['Not for me', 'A little', 'Maybe', 'Quite a bit', 'I’m hooked'][Number(props.draft.rating) - 1]}</small></span></label>
          <label>Notes<textarea value={props.draft.notes} onChange={(event) => props.onDraft({ ...props.draft, notes: event.target.value })} placeholder="What surprised you?" rows={3} /></label>
          <button className="primary-button full-button" type="submit"><Plus size={17} /> Add to my log</button>
        </form>
        <section className="fafo-history">
          <div className="card top-things"><span className="eyebrow">THINGS THAT PULLED YOU IN</span><h2>Maybe a next goal?</h2>
            {topItems.length ? topItems.slice(0, 3).map((item) => <div className="top-item" key={item.name}><span>✨</span><div><strong>{item.name}</strong><small>{item.count > 1 ? `Tried ${item.count} times` : 'A little experiment'}</small></div><span className="rating-number">{item.average.toFixed(1)} <small>/ 5</small></span></div>) : <p className="quiet-note">Your favorites will float to the top as you try things.</p>}
          </div>
          <div className="fafo-entry-list"><span className="eyebrow">YOUR NOTES</span>
            {props.entries.length ? props.entries.slice(0, 10).map((entry) => <article className="fafo-entry card" key={entry.id}><div><strong>{entry.tried}</strong><span>{formatDate(entry.date)} · {'★'.repeat(entry.rating)}{'☆'.repeat(5 - entry.rating)}</span></div>{entry.notes && <p>{entry.notes}</p>}</article>) : <div className="empty-entries">A first try is waiting to happen. 🌱</div>}
          </div>
        </section>
      </div>
    </>
  )
}

function FlexScreen(props: { year: ScheduleYear; block: ScheduleBlock; onPlans: (value: string) => void; onBrowse: () => void }) {
  return (
    <>
      <SectionTitle eyebrow={`${fullYearLabel(props.year)} · YOUR FLEX BLOCK`} title="Life gets a little room.">
        <span className="flex-date"><Sun size={15} /> {formatDate(props.block.startDate)} — {formatDate(endDate(props.block))}</span>
      </SectionTitle>
      <div className="flex-hero card"><span>🧳</span><div><span className="eyebrow">NOTHING TO TRACK HERE</span><h2>Plans, trips, and all the in-between.</h2><p>This block is deliberately open. No checklist, no streaks—just space for whatever life has planned.</p></div></div>
      <section className="card plans-card"><div className="card-heading"><div><span className="eyebrow">YOUR PLANS / TRIP NOTES</span><h2>What’s on the horizon?</h2></div><span className="plan-tag">flex notes</span></div>
        <textarea value={props.block.plans ?? ''} onChange={(event) => props.onPlans(event.target.value)} placeholder="Trips, celebrations, a season to rest, or something you haven't planned yet..." rows={7} />
        <p className="quiet-note">Your notes save automatically. The next 100-day year begins December 20.</p>
      </section>
      <button className="text-button browse-record" onClick={props.onBrowse}>Wander through your Year Record <ArrowRight size={16} /></button>
    </>
  )
}

function RecordScreen(props: {
  years: ScheduleYear[]
  days: DayRecord[]
  habits: Habit[]
  selectedYearId: string
  onYear: (id: string) => void
  onCloseYear: (id: string) => void
}) {
  const year = props.years.find((item) => item.id === props.selectedYearId) ?? props.years[0]
  if (!year) return <div className="empty-season card"><h2>Your story starts soon.</h2><p>Your permanent Year Record will live here.</p></div>
  const quarters = year.blocks.filter((block) => block.type === 'quarter')
  const archive = quarters.map((block) => ({
    block,
    closure: year.quarterClosures[block.id],
    stats: getStats({ ...createInitialData(), days: props.days, habits: props.habits }, year, block),
  }))
  const closures = archive.filter((item) => item.closure)
  const elapsedQuarters = archive.filter((item) => item.stats.elapsed > 0)
  const totalDays = year.yearClosure?.completedDays ??
    elapsedQuarters.reduce((sum, item) => sum + item.stats.completedDays, 0)
  const elapsedDays = elapsedQuarters.reduce((sum, item) => sum + item.stats.elapsed, 0)
  const average = year.yearClosure?.averageCompletion ??
    (elapsedDays ? Math.round((totalDays / elapsedDays) * 100) : 0)
  const strongest = [...elapsedQuarters].sort((a, b) => b.stats.completionPercent - a.stats.completionPercent)[0]
  const weakest = [...elapsedQuarters].sort((a, b) => a.stats.completionPercent - b.stats.completionPercent)[0]
  const yearEnd = endOfYear(year)
  const isReadyToClose = today() >= yearEnd && !year.yearClosure

  return (
    <>
      <SectionTitle eyebrow="EVERY CHAPTER, KEPT" title="Your Year Record">
        <label className="year-select"><span className="sr-only">Select year</span><select value={year.id} onChange={(event) => props.onYear(event.target.value)}>{props.years.map((item) => <option key={item.id} value={item.id}>{fullYearLabel(item)}</option>)}</select><ChevronDown size={16} /></label>
      </SectionTitle>
      <div className="year-summary card">
        <div><span className="eyebrow">{fullYearLabel(year).toUpperCase()} · THE YEAR IN REVIEW</span><h2>{year.startDate.slice(0, 4)} — {yearEnd.slice(0, 4)}</h2><p>{year.yearClosure?.patterns || (closures.length ? 'A year of small choices, gathered in one place.' : 'Your quarter-by-quarter story will appear here.')}</p></div>
        <div className="year-total">{year.yearClosure ? <><strong>{year.yearClosure.averageCompletion}%</strong><span>year complete</span></> : <><strong>{average}%</strong><span>average of closed quarters</span></>}</div>
      </div>
      <section className="stats-grid year-stats">
        <Stat label="Days complete" value={year.yearClosure?.completedDays ?? totalDays} icon={<CheckCircle2 size={17} />} />
        <Stat label="Average completion" value={`${year.yearClosure?.averageCompletion ?? average}%`} icon={<Sparkles size={17} />} />
        <Stat label="Strongest quarter" value={year.yearClosure?.strongestQuarter ?? strongest?.block.name ?? '—'} icon={<Sun size={17} />} />
        <Stat label="Gentlest quarter" value={year.yearClosure?.weakestQuarter ?? weakest?.block.name ?? '—'} icon={<Moon size={17} />} />
      </section>
      <section className="card chart-card"><span className="eyebrow">A YEAR IN LITTLE BARS</span><h2>Quarter completion</h2><div className="chart">
        {archive.map(({ block, closure, stats }) => {
          const value = closure?.completionPercent ?? (stats.elapsed ? stats.completionPercent : null)
          return <div key={block.id} className="chart-column"><span className="chart-value">{value === null ? '—' : `${value}%`}</span><div className="chart-bar-track"><div className={`chart-bar ${closure ? 'archived' : ''}`} style={{ height: `${value ?? 0}%` }} /></div><span className="chart-label">{block.name.replace('Quarter ', 'Q')}</span></div>
        })}
      </div></section>
      <section className="archive-list"><div className="list-heading"><div><span className="eyebrow">SAVED CHAPTERS</span><h2>Three quarters, always remembered.</h2></div><span className="archive-count">{closures.length} / 3 closed</span></div>
        {archive.map(({ block, closure, stats }) => (
          <article className="archive-card card" key={block.id}>
            <div className="archive-top"><div><span className="eyebrow">{formatDate(block.startDate, { year: 'numeric' })} — {formatDate(endDate(block), { year: 'numeric' })}</span><h3>{block.name}</h3></div><strong className={closure ? 'archive-percent' : 'archive-percent pending'}>{closure ? `${closure.completionPercent}%` : stats.elapsed ? `${stats.completionPercent}%` : 'Upcoming'}</strong></div>
            <ProgressBar value={closure?.completionPercent ?? stats.completionPercent} />
            {closure ? <><div className="archive-versus"><span>Prediction <strong>{closure.prediction}%</strong></span><span>Actual <strong>{closure.completionPercent}%</strong></span><span>Verdict <strong>{closure.verdict}</strong></span></div><p className="archive-reflection">{closure.biggestSurprise}</p><div className="archive-weeks"><span>Best week: {closure.bestWeek}</span><span>Hardest week: {closure.worstWeek}</span><span>Most-missed: {closure.mostMissedHabit}</span></div></> : <p className="quiet-note">{today() >= endDate(block) ? 'Quarter stats are ready; close it from the Quarter page to save your reflection.' : 'Your final stats and reflection will be saved when this quarter closes.'}</p>}
          </article>
        ))}
      </section>
      {year.yearClosure ? <section className="year-closure card"><span className="eyebrow">YEAR CLOSED · {formatDate(year.yearClosure.closedAt.slice(0, 10), { year: 'numeric' })}</span><h2>What this year taught you.</h2><p>{year.yearClosure.patterns}</p><strong>Questions for next year</strong><p>{year.yearClosure.nextYearQuestions}</p><span className="quiet-note">Year records are permanent. Your daily entries remain safely in the archive.</span></section> :
        isReadyToClose && closures.length === 3 && <button className="primary-button" onClick={() => props.onCloseYear(year.id)}>Close this year <ArrowRight size={16} /></button>}
    </>
  )
}

function SettingsScreen(props: {
  data: TrackerData
  cloudEnabled: boolean
  authUser: AuthUser | null
  authLoading: boolean
  authMessage: string
  authEmail: string
  authPassword: string
  authMode: 'signin' | 'signup'
  showAuth: boolean
  reminderMessage: string
  onAuthEmail: (value: string) => void
  onAuthPassword: (value: string) => void
  onAuthMode: (value: 'signin' | 'signup') => void
  onAuthSubmit: (event: FormEvent) => void
  onAuthOpen: () => void
  onSignOut: () => void
  onHabit: (id: string, patch: Partial<Habit>) => void
  onAddHabit: () => void
  editingHabitId: string
  onEditHabit: (id: string) => void
  onBlock: (yearId: string, blockId: string, patch: Partial<ScheduleBlock>) => void
  onExportJson: () => void
  onExportCsv: () => void
  onImport: (event: ChangeEvent<HTMLInputElement>) => void
  onReminder: () => void
  onReminderOff: () => void
}) {
  const [settingsYearId, setSettingsYearId] = useState(props.data.years[0]?.id ?? '')
  const year = props.data.years.find((item) => item.id === settingsYearId) ?? props.data.years[0]
  const importRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <SectionTitle eyebrow="MAKE THIS YEAR YOURS" title="Settings" />
      <div className="settings-stack">
        <section className="card settings-section"><div className="card-heading"><div><span className="eyebrow">YOUR ACCOUNT & SYNC</span><h2>Keep your story safe</h2></div>{props.cloudEnabled ? <Cloud size={20} /> : <CloudOff size={20} />}</div>
          {!props.cloudEnabled ? <div className="setup-callout"><span>🪴</span><p>This app is saving to this device right now. To sync across devices, add your Supabase project keys and run the provided database migration.</p></div> :
            <div className="account-row"><span className="account-avatar">{props.authUser ? props.authUser.email?.[0]?.toUpperCase() ?? 'Y' : '☁️'}</span><div><strong>{props.authUser?.email ?? 'Not signed in'}</strong><small>{props.authUser ? 'Your tracker is linked to your private account.' : 'Sign in or create an account to sync across devices.'}</small></div>{props.authUser ? <button className="secondary-button" onClick={props.onSignOut}><LogOut size={15} /> Sign out</button> : <button className="primary-button" onClick={props.onAuthOpen}>{props.showAuth ? 'Close' : 'Sign in'}</button>}</div>}
          {props.cloudEnabled && props.showAuth && !props.authUser && <form className="auth-form" onSubmit={props.onAuthSubmit}>
            <div className="auth-mode"><button type="button" className={props.authMode === 'signin' ? 'active' : ''} onClick={() => props.onAuthMode('signin')}>Sign in</button><button type="button" className={props.authMode === 'signup' ? 'active' : ''} onClick={() => props.onAuthMode('signup')}>Create account</button></div>
            <label>Email<input type="email" required autoComplete="email" value={props.authEmail} onChange={(event) => props.onAuthEmail(event.target.value)} placeholder="you@example.com" /></label>
            <label>Password<input type="password" minLength={8} required autoComplete={props.authMode === 'signup' ? 'new-password' : 'current-password'} value={props.authPassword} onChange={(event) => props.onAuthPassword(event.target.value)} placeholder="At least 8 characters" /></label>
            {props.authMessage && <p className="form-message">{props.authMessage}</p>}
            <button className="primary-button" type="submit" disabled={props.authLoading}>{props.authLoading ? 'One moment…' : props.authMode === 'signup' ? 'Create account' : 'Sign in securely'}</button>
          </form>}
        </section>

        <section className="card settings-section"><div className="card-heading"><div><span className="eyebrow">YOUR DAILY PRACTICE</span><h2>Habits</h2></div><button className="text-button" onClick={props.onAddHabit}><Plus size={15} /> Add a habit</button></div>
          <div className="settings-habits">{props.data.habits.map((habit) => (
            <div className="settings-habit" key={habit.id}>
              {props.editingHabitId === habit.id ? <><input className="emoji-input" aria-label={`${habit.name} emoji`} value={habit.emoji} onChange={(event) => props.onHabit(habit.id, { emoji: event.target.value })} maxLength={4} /><input className="habit-edit-name" aria-label="Habit name" value={habit.name} onChange={(event) => props.onHabit(habit.id, { name: event.target.value })} onBlur={() => props.onEditHabit('')} onKeyDown={(event) => event.key === 'Enter' && props.onEditHabit('')} autoFocus /></> : <button className="habit-settings-name" onClick={() => props.onEditHabit(habit.id)}><span>{habit.emoji}</span><strong>{habit.name}</strong><small>edit</small></button>}
              <label className="switch-label"><input type="checkbox" checked={habit.enabled} onChange={(event) => props.onHabit(habit.id, { enabled: event.target.checked })} /><span className="switch" /> Active</label>
              <label className="count-toggle"><input type="checkbox" checked={habit.counted} disabled={!habit.enabled} onChange={(event) => props.onHabit(habit.id, { counted: event.target.checked })} /><span>Count in progress</span></label>
            </div>
          ))}</div>
          <p className="quiet-note">Only the four care habits count on period and travel days. Extra workout is a bonus and never changes progress.</p>
        </section>

        <section className="card settings-section"><div className="card-heading"><div><span className="eyebrow">A YEAR, YOUR WAY</span><h2>Schedule</h2></div><label className="year-select"><select value={year?.id ?? ''} onChange={(event) => setSettingsYearId(event.target.value)}>{props.data.years.map((item) => <option key={item.id} value={item.id}>{fullYearLabel(item)}</option>)}</select><ChevronDown size={16} /></label></div>
          {year && <div className="schedule-list">{year.blocks.map((block) => <div className="schedule-row" key={block.id}>
            <div className="schedule-name"><span className={`block-chip ${block.type}`}>{block.type === 'quarter' ? '100D' : block.type === 'break' ? 'PAUSE' : 'FLEX'}</span><strong>{block.name}</strong></div>
            <label>Starts<input type="date" value={block.startDate} onChange={(event) => props.onBlock(year.id, block.id, { startDate: event.target.value, ...(block.type === 'flex' ? {} : {}) })} /></label>
            <label>Length<input type="number" min="1" max="366" value={block.length} onChange={(event) => props.onBlock(year.id, block.id, { length: Math.max(1, Number(event.target.value)) })} /></label>
            <div className="calculated-date"><span>Ends</span><strong>{formatDate(endDate(block), { year: 'numeric' })}</strong><small>calculated</small></div>
            {block.type === 'flex' && <label className="plans-input">Plans / trip<input value={block.plans ?? ''} onChange={(event) => props.onBlock(year.id, block.id, { plans: event.target.value })} placeholder="Add a note..." /></label>}
          </div>)}</div>}
          <p className="quiet-note">Every block's end date is calculated from its start date and length. Finished quarters are preserved as read-only snapshots.</p>
        </section>

        <section className="card settings-section"><div className="card-heading"><div><span className="eyebrow">A GENTLE NUDGE</span><h2>Weekly reminder</h2></div><Heart size={20} /></div>
          <div className="account-row"><div><strong>{props.data.reminderEnabled ? 'Your weekly reminder is on' : 'A weekly pause can help'}</strong><small>{props.reminderMessage || 'A reminder appears the next time you open the app each week.'}</small></div>{props.data.reminderEnabled ? <button className="secondary-button" onClick={props.onReminderOff}>Turn off</button> : <button className="secondary-button" onClick={props.onReminder}>Enable reminders</button>}</div>
        </section>

        <section className="card settings-section"><div className="card-heading"><div><span className="eyebrow">YOUR DATA BELONGS TO YOU</span><h2>Backup & restore</h2></div><Archive size={20} /></div>
          <p className="settings-copy">Export a complete JSON backup or a spreadsheet-friendly CSV of daily records. Importing JSON keeps your existing entries and adds the backup records.</p>
          <div className="backup-actions"><button className="primary-button" onClick={props.onExportJson}><Download size={16} /> Export JSON</button><button className="secondary-button" onClick={props.onExportCsv}><ArrowDownToLine size={16} /> Export CSV</button><button className="secondary-button" onClick={() => importRef.current?.click()}><Upload size={16} /> Import backup</button><input ref={importRef} className="sr-only" type="file" accept=".json,application/json" onChange={props.onImport} /></div>
          <div className="privacy-note"><CheckCircle2 size={16} /> Daily records are never deleted by the app. {props.cloudEnabled ? 'With Supabase, your synced archive is private to your account.' : 'Set up Supabase to keep a synced copy in the cloud.'}</div>
        </section>
      </div>
    </>
  )
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-heading"><div><span className="eyebrow">A MOMENT TO REFLECT</span><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      {children}
    </section>
  </div>
}

function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`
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

export default App
