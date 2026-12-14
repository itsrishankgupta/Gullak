import type React from 'react'
import { Linking, View } from 'react-native'
import { countryOf } from '@/features/gullak/model'
import { useSettings } from '@/features/gullak/store'
import { BackBar, Attribution, Card, Link, Screen, T } from '@/features/gullak/ui/kit'
import { c } from '@/features/gullak/ui/theme'

export default function How() {
  const s = useSettings()
  const country = countryOf(s.country)
  const method =
    country.method === 'fifo'
      ? 'first in, first out: the coins you bought first are the ones you sold first'
      : 'the average cost of all the coins you bought'

  return (
    <Screen>
      <BackBar />
      <T kind="h1">How Gullak works out tax</T>
      <T>
        An estimate to help you put money aside, not tax advice. If your situation is not simple, ask an accountant.
      </T>

      <Card>
        <T kind="label">{country.code === 'other' ? 'Your own rate' : country.name}</T>
        <T style={{ color: c.ink }}>{country.rule}</T>
        {country.notes.map((n) => (
          <T key={n} kind="small">
            {n}
          </T>
        ))}
        {country.sources.length ? <T kind="label">Sources</T> : null}
        {country.sources.map((x) => (
          <Link key={x.url} label={x.title} onPress={() => Linking.openURL(x.url)} />
        ))}
      </Card>

      <Card>
        <T kind="h2">Where the numbers come from</T>
        <Item>
          Every swap in the wallet, from CoinGecko's wallet trades, with CoinGecko's price for both coins at the moment
          of the trade.
        </Item>
        <Item>
          Each amount is turned into {country.currency.toUpperCase()} at that day's rate, from CoinGecko's USDC price in{' '}
          {country.currency.toUpperCase()}.
        </Item>
        <Item>Cost uses {method}.</Item>
        <Item>
          If you bought a coin before the history Gullak can read, the cost comes from CoinGecko's average buy price for
          this wallet. If a coin came in with no buy at all, the cost is unknown and Gullak leaves that sale out rather
          than guess.
        </Item>
        <Item>USDC and USDT are treated as cash, so no gain is worked out on them.</Item>
        <Item>SKR airdrops are valued on the day they landed, from CoinGecko's SKR price history.</Item>
      </Card>

      <Card>
        <T kind="h2">What Gullak doesn't see</T>
        <Item>Trades on exchanges like Coinbase or CoinDCX. Only this Solana wallet.</Item>
        <Item>
          Plain SOL transfers between wallets, and swap fees. Leaving fees out makes the estimate a little higher, which
          is the safe side.
        </Item>
        <Item>Your other income, so where the rate depends on it, Gullak uses the band you picked.</Item>
      </Card>

      <Card>
        <T kind="h2">The jar</T>
        <Item>
          A jar is a Jupiter Lock escrow on Solana: an audited program (OtterSec and Sec3, Aug 2024) that holds USDC
          until the date you set. Gullak never holds your money.
        </Item>
        <Item>
          You are both the sender and the receiver. Only your wallet can take it back, and only you can break it early
          if you allowed that. We tested a stranger trying to break a jar: the program refuses.
        </Item>
        <T kind="small">Program LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn</T>
        <Link
          label="See it on Solscan ›"
          onPress={() => Linking.openURL('https://solscan.io/account/LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn')}
        />
      </Card>
      <Attribution />
    </Screen>
  )
}

function Item({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.clay, marginTop: 10 }} />
      <T style={{ flex: 1 }}>{children}</T>
    </View>
  )
}
