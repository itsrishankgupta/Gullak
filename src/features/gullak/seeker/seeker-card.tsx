import { useMutation } from '@tanstack/react-query'
import { View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { createMMKV } from 'react-native-mmkv'
import { useState } from 'react'
import { PROXY_URL } from '../config'
import { isCancel } from '../jar/actions'
import { Button, Card, Note, T } from '../ui/kit'
import { c } from '../ui/theme'
import { alert } from '../ui/notice'

const store = createMMKV({ id: 'gullak-seeker' })
type Result = { address: string; seeker: boolean; mints: string[]; skr: string | null; checkedAt?: number }

// sign in with solana, then our server checks the wallet for a seeker genesis token on mainnet
export function SeekerCard() {
  const { account, signIn } = useMobileWallet()
  const [saved, setSaved] = useState<Result | null>(() => {
    const raw = store.getString('result')
    return raw ? JSON.parse(raw) : null
  })
  const mine = saved && account && saved.address === account.address ? saved : null

  const check = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error('Connect a wallet first.')
      const issued = await fetch(`${PROXY_URL}/v1/seeker/nonce`, { method: 'POST' }).then((r) => r.json())
      if (issued.error) throw new Error(issued.error)
      const out = await signIn({ ...issued.payload, address: account.address })
      const res = await fetch(`${PROXY_URL}/v1/seeker/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          payload: issued.payload,
          token: issued.token,
          address: account.address,
          signature: Array.from(out.signature),
          signedMessage: Array.from(out.signedMessage),
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? `check failed (${res.status})`)
      return { ...body, checkedAt: Date.now() } as Result
    },
    onSuccess: (r) => {
      store.set('result', JSON.stringify(r))
      setSaved(r)
    },
    onError: (e) => !isCancel(e) && alert('Seeker check', (e as Error).message),
  })

  return (
    <Card>
      <T kind="h2">Seeker</T>
      {mine?.seeker ? (
        <View style={{ gap: 6 }}>
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: c.black,
              borderRadius: 999,
              paddingVertical: 6,
              paddingHorizontal: 12,
            }}
          >
            <T kind="label" style={{ color: c.white }}>
              Seeker owner{mine.skr ? `  ${mine.skr}` : ''}
            </T>
          </View>
          <T>
            Your wallet holds a Seeker Genesis Token. Your SKR airdrop and unstakes show on Home with their value on the
            day they landed.
          </T>
        </View>
      ) : mine ? (
        <T>No Seeker Genesis Token in this wallet. Everything in Gullak still works.</T>
      ) : (
        <T>Own a Seeker? Sign in with your wallet and Gullak checks for its Genesis Token. Signing costs nothing.</T>
      )}
      {mine?.checkedAt ? (
        <T kind="small">
          Checked{' '}
          {new Date(mine.checkedAt).toLocaleString('en-US', {
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </T>
      ) : null}
      {account ? (
        <Button
          kind="line"
          label={mine ? 'Check again' : 'Check my wallet'}
          busy={check.isPending}
          onPress={() => check.mutate()}
        />
      ) : (
        <Note>Connect a wallet to check.</Note>
      )}
    </Card>
  )
}
