import type { JwtPayload } from './jwt'

// Declares the typed variables available on Hono's context
export type AppVariables = {
  user: JwtPayload
}
