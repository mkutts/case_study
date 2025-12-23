import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createBridgeTransaction,
  fetchBridgeTransactions,
  type BridgeTx,
} from '@/lib/backend'

export function useBridgeTransactions(account?: string) {
  return useQuery({
    queryKey: ['bridge-transactions', account ?? 'all'],
    queryFn: () => fetchBridgeTransactions(account),
    enabled: Boolean(account), // only fetch when wallet connected
    refetchOnWindowFocus: false,
  })
}

export function useCreateBridgeTransaction(account?: string) {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (tx: BridgeTx) => createBridgeTransaction(tx),
    onSuccess: async () => {
      await qc.invalidateQueries({
        queryKey: ['bridge-transactions', account ?? 'all'],
      })
    },
  })
}
