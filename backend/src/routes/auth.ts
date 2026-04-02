import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { hashPassword, verifyPassword } from '../lib/hash'
import { signToken, JWT_EXPIRES_IN } from '../lib/jwt'
import { created, ok, errors } from '../lib/response'
import { authMiddleware } from '../middleware/auth'
import type { AppVariables } from '../lib/types'

const auth = new Hono<{ Variables: AppVariables }>()

// ── Register ─────────────────────────────────────────────────
auth.post(
  '/register',
  zValidator(
    'json',
    z.object({
      name:     z.string().min(2).max(100),
      email:    z.string().email(),
      password: z.string().min(8),
    }),
  ),
  async (c) => {
    const { name, email, password } = c.req.valid('json')

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      return errors.conflict(c, 'Email is already registered', 'EMAIL_ALREADY_EXISTS')
    }

    const hashed = await hashPassword(password)
    const user   = await prisma.user.create({
      data:   { name, email, password: hashed },
      select: { id: true, name: true, email: true, createdAt: true },
    })

    return created(c, user)
  },
)

// ── Login ─────────────────────────────────────────────────────
auth.post(
  '/login',
  zValidator(
    'json',
    z.object({
      email:    z.string().email(),
      password: z.string().min(1),
    }),
  ),
  async (c) => {
    const { email, password } = c.req.valid('json')

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) return errors.unauthorized(c, 'Invalid credentials')

    const valid = await verifyPassword(password, user.password)
    if (!valid) return errors.unauthorized(c, 'Invalid credentials')

    const token = await signToken({ sub: user.id, email: user.email, role: user.role })

    return ok(c, {
      token,
      expiresIn: JWT_EXPIRES_IN,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    })
  },
)

// ── Get Me ────────────────────────────────────────────────────
auth.get('/me', authMiddleware, async (c) => {
  const { sub } = c.get('user')

  const user = await prisma.user.findUnique({
    where:  { id: sub },
    select: { id: true, name: true, email: true, role: true, bio: true, avatarUrl: true, createdAt: true },
  })

  if (!user) return errors.notFound(c, 'User not found')
  return ok(c, user)
})

export default auth
