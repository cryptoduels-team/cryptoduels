# k6 Assertions API (k6-testing@0.6.1)

> Disponible desde k6 2.0. Complementa (no reemplaza) `check()` para browser tests.
> Para load tests de API y WS, seguir usando `check()` + thresholds — emiten métricas y no abortan el test.
> `expect()` está diseñado para browser tests o validaciones where un fallo hace inválido el escenario.

## Importación

```javascript
import { expect } from 'https://jslib.k6.io/k6-testing/0.6.1/index.js'
```

## Diferencia con check()

| | `check()` | `expect()` |
|---|---|---|
| Al fallar | Registra métrica, continúa | Aborta ejecución del VU (exit 110) |
| Emite métricas | Sí (`checks` counter) | No |
| Retrying | No | Sí (para browser locators) |
| Uso idiomático | Load tests, WS tests | Browser tests, validación de precondición |

## Assertions no-retrying (API/HTTP)

```javascript
// HTTP — no abortar en fallo de request individual, solo en precondición rota
export function setup() {
  const res = http.get(`${BASE_URL}/health`)
  expect(res.status, 'Worker health check').toBe(200)  // si falla, abortar setup
  return { token: res.json('token') }
}

export default function(data) {
  const res = http.get(`${BASE_URL}/api/lobby`, {
    headers: { Authorization: `Bearer ${data.token}` },
  })
  // Para load tests: usar check() aquí, no expect()
  check(res, { 'status 200': (r) => r.status === 200 })
}
```

## Assertions retrying (browser)

```javascript
import { browser } from 'k6/browser'
import { expect } from 'https://jslib.k6.io/k6-testing/0.6.1/index.js'

export async function browserTest() {
  const page = await browser.newPage()
  try {
    await page.goto('https://cryptoduels.com/lobby')
    // Retrying — espera hasta que el elemento sea visible (max 5s)
    await expect(page.locator('[data-testid="join-queue"]')).toBeVisible()
    await expect(page.locator('[data-testid="lobby-status"]')).toHaveText('Conectado')
  } finally {
    await page.close()
  }
}
```

## Soft assertions (no abortan el test)

```javascript
export default function() {
  const res = http.get(`${BASE_URL}/api/duels`)
  // Todas corren aunque fallen; test marcado como fallido al final (exit 110)
  expect.soft(res.status).toBe(200)
  expect.soft(res.headers['Content-Type']).toContain('application/json')
  expect.soft(res.json('data')).toBeDefined()
}
```

## Configurar timeout y polling

```javascript
const myExpect = expect.configure({
  timeout: 10_000,   // ms (default: 5000)
  interval: 200,     // polling en retrying assertions (default: 100ms)
  softMode: 'fail',  // comportamiento en soft: 'fail' | 'throw'
})

// Usar myExpect en lugar de expect
await myExpect(page.locator('.duel-result')).toBeVisible()
```

## Matchers disponibles (no-retrying)

| Matcher | Ejemplo |
|---|---|
| `toBe(value)` | `expect(res.status).toBe(200)` |
| `toEqual(value)` | `expect(data).toEqual({ id: 1 })` |
| `toBeDefined()` | `expect(data.token).toBeDefined()` |
| `toBeNull()` | `expect(data.error).toBeNull()` |
| `toBeGreaterThan(n)` | `expect(data.balance).toBeGreaterThan(0)` |
| `toContain(str)` | `expect(res.headers['Content-Type']).toContain('json')` |
| `toHaveProperty(key)` | `expect(data).toHaveProperty('id')` |
| `toHaveLength(n)` | `expect(data.duels).toHaveLength(3)` |

## Sources

- [expect() API Reference](https://grafana.com/docs/k6/latest/javascript-api/jslib/testing/expect/)
- [Assertions Guide](https://grafana.com/docs/k6/latest/using-k6/assertions/)
- [k6 2.0 Release Blog](https://grafana.com/blog/k6-2-0-release/)
