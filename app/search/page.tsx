"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Person={user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified:boolean};
type Post={id:string;user_id:string;content:string;image_url:string|null;created_at:string};
export default function SearchPage(){
  const [query,setQuery]=useState("");
  const [people,setPeople]=useState<Person[]>([]);
  const [posts,setPosts]=useState<Post[]>([]);
  const [authors,setAuthors]=useState<Record<string,Person>>({});
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("Найдите людей и публикации в сообществе.");
  useEffect(()=>{const q=new URLSearchParams(window.location.search).get("q")||"";setQuery(q);if(q.trim())void search(q);},[]);
  async function search(value:string){
    const q=value.trim();if(!supabase||!q)return;
    setBusy(true);setNotice("Ищем…");
    const [p,postsResult]=await Promise.all([
      supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").ilike("username","%"+q+"%").limit(30),
      supabase.from("posts").select("id,user_id,content,image_url,created_at").ilike("content","%"+q+"%").order("created_at",{ascending:false}).limit(50)
    ]);
    if(p.error||postsResult.error){setNotice("Поиск не выполнен: "+(p.error?.message||postsResult.error?.message));setBusy(false);return;}
    const [nameMatches]=await Promise.all([supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").ilike("display_name","%"+q+"%").limit(30)]);
    const peopleById=new Map<string,Person>();[...(p.data||[]),...(nameMatches.data||[])].forEach(person=>peopleById.set(person.user_id,person as Person));
    const foundPeople=[...peopleById.values()],foundPosts=(postsResult.data||[]) as Post[];
    setPeople(foundPeople);setPosts(foundPosts);
    const ids=[...new Set(foundPosts.map(x=>x.user_id))];
    if(ids.length){const {data}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);const map:Record<string,Person>={};(data||[]).forEach(x=>map[x.user_id]=x as Person);setAuthors(map);}
    setNotice(foundPeople.length||foundPosts.length?"":"Ничего не найдено. Попробуйте другой запрос.");
    setBusy(false);
  }
  function submit(e:FormEvent){e.preventDefault();void search(query);if(typeof window!=="undefined")window.history.replaceState(null,"","/search?q="+encodeURIComponent(query.trim()));}
  return <main className="tool-page feature-page search-page"><section className="tool-content feature-content search-page-content">
    <div className="tool-eyebrow">THE DOUBLE / DISCOVER</div><h1>Поиск</h1><p className="tool-intro">Ищите участников и публикации по всему сообществу.</p>
    <form className="feature-search-form" onSubmit={submit}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Имя, никнейм или ключевые слова…" aria-label="Поисковый запрос"/><button className="tool-primary" disabled={busy||!query.trim()}>{busy?"Ищем…":"Найти"}</button></form>
    {notice&&<p className="tool-status" role="status">{notice}</p>}
    <section className="feature-search-section search-results-section"><div className="feature-section-title"><h2>Участники</h2><span>{people.length}</span></div><div className="feature-people-grid">{people.map(person=><a className="feature-person" href={"/profile/"+encodeURIComponent(person.username)} key={person.user_id}><span className="feature-avatar">{person.avatar_url?<img src={person.avatar_url} alt=""/>:(person.display_name||"У").slice(0,1).toUpperCase()}</span><span><strong>{person.display_name} {person.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</strong><small>@{person.username}</small></span></a>)}</div></section>
    <section className="feature-search-section search-results-section"><div className="feature-section-title"><h2>Публикации</h2><span>{posts.length}</span></div><div className="feature-list">{posts.map(post=>{const author=authors[post.user_id];return <article className="feature-bookmark search-post-result" key={post.id}><div className="feature-bookmark-meta"><a href={author?.username?"/profile/"+encodeURIComponent(author.username):"#"}>{author?.display_name||"Участник"} {author?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</a><time>{new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium"})}</time></div><p>{post.content}</p><a href={"/feed?post="+post.id}>Открыть публикацию ↗</a></article>;})}</div></section>
  </section></main>;
}
