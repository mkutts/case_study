import Providers from './providers'
import { WagmiProvider } from 'wagmi'
import { wagmiConfig } from '@/wagmi'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
