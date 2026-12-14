import * as Clipboard from 'expo-clipboard'
import * as Localization from 'expo-localization'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { BackHandler, TextInput, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { COUNTRIES, COUNTRY_LIST, type CountryCode } from '@/features/tax/countries'
import { isCancel } from '@/features/gullak/jar/actions'
import { setSettings, useSettings } from '@/features/gullak/store'
import { GullakPot } from '@/features/gullak/ui/gullak-pot'
import { BackBar, Button, Card, Note, Options, Screen, T } from '@/features/gullak/ui/kit'
import { c, f, r } from '@/features/gullak/ui/theme'
import { askPermission, startBackgroundCheck } from '@/features/gullak/notify'
import { alert } from '@/features/gullak/ui/notice'

const REGION: Record<string, CountryCode> = {
  US: 'us',
  IN: 'in',
  JP: 'jp',
  GB: 'gb',
  DE: 'de',
  CA: 'ca',
  AU: 'au',
  KR: 'kr',
  HK: 'hk',
  SG: 'sg',
  AE: 'ae',
}
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

function phoneCountry(): CountryCode {
  const region = Localization.getLocales()[0]?.regionCode ?? ''
  return REGION[region] ?? 'us'
}

export default function Onboarding() {
  const p = useLocalSearchParams<{ edit?: string }>()
  const editing = p.edit === '1'
  const s = useSettings()
  const { connect } = useMobileWallet()
  const [step, setStep] = useState(0)
  const [code, setCode] = useState<CountryCode>(s.onboarded ? (s.country as CountryCode) : phoneCountry())
  const country = COUNTRIES[code]
  const [bracket, setBracket] = useState<string | null>(
    s.country === code ? (s.bracket ?? country.defaultBracket) : country.defaultBracket,
  )
  const [pct, setPct] = useState(s.customRate != null ? String(s.customRate) : '')
  const [watch, setWatch] = useState('')
  const [busy, setBusy] = useState(false)

  const pickCountry = (next: CountryCode) => {
    setCode(next)
    setBracket(COUNTRIES[next].defaultBracket)
  }

  const saveTax = () =>
    setSettings({
      country: code,
      bracket: country.group === 'bracket' ? bracket : null,
      customRate: code === 'other' ? Number(pct) : null,
    })

  async function finish(patch: Parameters<typeof setSettings>[0]) {
    saveTax()
    setSettings({ ...patch, onboarded: true })
    // ask for alerts once. a no is fine, the app still works
    askPermission()
      .then((ok) => (ok ? startBackgroundCheck() : false))
      .catch(() => {})
    router.replace('/(tabs)')
  }

  // the phone's back button steps back through onboarding instead of leaving it
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 0) {
        setStep(step - 1)
        return true
      }
      return false
    })
    return () => sub.remove()
  }, [step])

  const steps = editing ? 2 : 3
  const fromPhone = phoneCountry()
  const countryItems = [
    ...COUNTRY_LIST.filter((x) => x.code === fromPhone),
    ...COUNTRY_LIST.filter((x) => x.code !== fromPhone && x.code !== 'other'),
    ...COUNTRY_LIST.filter((x) => x.code === 'other'),
  ].map((x) => ({
    key: x.code,
    label: x.code === 'other' ? "My country isn't listed" : x.name,
    right: x.code === 'other' ? 'your %' : x.currency.toUpperCase(),
    tag: x.code === fromPhone && x.code !== 'other' ? 'From your phone' : undefined,
  }))
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <T kind="label">
        Step {step + 1} of {steps}
      </T>
      {step > 0 ? (
        <Button
          kind="plain"
          label="‹ Back"
          onPress={() => setStep(step - 1)}
          style={{ minHeight: 0, paddingVertical: 4, paddingHorizontal: 0 }}
        />
      ) : editing ? (
        <BackBar />
      ) : null}
    </View>
  )

  if (step === 0) {
    return (
      <Screen footer={<Button label="Next" onPress={() => setStep(1)} />}>
        {!editing ? (
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingTop: 4 }}>
            <GullakPot level={0.55} coin size={72} />
            <View style={{ flex: 1, gap: 4 }}>
              <T kind="h2" style={{ fontSize: 22, lineHeight: 27 }}>
                Put your crypto tax aside the moment you make it.
              </T>
            </View>
          </View>
        ) : null}
        {!editing ? (
          <T>
            Sell a coin at a profit and Gullak works out the tax for your country, then locks that amount in USDC until
            tax day. Only you can open the jar.
          </T>
        ) : null}
        {header}
        <T kind="h2">Where do you pay tax?</T>
        <Options items={countryItems} value={code} onChange={(k) => pickCountry(k)} />
      </Screen>
    )
  }

  if (step === 1) {
    const ok = country.group !== 'custom' || (Number(pct) >= 0 && Number(pct) <= 100 && pct.trim() !== '')
    return (
      <Screen
        footer={
          <Button
            label={editing ? 'Save' : 'Next'}
            disabled={!ok}
            onPress={() => {
              if (editing) {
                saveTax()
                router.back()
              } else setStep(2)
            }}
          />
        }
      >
        {header}
        <T kind="h1">{country.code === 'other' ? 'Your tax rate' : country.name}</T>
        {country.group === 'none' ? (
          <>
            <Card>
              <T kind="label">Tax on your crypto gains</T>
              <T kind="hero">0%</T>
              <T>{country.rule}</T>
            </Card>
            <T>You can still use Gullak to save: lock USDC until a date you pick, and only you can open it.</T>
          </>
        ) : null}
        {country.group === 'flat' ? (
          <Card>
            <T kind="label">On each winning sale</T>
            <T kind="hero">{((country.flatRate ?? 0) * 100).toFixed(1)}%</T>
            <T>{country.rule}</T>
          </Card>
        ) : null}
        {country.group === 'bracket' ? (
          <>
            <T>{country.bracketHint}</T>
            <Options
              items={country.brackets.map((b) => ({ key: b.id, label: b.label, sub: b.detail }))}
              value={bracket}
              onChange={(k) => setBracket(k)}
            />
            <Note>Not sure? Keep the one picked. You can change it any time in Settings.</Note>
          </>
        ) : null}
        {country.group === 'custom' ? (
          <>
            <T>{country.bracketHint}</T>
            <TextInput
              value={pct}
              onChangeText={setPct}
              keyboardType="decimal-pad"
              placeholder="20"
              placeholderTextColor={c.muted}
              style={{
                backgroundColor: c.card,
                borderRadius: r.small,
                padding: 16,
                fontFamily: f.bold,
                fontSize: 28,
                color: c.ink,
              }}
            />
            <Note>{country.rule}</Note>
          </>
        ) : null}
      </Screen>
    )
  }

  return (
    <Screen>
      {header}
      <T kind="h1">Which wallet?</T>
      <T>
        Gullak reads the wallet's trades with CoinGecko's prices at the time of each one. Connecting also lets you lock
        money in a jar.
      </T>
      <Button
        label="Connect wallet"
        busy={busy}
        onPress={async () => {
          setBusy(true)
          try {
            const account = await connect()
            await finish({ mode: 'wallet', walletAddress: account.address })
          } catch (e) {
            if (!isCancel(e)) alert('Not connected', (e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      />
      <Button kind="line" label="Try a sample wallet" onPress={() => finish({ mode: 'sample' })} />
      <View style={{ gap: 8, marginTop: 6 }}>
        <T kind="label">Or look at any address (read only)</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={watch}
            onChangeText={(v) => setWatch(v.trim())}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Solana address"
            placeholderTextColor={c.muted}
            style={{
              flex: 1,
              backgroundColor: c.card,
              borderRadius: r.small,
              paddingHorizontal: 14,
              fontFamily: f.medium,
              fontSize: 15,
              color: c.ink,
            }}
          />
          <Button kind="line" label="Paste" onPress={async () => setWatch((await Clipboard.getStringAsync()).trim())} />
        </View>
        <Button
          kind="line"
          label="Use this address"
          disabled={!ADDRESS.test(watch)}
          onPress={() => finish({ mode: 'watch', watchAddress: watch })}
        />
      </View>
      <Note>The sample is a real public wallet. Nothing is sent anywhere until you sign it in your wallet.</Note>
    </Screen>
  )
}
