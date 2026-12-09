export type DayStatus = 'normal' | 'period' | 'travel'
export type BlockType = 'quarter' | 'break' | 'flex'

export interface Habit {
  id: string
  emoji: string
  name: string
  enabled: boolean
  counted: boolean
  updatedAt?: string
}

export interface DayRecord {
  date: string
  yearId?: string
  quarterId?: string
  habitDefinitions?: Habit[]
  status: DayStatus
  habits: Record<string, boolean>
  note: string
  milestoneNote?: string
  updatedAt: string
}

export interface ScheduleBlock {
  id: string
  name: string
  type: BlockType
  startDate: string
  length: number
  plans?: string
  updatedAt?: string
}

export interface QuarterClosure {
  id: string
  completedDays: number
  completionPercent: number
  prediction: number
  restDays: number
  travelDays: number
  averageProgress: number
  longestStreak: number
  mostMissedHabit: string
  bestWeek: string
  worstWeek: string
  verdict: string
  biggestSurprise: string
  keepTweakDrop: string
  nextQuestion: string
  closedAt: string
}

export interface YearClosure {
  id: string
  completedDays: number
  averageCompletion: number
  strongestQuarter: string
  weakestQuarter: string
  patterns: string
  nextYearQuestions: string
  closedAt: string
}

export interface ScheduleYear {
  id: string
  number: number
  startDate: string
  blocks: ScheduleBlock[]
  prediction: Record<string, number>
  quarterClosures: Record<string, QuarterClosure>
  yearClosure?: YearClosure
  updatedAt?: string
  predictionUpdatedAt?: Record<string, string>
}

export interface WeeklyCheckIn {
  id: string
  yearId: string
  quarterId: string
  week: number
  worked: string
  annoying: string
  change: string
  surprise: string
  updatedAt: string
}

export interface FafoEntry {
  id: string
  yearId: string
  date: string
  tried: string
  rating: number
  notes: string
}

export interface TrackerData {
  version: 1
  updatedAt?: string
  habits: Habit[]
  years: ScheduleYear[]
  days: DayRecord[]
  checkIns: WeeklyCheckIn[]
  fafoEntries: FafoEntry[]
  reminderEnabled: boolean
  remindedWeekId: string
}
