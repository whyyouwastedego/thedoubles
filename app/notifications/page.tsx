"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Notice = { id:string; actor_id:string|null; kind:string; entity_id:string|null; created_at:string; read_at:string|null };
type Person = { username:string; display_name:string; avatar_url:string|null; is_verified:boolean };

const labels:Record<string,string> = {
  post_like:"оценил вашу публикацию",
  post_comment:"оставил комментарий к вашей публикации",
  friend_request:"отправил заявку в друзья",\n  friend_accepted:"принял вашу заявку в друзья",
  poll_vote:"проголосовал в вашем опросе"
};

export default function NotificationsPage(){
  const [items,setItems]=useState<Notice[]>([]);
  const [people,setPeople]=useState<Record<string,Person>>({});
  const [notice,setNotice]=useState("Загружаем уведомления…");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.from("notifications").select("id,actor_id,kind,entity_id,created_at,read_at").order("created_at",{ascending:false}).limit(100);
    if(error){setNotice("Не удалось загрузить уведомления: "+error.message);return;}
    const rows=(data||[]) as Notice[];setItems(rows);
    const ids=[...new Set(rows.map(x=>x.actor_id).filter((x):x is string=>Boolean(x)))];
    if(ids.length){const {data:profiles}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);const map:Record<string,Person>={};(profiles||[]).forEach(p=>map[p.user_id]=p as Person);setPeople(map);}
    setNotice(rows.length?"":"Пока нет уведомлений. Здесь появятся реакции, комментарии, заявки в друзья и голоса в опросах.");
  },[]);
  useEffect(()=>{void load();},[load]);
  async function markRead(id:string){
    if(!supabase)return;const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",id);
    if(error){setNotice("Не удалось отметить уведомление: "+error.message);return;}
    setItems(current=>current.map(x=>x.id===id?{...x,read_at:new Date().toISOString()}:x));window.dispatchEvent(new Event("notifications-updated"));
  }
  async function markAll(){
    if(!supabase)return;setBusy(true);const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).is("read_at",null);
    if(error)setNotice("Не удалось отметить уведомления: "+error.message);else{await load();window.dispatchEvent(new Event("notifications-updated"));}setBusy(false);
  }
  const unread=items.filter(x=>!x.read_at).length;
  return <main className="tool-page feature-page"><section className="tool-content feature-content">
    <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div>
    <div className="feature-heading"><div><h1>Уведомления</h1><p className="tool-intro">Всё важное о вашем профиле и публикациях — в одном месте.</p></div><button className="tool-secondary" type="button" disabled={!unread||busy} onClick={()=>void markAll()}>Прочитать все</button></div>
    {unread>0&&<p className="feature-unread-count">{unread} непрочитанных</p>}
    <div className="feature-list">{items.map(item=>{const actor=item.actor_id?people[item.actor_id]:null;return <article className={"feature-notification"+(!item.read_at?" is-unread":"")} key={item.id}>
      <div className="feature-avatar">{actor?.avatar_url?<img src={actor.avatar_url} alt=""/>:(actor?.display_name||"Т").slice(0,1).toUpperCase()}</div>
      <div className="feature-notification-copy"><p><a href={actor?.username?"/profile/"+encodeURIComponent(actor.username):"#"}>{actor?.display_name||"Участник"}</a> {labels[item.kind]||"взаимодействовал с вами"}</p><time>{new Date(item.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</time></div>
      {!item.read_at&&<button className="feature-mark-read" type="button" onClick={()=>void markRead(item.id)}>Прочитано</button>}
      {item.entity_id&&<a className="feature-open-link" href={item.kind==="friend_request"?"/friends":item.kind==="poll_vote"?"/feed?post="+item.entity_id:"/feed?post="+item.entity_id}>Открыть ↗</a>}
    </article>;})}</div>
    {notice&&<p className="tool-status" role="status">{notice}</p>}
  </section></main>;
}
