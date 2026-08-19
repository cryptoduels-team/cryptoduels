import { nanoid } from 'nanoid';

export function generateShareLink(resource: string, id: string): string {
  const slug = nanoid(12);
  return `/share/${resource}/${id}?slug=${slug}`;
}
