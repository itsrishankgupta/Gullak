import { router, useLocalSearchParams } from 'expo-router'
import { Linking, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { amount, day, money } from '@/features/gullak/format'
import { useHomeView } from '@/features/gullak/model'
import { setSettings } from '@/features/gullak/store'
import { GullakPot } from '@/features/gullak/ui/gullak-pot'
import { BackBar, Attribution, Button, Card, Note, Row, Screen, T } from '@/features/gullak/ui/kit'

const COST_SOURCE = {
  matched: 'Matched to your earlier buys',
  'avg-buy': 'From your average buy price (bought before the history Gullak can read)',
  unknown: 'No buy found. It came in some other way',
}

export default function SaleSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { view, query } = useHomeView()
  const { account, connect } = useMobileWallet()
  const sale = view?.sales.find((x) => x.id === id)
  if (!view || !sale) {
    return (
      <Screen>
        <T kind="h1">Sale</T>
        <T>{query.isLoading ? 'Loading...' : "Couldn't find this sale."}</T>
      </Screen>
    )
  }
  const cur = view.currency
  const fx = query.data?.fxNow ?? 1

  return (
    <Screen>
      <BackBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <GullakPot level={0.35} coin={sale.setAside > 0} size={72} />
        <View style={{ flex: 1 }}>
          <T kind="h1">
            {amount(sale.amount)} {sale.symbol}
          </T>
          <T kind="small">Sold {day(sale.t)}</T>
        </View>
      </View>

      <Card>
        <Row label="Sold for" value={money(sale.proceeds, cur)} />
        <Row
          label="It cost you"
          value={sale.cost == null ? 'unknown' : money(sale.cost, cur)}
          sub={COST_SOURCE[sale.costSource]}
        />
        <Row
          label={sale.gain != null && sale.gain < 0 ? 'Loss' : 'Gain'}
          value={sale.gain == null ? '-' : money(sale.gain, cur, { sign: true })}
          strong
        />
        {sale.held ? <Row label="Held" value={sale.held} /> : null}
        <Row label="Tax rate used" value={sale.rateLabel} />
        <Row label="Set aside for this sale" value={money(sale.setAside, cur)} strong last />
      </Card>

      {sale.setAside > 0 && !view.zeroTax ? (
        <Button
          kind="clay"
          label={`Put ${money(sale.setAside, cur)} in my Tax jar`}
          onPress={() =>
            account
              ? router.replace({
                  pathname: '/jar/new',
                  params: {
                    kind: 'tax',
                    amount: String(sale.setAside / fx),
                    name: `Tax on ${sale.symbol}`,
                    unlock: (sale.payBy ?? view.jarUnlock) ? String((sale.payBy ?? view.jarUnlock)!.at) : undefined,
                    unlockLabel: (sale.payBy ?? view.jarUnlock)?.label,
                  },
                })
              : connect()
                  .then(() => setSettings({ mode: 'wallet' }))
                  .catch(() => {})
          }
        />
      ) : null}
      <Button
        kind="line"
        label="See the trade on Solscan"
        onPress={() => Linking.openURL(`https://solscan.io/tx/${sale.tx}`)}
      />
      <Note>
        Prices are CoinGecko's at the moment of the trade, converted at that day's rate. Estimate, not tax advice.
      </Note>
      <Attribution />
    </Screen>
  )
}
