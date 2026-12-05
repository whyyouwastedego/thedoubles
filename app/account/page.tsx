"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export default function AccountPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [notice, setNotice] = useState("");
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email || ""));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUserEmail(session?.user?.email || ""));
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) { setNotice("Сервис аккаунтов ещё не настроен. Добавьте переменные Supabase в окружение."); return; }
    setNotice("Выполняется запрос…");
    const result = mode === "signin"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    setNotice(result.error ? result.error.message : mode === "signup" ? "Аккаунт создан. Проверьте почту для подтверждения регистрации." : "Вход выполнен.");
    if (!result.error && mode === "signin") setUserEmail(result.data.user?.email || "");
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUserEmail("");
    setNotice("Вы вышли из аккаунта.");
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/">THE DOUBLE</a><nav><a href="/">← На главную</a><a href="/library">Библиотека</a></nav></header>
    <section className="tool-content">
      <div className="tool-eyebrow">THE DOUBLE / АККАУНТ</div>
      <h1>Личный кабинет</h1>
      {!supabase ? <div className="tool-warning"><strong>Подключение базы данных не завершено</strong><p>Нужны NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY в переменных окружения Vercel.</p></div> : null}
      {userEmail ? <div className="tool-panel"><p>Вы вошли как <strong>{userEmail}</strong></p><div className="tool-actions"><a className="tool-primary" href="/library">Открыть библиотеку</a><button onClick={signOut}>Выйти</button></div><p className="tool-status" aria-live="polite">{notice}</p></div> :
      <form className="tool-panel" onSubmit={submit}>
        <div className="tool-tabs"><button type="button" className={mode === "signin" ? "selected" : ""} onClick={() => {setMode("signin");setNotice("");}}>Вход</button><button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => {setMode("signup");setNotice("");}}>Регистрация</button></div>
        <label className="tool-field"><span>Email</span><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="tool-field"><span>Пароль</span><input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="tool-primary tool-wide" disabled={!supabase}>{mode === "signin" ? "Войти" : "Создать аккаунт"}</button>
        <p className="tool-status" aria-live="polite">{notice || "Пароль должен содержать не менее 8 символов."}</p>
      </form>}
    </section>
  </main>;
}
