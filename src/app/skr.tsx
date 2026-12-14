import { View } from 'react-native'
import { amount, day, money } from '@/features/gullak/format'
import { useHomeView } from '@/features/gullak/model'
import { BackBar, Attribution, Card, Note, Row, Screen, T } from '@/features/gullak/ui/kit'
import { c } from '@/features/gullak/ui/theme'

const KIND = {
  'skr-airdrop': 'Season 1 airdrop',
  'skr-unstake': 'Unstaked',
  'skr-other': 'Received',
  other: 'Received',
}

export default function SkrScreen() {
  const { view } = useHomeView()
  const items = (view?.income ?? []).filter((x) => x.kind.startsWith('skr'))
  const cur = view?.currency ?? 'usd'
  const then = items.reduce((s, x) => s + (x.valueThen ?? 0), 0)
  const now = items.reduce((s, x) => s + (x.valueNow ?? 0), 0)

  return (
    <Screen>
      <BackBar />
      <T kind="h1">Your SKR</T>
      <T>
        SKR that came into this wallet, with its value on the day it landed and today. Many countries count an airdrop
        or a staking reward as income on the day you get it.
      </T>
      <Card>
        <Row label="Worth when it landed" value={money(then, cur)} />
        <Row label="Worth today" value={money(now, cur)} strong last />
      </Card>
      {items.map((x) => (
        <Card key={x.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T kind="h2">{KIND[x.kind]}</T>
            <T kind="num">{amount(x.amount)} SKR</T>
          </View>
          <Row label="Landed" value={day(x.t)} />
          <Row label="Worth then" value={money(x.valueThen, cur)} />
          <Row label="Worth today" value={money(x.valueNow, cur)} last={!x.note && x.setAside == null} />
          {x.setAside != null && x.setAside > 0 ? (
            <Row label="Set aside as income" value={money(x.setAside, cur)} last={!x.note} />
          ) : null}
          {x.note ? (
            <T kind="small" style={{ color: c.muted }}>
              {x.note}
            </T>
          ) : null}
        </Card>
      ))}
      {items.length === 0 ? <Note>No SKR came into this wallet in the history Gullak can read.</Note> : null}
      <Note>SKR prices from CoinGecko (coin id "seeker"). Estimate, not tax advice.</Note>
      <Attribution />
    </Screen>
  )
}
