"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null; is_verified?: boolean; messages_friends_only?: boolean };
type FriendRequest = { id: string; sender_id: string; receiver_id: string; status: "pending" | "accepted" | "declined"; created_at?: string };
type Conversation = { id: string; user_one: string; user_two: string; updated_at: string; is_group?: boolean; group_name?: string | null; created_by?: string | null };
type Message = { id: string; conversation_id: string; sender_id: string; body: string | null; created_at: string; attachment_path: string | null; attachment_name: string | null; attachment_type: string | null; attachment_url?: string | null };

export default function ChatsPage() {
  const [userId, setUserId] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [people, setPeople] = useState<Record<string, Profile>>({});
  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [chatFilter, setChatFilter] = useState("");
  const [showPeople, setShowPeople] = useState(false);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [friendRequestPeople, setFriendRequestPeople] = useState<Record<string, Profile>>({});
  const [lastMessages, setLastMessages] = useState<Record<string, Message>>({});
  const [notice, setNotice] = useState("Загрузка чатов…");
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [myBoards,setMyBoards]=useState<{id:string;name:string}[]>([]);
  const [boardInviteId,setBoardInviteId]=useState("");
  const [groupMode,setGroupMode]=useState(false);
  const [groupTitle,setGroupTitle]=useState("");
  const [selectedMembers,setSelectedMembers]=useState<string[]>([]);

  const loadConversations = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data: memberships } = await supabase.from("conversation_members").select("conversation_id").eq("user_id", id);
    const memberIds = (memberships || []).map(x => x.conversation_id);
    const { data, error } = await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by")
      .or("user_one.eq." + id + ",user_two.eq." + id).eq("is_group", false).order("updated_at", { ascending: false });
    const directRows = data || [];
    const { data: groupRows } = memberIds.length
      ? await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by").in("id", memberIds).eq("is_group", true).order("updated_at", { ascending: false })
      : { data: [] };
    const merged = [...directRows, ...(groupRows || [])].filter((row, index, all) => all.findIndex(x => x.id === row.id) === index)
      .sort((a,b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    if (error) { setNotice(error.message); return; }
    const rows = merged as Conversation[];
    setConversations(rows);
    const otherIds = [...new Set(rows.flatMap(c => c.is_group ? [] : [c.user_one === id ? c.user_two : c.user_one]))];
    if (otherIds.length) {
      const { data: userRows } = await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified,messages_friends_only").in("user_id", otherIds);
      const map: Record<string, Profile> = {};
      (userRows || []).forEach(p => { map[p.user_id] = p as Profile; });
      setPeople(map);
    }
    if (rows.length) {
      const { data: previewRows } = await supabase.from("messages")
        .select("id,conversation_id,sender_id,body,created_at,attachment_path,attachment_name,attachment_type")
        .in("conversation_id", rows.map(row => row.id))
        .order("created_at", { ascending: false }).limit(600);
      const latest: Record<string, Message> = {};
      (previewRows || []).forEach(message => {
        if (!latest[message.conversation_id]) latest[message.conversation_id] = message as Message;
      });
      setLastMessages(latest);
    } else setLastMessages({});
    setNotice("");
  }, []);

  const loadFriendRequests = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("friend_requests")
      .select("id,sender_id,receiver_id,status,created_at")
      .eq("receiver_id", id).eq("status", "pending").order("created_at", { ascending: false });
    if (error) { setNotice("Не удалось загрузить заявки в друзья: " + error.message); return; }
    const requests = (data || []) as FriendRequest[];
    setFriendRequests(requests);
    const senderIds = [...new Set(requests.map(request => request.sender_id))];
    if (senderIds.length) {
      const { data: rows } = await supabase.from("profiles")
        .select("user_id,username,display_name,avatar_url,is_verified").in("user_id", senderIds);
      const map: Record<string, Profile> = {};
      (rows || []).forEach(person => { map[person.user_id] = person as Profile; });
      setFriendRequestPeople(map);
    } else setFriendRequestPeople({});
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("messages")
      .select("id,conversation_id,sender_id,body,created_at,attachment_path,attachment_name,attachment_type")
      .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(300);
    if (error) { setNotice(error.message); return; }
    const rows = (data || []) as Message[];
    const senderIds = [...new Set(rows.map(message => message.sender_id))];
    if (senderIds.length) {
      const { data: senderProfiles } = await supabase.from("profiles")
        .select("user_id,username,display_name,avatar_url,is_verified").in("user_id", senderIds);
      if (senderProfiles?.length) setPeople(current => {
        const next = { ...current };
        senderProfiles.forEach(person => { next[person.user_id] = person as Profile; });
        return next;
      });
    }
    const withUrls = await Promise.all(rows.map(async message => {
      const signedUrl = message.attachment_path
        ? (await supabase!.storage.from("chat-attachments").createSignedUrl(message.attachment_path, 3600)).data?.signedUrl || null
        : null;
      return { ...message, attachment_url:signedUrl };
    }));
    setMessages(withUrls);
  }, []);

  useEffect(() => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setNotice("Войдите в аккаунт."); return; }
      setUserId(data.user.id);
      const { data: rows, error } = await supabase!.from("profiles")
        .select("user_id,username,display_name,avatar_url,is_verified,messages_friends_only").neq("user_id", data.user.id).order("display_name");
      if (error) setNotice(error.message);
      else setProfiles((rows || []) as Profile[]);
      await Promise.all([loadConversations(data.user.id), loadFriendRequests(data.user.id)]);
      const {data:ownedBoards}=await supabase!.from("boards").select("id,name").eq("owner_id",data.user.id).order("created_at",{ascending:false});setMyBoards((ownedBoards||[]) as {id:string;name:string}[]);
    });
  }, [loadConversations, loadFriendRequests]);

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
    if (conversation) { setActive(conversation); setMessages([]); setShowPeople(false); await loadConversations(userId); }
    else if (existing === null) {
      setNotice("Пользователь пока принимает сообщения только от друзей. Открой его профиль и отправь заявку в друзья.");
    }
    setBusy(false);
  }

  async function createGroup() {
    if (!supabase || !userId || selectedMembers.length < 2) { setNotice("Выберите минимум двух участников."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("create_group_conversation", {
      member_ids: [userId, ...selectedMembers], group_title: groupTitle.trim() || null
    });
    if (error) setNotice("Не удалось создать группу: " + error.message);
    else {
      setGroupMode(false); setGroupTitle(""); setSelectedMembers([]); setShowPeople(false);
      await loadConversations(userId);
      const { data: created } = await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by").eq("id", data).single();
      if (created) setActive(created as Conversation);
      setNotice("Групповой чат создан.");
    }
    setBusy(false);
  }

  async function respondToFriendRequest(request: FriendRequest, accept: boolean) {
    if (!supabase || !userId) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("respond_friend_request", {
      p_request_id: request.id, p_accept: accept
    });
    if (error) setNotice("Не удалось обработать заявку: " + error.message);
    else {
      setNotice(data === "accepted" ? "Теперь вы друзья." : "Заявка отклонена.");
      await loadFriendRequests(userId);
    }
    setBusy(false);
  }

  async function leaveGroup() {
    if (!supabase || !active?.is_group || !userId) return;
    if (!window.confirm("Выйти из этого группового чата? Он исчезнет из вашего списка диалогов.")) return;
    setBusy(true);
    const conversationId = active.id;
    const { error } = await supabase.rpc("leave_group_conversation", { p_conversation_id: conversationId });
    if (error) setNotice("Не удалось выйти из группы: " + error.message);
    else {
      setActive(null);
      setMessages([]);
      await loadConversations(userId);
      setNotice("Вы вышли из группового чата.");
    }
    setBusy(false);
  }

  async function deleteGroup() {
    if (!supabase || !active?.is_group || !userId || active.created_by !== userId) return;
    if (!window.confirm("Удалить групповой чат для всех участников вместе с историей сообщений? Это действие нельзя отменить.")) return;
    setBusy(true);
    const conversationId = active.id;
    const { error } = await supabase.rpc("delete_group_conversation", { p_conversation_id: conversationId });
    if (error) setNotice("Не удалось удалить группу: " + error.message);
    else {
      setActive(null);
      setMessages([]);
      await loadConversations(userId);
      setNotice("Групповой чат удалён.");
    }
    setBusy(false);
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!supabase || !active || (!body && !photo) || !userId) return;
    if (photo && (!photo.type.startsWith("image/") || photo.size > 8 * 1024 * 1024)) {
      setNotice("Можно отправить изображение до 8 МБ."); return;
    }
    setBusy(true);
    let attachment_path: string | null = null;
    let attachment_name: string | null = null;
    let attachment_type: string | null = null;
    if (photo) {
      const safeName = photo.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      attachment_path = `${active.id}/${userId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(attachment_path, photo, { contentType: photo.type, upsert: false });
      if (uploadError) { setNotice(uploadError.message); setBusy(false); return; }
      attachment_name = photo.name;
      attachment_type = photo.type;
    }
    const { error } = await supabase.from("messages").insert({
      conversation_id: active.id, sender_id: userId, body: body || null,
      attachment_path, attachment_name, attachment_type
    });
    if (error) setNotice(error.message);
    else {
      setDraft(""); setPhoto(null);
      const picker = document.getElementById("chat-photo") as HTMLInputElement | null;
      if (picker) picker.value = "";
      await loadMessages(active.id);
      await loadConversations(userId);
    }
    setBusy(false);
  }

  async function sendBoardInvite(){if(!supabase||!active||!userId||!boardInviteId)return;const board=myBoards.find(x=>x.id===boardInviteId);if(!board)return;const otherId=active.user_one===userId?active.user_two:active.user_one;const {data:invite,error:inviteError}=await supabase.from("board_invitations").insert({board_id:board.id,inviter_id:userId,invitee_id:otherId,status:"pending"}).select("id").single();if(inviteError||!invite){setNotice("Не удалось создать приглашение: "+(inviteError?.message||"ошибка"));return;}const body="[[BOARD_INVITE:"+invite.id+"]] "+board.name+" — приглашение присоединиться к доске";const {error}=await supabase.from("messages").insert({conversation_id:active.id,sender_id:userId,body,attachment_path:null,attachment_name:null,attachment_type:null});if(error)setNotice("Не удалось отправить приглашение: "+error.message);else{setBoardInviteId("");await loadMessages(active.id);setNotice("Приглашение в доску отправлено.");}}
  async function acceptBoardInvite(message:Message){if(!supabase||!userId||!message.body)return;const match=message.body.match(/BOARD_INVITE:([0-9a-f-]+)/i);if(!match)return;const {error}=await supabase.rpc("accept_board_invitation",{invitation_id:match[1]});if(error)setNotice("Не удалось присоединиться: "+error.message);else setNotice("Вы присоединились к доске. Откройте раздел «Общая доска».")}

  const filtered = profiles.filter(p => (p.display_name + " " + p.username).toLowerCase().includes(search.toLowerCase()));
  const filteredConversations = conversations.filter(c => {
    const otherId = c.user_one === userId ? c.user_two : c.user_one;
    const label = c.is_group ? (c.group_name || "Групповой чат") : (people[otherId]?.display_name || people[otherId]?.username || "");
    const preview = lastMessages[c.id]?.body || lastMessages[c.id]?.attachment_name || "";
    return (label + " " + preview).toLowerCase().includes(chatFilter.toLowerCase());
  });

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/tools">Все разделы</a><a href="/account">Профиль</a></nav></header>
    <section className="tool-content chats-content">
      <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div>
      <div className="chats-page-heading">
        <div><h1>Сообщения</h1><p className="tool-intro">Личные и групповые переписки в одном месте.</p></div>
        <button type="button" className="tool-primary chats-new-chat" onClick={() => { setShowPeople(value => !value); setSearch(""); }}>{showPeople ? "Закрыть создание" : "＋ Новый чат"}</button>
      </div>
      <div className={"chat-layout" + (active ? " has-active" : "")}>
        <aside className="chat-sidebar">
          <div className="chat-sidebar-heading"><h2>Ваши чаты</h2><span>{conversations.length}</span></div>
          <input className="chat-search" value={chatFilter} onChange={e => setChatFilter(e.target.value)} placeholder="Поиск по диалогам…"/>
          <div className="chat-conversation-list">
            {filteredConversations.map(c => {
              const otherId = c.user_one === userId ? c.user_two : c.user_one;
              const person = people[otherId];
              const preview = lastMessages[c.id];
              return <button className={active?.id === c.id ? "chat-person chat-conversation active" : "chat-person chat-conversation"} key={c.id} onClick={() => { setActive(c); setShowPeople(false); }}>
                <span className="chat-avatar">{c.is_group ? "◎" : person?.avatar_url ? <img src={person.avatar_url} alt=""/> : (person?.display_name || "?").slice(0,1).toUpperCase()}</span>
                <span className="chat-conversation-copy">
                  <strong>{c.is_group ? (c.group_name || "Групповой чат") : person?.display_name || "Участник"} {!c.is_group && person?.is_verified&&<span className="verified-badge">✓</span>}</strong>
                  <small>{preview ? (preview.sender_id === userId ? "Вы: " : "") + (preview.body || (preview.attachment_name ? "Фото" : "Вложение")) : c.is_group ? "Групповой чат" : "Начните общение"}</small>
                </span>
                {preview && <time className="chat-list-time">{new Date(preview.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</time>}
              </button>;
            })}
            {filteredConversations.length === 0 && <p className="chat-list-empty">{chatFilter ? "Ничего не найдено." : "Пока нет переписок. Создайте новый чат."}</p>}
          </div>
          {friendRequests.length > 0 && <section className="chat-friend-requests">
            <div className="chat-sidebar-heading"><h2>Заявки в друзья</h2><span>{friendRequests.length}</span></div>
            {friendRequests.map(request => {
              const person = friendRequestPeople[request.sender_id];
              return <div className="chat-request-card" key={request.id}>
                <a href={person?.username ? "/profile/"+encodeURIComponent(person.username) : "#"} className="chat-request-person">
                  <span className="chat-avatar">{person?.avatar_url ? <img src={person.avatar_url} alt=""/> : (person?.display_name || "?").slice(0,1).toUpperCase()}</span>
                  <span><strong>{person?.display_name || "Участник"}</strong><small>@{person?.username || "user"}</small></span>
                </a>
                <div><button type="button" className="tool-primary" disabled={busy} onClick={() => void respondToFriendRequest(request,true)}>Принять</button><button type="button" className="tool-secondary" disabled={busy} onClick={() => void respondToFriendRequest(request,false)}>Отклонить</button></div>
              </div>;
            })}
          </section>}
          {showPeople && <div className="chat-discover">
            <div className="chat-sidebar-heading"><h2>Новый диалог</h2></div>
            <button type="button" className="tool-secondary chat-group-toggle" onClick={() => setGroupMode(v => !v)}>{groupMode ? "Отмена" : "＋ Создать групповой чат"}</button>
            {groupMode && <div className="chat-group-create">
              <input className="chat-search" value={groupTitle} onChange={e => setGroupTitle(e.target.value)} placeholder="Название группы (необязательно)"/>
              <p>Выбери участников (минимум 2): {selectedMembers.length}</p>
              <div className="chat-group-picks">
                {profiles.map(person => <label key={person.user_id}>
                  <input type="checkbox" checked={selectedMembers.includes(person.user_id)} onChange={event => setSelectedMembers(current => event.target.checked ? [...current, person.user_id] : current.filter(id => id !== person.user_id))}/>
                  <span>{person.display_name}{person.is_verified ? <span className="verified-badge" aria-label="Подтверждённый профиль"/> : null}</span>
                </label>)}
              </div>
              <button type="button" className="tool-primary" disabled={busy || selectedMembers.length < 2} onClick={createGroup}>Создать группу</button>
            </div>}
            <input className="chat-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Найти человека по имени или @нику…"/>
            <div className="chat-people">{filtered.map(person => <div className="chat-discover-person" key={person.user_id}>
              <a className="chat-discover-identity" href={"/profile/"+encodeURIComponent(person.username)}>
                <span className="chat-avatar">{person.avatar_url ? <img src={person.avatar_url} alt=""/> : (person.display_name || "?").slice(0,1).toUpperCase()}</span>
                <span><strong>{person.display_name} {person.is_verified&&<span className="verified-badge">✓</span>}</strong><small>@{person.username}{person.messages_friends_only ? " · сообщения для друзей" : ""}</small></span>
              </a>
              <button type="button" className="tool-secondary" onClick={() => void openChat(person.user_id)} disabled={busy}>Написать</button>
            </div>)}</div>
          </div>}
        </aside>
        <section className="chat-window">
          {active ? <>
            <div className="chat-window-head">
              <div className="chat-window-head-leading">
                <button type="button" className="chat-back-button" onClick={() => setActive(null)} aria-label="Назад к списку чатов">←</button>
                <div>{active.is_group ? <strong>{active.group_name || "Групповой чат"}</strong> : <a className="chat-profile-link" href={people[active.user_one === userId ? active.user_two : active.user_one]?.username ? "/profile/"+encodeURIComponent(people[active.user_one === userId ? active.user_two : active.user_one].username) : "#"}>{people[active.user_one === userId ? active.user_two : active.user_one]?.display_name || "Диалог"} {people[active.user_one === userId ? active.user_two : active.user_one]?.is_verified&&<span className="verified-badge">✓</span>} ↗</a>}<span>{active.is_group ? "Групповой чат" : "Личный чат"}</span></div>
              </div>
              {active.is_group && <div className="chat-group-actions">{active.created_by === userId
                ? <button type="button" className="chat-group-delete" onClick={() => void deleteGroup()} disabled={busy}>Удалить группу</button>
                : <button type="button" className="tool-secondary" onClick={() => void leaveGroup()} disabled={busy}>Выйти из группы</button>}</div>}
            </div>
            {!active.is_group && myBoards.length>0&&<div className="chat-board-invite"><select value={boardInviteId} onChange={e=>setBoardInviteId(e.target.value)}><option value="">Пригласить в свою доску…</option>{myBoards.map(board=><option key={board.id} value={board.id}>{board.name}</option>)}</select><button className="tool-secondary" type="button" disabled={!boardInviteId} onClick={sendBoardInvite}>Отправить приглашение</button></div>}
            <div className="chat-messages">{messages.map(m => <div className={"chat-message-row"+(m.sender_id === userId ? " mine" : "")} key={m.id}>
              <span className="chat-message-avatar">{people[m.sender_id]?.avatar_url ? <img src={people[m.sender_id].avatar_url!} alt=""/> : (people[m.sender_id]?.display_name || "?").slice(0,1).toUpperCase()}</span>
              <div className={m.sender_id === userId ? "chat-bubble mine" : "chat-bubble"}>
              {m.body && <p>{(m.body.startsWith("[[BOARD_INVITE:")?m.body.slice(m.body.indexOf("]]" )+2).trim():m.body)}</p>}{m.body?.startsWith("[[BOARD_INVITE:")&&m.sender_id!==userId&&<button className="tool-secondary" type="button" onClick={()=>acceptBoardInvite(m)}>Принять приглашение в доску</button>}
              {m.attachment_url && m.attachment_type?.startsWith("image/") && <a className="chat-image-link" href={m.attachment_url} target="_blank" rel="noreferrer"><img className="chat-image" src={m.attachment_url} alt={m.attachment_name || "Изображение в чате"}/></a>}
              {m.attachment_name && <small className="chat-attachment-name">{m.attachment_name}</small>}
              <time>{new Date(m.created_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}</time>
              </div>
            </div>)}{messages.length === 0 && <p className="chat-empty">Это начало вашей переписки.</p>}</div>
            <form className="chat-compose chat-compose-stack" onSubmit={sendMessage}>
              {photo && <div className="chat-photo-preview"><img src={URL.createObjectURL(photo)} alt="Предпросмотр"/><span>{photo.name}</span><button type="button" onClick={() => setPhoto(null)}>Убрать</button></div>}
              <div className="chat-compose-row">
                <label className="chat-attach-button" htmlFor="chat-photo" title="Прикрепить изображение">＋ Фото</label>
                <input id="chat-photo" className="chat-file-input" type="file" accept="image/*" onChange={e => setPhoto(e.target.files?.[0] || null)}/>
                <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={5000} placeholder="Напишите сообщение…"/>
                <button className="tool-primary" disabled={busy || (!draft.trim() && !photo)}>Отправить</button>
              </div>
            </form>
          </> : <div className="chat-placeholder"><span>✉</span><h2>Выберите переписку</h2><p>Ваши диалоги находятся слева. Новый чат можно создать в любой момент.</p></div>}
        </section>
      </div>
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
