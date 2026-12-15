import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Image, Pressable, RefreshControl, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { dateOnly, day, daysLeft, minUnit, money, short } from '@/features/gullak/format'
import { inside } from '@/features/gullak/jar/actions'
import { jarMeta, useJars, useNetwork } from '@/features/gullak/jar/use-jars'
import type { SaleView } from '@/features/gullak/model-types'
import { paidKey, setSettings, useSettings } from '@/features/gullak/store'
import { GullakPot } from '@/features/gullak/ui/gullak-pot'
import { Attribution, Button, Card, Link, Note, Row, Screen, T } from '@/features/gullak/ui/kit'
import { c, f } from '@/features/gullak/ui/theme'
import { useActiveAddress, useFreshWallet, type LoadedWallet } from '@/features/gullak/data/use-wallet-data'
import { countryOf, currencyFor, useHomeView } from '@/features/gullak/model'
import { withRollingDates } from '@/features/tax/dates'
import { useNow } from '@/features/gullak/use-now'
import { scheduleTaxReminders } from '@/features/gullak/notify'
import type { Currency } from '@/features/gullak/contract'

export default function Home() {
  const s = useSettings()
  const { account, connect } = useMobileWallet()
  const address = useActiveAddress()
  const { view, query } = useHomeView()
  const jars = useJars()
  const [refreshing, setRefreshing] = useState(false)
  const [showTiny, setShowTiny] = useState(false)
  const country = countryOf(s.country)
  const fresh = useFreshWallet(currencyFor(s.country))
  const { devnet } = useNetwork()
  // re-renders each minute so "today" and "tomorrow" stay right
  const now = useNow(60_000)

  // opening home again refreshes anything older than a minute
  useFocusEffect(
    useCallback(() => {
      if (query.dataUpdatedAt && Date.now() - query.dataUpdatedAt > 60_000) query.refetch()
      if (jars.dataUpdatedAt && Date.now() - jars.dataUpdatedAt > 20_000) jars.refetch()
    }, [query, jars]),
  )
  const loaded = query.data as LoadedWallet | undefined

  // reminders before the next few payment dates for this country
  const setAsideText = view && !view.zeroTax && view.setAside > 0 ? money(view.setAside, view.currency) : null
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10)
    const dates = withRollingDates(country)
      .dates.filter((d) => d.pay && d.date >= today)
      .slice(0, 3)
      .map((d) => ({ label: d.label, at: Math.floor(Date.parse(d.date + 'T00:00:00Z') / 1000) }))
    scheduleTaxReminders(dates, setAsideText).catch(() => {})
  }, [country, setAsideText])

  const taxLockedUsd = (jars.data ?? [])
    .filter((j) => jarMeta(j.escrow).kind === 'tax')
    .reduce((sum, j) => sum + Number(inside(j)) / 1e6, 0)
  const fx = query.data?.fxNow ?? 1
  const lockedLocal = taxLockedUsd * fx
  const unit = view ? minUnit(view.currency) : 0.01
  const paidLocal = view ? (s.paid[paidKey(s.country, view.yearLabel, address)] ?? 0) : 0
  const rawGap = view ? Math.max(0, view.setAside - lockedLocal - paidLocal) : 0
  // fractions of a cent aren't worth a transaction
  const gap = rawGap >= unit ? rawGap : 0
  const winners = view ? view.sales.filter((x) => (x.gain ?? 0) >= unit).length : 0
  const level = view && view.setAside >= unit ? Math.min(1, (lockedLocal + paidLocal) / view.setAside) : 0
  const hasJars = (jars.data ?? []).some((j) => inside(j) > 0n)

  // dust sales (under a cent either way) fold into one line so the real ones stand out
  const isTiny = (x: SaleView) => x.gain != null && Math.abs(x.gain) < unit && x.setAside < unit
  const main = view ? view.sales.filter((x) => !isTiny(x)).slice(0, 30) : []
  const tiny = view ? view.sales.filter(isTiny) : []

  const place = ['us', 'gb', 'ae'].includes(country.code) ? `the ${country.name}` : country.name
  const bracket = country.brackets.find((b) => b.id === (s.bracket ?? country.defaultBracket))
  const basis =
    country.group === 'flat'
      ? `${country.name}: 31.2% on each winning sale.`
      : country.group === 'bracket'
        ? `Based on your ${bracket?.label ?? ''} band in ${place}.`
        : country.group === 'custom'
          ? `Based on the ${s.customRate ?? 0}% you set.`
          : null

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true)
            await Promise.all([fresh().catch(() => query.refetch()), jars.refetch()])
            setRefreshing(false)
          }}
        />
      }
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <GullakPot level={0.55} size={30} />
          <T kind="h2" style={{ fontFamily: f.bold }}>
            Gullak
          </T>
        </View>
        <Pressable
          onPress={() => router.push('/(tabs)/settings')}
          style={{ backgroundColor: c.card, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 }}
        >
          <T kind="label" style={{ color: c.ink }}>
            {view?.countryName ?? country.name}
          </T>
        </Pressable>
      </View>

      {s.mode === 'sample' ? (
        <Card style={{ backgroundColor: c.claySoft }}>
          <T kind="label" style={{ color: c.clayDark }}>
            Sample
          </T>
          <T>
            This is a real public wallet ({short(address ?? '')}), so you can see how Gullak works. Connect yours to use
            jars.
          </T>
          <Button
            label="Connect my wallet"
            onPress={() =>
              connect()
                .then((a) => setSettings({ mode: 'wallet', walletAddress: a.address }))
                .catch(() => {})
            }
          />
        </Card>
      ) : null}

      {query.isLoading ? (
        <Card style={{ alignItems: 'flex-start' }}>
          <GullakPot level={0} size={90} />
          <T kind="h2">Reading your wallet</T>
          <T>
            Gullak is going through your trades with CoinGecko's prices at the time of each one. A busy wallet takes a
            few seconds.
          </T>
        </Card>
      ) : null}

      {query.error ? (
        <Card>
          <T kind="h2">Couldn't read this wallet</T>
          <T>{(query.error as Error).message}</T>
          <Button kind="line" label="Try again" onPress={() => query.refetch()} />
        </Card>
      ) : null}

      {view ? (
        <>
          <Card>
            <T kind="label">
              {view.zeroTax ? `${view.countryName}, ${view.yearLabel}` : `Tax to set aside, ${view.yearLabel}`}
            </T>
            {view.zeroTax ? (
              <T kind="h1">{view.ruleLine}</T>
            ) : (
              <>
                <T kind="hero">{money(view.setAside, view.currency)}</T>
                <T>
                  {winners === 0
                    ? `No profitable sales yet in ${view.yearLabel}.`
                    : `On ${money(view.gains, view.currency)} of gains from ${winners} sale${winners === 1 ? '' : 's'}.`}
                  {view.lossNote ? ` ${view.lossNote}` : ''}
                </T>
                {basis ? <Link label={basis} onPress={() => router.push('/(tabs)/settings')} /> : null}
                {paidLocal > 0 ? (
                  <Row label="Already paid" value={money(paidLocal, view.currency)} sub="Recorded by you" />
                ) : null}
                {view.tds ? (
                  <T kind="small">
                    1% TDS on these sales: {money(view.tds, view.currency)}. You get it back as a credit when you file.
                  </T>
                ) : null}
              </>
            )}
            {view.nextDate ? (
              <Row
                label={view.nextDate.label}
                value={dateOnly(view.nextDate.at)}
                sub={daysLeft(view.nextDate.at, now)}
                last
              />
            ) : null}
          </Card>

          {view.previous ? (
            <PreviousYear
              previous={view.previous}
              paid={s.paid[paidKey(s.country, view.previous.yearLabel, address)] ?? 0}
              currency={view.currency}
              fx={fx}
              canLock={!!account}
            />
          ) : null}

          <Card dark>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <GullakPot level={view.zeroTax ? 0 : level} size={84} coin={!view.zeroTax && gap > 0} />
              <View style={{ flex: 1, gap: 4 }}>
                {view.zeroTax ? (
                  <>
                    <T kind="h2" style={{ color: c.white }}>
                      Save for something instead
                    </T>
                    <T style={{ color: '#BDBCB7' }}>Lock USDC until a date you choose. Only you can open it.</T>
                  </>
                ) : (
                  <>
                    <T kind="label" style={{ color: '#BDBCB7' }}>
                      {devnet ? 'In your Tax jar (devnet test money)' : 'In your Tax jar'}
                    </T>
                    <T kind="h1" style={{ color: c.white }}>
                      {money(lockedLocal, view.currency)}
                    </T>
                    <T style={{ color: '#BDBCB7' }}>
                      {gap > 0
                        ? `${money(gap, view.currency)} still to put aside`
                        : view.setAside >= unit
                          ? 'All set for now.'
                          : 'Nothing to put aside yet.'}
                    </T>
                  </>
                )}
              </View>
            </View>
            {!view.zeroTax && view.setAside >= unit ? <Progress level={level} /> : null}
            {view.zeroTax ? (
              <Button kind="clay" label="Make a savings jar" onPress={() => router.push('/jar/new')} />
            ) : gap > 0 ? (
              <Button
                kind="clay"
                label={`Put ${money(gap, view.currency)} in my Tax jar`}
                onPress={() =>
                  account
                    ? router.push({
                        pathname: '/jar/new',
                        params: {
                          kind: 'tax',
                          amount: String(gap / fx),
                          name: `Tax ${view.yearLabel}`,
                          unlock: view.jarUnlock ? String(view.jarUnlock.at) : undefined,
                          unlockLabel: view.jarUnlock?.label,
                        },
                      })
                    : connect()
                        .then((a) => setSettings({ mode: 'wallet', walletAddress: a.address }))
                        .catch(() => {})
                }
              />
            ) : null}
            {!view.zeroTax && view.setAside >= unit ? (
              <Link dark label="Paid some already? Record it" onPress={() => router.push('/paid')} />
            ) : null}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <T kind="h2">Sales this tax year</T>
              {view.sales.length ? <T kind="small">{view.sales.length}</T> : null}
            </View>
            {view.sales.length === 0 ? (
              <T>
                No sales yet this tax year. When you sell a coin for more than you paid, Gullak shows the tax here and
                offers to lock it in your jar.
              </T>
            ) : null}
            {main.map((x, i) => (
              <SaleRow
                key={x.id}
                sale={x}
                currency={view.currency}
                last={i === main.length - 1 && tiny.length === 0}
                zeroTax={view.zeroTax}
              />
            ))}
            {tiny.length ? (
              <>
                <Pressable onPress={() => setShowTiny(!showTiny)} hitSlop={8}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingVertical: 12,
                      borderTopWidth: main.length ? 1 : 0,
                      borderTopColor: c.line,
                    }}
                  >
                    <T kind="small">
                      {tiny.length} tiny sale{tiny.length === 1 ? '' : 's'} under {money(unit, view.currency)}
                    </T>
                    <T kind="small" style={{ color: c.ink, fontFamily: f.medium }}>
                      {showTiny ? 'Hide' : 'Show'}
                    </T>
                  </View>
                </Pressable>
                {showTiny
                  ? tiny.map((x, i) => (
                      <SaleRow
                        key={x.id}
                        sale={x}
                        currency={view.currency}
                        last={i === tiny.length - 1}
                        zeroTax={view.zeroTax}
                      />
                    ))
                  : null}
              </>
            ) : null}
            {view.unknownCount > 0 ? (
              <T kind="small">
                {view.unknownCount} sale{view.unknownCount === 1 ? ' has' : 's have'} no known cost (the coin came in
                without a buy we can see). Gullak leaves those out rather than guess.
              </T>
            ) : null}
            {view.truncated ? (
              <T kind="small">This wallet trades a lot, so Gullak read only the most recent trades.</T>
            ) : null}
          </Card>

          {view.income.some((x) => x.kind.startsWith('skr')) ? (
            <Card>
              <T kind="h2">Your SKR</T>
              <T>SKR you received, valued on the day it landed.</T>
              <Button kind="line" label="See SKR income" onPress={() => router.push('/skr')} />
            </Card>
          ) : null}

          {!hasJars ? (
            <Card>
              <T kind="h2">How Gullak works</T>
              <Step n="1" text="You sell a coin from this wallet, anywhere: Jupiter, Phantom, any app." />
              <Step
                n="2"
                text="Gullak prices the sale with CoinGecko at that moment and works out your country's tax."
              />
              <Step
                n="3"
                text="One tap locks that amount in USDC until the day it's due. Only you can open the jar."
                last
              />
            </Card>
          ) : null}

          {loaded?.offline ? (
            <Note>No connection. Showing the sample copy saved in the app on {day(new Date(loaded.at))}.</Note>
          ) : null}
          <View style={{ gap: 8 }}>
            <Note>Estimate, not tax advice.</Note>
            <Link
              label="How Gullak works this out ›"
              onPress={() => router.push('/how')}
              style={{ marginHorizontal: 4 }}
            />
          </View>
          <Attribution />
        </>
      ) : null}
    </Screen>
  )
}

function Progress({ level }: { level: number }) {
  const pct = Math.round(level * 100)
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: '#2C2B29', overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: 6, backgroundColor: c.clay }} />
      </View>
      <T kind="small" style={{ color: '#BDBCB7' }}>
        {pct}% put aside
      </T>
    </View>
  )
}

function Step({ n, text, last }: { n: string; text: string; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 14,
        paddingVertical: 10,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
      }}
    >
      <T style={{ fontFamily: f.bold, fontSize: 20, color: c.clay, width: 18 }}>{n}</T>
      <T style={{ flex: 1 }}>{text}</T>
    </View>
  )
}

function SaleRow({
  sale,
  currency,
  last,
  zeroTax,
}: {
  sale: SaleView
  currency: Currency
  last: boolean
  zeroTax: boolean
}) {
  const loss = sale.gain != null && sale.gain < 0
  return (
    <Pressable onPress={() => router.push({ pathname: '/sale/[id]', params: { id: sale.id } })}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 12,
          borderBottomWidth: last ? 0 : 1,
          borderBottomColor: c.line,
        }}
      >
        {sale.logo ? (
          <Image
            source={{ uri: sale.logo }}
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.page }}
          />
        ) : (
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.page }} />
        )}
        <View style={{ flex: 1 }}>
          <T style={{ color: c.ink, fontFamily: f.semi }}>{sale.symbol}</T>
          <T kind="small">
            {day(sale.t)}, sold for {money(sale.proceeds, currency)}
          </T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T kind="num" style={{ color: sale.gain == null || loss ? c.muted : c.ink }}>
            {sale.gain == null ? 'cost unknown' : money(sale.gain, currency, { sign: true })}
          </T>
          {!zeroTax && sale.setAside >= minUnit(currency) ? (
            <T kind="small" style={{ color: c.clay }}>
              tax {money(sale.setAside, currency)}
            </T>
          ) : loss ? (
            <T kind="small">loss</T>
          ) : null}
        </View>
      </View>
    </Pressable>
  )
}

// last tax year's tax, shown until its due date so it doesn't vanish when the new year starts
function PreviousYear({
  previous,
  paid,
  currency,
  fx,
  canLock,
}: {
  previous: { yearLabel: string; setAside: number; due: { label: string; at: number } }
  paid: number
  currency: Currency
  fx: number
  canLock: boolean
}) {
  const left = Math.max(0, previous.setAside - paid)
  if (left < minUnit(currency)) return null
  return (
    <Card style={{ borderWidth: 2, borderColor: c.clay }}>
      <T kind="label">Last tax year, {previous.yearLabel}</T>
      <T kind="h1">{money(left, currency)}</T>
      <T>Still to pay for {previous.yearLabel}.</T>
      <Row label={previous.due.label} value={dateOnly(previous.due.at)} last />
      {canLock ? (
        <Button
          kind="clay"
          label={`Lock ${money(left, currency)} until then`}
          onPress={() =>
            router.push({
              pathname: '/jar/new',
              params: {
                kind: 'tax',
                amount: String(left / fx),
                name: `Tax ${previous.yearLabel}`,
                unlock: String(previous.due.at),
                unlockLabel: previous.due.label,
              },
            })
          }
        />
      ) : null}
      <Link
        label="Paid it already? Record it"
        onPress={() => router.push({ pathname: '/paid', params: { year: previous.yearLabel } })}
      />
    </Card>
  )
}
