"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null };
type Conversation = { id: string; user_one: string; user_two: string; updated_at: string };
type Message = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };

export default function ChatsPage() {
  const [userId, setUserId] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("Загрузка чатов…");
  const [busy, setBusy] = useState(false);

  const loadConversations = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("conversations").select("id,user_one,user_two,updated_at")
      .or(`user_one.eq.${id},user_two.eq.${id}`).order("updated_at", { ascending: false });
    if (error) { setNotice(error.message); return; }
    const rows = (data || []) as Conversation[];
    setConversations(rows);
    const otherIds = [...new Set(rows.map(c => c.user_one === id ? c.user_two : c.user_one))];
    if (otherIds.length) {
      const { data: userRows } = await supabase.from("profiles").select("user_id,username,display_name,avatar_url").in("user_id", otherIds);
      const map: Record<string, Profile> = {};
      (userRows || []).forEach(p => { map[p.user_id] = p as Profile; });
      setPeople(map);
    }
    setNotice("");
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("messages").select("id,conversation_id,sender_id,body,created_at")
      .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(300);
    if (error) setNotice(error.message);
    else setMessages((data || []) as Message[]);
  }, []);

  useEffect(() => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setNotice("Войдите в аккаунт."); return; }
      setUserId(data.user.id);
      const { data: rows, error } = await supabase!.from("profiles")
        .select("user_id,username,display_name,avatar_url").neq("user_id", data.user.id).order("display_name");
      if (error) setNotice(error.message);
      else setProfiles((rows || []) as Profile[]);
      await loadConversations(data.user.id);
    });
  }, [loadConversations]);

  useEffect(() => {
    if (!active || !supabase) return;
    loadMessages(active.id);
    const timer = window.setInterval(() => loadMessages(active.id), 3000);
    return () => window.clearInterval(timer);
  }, [active, loadMessages]);

  async function openChat(otherId: string) {
    if (!supabase || !userId) return;
    setBusy(true);
    const { data: existing } = await supabase.from("conversations").select("id,user_one,user_two,updated_at")
      .or(`and(user_one.eq.${userId},user_two.eq.${otherId}),and(user_one.eq.${otherId},user_two.eq.${userId})`).maybeSingle();
    let conversation = existing as Conversation | null;
    if (!conversation) {
      const { data, error } = await supabase.from("conversations").insert({ user_one: userId, user_two: otherId }).select("id,user_one,user_two,updated_at").single();
      if (error) {
        const { data: retry } = await supabase.from("conversations").select("id,user_one,user_two,updated_at")
          .or(`and(user_one.eq.${userId},user_two.eq.${otherId}),and(user_one.eq.${otherId},user_two.eq.${userId})`).maybeSingle();
        if (!retry) setNotice(error.message);
        conversation = retry as Conversation | null;
      } else conversation = data as Conversation;
    }
    if (conversation) {
      setActive(conversation);
      await loadConversations(userId);
    }
    setBusy(false);
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!supabase || !active || !body || !userId) return;
    setBusy(true);
    const { error } = await supabase.from("messages").insert({ conversation_id: active.id, sender_id: userId, body });
    if (error) setNotice(error.message);
    else {
      setDraft("");
      await loadMessages(active.id);
      await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", active.id);
      await loadConversations(userId);
    }
    setBusy(false);
  }

  const filtered = profiles.filter(p => (p.display_name + " " + p.username).toLowerCase().includes(search.toLowerCase()));

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools">THE DOUBLE</a><nav><a href="/tools">Все инструменты</a><a href="/account">Профиль</a></nav></header>
    <section className="tool-content chats-content">
      <div className="tool-eyebrow">THE DOUBLE / MESSAGES</div><h1>Личные сообщения</h1>
      <p className="tool-intro">Начните разговор с участником TheDouble. Сообщения доступны только участникам диалога.</p>
      <div className="chat-layout">
        <aside className="chat-sidebar">
          <h2>Диалоги</h2>
          {conversations.map(c => {
            const otherId = c.user_one === userId ? c.user_two : c.user_one;
            const person = people[otherId];
            return <button className={active?.id === c.id ? "chat-person active" : "chat-person"} key={c.id} onClick={() => { setActive(c); }}>
              <span className="chat-avatar">{person?.avatar_url ? <img src={person.avatar_url} alt=""/> : (person?.display_name || "?").slice(0,1).toUpperCase()}</span>
              <span><strong>{person?.display_name || "Пользователь"}</strong><small>@{person?.username || "user"}</small></span>
            </button>;
          })}
          <h2 className="chat-new-title">Новый диалог</h2>
          <input className="chat-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Найти пользователя…"/>
          <div className="chat-people">{filtered.map(p => <button className="chat-person" key={p.user_id} onClick={() => openChat(p.user_id)} disabled={busy}>
            <span className="chat-avatar">{p.avatar_url ? <img src={p.avatar_url} alt=""/> : p.display_name.slice(0,1).toUpperCase()}</span>
            <span><strong>{p.display_name}</strong><small>@{p.username}</small></span>
          </button>)}</div>
        </aside>
        <section className="chat-window">
          {active ? <>
            <div className="chat-window-head"><strong>{(() => { const otherId = active.user_one === userId ? active.user_two : active.user_one; return people[otherId]?.display_name || "Диалог"; })()}</strong><span>Личный чат</span></div>
            <div className="chat-messages">{messages.map(m => <div className={m.sender_id === userId ? "chat-bubble mine" : "chat-bubble"} key={m.id}><p>{m.body}</p><time>{new Date(m.created_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}</time></div>)}{messages.length === 0 && <p className="chat-empty">Это начало вашей переписки.</p>}</div>
            <form className="chat-compose" onSubmit={sendMessage}><input value={draft} onChange={e => setDraft(e.target.value)} maxLength={5000} placeholder="Напишите сообщение…" /><button className="tool-primary" disabled={busy || !draft.trim()}>Отправить</button></form>
          </> : <div className="chat-placeholder"><span>✉</span><h2>Выберите диалог</h2><p>Или найдите пользователя слева, чтобы начать переписку.</p></div>}
        </section>
      </div>
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
