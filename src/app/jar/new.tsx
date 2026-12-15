import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { Linking, TextInput, View } from 'react-native'
import { explorer } from '@/features/gullak/config'
import { day, usdc } from '@/features/gullak/format'
import { useJarActions, useNetwork, useUsdcBalance, type JarKind } from '@/features/gullak/jar/use-jars'
import { GullakPot } from '@/features/gullak/ui/gullak-pot'
import { BackBar, Button, Chip, Note, Options, Screen, T } from '@/features/gullak/ui/kit'
import { c, f, r } from '@/features/gullak/ui/theme'
import { alert } from '@/features/gullak/ui/notice'

const DAY = 86_400

// judges' builds can show the whole flow on mainnet with a small amount. the store build keeps it on devnet only
const DEMO_JARS = process.env.EXPO_PUBLIC_DEMO_JARS === '1'

export default function NewJar() {
  const p = useLocalSearchParams<{
    kind?: string
    amount?: string
    name?: string
    unlock?: string
    unlockLabel?: string
  }>()
  const { devnet } = useNetwork()
  const balance = useUsdcBalance()
  const { lock } = useJarActions()
  const [kind, setKind] = useState<JarKind>(p.kind === 'tax' ? 'tax' : 'savings')
  const [text, setText] = useState(p.amount ? Number(p.amount).toFixed(2) : '')
  const [name, setName] = useState(p.name ?? (p.kind === 'tax' ? 'Tax jar' : 'Savings'))
  const [canBreak, setCanBreak] = useState(true)
  const [now] = useState(() => Math.floor(Date.now() / 1000))

  const options = useMemo(() => {
    const list: { key: string; label: string; at: number }[] = []
    if (p.unlock) list.push({ key: 'tax', label: p.unlockLabel ?? 'Tax day', at: Number(p.unlock) })
    list.push(
      { key: '1m', label: 'In 1 month', at: now + 30 * DAY },
      { key: '3m', label: 'In 3 months', at: now + 91 * DAY },
      { key: '6m', label: 'In 6 months', at: now + 182 * DAY },
    )
    if (devnet) list.push({ key: 'test', label: 'In 2 minutes (test)', at: now + 120 })
    else if (DEMO_JARS) list.push({ key: 'test', label: 'In 2 minutes (demo)', at: now + 120 })
    return list
  }, [p.unlock, p.unlockLabel, devnet, now])
  const [when, setWhen] = useState(options[0].key)
  const unlockAt = options.find((o) => o.key === when)?.at ?? options[0].at

  const value = Number(text.replace(/,/g, ''))
  const units = Number.isFinite(value) && value > 0 ? BigInt(Math.round(value * 1e6)) : 0n
  const free = balance.data ?? 0n
  const tooMuch = units > free

  return (
    <Screen
      footer={
        <Button
          label={units > 0n ? `Lock ${usdc(units)} until ${day(unlockAt)}` : 'Enter an amount'}
          disabled={units === 0n || tooMuch}
          busy={lock.isPending}
          onPress={() =>
            lock.mutate(
              {
                amount: units,
                unlockAt,
                canBreak,
                kind,
                name: name.trim() || (kind === 'tax' ? 'Tax jar' : 'Savings'),
              },
              {
                onSuccess: ({ signature }) => {
                  router.back()
                  alert('Locked', `${usdc(units)} is in your jar until ${day(unlockAt)}.`, [
                    { text: 'View on Solscan', onPress: () => Linking.openURL(explorer(signature, devnet)) },
                    { text: 'OK' },
                  ])
                },
                onError: (e) => alert('Not locked', (e as Error).message),
              },
            )
          }
        />
      }
    >
      <BackBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <GullakPot level={units > 0n ? 0.55 : 0} coin={units > 0n} size={72} />
        <View style={{ flex: 1 }}>
          <T kind="h1">New jar</T>
          <T kind="small">{usdc(free)} USDC free in your wallet</T>
        </View>
      </View>

      <T kind="label">What is it for</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Chip
            label="Tax"
            on={kind === 'tax'}
            onPress={() => {
              setKind('tax')
              if (name === 'Savings') setName('Tax jar')
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Chip
            label="Savings"
            on={kind === 'savings'}
            onPress={() => {
              setKind('savings')
              if (name === 'Tax jar') setName('Savings')
            }}
          />
        </View>
      </View>

      <T kind="label">Amount in USDC</T>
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
          fontVariant: ['tabular-nums'],
        }}
      />
      {tooMuch ? <Note>That's more than the USDC in your wallet.</Note> : null}

      <T kind="label">Name</T>
      <TextInput
        value={name}
        onChangeText={setName}
        style={{
          backgroundColor: c.card,
          borderRadius: r.small,
          padding: 16,
          fontFamily: f.medium,
          fontSize: 16,
          color: c.ink,
        }}
      />

      <T kind="label">Unlock</T>
      <Options
        items={options.map((o) => ({ key: o.key, label: o.label, right: day(o.at) }))}
        value={when}
        onChange={setWhen}
      />

      <T kind="label">Breaking early</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Chip label="Allowed" sub="You can get it back any time" on={canBreak} onPress={() => setCanBreak(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Chip label="Not allowed" sub="Locked until the date" on={!canBreak} onPress={() => setCanBreak(false)} />
        </View>
      </View>

      <Note>Your wallet signs the lock. The money sits in a Jupiter Lock escrow that only you can open.</Note>
    </Screen>
  )
}
