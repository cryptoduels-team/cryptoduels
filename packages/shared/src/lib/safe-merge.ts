export function safeMerge<T extends Record<string, unknown>, U extends Record<string, unknown>>(
  systemFields: T,
  userFields: U,
): T & U {
  return { ...userFields, ...systemFields } as T & U;
}
