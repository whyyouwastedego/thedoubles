"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";
import { useOnlineUsers } from "../../lib/useOnlineUsers";

type Profile = { user_id: string; username: string; display_name: string; avatar_url: string | null; is_verified?: boolean; messages_friends_only?: boolean };
type FriendRequest = { id: string; sender_id: string; receiver_id: string; status: "pending" | "accepted" | "declined"; created_at?: string };
type Conversation = { id: string; user_one: string; user_two: string; updated_at: string; is_group?: boolean; group_name?: string | null; created_by?: string | null };
type Message = { id: string; conversation_id: string; sender_id: string; body: string | null; created_at: string; attachment_path: string | null; attachment_name: string | null; attachment_type: string | null; attachment_url?: string | null; edited_at?: string | null; deleted_at?: string | null };
type MessageReaction = { id: string; message_id: string; conversation_id: string; user_id: string; emoji: string };
type ConversationRead = { conversation_id: string; user_id: string; last_read_at: string };
type AnonymousQuestion = { id:string; question:string; answer:string|null; is_published:boolean; created_at:string };
type ChatNotification = { id: string; recipient_id: string; actor_id: string | null; event_type: "message" | "friend_request"; title: string; body: string | null; conversation_id: string | null; message_id: string | null; created_at: string; read_at: string | null };
const REACTION_EMOJIS = ["❤️", "👍", "😂", "🔥", "😮", "😢", "🎉", "🙏", "🥰", "👏", "🤔", "😭", "💯", "👀"];

export default function ChatsPage() {
  const [userId, setUserId] = useState("");
  const [ownUsername,setOwnUsername]=useState("");
  const onlineUsers = useOnlineUsers();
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
  const [messageReactions, setMessageReactions] = useState<MessageReaction[]>([]);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [conversationReads, setConversationReads] = useState<ConversationRead[]>([]);
  const [pinnedConversationIds, setPinnedConversationIds] = useState<string[]>([]);
  const [messageSearch, setMessageSearch] = useState("");
  const [notifications, setNotifications] = useState<ChatNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [activeBlocked, setActiveBlocked] = useState(false);
  const [anonymousQuestions,setAnonymousQuestions]=useState<AnonymousQuestion[]>([]);
  const [anonymousAnswers,setAnonymousAnswers]=useState<Record<string,string>>({});
  const [showAnonymousInbox,setShowAnonymousInbox]=useState(false);
  const [anonymousNotice,setAnonymousNotice]=useState("");

  const loadConversations = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data: memberships } = await supabase.from("conversation_members").select("conversation_id").eq("user_id", id);
    const memberIds = (memberships || []).map(x => x.conversation_id);
    const { data: pinRows } = await supabase.from("chat_conversation_pins").select("conversation_id").eq("user_id", id);
    const pinnedIds = (pinRows || []).map(row => row.conversation_id as string);
    setPinnedConversationIds(pinnedIds);
    const { data, error } = await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by")
      .or("user_one.eq." + id + ",user_two.eq." + id).eq("is_group", false).order("updated_at", { ascending: false });
    const directRows = data || [];
    const { data: groupRows } = memberIds.length
      ? await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by").in("id", memberIds).eq("is_group", true).order("updated_at", { ascending: false })
      : { data: [] };
    const merged = [...directRows, ...(groupRows || [])].filter((row, index, all) => all.findIndex(x => x.id === row.id) === index)
      .sort((a,b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)) || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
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

  const loadMessages = useCallback(async (conversationId: string, searchTerm = "") => {
    if (!supabase) return;
    let messageQuery = supabase.from("messages")
      .select("id,conversation_id,sender_id,body,created_at,attachment_path,attachment_name,attachment_type,edited_at,deleted_at")
      .eq("conversation_id", conversationId);
    if (searchTerm.trim()) messageQuery = messageQuery.ilike("body", "%" + searchTerm.trim() + "%");
    const { data, error } = await messageQuery.order("created_at", { ascending: false }).limit(searchTerm.trim() ? 500 : 300);
    if (error) { setNotice(error.message); return; }
    const rows = ((data || []) as Message[]).reverse();
    if (rows.length) {
      const [{ data: reactionRows }, { data: readRows }] = await Promise.all([
        supabase.from("message_reactions").select("id,message_id,conversation_id,user_id,emoji").in("message_id", rows.map(row => row.id)),
        supabase.from("chat_conversation_reads").select("conversation_id,user_id,last_read_at").eq("conversation_id", conversationId)
      ]);
      setMessageReactions((reactionRows || []) as MessageReaction[]);
      setConversationReads((readRows || []) as ConversationRead[]);
    } else { setMessageReactions([]); setConversationReads([]); }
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


  const loadAnonymousQuestions=useCallback(async(id:string)=>{
    if(!supabase||!id)return;
    const {data,error}=await supabase.from("anonymous_questions").select("id,question,answer,is_published,created_at").eq("recipient_id",id).order("created_at",{ascending:false});
    if(error){setAnonymousNotice("Не удалось загрузить анонимные вопросы: "+error.message);return;}
    setAnonymousQuestions((data||[]) as AnonymousQuestion[]);
    setAnonymousNotice("");
  },[]);
  async function saveAnonymousAnswer(item:AnonymousQuestion){
    if(!supabase||!userId)return;
    const value=(anonymousAnswers[item.id]??item.answer??"").trim();
    const {error}=await supabase.from("anonymous_questions").update({answer:value||null,answered_at:value?new Date().toISOString():null,is_published:value?item.is_published:false}).eq("id",item.id).eq("recipient_id",userId);
    if(error)setAnonymousNotice(error.message);else await loadAnonymousQuestions(userId);
  }
  async function toggleAnonymousPublished(item:AnonymousQuestion){
    if(!supabase||!userId)return;
    const {error}=await supabase.from("anonymous_questions").update({is_published:!item.is_published}).eq("id",item.id).eq("recipient_id",userId);
    if(error)setAnonymousNotice(error.message);else await loadAnonymousQuestions(userId);
  }
  async function deleteAnonymousQuestion(id:string){
    if(!supabase||!userId||!window.confirm("Удалить анонимный вопрос?"))return;
    const {error}=await supabase.from("anonymous_questions").delete().eq("id",id).eq("recipient_id",userId);
    if(error)setAnonymousNotice(error.message);else await loadAnonymousQuestions(userId);
  }

  const loadNotifications = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("chat_notifications")
      .select("id,recipient_id,actor_id,event_type,title,body,conversation_id,message_id,created_at,read_at")
      .eq("recipient_id", id).order("created_at", { ascending: false }).limit(40);
    if (!error) setNotifications((data || []) as ChatNotification[]);
  }, []);

  const loadBlocks = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data } = await supabase.from("chat_user_blocks").select("blocked_id").eq("blocker_id", id);
    setBlockedUserIds((data || []).map(row => row.blocked_id as string));
  }, []);

  const markConversationRead = useCallback(async (id: string, conversationId: string) => {
    if (!supabase || !id || !conversationId) return;
    await supabase.from("chat_conversation_reads").upsert({
      conversation_id: conversationId, user_id: id, last_read_at: new Date().toISOString()
    }, { onConflict: "conversation_id,user_id" });
  }, []);

  useEffect(() => {
    if (!supabase) { setNotice("Supabase не подключён."); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setNotice("Войдите в аккаунт."); return; }
      setUserId(data.user.id);
      const {data:ownProfile}=await supabase!.from("profiles").select("username").eq("user_id",data.user.id).maybeSingle();
      setOwnUsername(ownProfile?.username||"");
      const { data: relations, error: relationError } = await supabase!.from("friend_requests")
        .select("sender_id,receiver_id").eq("status", "accepted")
        .or("sender_id.eq." + data.user.id + ",receiver_id.eq." + data.user.id);
      if (relationError) setNotice(relationError.message);
      const friendIds = [...new Set((relations || []).map(row => row.sender_id === data.user.id ? row.receiver_id : row.sender_id))];
      if (friendIds.length) {
        const { data: rows, error } = await supabase!.from("profiles")
          .select("user_id,username,display_name,avatar_url,is_verified,messages_friends_only")
          .in("user_id", friendIds).order("display_name");
        if (error) setNotice(error.message);
        else setProfiles((rows || []) as Profile[]);
      } else setProfiles([]);
      await Promise.all([loadConversations(data.user.id), loadFriendRequests(data.user.id), loadNotifications(data.user.id), loadBlocks(data.user.id), loadAnonymousQuestions(data.user.id)]);
      const {data:ownedBoards}=await supabase!.from("boards").select("id,name").eq("owner_id",data.user.id).order("created_at",{ascending:false});setMyBoards((ownedBoards||[]) as {id:string;name:string}[]);
    });
  }, [loadConversations, loadFriendRequests, loadNotifications, loadBlocks, loadAnonymousQuestions]);

  useEffect(() => {
    if (!active || !supabase) return;
    void (async () => { await markConversationRead(userId, active.id); await loadMessages(active.id, messageSearch); })();
    const timer = window.setInterval(() => { void (async () => { await markConversationRead(userId, active.id); await loadMessages(active.id, messageSearch); })(); }, 3000);
    return () => window.clearInterval(timer);
  }, [active, loadMessages, markConversationRead, userId, messageSearch]);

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
    if (conversation) { setActive(conversation); setMessages([]); setMessageSearch(""); setShowPeople(false); await loadConversations(userId); }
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


  useEffect(() => {
    if (!userId) return;
    void loadNotifications(userId);
    const timer = window.setInterval(() => void loadNotifications(userId), 15000);
    return () => window.clearInterval(timer);
  }, [userId, loadNotifications]);

  useEffect(() => {
    if (!supabase || !active || active.is_group || !userId) { setActiveBlocked(false); return; }
    const otherId = active.user_one === userId ? active.user_two : active.user_one;
    void supabase.rpc("are_chat_users_blocked", { p_user_a: userId, p_user_b: otherId })
      .then(({ data }) => setActiveBlocked(data === true));
  }, [active, userId, blockedUserIds]);

  async function toggleReaction(message: Message, emoji: string) {
    if (!supabase || !userId || message.deleted_at || !REACTION_EMOJIS.includes(emoji)) return;
    const existing = messageReactions.find(row => row.message_id === message.id && row.user_id === userId && row.emoji === emoji);
    const result = existing
      ? await supabase.from("message_reactions").delete()
          .eq("message_id", message.id).eq("user_id", userId).eq("emoji", emoji)
      : await supabase.from("message_reactions").upsert(
          { message_id: message.id, conversation_id: message.conversation_id, user_id: userId, emoji },
          { onConflict: "message_id,user_id,emoji", ignoreDuplicates: true }
        );
    if (result.error) {
      setNotice("Не удалось обновить реакцию: " + result.error.message);
      return;
    }
    if (active?.id === message.conversation_id) await loadMessages(active.id, messageSearch);
  }

  async function togglePin() {
    if (!supabase || !active || !userId) return;
    const pinned = pinnedConversationIds.includes(active.id);
    const result = pinned
      ? await supabase.from("chat_conversation_pins").delete().eq("conversation_id", active.id).eq("user_id", userId)
      : await supabase.from("chat_conversation_pins").insert({ conversation_id: active.id, user_id: userId });
    if (result.error) setNotice("Не удалось изменить закрепление: " + result.error.message);
    else await loadConversations(userId);
  }

  async function editMessage(message: Message) {
    if (!supabase || !message.body) return;
    const next = window.prompt("Изменить сообщение", message.body);
    if (next === null || next.trim() === message.body.trim()) return;
    const { error } = await supabase.rpc("edit_chat_message", { p_message_id: message.id, p_body: next.trim() });
    if (error) setNotice("Не удалось изменить сообщение: " + error.message);
    else if (active) await loadMessages(active.id, messageSearch);
  }

  async function deleteMessage(message: Message) {
    if (!supabase || !window.confirm("Удалить это сообщение у всех участников?")) return;
    const { error } = await supabase.rpc("delete_chat_message", { p_message_id: message.id });
    if (error) setNotice("Не удалось удалить сообщение: " + error.message);
    else {
      if (message.attachment_path) {
        await supabase.storage.from("chat-attachments").remove([message.attachment_path]);
      }
      if (active) await loadMessages(active.id, messageSearch);
    }
  }

  async function toggleBlock() {
    if (!supabase || !active || active.is_group || !userId) return;
    const otherId = active.user_one === userId ? active.user_two : active.user_one;
    const blockedByMe = blockedUserIds.includes(otherId);
    if (!blockedByMe && activeBlocked) { setNotice("Этот пользователь ограничил общение с вами."); return; }
    if (!blockedByMe && !window.confirm("Заблокировать пользователя? Он не сможет отправлять вам сообщения, а вы — ему.")) return;
    const result = await supabase.rpc(blockedByMe ? "unblock_chat_user" : "block_chat_user", { p_user_id: otherId });
    if (result.error) setNotice("Не удалось обновить блокировку: " + result.error.message);
    else {
      await Promise.all([loadBlocks(userId), loadFriendRequests(userId)]);
      setActiveBlocked(!blockedByMe);
      setNotice(blockedByMe ? "Пользователь разблокирован. Подписка и дружба не восстановлены автоматически." : "Пользователь заблокирован. Дружба, заявки и взаимные подписки удалены.");
    }
  }

  async function openNotification(notification: ChatNotification) {
    if (!supabase || !userId) return;
    await supabase.rpc("mark_chat_notification_read", { p_notification_id: notification.id });
    await loadNotifications(userId);
    setShowNotifications(false);
    if (notification.conversation_id) {
      const existing = conversations.find(row => row.id === notification.conversation_id);
      if (existing) { setActive(existing); setMessageSearch(""); }
      else {
        const { data } = await supabase.from("conversations").select("id,user_one,user_two,updated_at,is_group,group_name,created_by").eq("id", notification.conversation_id).maybeSingle();
        if (data) { setActive(data as Conversation); setMessageSearch(""); }
      }
    } else if (notification.event_type === "friend_request") {
      await loadFriendRequests(userId);
      setNotice("Заявки в друзья обновлены.");
    }
  }

  async function sendBoardInvite(){if(!supabase||!active||!userId||!boardInviteId)return;const board=myBoards.find(x=>x.id===boardInviteId);if(!board)return;const otherId=active.user_one===userId?active.user_two:active.user_one;const {data:invite,error:inviteError}=await supabase.from("board_invitations").insert({board_id:board.id,inviter_id:userId,invitee_id:otherId,status:"pending"}).select("id").single();if(inviteError||!invite){setNotice("Не удалось создать приглашение: "+(inviteError?.message||"ошибка"));return;}const body="[[BOARD_INVITE:"+invite.id+"]] "+board.name+" — приглашение присоединиться к доске";const {error}=await supabase.from("messages").insert({conversation_id:active.id,sender_id:userId,body,attachment_path:null,attachment_name:null,attachment_type:null});if(error)setNotice("Не удалось отправить приглашение: "+error.message);else{setBoardInviteId("");await loadMessages(active.id);setNotice("Приглашение в доску отправлено.");}}
  async function acceptBoardInvite(message:Message){if(!supabase||!userId||!message.body)return;const match=message.body.match(/BOARD_INVITE:([0-9a-f-]+)/i);if(!match)return;const {error}=await supabase.rpc("accept_board_invitation",{invitation_id:match[1]});if(error)setNotice("Не удалось присоединиться: "+error.message);else setNotice("Вы присоединились к доске. Откройте раздел «Общая доска».")}

  const filtered = profiles.filter(p => (p.display_name + " " + p.username).toLowerCase().includes(search.toLowerCase()));
  const visibleMessages = messages.filter(message => !messageSearch.trim() || (message.body || "").toLowerCase().includes(messageSearch.trim().toLowerCase()));
  const unreadNotifications = notifications.filter(notification => !notification.read_at).length;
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
        <div className="chats-heading-actions"><button type="button" className="tool-secondary" onClick={() => setShowNotifications(value => !value)}>Уведомления{unreadNotifications ? " · " + unreadNotifications : ""}</button><button type="button" className="tool-primary chats-new-chat" onClick={() => { setShowPeople(value => !value); setSearch(""); }}>{showPeople ? "Закрыть создание" : "＋ Новый чат"}</button></div>
      </div>
      {showNotifications && <section className="chat-notification-panel"><div className="chat-sidebar-heading"><h2>Уведомления</h2><button type="button" className="tool-secondary" onClick={() => setShowNotifications(false)}>Закрыть</button></div>{notifications.length ? notifications.map(notification => <button type="button" key={notification.id} className={"chat-notification-item" + (!notification.read_at ? " unread" : "")} onClick={() => void openNotification(notification)}><strong>{notification.title}</strong><span>{notification.body || "Откройте уведомление"}</span><time>{new Date(notification.created_at).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"})}</time></button>) : <p className="chat-list-empty">Пока нет уведомлений.</p>}</section>}
      <section className="chat-anonymous-inbox">
        <div className="chat-sidebar-heading"><div><h2>Анонимные вопросы</h2><small>Входящие вопросы и ответы в профиле</small></div><button type="button" className="tool-secondary" onClick={()=>setShowAnonymousInbox(value=>!value)}>{showAnonymousInbox?"Свернуть":"Открыть"}{anonymousQuestions.length?" · "+anonymousQuestions.length:""}</button></div>
        {showAnonymousInbox&&<><p className="anonymous-share-link">Ссылка для вопросов: <a href={"/tools/anonymous?to="+encodeURIComponent(ownUsername)}>отправить анонимный вопрос ↗</a></p>
          {anonymousNotice&&<p className="tool-status">{anonymousNotice}</p>}
          <div className="anonymous-question-list">{anonymousQuestions.map(item=><article className="anonymous-question-card" key={item.id}><time>{new Date(item.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</time><p className="anonymous-question-text">{item.question}</p><textarea className="tool-textarea" value={anonymousAnswers[item.id]??item.answer??""} onChange={event=>setAnonymousAnswers(current=>({...current,[item.id]:event.target.value}))} maxLength={4000} placeholder="Ваш ответ…"/><div className="personal-tool-actions"><button type="button" className="tool-primary" onClick={()=>void saveAnonymousAnswer(item)}>Сохранить ответ</button>{item.answer&&<button type="button" className="tool-secondary" onClick={()=>void toggleAnonymousPublished(item)}>{item.is_published?"Скрыть в профиле":"Опубликовать в профиле"}</button>}<button type="button" className="tool-danger" onClick={()=>void deleteAnonymousQuestion(item.id)}>Удалить</button></div></article>)}</div>
          {!anonymousQuestions.length&&!anonymousNotice&&<p className="chat-list-empty">Пока нет входящих вопросов.</p>}
        </>}
      </section>
      <div className={"chat-layout" + (active ? " has-active" : "")}>
        <aside className="chat-sidebar">
          <div className="chat-sidebar-heading"><h2>Ваши чаты</h2><span>{conversations.length}</span></div>
          <input className="chat-search" value={chatFilter} onChange={e => setChatFilter(e.target.value)} placeholder="Поиск по диалогам…"/>
          <div className="chat-conversation-list">
            {filteredConversations.map(c => {
              const otherId = c.user_one === userId ? c.user_two : c.user_one;
              const person = people[otherId];
              const preview = lastMessages[c.id];
              return <button className={active?.id === c.id ? "chat-person chat-conversation active" : "chat-person chat-conversation"} key={c.id} onClick={() => { setActive(c); setMessageSearch(""); setShowPeople(false); }}>
                <span className="chat-avatar">{c.is_group ? "◎" : person?.avatar_url ? <img src={person.avatar_url} alt=""/> : (person?.display_name || "?").slice(0,1).toUpperCase()}{!c.is_group && <i className={"presence-dot"+(onlineUsers.has(otherId)?" online":"")} title={onlineUsers.has(otherId)?"В сети":"Не в сети"}/>}</span>
                <span className="chat-conversation-copy">
                  <strong>{c.is_group ? (c.group_name || "Групповой чат") : person?.display_name || "Участник"} {!c.is_group && person?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</strong>
                  <small>{preview ? (preview.sender_id === userId ? "Вы: " : "") + (preview.body || (preview.attachment_name ? "Фото" : "Вложение")) : c.is_group ? "Групповой чат" : "Начните общение"}</small>
                </span>
                {pinnedConversationIds.includes(c.id) && <span className="chat-pinned-mark" title="Закреплённый чат">◆</span>}{preview && <time className="chat-list-time">{new Date(preview.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</time>}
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
                  <span>{person.display_name}{person.is_verified ? <span className="verified-badge" title="Официальный аккаунт"/> : null}</span>
                </label>)}
              </div>
              <button type="button" className="tool-primary" disabled={busy || selectedMembers.length < 2} onClick={createGroup}>Создать группу</button>
            </div>}
            <input className="chat-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Найти человека по имени или @нику…"/>
            <div className="chat-people">{filtered.map(person => <div className="chat-discover-person" key={person.user_id}>
              <a className="chat-discover-identity" href={"/profile/"+encodeURIComponent(person.username)}>
                <span className="chat-avatar">{person.avatar_url ? <img src={person.avatar_url} alt=""/> : (person.display_name || "?").slice(0,1).toUpperCase()}<i className={"presence-dot"+(onlineUsers.has(person.user_id)?" online":"")} title={onlineUsers.has(person.user_id)?"В сети":"Не в сети"}/></span>
                <span><strong>{person.display_name} {person.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</strong><small>@{person.username}{person.messages_friends_only ? " · сообщения для друзей" : ""}</small></span>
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
                <div>{active.is_group ? <strong>{active.group_name || "Групповой чат"}</strong> : <a className="chat-profile-link" href={people[active.user_one === userId ? active.user_two : active.user_one]?.username ? "/profile/"+encodeURIComponent(people[active.user_one === userId ? active.user_two : active.user_one].username) : "#"}>{people[active.user_one === userId ? active.user_two : active.user_one]?.display_name || "Диалог"} {people[active.user_one === userId ? active.user_two : active.user_one]?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>} ↗</a>}<span className={!active.is_group && onlineUsers.has(active.user_one === userId ? active.user_two : active.user_one) ? "chat-online-label" : ""}>{active.is_group ? "Групповой чат" : (onlineUsers.has(active.user_one === userId ? active.user_two : active.user_one) ? "● В сети" : "Не в сети")}</span></div>
              </div>
              <div className="chat-direct-actions"><button type="button" className="tool-secondary" onClick={() => void togglePin()}>{pinnedConversationIds.includes(active.id) ? "Открепить чат" : "Закрепить чат"}</button>{!active.is_group && <button type="button" className="tool-secondary" onClick={() => void toggleBlock()} disabled={activeBlocked && !blockedUserIds.includes(active.user_one === userId ? active.user_two : active.user_one)}>{blockedUserIds.includes(active.user_one === userId ? active.user_two : active.user_one) ? "Разблокировать" : activeBlocked ? "Вас заблокировали" : "Заблокировать"}</button>}</div>
               {active.is_group && <div className="chat-group-actions">{active.created_by === userId
                ? <button type="button" className="chat-group-delete" onClick={() => void deleteGroup()} disabled={busy}>Удалить группу</button>
                : <button type="button" className="tool-secondary" onClick={() => void leaveGroup()} disabled={busy}>Выйти из группы</button>}</div>}
            </div>
            {!active.is_group && myBoards.length>0&&<div className="chat-board-invite"><select value={boardInviteId} onChange={e=>setBoardInviteId(e.target.value)}><option value="">Пригласить в свою доску…</option>{myBoards.map(board=><option key={board.id} value={board.id}>{board.name}</option>)}</select><button className="tool-secondary" type="button" disabled={!boardInviteId} onClick={sendBoardInvite}>Отправить приглашение</button></div>}
            <div className="chat-message-search"><input value={messageSearch} onChange={e => setMessageSearch(e.target.value)} placeholder="Поиск по всей переписке…"/>{messageSearch && <button type="button" className="tool-secondary" onClick={() => setMessageSearch("")}>Очистить</button>}</div>
            <div className="chat-messages">{visibleMessages.map(m => <div className={"chat-message-row"+(m.sender_id === userId ? " mine" : "")} key={m.id}>
              <span className="chat-message-avatar">{people[m.sender_id]?.avatar_url ? <img src={people[m.sender_id].avatar_url!} alt=""/> : (people[m.sender_id]?.display_name || "?").slice(0,1).toUpperCase()}</span>
              <div className="chat-message-content">
              <small className="chat-message-author">{m.sender_id === userId ? "Вы" : (people[m.sender_id]?.display_name || people[m.sender_id]?.username || "Участник")}</small>
              <div className={m.sender_id === userId ? "chat-bubble mine" : "chat-bubble"}>
              {m.deleted_at ? <p className="chat-deleted-message">Сообщение удалено</p> : m.body && <p>{(m.body.startsWith("[[BOARD_INVITE:")?m.body.slice(m.body.indexOf("]]" )+2).trim():m.body)}{m.edited_at && <small className="chat-edited-mark"> · изменено</small>}</p>}{!m.deleted_at && m.body?.startsWith("[[BOARD_INVITE:")&&m.sender_id!==userId&&<button className="tool-secondary" type="button" onClick={()=>acceptBoardInvite(m)}>Принять приглашение в доску</button>}
              {!m.deleted_at && m.attachment_url && m.attachment_type?.startsWith("image/") && <a className="chat-image-link" href={m.attachment_url} target="_blank" rel="noreferrer"><img className="chat-image" src={m.attachment_url} alt={m.attachment_name || "Изображение в чате"}/></a>}
              {m.attachment_name && <small className="chat-attachment-name">{m.attachment_name}</small>}
              <time>{new Date(m.created_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}</time>
               {!m.deleted_at && <div className="chat-message-reactions">
                 {Array.from(new Set(messageReactions.filter(reaction => reaction.message_id === m.id).map(reaction => reaction.emoji))).map(emoji => {
                   const matches = messageReactions.filter(reaction => reaction.message_id === m.id && reaction.emoji === emoji);
                   return <button type="button" key={emoji} className={matches.some(reaction => reaction.user_id === userId) ? "active" : ""} title={matches.map(reaction => people[reaction.user_id]?.display_name || "Участник").join(", ")} onClick={() => void toggleReaction(m, emoji)}>{emoji}<small>{matches.length}</small></button>;
                 })}
                 <div className="chat-reaction-picker-wrap">
                   <button type="button" className="chat-reaction-add" aria-label="Добавить реакцию" title="Добавить реакцию" onClick={() => setReactionPickerFor(current => current === m.id ? null : m.id)}>＋</button>
                   {reactionPickerFor === m.id && <div className="chat-reaction-picker">{REACTION_EMOJIS.map(emoji => <button type="button" key={emoji} onClick={() => { void toggleReaction(m, emoji); setReactionPickerFor(null); }}>{emoji}</button>)}</div>}
                 </div>
               </div>}

               {m.sender_id === userId && !m.deleted_at && !m.body?.startsWith("[[BOARD_INVITE:") && Date.now() - new Date(m.created_at).getTime() <= 15 * 60 * 1000 && <div className="chat-message-tools"><button type="button" onClick={() => void editMessage(m)}>Изменить</button><button type="button" onClick={() => void deleteMessage(m)}>Удалить</button></div>}
               {m.sender_id === userId && !m.deleted_at && conversationReads.some(read => read.user_id !== userId && new Date(read.last_read_at).getTime() >= new Date(m.created_at).getTime()) && <small className="chat-read-status">Прочитано</small>}
              </div>
              </div>
            </div>)}{visibleMessages.length === 0 && <p className="chat-empty">{messageSearch ? "Совпадений в загруженных сообщениях нет." : "Это начало вашей переписки."}</p>}</div>
            {activeBlocked && <p className="chat-blocked-notice">{blockedUserIds.includes(active.user_one === userId ? active.user_two : active.user_one) ? "Вы заблокировали этого пользователя. Разблокируйте его, чтобы продолжить общение." : "Этот пользователь ограничил общение с вами."}</p>}
            <form className="chat-compose chat-compose-stack" onSubmit={sendMessage}>
              {photo && <div className="chat-photo-preview"><img src={URL.createObjectURL(photo)} alt="Предпросмотр"/><span>{photo.name}</span><button type="button" onClick={() => setPhoto(null)}>Убрать</button></div>}
              <div className="chat-compose-row">
                <label className="chat-attach-button" htmlFor="chat-photo" title="Прикрепить изображение">＋ Фото</label>
                <input id="chat-photo" className="chat-file-input" type="file" accept="image/*" disabled={activeBlocked} onChange={e => setPhoto(e.target.files?.[0] || null)}/>
                <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={5000} disabled={activeBlocked} placeholder={activeBlocked ? "Отправка сообщений недоступна" : "Напишите сообщение…"}/>
                <button className="tool-primary" disabled={busy || activeBlocked || (!draft.trim() && !photo)}>Отправить</button>
              </div>
            </form>
          </> : <div className="chat-placeholder"><span>✉</span><h2>Выберите переписку</h2><p>Ваши диалоги находятся слева. Новый чат можно создать в любой момент.</p></div>}
        </section>
      </div>
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
