function updatedAt(value) {
  return value && typeof value.updatedAt === 'string' ? value.updatedAt : ''
}

function mergeList(first, second, key) {
  const values = new Map()
  for (const item of [...first, ...second]) {
    const itemKey = key(item)
    const previous = values.get(itemKey)
    if (!previous || updatedAt(item) >= updatedAt(previous)) values.set(itemKey, item)
  }
  return [...values.values()]
}

export function mergeData(current, incoming) {
  if (!current) return incoming

  const incomingIsNewer = updatedAt(incoming) >= updatedAt(current)
  const older = incomingIsNewer ? current : incoming
  const newer = incomingIsNewer ? incoming : current
  const years = mergeList(older.years, newer.years, (year) => year.id).map((year) => {
    const oldYear = older.years.find((item) => item.id === year.id)
    const newYear = newer.years.find((item) => item.id === year.id)
    if (!oldYear || !newYear) return year

    const selected = updatedAt(newYear) >= updatedAt(oldYear) ? newYear : oldYear
    const other = selected === newYear ? oldYear : newYear
    const closures = { ...other.quarterClosures, ...selected.quarterClosures }
    return {
      ...selected,
      blocks: mergeList(other.blocks, selected.blocks, (block) => block.id),
      quarterClosures: closures,
      yearClosure: selected.yearClosure ?? other.yearClosure,
    }
  })

  return {
    ...older,
    ...newer,
    updatedAt: incomingIsNewer ? updatedAt(incoming) : updatedAt(current),
    habits: mergeList(older.habits, newer.habits, (habit) => habit.id),
    years,
    days: mergeList(older.days, newer.days, (day) => day.date),
    checkIns: mergeList(older.checkIns, newer.checkIns, (entry) => entry.id),
    fafoEntries: mergeList(older.fafoEntries, newer.fafoEntries, (entry) => entry.id),
  }
}
