"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Post = { id: string; user_id: string; content: string; created_at: string };
type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null };

export default function FeedPage() {
  const [userId, setUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [notice, setNotice] = useState("Загружаем ленту…");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setNotice("Войдите в аккаунт."); return; }
    setUserId(auth.user.id);
    const { data, error } = await supabase.from("posts").select("id,user_id,content,created_at").order("created_at", { ascending: false }).limit(100);
    if (error) { setNotice("Не удалось загрузить публикации: " + error.message); return; }
    const rows = (data || []) as Post[];
    setPosts(rows);
    const ids = [...new Set(rows.map(post => post.user_id))];
    if (ids.length) {
      const { data: people, error: profileError } = await supabase.from("profiles").select("user_id,username,display_name,avatar_url").in("user_id", ids);
      if (profileError) setNotice("Посты загружены, но профили авторов недоступны: " + profileError.message);
      const map: Record<string, Profile> = {};
      (people || []).forEach(person => { map[person.user_id] = person as Profile; });
      setProfiles(map);
    }
    setNotice("");
  }, []);

  useEffect(() => { load(); }, [load]);

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!supabase || !userId || !content || busy) return;
    setBusy(true);
    const { error } = await supabase.from("posts").insert({ user_id: userId, content });
    if (error) setNotice("Не удалось опубликовать: " + error.message);
    else { setDraft(""); await load(); }
    setBusy(false);
  }

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools">Все разделы</a><a href="/account">Мой профиль</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content feed-content">
      <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div>
      <h1>Лента</h1>
      <p className="tool-intro">Мысли, новости и идеи участников The Double.</p>
      <form className="tool-panel post-composer" onSubmit={publish}>
        <label className="tool-field"><span>Новая публикация</span><textarea rows={4} maxLength={5000} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Чем хочешь поделиться?"/></label>
        <div className="post-compose-footer"><span>{draft.length}/5000</span><button className="tool-primary" disabled={busy || !draft.trim()}>{busy ? "Публикуем…" : "Опубликовать"}</button></div>
      </form>
      <div className="feed-list">
        {posts.map(post => {
          const author = profiles[post.user_id];
          return <article className="feed-post" key={post.id}>
            <div className="feed-post-head">
              <a className="feed-author-avatar" href={author?.username ? "/profile/" + encodeURIComponent(author.username) : "#"}>{author?.avatar_url ? <img src={author.avatar_url} alt=""/> : (author?.display_name || "У").slice(0,1).toUpperCase()}</a>
              <div className="feed-author"><a href={author?.username ? "/profile/" + encodeURIComponent(author.username) : "#"}>{author?.display_name || "Участник"}</a><span>@{author?.username || "user"} · {new Date(post.created_at).toLocaleString("ru-RU", {dateStyle:"medium",timeStyle:"short"})}</span></div>
            </div>
            <p className="feed-post-content">{post.content}</p>
          </article>;
        })}
        {!posts.length && !notice && <p className="tool-empty">Лента пока пуста. Опубликуй первый пост!</p>}
      </div>
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
