# RPS Commit-Reveal — Ejemplo Completo (gameType 4)

> La lógica de victoria `(c2 + 1) % 3 == c1` es idéntica al VRF-instant de
> `add-game/references/rps-example.md`. La diferencia es el flujo de 2 fases.

```typescript
// apps/web/src/games/rock-paper-scissors-cr/config.ts
import type { CommitRevealPlugin } from "../types";
import { RPSChoiceSelector } from "./ChoiceSelector";
import { RPSRevealAnimation } from "./RevealAnimation";
import { HandFist } from "@phosphor-icons/react";

export const rockPaperScissorsCommitReveal: CommitRevealPlugin = {
  id: 4, // gameType 4 — gameType 3 es VRF-instant RPS
  type: "commit-reveal",
  name: "Piedra/Papel/Tijera",
  description: "Elige tu arma — queda oculta hasta que ambos revelen.",
  icon: HandFist,
  rules: "Piedra gana a Tijera, Tijera gana a Papel, Papel gana a Piedra.",
  choiceLabels: ["Piedra", "Papel", "Tijera"],
  ChoiceSelector: RPSChoiceSelector,
  RevealAnimation: RPSRevealAnimation,
  determineWinner(c1, c2) {
    if (c1 === c2) return "tie";
    return (c2 + 1) % 3 === c1 ? 1 : 2;
  },
};
```

## GamePlugin Interface Extendida

```typescript
// apps/web/src/games/types.ts — agrega junto a GamePlugin existente

interface CommitRevealPlugin extends Omit<GamePlugin, "interpretResult"> {
  type: "commit-reveal";
  ChoiceSelector: React.ComponentType<ChoiceSelectorProps>;
  RevealAnimation: React.ComponentType<RevealAnimationProps>;
  // Debe producir resultados idénticos a CommitRevealResolver._resolve()
  determineWinner: (choice1: number, choice2: number) => 1 | 2 | "tie";
  choiceLabels: string[]; // ["Rock", "Paper", "Scissors"]
}

interface ChoiceSelectorProps {
  onSelect: (choice: number) => void;
  disabled: boolean; // true mientras tx de commit está en vuelo
}

interface RevealAnimationProps {
  myChoice: number; opponentChoice: number;
  winner: 1 | 2 | "tie"; isPlayer1: boolean; onComplete: () => void;
}
```
