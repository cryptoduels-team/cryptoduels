const fs = require('fs');
const path = 'Y:/cryptoduels/apps/web/src/lobby/ui/LobbyContent.test.tsx';
console.log('File exists:', fs.existsSync(path));
if (fs.existsSync(path)) {
  const content = fs.readFileSync(path, 'utf8');
  console.log('Length:', content.length);
}