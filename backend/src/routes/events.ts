import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { ok, created, paginated, errors, error, getPagination } from '../lib/response'
import { authMiddleware } from '../middleware/auth'
import { slugify, uniqueSlug } from '../lib/slug'
import type { AppVariables } from '../lib/types'

const events = new Hono<{ Variables: AppVariables }>()

const eventSelect = {
  id:            true,
  slug:          true,
  title:         true,
  excerpt:       true,
  type:          true,
  status:        true,
  coverImageUrl: true,
  eventDate:     true,
  endDate:       true,
  location:      true,
  maxAttendees:  true,
  isFeatured:    true,
  category:      { select: { name: true, slug: true } },
  organizer:     { select: { id: true, name: true, avatarUrl: true } },
  _count:        { select: { attendees: true } },
} as const

function flattenEvent<T extends { _count: { attendees: number } }>(e: T) {
  const { _count, ...rest } = e
  return { ...rest, attendeeCount: _count.attendees }
}

// ── List Events ───────────────────────────────────────────────
events.get(
  '/',
  zValidator(
    'query',
    z.object({
      page:     z.string().optional(),
      limit:    z.string().optional(),
      type:     z.enum(['WORKSHOP', 'MEETUP', 'HACKATHON']).optional(),
      status:   z.enum(['UPCOMING', 'PAST', 'CANCELLED']).optional(),
      featured: z.string().optional(),
    }),
  ),
  async (c) => {
    const query = c.req.valid('query')
    const { page, limit, skip } = getPagination(query)

    const where = {
      ...(query.type              && { type:       query.type }),
      ...(query.status            && { status:     query.status }),
      ...(query.featured === 'true' && { isFeatured: true }),
    }

    const [total, items] = await prisma.$transaction([
      prisma.event.count({ where }),
      prisma.event.findMany({
        where,
        select:  eventSelect,
        orderBy: { eventDate: 'asc' },
        skip,
        take:    limit,
      }),
    ])

    return paginated(c, items.map(flattenEvent), { page, limit, total })
  },
)

// ── Get Event Detail ──────────────────────────────────────────
events.get('/:id', async (c) => {
  const { id } = c.req.param()

  const event = await prisma.event.findUnique({
    where:  { id },
    select: { ...eventSelect, description: true, updatedAt: true },
  })

  if (!event) return errors.notFound(c, 'Event not found')
  return ok(c, flattenEvent(event))
})

// ── Create Event ──────────────────────────────────────────────
events.post(
  '/',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:         z.string().min(5).max(255),
      type:          z.enum(['WORKSHOP', 'MEETUP', 'HACKATHON']),
      description:   z.string().min(50),
      excerpt:       z.string().max(300),
      eventDate:     z.string().datetime(),
      location:      z.string().max(255),
      coverImageUrl: z.string().url().optional(),
      endDate:       z.string().datetime().optional(),
      maxAttendees:  z.number().int().positive().optional(),
      categoryId:    z.string().optional(),
      isFeatured:    z.boolean().optional(),
    }),
  ),
  async (c) => {
    const { sub } = c.get('user')
    const body    = c.req.valid('json')

    const baseSlug = slugify(body.title)
    const existing = await prisma.event.findUnique({ where: { slug: baseSlug } })
    const slug     = existing ? uniqueSlug(body.title) : baseSlug

    const event = await prisma.event.create({
      data: {
        slug,
        title:         body.title,
        type:          body.type,
        description:   body.description,
        excerpt:       body.excerpt,
        eventDate:     new Date(body.eventDate),
        location:      body.location,
        organizerId:   sub,
        coverImageUrl: body.coverImageUrl,
        endDate:       body.endDate       ? new Date(body.endDate)   : undefined,
        maxAttendees:  body.maxAttendees,
        categoryId:    body.categoryId,
        isFeatured:    body.isFeatured ?? false,
      },
      select: { id: true, slug: true, title: true },
    })

    return created(c, event)
  },
)

// ── Update Event ──────────────────────────────────────────────
events.put(
  '/:id',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:         z.string().min(5).max(255).optional(),
      type:          z.enum(['WORKSHOP', 'MEETUP', 'HACKATHON']).optional(),
      description:   z.string().min(50).optional(),
      excerpt:       z.string().max(300).optional(),
      eventDate:     z.string().datetime().optional(),
      location:      z.string().max(255).optional(),
      coverImageUrl: z.string().url().optional(),
      endDate:       z.string().datetime().optional(),
      maxAttendees:  z.number().int().positive().optional(),
      isFeatured:    z.boolean().optional(),
    }),
  ),
  async (c) => {
    const { id }        = c.req.param()
    const { sub, role } = c.get('user')

    const event = await prisma.event.findUnique({ where: { id } })
    if (!event)                                         return errors.notFound(c, 'Event not found')
    if (event.organizerId !== sub && role !== 'ADMIN')  return errors.forbidden(c)

    const body    = c.req.valid('json')
    const updated = await prisma.event.update({
      where:  { id },
      data:   {
        ...body,
        eventDate: body.eventDate ? new Date(body.eventDate) : undefined,
        endDate:   body.endDate   ? new Date(body.endDate)   : undefined,
      },
      select: { id: true, updatedAt: true },
    })

    return ok(c, updated)
  },
)

// ── Delete Event ──────────────────────────────────────────────
events.delete('/:id', authMiddleware, async (c) => {
  const { id }        = c.req.param()
  const { sub, role } = c.get('user')

  const event = await prisma.event.findUnique({ where: { id } })
  if (!event)                                        return errors.notFound(c, 'Event not found')
  if (event.organizerId !== sub && role !== 'ADMIN') return errors.forbidden(c)

  await prisma.event.delete({ where: { id } })
  return ok(c, { id })
})

// ── Join Event ────────────────────────────────────────────────
events.post('/:id/join', authMiddleware, async (c) => {
  const { id: eventId }  = c.req.param()
  const { sub: userId }  = c.get('user')

  const event = await prisma.event.findUnique({
    where:   { id: eventId },
    include: { _count: { select: { attendees: true } } },
  })
  if (!event) return errors.notFound(c, 'Event not found')

  if (event.status === 'PAST') {
    return error(c, 'Event has already occurred', 'EVENT_PAST', 400)
  }

  if (event.maxAttendees && event._count.attendees >= event.maxAttendees) {
    return errors.conflict(c, 'Event has reached max capacity', 'EVENT_FULL')
  }

  const existing = await prisma.eventAttendee.findUnique({
    where: { userId_eventId: { userId, eventId } },
  })
  if (existing) {
    return errors.conflict(c, 'You are already registered for this event', 'ALREADY_JOINED')
  }

  const attendee = await prisma.eventAttendee.create({
    data:   { userId, eventId },
    select: { userId: true, eventId: true, status: true, joinedAt: true },
  })

  return ok(c, attendee)
})

// ── Propose Event — MUST be before /:id ──────────────────────
events.post(
  '/proposals',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:             z.string().min(5).max(255),
      description:       z.string().min(50),
      type:              z.enum(['WORKSHOP', 'MEETUP', 'HACKATHON']),
      preferredDate:     z.string().date().optional(),
      preferredLocation: z.string().max(255).optional(),
    }),
  ),
  async (c) => {
    const { sub: proposerId } = c.get('user')
    const body                = c.req.valid('json')

    const proposal = await prisma.eventProposal.create({
      data: {
        ...body,
        proposerId,
        preferredDate: body.preferredDate ? new Date(body.preferredDate) : undefined,
      },
      select: { id: true, status: true, submittedAt: true },
    })

    return created(c, proposal)
  },
)

export default events
