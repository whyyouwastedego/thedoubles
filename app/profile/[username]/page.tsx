"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import DoubleLogo from "../../../components/brand/DoubleLogo";

type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null };
type Post = { id: string; user_id: string; content: string; created_at: string };

export default function PublicProfilePage() {
  const params = useParams<{ username: string }>();
  const username = decodeURIComponent(params.username || "");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [notice, setNotice] = useState("Загружаем профиль…");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setNotice("Supabase не подключён."); return; }
      const { data, error } = await supabase.from("profiles").select("user_id,username,display_name,avatar_url").eq("username", username).maybeSingle();
      if (!active) return;
      if (error || !data) { setNotice(error?.message || "Пользователь не найден."); return; }
      setProfile(data as Profile);
      const { data: rows, error: postError } = await supabase.from("posts").select("id,user_id,content,created_at").eq("user_id", data.user_id).order("created_at", {ascending:false}).limit(100);
      if (!active) return;
      if (postError) setNotice("Не удалось загрузить публикации: " + postError.message);
      else { setPosts((rows || []) as Post[]); setNotice(""); }
    }
    load();
    return () => { active = false; };
  }, [username]);

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/tools">Все разделы</a><a href="/account">Мой аккаунт</a></nav></header>
    <section className="tool-content feed-content">
      <div className="tool-eyebrow">THE DOUBLE / PROFILE</div>
      {profile ? <>
        <div className="tool-panel public-profile-head">
          <div className="public-profile-avatar">{profile.avatar_url ? <img src={profile.avatar_url} alt="Аватар"/> : (profile.display_name || "?").slice(0,1).toUpperCase()}</div>
          <div><h1>{profile.display_name}</h1><p>@{profile.username}</p><small>{posts.length} публикаций</small></div>
        </div>
        <h2 className="feed-section-title">Публикации</h2>
        <div className="feed-list">{posts.map(post => <article className="feed-post" key={post.id}>
          <div className="feed-post-date">{new Date(post.created_at).toLocaleString("ru-RU", {dateStyle:"medium",timeStyle:"short"})}</div>
          <p className="feed-post-content">{post.content}</p>
        </article>)}{posts.length === 0 && !notice && <p className="tool-empty">У пользователя пока нет публикаций.</p>}</div>
      </> : <h1>Профиль</h1>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
