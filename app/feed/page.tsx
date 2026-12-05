"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type PollOption = { id: string; label: string; position: number };
type PollVote = { option_id: string; user_id: string };
type Poll = { id: string; question: string; poll_options: PollOption[]; poll_votes: PollVote[] };
type Post = { id: string; user_id: string; content: string; image_url: string | null; created_at: string; post_polls: Poll[] | Poll | null };
type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null };

const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export default function FeedPage() {
  const [userId, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [notice, setNotice] = useState("Загружаем ленту…");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setNotice("Войдите в аккаунт."); return; }
    setUserId(auth.user.id);
    const { data: admin } = await supabase.rpc("is_admin");
    setIsAdmin(admin === true);
    const { data, error } = await supabase.from("posts")
      .select("id,user_id,content,image_url,created_at,post_polls(id,question,poll_options(id,label,position),poll_votes(option_id,user_id))")
      .order("created_at", { ascending: false }).limit(100);
    if (error) { setNotice("Не удалось загрузить публикации: " + error.message); return; }
    const rows = (data || []) as unknown as Post[];
    setPosts(rows);
    const ids = [...new Set(rows.map(post => post.user_id))];
    if (ids.length) {
      const { data: people, error: profileError } = await supabase.from("profiles")
        .select("user_id,username,display_name,avatar_url").in("user_id", ids);
      if (profileError) setNotice("Посты загружены, но профили авторов недоступны.");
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
    if (pollEnabled && (!pollQuestion.trim() || pollOptions.filter(x => x.trim()).length < 2)) {
      setNotice("Для опроса нужны вопрос и минимум два варианта."); return;
    }
    if (photo && (!imageTypes.includes(photo.type) || photo.size > 8 * 1024 * 1024)) {
      setNotice("Фото должно быть JPG, PNG, WebP или GIF и не больше 8 МБ."); return;
    }
    setBusy(true); setNotice("");
    let imageUrl: string | null = null;
    let uploadedPath = "";
    if (photo) {
      uploadedPath = userId + "/" + Date.now() + "-" + photo.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const { error: uploadError } = await supabase.storage.from("community-media").upload(uploadedPath, photo, { upsert: false });
      if (uploadError) { setNotice("Не удалось загрузить фото: " + uploadError.message); setBusy(false); return; }
      imageUrl = supabase.storage.from("community-media").getPublicUrl(uploadedPath).data.publicUrl;
    }
    const { data: post, error } = await supabase.from("posts")
      .insert({ user_id: userId, content, image_url: imageUrl }).select("id").single();
    if (error || !post) {
      if (uploadedPath) await supabase.storage.from("community-media").remove([uploadedPath]);
      setNotice("Не удалось опубликовать: " + (error?.message || "ошибка")); setBusy(false); return;
    }
    if (pollEnabled) {
      const { data: poll, error: pollError } = await supabase.from("post_polls")
        .insert({ post_id: post.id, question: pollQuestion.trim() }).select("id").single();
      if (pollError || !poll) {
        await supabase.from("posts").delete().eq("id", post.id);
        if (uploadedPath) await supabase.storage.from("community-media").remove([uploadedPath]);
        setNotice("Не удалось создать опрос: " + (pollError?.message || "ошибка")); setBusy(false); return;
      }
      const options = pollOptions.map((label, position) => ({ poll_id: poll.id, label: label.trim(), position }))
        .filter(option => option.label);
      const { error: optionsError } = await supabase.from("poll_options").insert(options);
      if (optionsError) {
        await supabase.from("posts").delete().eq("id", post.id);
        if (uploadedPath) await supabase.storage.from("community-media").remove([uploadedPath]);
        setNotice("Не удалось сохранить варианты опроса: " + optionsError.message); setBusy(false); return;
      }
    }
    setDraft(""); setPhoto(null); setPollEnabled(false); setPollQuestion(""); setPollOptions(["", ""]);
    await load(); setBusy(false);
  }

  async function vote(pollId: string, optionId: string) {
    if (!supabase || !userId) return;
    const { error } = await supabase.from("poll_votes").insert({ poll_id: pollId, option_id: optionId, user_id: userId });
    if (error) setNotice(error.code === "23505" ? "Вы уже голосовали в этом опросе." : "Не удалось проголосовать: " + error.message);
    else await load();
  }

  async function deletePost(post: Post) {
    if (!supabase || (!isAdmin && post.user_id !== userId) || !window.confirm("Удалить публикацию? Это действие нельзя отменить.")) return;
    setBusy(true);
    const { error } = await supabase.from("posts").delete().eq("id", post.id);
    if (error) setNotice("Не удалось удалить публикацию: " + error.message);
    else {
      if (post.image_url && (post.user_id === userId || isAdmin)) {
        const marker = "/community-media/";
        const path = post.image_url.split(marker)[1]?.split("?")[0];
        if (path) await supabase.storage.from("community-media").remove([decodeURIComponent(path)]);
      }
      await load();
    }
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
        <div className="post-extra-controls">
          <label className="chat-attach-button">＋ Фото<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => setPhoto(e.target.files?.[0] || null)} hidden/></label>
          {photo && <span className="post-photo-name">{photo.name} <button type="button" onClick={() => setPhoto(null)}>×</button></span>}
          <label className="post-poll-toggle"><input type="checkbox" checked={pollEnabled} onChange={e => setPollEnabled(e.target.checked)}/> Добавить опрос</label>
        </div>
        {pollEnabled && <div className="post-poll-editor">
          <label className="tool-field"><span>Вопрос</span><input maxLength={240} value={pollQuestion} onChange={e => setPollQuestion(e.target.value)} placeholder="Задайте вопрос"/></label>
          {pollOptions.map((option, index) => <div className="poll-option-edit" key={index}><input maxLength={120} value={option} onChange={e => setPollOptions(items => items.map((item, i) => i === index ? e.target.value : item))} placeholder={"Вариант " + (index + 1)}/>{pollOptions.length > 2 && <button type="button" onClick={() => setPollOptions(items => items.filter((_, i) => i !== index))}>×</button>}</div>)}
          {pollOptions.length < 10 && <button type="button" className="tool-secondary" onClick={() => setPollOptions(items => [...items, ""])}>＋ Добавить вариант</button>}
        </div>}
        <div className="post-compose-footer"><span>{draft.length}/5000</span><button className="tool-primary" disabled={busy || !draft.trim()}>{busy ? "Публикуем…" : "Опубликовать"}</button></div>
      </form>
      <div className="feed-list">
        {posts.map(post => {
          const author = profiles[post.user_id];
          const poll = Array.isArray(post.post_polls) ? post.post_polls[0] : post.post_polls;
          const votes = poll?.poll_votes || [];
          const myVote = votes.some(vote => vote.user_id === userId);
          const totalVotes = votes.length;
          return <article className="feed-post" key={post.id}>
            <div className="feed-post-head">
              <a className="feed-author-avatar" href={author?.username ? "/profile/" + encodeURIComponent(author.username) : "#"}>{author?.avatar_url ? <img src={author.avatar_url} alt=""/> : (author?.display_name || "У").slice(0,1).toUpperCase()}</a>
              <div className="feed-author"><a href={author?.username ? "/profile/" + encodeURIComponent(author.username) : "#"}>{author?.display_name || "Участник"}</a><span>@{author?.username || "user"} · {new Date(post.created_at).toLocaleString("ru-RU", {dateStyle:"medium",timeStyle:"short"})}</span></div>
              {(post.user_id === userId || isAdmin) && <button className="post-delete" type="button" disabled={busy} onClick={() => deletePost(post)} aria-label="Удалить публикацию">Удалить</button>}
            </div>
            <p className="feed-post-content">{post.content}</p>
            {post.image_url && <a className="feed-post-image-link" href={post.image_url} target="_blank" rel="noopener noreferrer"><img className="feed-post-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/></a>}
            {poll && <section className="feed-poll"><h3>{poll.question}</h3>{poll.poll_options.slice().sort((a,b) => a.position-b.position).map(option => {
              const count = votes.filter(vote => vote.option_id === option.id).length;
              const percent = totalVotes ? Math.round(count / totalVotes * 100) : 0;
              return <button type="button" className={"feed-poll-option" + (votes.some(vote => vote.user_id === userId && vote.option_id === option.id) ? " chosen" : "")} key={option.id} disabled={myVote} onClick={() => vote(poll.id, option.id)}>
                <span className="poll-option-label">{option.label}</span><span className="poll-option-result" style={{width: myVote ? percent + "%" : "0%"}}/><small>{myVote ? percent + "% · " + count : "Голосовать"}</small>
              </button>;
            })}<div className="poll-total">{totalVotes} голосов {myVote ? "· Вы проголосовали" : "· Выберите вариант"}</div></section>}
          </article>;
        })}
        {!posts.length && !notice && <p className="tool-empty">Лента пока пуста. Опубликуй первый пост!</p>}
      </div>
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
