import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { prisma } from '../lib/prisma'
import { ok, created, paginated, errors, error, getPagination } from '../lib/response'
import { authMiddleware } from '../middleware/auth'
import { slugify, uniqueSlug } from '../lib/slug'
import type { AppVariables } from '../lib/types'

const posts = new Hono<{ Variables: AppVariables }>()

const postSelect = {
  id:              true,
  slug:            true,
  title:           true,
  excerpt:         true,
  coverImageUrl:   true,
  readTimeMinutes: true,
  isFeatured:      true,
  publishedAt:     true,
  category:        { select: { id: true, name: true, slug: true } },
  author:          { select: { id: true, name: true, avatarUrl: true } },
  tags:            { select: { tag: { select: { slug: true, name: true } } } },
} as const

function flattenTags<T extends { tags: Array<{ tag: { slug: string; name: string } }> }>(post: T) {
  const { tags, ...rest } = post
  return { ...rest, tags: tags.map((t) => t.tag.slug) }
}

// ── List Posts ────────────────────────────────────────────────
posts.get(
  '/',
  zValidator(
    'query',
    z.object({
      page:     z.string().optional(),
      limit:    z.string().optional(),
      category: z.string().optional(),
      tag:      z.string().optional(),
      search:   z.string().optional(),
      featured: z.string().optional(),
    }),
  ),
  async (c) => {
    const query = c.req.valid('query')
    const { page, limit, skip } = getPagination(query)

    const where = {
      ...(query.category && { category: { slug: query.category } }),
      ...(query.tag      && { tags: { some: { tag: { slug: query.tag } } } }),
      ...(query.search   && {
        OR: [
          { title:   { contains: query.search, mode: 'insensitive' as const } },
          { content: { contains: query.search, mode: 'insensitive' as const } },
        ],
      }),
      ...(query.featured === 'true' && { isFeatured: true }),
    }

    const [total, items] = await prisma.$transaction([
      prisma.post.count({ where }),
      prisma.post.findMany({
        where,
        select:  postSelect,
        orderBy: { publishedAt: 'desc' },
        skip,
        take:    limit,
      }),
    ])

    return paginated(c, items.map(flattenTags), { page, limit, total })
  },
)

// ── Get Post Detail (by slug) ─────────────────────────────────
posts.get('/:slug', async (c) => {
  const { slug } = c.req.param()

  const post = await prisma.post.findUnique({
    where:  { slug },
    select: {
      ...postSelect,
      content:   true,
      updatedAt: true,
      _count:    { select: { comments: true } },
      author:    { select: { id: true, name: true, bio: true, avatarUrl: true } },
    },
  })

  if (!post) return errors.notFound(c, 'Post not found')

  const { _count, tags, ...rest } = post
  return ok(c, { ...rest, tags: tags.map((t) => t.tag.slug), commentCount: _count.comments })
})

// ── Create Post ───────────────────────────────────────────────
posts.post(
  '/',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:           z.string().min(5).max(255),
      content:         z.string().min(100),
      excerpt:         z.string().max(300),
      categoryId:      z.string(),
      coverImageUrl:   z.string().url().optional(),
      tags:            z.array(z.string()).max(5).optional(),
      readTimeMinutes: z.number().int().positive().optional(),
      isFeatured:      z.boolean().optional(),
    }),
  ),
  async (c) => {
    const { sub } = c.get('user')
    const body    = c.req.valid('json')

    const baseSlug = slugify(body.title)
    const existing = await prisma.post.findUnique({ where: { slug: baseSlug } })
    const slug     = existing ? uniqueSlug(body.title) : baseSlug

    const post = await prisma.post.create({
      data: {
        slug,
        title:           body.title,
        content:         body.content,
        excerpt:         body.excerpt,
        categoryId:      body.categoryId,
        authorId:        sub,
        coverImageUrl:   body.coverImageUrl,
        readTimeMinutes: body.readTimeMinutes,
        isFeatured:      body.isFeatured ?? false,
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
      select: { id: true, slug: true, title: true },
    })

    return created(c, post)
  },
)

// ── Update Post ───────────────────────────────────────────────
posts.put(
  '/:id',
  authMiddleware,
  zValidator(
    'json',
    z.object({
      title:           z.string().min(5).max(255).optional(),
      content:         z.string().min(100).optional(),
      excerpt:         z.string().max(300).optional(),
      categoryId:      z.string().optional(),
      coverImageUrl:   z.string().url().optional(),
      readTimeMinutes: z.number().int().positive().optional(),
      isFeatured:      z.boolean().optional(),
    }),
  ),
  async (c) => {
    const { id }         = c.req.param()
    const { sub, role }  = c.get('user')
    const body           = c.req.valid('json')

    const post = await prisma.post.findUnique({ where: { id } })
    if (!post)                                       return errors.notFound(c, 'Post not found')
    if (post.authorId !== sub && role !== 'ADMIN')   return errors.forbidden(c)

    const updated = await prisma.post.update({
      where:  { id },
      data:   body,
      select: { id: true, slug: true, updatedAt: true },
    })

    return ok(c, updated)
  },
)

// ── Delete Post ───────────────────────────────────────────────
posts.delete('/:id', authMiddleware, async (c) => {
  const { id }        = c.req.param()
  const { sub, role } = c.get('user')

  const post = await prisma.post.findUnique({ where: { id } })
  if (!post)                                     return errors.notFound(c, 'Post not found')
  if (post.authorId !== sub && role !== 'ADMIN') return errors.forbidden(c)

  await prisma.post.delete({ where: { id } })
  return ok(c, { id })
})

// ── Bookmark Toggle ───────────────────────────────────────────
posts.post('/:id/bookmark', authMiddleware, async (c) => {
  const { id: postId }  = c.req.param()
  const { sub: userId } = c.get('user')

  const existing = await prisma.bookmark.findUnique({
    where: { userId_postId: { userId, postId } },
  })

  if (existing) {
    await prisma.bookmark.delete({ where: { userId_postId: { userId, postId } } })
    return ok(c, { postId, bookmarked: false })
  }

  await prisma.bookmark.create({ data: { userId, postId } })
  return ok(c, { postId, bookmarked: true })
})

// ── List Comments ─────────────────────────────────────────────
posts.get(
  '/:id/comments',
  zValidator('query', z.object({ page: z.string().optional(), limit: z.string().optional() })),
  async (c) => {
    const { id: postId }  = c.req.param()
    const query           = c.req.valid('query')
    const { page, limit, skip } = getPagination(query)

    const [total, items] = await prisma.$transaction([
      prisma.comment.count({ where: { postId } }),
      prisma.comment.findMany({
        where:   { postId },
        select:  {
          id:        true,
          content:   true,
          createdAt: true,
          author:    { select: { id: true, name: true, avatarUrl: true } },
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take:    limit,
      }),
    ])

    return paginated(c, items, { page, limit, total })
  },
)

// ── Create Comment ────────────────────────────────────────────
posts.post(
  '/:id/comments',
  authMiddleware,
  zValidator('json', z.object({ content: z.string().min(2).max(1000) })),
  async (c) => {
    const { id: postId }    = c.req.param()
    const { sub: authorId } = c.get('user')
    const { content }       = c.req.valid('json')

    const post = await prisma.post.findUnique({ where: { id: postId } })
    if (!post) return errors.notFound(c, 'Post not found')

    const comment = await prisma.comment.create({
      data:   { content, authorId, postId },
      select: { id: true, content: true, createdAt: true },
    })

    return created(c, comment)
  },
)

export default posts
