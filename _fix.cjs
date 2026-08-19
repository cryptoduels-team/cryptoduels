import fs from "fs";
const f = "Y:\\\\cryptoduels\\\\specs\\\\step-definitions\\\\auth\\\\auth-balance.steps.ts";
let content = fs.readFileSync(f, "utf8");

// Find function safeAddress and replace it entirely
const startIdx = content.indexOf("function safeAddress");
if (startIdx === -1) { console.log("NOT FOUND"); process.exit(1); }

// Find the closing brace
let braceCount = 0;
let foundOpen = false;
let endIdx = -1;
for (let i = startIdx; i < content.length; i++) {
  if (content[i] === "{") { braceCount++; foundOpen = true; }
  if (content[i] === "}") { braceCount--; }
  if (foundOpen && braceCount === 0) { endIdx = i; break; }
}

console.log("Function range:", startIdx, "to", endIdx);
console.log("Old function:", JSON.stringify(content.substring(startIdx, endIdx + 1)));

const newFunc = `function safeAddress(world: BDDWorld, label: string): string {
  if (label.startsWith("0x")) return label;
  return "0x" + label.padEnd(40, "0");
}
`;
content = content.substring(0, startIdx) + newFunc + content.substring(endIdx + 1);
fs.writeFileSync(f, content, "utf8");
console.log("Fixed!");

// Verify
const verify = fs.readFileSync(f, "utf8");
const vLines = verify.split("\\n");
for (let i = 15; i < 25 && i < vLines.length; i++) {
  console.log("Line " + (i+1) + ": " + vLines[i]);
}
