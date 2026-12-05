"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type UserProfile = { user_id: string; username: string; display_name: string; avatar_url: string | null; created_at: string };

export default function UsersPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [notice, setNotice] = useState("Загрузка пользователей…");
  useEffect(() => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    supabase.from("profiles").select("user_id,username,display_name,avatar_url,created_at").order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) setNotice(error.message);
        else { setUsers((data || []) as UserProfile[]); setNotice(""); }
      });
  }, []);
  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/">THE DOUBLE</a><nav><a href="/account">Мой профиль</a><a href="/">Главная</a></nav></header>
    <section className="tool-content users-content">
      <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div><h1>Пользователи</h1>
      <p className="tool-intro">Участники пространства TheDouble.</p>
      {notice && <p className="tool-status">{notice}</p>}
      <div className="users-grid">{users.map(user => <article className="user-card" key={user.user_id}>
        <div className="user-card-avatar">{user.avatar_url ? <img src={user.avatar_url} alt=""/> : <span>{(user.display_name || user.username).slice(0,1).toUpperCase()}</span>}</div>
        <div><h2>{user.display_name}</h2><p>@{user.username}</p></div>
      </article>)}</div>
    </section>
  </main>;
}
