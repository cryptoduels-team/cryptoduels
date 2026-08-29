'use client';

import { useEffect, useState } from 'react';

export function CookieConsent() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: localStorage can only be read client-side after mount
      setShow(localStorage.getItem('cookie-consent') !== 'accepted');
    } catch (error) {
      console.error(JSON.stringify({ event: 'cookie-consent-read-error', error: String(error) }));

      setShow(true);
    }
  }, []);

  if (!show) return null;

  return (
    <div
      role="region"
      aria-label="Aviso de cookies"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background-surface"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-4">
        <p className="text-sm text-text-secondary">
          Usamos cookies para mejorar tu experiencia. Al continuar, aceptas nuestra política de
          cookies.
        </p>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem('cookie-consent', 'accepted');
            } catch (error) {
              console.error(
                JSON.stringify({ event: 'cookie-consent-write-error', error: String(error) }),
              );
            }
            setShow(false);
          }}
          className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background transition-colors hover:bg-accent-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Aceptar
        </button>
      </div>
    </div>
  );
}
