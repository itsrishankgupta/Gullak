import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { TextInput } from 'react-native'
import { money } from '@/features/gullak/format'
import { useHomeView } from '@/features/gullak/model'
import { useActiveAddress } from '@/features/gullak/data/use-wallet-data'
import { paidKey, setSettings, useSettings } from '@/features/gullak/store'
import { alert } from '@/features/gullak/ui/notice'
import { BackBar, Button, Card, Note, Row, Screen, T } from '@/features/gullak/ui/kit'
import { c, f, r } from '@/features/gullak/ui/theme'

// gullak can't see a payment made on a tax website, so the user records it here
export default function Paid() {
  const p = useLocalSearchParams<{ usd?: string; year?: string }>()
  const address = useActiveAddress()
  const s = useSettings()
  const { view, query } = useHomeView()
  const fx = query.data?.fxNow ?? 1
  const [text, setText] = useState(p.usd ? (Number(p.usd) * fx).toFixed(2) : '')
  if (!view) {
    return (
      <Screen>
        <BackBar />
        <T>Loading...</T>
      </Screen>
    )
  }
  // a payment for last year's tax comes with ?year=
  const year = p.year ?? view.yearLabel
  const key = paidKey(s.country, year, address)
  const target = year === view.yearLabel ? view.setAside : (view.previous?.setAside ?? 0)
  const already = s.paid[key] ?? 0
  const value = Number(text.replace(/,/g, ''))
  const ok = Number.isFinite(value) && value > 0

  return (
    <Screen
      footer={
        <Button
          label={ok ? `Record ${money(value, view.currency)} as paid` : 'Enter the amount you paid'}
          disabled={!ok}
          onPress={() => {
            setSettings({ paid: { ...s.paid, [key]: already + value } })
            router.back()
            alert(
              'Recorded',
              `${money(value, view.currency)} paid for ${year}. Gullak won't ask you to set it aside again.`,
            )
          }}
        />
      }
    >
      <BackBar />
      <T kind="h1">Record a tax payment</T>
      <T>
        Paid some of your {year} crypto tax on the tax website? Add it here and Gullak takes it off what is still to put
        aside. It stays on this phone.
      </T>
      <Card>
        <Row label={`Tax to set aside, ${year}`} value={money(target, view.currency)} />
        <Row label="Already recorded as paid" value={money(already, view.currency)} last />
      </Card>
      <T kind="label">Amount you paid ({view.currency.toUpperCase()})</T>
      <TextInput
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder="0.00"
        placeholderTextColor={c.muted}
        style={{
          backgroundColor: c.card,
          borderRadius: r.small,
          padding: 16,
          fontFamily: f.bold,
          fontSize: 30,
          color: c.ink,
        }}
      />
      {already > 0 ? (
        <Button
          kind="plain"
          label="Clear what I recorded for this year"
          onPress={() =>
            alert('Clear recorded payments?', `This removes ${money(already, view.currency)} recorded for ${year}.`, [
              { text: 'Keep it', style: 'cancel' },
              {
                text: 'Clear',
                style: 'destructive',
                onPress: () => {
                  const next = { ...s.paid }
                  delete next[key]
                  setSettings({ paid: next })
                },
              },
            ])
          }
        />
      ) : null}
      <Note>Gullak never sees your tax account. This is only so the numbers on Home stay right.</Note>
    </Screen>
  )
}
