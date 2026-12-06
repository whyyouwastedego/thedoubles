"use client";

import { useState } from "react";
import DoubleLogo from "../../components/brand/DoubleLogo";

const sets = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/|~",
};

function randomIndex(max: number) {
  const limit = Math.floor(256 / max) * max;
  const bytes = new Uint8Array(1);
  do { crypto.getRandomValues(bytes); } while (bytes[0] >= limit);
  return bytes[0] % max;
}

function createPassword(length: number, enabled: (keyof typeof sets)[]) {
  const pool = enabled.map((key) => sets[key]).join("");
  if (!pool) throw new Error("Выберите хотя бы один набор символов");
  const chars = enabled.map((key) => sets[key][randomIndex(sets[key].length)]);
  while (chars.length < length) chars.push(pool[randomIndex(pool.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export default function PasswordPage() {
  const [length, setLength] = useState(24);
  const [enabled, setEnabled] = useState<(keyof typeof sets)[]>(["upper", "lower", "numbers", "symbols"]);
  const [password, setPassword] = useState(() => createPassword(24, ["upper", "lower", "numbers", "symbols"]));
  const [notice, setNotice] = useState("");
  const labels: Record<keyof typeof sets, string> = { upper: "Заглавные A–Z", lower: "Строчные a–z", numbers: "Цифры 0–9", symbols: "Спецсимволы" };

  function toggle(key: keyof typeof sets) {
    const next = enabled.includes(key) ? enabled.filter((item) => item !== key) : [...enabled, key];
    setEnabled(next);
    if (next.length) setPassword(createPassword(length, next));
  }

  async function copy() {
    try { await navigator.clipboard.writeText(password); setNotice("Пароль скопирован"); }
    catch { setNotice("Не удалось скопировать пароль"); }
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools/cryptography">← Криптография</a><a href="/keys">Генератор ключей</a></nav></header>
    <section className="tool-content">
      <div className="tool-eyebrow">ИНСТРУМЕНТЫ / ДОСТУП</div>
      <h1>Генератор паролей</h1>
      <p className="tool-intro">Создавайте случайные пароли с помощью встроенного генератора случайных чисел браузера. Пароли не отправляются на сервер.</p>
      <div className="tool-panel">
        <label className="tool-label">Длина <strong>{length} символов</strong><input type="range" min="8" max="128" value={length} onChange={(e) => { const n=Number(e.target.value); setLength(n); if(enabled.length) setPassword(createPassword(n,enabled)); }} /></label>
        <div className="tool-checks">{(Object.keys(sets) as (keyof typeof sets)[]).map((key) => <label key={key}><input type="checkbox" checked={enabled.includes(key)} onChange={() => toggle(key)} />{labels[key]}</label>)}</div>
        <textarea className="tool-output" value={password} readOnly aria-label="Сгенерированный пароль" />
        <div className="tool-actions"><button className="tool-primary" onClick={() => { if(enabled.length) { setPassword(createPassword(length,enabled)); setNotice("Создан новый пароль"); } }}>↻ Сгенерировать</button><button onClick={copy}>Скопировать</button></div>
        <p className="tool-status" aria-live="polite">{notice || "Выберите длину и наборы символов."}</p>
      </div>
      <p className="tool-footnote">Используется Web Crypto API · crypto.getRandomValues() · равномерный выбор символов</p>
    </section>
  </main>;
}
