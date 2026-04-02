import app from './src/app'

const PORT = parseInt(process.env.PORT ?? '3001', 10)

console.log(`\n🚀 Balikpapan.dev API`)
console.log(`   Listening on http://localhost:${PORT}`)
console.log(`   Swagger UI  → http://localhost:${PORT}/docs`)
console.log(`   OpenAPI     → http://localhost:${PORT}/api/v1/openapi.json\n`)

export default {
  port:  PORT,
  fetch: app.fetch,
}