import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import ScrollToTop from '../router/ScrollToTop'

function Back() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>back</button>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ScrollToTop />
      <Routes>
        <Route path="/posts" element={<><Link to="/posts/1">open post</Link><Link to="/posts?sort=new">sort</Link></>} />
        <Route path="/posts/1" element={<Back />} />
        <Route path="/dashboard" element={<Link to="/#how">how it works</Link>} />
        <Route path="/" element={<><section id="how" /><section id="trust" /><Link to="/#trust">trust</Link><Link to="/">home</Link></>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ScrollToTop', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  })

  it('opens a linked page at the top', () => {
    renderAt('/posts')
    vi.mocked(window.scrollTo).mockClear()

    fireEvent.click(screen.getByText('open post'))
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('keeps the position when only the query changes', () => {
    renderAt('/posts')
    vi.mocked(window.scrollTo).mockClear()

    fireEvent.click(screen.getByText('sort'))
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('leaves back navigation to the browser', () => {
    renderAt('/posts')
    fireEvent.click(screen.getByText('open post'))
    vi.mocked(window.scrollTo).mockClear()

    fireEvent.click(screen.getByText('back'))
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  describe('links to a section', () => {
    beforeEach(() => {
      Element.prototype.scrollIntoView = vi.fn()
    })
    const scrolledTo = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts.map(el => (el as Element).id)

    it('scrolls to the section named in the hash when arriving from another page', async () => {
      renderAt('/dashboard')
      vi.mocked(window.scrollTo).mockClear()

      fireEvent.click(screen.getByText('how it works'))
      await waitFor(() => expect(scrolledTo()).toContain('how'))
      expect(window.scrollTo).not.toHaveBeenCalledWith(0, 0)
    })

    it('scrolls to a section when only the hash changes on the same page', async () => {
      renderAt('/')
      fireEvent.click(screen.getByText('trust'))
      await waitFor(() => expect(scrolledTo().slice(-1)[0]).toBe('trust'))
    })

    it('scrolls to the section again when the same link is clicked twice', async () => {
      renderAt('/')
      fireEvent.click(screen.getByText('trust'))
      await waitFor(() => expect(scrolledTo()).toHaveLength(1))
      fireEvent.click(screen.getByText('trust'))
      await waitFor(() => expect(scrolledTo()).toEqual(['trust', 'trust']))
    })

    it('goes back to the top when a section link is followed by the plain page link', async () => {
      renderAt('/')
      fireEvent.click(screen.getByText('trust'))
      await waitFor(() => expect(scrolledTo()).toEqual(['trust']))
      vi.mocked(window.scrollTo).mockClear()
      fireEvent.click(screen.getByText('home'))
      expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    })
  })
})
