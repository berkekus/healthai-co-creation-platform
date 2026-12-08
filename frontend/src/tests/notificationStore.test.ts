import { describe, it, expect, vi, beforeEach } from 'vitest'
import api from '../lib/api'
import { useNotificationStore } from '../store/notificationStore'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))

describe('notification store', () => {
  beforeEach(() => useNotificationStore.setState({ notifications: [], unreadTotal: 0 }))

  it('adds nothing when the server created no notice because the person switched that kind off', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { success: true, data: null } })

    await useNotificationStore.getState().push({
      userId: 'someone', type: 'post_closed', title: 'Post removed', body: 'Your post was removed.', isRead: false,
    })

    expect(useNotificationStore.getState().notifications).toEqual([])
    expect(useNotificationStore.getState().unreadTotal).toBe(0)
  })
})
