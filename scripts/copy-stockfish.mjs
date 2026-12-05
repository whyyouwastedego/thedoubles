import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const engine = "stockfish-19-lite-single";
const candidates = [
  resolve(process.cwd(), "node_modules/stockfish/bin"),
  resolve(process.cwd(), "node_modules/stockfish")
];
const source = candidates.find((dir) =>
  existsSync(resolve(dir, engine + ".js")) && existsSync(resolve(dir, engine + ".wasm"))
);

if (!source) {
  throw new Error("Stockfish lite single-threaded browser assets were not found in node_modules/stockfish.");
}

const destination = resolve(process.cwd(), "public/stockfish");
mkdirSync(destination, { recursive: true });
copyFileSync(resolve(source, engine + ".js"), resolve(destination, engine + ".js"));
copyFileSync(resolve(source, engine + ".wasm"), resolve(destination, engine + ".wasm"));
console.log("Copied Stockfish 19 lite single-threaded browser engine to public/stockfish.");
