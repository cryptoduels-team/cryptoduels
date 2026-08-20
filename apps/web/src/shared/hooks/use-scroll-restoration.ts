const SCROLL_KEY = 'cryptoduels:scroll';

export function useScrollRestoration() {
  const positionRef = { x: 0, y: 0 };

  function save() {
    try {
      positionRef.x = window.scrollX;
      positionRef.y = window.scrollY;
      sessionStorage.setItem(SCROLL_KEY, JSON.stringify(positionRef));
    } catch {
      // QuotaExceededError or private browsing — silently ignore
    }
  }

  function restore() {
    const raw = sessionStorage.getItem(SCROLL_KEY);
    if (raw) {
      try {
        const pos = JSON.parse(raw);
        if (typeof pos.x === 'number' && typeof pos.y === 'number') {
          window.scrollTo(pos.x, pos.y);
        }
      } catch {
        // Corrupted — ignore
      }
    }
  }

  return { restore, save };
}
