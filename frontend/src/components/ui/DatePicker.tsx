import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

export interface DatePickerProps {
  value: string
  onChange: (value: string) => void
  min?: string
  id?: string
  ariaLabel?: string
  ariaLabelledBy?: string
  placeholder?: string
  prevMonthLabel?: string
  nextMonthLabel?: string
  disabled?: boolean
}

interface LocalDateParts {
  year: number
  month: number // 0-indexed (0..11)
  day: number
}

function parseLocalDate(iso: string | undefined): LocalDateParts | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }
  return { year, month: month - 1, day }
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getTodayParts(): LocalDateParts {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() }
}

function getInitialView(value: string, min?: string): { year: number; month: number } {
  const parsedValue = parseLocalDate(value)
  if (parsedValue) return { year: parsedValue.year, month: parsedValue.month }
  const parsedMin = parseLocalDate(min)
  if (parsedMin) return { year: parsedMin.year, month: parsedMin.month }
  const today = getTodayParts()
  return { year: today.year, month: today.month }
}

export default function DatePicker({
  value,
  onChange,
  min,
  id,
  ariaLabel,
  ariaLabelledBy,
  placeholder,
  prevMonthLabel,
  nextMonthLabel,
  disabled = false,
}: DatePickerProps) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language || 'en'
  const triggerRef = useRef<HTMLButtonElement>(null)

  const [open, setOpen] = useState(false)
  const initial = getInitialView(value, min)
  const [viewYear, setViewYear] = useState(initial.year)
  const [viewMonth, setViewMonth] = useState(initial.month)

  const parsedValue = useMemo(() => parseLocalDate(value), [value])
  const parsedMin = useMemo(() => parseLocalDate(min), [min])
  const minIso = parsedMin ? toIsoDate(parsedMin.year, parsedMin.month, parsedMin.day) : null

  const today = getTodayParts()
  const todayIso = toIsoDate(today.year, today.month, today.day)

  useEffect(() => {
    if (disabled && open) setOpen(false)
  }, [disabled, open])

  const fullDateFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
    [locale],
  )

  const formattedValue = useMemo(() => {
    if (!parsedValue) return ''
    return fullDateFormatter.format(new Date(parsedValue.year, parsedValue.month, parsedValue.day))
  }, [fullDateFormatter, parsedValue])

  // Monday-first short weekday headers using a known Monday (2024-01-01) in local time.
  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' })
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)))
  }, [locale])

  const monthNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { month: 'long' })
    return Array.from({ length: 12 }, (_, m) => fmt.format(new Date(2024, m, 1)))
  }, [locale])

  const baseMinYear = parsedMin ? parsedMin.year : today.year
  const startYear = Math.min(baseMinYear, viewYear)
  const endYear = Math.max(baseMinYear + 10, viewYear)
  const yearOptions = useMemo(
    () => Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i),
    [startYear, endYear],
  )

  const prevMonthTarget = viewMonth === 0
    ? { year: viewYear - 1, month: 11 }
    : { year: viewYear, month: viewMonth - 1 }

  const isPrevMonthDisabled = Boolean(
    parsedMin &&
    (prevMonthTarget.year < parsedMin.year ||
      (prevMonthTarget.year === parsedMin.year && prevMonthTarget.month < parsedMin.month)),
  )

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay()
  const startOffset = (firstDayOfWeek + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()

  const handleToggle = () => {
    if (disabled) return
    if (!open) {
      const target = getInitialView(value, min)
      setViewYear(target.year)
      setViewMonth(target.month)
      setOpen(true)
    } else {
      setOpen(false)
    }
  }

  const handlePrevMonth = () => {
    if (isPrevMonthDisabled) return
    setViewYear(prevMonthTarget.year)
    setViewMonth(prevMonthTarget.month)
  }

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth(m => m + 1)
    }
  }

  const handleYearChange = (nextYear: number) => {
    setViewYear(nextYear)
    if (parsedMin && nextYear === parsedMin.year && viewMonth < parsedMin.month) {
      setViewMonth(parsedMin.month)
    }
  }

  const handleSelectDay = (iso: string) => {
    onChange(iso)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const resolvedPlaceholder = placeholder ?? t('datePicker.placeholder', { defaultValue: 'Select a date' })
  const resolvedPrevMonthLabel = prevMonthLabel ?? t('datePicker.prevMonth', { defaultValue: 'Previous month' })
  const resolvedNextMonthLabel = nextMonthLabel ?? t('datePicker.nextMonth', { defaultValue: 'Next month' })

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={handleToggle}
        className={`flex h-11 w-full items-center justify-between rounded-xl border bg-white px-3 text-left text-sm font-semibold outline-none transition ${
          open
            ? 'border-hai-plum ring-2 ring-hai-teal/25'
            : 'border-line-strong hover:border-hai-teal focus:border-hai-plum'
        } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
      >
        <span className={formattedValue ? 'text-hai-plum' : 'text-ink-muted'}>
          {formattedValue || resolvedPlaceholder}
        </span>
        <CalendarDays size={18} className="shrink-0 text-hai-teal-dark" aria-hidden="true" />
      </button>

      {open && !disabled && (
        <div
          role="group"
          aria-label={ariaLabel ?? t('datePicker.calendarLabel', { defaultValue: 'Calendar' })}
          className="mt-2 rounded-2xl border border-line-strong bg-white p-3.5 shadow-[0_18px_50px_-30px_rgba(45,24,56,0.45)]"
        >
          <div className="mb-3 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              disabled={isPrevMonthDisabled}
              aria-label={resolvedPrevMonthLabel}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong text-hai-plum transition hover:border-hai-teal hover:bg-hai-teal-soft/50 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>

            <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
              <select
                aria-label={t('datePicker.month', { defaultValue: 'Month' })}
                value={viewMonth}
                onChange={event => setViewMonth(Number(event.target.value))}
                className="h-8 min-w-0 flex-1 rounded-lg border border-line-strong bg-white px-2 text-xs font-black text-hai-plum outline-none focus:border-hai-plum"
              >
                {monthNames.map((label, monthIndex) => {
                  const monthDisabled = Boolean(
                    parsedMin &&
                    (viewYear < parsedMin.year ||
                      (viewYear === parsedMin.year && monthIndex < parsedMin.month)),
                  )
                  return (
                    <option key={monthIndex} value={monthIndex} disabled={monthDisabled}>
                      {label}
                    </option>
                  )
                })}
              </select>

              <select
                aria-label={t('datePicker.year', { defaultValue: 'Year' })}
                value={viewYear}
                onChange={event => handleYearChange(Number(event.target.value))}
                className="h-8 w-[76px] shrink-0 rounded-lg border border-line-strong bg-white px-2 text-xs font-black text-hai-plum outline-none focus:border-hai-plum"
              >
                {yearOptions.map(year => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label={resolvedNextMonthLabel}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong text-hai-plum transition hover:border-hai-teal hover:bg-hai-teal-soft/50"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-1 text-center">
            {weekdayLabels.map((label, idx) => (
              <span
                key={idx}
                aria-hidden="true"
                className="py-1 text-[11px] font-black uppercase tracking-wide text-ink-muted"
              >
                {label}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: startOffset }, (_, i) => (
              <span key={`empty-${i}`} aria-hidden="true" />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1
              const iso = toIsoDate(viewYear, viewMonth, day)
              const isBeforeMin = Boolean(minIso && iso < minIso)
              const isSelected = value === iso
              const isToday = iso === todayIso
              const fullLabel = fullDateFormatter.format(new Date(viewYear, viewMonth, day))

              return (
                <button
                  key={iso}
                  type="button"
                  disabled={isBeforeMin}
                  aria-label={fullLabel}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  data-date={iso}
                  onClick={() => handleSelectDay(iso)}
                  className={`flex h-9 w-full items-center justify-center rounded-lg text-xs font-bold transition ${
                    isSelected
                      ? 'bg-hai-plum text-white shadow-sm'
                      : isBeforeMin
                        ? 'cursor-not-allowed text-ink-muted/40'
                        : 'text-hai-plum hover:bg-hai-teal-soft'
                  } ${isToday && !isSelected ? 'ring-1 ring-hai-teal' : ''}`}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
