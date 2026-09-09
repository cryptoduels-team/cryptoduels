# DeFi Attack Patterns — Deep Dive

Reference for `defi-security` skill. Detailed code examples and analysis.

## 1. Reentrancy — All Variants

### Classic Single-Function Reentrancy

```solidity
// VULNERABLE: state updated AFTER external call
function withdrawVulnerable(uint256 amount) external {
    require(balances[msg.sender] >= amount);
    (bool ok,) = msg.sender.call{value: amount}(""); // external call FIRST
    require(ok);
    balances[msg.sender] -= amount; // state update AFTER — too late
}

// SECURE: CEI + nonReentrant
function withdraw(uint256 amount) external nonReentrant {
    if (balances[msg.sender] < amount) revert InsufficientBalance(...);
    balances[msg.sender] -= amount;        // effect BEFORE
    usdc.safeTransfer(msg.sender, amount); // interaction AFTER
    emit Withdrawn(msg.sender, amount);
}
```

### Cross-Function Reentrancy

Attacker re-enters a DIFFERENT function that reads stale state:

```solidity
// VULNERABLE: withdraw + getBalance are inconsistent during call
contract Vulnerable {
    mapping(address => uint256) public balances;

    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount);
        (bool ok,) = msg.sender.call{value: amount}("");
        // During this call, attacker calls createDuel()
        // which reads balances[attacker] — still shows old value!
        require(ok);
        balances[msg.sender] -= amount;
    }

    function createDuel(uint256 amount) external {
        require(balances[msg.sender] >= amount); // reads stale balance
        balances[msg.sender] -= amount;
        // ... creates duel with "phantom" balance
    }
}
```

**Mitigacion**: `nonReentrant` en TODAS las funciones que modifican o leen balances criticos. En CryptoDuels, `withdraw()` y `createDuel()` deben tener el guard.

### Read-Only Reentrancy

View functions retornan datos inconsistentes durante una llamada externa. Afecta protocolos que integran con CryptoDuels (si leen `balanceOf(vault)` durante una operacion).

**Relevancia CryptoDuels**: Baja (no somos un building block para otros protocolos), pero documentado para awareness.

## 2. Flash Loan Amplification

### Anatomia de un Flash Loan Attack

```
1. Borrow $10M USDC via flash loan (0 collateral)
2. Manipulate target protocol (swap, deposit, vote, exploit)
3. Extract profit
4. Repay $10M + fee
5. Net profit: extracted value - flash loan fee
```

### Caso Real: MakinaFi (Enero 2026)

$4.1M robados via flash loan + MEV bot en BSC. El atacante:
1. Flash loan de USDT
2. Manipulo pool de liquidez
3. Ejecuto arbitraje
4. Repago en el mismo bloque

### Por que CryptoDuels es Resistente

```solidity
// deposit() requiere transferencia REAL de tokens
function deposit(uint256 amount) external whenNotPaused {
    if (amount == 0) revert ZeroAmount();
    usdc.safeTransferFrom(msg.sender, address(this), amount);
    balances[msg.sender] += amount;
    emit Deposited(msg.sender, amount);
}

// No hay forma de "inflar" balance sin transferencia real
// Flash loan no ayuda: depositar + crear duel + resolver todo
// en un bloque es imposible (VRF callback es asincrono)
```

**Barrera critica**: VRF callback es asincrono (siguiente bloque minimo). Un flash loan debe repagarse en el mismo bloque. No hay forma de completar duel + extraer profit + repagar en una TX.

## 3. Front-Running y MEV en Ronin

### Sandwich Attack Pattern

```
1. Attacker ve TX pendiente en mempool
2. Inserta TX antes (front-run) — compra token
3. TX victima ejecuta (mueve precio)
4. Inserta TX despues (back-run) — vende token con profit
```

### Relevancia para CryptoDuels

No hay swaps de tokens, asi que sandwich clasico no aplica. Pero:

- **createDuel front-running**: Un operador malicioso podria ver una TX de `createDuel` pendiente y front-runearla con otra. Mitigacion: solo el OPERATOR_ROLE puede llamar `createDuel`, y es nuestro backend.
- **cancelDuel timing**: Un jugador podria intentar cancelar justo antes de que el VRF callback llegue. Mitigacion: check `duel.status == ACTIVE` en callback, check timeout en cancel.

### Mitigacion Ronin-Especifica

Ronin tiene finality rapida (~3s blocks) y mempool menos expuesto que Ethereum mainnet. El riesgo MEV es menor pero no cero.

```solidity
// Operator-only guard previene front-running externo
function createDuel(
    address player1,
    address player2,
    uint8 tierId
) external onlyRole(OPERATOR_ROLE) whenNotPaused {
    // Solo nuestro backend puede crear duelos
    // Front-running requeriria comprometer el operator key
}
```

## 4. Griefing Patterns

### DoS via Unbounded Loop

```solidity
// VULNERABLE: loop sin limite
function cancelAllExpiredDuels() external {
    for (uint256 i = 0; i < activeDuelIds.length; i++) {
        // Si hay 10,000 duels activos → out of gas
        _cancelDuel(activeDuelIds[i]);
    }
}

// SECURE: batch con limite
function cancelExpiredDuels(uint256[] calldata duelIds) external {
    if (duelIds.length > 50) revert BatchTooLarge();
    for (uint256 i = 0; i < duelIds.length; i++) {
        _cancelDuel(duelIds[i]);
    }
}
```

### DoS via Revert en Receiver

Si el receptor de fondos es un contrato que reverts en `receive()`:

```solidity
// VULNERABLE: push pattern — si recipient reverts, nadie cobra
function distributeWinnings(address winner, uint256 amount) internal {
    (bool ok,) = winner.call{value: amount}("");
    require(ok); // si winner es un contrato que reverts → DoS
}

// SECURE: pull pattern (CryptoDuels usa esto)
// Acreditar en mapping, jugador retira cuando quiera
function _resolveWinner(address winner, uint256 prize) internal {
    balances[winner] += prize; // solo estado interno
    emit DuelResolved(duelId, winner, prize);
}
```

**CryptoDuels**: Usa pull pattern. `_fulfillRandomSeed` acredita en `balances[]`. El jugador llama `withdraw()` por separado. Ningun revert externo puede bloquear la resolucion.

## 5. Access Control Patterns

### Role Escalation

```solidity
// VULNERABLE: cualquiera puede darse admin
function setAdmin(address newAdmin) external {
    admin = newAdmin; // sin check!
}

// SECURE: OZ AccessControl (CryptoDuels)
// Solo DEFAULT_ADMIN_ROLE puede grantRole/revokeRole
// OPERATOR_ROLE tiene scope limitado: solo createDuel
```

### Scope de Roles en CryptoDuels

| Rol | Puede | No Puede |
|-----|-------|----------|
| DEFAULT_ADMIN_ROLE | grantRole, revokeRole, upgrade, pause, setFeeOps, setGameResolver | withdraw de fondos de usuarios |
| OPERATOR_ROLE | createDuel | withdraw, upgrade, pause, setFee, grantRole |
| Player (sin rol) | deposit, withdraw, cancelDuel (propios) | createDuel, admin functions |

### Principio de Menor Privilegio

El operator solo necesita crear duelos. Si la wallet operator se compromete, el atacante puede:
- Crear duelos fraudulentos (matchear jugadores con bots)
- NO puede retirar fondos (no tiene withdraw)
- NO puede upgradar el contrato
- NO puede pausar

**Mitigacion adicional**: Rate-limit on-chain (max N duelos por bloque por operator).
