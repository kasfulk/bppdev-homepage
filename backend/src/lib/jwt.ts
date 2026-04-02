import { sign, verify } from 'hono/jwt'

const JWT_SECRET    = process.env.JWT_SECRET ?? 'change-me-in-production'
const JWT_EXPIRES_IN = 86400 // 24h in seconds

export interface JwtPayload {
  sub:   string
  email: string
  role:  string
  iat?:  number
  exp?:  number
}

export async function signToken(payload: Omit<JwtPayload, 'iat' | 'exp'>): Promise<string> {
  return sign(
    {
      ...payload,
      exp: Math.floor(Date.now() / 1000) + JWT_EXPIRES_IN,
    },
    JWT_SECRET,
    'HS256',
  )
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  const decoded = await verify(token, JWT_SECRET, 'HS256')
  return decoded as unknown as JwtPayload
}

export { JWT_EXPIRES_IN }
