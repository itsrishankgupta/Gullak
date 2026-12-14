import * as BackgroundTask from 'expo-background-task'
import * as Notifications from 'expo-notifications'
import * as TaskManager from 'expo-task-manager'
import { PROXY_URL } from './config'
import type { WalletData } from './contract'
import { money } from './format'
import { buildView, currencyFor } from './model'
import { $settings, setSettings } from './store'
import { SAMPLE_ADDRESS } from './data/use-wallet-data'

const TASK = 'gullak-new-sales'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
})

export async function askPermission() {
  const { status } = await Notifications.requestPermissionsAsync()
  return status === 'granted'
}

// looks for sales the user hasn't been told about and offers to put the tax aside
export async function checkNewSales(address: string) {
  const s = $settings.get()
  const cur = currencyFor(s.country)
  const res = await fetch(`${PROXY_URL}/v1/gullak/${address}?cur=${cur}`)
  if (!res.ok) return 0
  const data = (await res.json()) as WalletData
  const view = buildView(data, s)
  if (!view || view.zeroTax) return 0
  const since = s.lastCheck || Math.floor(Date.now() / 1000) - 3 * 86_400
  const fresh = view.sales.filter((x) => x.t > since && x.setAside > 0 && !s.seenSales.includes(x.id)).slice(0, 3)
  for (const sale of fresh) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `You made ${money(sale.gain, cur)} on ${sale.symbol}`,
        body: `Put ${money(sale.setAside, cur)} in your Tax jar?`,
        data: { saleId: sale.id },
      },
      trigger: null,
    })
  }
  setSettings({
    lastCheck: Math.floor(Date.now() / 1000),
    seenSales: [...s.seenSales, ...fresh.map((x) => x.id)].slice(-300),
  })
  return fresh.length
}

TaskManager.defineTask(TASK, async () => {
  try {
    const s = $settings.get()
    const address =
      s.mode === 'watch'
        ? s.watchAddress
        : s.mode === 'wallet'
          ? s.walletAddress
          : s.mode === 'sample'
            ? SAMPLE_ADDRESS
            : null
    if (address) await checkNewSales(address)
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function startBackgroundCheck() {
  const status = await BackgroundTask.getStatusAsync()
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false
  // android runs these about every 15 minutes at best, often less
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 15 })
  return true
}

// a reminder 3 days before each tax date and on the day
export async function scheduleTaxReminders(dates: { label: string; at: number }[], setAsideText: string | null) {
  const all = await Notifications.getAllScheduledNotificationsAsync()
  await Promise.all(
    all
      .filter((n) => n.content.data?.kind === 'tax-date')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  )
  const now = Date.now()
  for (const d of dates) {
    for (const before of [3, 0]) {
      const base = new Date(d.at * 1000)
      const when = new Date(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - before, 9, 0, 0).getTime()
      if (when <= now) continue
      await Notifications.scheduleNotificationAsync({
        content: {
          title: before ? `${d.label} in ${before} days` : `${d.label} is today`,
          body: setAsideText ? `Gullak's estimate so far: ${setAsideText}.` : 'Open Gullak to see where you stand.',
          data: { kind: 'tax-date' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(when) },
      })
    }
  }
}
