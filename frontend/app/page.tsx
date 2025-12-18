'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useAccount,
  useConnect,
  useDisconnect,
  useChainId,
  useSwitchChain,
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
  useBlockNumber,
  usePublicClient,
} from 'wagmi'
import { injected } from 'wagmi/connectors'
import { sepolia, arbitrumSepolia } from 'wagmi/chains'
import {
  erc20Abi,
  parseUnits,
  formatUnits,
  padHex,
  BaseError,
  UserRejectedRequestError,
  toHex,
  isHex,
} from 'viem'
import { Options } from '@layerzerolabs/lz-v2-utilities'
import { Toaster, toast } from 'sonner'

// --- Constants (testnet addresses) ---
const STARGATE_POOL_USDC = {
  [sepolia.id]: '0x4985b8fcEA3659FD801a5b857dA1D00e985863F0',
  [arbitrumSepolia.id]: '0x543BdA7c6cA4384FE90B1F5929bb851F52888983',
} as const

// ✅ Mock USDC faucet token you provided
const FAUCET_TOKEN = '0x2F6F07CDcf3588944Bf4C42aC74ff24bF56e7590' as const

// Minimal ABI for mint(to, qty)
const faucetAbi = [
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_to', type: 'address' },
      { name: '_qty', type: 'uint256' },
    ],
    outputs: [],
  },
] as const

const ARB_SEPOLIA_EID = 40231n
const ZERO_ADDR = '0x0000000000000000000000000000000000000000' as const

// Explorers (trust signals)
const SEPOLIA_TX = 'https://sepolia.etherscan.io/tx/'
const ARBSEPOLIA_TX = 'https://sepolia.arbiscan.io/tx/'

// --- Stargate Pool ABI subset (add token()) ---
const stargatePoolAbi = [
  {
    type: 'function',
    name: 'token',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
] as const

// --- Stargate V2 ABI subset ---
const stargateAbi = [
  {
    type: 'function',
    name: 'quoteOFT',
    stateMutability: 'view',
    inputs: [
      {
        name: 'param',
        type: 'tuple',
        components: [
          { name: 'dstEid', type: 'uint32' },
          { name: 'to', type: 'bytes32' },
          { name: 'amountLD', type: 'uint256' },
          { name: 'minAmountLD', type: 'uint256' },
          { name: 'extraOptions', type: 'bytes' },
          { name: 'composeMsg', type: 'bytes' },
          { name: 'oftCmd', type: 'bytes' },
        ],
      },
    ],
    outputs: [
      {
        name: 'limit',
        type: 'tuple',
        components: [
          { name: 'minAmountLD', type: 'uint256' },
          { name: 'maxAmountLD', type: 'uint256' },
        ],
      },
      {
        name: 'fees',
        type: 'tuple[]',
        components: [
          { name: 'feeAmountLD', type: 'int256' },
          { name: 'description', type: 'string' },
        ],
      },
      {
        name: 'receipt',
        type: 'tuple',
        components: [
          { name: 'amountSentLD', type: 'uint256' },
          { name: 'amountReceivedLD', type: 'uint256' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'quoteSend',
    stateMutability: 'view',
    inputs: [
      {
        name: 'param',
        type: 'tuple',
        components: [
          { name: 'dstEid', type: 'uint32' },
          { name: 'to', type: 'bytes32' },
          { name: 'amountLD', type: 'uint256' },
          { name: 'minAmountLD', type: 'uint256' },
          { name: 'extraOptions', type: 'bytes' },
          { name: 'composeMsg', type: 'bytes' },
          { name: 'oftCmd', type: 'bytes' },
        ],
      },
      { name: 'payInLzToken', type: 'bool' },
    ],
    outputs: [
      {
        name: 'fee',
        type: 'tuple',
        components: [
          { name: 'nativeFee', type: 'uint256' },
          { name: 'lzTokenFee', type: 'uint256' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'sendToken',
    stateMutability: 'payable',
    inputs: [
      {
        name: '_sendParam',
        type: 'tuple',
        components: [
          { name: 'dstEid', type: 'uint32' },
          { name: 'to', type: 'bytes32' },
          { name: 'amountLD', type: 'uint256' },
          { name: 'minAmountLD', type: 'uint256' },
          { name: 'extraOptions', type: 'bytes' },
          { name: 'composeMsg', type: 'bytes' },
          { name: 'oftCmd', type: 'bytes' },
        ],
      },
      {
        name: '_fee',
        type: 'tuple',
        components: [
          { name: 'nativeFee', type: 'uint256' },
          { name: 'lzTokenFee', type: 'uint256' },
        ],
      },
      { name: '_refundAddress', type: 'address' },
    ],
    outputs: [
      { name: 'msgReceipt', type: 'tuple', components: [] },
      { name: 'oftReceipt', type: 'tuple', components: [] },
      { name: 'ticket', type: 'tuple', components: [] },
    ],
  },
] as const

// ✅ Official LayerZero options builder → ALWAYS return 0x... hex
function buildExtraOptions(lzReceiveGas: bigint, lzReceiveValue: bigint = 0n) {
  const raw = Options.newOptions()
    .addExecutorLzReceiveOption(Number(lzReceiveGas), Number(lzReceiveValue))
    .toBytes()

  if (typeof raw === 'string') return isHex(raw) ? raw : (`0x${raw}` as `0x${string}`)
  return toHex(raw)
}

function friendlyTxError(err: unknown): string {
  if (err instanceof UserRejectedRequestError) return 'Transaction cancelled in wallet.'

  if (err instanceof BaseError) {
    const rejected = err.walk((e) => e instanceof UserRejectedRequestError)
    if (rejected) return 'Transaction cancelled in wallet.'
    return err.shortMessage ?? err.message
  }

  if (typeof err === 'object' && err && 'message' in err) {
    const msg = String((err as any).message ?? '')
    const lower = msg.toLowerCase()
    if (lower.includes('user denied') || lower.includes('user rejected')) {
      return 'Transaction cancelled in wallet.'
    }
    return msg || 'Transaction failed.'
  }

  return 'Transaction failed.'
}

type Action = 'approve' | 'bridge' | null

type BridgeTx = {
  id: string
  amount: string
  account: string
  txHash: string
  timestamp: string
}

export default function Page() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const { address, isConnected } = useAccount()
  const chainId = useChainId()
  const { connect, status: connectStatus, error: connectError } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChain, isPending: isSwitching, error: switchError } = useSwitchChain()

  const publicClient = usePublicClient({ chainId: sepolia.id })

  const onConnect = () => connect({ connector: injected() })

  const [amount, setAmount] = useState('')
  const [uiMsg, setUiMsg] = useState<string | null>(null)
  const [activeAction, setActiveAction] = useState<Action>(null)
  const [lastGasEstimate, setLastGasEstimate] = useState<bigint | null>(null)
  const [lastSimError, setLastSimError] = useState<string | null>(null)

  const [txs, setTxs] = useState<BridgeTx[]>([])
  const [txsLoading, setTxsLoading] = useState(false)
  const [txsError, setTxsError] = useState<string | null>(null)

  const [pendingBridgeHash, setPendingBridgeHash] = useState<`0x${string}` | null>(null)
  const [pendingApproveHash, setPendingApproveHash] = useState<`0x${string}` | null>(null)

  // ✅ Faucet state
  const [mintAmount, setMintAmount] = useState('10')
  const [pendingMintHash, setPendingMintHash] = useState<`0x${string}` | null>(null)

  const approveToastIdRef = useRef<string | number | null>(null)
  const bridgeToastIdRef = useRef<string | number | null>(null)
  const mintToastIdRef = useRef<string | number | null>(null)

  // =========================
  // ✅ "Finance-grade" styles
  // =========================
  const styles = {
    page: {
      minHeight: '100vh',
      background: '#F7F9FC',
      color: '#0B1220',
      fontFamily:
        'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji", "Segoe UI Emoji"',
    } as const,
    container: {
      maxWidth: 980,
      margin: '0 auto',
      padding: '32px 20px 80px',
    } as const,
    header: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 16,
      marginBottom: 20,
    } as const,
    titleWrap: { display: 'grid', gap: 6 } as const,
    h1: { fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: '-0.02em' } as const,
    sub: { margin: 0, fontSize: 14, color: '#5B6475' } as const,
    pill: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      padding: '6px 10px',
      borderRadius: 999,
      background: '#FFFFFF',
      border: '1px solid #E4E8F0',
      fontSize: 12,
      color: '#344054',
      whiteSpace: 'nowrap',
    } as const,
    card: {
      background: '#FFFFFF',
      border: '1px solid #E4E8F0',
      borderRadius: 14,
      padding: 16,
      minWidth: 0, // ✅ allow grid/flex children to shrink without overflow
      boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04)',
    } as const,
    cardTitle: { fontSize: 14, fontWeight: 600, margin: 0, color: '#111827' } as const,
    grid2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 } as const,
    row: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } as const,
    label: { fontSize: 12, color: '#667085', marginBottom: 6 } as const,
    input: {
      width: '100%',
      boxSizing: 'border-box', // ✅ prevent 100% + padding/border overflow
      padding: '10px 12px',
      borderRadius: 10,
      border: '1px solid #D0D5DD',
      outline: 'none',
      fontSize: 14,
    } as const,
    btn: {
      padding: '10px 14px',
      borderRadius: 10,
      border: '1px solid #1E3A8A',
      background: '#1E3A8A',
      color: '#FFFFFF',
      fontWeight: 600,
      cursor: 'pointer',
    } as const,
    btnSecondary: {
      padding: '10px 14px',
      borderRadius: 10,
      border: '1px solid #D0D5DD',
      background: '#FFFFFF',
      color: '#111827',
      fontWeight: 600,
      cursor: 'pointer',
    } as const,
    btnDisabled: {
      opacity: 0.55,
      cursor: 'not-allowed',
    } as const,
    hint: { fontSize: 12, color: '#667085', marginTop: 6 } as const,
    divider: { height: 1, background: '#E4E8F0', margin: '16px 0' } as const,
    alert: {
      borderRadius: 12,
      padding: 12,
      border: '1px solid #FECACA',
      background: '#FEF2F2',
      color: '#7F1D1D',
      fontSize: 13,
    } as const,
    success: {
      borderRadius: 12,
      padding: 12,
      border: '1px solid #BBF7D0',
      background: '#F0FDF4',
      color: '#14532D',
      fontSize: 13,
    } as const,
    table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 13 } as const,
    th: { textAlign: 'left' as const, padding: '10px 8px', color: '#667085', fontWeight: 600 } as const,
    td: { padding: '10px 8px', borderTop: '1px solid #EEF2F6', color: '#111827' } as const,
    mono: {
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    } as const,
    link: { color: '#1E3A8A', textDecoration: 'underline' } as const,
  }

  async function fetchTxs(account?: string) {
    setTxsLoading(true)
    setTxsError(null)

    try {
      const backend = process.env.NEXT_PUBLIC_BACKEND_URL
      if (!backend) throw new Error('NEXT_PUBLIC_BACKEND_URL is not set')

      const url = new URL(`${backend}/bridge-transactions`)
      if (account) url.searchParams.set('account', account)

      const res = await fetch(url.toString())
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const data = (await res.json()) as BridgeTx[]
      setTxs(data)
    } catch (e: any) {
      setTxsError(e?.message ?? 'Failed to load transactions')
    } finally {
      setTxsLoading(false)
    }
  }

  // ✅ Only run after mount (prevents odd hydration-edge behavior), and never changes hook count
  useEffect(() => {
    if (!mounted) return
    if (address) fetchTxs(address)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, address])

  const chainLabel =
    chainId === sepolia.id
      ? 'Sepolia'
      : chainId === 1
        ? 'Ethereum Mainnet'
        : chainId === arbitrumSepolia.id
          ? 'Arbitrum Sepolia'
          : 'Unknown'

  const needsSepolia = isConnected && chainId !== sepolia.id

  useBlockNumber({
    chainId: sepolia.id,
    query: { enabled: mounted },
  })

  const poolOnSepolia = STARGATE_POOL_USDC[sepolia.id] as `0x${string}` | undefined

  const { data: poolToken } = useReadContract({
    abi: stargatePoolAbi,
    address: (poolOnSepolia ?? ZERO_ADDR) as `0x${string}`,
    functionName: 'token',
    query: { enabled: Boolean(mounted && isConnected && poolOnSepolia) },
  })

  const tokenAddress = (poolToken ?? ZERO_ADDR) as `0x${string}`

  const { data: tokenDecimals } = useReadContract({
    abi: erc20Abi,
    address: tokenAddress,
    functionName: 'decimals',
    query: { enabled: Boolean(mounted && poolToken) },
  })

  const decimals = Number(tokenDecimals ?? 6)

  const { data: tokenSymbol } = useReadContract({
  abi: erc20Abi,
  address: tokenAddress,
  functionName: 'symbol',
  query: { enabled: Boolean(mounted && poolToken) },
  })

  const symbol = (tokenSymbol ?? 'USDC') as string

  const canReadTokenBalance = Boolean(mounted && isConnected && address && poolToken)
  const { data: tokenBal, refetch: refetchTokenBal } = useReadContract({
    abi: erc20Abi,
    address: tokenAddress,
    functionName: 'balanceOf',
    args: [(address ?? ZERO_ADDR) as `0x${string}`],
    query: { enabled: canReadTokenBalance },
  })

  const canReadAllowance = Boolean(mounted && isConnected && address && poolToken && poolOnSepolia)
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    abi: erc20Abi,
    address: tokenAddress,
    functionName: 'allowance',
    args: [
      (address ?? ZERO_ADDR) as `0x${string}`,
      (poolOnSepolia ?? ZERO_ADDR) as `0x${string}`,
    ],
    query: { enabled: canReadAllowance },
  })

  const parsedAmount = useMemo(() => {
    try {
      if (!amount) return null
      if (!/^\d*\.?\d*$/.test(amount)) return null
      const v = parseUnits(amount || '0', decimals)
      return v > 0n ? v : null
    } catch {
      return null
    }
  }, [amount, decimals])

  const balanceRaw = (tokenBal ?? 0n) as bigint
  const amountLeqBalance = parsedAmount != null && parsedAmount <= balanceRaw

  const hasEnoughAllowance =
    chainId === sepolia.id && parsedAmount != null && (allowance ?? 0n) >= parsedAmount

  const toBytes32 = useMemo(() => {
    if (!address) return null
    return padHex(address, { size: 32 })
  }, [address])

  const extraOptions = useMemo(() => buildExtraOptions(300_000n, 0n), [])

  const quoteParam = useMemo(() => {
    if (!parsedAmount || !toBytes32) return null
    return {
      dstEid: Number(ARB_SEPOLIA_EID),
      to: toBytes32,
      amountLD: parsedAmount,
      minAmountLD: 0n,
      extraOptions,
      composeMsg: '0x',
      oftCmd: '0x',
    } as const
  }, [parsedAmount, toBytes32, extraOptions])

  const canQuoteOft = Boolean(mounted && chainId === sepolia.id && poolOnSepolia && quoteParam && isConnected)

  const { data: oftQuote } = useReadContract({
    abi: stargateAbi,
    address: (poolOnSepolia ?? ZERO_ADDR) as `0x${string}`,
    functionName: 'quoteOFT',
    args: [quoteParam as any],
    query: { enabled: canQuoteOft },
  })

  const minAmountLD = useMemo(() => {
    if (!oftQuote) return null
    const receipt = Array.isArray(oftQuote) ? (oftQuote as any)[2] : (oftQuote as any).receipt
    return receipt?.amountReceivedLD ?? null
  }, [oftQuote])

  const sendParam = useMemo(() => {
    if (!quoteParam || minAmountLD == null) return null
    return { ...quoteParam, minAmountLD: minAmountLD as bigint } as const
  }, [quoteParam, minAmountLD])

  const canQuoteFee = Boolean(mounted && chainId === sepolia.id && poolOnSepolia && sendParam && isConnected)

  const {
    data: feeQuote,
    error: feeQuoteError,
    isFetching: feeQuoteFetching,
    isLoading: feeQuoteLoading,
  } = useReadContract({
    abi: stargateAbi,
    address: (poolOnSepolia ?? ZERO_ADDR) as `0x${string}`,
    functionName: 'quoteSend',
    args: [sendParam as any, false],
    query: { enabled: canQuoteFee },
  })

  const feeQuoteBusy = canQuoteFee && (feeQuoteLoading || feeQuoteFetching) && !feeQuote
  const nativeFee = feeQuote?.nativeFee ?? 0n

  const { writeContractAsync, data: txHash, isPending: isWriting, error: writeError } = useWriteContract()

  const receiptHash = pendingBridgeHash ?? txHash

  const { data: receipt, isLoading: isWaiting } = useWaitForTransactionReceipt({
    hash: receiptHash,
    query: { enabled: Boolean(receiptHash) },
  })

  const { data: approveReceipt } = useWaitForTransactionReceipt({
    hash: pendingApproveHash ?? undefined,
    query: { enabled: Boolean(pendingApproveHash) },
  })

  // ✅ Faucet receipt watcher
  const { data: mintReceipt } = useWaitForTransactionReceipt({
    hash: pendingMintHash ?? undefined,
    query: { enabled: Boolean(pendingMintHash) },
  })

  useEffect(() => {
    if (!mintReceipt || !pendingMintHash) return
    if (mintReceipt.transactionHash !== pendingMintHash) return

    if (mintReceipt.status === 'success') {
      toast.success('Mint confirmed ✅', { id: mintToastIdRef.current ?? undefined })
      refetchTokenBal()
      setPendingMintHash(null)
      mintToastIdRef.current = null
      return
    }

    if (mintReceipt.status === 'reverted') {
      toast.error('Mint reverted ❌', { id: mintToastIdRef.current ?? undefined })
      setPendingMintHash(null)
      mintToastIdRef.current = null
    }
  }, [mintReceipt, pendingMintHash, refetchTokenBal])

  const bridgeInFlight = Boolean(pendingBridgeHash) && !receipt
  const bridgeSucceeded =
    Boolean(pendingBridgeHash) &&
    receipt?.status === 'success' &&
    receipt.transactionHash === pendingBridgeHash
  const bridgeFailed =
    Boolean(pendingBridgeHash) &&
    receipt?.status === 'reverted' &&
    receipt.transactionHash === pendingBridgeHash

  const bridgeStatusLabel = bridgeInFlight
    ? 'Bridging… (pending)'
    : bridgeSucceeded
      ? 'Bridge complete ✅'
      : bridgeFailed
        ? 'Bridge failed ❌'
        : 'Bridge'

  useEffect(() => {
    if (!writeError) return
    setActiveAction(null)
  }, [writeError])

  useEffect(() => {
    if (!receipt) return
    if (activeAction === 'approve') refetchAllowance()
    setActiveAction(null)
  }, [receipt, activeAction, refetchAllowance])

  useEffect(() => {
    if (!approveReceipt || !pendingApproveHash) return
    if (approveReceipt.transactionHash !== pendingApproveHash) return

    if (approveReceipt.status === 'success') {
      toast.success('Approval confirmed ✅', { id: approveToastIdRef.current ?? undefined })
      refetchAllowance()
      setPendingApproveHash(null)
      approveToastIdRef.current = null
      setActiveAction(null)
      return
    }

    if (approveReceipt.status === 'reverted') {
      toast.error('Approval reverted ❌', { id: approveToastIdRef.current ?? undefined })
      setPendingApproveHash(null)
      approveToastIdRef.current = null
      setActiveAction(null)
    }
  }, [approveReceipt, pendingApproveHash, refetchAllowance])

  useEffect(() => {
    if (!receipt || !pendingBridgeHash) return
    if (receipt.transactionHash !== pendingBridgeHash) return

    if (receipt.status === 'success') {
      toast.success('Bridge complete ✅', { id: bridgeToastIdRef.current ?? undefined })
      bridgeToastIdRef.current = null
    } else if (receipt.status === 'reverted') {
      toast.error('Bridge reverted ❌', { id: bridgeToastIdRef.current ?? undefined })
      bridgeToastIdRef.current = null
    }
  }, [receipt, pendingBridgeHash])

  useEffect(() => {
    if (!receipt || receipt.status !== 'success' || !address) return
    if (!pendingBridgeHash) return
    if (receipt.transactionHash !== pendingBridgeHash) return

    const backend = process.env.NEXT_PUBLIC_BACKEND_URL
    if (!backend) return

    fetch(`${backend}/bridge-transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount,
        account: address,
        txHash: receipt.transactionHash,
        timestamp: new Date().toISOString(),
      }),
    })
      .then(() => fetchTxs(address))
      .catch(() => {
        toast.warning('Bridge succeeded, but logging failed', {
          description: 'Could not save this transaction to the backend. Try Refresh.',
        })
      })
      .finally(() => {
        if (receipt.status === 'success' || receipt.status === 'reverted') {
          setPendingBridgeHash(null)
        }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt, address, pendingBridgeHash])

  useEffect(() => {
    if (!pendingBridgeHash || !receipt) return
    if (receipt.transactionHash !== pendingBridgeHash) return

    if (receipt.status === 'reverted') {
      setUiMsg('Bridge transaction reverted.')
      setPendingBridgeHash(null)
    }
  }, [receipt, pendingBridgeHash])

  const mint = async () => {
    setUiMsg(null)

    if (!address) return
    if (chainId !== sepolia.id) return setUiMsg('Switch to Sepolia to mint.')
    if (!mintAmount || !/^\d*\.?\d*$/.test(mintAmount)) return setUiMsg('Enter a valid mint amount.')

    let qty: bigint
    try {
      qty = parseUnits(mintAmount, decimals)
      if (qty <= 0n) return setUiMsg('Mint amount must be > 0.')
    } catch {
      return setUiMsg('Invalid mint amount.')
    }

    try {
      mintToastIdRef.current = toast.loading('Mint submitted…')

      const h = await writeContractAsync({
        abi: faucetAbi,
        address: FAUCET_TOKEN,
        functionName: 'mint',
        args: [address, qty],
      })

      setPendingMintHash(h as `0x${string}`)

      toast.message('Mint tx sent', {
        id: mintToastIdRef.current ?? undefined,
        description: `Hash: ${String(h).slice(0, 10)}…${String(h).slice(-8)}`,
      })
    } catch (e: unknown) {
      const msg = friendlyTxError(e)
      if (mintToastIdRef.current) toast.error(msg, { id: mintToastIdRef.current })
      else toast.error(msg)
      setUiMsg(msg)
    }
  }

  const approve = async () => {
    setUiMsg(null)
    setLastSimError(null)

    if (!address) return
    if (chainId !== sepolia.id) return setUiMsg('Switch to Sepolia before approving.')
    if (!parsedAmount || !poolOnSepolia || !poolToken) return setUiMsg('Enter a valid amount first.')
    if (!amountLeqBalance) return setUiMsg('Amount exceeds your token balance.')

    try {
      setActiveAction('approve')
      approveToastIdRef.current = toast.loading('Approval submitted…')

      const h = await writeContractAsync({
        abi: erc20Abi,
        address: tokenAddress,
        functionName: 'approve',
        args: [poolOnSepolia, parsedAmount],
      })

      setPendingApproveHash(h as `0x${string}`)

      toast.message('Approval submitted', {
        id: approveToastIdRef.current ?? undefined,
        description: h
          ? `Hash: ${String(h).slice(0, 10)}…${String(h).slice(-8)} (waiting for confirmation…)`
          : undefined,
      })
    } catch (e: unknown) {
      setActiveAction(null)
      const msg = friendlyTxError(e)
      if (approveToastIdRef.current) toast.error(msg, { id: approveToastIdRef.current })
      else toast.error(msg)
      setUiMsg(msg)
    }
  }

  const bridge = async () => {
    setUiMsg(null)
    setLastGasEstimate(null)
    setLastSimError(null)

    if (!address) return
    if (chainId !== sepolia.id) return setUiMsg('You must be on Sepolia to bridge.')
    if (!parsedAmount || !poolOnSepolia || !toBytes32 || !sendParam) {
      return setUiMsg('Missing amount/address/pool config/quotes.')
    }
    if (!poolToken) return setUiMsg('Pool token unavailable (pool.token()).')
    if (!amountLeqBalance) return setUiMsg('Amount exceeds your token balance.')
    if (!hasEnoughAllowance) return setUiMsg('Approve token first.')
    if (!feeQuote || nativeFee === 0n) {
      return setUiMsg('Fee quote failed. Check feeQuoteError.')
    }
    if (!publicClient) return setUiMsg('Public client unavailable.')

    try {
      setActiveAction('bridge')
      bridgeToastIdRef.current = toast.loading('Preparing bridge…')

      const sim = await publicClient.simulateContract({
        abi: stargateAbi,
        address: poolOnSepolia,
        functionName: 'sendToken',
        args: [sendParam as any, { nativeFee, lzTokenFee: 0n } as any, address],
        value: nativeFee,
        account: address,
      })

      const gasEstimate = await publicClient.estimateContractGas(sim.request)
      setLastGasEstimate(gasEstimate)

      const GAS_CAP = 16_777_216n
      if (gasEstimate > GAS_CAP) {
        setActiveAction(null)
        const msg =
          `Gas estimate too high for Sepolia cap (${gasEstimate.toString()} > ${GAS_CAP.toString()}). ` +
          `Lower lzReceiveGas (try 200000 or 150000).`
        if (bridgeToastIdRef.current) toast.error(msg, { id: bridgeToastIdRef.current })
        else toast.error(msg)
        setUiMsg(msg)
        return
      }

      const buffered = (gasEstimate * 115n) / 100n
      const gas = buffered > GAS_CAP ? GAS_CAP : buffered

      if (bridgeToastIdRef.current) toast.loading('Bridge tx submitted…', { id: bridgeToastIdRef.current })

      const h = await writeContractAsync({
        ...sim.request,
        gas,
      })

      setPendingBridgeHash(h as `0x${string}`)

      toast.message('Bridge tx sent', {
        id: bridgeToastIdRef.current ?? undefined,
        description: `Hash: ${String(h).slice(0, 10)}…${String(h).slice(-8)}`,
      })
    } catch (e: unknown) {
      setActiveAction(null)

      if (e instanceof BaseError) setLastSimError(e.shortMessage ?? e.message)
      else if (typeof e === 'object' && e && 'message' in e) setLastSimError(String((e as any).message))
      else setLastSimError('sendToken reverted.')

      const msg = friendlyTxError(e)
      if (bridgeToastIdRef.current) toast.error(msg, { id: bridgeToastIdRef.current })
      else toast.error(msg)
      setUiMsg(msg)
    }
  }

  const prettyBal = Number(formatUnits(balanceRaw, decimals)).toLocaleString()

  // ✅ NEW: display the approved spending cap (allowance)
  const prettyAllowance = useMemo(() => {
    const a = (allowance ?? 0n) as bigint
    return Number(formatUnits(a, decimals)).toLocaleString()
  }, [allowance, decimals])

  const canInteract = mounted && isConnected && chainId === sepolia.id
  const canApprove = canInteract && parsedAmount != null && amountLeqBalance && !hasEnoughAllowance
  const canBridge =
    canInteract &&
    parsedAmount != null &&
    amountLeqBalance &&
    hasEnoughAllowance &&
    sendParam != null &&
    nativeFee > 0n &&
    balanceRaw > 0n

  const approveBusy =
    (activeAction === 'approve' && (isWriting || isWaiting)) || Boolean(pendingApproveHash)

  const bridgeBusy = Boolean(pendingBridgeHash) || (activeAction === 'bridge' && (isWriting || isWaiting))

  const disableApproveBtn = !canApprove || approveBusy || bridgeBusy
  const disableBridgeBtn = !canBridge || approveBusy || bridgeBusy

  const disableMintBtn = !mounted || !isConnected || chainId !== sepolia.id || Boolean(pendingMintHash)

  return (
    <main style={styles.page}>
      {mounted ? <Toaster position="top-right" richColors /> : null}

      <div style={styles.container}>
        <div style={styles.header}>
          <div style={styles.titleWrap}>
            <h1 style={styles.h1}>USDC Bridge</h1>
            <p style={styles.sub}>Sepolia → Arbitrum Sepolia • Powered by Stargate V2</p>
          </div>

          {mounted && isConnected && (
            <div style={styles.pill}>
              <span>Wallet</span>
              <span style={styles.mono}>
                {address?.slice(0, 6)}…{address?.slice(-4)}
              </span>
              <span style={{ color: '#98A2B3' }}>•</span>
              <span>{chainLabel}</span>
            </div>
          )}
        </div>

        {!mounted ? (
          <div style={{ marginTop: 24, color: '#667085' }}>Loading…</div>
        ) : (
          <>
            <div style={styles.card}>
              {!isConnected ? (
                <div style={styles.row}>
                  <button
                    onClick={onConnect}
                    disabled={connectStatus === 'pending'}
                    style={{
                      ...styles.btn,
                      ...(connectStatus === 'pending' ? styles.btnDisabled : {}),
                    }}
                  >
                    {connectStatus === 'pending' ? 'Connecting…' : 'Connect Wallet'}
                  </button>

                  {connectError && <div style={styles.alert}>{connectError.message}</div>}
                </div>
              ) : (
                <div style={styles.row}>
                  {needsSepolia && (
                    <button
                      onClick={() => switchChain({ chainId: sepolia.id })}
                      disabled={isSwitching}
                      style={{
                        ...styles.btnSecondary,
                        ...(isSwitching ? styles.btnDisabled : {}),
                      }}
                    >
                      {isSwitching ? 'Switching…' : 'Switch to Sepolia'}
                    </button>
                  )}

                  <button onClick={() => disconnect()} style={styles.btnSecondary}>
                    Disconnect
                  </button>

                  {switchError && <div style={styles.alert}>{switchError.message}</div>}
                </div>
              )}
            </div>

            <div style={{ height: 12 }} />

            {/* ✅ Faucet (mint) */}
            <div style={styles.card}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <p style={styles.cardTitle}>Faucet (Mock USDC)</p>
                  <div style={styles.hint}>
                    Mints test tokens via <span style={styles.mono}>mint(to, qty)</span> on{' '}
                    <span style={styles.mono}>
                      {FAUCET_TOKEN.slice(0, 10)}…{FAUCET_TOKEN.slice(-8)}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={styles.label}>Mint amount</div>
                    <input
                      value={mintAmount}
                      onChange={(e) => setMintAmount(e.target.value)}
                      placeholder="e.g. 10"
                      inputMode="decimal"
                      style={{ ...styles.input, width: 160 }}
                      disabled={!isConnected || chainId !== sepolia.id}
                    />
                  </div>

                  <button
                    onClick={mint}
                    disabled={disableMintBtn}
                    style={{
                      ...styles.btn,
                      ...(disableMintBtn ? styles.btnDisabled : {}),
                    }}
                  >
                    {pendingMintHash ? 'Minting…' : 'Mint USDC'}
                  </button>
                </div>
              </div>

              {pendingMintHash && (
                <div style={{ marginTop: 10, fontSize: 12, color: '#344054' }}>
                  Mint tx:{' '}
                  <a href={`${SEPOLIA_TX}${pendingMintHash}`} target="_blank" rel="noreferrer" style={styles.link}>
                    <span style={styles.mono}>
                      {pendingMintHash.slice(0, 10)}…{pendingMintHash.slice(-8)}
                    </span>
                  </a>
                </div>
              )}
            </div>

            <div style={{ height: 12 }} />

            <div style={styles.grid2}>
              <div style={styles.card}>
                <p style={styles.cardTitle}>Balance</p>
                <div style={{ marginTop: 10, fontSize: 22, fontWeight: 700 }}>{prettyBal}</div>
                <div style={styles.hint}>Stargate pool token (pool.token())</div>

                {balanceRaw === 0n && (
                  <div style={{ ...styles.alert, marginTop: 12 }}>
                    You currently have 0 of the Stargate pool token. Bridging won’t work until you mint/acquire it.
                  </div>
                )}
              </div>

              <div style={styles.card}>
                <p style={styles.cardTitle}>Bridge</p>

                <div style={{ marginTop: 12 }}>
                  <div style={styles.label}>Amount to bridge</div>
                  <input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g. 1"
                    inputMode="decimal"
                    style={styles.input}
                    disabled={!isConnected}
                  />
                  <div style={styles.hint}>Destination: Arbitrum Sepolia</div>
                </div>

                <div style={styles.divider} />

                <div style={styles.row}>
                  <button
                    onClick={approve}
                    disabled={disableApproveBtn}
                    style={{
                      ...styles.btnSecondary,
                      ...(disableApproveBtn ? styles.btnDisabled : {}),
                    }}
                  >
                    {approveBusy ? 'Approving…' : hasEnoughAllowance ? 'Approved' : 'Approve'}
                  </button>

                  <button
                    onClick={bridge}
                    disabled={disableBridgeBtn}
                    style={{
                      ...styles.btn,
                      ...(disableBridgeBtn ? styles.btnDisabled : {}),
                    }}
                  >
                    {bridgeStatusLabel}
                  </button>
                </div>

                {/* ✅ NEW: Approved spending cap display */}
                <div style={{ marginTop: 10, fontSize: 13, color: '#344054' }}>
                   Approved spending cap: <b>{chainId === sepolia.id ? `${prettyAllowance} ${symbol}` : '—'}</b>
                </div>

                {pendingBridgeHash && (
                  <div style={{ marginTop: 10, fontSize: 12, color: '#344054' }}>
                    Bridge tx:{' '}
                    <a
                      href={`${SEPOLIA_TX}${pendingBridgeHash}`}
                      target="_blank"
                      rel="noreferrer"
                      style={styles.link}
                    >
                      <span style={styles.mono}>
                        {pendingBridgeHash.slice(0, 10)}…{pendingBridgeHash.slice(-8)}
                      </span>
                    </a>{' '}
                    {bridgeInFlight ? '⏳ Pending' : bridgeSucceeded ? '✅ Success' : bridgeFailed ? '❌ Reverted' : ''}
                  </div>
                )}

                <div style={{ marginTop: 10, fontSize: 13, color: '#344054' }}>
                  Estimated fee:{' '}
                  <b>{feeQuoteBusy ? 'Quoting…' : nativeFee ? `${formatUnits(nativeFee, 18)} ETH` : '—'}</b>
                </div>

                {feeQuoteError && (
                  <div style={{ ...styles.alert, marginTop: 12 }}>
                    Fee quote error: {feeQuoteError.message}
                  </div>
                )}

                {uiMsg && <div style={{ ...styles.alert, marginTop: 12 }}>{uiMsg}</div>}
                {writeError && <div style={{ ...styles.alert, marginTop: 12 }}>{writeError.message}</div>}

                {receipt && (
                  <div style={{ marginTop: 12 }}>
                    <div style={receipt.status === 'success' ? styles.success : styles.alert}>
                      Status: <b>{receipt.status}</b>
                    </div>
                  </div>
                )}

                {lastSimError && (
                  <div style={{ ...styles.alert, marginTop: 12 }}>
                    Simulation: {lastSimError}
                  </div>
                )}

                {lastGasEstimate != null && (
                  <div style={{ marginTop: 10, fontSize: 12, color: '#667085' }}>
                    Gas estimate: <span style={styles.mono}>{lastGasEstimate.toString()}</span>
                  </div>
                )}

                {bridgeSucceeded && (
                  <div style={{ marginTop: 10, fontSize: 12, color: '#667085' }}>
                    Destination explorer:{' '}
                    <a href={ARBSEPOLIA_TX} target="_blank" rel="noreferrer" style={styles.link}>
                      Arbitrum Sepolia (Arbiscan)
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div style={{ height: 18 }} />

            <div style={styles.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>Recent Bridge Transactions</h2>
                <button
                  onClick={() => fetchTxs(address)}
                  disabled={txsLoading}
                  style={{ ...styles.btnSecondary, ...(txsLoading ? styles.btnDisabled : {}) }}
                >
                  Refresh
                </button>
              </div>

              {txsLoading && <p style={{ marginTop: 12, color: '#667085' }}>Loading…</p>}
              {txsError && <div style={{ ...styles.alert, marginTop: 12 }}>{txsError}</div>}

              {!txsLoading && !txsError && txs.length === 0 && (
                <p style={{ marginTop: 12, color: '#667085' }}>No bridge transactions yet.</p>
              )}

              {txs.length > 0 && (
                <div style={{ marginTop: 12, overflowX: 'auto' }}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Time</th>
                        <th style={styles.th}>Amount</th>
                        <th style={styles.th}>Account</th>
                        <th style={styles.th}>Tx Hash</th>
                      </tr>
                    </thead>
                    <tbody>
                      {txs.map((t) => (
                        <tr key={t.id}>
                          <td style={styles.td}>{new Date(t.timestamp).toLocaleString()}</td>
                          <td style={styles.td}>{t.amount}</td>
                          <td style={{ ...styles.td, ...styles.mono }}>
                            {t.account.slice(0, 6)}…{t.account.slice(-4)}
                          </td>
                          <td style={{ ...styles.td, ...styles.mono }}>
                            <a href={`${SEPOLIA_TX}${t.txHash}`} target="_blank" rel="noreferrer" style={styles.link}>
                              {t.txHash.slice(0, 10)}…{t.txHash.slice(-8)}
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
