import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Juegos',
};

export default function GamesPage() {
  return (
    <div className="px-8 pt-8">
      <h1 className="font-display text-4xl font-semibold tracking-tighter">Juegos</h1>
      <p className="mt-4 max-w-2xl text-text-secondary leading-relaxed">
        En CryptoDuels cada duelo termina siempre con un ganador y un perdedor. Nunca hay tablas ni
        empate. Los fondos siempre van al ganador.
      </p>
      <dl className="mt-8 grid gap-6 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-background-surface p-5">
          <dt className="font-display text-lg font-semibold text-foreground">Cara o cruz</dt>
          <dd className="mt-1 text-sm text-text-muted">
            Cuando el duelo se crea, la verificación verificable (VRF) asigna a cada jugador su
            valor. Nadie elige nada — los valores son siempre distintos. El resultado se decide al
            instante.
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-background-surface p-5">
          <dt className="font-display text-lg font-semibold text-foreground">Dados</dt>
          <dd className="mt-1 text-sm text-text-muted">
            Cada jugador recibe un dado por la VRF. Si ambos salen iguales, la VRF asigna un nuevo
            par de valores — hasta que los valores son distintos. Un duelo siempre tiene un ganador.
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-background-surface p-5">
          <dt className="font-display text-lg font-semibold text-foreground">Mayor / menor</dt>
          <dd className="mt-1 text-sm text-text-muted">
            La VRF asigna un número a cada jugador. Los valores son siempre distintos. Quien tenga
            el número más alto gana.
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-background-surface p-5">
          <dt className="font-display text-lg font-semibold text-foreground">Ajedrez</dt>
          <dd className="mt-1 text-sm text-text-muted">
            Se aplican las reglas del ajedrez. Si la partida termina en tablas, la función de
            verificación verificable (VRF) decide al ganador.
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-background-surface p-5">
          <dt className="font-display text-lg font-semibold text-foreground">Pong</dt>
          <dd className="mt-1 text-sm text-text-muted">
            El primero en llegar a 5 puntos gana. Si el reloj se agota y hay empate, comienza la
            muerte súbita: la pelota se acelera sin límite. Si tres minutos de muerte súbita no
            deciden nada, la VRF decide al ganador.
          </dd>
        </div>
      </dl>
    </div>
  );
}
