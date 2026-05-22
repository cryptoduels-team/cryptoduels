---
name: nextjs-best-practices
description: Next.js App Router principles. Server Components, data fetching, routing patterns.
allowed-tools: Read, Write, Edit, Glob, Grep
user-invocable: false
---

# Next.js Best Practices

> Principles for Next.js App Router development.

---

## 1. Server vs Client Components

### Decision Tree

```
Does it need...?
│
├── useState, useEffect, event handlers
│   └── Client Component ('use client')
│
├── Direct data fetching, no interactivity
│   └── Server Component (default)
│
└── Both? 
    └── Split: Server parent + Client child
```

### By Default

| Type | Use |
|------|-----|
| **Server** | Data fetching, layout, static content |
| **Client** | Forms, buttons, interactive UI |

---

## 2. Data Fetching Patterns

### Fetch Strategy

| Pattern | Use |
|---------|-----|
| **Default** | Static (cached at build) |
| **Revalidate** | ISR (time-based refresh) |
| **No-store** | Dynamic (every request) |

### Data Flow

| Source | Pattern |
|--------|---------|
| Database | Server Component fetch |
| API | fetch with caching |
| User input | Client state + server action |

---

## 3. Routing Principles

### File Conventions

| File | Purpose |
|------|---------|
| `page.tsx` | Route UI |
| `layout.tsx` | Shared layout |
| `loading.tsx` | Loading state |
| `error.tsx` | Error boundary |
| `not-found.tsx` | 404 page |

### Route Organization

| Pattern | Use |
|---------|-----|
| Route groups `(name)` | Organize without URL |
| Parallel routes `@slot` | Multiple same-level pages |
| Intercepting `(.)` | Modal overlays |

---

## 4. API Routes

### Route Handlers

| Method | Use |
|--------|-----|
| GET | Read data |
| POST | Create data |
| PUT/PATCH | Update data |
| DELETE | Remove data |

### Best Practices

- Validate input with Zod
- Return proper status codes
- Handle errors gracefully
- Default to Node.js runtime (use Edge only for specific latency requirements)

---

## 5. Performance Principles

### Image Optimization

- Use next/image component
- Set priority for above-fold
- Provide blur placeholder
- Use responsive sizes

### Bundle Optimization

- Dynamic imports for heavy components
- Route-based code splitting (automatic)
- Analyze with bundle analyzer

---

## 6. Metadata

### Static vs Dynamic

| Type | Use |
|------|-----|
| Static export | Fixed metadata |
| generateMetadata | Dynamic per-route |

### Essential Tags

- title (50-60 chars)
- description (150-160 chars)
- Open Graph images
- Canonical URL

---

## 7. Caching Strategy

> **Source**: [Next.js Official Docs](https://nextjs.org/docs/app/guides/caching)

### Cache Components (`use cache`) - v16 Primary Approach

Enable with `cacheComponents: true` in `next.config.ts`. This is the recommended caching model in Next.js 16, replacing experimental PPR.

```typescript
// Cache an entire page
'use cache'

export default async function Page() {
  const data = await fetchData()
  return <div>{data}</div>
}

// Cache a function with custom lifetime
import { cacheLife, cacheTag } from 'next/cache'

export async function getProducts() {
  'use cache'
  cacheLife('hours')
  cacheTag('products')
  return await db.products.findMany()
}
```

`cacheLife()` and `cacheTag()` are stable APIs (no `unstable_` prefix). Use `updateTag('products')` to invalidate.

### Fetch-Based Caching (Still Supported)

```typescript
// Default: cached forever (force-cache)
const data = await fetch(url)

// Revalidate after 60s (ISR pattern)
const data = await fetch(url, { next: { revalidate: 60 } })

// Never cache (always fresh)
const data = await fetch(url, { cache: 'no-store' })

// Tag-based invalidation
const data = await fetch(url, { next: { tags: ['products'] } })
```

### Revalidation Methods

| Method | Use Case |
|--------|----------|
| `revalidatePath('/path')` | Invalidate specific route |
| `revalidateTag('tag', 'max')` | Invalidate tagged fetch data — **segundo arg obligatorio en v16** (deprecado sin él) |
| `updateTag('tag')` | Invalidate `use cache` data (solo en Server Actions) |
| Time-based `revalidate: N` | Auto-refresh after N seconds |
| `cacheLife('profile')` | Named cache profiles with `use cache` |

### Cache Interactions

```
Request → Router Cache → Full Route Cache → Data Cache → Origin
         (client-side)   (server HTML)     (fetch data)
```

---

## 8. Forms & Server Actions

> **Source**: [Next.js Official Docs](https://nextjs.org/docs/app/guides/forms)

### Basic Form Pattern

```typescript
// app/actions.ts
'use server'

export async function createUser(formData: FormData) {
    const email = formData.get('email')
    // mutate data, revalidate cache
}

// app/page.tsx
export default function Page() {
    return <form action={createUser}>...</form>
}
```

### useActionState (React 19+)

```typescript
'use client'
import { useActionState } from 'react'
import { createUser } from '@/app/actions'

const initialState = { message: '' }

export function Signup() {
    const [state, formAction, pending] = useActionState(createUser, initialState)
    
    return (
        <form action={formAction}>
            <input type="email" name="email" required />
            <p aria-live="polite">{state?.message}</p>
            <button disabled={pending}>Sign up</button>
        </form>
    )
}
```

### Server-side Validation (Zod)

```typescript
'use server'
import { z } from 'zod'

const schema = z.object({
    email: z.string().email('Invalid email'),
})

export async function createUser(prevState: any, formData: FormData) {
    const result = schema.safeParse({
        email: formData.get('email'),
    })
    
    if (!result.success) {
        return { errors: result.error.flatten().fieldErrors }
    }
    // mutate data
}
```

### Passing Arguments with bind()

```typescript
'use client'
import { updateUser } from './actions'

export function UserProfile({ userId }: { userId: string }) {
    const updateUserWithId = updateUser.bind(null, userId)
    return <form action={updateUserWithId}>...</form>
}

// actions.ts
'use server'
export async function updateUser(userId: string, formData: FormData) {
    // userId is now available
}
```

---

## 9. Anti-Patterns

| ❌ Don't | ✅ Do |
|----------|-------|
| 'use client' everywhere | Server by default |
| Fetch in client components | Fetch in server |
| Skip loading states | Use loading.tsx |
| Ignore error boundaries | Use error.tsx |
| Large client bundles | Dynamic imports |

---

## 10. Project Structure

```
app/
├── (marketing)/     # Route group
│   └── page.tsx
├── (dashboard)/
│   ├── layout.tsx   # Dashboard layout
│   └── page.tsx
├── api/
│   └── [resource]/
│       └── route.ts
└── components/
    └── ui/
```

---

> **Remember:** Server Components are the default for a reason. Start there, add client only when needed.
