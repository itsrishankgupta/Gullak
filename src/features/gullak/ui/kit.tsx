import { router } from 'expo-router'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  type RefreshControlProps,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import type React from 'react'
import type { PropsWithChildren, ReactNode } from 'react'
import { c, f, r, t } from './theme'

// the status bar is see-through on android, so keep a solid strip under it and scroll below it.
// a footer (the main button) stays pinned at the bottom
export function Screen({
  children,
  pad = true,
  refreshControl,
  footer,
}: PropsWithChildren<{ pad?: boolean; refreshControl?: React.ReactElement<RefreshControlProps>; footer?: ReactNode }>) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: c.page, paddingTop: insets.top }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: 12,
          paddingBottom: footer ? 20 : insets.bottom + 32,
          paddingHorizontal: pad ? 18 : 0,
          gap: 14,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={{
            paddingHorizontal: 18,
            paddingTop: 12,
            paddingBottom: insets.bottom + 12,
            backgroundColor: c.page,
            borderTopWidth: 1,
            borderTopColor: c.line,
            gap: 8,
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  )
}

// one white card of choices with thin lines between them and a tick on the chosen one
export function Options<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string; sub?: string; right?: string; tag?: string }[]
  value: K | null
  onChange: (k: K) => void
}) {
  return (
    <View style={{ backgroundColor: c.card, borderRadius: 22, paddingHorizontal: 16 }}>
      {items.map((it, i) => {
        const on = it.key === value
        return (
          <Pressable
            key={it.key}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {})
              onChange(it.key)
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 13,
              borderBottomWidth: i === items.length - 1 ? 0 : 1,
              borderBottomColor: c.line,
            }}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontFamily: on ? f.semi : f.medium, fontSize: 16, color: c.ink }}>{it.label}</Text>
                {it.tag ? (
                  <Text
                    style={{
                      fontFamily: f.medium,
                      fontSize: 11,
                      color: c.clayDark,
                      backgroundColor: c.claySoft,
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      overflow: 'hidden',
                    }}
                  >
                    {it.tag}
                  </Text>
                ) : null}
              </View>
              {it.sub ? <Text style={t.small}>{it.sub}</Text> : null}
            </View>
            {it.right ? <Text style={[t.small, { color: c.ink2 }]}>{it.right}</Text> : null}
            <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? c.clay : c.lineStrong} />
          </Pressable>
        )
      })}
    </View>
  )
}

export function Card({ children, style, dark }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; dark?: boolean }>) {
  return (
    <View style={[{ backgroundColor: dark ? c.black : c.card, borderRadius: r.card, padding: 20, gap: 12 }, style]}>
      {children}
    </View>
  )
}

export function T({
  children,
  style,
  kind = 'body',
  numberOfLines,
}: {
  children: ReactNode
  style?: StyleProp<TextStyle>
  kind?: keyof typeof t
  numberOfLines?: number
}) {
  return (
    <Text style={[t[kind], style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

type ButtonProps = {
  label: string
  onPress: () => void
  kind?: 'black' | 'line' | 'clay' | 'plain'
  busy?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}

export function Button({ label, onPress, kind = 'black', busy, disabled, style }: ButtonProps) {
  const bg = { black: c.black, line: 'transparent', clay: c.clay, plain: 'transparent' }[kind]
  const fg = kind === 'line' || kind === 'plain' ? c.ink : c.white
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {})
        onPress()
      }}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: r.pill,
          paddingVertical: 15,
          paddingHorizontal: 22,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: kind === 'line' ? 1 : 0,
          borderColor: c.lineStrong,
          opacity: off ? 0.45 : pressed ? 0.8 : 1,
          minHeight: 52,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={{ fontFamily: f.semi, fontSize: 16, color: fg }}>{label}</Text>
      )}
    </Pressable>
  )
}

// label on the left, number on the right, thin line under it
export function Row({
  label,
  value,
  sub,
  strong,
  last,
  onPress,
}: {
  label: string
  value?: ReactNode
  sub?: string
  strong?: boolean
  last?: boolean
  onPress?: () => void
}) {
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
        gap: 12,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: strong ? f.semi : f.regular, fontSize: 16, color: c.ink }}>{label}</Text>
        {sub ? <Text style={t.small}>{sub}</Text> : null}
      </View>
      {typeof value === 'string' ? <Text style={[t.num, strong ? { fontFamily: f.bold } : null]}>{value}</Text> : value}
    </View>
  )
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body
}

export function Chip({ label, on, onPress, sub }: { label: string; on: boolean; onPress: () => void; sub?: string }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {})
        onPress()
      }}
      style={{
        borderRadius: r.small,
        borderWidth: on ? 2 : 1,
        borderColor: on ? c.ink : c.line,
        backgroundColor: c.card,
        paddingVertical: on ? 13 : 14,
        paddingHorizontal: on ? 15 : 16,
        gap: 2,
      }}
    >
      <Text style={{ fontFamily: f.semi, fontSize: 16, color: c.ink }}>{label}</Text>
      {sub ? <Text style={t.small}>{sub}</Text> : null}
    </Pressable>
  )
}

export function Note({ children }: PropsWithChildren) {
  return <Text style={[t.small, { paddingHorizontal: 4 }]}>{children}</Text>
}

// android draws its underline right on the letters and can't move it, so we draw our own a bit lower.
// one Text per word so a link that wraps gets a line under every row. nbsp because android drops a plain trailing space
export function Link({
  label,
  onPress,
  dark,
  style,
}: {
  label: string
  onPress: () => void
  dark?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const color = dark ? c.linkOnDark : c.link
  const words = label.split(' ')
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start', rowGap: 4, opacity: pressed ? 0.6 : 1 },
        style,
      ]}
    >
      {words.map((w, i) => (
        <Text key={i} style={[t.small, { color, paddingBottom: 1, borderBottomWidth: 1, borderBottomColor: color }]}>
          {i < words.length - 1 ? `${w} ` : w}
        </Text>
      ))}
    </Pressable>
  )
}

// wording and link from coingecko's attribution guide (brand.coingecko.com/resources/attribution-guide)
export function Attribution() {
  return (
    <Link
      label="Powered by Coingecko API"
      onPress={() => Linking.openURL('https://www.coingecko.com/en/api/?utm_source=gullak&utm_medium=referral')}
      style={{ marginHorizontal: 4 }}
    />
  )
}

// top-left back link for pushed screens. falls back to home when there is no history (opened from a notification)
export function BackBar({ label = 'Back' }: { label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
      style={{ alignSelf: 'flex-start', paddingVertical: 6 }}
    >
      <Text style={{ fontFamily: f.medium, fontSize: 16, color: c.ink }}>‹ {label}</Text>
    </Pressable>
  )
}
