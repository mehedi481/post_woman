/** Short random id for client-side rows (params, headers, tabs). */
export function newId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}
