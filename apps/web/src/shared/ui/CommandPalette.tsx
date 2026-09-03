'use client';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClockCounterClockwiseIcon,
  GameControllerIcon,
  WalletIcon,
} from '@phosphor-icons/react/dist/ssr';
import { Command } from 'cmdk';
import { AnimatePresence, m } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { spring } from '@/shared/lib/motion';

interface PaletteItem {
  label: string;
  icon: React.ReactNode;
  path: string;
  shortcut?: string;
}

const ITEMS: PaletteItem[] = [
  {
    label: 'Lobby',
    icon: <GameControllerIcon size={18} weight="light" aria-hidden="true" />,
    path: '/lobby',
  },
  {
    label: 'Billetera',
    icon: <WalletIcon size={18} weight="light" aria-hidden="true" />,
    path: '/wallet',
  },
  {
    label: 'Historial',
    icon: <ClockCounterClockwiseIcon size={18} weight="light" aria-hidden="true" />,
    path: '/history',
  },
  {
    label: 'Depositar',
    icon: <ArrowDownIcon size={18} weight="light" aria-hidden="true" />,
    path: '/wallet/deposit',
  },
  {
    label: 'Retirar',
    icon: <ArrowUpIcon size={18} weight="light" aria-hidden="true" />,
    path: '/wallet/withdraw',
  },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const { push } = useRouter();

  useMountEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  });

  const go = (path: string) => {
    push(path);
    setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <m.div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />

          {/* Dialog */}
          <m.div
            className="fixed left-1/2 top-[20%] z-50 w-full max-w-[520px] -translate-x-1/2 px-4"
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -10 }}
            transition={spring.smooth}
          >
            <Command
              className="overflow-hidden rounded-xl border border-[var(--nav-border)] bg-[var(--nav-glass)] shadow-lg backdrop-blur-xl ring-2 ring-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
              label="Menú de comandos"
            >
              <Command.Input
                aria-controls="command-palette-list"
                aria-expanded={true}
                aria-haspopup="listbox"
                className="w-full border-b border-[var(--border-subtle)] bg-transparent px-4 py-3 text-[15px] text-foreground placeholder:text-text-dimmed focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                placeholder="¿Qué quieres hacer?"
              />

              <Command.List className="max-h-[300px] overflow-y-auto p-2" id="command-palette-list">
                <Command.Empty className="px-4 py-8 text-center text-sm text-text-dimmed">
                  Sin resultados
                </Command.Empty>

                <Command.Group
                  heading="Navegación"
                  className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-text-dimmed [&_[cmdk-group-heading]]:font-medium"
                >
                  {ITEMS.map((item) => (
                    <Command.Item
                      key={item.path}
                      value={item.label}
                      onSelect={() => go(item.path)}
                      className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-foreground data-[selected=true]:bg-accent/10 data-[selected=true]:text-accent"
                    >
                      <span className="shrink-0 text-text-dimmed data-[selected=true]:text-accent">
                        {item.icon}
                      </span>
                      <span className="flex-1">{item.label}</span>
                      {item.shortcut && (
                        <kbd className="rounded border border-border-subtle px-1.5 py-0.5 font-mono text-[10px] text-text-dimmed">
                          {item.shortcut}
                        </kbd>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              </Command.List>
            </Command>
          </m.div>
        </>
      )}
    </AnimatePresence>
  );
}
