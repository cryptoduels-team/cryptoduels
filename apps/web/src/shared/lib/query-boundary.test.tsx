import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';
import { QueryBoundary } from './query-boundary.js';

function createWrapper() {
  const queryClient = makeQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return QueryClientProvider({ client: queryClient, children });
  };
}

describe('QueryBoundary', () => {
  it('renders children when no error', () => {
    render(QueryBoundary({ children: 'Datos cargados' }), { wrapper: createWrapper() });
    expect(screen.getByText('Datos cargados')).toHaveTextContent('Datos cargados');
  });

  it('renders children alongside fallback when fallback provided', () => {
    render(QueryBoundary({ fallback: 'Error personalizado', children: 'Contenido' }), {
      wrapper: createWrapper(),
    });
    expect(document.body.textContent).toContain('Contenido');
  });

  it('renders children when title prop is provided', () => {
    render(QueryBoundary({ title: 'Error al cargar duelos', children: 'Datos' }), {
      wrapper: createWrapper(),
    });
    expect(screen.getByText('Datos')).toHaveTextContent('Datos');
  });

  it('exposes reset availability via data attribute', () => {
    render(QueryBoundary({ children: 'Test' }), { wrapper: createWrapper() });
    const marker = document.querySelector('[data-reset-available]');
    expect(marker?.getAttribute('data-reset-available')).toBe('true');
  });

  it('exposes title via data attribute', () => {
    render(QueryBoundary({ title: 'Error al cargar duelos', children: 'Test' }), {
      wrapper: createWrapper(),
    });
    const marker = document.querySelector('[data-title]');
    expect(marker?.getAttribute('data-title')).toBe('Error al cargar duelos');
  });

  it('uses default title when not provided', () => {
    render(QueryBoundary({ children: 'Test' }), { wrapper: createWrapper() });
    const marker = document.querySelector('[data-title]');
    expect(marker?.getAttribute('data-title')).toBe('Error cargando datos');
  });
});
