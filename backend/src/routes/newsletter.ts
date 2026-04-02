import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { ok, created, errors } from '../lib/response'

const newsletter = new Hono()

// ── Subscribe ─────────────────────────────────────────────────
newsletter.post(
  '/subscribe',
  zValidator('json', z.object({ email: z.string().email() })),
  async (c) => {
    const { email } = c.req.valid('json')

    const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } })

    if (existing?.isActive) {
      return errors.conflict(c, 'Email is already subscribed', 'ALREADY_SUBSCRIBED')
    }

    if (existing && !existing.isActive) {
      // Reactivate
      const updated = await prisma.newsletterSubscriber.update({
        where:  { email },
        data:   { isActive: true },
        select: { email: true, subscribedAt: true },
      })
      return created(c, updated)
    }

    const subscriber = await prisma.newsletterSubscriber.create({
      data:   { email },
      select: { email: true, subscribedAt: true },
    })

    return created(c, subscriber)
  },
)

// ── Unsubscribe ───────────────────────────────────────────────
newsletter.delete(
  '/unsubscribe',
  zValidator('json', z.object({ email: z.string().email() })),
  async (c) => {
    const { email } = c.req.valid('json')

    const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } })
    if (!existing || !existing.isActive) {
      return errors.notFound(c, 'Email not found or already unsubscribed')
    }

    await prisma.newsletterSubscriber.update({
      where: { email },
      data:  { isActive: false },
    })

    return ok(c, { message: 'Successfully unsubscribed.' })
  },
)

export default newsletter
