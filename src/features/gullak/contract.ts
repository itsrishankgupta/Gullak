// what the proxy sends and the app reads. keep both sides on these types

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY9dP3T1v6HJiRPt'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
// the account that holds staked SKR (owned by the SKR staking program)
export const SKR_STAKE_VAULT = '4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw'
// stablecoins are treated as cash: no gain or loss is worked out on them
export const STABLE_MINTS = [USDC_MINT, USDT_MINT]

export type Currency = 'usd' | 'inr' | 'jpy' | 'gbp' | 'eur' | 'cad' | 'aud' | 'krw' | 'hkd' | 'sgd' | 'aed'

// one swap. prices are coingecko's usd price per token at the moment of the trade
export type Trade = {
  t: number // unix seconds
  tx: string
  soldMint: string
  soldAmount: number
  soldUsd: number
  boughtMint: string
  boughtAmount: number
  boughtUsd: number
}

export type TokenInfo = { mint: string; symbol: string; name: string; logo: string | null }

export type Holding = {
  mint: string
  amount: number
  priceUsd: number | null
  valueUsd: number | null
  // from coingecko wallet pnl. null when the wallet never bought it (airdrop, transfer in)
  avgBuyUsd: number | null
}

export type ReceivedKind = 'skr-airdrop' | 'skr-unstake' | 'skr-other' | 'other'

export type Received = {
  t: number
  tx: string
  mint: string
  amount: number
  from: string
  kind: ReceivedKind
  // usd price per token when it landed. null if we couldn't find one
  usdAtReceipt: number | null
}

// usd -> chosen currency, one point per day (utc midnight), oldest first
export type FxPoint = { t: number; rate: number }

export type WalletData = {
  wallet: string
  at: string
  currency: Currency
  fxNow: number
  fx: FxPoint[]
  tokens: Record<string, TokenInfo>
  trades: Trade[] // oldest first
  tradesFrom: number // unix seconds, start of the history we read
  truncated: boolean // true when we stopped early (very busy wallet)
  holdings: Holding[]
  received: Received[]
  sample?: boolean
  source: 'Data by CoinGecko API'
}
