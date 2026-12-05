"use client";

import { useEffect, useRef, useState } from "react";
import DoubleLogo from "../../components/brand/DoubleLogo";

export default function DecryptPage() {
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
        if (!markupResponse.ok || !scriptResponse.ok) throw new Error("Не удалось загрузить дешифратор.");
        const [markup, scriptText] = await Promise.all([markupResponse.text(), scriptResponse.text()]);
        if (cancelled || !mountRef.current) return;
        mountRef.current.innerHTML = markup;
        const script = document.createElement("script");
        script.textContent = scriptText;
        mountRef.current.appendChild(script);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ошибка загрузки.");
      }
    }
    mountLegacyApp();
    return () => { cancelled = true; if (mountRef.current) mountRef.current.innerHTML = ""; };
  }, []);

  if (error) return <main role="alert" style={{ padding: 24 }}>{error}</main>;
  return <div ref={mountRef} />;
}
