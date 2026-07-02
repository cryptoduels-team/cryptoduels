import { ulid } from 'ulidx'

export function generateCorrelationId(): string {
  return ulid()
}