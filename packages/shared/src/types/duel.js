export const DuelStatus = {
    PENDING: 0,
    ACTIVE: 1,
    RESOLVED: 2,
    CANCELLED: 3,
};
export const GameType = {
    COIN_FLIP: 0,
    DICE: 1,
    HIGHER_LOWER: 2,
    CHESS: 3,
    PONG: 4,
};
/** All instant game types — unified into a single queue */
export const INSTANT_GAME_TYPES = Object.freeze([
    GameType.COIN_FLIP,
    GameType.DICE,
    GameType.HIGHER_LOWER,
]);
/** All skill-based game types — each gets its own dedicated queue */
export const SKILL_GAME_TYPES = Object.freeze([GameType.CHESS, GameType.PONG]);
//# sourceMappingURL=duel.js.map