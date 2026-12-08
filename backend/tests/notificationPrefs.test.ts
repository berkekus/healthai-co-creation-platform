import { describe, it, expect } from 'vitest'
import Notification, { NotificationType } from '../models/Notification'
import { pushNotification } from '../services/notificationService'
import { api, createUser } from './helpers'

const ALL_TYPES = [...Notification.schema.path('type').options.enum as NotificationType[]].sort()

const setPrefs = (token: string, prefs: Record<string, boolean>) =>
  api.put('/api/auth/me/notif-prefs').set('Authorization', `Bearer ${token}`).send(prefs).expect(200)

const push = (userId: string, type: NotificationType, contentKey?: string) =>
  pushNotification({ userId, type, contentKey, title: 'Title', body: 'Body' })

const received = async (userId: string) =>
  (await Notification.find({ userId }).lean()).map(notice => notice.type).sort()

// The switches on the profile page, and the notices each one promises to control.
const CONTROLLED_BY: [string, NotificationType[]][] = [
  ['meetingRequests', ['meeting_request']],
  ['meetingUpdates', ['meeting_accepted', 'meeting_declined', 'meeting_cancelled', 'meeting_completed', 'partner_found']],
  ['interestReceived', ['interest_received']],
  ['adminMessages', ['post_closed', 'post_status_changed']],
  ['messages', ['new_message']],
  ['checkIns', ['feedback_reminder']],
]

describe('profile notification switches', () => {
  it.each(CONTROLLED_BY)('switching off %s holds back its own notices and no others', async (pref, silenced) => {
    const { token, user } = await createUser()
    await setPrefs(token, { [pref]: false })

    for (const type of ALL_TYPES) await push(user.id, type)

    expect(await received(user.id)).toEqual(ALL_TYPES.filter(type => !silenced.includes(type)))
  })

  it('always delivers security notices and the alerts of a saved search', async () => {
    const { token, user } = await createUser()
    await setPrefs(token, Object.fromEntries(CONTROLLED_BY.map(([pref]) => [pref, false])))

    await push(user.id, 'account_activity', 'password_changed')
    await push(user.id, 'interest_received', 'saved_search_match')

    expect(await received(user.id)).toEqual(['account_activity', 'interest_received'])
  })

  it('tells an admin nothing was stored when the person does not want admin messages', async () => {
    const admin = await createUser({ role: 'admin' })
    const { token, user } = await createUser()
    await setPrefs(token, { adminMessages: false })

    const res = await api.post('/api/notifications')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ userId: user.id, type: 'post_closed', title: 'Post removed', body: 'Your post was removed.' })

    expect(res.status).toBe(200)
    expect(res.body.data).toBeNull()
  })
})
