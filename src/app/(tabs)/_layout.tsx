import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import { useSettings } from '@/features/gullak/store'
import { c, f } from '@/features/gullak/ui/theme'

export default function TabsLayout() {
  const settings = useSettings()
  if (!settings.onboarded) return <Redirect href="/onboarding" />

  return (
    <Tabs
      // back goes to the tab you came from, then home, then out
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.page },
        tabBarActiveTintColor: c.ink,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontFamily: f.medium, fontSize: 12 },
        tabBarStyle: { backgroundColor: c.page, borderTopColor: c.line },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="jars"
        options={{
          title: 'Jars',
          tabBarIcon: ({ color, size }) => <Ionicons name="lock-closed-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, size }) => <Ionicons name="options-outline" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  )
}
