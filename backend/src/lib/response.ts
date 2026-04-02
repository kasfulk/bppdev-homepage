import type { Context } from 'hono'

// ── Success ─────────────────────────────────────────────────

export function ok<T>(c: Context, data: T, status: 200 | 201 = 200) {
  return c.json({ success: true, data }, status)
}

export function created<T>(c: Context, data: T) {
  return ok(c, data, 201)
}

// ── Paginated ────────────────────────────────────────────────

export function paginated<T>(
  c: Context,
  data: T[],
  meta: { page: number; limit: number; total: number },
) {
  return c.json({
    success: true,
    data,
    meta: {
      ...meta,
      totalPages: Math.ceil(meta.total / meta.limit),
    },
  })
}

// ── Errors ───────────────────────────────────────────────────

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500

export function error(
  c: Context,
  message: string,
  code: string,
  status: ErrorStatus = 400,
) {
  return c.json({ success: false, message, code }, status)
}

export const errors = {
  notFound:      (c: Context, msg = 'Resource not found') => error(c, msg, 'NOT_FOUND', 404),
  unauthorized:  (c: Context, msg = 'Unauthorized') => error(c, msg, 'UNAUTHORIZED', 401),
  forbidden:     (c: Context, msg = 'Forbidden') => error(c, msg, 'FORBIDDEN', 403),
  conflict:      (c: Context, msg: string, code: string) => error(c, msg, code, 409),
  validation:    (c: Context, msg = 'Validation failed') => error(c, msg, 'VALIDATION_ERROR', 422),
  internal:      (c: Context, msg = 'Internal server error') => error(c, msg, 'INTERNAL_ERROR', 500),
}

// ── Pagination helper ────────────────────────────────────────

export function getPagination(query: { page?: string; limit?: string }) {
  const page  = Math.max(1, parseInt(query.page  ?? '1',  10))
  const limit = Math.min(50, Math.max(1, parseInt(query.limit ?? '10', 10)))
  const skip  = (page - 1) * limit
  return { page, limit, skip }
}
