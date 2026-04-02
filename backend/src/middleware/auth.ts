import type { MiddlewareHandler } from 'hono'
import { verifyToken } from '../lib/jwt'
import { errors } from '../lib/response'
import type { AppVariables } from '../lib/types'

export const authMiddleware: MiddlewareHandler<{ Variables: AppVariables }> = async (c, next) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return errors.unauthorized(c, 'Missing Authorization header')
  }

  const token = authHeader.slice(7)
  try {
    const payload = await verifyToken(token)
    c.set('user', payload)
    await next()
  } catch {
    return errors.unauthorized(c, 'Invalid or expired token')
  }
}

export const requireRole =
  (...roles: string[]): MiddlewareHandler<{ Variables: AppVariables }> =>
  async (c, next) => {
    const user = c.get('user')
    if (!user || !roles.includes(user.role)) {
      return errors.forbidden(c)
    }
    await next()
  }
