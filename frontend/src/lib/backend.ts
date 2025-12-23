export type BridgeTx = {
  id?: string
  amount: string
  account: string
  txHash: string
  timestamp: string
}

export const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:3001'

export async function fetchBridgeTransactions(account?: string) {
  const url = new URL(`${BACKEND_URL}/bridge-transactions`)
  if (account) url.searchParams.set('account', account)

  const res = await fetch(url.toString(), { cache: 'no-store' })
  if (!res.ok) throw new Error(`Failed to fetch transactions: ${res.status}`)
  return (await res.json()) as BridgeTx[]
}

export async function createBridgeTransaction(tx: BridgeTx) {
  const res = await fetch(`${BACKEND_URL}/bridge-transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(tx),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Failed to create transaction: ${res.status} ${text}`)
  }
  return (await res.json()) as BridgeTx
}
