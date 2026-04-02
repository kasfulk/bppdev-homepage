import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { ok, created, paginated, errors, getPagination } from '../lib/response'
import { authMiddleware } from '../middleware/auth'
import type { AppVariables } from '../lib/types'

const showcases = new Hono<{ Variables: AppVariables }>()

const showcaseSelect = {
  id:            true,
  title:         true,
  description:   true,
  projectUrl:    true,
  repoUrl:       true,
  coverImageUrl: true,
  createdAt:     true,
  author:        { select: { id: true, name: true, avatarUrl: true } },
  tags:          { select: { tag: { select: { slug: true } } } },
  _count:        { select: { likes: true } },
} as const

function flattenShowcase<T extends {
  _count: { likes: number }
  tags: Array<{ tag: { slug: string } }>
}>(s: T) {
  const { _count, tags, ...rest } = s
  return { ...rest, likeCount: _count.likes, tags: tags.map((t) => t.tag.slug) }
}

// ── List Showcases ────────────────────────────────────────────
showcases.get(
  '/',
  zValidator('query', z.object({ page: z.string().optional(), limit: z.string().optional() })),
  async (c) => {
    const query = c.req.valid('query')
    const { page, limit, skip } = getPagination({ ...query, limit: query.limit ?? '12' })

    const [total, items] = await prisma.$transaction([
      prisma.showcase.count(),
      prisma.showcase.findMany({
        select:  showcaseSelect,
        orderBy: { createdAt: 'desc' },
        skip,
        take:    limit,
      }),
    ])

    return paginated(c, items.map(flattenShowcase), { page, limit, total })
  },
)

// ── Get Showcase Detail ───────────────────────────────────────
showcases.get('/:id', async (c) => {
  const { id } = c.req.param()

  const showcase = await prisma.showcase.findUnique({
    where:  { id },
    select: showcaseSelect,
  })

  if (!showcase) return errors.notFound(c, 'Showcase not found')
  return ok(c, flattenShowcase(showcase))
})

// ── Create Showcase ───────────────────────────────────────────
showcases.post(
  '/',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:         z.string().min(5).max(255),
      description:   z.string().min(30),
      projectUrl:    z.string().url(),
      repoUrl:       z.string().url().optional(),
      coverImageUrl: z.string().url().optional(),
      tags:          z.array(z.string()).max(5).optional(),
    }),
  ),
  async (c) => {
    const { sub: authorId } = c.get('user')
    const body              = c.req.valid('json')

    const showcase = await prisma.showcase.create({
      data: {
        title:         body.title,
        description:   body.description,
        projectUrl:    body.projectUrl,
        repoUrl:       body.repoUrl,
        coverImageUrl: body.coverImageUrl,
        authorId,
        tags: body.tags?.length
          ? {
              create: body.tags.map((tagSlug) => ({
                tag: {
                  connectOrCreate: {
                    where:  { slug: tagSlug },
                    create: { slug: tagSlug, name: tagSlug },
                  },
                },
              })),
            }
          : undefined,
      },
      select: { id: true, title: true },
    })

    return created(c, showcase)
  },
)

// ── Like / Unlike Toggle ──────────────────────────────────────
showcases.post('/:id/like', authMiddleware, async (c) => {
  const { id: showcaseId } = c.req.param()
  const { sub: userId }    = c.get('user')

  const showcase = await prisma.showcase.findUnique({ where: { id: showcaseId } })
  if (!showcase) return errors.notFound(c, 'Showcase not found')

  const existing = await prisma.showcaseLike.findUnique({
    where: { userId_showcaseId: { userId, showcaseId } },
  })

  if (existing) {
    await prisma.showcaseLike.delete({ where: { userId_showcaseId: { userId, showcaseId } } })
    const count = await prisma.showcaseLike.count({ where: { showcaseId } })
    return ok(c, { showcaseId, liked: false, likeCount: count })
  }

  await prisma.showcaseLike.create({ data: { userId, showcaseId } })
  const count = await prisma.showcaseLike.count({ where: { showcaseId } })
  return ok(c, { showcaseId, liked: true, likeCount: count })
})

export default showcases
