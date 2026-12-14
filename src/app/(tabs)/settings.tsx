import { router } from 'expo-router'
import { View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { short } from '@/features/gullak/format'
import { isCancel } from '@/features/gullak/jar/actions'
import { useNetwork } from '@/features/gullak/jar/use-jars'
import { SAMPLE_ADDRESS, useActiveAddress } from '@/features/gullak/data/use-wallet-data'
import { checkNewSales, askPermission, startBackgroundCheck } from '@/features/gullak/notify'
import { countryOf } from '@/features/gullak/model'
import { resetSettings, setSettings, useSettings } from '@/features/gullak/store'
import { SeekerCard } from '@/features/gullak/seeker/seeker-card'
import { Attribution, Button, Card, Chip, Note, Row, Screen, T } from '@/features/gullak/ui/kit'
import { alert } from '@/features/gullak/ui/notice'

export default function Settings() {
  const s = useSettings()
  const c = countryOf(s.country)
  const { account, connect, disconnect } = useMobileWallet()
  const address = useActiveAddress()
  const { devnet, setDevnet } = useNetwork()
  const bracket = c.brackets.find((b) => b.id === (s.bracket ?? c.defaultBracket))

  return (
    <Screen>
      <T kind="h1">Settings</T>

      <Card>
        <T kind="h2">Tax</T>
        <Row
          label="Country"
          value={c.code === 'other' ? 'Not listed' : c.name}
          onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
        />
        {c.group === 'bracket' ? (
          <Row
            label="Your band"
            value={bracket?.label ?? '-'}
            sub={bracket?.detail}
            onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
          />
        ) : null}
        {c.group === 'custom' ? (
          <Row
            label="Your rate"
            value={`${s.customRate ?? 0}%`}
            onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
          />
        ) : null}
        <Row label="How Gullak works out tax" value="›" onPress={() => router.push('/how')} last />
      </Card>

      <Card>
        <T kind="h2">Wallet</T>
        <Row
          label={s.mode === 'sample' ? 'Sample wallet' : s.mode === 'watch' ? 'Watching an address' : 'Your wallet'}
          value={address ? short(address) : 'none'}
          sub={s.mode === 'watch' ? 'Read only. Connect a wallet to use jars.' : undefined}
          last
        />
        {account ? (
          <Button
            kind="line"
            label="Disconnect"
            onPress={() =>
              disconnect()
                .then(() => setSettings({ mode: 'sample', walletAddress: null }))
                .catch(() => {})
            }
          />
        ) : (
          <Button
            label="Connect wallet"
            onPress={() =>
              connect()
                .then((a) => setSettings({ mode: 'wallet', walletAddress: a.address }))
                .catch((e) => !isCancel(e) && alert('Not connected', (e as Error).message))
            }
          />
        )}
        {s.mode !== 'sample' ? (
          <Button kind="plain" label="Look at the sample wallet" onPress={() => setSettings({ mode: 'sample' })} />
        ) : null}
      </Card>

      <Card>
        <T kind="h2">Network for jars</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Chip label="Devnet" sub="Test money" on={devnet} onPress={() => setDevnet(true)} />
          </View>
          <View style={{ flex: 1 }}>
            <Chip label="Mainnet" sub="Real USDC" on={!devnet} onPress={() => setDevnet(false)} />
          </View>
        </View>
        <Note>Sales and tax always come from mainnet trades. This switch only changes where jars are made.</Note>
      </Card>

      <Card>
        <T kind="h2">Alerts</T>
        <T>
          Gullak checks for new sales about every 15 minutes in the background (Android decides the exact timing) and
          reminds you before tax dates.
        </T>
        <Button
          kind="line"
          label="Check for new sales now"
          onPress={async () => {
            if (!(await askPermission()))
              return alert('Alerts are off', 'Turn on notifications for Gullak in Android settings.')
            await startBackgroundCheck()
            const a = s.mode === 'sample' ? SAMPLE_ADDRESS : address
            if (!a) return
            // pretend nothing was seen before, so the demo shows the latest sale
            setSettings({ seenSales: [], lastCheck: Math.floor(Date.now() / 1000) - 30 * 86_400 })
            const n = await checkNewSales(a).catch(() => 0)
            if (n === 0) alert('No new sales', 'Nothing new to put aside right now.')
          }}
        />
      </Card>

      <SeekerCard />

      <Button
        kind="plain"
        label="Start over"
        onPress={() =>
          alert('Start over?', 'This clears your country, band and wallet choice on this phone. Jars stay on Solana.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Start over',
              style: 'destructive',
              onPress: () => {
                resetSettings()
                disconnect().catch(() => {})
                router.replace('/onboarding')
              },
            },
          ])
        }
      />
      <Attribution />
    </Screen>
  )
}
