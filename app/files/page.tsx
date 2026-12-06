"use client";

import { useState } from "react";
import DoubleLogo from "../../components/brand/DoubleLogo";

const MAGIC = new TextEncoder().encode("TDOUBLE1");
const ITERATIONS = 310000;

function join(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  parts.forEach((part) => { out.set(part, offset); offset += part.length; });
  return out;
}

function download(data: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer], { type: "application/octet-stream" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function deriveKey(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: saltBuffer, iterations: ITERATIONS, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export default function FilesPage() {
  const [mode, setMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function processFile() {
    if (!file || !password) { setNotice("Выберите файл и введите пароль."); return; }
    setBusy(true);
    setNotice("");
    try {
      if (mode === "encrypt") {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const name = new TextEncoder().encode(file.name);
        if (name.length > 65535) throw new Error("Слишком длинное имя файла");
        const header = join([MAGIC, salt, iv, new Uint8Array([name.length >> 8, name.length & 255]), name]);
        const key = await deriveKey(password, salt);
        const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header, tagLength: 128 }, key, await file.arrayBuffer()));
        download(join([header, encrypted]), file.name + ".tdf");
        setNotice("Файл зашифрован и сохранён.");
      } else {
        const data = new Uint8Array(await file.arrayBuffer());
        if (data.length < 54 || !MAGIC.every((byte, index) => data[index] === byte)) throw new Error("Формат файла не распознан.");
        const salt = data.slice(8, 24);
        const iv = data.slice(24, 36);
        const nameLength = data[36] * 256 + data[37];
        const headerEnd = 38 + nameLength;
        if (headerEnd + 16 > data.length) throw new Error("Повреждённый файл.");
        const header = data.slice(0, headerEnd);
        const name = new TextDecoder("utf-8", { fatal: true }).decode(data.slice(38, headerEnd));
        const key = await deriveKey(password, salt);
        const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: header, tagLength: 128 }, key, data.slice(headerEnd)));
        download(plain, name || file.name.replace(/\\.tdf$/i, ""));
        setNotice("Файл расшифрован. Целостность проверена.");
      }
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "OperationError" ? "Неверный пароль или файл повреждён." : error instanceof Error ? error.message : "Операция не выполнена.");
    } finally { setBusy(false); }
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools/cryptography">← Криптография</a><a href="/keys">Генератор ключей</a></nav></header>
    <section className="tool-content">
      <div className="tool-eyebrow">ИНСТРУМЕНТЫ / AES-256-GCM</div>
      <h1>Шифрование файлов</h1>
      <p className="tool-intro">Защищайте файлы паролем с помощью AES-256-GCM. Обработка выполняется локально в браузере.</p>
      <div className="tool-panel">
        <div className="tool-tabs"><button className={mode === "encrypt" ? "selected" : ""} onClick={() => {setMode("encrypt");setNotice("");}}>Зашифровать</button><button className={mode === "decrypt" ? "selected" : ""} onClick={() => {setMode("decrypt");setNotice("");}}>Расшифровать</button></div>
        <label className="tool-field"><span>Файл</span><input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
        {file && <p className="tool-file-info">{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
        <label className="tool-field"><span>Пароль</span><input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Введите надёжный пароль" /></label>
        <button className="tool-primary tool-wide" disabled={busy || !file || !password} onClick={processFile}>{busy ? "Обработка…" : mode === "encrypt" ? "Зашифровать и скачать" : "Расшифровать и скачать"}</button>
        <p className="tool-status" aria-live="polite">{notice || "Формат .tdf хранит соль, nonce и имя файла; целостность проверяется тегом GCM."}</p>
      </div>
      <aside className="tool-warning"><strong>Важно</strong><p>Потерянный пароль восстановить нельзя. Используйте уникальный пароль и храните резервную копию. Большие файлы могут требовать много оперативной памяти.</p></aside>
    </section>
  </main>;
}
