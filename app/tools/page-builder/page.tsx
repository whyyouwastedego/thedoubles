"use client";

import { useEffect,useState } from "react";
import { supabase } from "../../../lib/supabase";

type ProfilePage={headline:string;intro:string;accent_color:"brass"|"mint"|"blue"};
type ProfileLink={id:string;label:string;url:string;position:number};

export default function ProfilePageBuilder(){
 const [userId,setUserId]=useState("");
 const [username,setUsername]=useState("");
 const [settings,setSettings]=useState<ProfilePage>({headline:"",intro:"",accent_color:"brass"});
 const [links,setLinks]=useState<ProfileLink[]>([]);
 const [label,setLabel]=useState("");
 const [url,setUrl]=useState("");
 const [notice,setNotice]=useState("Загрузка страницы…");
 const [busy,setBusy]=useState(false);
 async function load(uid:string){
  if(!supabase)return;
  const [{data:page},{data:rows,error}]=await Promise.all([
   supabase.from("profile_pages").select("headline,intro,accent_color").eq("user_id",uid).maybeSingle(),
   supabase.from("profile_links").select("id,label,url,position").eq("user_id",uid).order("position")
  ]);
  if(error)setNotice("Не удалось загрузить конструктор. Проверьте SQL-миграцию personal_tools_presence.");
  else{if(page)setSettings(page as ProfilePage);setLinks((rows||[]) as ProfileLink[]);setNotice("");}
 }
 useEffect(()=>{
  if(!supabase){setNotice("Supabase не подключён.");return;}
  supabase.auth.getUser().then(async({data})=>{
   if(!data.user){setNotice("Войдите в аккаунт.");return;}
   setUserId(data.user.id);
   const {data:p}=await supabase!.from("profiles").select("username").eq("user_id",data.user.id).maybeSingle();
   setUsername(p?.username||"");
   await load(data.user.id);
  });
 },[]);
 async function save(){
  if(!supabase||!userId||busy)return;
  setBusy(true);
  const {error}=await supabase.from("profile_pages").upsert({...settings,user_id:userId,updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error)setNotice("Не удалось сохранить: "+error.message);else setNotice("Оформление страницы сохранено.");
  setBusy(false);
 }
 async function addLink(){
  if(!supabase||!userId||!label.trim()||!url.trim())return;
  const safeUrl=/^https?:\/\//i.test(url.trim())?url.trim():"https://"+url.trim();
  const {error}=await supabase.from("profile_links").insert({user_id:userId,label:label.trim(),url:safeUrl,position:links.length});
  if(error)setNotice(error.message);else{setLabel("");setUrl("");await load(userId);}
 }
 async function removeLink(id:string){
  if(!supabase)return;
  const {error}=await supabase.from("profile_links").delete().eq("id",id).eq("user_id",userId);
  if(error)setNotice(error.message);else await load(userId);
 }
 return <section className="tool-page personal-tool-page profile-inline-page-builder"><div className="tool-content personal-tool-content">
  <div className="tool-eyebrow">THE DOUBLE / PROFILE STUDIO</div>
  <div className="personal-tool-heading"><div><h1>Конструктор страницы</h1><p className="tool-intro">Настройте вступление и ссылки в своём публичном профиле.</p></div><a className="tool-secondary" href="/tools">Все инструменты</a></div>
  {notice&&<p className="tool-status">{notice}</p>}
  <section className="personal-tool-editor"><div className="personal-tool-kicker">ОФОРМЛЕНИЕ</div><label>Заголовок страницы</label><input className="tool-input" maxLength={100} value={settings.headline} onChange={e=>setSettings(s=>({...s,headline:e.target.value}))} placeholder="Например: Мои проекты и идеи"/><label>Короткое вступление</label><textarea className="tool-textarea" maxLength={1000} value={settings.intro} onChange={e=>setSettings(s=>({...s,intro:e.target.value}))} placeholder="Расскажите о себе или своей странице…"/><label>Акцентный цвет</label><div className="builder-colors">{([{id:"brass",name:"Латунь"},{id:"mint",name:"Мята"},{id:"blue",name:"Синий"}] as const).map(color=><button type="button" key={color.id} className={"builder-color "+(settings.accent_color===color.id?"selected":"")} onClick={()=>setSettings(s=>({...s,accent_color:color.id}))}><i className={"builder-color-dot "+color.id}/>{color.name}</button>)}</div><div className="personal-tool-actions"><button type="button" className="tool-primary" disabled={busy} onClick={()=>void save()}>{busy?"Сохраняем…":"Сохранить страницу"}</button><a className="tool-secondary" href={username?"/profile/"+encodeURIComponent(username):"/account/settings"}>Посмотреть профиль ↗</a></div></section>
  <div className="personal-tool-list-heading"><h2>Ссылки на странице</h2><span>{links.length}</span></div>
  <section className="personal-tool-editor"><label>Название ссылки</label><input className="tool-input" value={label} maxLength={60} onChange={e=>setLabel(e.target.value)} placeholder="Портфолио, Telegram…"/><label>Адрес</label><input className="tool-input" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://example.com"/><div className="personal-tool-actions"><button type="button" className="tool-primary" disabled={!label.trim()||!url.trim()} onClick={()=>void addLink()}>Добавить ссылку</button></div></section>
  <div className="builder-link-list">{links.map(link=><div className="builder-link-row" key={link.id}><div><strong>{link.label}</strong><small>{link.url}</small></div><button type="button" className="tool-danger" onClick={()=>void removeLink(link.id)}>Удалить</button></div>)}</div>
 </div></section>;
}
