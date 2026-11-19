# Optimistic Updates — Ejemplo completo con rollback

Patrón para mutaciones Web3 donde queremos feedback inmediato (UX)
pero necesitamos rollback si la tx falla.

> **Firma de callbacks (v5.100+):** onError(error, variables, onMutateResult, context) — 4 args.
> onSettled(data, error, variables, onMutateResult, context) — 5 args.
> context es MutationFunctionContext que incluye client: QueryClient.

## useWithdraw — Ejemplo completo



Patrón para mutaciones Web3 donde queremos feedback inmediato (UX)
pero necesitamos rollback si la tx falla.

## useWithdraw — Ejemplo completo

```ts
// wallet/hooks/use-withdraw.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { executeWithdraw } from "../api";

export function useWithdraw(address: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (amountUsdc: string) => executeWithdraw(address, amountUsdc),

    onMutate: async (amountUsdc: string) => {
      // 1. Cancelar refetches en vuelo para evitar overwrite del estado optimista
      await queryClient.cancelQueries({ queryKey: queryKeys.wallet.escrow(address) });
      await queryClient.cancelQueries({ queryKey: queryKeys.wallet.balance(address) });

      // 2. Snapshot de valores previos para rollback
      const previousEscrow = queryClient.getQueryData<string>(
        queryKeys.wallet.escrow(address)
      );
      const previousBalance = queryClient.getQueryData<string>(
        queryKeys.wallet.balance(address)
      );

      // 3. Update optimista — USDC como BigInt strings (NUNCA float)
      if (previousEscrow) {
        const updatedEscrow = (BigInt(previousEscrow) - BigInt(amountUsdc)).toString();
        queryClient.setQueryData(queryKeys.wallet.escrow(address), updatedEscrow);
      }
      if (previousBalance) {
        const updatedBalance = (BigInt(previousBalance) + BigInt(amountUsdc)).toString();
        queryClient.setQueryData(queryKeys.wallet.balance(address), updatedBalance);
      }

      // 4. Retornar context para rollback en onError
      return { previousEscrow, previousBalance };
    },

    onError: (_err, _vars, _onMutateResult, context) => {
      // Rollback: restaurar snapshots
      if (context?.previousEscrow !== undefined) {
        queryClient.setQueryData(
          queryKeys.wallet.escrow(address),
          context.previousEscrow
        );
      }
      if (context?.previousBalance !== undefined) {
        queryClient.setQueryData(
          queryKeys.wallet.balance(address),
          context.previousBalance
        );
      }
    },

    onSettled: () => {
      // Siempre revalidar tras mutación (success o error) — estado real del chain
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all });
    },
  });
}
```

## useDeposit — Optimistic update (escrow aumenta)

```ts
// wallet/hooks/use-deposit.ts
export function useDeposit(address: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (amountUsdc: string) => executeDeposit(address, amountUsdc),

    onMutate: async (amountUsdc: string) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.wallet.escrow(address) });

      const previousEscrow = queryClient.getQueryData<string>(
        queryKeys.wallet.escrow(address)
      );

      if (previousEscrow) {
        queryClient.setQueryData(
          queryKeys.wallet.escrow(address),
          (BigInt(previousEscrow) + BigInt(amountUsdc)).toString()
        );
      }

      return { previousEscrow };
    },

    onError: (_err, _vars, _onMutateResult, context) => {
      if (context?.previousEscrow !== undefined) {
        queryClient.setQueryData(queryKeys.wallet.escrow(address), context.previousEscrow);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance(address) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all });
    },
  });
}
```

## Reglas del patrón

1. **Siempre `cancelQueries` antes de `setQueryData`** — evita race condition con refetch en vuelo
2. **Snapshot previo en `onMutate`** — sin esto no hay rollback posible
3. **Retornar context** — TanStack pasa `context` a `onError` y `onSettled`
4. **`onSettled` siempre invalida** — garantiza estado real del servidor tras tx confirmada
5. **USDC como `string` BigInt** — jamás operar con `number` o `parseFloat`
6. **Optimistic solo para datos propios** — no optimizar datos del chain que otro jugador puede cambiar

---

## Snippet de SKILL.md — escrow-only (referencia rápida)

```ts
return useMutation({
  mutationFn: (amountUsdc: string) => executeWithdraw(address, amountUsdc),
  onMutate: async (amountUsdc) => {
    await queryClient.cancelQueries({ queryKey: queryKeys.wallet.escrow(address) });
    const previousEscrow = queryClient.getQueryData(queryKeys.wallet.escrow(address));
    if (previousEscrow) {
      queryClient.setQueryData(queryKeys.wallet.escrow(address),
        (BigInt(previousEscrow) - BigInt(amountUsdc)).toString());
    }
    return { previousEscrow };
  },
  // onError(error, variables, onMutateResult, context) — 4 args (v5.100+)
  onError: (_err, _vars, _onMutateResult, context) => {
    if (context?.previousEscrow)
      queryClient.setQueryData(queryKeys.wallet.escrow(address), context.previousEscrow);
  },
  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet.escrow(address) });
  },
});
```

> **Cuándo usar**: Si dato se muestra en múltiples lugares (header + modal + historial) → cache-level con `onMutate`/`onError`. Si se muestra en 1 lugar → `mutation.variables` + `isPending` directo.
