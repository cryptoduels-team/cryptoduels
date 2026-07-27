#!/usr/bin/env node
// Patch hardhat-utils request.ts to add a cache-first layer before undici.
// This avoids undici's InvalidArgumentError on GitHub Actions runners.
//
// Usage: node patch-request.js <path-to-request-file>

"use strict";

const fs = require("fs");
const os = require("os");

if (process.argv.length < 3) {
  console.error("Usage: node patch-request.js <request-file path>");
  process.exit(1);
}

const targetFile = process.argv[2];
const content = fs.readFileSync(targetFile, "utf8");

// Skip if already patched
if (content.includes("HARDHAT_CACHE_OVERRIDE")) {
  console.log("Already patched, skipping");
  process.exit(0);
}

const lines = content.split("\n");
const patchedLines = [];
const cd = os.homedir() + "/.cache/hardhat-nodejs/compilers-v3/linux/amd64";
let injected = false;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];

  // Inject cache-first check right after the function signature line
  if (line.indexOf("export async function download") !== -1 && !injected) {
    // First push the function declaration line itself
    patchedLines.push(line);

    // Then inject the cache-check block inside the function body
    // Use require("path") inline since 'path' may not be imported in this file
    patchedLines.push(`// HARDHAT_CACHE_OVERRIDE: serve compilers from local cache`);
    patchedLines.push(`if (url.includes("list.json") || url.includes("solc-")) {`);
    patchedLines.push(`  var p = require("path");`);
    patchedLines.push(`  var fileName = url.split("/").pop();`);
    patchedLines.push(`  var cache = p.join('${cd}', fileName);`);
    patchedLines.push(`  if (fs.existsSync(cache)) {`);
    patchedLines.push(`    var destDir = p.dirname(destination);`);
    patchedLines.push(`    fs.mkdirSync(destDir, { recursive: true });`);
    patchedLines.push(`    fs.copyFileSync(cache, destination);`);
    patchedLines.push(`    return Promise.resolve();`);
    patchedLines.push(`  }`);
    patchedLines.push(`}`);

    injected = true;
    continue;
  }

  patchedLines.push(line);
}

if (injected) {
  fs.writeFileSync(targetFile, patchedLines.join("\n"));
  console.log("Injected cache-first check into " + targetFile);
} else {
  console.log("Could not find download function to inject into");
  process.exit(1);
}