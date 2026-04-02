import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { swaggerUI } from '@hono/swagger-ui'
import { prettyJSON } from 'hono/pretty-json'

import authRoutes      from './routes/auth'
import usersRoutes     from './routes/users'
import postsRoutes     from './routes/posts'
import eventsRoutes    from './routes/events'
import showcasesRoutes from './routes/showcases'
import newsletterRoutes from './routes/newsletter'
import communityRoutes  from './routes/community'

// ── App ───────────────────────────────────────────────────────
const app = new Hono()

// ── Global Middleware ─────────────────────────────────────────
app.use('*', logger())
app.use('*', prettyJSON())
app.use(
  '*',
  cors({
    origin:      ['http://localhost:3000', 'http://localhost:5173'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
)

// ── Health Check ──────────────────────────────────────────────
app.get('/', (c) => c.json({ status: 'ok', name: 'Balikpapan.dev API', version: 'v1' }))
app.get('/health', (c) => c.json({ status: 'healthy', ts: new Date().toISOString() }))

// ── OpenAPI Spec (manual JSON) ────────────────────────────────
app.get('/api/v1/openapi.json', (c) => {
  return c.json({
    openapi: '3.1.0',
    info: {
      title:       'Balikpapan.dev API',
      description: 'Community portal API — Balikpapan Developer Collective',
      version:     'v1',
      contact:     { email: 'hello@balikpapan.dev' },
    },
    servers: [{ url: '/api/v1', description: 'Local dev server' }],
    tags: [
      { name: 'Auth',       description: 'Authentication endpoints' },
      { name: 'Users',      description: 'User profile management' },
      { name: 'Posts',      description: 'Ecosystem Insights articles' },
      { name: 'Events',     description: 'Community events & proposals' },
      { name: 'Showcases',  description: 'Community project showcase' },
      { name: 'Newsletter', description: 'Email newsletter subscription' },
      { name: 'Community',  description: 'Community stats & team data' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
  })
})

// ── Swagger UI ────────────────────────────────────────────────
app.get(
  '/docs',
  swaggerUI({ url: '/api/v1/openapi.json' }),
)

// ── API v1 Routes ─────────────────────────────────────────────
const api = app.basePath('/api/v1')

api.route('/auth',       authRoutes)
api.route('/users',      usersRoutes)
api.route('/posts',      postsRoutes)
api.route('/events',     eventsRoutes)
api.route('/showcases',  showcasesRoutes)
api.route('/newsletter', newsletterRoutes)
api.route('/community',  communityRoutes)

// ── 404 Handler ───────────────────────────────────────────────
app.notFound((c) =>
  c.json({ success: false, message: 'Route not found', code: 'NOT_FOUND' }, 404),
)

// ── Global Error Handler ──────────────────────────────────────
app.onError((err, c) => {
  console.error('[ERROR]', err)
  return c.json({ success: false, message: 'Internal server error', code: 'INTERNAL_ERROR' }, 500)
})

export default app
