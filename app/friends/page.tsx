"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Friend = { user_id: string; username: string; display_name: string; avatar_url: string | null; is_verified?: boolean };

export default function FriendsPage() {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("Загружаем друзей…");

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!supabase) { setNotice("Supabase не подключён."); setLoading(false); return; }
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { setNotice("Войдите в аккаунт."); setLoading(false); return; }
      const { data: relations, error } = await supabase.from("friend_requests")
        .select("sender_id,receiver_id").eq("status", "accepted")
        .or("sender_id.eq." + auth.user.id + ",receiver_id.eq." + auth.user.id);
      if (error) { setNotice("Не удалось загрузить друзей: " + error.message); setLoading(false); return; }
      const ids = [...new Set((relations || []).map(row => row.sender_id === auth.user!.id ? row.receiver_id : row.sender_id))];
      if (!ids.length) { if (alive) { setFriends([]); setNotice("Пока нет друзей. Найдите интересных людей в сообществе."); setLoading(false); } return; }
      const { data: people, error: peopleError } = await supabase.from("profiles")
        .select("user_id,username,display_name,avatar_url,is_verified").in("user_id", ids).order("display_name");
      if (!alive) return;
      if (peopleError) setNotice("Не удалось загрузить профили: " + peopleError.message);
      else { setFriends((people || []) as Friend[]); setNotice(""); }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/feed">THE DOUBLE</a><nav><a href="/feed">Лента</a><a href="/chats">Сообщения</a><a href="/friends" aria-current="page">Друзья</a></nav></header>
    <section className="tool-content friends-content">
      <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div>
      <div className="friends-heading"><div><h1>Друзья</h1><p className="tool-intro">Люди, с которыми вы связаны.</p></div><span>{friends.length}</span></div>
      {loading ? <p className="tool-status">Загружаем…</p> : friends.length ? <div className="friends-grid">{friends.map(friend => <a className="friend-card" href={"/profile/" + encodeURIComponent(friend.username)} key={friend.user_id}>
        <span className="friend-card-avatar">{friend.avatar_url ? <img src={friend.avatar_url} alt="" /> : (friend.display_name || "?").slice(0,1).toUpperCase()}</span>
        <span className="friend-card-person"><span><strong>{friend.display_name} {friend.is_verified && <span className="verified-badge" title="Официальный аккаунт">✓</span>}</strong><small>@{friend.username}</small></span></span><span className="friend-card-arrow">↗</span>
      </a>)}</div> : <p className="tool-empty">{notice}</p>}
      <p className="tool-status" aria-live="polite">{friends.length ? notice : ""}</p>
    </section>
  </main>;
}
