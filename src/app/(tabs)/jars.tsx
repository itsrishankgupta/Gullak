import { router, useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { Linking, RefreshControl, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { explorer } from '@/features/gullak/config'
import { day, usdc } from '@/features/gullak/format'
import { inside, isOpen } from '@/features/gullak/jar/actions'
import { useFaucet } from '@/features/gullak/jar/use-faucet'
import { useConnect } from '@/features/gullak/use-connect'
import { useNow } from '@/features/gullak/use-now'
import { jarMeta, useJarActions, useJars, useNetwork, useUsdcBalance } from '@/features/gullak/jar/use-jars'
import type { Jar } from '@/features/gullak/jar/jupiter-lock'
import { GullakPot } from '@/features/gullak/ui/gullak-pot'
import { Button, Card, Note, Row, Screen, T } from '@/features/gullak/ui/kit'
import { c } from '@/features/gullak/ui/theme'
import { alert } from '@/features/gullak/ui/notice'

export default function JarsScreen() {
  const { account } = useMobileWallet()
  const connectWallet = useConnect()
  const { devnet, label } = useNetwork()
  const jars = useJars()
  const balance = useUsdcBalance()
  const faucet = useFaucet()
  useFocusEffect(
    useCallback(() => {
      if (jars.dataUpdatedAt && Date.now() - jars.dataUpdatedAt > 15_000) jars.refetch()
      if (balance.dataUpdatedAt && Date.now() - balance.dataUpdatedAt > 15_000) balance.refetch()
    }, [jars, balance]),
  )
  const live = (jars.data ?? []).filter((j) => inside(j) > 0n)
  const locked = live.reduce((s, j) => s + inside(j), 0n)
  const wallet = balance.data ?? 0n
  const level = locked === 0n ? 0 : Number(locked) / Number(locked + wallet)

  if (!account) {
    return (
      <Screen>
        <T kind="h1">Jars</T>
        <Card style={{ alignItems: 'flex-start' }}>
          <GullakPot level={0} size={110} />
          <T kind="h2">Lock money until a date</T>
          <T>A jar holds USDC in your own wallet's name until the day you pick. Connect a wallet to make one.</T>
          <Button
            label="Connect wallet"
            onPress={() => connectWallet().catch((e) => alert('Not connected', (e as Error).message))}
            style={{ alignSelf: 'stretch' }}
          />
        </Card>
      </Screen>
    )
  }

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={jars.isRefetching || balance.isRefetching}
          onRefresh={() => {
            jars.refetch()
            balance.refetch()
          }}
        />
      }
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <T kind="h1">Jars</T>
        <T kind="label">{label}</T>
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <GullakPot level={level} size={104} />
          <View style={{ flex: 1, gap: 4 }}>
            <T kind="label">Locked in jars</T>
            <T kind="hero" style={{ fontSize: 36 }}>
              {usdc(locked)}
            </T>
            <T kind="small">{usdc(wallet)} USDC free in your wallet</T>
          </View>
        </View>
        <Button label="New jar" onPress={() => router.push('/jar/new')} />
        {devnet ? (
          <Button
            kind="line"
            label={faucet.isPending ? 'Sending test funds' : 'Get test funds (devnet)'}
            busy={faucet.isPending}
            onPress={() => faucet.mutate(undefined, { onError: (e) => alert('Test funds', (e as Error).message) })}
          />
        ) : null}
      </Card>

      {jars.isLoading ? <Note>Reading your jars...</Note> : null}
      {jars.error ? <Note>Couldn't read your jars: {(jars.error as Error).message}</Note> : null}
      {live.length === 0 && !jars.isLoading ? (
        <Note>No jars yet. Put tax aside from a sale on Home, or make a savings jar.</Note>
      ) : null}

      {live.map((j) => (
        <JarCard key={j.escrow} jar={j} devnet={devnet} />
      ))}

      <Note>Jars use Jupiter Lock, an audited Solana program (OtterSec and Sec3). Gullak never holds your money.</Note>
    </Screen>
  )
}

function JarCard({ jar, devnet }: { jar: Jar; devnet: boolean }) {
  const { open, crack } = useJarActions()
  const meta = jarMeta(jar.escrow)
  // ticks every second so the countdown and the switch to 'unlocked' happen on time
  const now = useNow(1000)
  const ready = isOpen(jar, now / 1000)
  // jars unlock at an exact moment, so count down from now rather than by calendar day
  const left = timeLeft(jar.unlockAt * 1000 - now)
  const done = (sig: string) =>
    alert('Done', 'The money is back in your wallet.', [
      { text: 'View on Solscan', onPress: () => Linking.openURL(explorer(sig, devnet)) },
      { text: 'OK' },
    ])

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T kind="h2">{meta.name}</T>
        <T kind="num">{usdc(inside(jar))}</T>
      </View>
      <Row
        label={ready ? 'Unlocked' : 'Unlocks'}
        value={day(jar.unlockAt)}
        sub={ready ? 'You can take it back now' : left}
        last
      />
      {ready ? (
        <Button
          label={`Take back ${usdc(inside(jar))}`}
          busy={open.isPending}
          onPress={() =>
            open.mutate(jar, {
              onSuccess: (sig) =>
                meta.kind === 'tax'
                  ? alert(
                      'Back in your wallet',
                      `${usdc(inside(jar))} is back. Use it to pay your tax, then tell Gullak so it doesn't ask you to set it aside again.`,
                      [
                        {
                          text: "I've paid it",
                          onPress: () =>
                            router.push({ pathname: '/paid', params: { usd: String(Number(inside(jar)) / 1e6) } }),
                        },
                        {
                          text: 'View on Solscan',
                          style: 'cancel',
                          onPress: () => Linking.openURL(explorer(sig, devnet)),
                        },
                        { text: 'Not yet', style: 'cancel' },
                      ],
                    )
                  : done(sig),
              onError: (e) => alert('Not done', (e as Error).message),
            })
          }
        />
      ) : jar.canBreak ? (
        <Button
          kind="line"
          label="Break early"
          busy={crack.isPending}
          onPress={() =>
            alert(
              'Break this jar?',
              `${usdc(inside(jar))} goes back to your wallet now.${meta.kind === 'tax' ? ' You may still owe this tax.' : ''}`,
              [
                { text: 'Keep it', style: 'cancel' },
                {
                  text: 'Break it',
                  style: 'destructive',
                  onPress: () =>
                    crack.mutate(jar, {
                      onSuccess: done,
                      onError: (e) => alert('Not done', (e as Error).message),
                    }),
                },
              ],
            )
          }
        />
      ) : (
        <T kind="small" style={{ color: c.muted }}>
          Locked with no early break.
        </T>
      )}
    </Card>
  )
}

// short jars (the 2-minute test) count in minutes, long ones in days
function timeLeft(ms: number) {
  if (ms <= 0) return 'Unlocking now, pull down to refresh'
  const min = Math.ceil(ms / 60_000)
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} left`
  const h = Math.ceil(ms / 3_600_000)
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} left`
  const d = Math.ceil(ms / 86_400_000)
  return `${d} days left`
}
