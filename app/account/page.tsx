"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

export default function AccountPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "signup") setMode("signup");
    supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user) return;
      if (params.get("next") === "tools") { router.replace("/tools"); return; }
      const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", user.id).maybeSingle();
      if (profile?.username) router.replace("/profile/" + encodeURIComponent(profile.username));
      else router.replace("/account/settings");
    });
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) { setNotice("Supabase не настроен. Проверьте переменные окружения."); return; }
    setSaving(true);
    const result = mode === "signin"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (result.error) setNotice(result.error.message);
    else if (mode === "signup" && !result.data.session) setNotice("Аккаунт создан. Подтвердите email по ссылке из письма, затем войдите.");
    else if (result.data.user) {
      const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", result.data.user.id).maybeSingle();
      router.replace(profile?.username ? "/profile/" + encodeURIComponent(profile.username) : "/account/settings");
    }
    setSaving(false);
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools">Все разделы</a><a href="/feed">Лента</a></nav></header>
    <section className="tool-content account-content">
      <div className="tool-eyebrow">THE DOUBLE / АККАУНТ</div><h1>Вход и регистрация</h1>
      {!supabase && <div className="tool-warning"><strong>Supabase не подключён</strong><p>Проверьте переменные окружения Supabase.</p></div>}
      <form className="tool-panel" onSubmit={submit}>
        <div className="tool-tabs"><button type="button" className={mode === "signin" ? "selected" : ""} onClick={() => {setMode("signin");setNotice("");}}>Вход</button><button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => {setMode("signup");setNotice("");}}>Регистрация</button></div>
        {mode === "signup" && <p className="tool-intro">Создайте аккаунт, чтобы общаться, делиться идеями и пользоваться всеми возможностями The Double.</p>}
        <label className="tool-field"><span>Email</span><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label className="tool-field"><span>Пароль</span><input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={e => setPassword(e.target.value)}/></label>
        <button className="tool-primary tool-wide" disabled={!supabase || saving}>{saving ? "Подождите…" : mode === "signin" ? "Войти" : "Создать аккаунт"}</button>
        <p className="tool-status" aria-live="polite">{notice || "Пароль должен содержать не менее 8 символов."}</p>
      </form>
    </section>
  </main>;
}
