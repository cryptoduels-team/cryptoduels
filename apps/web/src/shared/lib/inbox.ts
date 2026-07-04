import { describe, expect, it } from 'vitest';

/**
 * Inbox — deduplica mensajes WebSocket del lado cliente.
 *
 * Usa sessionStorage como backend persistente con LRU de 1000 entradas.
 * Cada mensaje entrante se identifica por su `correlationId` (o fallback al
 * contenido JSON completo). Si ya fue procesado (inbox lo tiene), se descarta.
 *
 * @security sessionStorage no es httpOnly — no guardar tokens ni secretos aqui.
 * Solo correlationIds para deduplicacion de mensajes WS.
 */

const STORAGE_KEY = 'ws:inbox';
const MAX_SIZE = 1000;

interface InboxEntry {
  /** correlationId o hash del mensaje */
  key: string;
  /** timestamp de cuando se recibio */
  receivedAt: number;
}

function loadEntries(): InboxEntry[] {
  if (typeof sessionStorage === 'undefined') return [];
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as InboxEntry[];
  } catch {
    return [];
  }
}

function saveEntries(entries: InboxEntry[]): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // sessionStorage quota exceeded — fallo silencioso
  }
}

/**
 * Comprueba si un correlationId ya fue procesado.
 * Si no existe, lo registra en el LRU y devuelve false (no-duplicado).
 * Si existe, devuelve true (duplicado — descartar).
 *
 * LRU: los nuevos se añaden al final. Si se supera MAX_SIZE,
 * se elimina el primero (más antiguo).
 */
export function checkAndMark(key: string): boolean {
  const entries = loadEntries();

  // Si ya existe, no lo registramos de nuevo — actualizamos su timestamp moviéndolo al final
  const existingIdx = entries.findIndex((e) => e.key === key);
  if (existingIdx !== -1) {
    // Mover al final (re-insertar con timestamp actualizado)
    const entry = entries.splice(existingIdx, 1)[0];
    entry.receivedAt = Date.now();
    entries.push(entry);
    saveEntries(entries);
    return true; // duplicado
  }

  // Nuevo — añadir al final
  entries.push({ key, receivedAt: Date.now() });

  // LRU eviction: si supera MAX_SIZE, eliminar el más antiguo (primero)
  if (entries.length > MAX_SIZE) {
    entries.splice(0, entries.length - MAX_SIZE);
  }

  saveEntries(entries);
  return false;
}

/** Limpia todas las entradas del inbox */
export function clear(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // fallo silencioso
  }
}

/** Devuelve el número actual de entradas en el inbox */
export function size(): number {
  return loadEntries().length;
}
