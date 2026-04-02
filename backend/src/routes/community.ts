import { Hono } from 'hono'
import { prisma } from '../lib/prisma'
import { ok } from '../lib/response'

const community = new Hono()

// ── Community Stats ───────────────────────────────────────────
community.get('/stats', async (c) => {
  const [
    activeMembers,
    techArticles,
    annualEvents,
    upcomingEventsThisQuarter,
  ] = await prisma.$transaction([
    prisma.user.count(),
    prisma.post.count(),
    prisma.event.count(),
    prisma.event.count({
      where: {
        status:    'UPCOMING',
        eventDate: {
          gte: new Date(),
          lte: new Date(new Date().setMonth(new Date().getMonth() + 3)),
        },
      },
    }),
  ])

  return ok(c, { activeMembers, techArticles, annualEvents, upcomingEventsThisQuarter })
})

// ── Team Members ──────────────────────────────────────────────
community.get('/team', async (c) => {
  const team = await prisma.teamMember.findMany({
    where:   { isActive: true },
    select:  { id: true, name: true, role: true, bio: true, avatarUrl: true, order: true },
    orderBy: { order: 'asc' },
  })

  return ok(c, team)
})

export default community
