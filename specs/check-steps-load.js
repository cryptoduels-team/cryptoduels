try {
  require('./specs/step-definitions/game-resolution/chess-resolution-given-when.steps.ts');
  console.log('GIVEN-WHEN OK');
  require('./specs/step-definitions/game-resolution/chess-resolution-then-game.steps.ts');
  console.log('THEN-GAME OK');
  require('./specs/step-definitions/game-resolution/chess-resolution-then-anticheat.steps.ts');
  console.log('THEN-ANTICHEAT OK');
  console.log('ALL FILES LOADED OK');
} catch (err) {
  console.error('ERROR: ' + err.message);
  console.error('Stack: ' + err.stack);
}