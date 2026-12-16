import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '../i18n'
import DatePicker from '../components/ui/DatePicker'
import { useFocusTrap } from '../hooks/useFocusTrap'

describe('DatePicker', () => {

  it('opens the calendar, navigates months and years, and emits YYYY-MM-DD on selection', () => {
    const handleChange = vi.fn()

    function Harness() {
      const [val, setVal] = useState('')
      return (
        <div>
          <label htmlFor="expiry-date">Expiry date</label>
          <DatePicker
            id="expiry-date"
            value={val}
            min="2027-03-15"
            onChange={next => {
              setVal(next)
              handleChange(next)
            }}
            placeholder="Pick a date"
            prevMonthLabel="Previous month"
            nextMonthLabel="Next month"
          />
        </div>
      )
    }

    render(<Harness />)

    const trigger = screen.getByLabelText('Expiry date')
    expect(trigger).toHaveTextContent('Pick a date')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    // Open calendar — initial month should match `min` (March 2027)
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Month')).toHaveValue('2')
    expect(screen.getByLabelText('Year')).toHaveValue('2027')

    // Navigate forward one month using Next month button -> April 2027
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByLabelText('Month')).toHaveValue('3')
    expect(screen.getByLabelText('Year')).toHaveValue('2027')

    // Jump to a future year & month using the selectors -> August 2030
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2030' } })
    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '7' } })

    // Select 2030-08-22
    fireEvent.click(screen.getByRole('button', { name: /August 22, 2030|22 August 2030/i }))

    expect(handleChange).toHaveBeenCalledWith('2030-08-22')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveTextContent(/2030/)
    expect(trigger).toHaveTextContent(/22/)
  })

  it('disables dates before min and disables navigating to a previous month entirely before min', () => {
    const handleChange = vi.fn()

    render(
      <DatePicker
        ariaLabel="Expiry date"
        value=""
        min="2027-06-10"
        onChange={handleChange}
        prevMonthLabel="Previous month"
        nextMonthLabel="Next month"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Expiry date' }))

    // Previous month (May 2027) is entirely before 2027-06-10
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()

    // Days strictly before June 10 are disabled
    const june9 = screen.getByRole('button', { name: /June 9, 2027|9 June 2027/i })
    const june10 = screen.getByRole('button', { name: /June 10, 2027|10 June 2027/i })
    expect(june9).toBeDisabled()
    expect(june10).toBeEnabled()

    fireEvent.click(june9)
    expect(handleChange).not.toHaveBeenCalled()

    fireEvent.click(june10)
    expect(handleChange).toHaveBeenCalledWith('2027-06-10')
  })
})

describe('useFocusTrap', () => {
  it('does not reset focus when onEscape changes identity on re-render, and still calls latest onEscape', () => {
    const escapeCalls: number[] = []

    function TrapHarness() {
      const containerRef = useRef<HTMLDivElement>(null)
      const [count, setCount] = useState(0)

      // Inline callback changes identity on every render, just like ConfirmDialog callers
      useFocusTrap(containerRef, true, () => {
        escapeCalls.push(count)
      })

      return (
        <div ref={containerRef} tabIndex={-1}>
          <input aria-label="First input" />
          <input
            aria-label="Second input"
            value={String(count)}
            onChange={event => setCount(Number(event.target.value) || 0)}
          />
          <button type="button" onClick={() => setCount(c => c + 1)}>
            Increment
          </button>
        </div>
      )
    }

    render(<TrapHarness />)

    const firstInput = screen.getByLabelText('First input')
    const secondInput = screen.getByLabelText('Second input')

    // Initially focuses the first focusable element
    expect(document.activeElement).toBe(firstInput)

    // Move focus to the second input and trigger a re-render (changing onEscape identity)
    secondInput.focus()
    expect(document.activeElement).toBe(secondInput)

    fireEvent.change(secondInput, { target: { value: '42' } })

    // Focus must remain on the second input, NOT jump back to the first input
    expect(document.activeElement).toBe(secondInput)

    // Pressing Escape must invoke the latest onEscape closure (with count === 42)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(escapeCalls).toEqual([42])
  })
})
