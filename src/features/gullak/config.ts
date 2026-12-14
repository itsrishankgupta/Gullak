import { address } from '@solana/kit'

export const PROXY_URL = process.env.EXPO_PUBLIC_PROXY_URL ?? 'http://localhost:8787'

// usdc on mainnet. on devnet we use our own test usdc (6 decimals) handed out by the proxy's faucet
export const USDC = {
  mainnet: address('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'),
  devnet: address(process.env.EXPO_PUBLIC_DEVNET_USDC ?? 'BPCpkG6NEb5gBoLM4Lh8GGoXLBo5P43TVEpBFEgEX7eJ'),
}

export const explorer = (sig: string, devnet: boolean) =>
  `https://solscan.io/tx/${sig}${devnet ? '?cluster=devnet' : ''}`
export const explorerAccount = (a: string, devnet: boolean) =>
  `https://solscan.io/account/${a}${devnet ? '?cluster=devnet' : ''}`
