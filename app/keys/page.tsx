"use client";

import { useMemo, useState } from "react";
import DoubleLogo from "../../components/brand/DoubleLogo";

type KeySize = 128 | 192 | 256;
type KeyFormat = "base64" | "hex";

function makeKey(size: KeySize, format: KeyFormat) {
  const bytes = crypto.getRandomValues(new Uint8Array(size / 8));
  if (format === "hex") {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export default function KeysPage() {
  const [size, setSize] = useState<KeySize>(256);
  const [format, setFormat] = useState<KeyFormat>("base64");
  const [key, setKey] = useState(() => makeKey(256, "base64"));
  const [notice, setNotice] = useState("");

  const details = useMemo(() => ({
    bytes: size / 8,
    bits: size,
    format: format === "hex" ? "HEX" : "Base64URL",
  }), [size, format]);

  function regenerate(nextSize = size, nextFormat = format) {
    setKey(makeKey(nextSize, nextFormat));
    setNotice("Создан новый случайный ключ");
  }

  function changeSize(value: string) {
    const next = Number(value) as KeySize;
    setSize(next);
    regenerate(next, format);
  }

  function changeFormat(value: string) {
    const next = value as KeyFormat;
    setFormat(next);
    regenerate(size, next);
  }

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(key);
      setNotice("Ключ скопирован");
    } catch {
      setNotice("Не удалось скопировать. Выделите ключ и скопируйте вручную.");
    }
  }

  function saveKey() {
    const file = new Blob([key + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `the-double-key-${size}-${format}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice("Файл ключа сохранён");
  }

  return (
    <main className="keys-page">
      <header className="keys-topbar">
        <a className="keys-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a>
        <nav aria-label="Навигация"><a href="/tools/cryptography">← Криптография</a></nav>
      </header>

      <section className="keys-content">
        <div className="keys-eyebrow">ИНСТРУМЕНТЫ / ГЕНЕРАТОРЫ</div>
        <h1>Генератор ключей</h1>
        <p className="keys-intro">Создавайте стойкие случайные ключи прямо в браузере для своих проектов и аккаунтов. Ключ не отправляется на сервер.</p>

        <div className="keys-panel">
          <div className="keys-options">
            <label>
              <span>Длина ключа</span>
              <select value={size} onChange={(event) => changeSize(event.target.value)}>
                <option value="256">256 бит — рекомендуется</option>
                <option value="192">192 бита</option>
                <option value="128">128 бит</option>
              </select>
            </label>
            <label>
              <span>Формат</span>
              <select value={format} onChange={(event) => changeFormat(event.target.value)}>
                <option value="base64">Base64URL</option>
                <option value="hex">HEX</option>
              </select>
            </label>
          </div>

          <div className="keys-output-head">
            <span>СГЕНЕРИРОВАННЫЙ КЛЮЧ</span>
            <span>{details.bits} BIT · {details.bytes} BYTES · {details.format}</span>
          </div>
          <textarea className="keys-value" aria-label="Сгенерированный ключ" value={key} readOnly spellCheck={false} />
          <div className="keys-actions">
            <button className="keys-primary" onClick={() => regenerate()}>↻ Создать новый ключ</button>
            <button onClick={copyKey}>Скопировать</button>
            <button onClick={saveKey}>Скачать .txt</button>
          </div>
          <p className="keys-notice" aria-live="polite">{notice || "Каждое нажатие создаёт новый ключ из криптографического генератора браузера."}</p>
        </div>

        <aside className="keys-warning">
          <strong>Важно: храните ключ в безопасном месте.</strong>
          <p>Потерянный ключ нельзя восстановить. Не отправляйте его посторонним и не храните в открытом доступе. Для AES-256-GCM в The Double используйте этот ключ как пароль шифрования.</p>
        </aside>
        <div className="keys-footnote">Генерация выполняется через Web Crypto API · crypto.getRandomValues()</div>
      </section>
    </main>
  );
}

