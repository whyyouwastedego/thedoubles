"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";

type Question = { id: string; question: string; answer: string | null; is_published: boolean; created_at: string };

export default function AnonymousQuestionsPage() {
  const [userId,setUserId]=useState("");
  const [username,setUsername]=useState("");
  const [target,setTarget]=useState("");
  const [question,setQuestion]=useState("");
  const [items,setItems]=useState<Question[]>([]);
  const [answers,setAnswers]=useState<Record<string,string>>({});
  const [notice,setNotice]=useState("Загрузка…");
  const [busy,setBusy]=useState(false);

  async function load(uid=userId) {
    if(!supabase||!uid)return;
    const {data,error}=await supabase.from("anonymous_questions").select("id,question,answer,is_published,created_at").eq("recipient_id",uid).order("created_at",{ascending:false});
    if(error)setNotice("Не удалось открыть вопросы. Проверьте SQL-миграцию personal_tools_presence.");
    else{setItems((data||[]) as Question[]);setNotice("");}
  }
  useEffect(()=>{
    if(!supabase){setNotice("Supabase не подключён.");return;}
    const params=new URLSearchParams(window.location.search);
    setTarget(params.get("to")||"");
    supabase.auth.getUser().then(({data})=>{
      if(!data.user){setNotice("Войдите, чтобы просматривать входящие вопросы.");return;}
      setUserId(data.user.id);
      supabase!.from("profiles").select("username").eq("user_id",data.user.id).maybeSingle().then(({data:p})=>setUsername(p?.username||""));
      void load(data.user.id);
    });
  },[]);

  async function send() {
    if(!supabase||!target.trim()||question.trim().length<3||busy)return;
    setBusy(true);
    const {data:recipient,error:lookupError}=await supabase.from("profiles").select("user_id").eq("username",target.trim().replace(/^@/,"")).maybeSingle();
    if(lookupError||!recipient){setNotice("Пользователь с таким @ником не найден.");setBusy(false);return;}
    const {error}=await supabase.from("anonymous_questions").insert({recipient_id:recipient.user_id,question:question.trim()});
    if(error)setNotice("Не удалось отправить вопрос. Возможно, миграция ещё не применена: "+error.message);
    else{setQuestion("");setNotice("Вопрос отправлен анонимно.");}
    setBusy(false);
  }
  async function answer(item:Question) {
    if(!supabase)return;
    const value=(answers[item.id]||"").trim();
    const {error}=await supabase.from("anonymous_questions").update({answer:value||null,answered_at:value?new Date().toISOString():null,is_published:value?item.is_published:false}).eq("id",item.id).eq("recipient_id",userId);
    if(error)setNotice(error.message);else await load();
  }
  async function togglePublished(item:Question) {
    if(!supabase)return;
    const {error}=await supabase.from("anonymous_questions").update({is_published:!item.is_published}).eq("id",item.id).eq("recipient_id",userId);
    if(error)setNotice(error.message);else await load();
  }
  async function remove(id:string) {
    if(!supabase||!window.confirm("Удалить вопрос?"))return;
    const {error}=await supabase.from("anonymous_questions").delete().eq("id",id).eq("recipient_id",userId);
    if(error)setNotice(error.message);else await load();
  }

  return <main className="tool-page personal-tool-page"><section className="tool-content personal-tool-content">
    <div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div>
    <div className="personal-tool-heading"><div><h1>Анонимные вопросы</h1><p className="tool-intro">Задавайте вопросы без раскрытия отправителя и отвечайте на них в профиле.</p></div><a className="tool-secondary" href="/tools">Все инструменты</a></div>
    <section className="personal-tool-editor anonymous-send"><div className="personal-tool-kicker">ОТПРАВИТЬ ВОПРОС</div><label>Кому отправить</label><input className="tool-input" value={target} onChange={e=>setTarget(e.target.value)} placeholder="@username"/><label>Ваш вопрос</label><textarea className="tool-textarea" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={2000} placeholder="Напишите что-нибудь интересное…"/><div className="personal-tool-actions"><button className="tool-primary" type="button" disabled={busy||question.trim().length<3||!target.trim()} onClick={()=>void send()}>{busy?"Отправляем…":"Отправить анонимно"}</button></div></section>
    {notice&&<p className="tool-status">{notice}</p>}
    {userId&&<><div className="personal-tool-list-heading"><h2>Входящие вопросы</h2><span>{items.length}</span></div><div className="anonymous-question-list">{items.map(item=><article className="anonymous-question-card" key={item.id}><time>{new Date(item.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</time><p className="anonymous-question-text">{item.question}</p><textarea className="tool-textarea" value={answers[item.id]??item.answer??""} onChange={e=>setAnswers(current=>({...current,[item.id]:e.target.value}))} maxLength={4000} placeholder="Ваш ответ…"/><div className="personal-tool-actions"><button type="button" className="tool-primary" onClick={()=>void answer(item)}>Сохранить ответ</button>{item.answer&&<button type="button" className="tool-secondary" onClick={()=>void togglePublished(item)}>{item.is_published?"Скрыть в профиле":"Опубликовать в профиле"}</button>}<button type="button" className="tool-danger" onClick={()=>void remove(item.id)}>Удалить</button></div></article>)}</div>{!items.length&&!notice&&<p className="personal-tool-empty">Пока нет входящих вопросов. Поделитесь ссылкой на профиль.</p>}<p className="anonymous-share-link">Ваша ссылка: <a href={"/tools/anonymous?to="+encodeURIComponent(username)}>{typeof window!=="undefined"?window.location.origin:""} /tools/anonymous?to={username}</a></p></>}
  </section></main>;
}
