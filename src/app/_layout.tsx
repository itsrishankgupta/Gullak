import '../global.css'

import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold, useFonts } from '@expo-google-fonts/geist'
import * as Notifications from 'expo-notifications'
import { router, Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { AppProviders } from '@/features/core/data-access/app-providers'
// registers the background sale check before android asks to run it
import '@/features/gullak/notify'
import { NoticeHost } from '@/features/gullak/ui/notice'
import { c } from '@/features/gullak/ui/theme'

SplashScreen.preventAutoHideAsync().catch(() => {})

export default function Layout() {
  const [loaded] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold })
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {})
  }, [loaded])
  // tapping "you made $x on bonk" opens that sale
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const id = r?.notification.request.content.data?.saleId
      if (typeof id === 'string') router.push({ pathname: '/sale/[id]', params: { id } })
    }
    Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => {})
    const sub = Notifications.addNotificationResponseReceivedListener(open)
    return () => sub.remove()
  }, [])
  if (!loaded) return null

  return (
    <AppProviders>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="sale/[id]" />
        <Stack.Screen name="jar/new" />
        <Stack.Screen name="how" />
        <Stack.Screen name="skr" />
        <Stack.Screen name="paid" />
      </Stack>
      <NoticeHost />
    </AppProviders>
  )
}
