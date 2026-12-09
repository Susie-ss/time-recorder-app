import { isNativeShell } from './apiBase'

const REMINDER_ID = 1101

function nextReminderDate(user) {
  const interval = Math.max(1, Number(user?.heartbeat_interval) || 30)
  const last = user?.last_heartbeat ? new Date(user.last_heartbeat) : null
  const base = last && !Number.isNaN(last.getTime()) ? last.getTime() : Date.now()
  const at = new Date(base + interval * 24 * 60 * 60 * 1000)
  at.setHours(9, 0, 0, 0)
  if (at.getTime() <= Date.now()) {
    const fallback = new Date(Date.now() + 24 * 60 * 60 * 1000)
    fallback.setHours(9, 0, 0, 0)
    return fallback
  }
  return at
}

// One rolling local notification for the heartbeat reminder. Rescheduled
// whenever the user record changes (heartbeat confirmed, interval changed),
// so it survives long stretches without opening the app.
export async function syncReminderSchedule(user) {
  if (!isNativeShell() || !user) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions()
      if (requested.display !== 'granted') return
    }
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] })
    await LocalNotifications.schedule({
      notifications: [{
        id: REMINDER_ID,
        title: '该报个平安了',
        body: '打开 App 点一下「报个平安」，让家人放心。',
        schedule: { at: nextReminderDate(user), allowWhileIdle: true, exact: false },
        extra: { kind: 'heartbeat' }
      }]
    })
  } catch {
    // reminders are best-effort; never block the app
  }
}
