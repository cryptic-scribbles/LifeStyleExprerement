import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeData } from './data.js'

const data = (patch = {}) => ({
  version: 1,
  updatedAt: '2026-12-01T10:00:00.000Z',
  habits: [],
  years: [],
  days: [],
  checkIns: [],
  fafoEntries: [],
  reminderEnabled: false,
  remindedWeekId: '',
  ...patch,
})

test('merges different device days without losing either record', () => {
  const laptop = data({
    days: [{
      date: '2026-12-20',
      status: 'normal',
      habits: { water: true },
      note: 'Laptop',
      updatedAt: '2026-12-20T10:00:00.000Z',
    }],
  })
  const phone = data({
    updatedAt: '2026-12-20T11:00:00.000Z',
    days: [{
      date: '2026-12-21',
      status: 'travel',
      habits: {},
      note: 'Phone',
      updatedAt: '2026-12-21T11:00:00.000Z',
    }],
  })

  const merged = mergeData(laptop, phone)

  assert.deepEqual(merged.days.map((day) => day.date), ['2026-12-20', '2026-12-21'])
})

test('a later edit to the same day wins over a stale device copy', () => {
  const laptop = data({
    days: [{
      date: '2026-12-20',
      status: 'normal',
      habits: { water: true },
      note: 'Newest note',
      updatedAt: '2026-12-20T12:00:00.000Z',
    }],
  })
  const phone = data({
    updatedAt: '2026-12-20T13:00:00.000Z',
    days: [{
      date: '2026-12-20',
      status: 'travel',
      habits: {},
      note: 'Stale note',
      updatedAt: '2026-12-20T11:00:00.000Z',
    }],
  })

  assert.equal(mergeData(laptop, phone).days[0].note, 'Newest note')
})

test('merges changed schedule blocks with quarter-specific goals and habits', () => {
  const laptop = data({
    years: [{
      id: 'year-1',
      updatedAt: '2026-12-20T12:00:00.000Z',
      blocks: [{
        id: 'q1',
        startDate: '2026-12-20',
        length: 100,
        goal: 'Build a steady morning routine',
        habits: [{ id: 'walk', name: 'Walk', enabled: true, counted: true }],
        updatedAt: '2026-12-20T12:00:00.000Z',
      }],
      quarterClosures: {},
    }],
  })
  const phone = data({
    updatedAt: '2026-12-20T13:00:00.000Z',
    years: [{
      id: 'year-1',
      updatedAt: '2026-12-20T11:00:00.000Z',
      blocks: [{
        id: 'q1',
        startDate: '2026-12-21',
        length: 100,
        goal: 'Stale goal',
        habits: [{ id: 'run', name: 'Run', enabled: true, counted: true }],
        updatedAt: '2026-12-20T11:00:00.000Z',
      }],
      quarterClosures: {},
    }],
  })

  const [year] = mergeData(laptop, phone).years
  assert.equal(year.blocks[0].startDate, '2026-12-20')
  assert.equal(year.blocks[0].goal, 'Build a steady morning routine')
  assert.equal(year.blocks[0].habits[0].id, 'walk')
})
