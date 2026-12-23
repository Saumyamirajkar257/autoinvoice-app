const { today, check, active, balance } = require('../frontend/src/finance.mjs')
const { lookup, make } = require('./documents')
function advance(date, months, anchor) {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1 + months + 1, 0))
  next.setUTCDate(Math.min(next.getUTCDate(), anchor || day))
  return next.toISOString().slice(0, 10)
}
function localDay(w, now = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: w.mail?.timezone || 'Asia/Kolkata' }).format(
    now,
  )
}
function generate(w, id, occurrence, now = Date.now(), issue = false) {
  const schedule = lookup(w.recurring, id)
  check(
    !schedule.paused &&
      schedule.next === occurrence &&
      occurrence <= localDay(w, now) &&
      (!schedule.end || occurrence <= schedule.end) &&
      !w.invoices.some((x) => x.schedule === id && x.created === occurrence),
    'Schedule changed or not yet due.',
  )
  const d = lookup(w.invoices, schedule.source)
  check(active(d) && !d.credited, 'Review the source invoice.')
  const days = d.due ? (Date.parse(d.due) - Date.parse(d.created)) / 86400000 : 0
  const due = d.due
    ? new Date(Date.parse(occurrence) + days * 86400000).toISOString().slice(0, 10)
    : ''
  const draft = make(w, { ...d, created: occurrence, due, number: '' }, null, issue)
  check(
    draft.total === d.total && draft.gstType === d.gstType,
    'Tax configuration changed. Review this schedule.',
  )
  draft.source = d.id
  draft.schedule = id
  schedule.anchor ??= Number(occurrence.slice(-2))
  schedule.next =
    schedule.frequency === 'Weekly'
      ? new Date(Date.parse(occurrence) + 7 * 86400000).toISOString().slice(0, 10)
      : advance(
          occurrence,
          { Monthly: 1, Quarterly: 3, Yearly: 12 }[schedule.frequency],
          schedule.anchor,
        )
  schedule.last = draft.id
  if (schedule.end && schedule.next > schedule.end) schedule.paused = true
  return draft
}
function scheduleReminder(d, date) {
  check(
    active(d) && balance(d) > 0 && d.clientEmail,
    'Reminders require an open invoice and recipient.',
  )
  d.remindOn = date
}
module.exports = { localDay, generate, scheduleReminder, advance }
