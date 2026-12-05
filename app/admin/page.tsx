"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type AdminProfile={user_id:string;username:string;display_name:string;is_verified:boolean};
type Item = { id:string; post_id?:string; reporter_id?:string; user_id?:string; reason?:string; category?:string; subject?:string; message?:string; status:string; created_at:string };
const statusLabels:Record<string,string>={open:"Новая",reviewing:"На рассмотрении",resolved:"Решена",dismissed:"Отклонена"};

export default function AdminPage(){
 const [allowed,setAllowed]=useState(false),[ready,setReady]=useState(false),[tab,setTab]=useState<"reports"|"feedback"|"verification"|"badges">("reports");
 const [reports,setReports]=useState<Item[]>([]),[feedback,setFeedback]=useState<Item[]>([]),[verification,setVerification]=useState<any[]>([]),[adminProfiles,setAdminProfiles]=useState<AdminProfile[]>([]),[notice,setNotice]=useState("Проверяем права администратора…");
 const load=useCallback(async()=>{
  if(!supabase)return;
  const {data:auth}=await supabase.auth.getUser();
  if(!auth.user){setNotice("Войдите в аккаунт.");setReady(true);return;}
  const {data:admin,error}=await supabase.rpc("is_admin");
  if(error||admin!==true){setNotice("Доступ только для администраторов.");setReady(true);return;}
  setAllowed(true);
  const [r,f,v,profiles]=await Promise.all([
   supabase.from("post_reports").select("id,post_id,reporter_id,reason,status,created_at").order("created_at",{ascending:false}).limit(300),
   supabase.from("user_feedback").select("id,user_id,category,subject,message,status,created_at").order("created_at",{ascending:false}).limit(300),
   supabase.from("verification_requests").select("id,user_id,reason,evidence_url,status,created_at").eq("status","pending").order("created_at",{ascending:false}).limit(300),
   supabase.from("profiles").select("user_id,username,display_name,is_verified").order("display_name").limit(1000)
  ]);
  if(r.error||f.error||v.error||profiles.error)setNotice("Ошибка загрузки: "+(r.error?.message||f.error?.message||v.error?.message||profiles.error?.message));
  else{setReports((r.data||[]) as Item[]);setFeedback((f.data||[]) as Item[]);setVerification(v.data||[]);setAdminProfiles((profiles.data||[]) as AdminProfile[]);setNotice("");}
  setReady(true);
 },[]);
 useEffect(()=>{load();},[load]);
 async function update(item:Item,table:"post_reports"|"user_feedback",status:string){
  if(!supabase)return;
  const {error}=await supabase.from(table).update({status}).eq("id",item.id);
  if(error)setNotice("Не удалось обновить: "+error.message);else await load();
 }
 const rows=tab==="reports"?reports:feedback;
 async function setVerified(profile:AdminProfile,verified:boolean){if(!supabase)return;const {error}=await supabase.rpc("admin_set_user_verified",{target_user_id:profile.user_id,verified});if(error)setNotice("Не удалось изменить галочку: "+error.message);else await load();}
 return <main className="tool-page"><header className="tool-topbar"><a className="tool-brand" href="/tools"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/feedback">Обратная связь</a><a href="/tools">Все разделы</a></nav></header>
 <section className="tool-content feed-content"><div className="tool-eyebrow">THE DOUBLE / MODERATION</div><h1>Панель администратора</h1>
 {!ready&&<p className="tool-status">{notice}</p>}
 {ready&&!allowed&&<p className="tool-status">{notice}</p>}
 {allowed&&<><div className="admin-tabs"><button className={tab==="reports"?"selected":""} onClick={()=>setTab("reports")}>Жалобы на посты ({reports.length})</button><button className={tab==="feedback"?"selected":""} onClick={()=>setTab("feedback")}>Обращения ({feedback.length})</button><button className={tab==="verification"?"selected":""} onClick={()=>setTab("verification")}>Заявки ({verification.length})</button><button className={tab==="badges"?"selected":""} onClick={()=>setTab("badges")}>Галочки</button></div>
 <div className="feed-list">{tab==="badges"?adminProfiles.map(profile=><article className="feed-post" key={profile.user_id}><div className="feed-post-head"><strong>{profile.display_name} @{profile.username}</strong><span>{profile.is_verified?"✓ Верифицирован":"Без галочки"}</span></div><small>{profile.user_id}</small><div className="admin-actions"><button className="tool-secondary" onClick={()=>setVerified(profile,!profile.is_verified)}>{profile.is_verified?"Снять галочку":"Выдать галочку"}</button></div></article>):tab==="verification"?verification.map(item=><article className="feed-post" key={item.id}><div className="feed-post-head"><strong>Заявка на верификацию</strong><span className="admin-status">Ожидает решения</span></div><p>Пользователь: {item.user_id}</p><p>{item.reason}</p>{item.evidence_url&&<p><a href={item.evidence_url} target="_blank" rel="noopener noreferrer">Ссылка на подтверждение ↗</a></p>}<small>{new Date(item.created_at).toLocaleString("ru-RU")}</small><div className="admin-actions"><button className="tool-secondary" onClick={async()=>{if(!supabase)return;const {error}=await supabase.rpc("admin_review_verification",{request_id:item.id,decision:"approved",note:"Подтверждено администратором"});if(error)setNotice(error.message);else await load();}}>Одобрить и выдать галочку</button><button className="tool-secondary" onClick={async()=>{if(!supabase)return;const note=window.prompt("Причина отказа (необязательно)")||"";const {error}=await supabase.rpc("admin_review_verification",{request_id:item.id,decision:"rejected",note});if(error)setNotice(error.message);else await load();}}>Отклонить</button></div></article>):rows.map(item=><article className="feed-post" key={item.id}><div className="feed-post-head"><strong>{tab==="reports"?"Жалоба на публикацию":"Обращение пользователя"}</strong><span className="admin-status">{statusLabels[item.status]||item.status}</span></div>
 {tab==="reports"?<><p>Пост: <a href={"/feed?post="+item.post_id}>Открыть публикацию ↗</a></p><p>{item.reason}</p><small>Автор жалобы: {item.reporter_id}</small></>:<><p><strong>{item.subject}</strong> · {item.category}</p><p>{item.message}</p><small>Пользователь: {item.user_id}</small></>}
 <small>{new Date(item.created_at).toLocaleString("ru-RU")}</small><div className="admin-actions">{(["open","reviewing","resolved","dismissed"] as const).map(s=><button key={s} className="tool-secondary" disabled={item.status===s} onClick={()=>update(item,tab==="reports"?"post_reports":"user_feedback",s)}>{statusLabels[s]}</button>)}</div></article>)}{(tab==="verification"?verification.length:tab==="badges"?adminProfiles.length:rows.length)===0&&<p className="tool-empty">Пока нет записей.</p>}</div></>}
 <p className="tool-status" aria-live="polite">{notice}</p></section></main>;
}
