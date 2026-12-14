import { useMemo } from 'react'
import { useWalletData } from './data/use-wallet-data'
import { useSettings } from './store'
import { buildView, currencyFor } from './view'

export { buildView, choiceOf, countryOf, currencyFor } from './view'

export function useHomeView() {
  const s = useSettings()
  const query = useWalletData(currencyFor(s.country))
  const view = useMemo(() => (query.data ? buildView(query.data, s) : null), [query.data, s])
  return { view, query }
}
