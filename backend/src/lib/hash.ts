/**
 * Password hashing using Bun's built-in bcrypt
 * Bun.password is available natively — no external package required.
 */
export async function hashPassword(plain: string): Promise<string> {
  return Bun.password.hash(plain, { algorithm: 'bcrypt', cost: 12 })
}

export async function verifyPassword(plain: string, hashed: string): Promise<boolean> {
  return Bun.password.verify(plain, hashed)
}
