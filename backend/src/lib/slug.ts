/**
 * Generate a URL-friendly slug from a title string.
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')   // remove non-word chars
    .replace(/[\s_-]+/g, '-')   // spaces → hyphens
    .replace(/^-+|-+$/g, '')    // trim leading/trailing hyphens
}

/**
 * Ensure slug uniqueness by appending a timestamp suffix when needed.
 */
export function uniqueSlug(base: string): string {
  return `${slugify(base)}-${Date.now().toString(36)}`
}
