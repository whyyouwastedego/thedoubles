"use client";

import DoubleLogo from "../../components/brand/DoubleLogo";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

type Profile = { username: string; display_name: string; avatar_url: string | null };

export default function AccountPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [notice, setNotice] = useState("");
  const [userId, setUserId] = useState("");
  const [profile, setProfile] = useState<Profile>({ username: "", display_name: "", avatar_url: null });
  const [saving, setSaving] = useState(false);

  async function loadProfile(id: string) {
    if (!supabase) return;
    const { data } = await supabase.from("profiles").select("username,display_name,avatar_url").eq("user_id", id).maybeSingle();
    if (data) setProfile(data as Profile);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "signup") setMode("signup");
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user && params.get("next") === "tools") { router.replace("/tools"); return; }
      if (user) {
        setEmail(user.email || "");
        setUserId(user.id);
        loadProfile(user.id);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (user && params.get("next") === "tools") { router.replace("/tools"); return; }
      setEmail(user?.email || "");
      setUserId(user?.id || "");
      if (user) setTimeout(() => loadProfile(user.id), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) { setNotice("Supabase не настроен. Проверьте переменные окружения Vercel."); return; }
    setSaving(true);
    const result = mode === "signin"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (result.error) setNotice(result.error.message);
    else if (mode === "signup" && !result.data.session) setNotice("Аккаунт создан. Подтвердите email по ссылке из письма, затем войдите.");
    else {
      const user = result.data.user;
      if (user) {
        setUserId(user.id);
        await loadProfile(user.id);
        setNotice("Вход выполнен. Заполните профиль и сохраните его.");
      }
    }
    setSaving(false);
  }

  async function signOut() {
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.auth.signOut();
    if (error) setNotice("Не удалось выйти: " + error.message);
    else { setUserId(""); setPassword(""); setProfile({ username: "", display_name: "", avatar_url: null }); setNotice("Вы вышли из аккаунта."); router.replace("/account"); }
    setSaving(false);
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !userId) return;
    setSaving(true);
    const { error } = await supabase.from("profiles").upsert({
      user_id: userId, username: profile.username.trim(),
      display_name: profile.display_name.trim(), avatar_url: profile.avatar_url,
    }, { onConflict: "user_id" });
    if (error) setNotice(error.message);
    else router.push("/tools");
    setSaving(false);
  }

  async function uploadAvatar(file?: File) {
    if (!supabase || !userId || !file) return;
    if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) { setNotice("Поддерживаются JPG, PNG, WebP и GIF."); return; }
    if (file.size > 3 * 1024 * 1024) { setNotice("Размер аватара не должен превышать 3 МБ."); return; }
    setSaving(true);
    const path = userId + "/" + Date.now() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (error) setNotice(error.message);
    else {
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      setProfile(p => ({ ...p, avatar_url: data.publicUrl }));
      setNotice("Аватар загружен. Нажмите «Сохранить профиль».");
    }
    setSaving(false);
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/" aria-label="THE DOUBLE"><DoubleLogo style={{ height: 30, color: "var(--chrome)" }} /></a><nav><a href="/tools">Все разделы</a><a href="/decrypt">Дешифратор</a><a href="/keys">Генератор ключей</a><a href="/passwords">Пароли</a><a href="/files">Файлы</a><a href="/library">Библиотека</a><a href="/chats">Сообщения</a><a href="/board">Доска</a></nav></header>
    <section className="tool-content account-content">
      <div className="tool-eyebrow">THE DOUBLE / АККАУНТ</div>
      <h1>{userId ? "Настройка профиля" : "Вход и регистрация"}</h1>
      {!supabase && <div className="tool-warning"><strong>Supabase не подключён</strong><p>Проверьте переменные окружения Supabase в Vercel.</p></div>}
      {userId ? <div className="tool-panel profile-panel">
        <div className="profile-heading"><div className="profile-avatar">{profile.avatar_url ? <img src={profile.avatar_url} alt="Аватар пользователя"/> : <span>{(profile.display_name || email).slice(0,1).toUpperCase()}</span>}</div><div><h2>{profile.display_name || "Новый участник"}</h2><p>{email}</p></div></div>
        <form onSubmit={saveProfile}>
          <label className="tool-field"><span>Имя пользователя (уникальное)</span><input required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" value={profile.username} onChange={e => setProfile(p => ({...p, username:e.target.value}))}/></label>
          <label className="tool-field"><span>Отображаемое имя</span><input required maxLength={48} value={profile.display_name} onChange={e => setProfile(p => ({...p, display_name:e.target.value}))}/></label>
          <label className="tool-field"><span>Аватар (JPG, PNG, WebP · до 3 МБ)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => uploadAvatar(e.target.files?.[0])}/></label>
          <button className="tool-primary tool-wide" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить профиль"}</button>
          <button type="button" className="tool-secondary tool-wide profile-signout" disabled={saving} onClick={signOut}>Выйти из аккаунта</button>
        </form>
      </div> : <form className="tool-panel" onSubmit={submit}>
        <div className="tool-tabs"><button type="button" className={mode === "signin" ? "selected" : ""} onClick={() => {setMode("signin");setNotice("");}}>Вход</button><button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => {setMode("signup");setNotice("");}}>Регистрация</button></div>
        {mode === "signup" && <p className="tool-intro">Создайте аккаунт, чтобы общаться, делиться идеями и пользоваться всеми возможностями TheDouble.</p>}
        <label className="tool-field"><span>Email</span><input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label className="tool-field"><span>Пароль</span><input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={e => setPassword(e.target.value)}/></label>
        <button className="tool-primary tool-wide" disabled={!supabase || saving}>{saving ? "Подождите…" : mode === "signin" ? "Войти" : "Создать аккаунт"}</button>
        <p className="tool-status" aria-live="polite">{notice || "Пароль должен содержать не менее 8 символов."}</p>
      </form>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
