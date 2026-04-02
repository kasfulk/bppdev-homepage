import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { ok, errors } from '../lib/response'
import { authMiddleware } from '../middleware/auth'
import type { AppVariables } from '../lib/types'

const users = new Hono<{ Variables: AppVariables }>()

// ── Get public user profile ───────────────────────────────────
users.get('/:id', async (c) => {
  const { id } = c.req.param()

  const user = await prisma.user.findUnique({
    where:  { id },
    select: {
      id:        true,
      name:      true,
      role:      true,
      bio:       true,
      avatarUrl: true,
      createdAt: true,
      _count:    { select: { posts: true, organizedEvents: true } },
    },
  })

  if (!user) return errors.notFound(c, 'User not found')

  const { _count, ...rest } = user
  return ok(c, {
    ...rest,
    joinedAt:   rest.createdAt,
    postCount:  _count.posts,
    eventCount: _count.organizedEvents,
  })
})

// ── Update current user profile ───────────────────────────────
users.patch(
  '/me',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      name:      z.string().min(2).max(100).optional(),
      bio:       z.string().max(500).optional(),
      avatarUrl: z.string().url().optional(),
    }),
  ),
  async (c) => {
    const { sub } = c.get('user')
    const body = c.req.valid('json')

    const updated = await prisma.user.update({
      where:  { id: sub },
      data:   body,
      select: { id: true, name: true, bio: true, avatarUrl: true },
    })

    return ok(c, updated)
  },
)

export default users
