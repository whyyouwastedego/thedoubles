"use client";

import { useEffect, useRef, useState } from "react";

export default function Home() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function mountLegacyApp() {
      try {
        const [markupResponse, scriptResponse] = await Promise.all([
          fetch("/legacy-content.html"),
          fetch("/legacy.js"),
        ]);
        if (!markupResponse.ok || !scriptResponse.ok) {
          throw new Error("Не удалось загрузить интерфейс приложения.");
        }

        const [markup, scriptText] = await Promise.all([
          markupResponse.text(),
          scriptResponse.text(),
        ]);
        if (cancelled || !mountRef.current) return;

        mountRef.current.innerHTML = markup;
        const script = document.createElement("script");
        script.textContent = scriptText;
        mountRef.current.appendChild(script);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Произошла ошибка загрузки.");
      }
    }

    mountLegacyApp();
    return () => {
      cancelled = true;
      if (mountRef.current) mountRef.current.innerHTML = "";
    };
  }, []);

  if (error) return <main role="alert" style={{ padding: 24 }}>{error}</main>;

  return <div ref={mountRef} />;
}
