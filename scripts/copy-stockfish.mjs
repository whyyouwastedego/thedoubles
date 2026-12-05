import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const packageRoot = resolve(process.cwd(), "node_modules/stockfish");
const engine = "stockfish-19-lite-single";
const candidates = [
  resolve(packageRoot, "bin"),
  packageRoot
];
const source = candidates.find((dir) =>
  existsSync(resolve(dir, engine + ".js")) &&
  existsSync(resolve(dir, engine + ".wasm"))
);

if (!source) {
  throw new Error("Stockfish lite single-threaded browser assets were not found in node_modules/stockfish.");
}

const destination = resolve(process.cwd(), "public/stockfish");
mkdirSync(destination, { recursive: true });
copyFileSync(resolve(source, engine + ".js"), resolve(destination, engine + ".js"));
copyFileSync(resolve(source, engine + ".wasm"), resolve(destination, engine + ".wasm"));

const license = resolve(packageRoot, "Copying.txt");
if (!existsSync(license)) {
  throw new Error("Stockfish GPL license file Copying.txt is missing from the npm package.");
}
copyFileSync(license, resolve(destination, "Copying.txt"));

writeFileSync(
  resolve(destination, "SOURCE.txt"),
  [
    "Stockfish.js 19.0.1 — lite single-threaded WebAssembly build",
    "Engine JavaScript and WASM files are copied unmodified from the stockfish npm package.",
    "License: GNU General Public License v3 (GPL-3.0). See Copying.txt.",
    "Stockfish.js source: https://github.com/nmrugg/stockfish.js/tree/v19.0.1",
    "Stockfish engine source: https://github.com/official-stockfish/Stockfish",
    "Package: https://www.npmjs.com/package/stockfish/v/19.0.1",
    ""
  ].join("\n"),
  "utf8"
);

console.log("Copied Stockfish 19 browser engine, GPL license, and source notices to public/stockfish.");
