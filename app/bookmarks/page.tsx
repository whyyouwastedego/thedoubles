"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

type Saved={user_id:string;post_id:string;created_at:string};
type Post={id:string;user_id:string;content:string;image_url:string|null;created_at:string};
type Person={username:string;display_name:string;avatar_url:string|null;is_verified:boolean};

export default function BookmarksPage(){
  const [saved,setSaved]=useState<Saved[]>([]);
  const [posts,setPosts]=useState<Record<string,Post>>({});
  const [people,setPeople]=useState<Record<string,Person>>({});
  const [notice,setNotice]=useState("Загружаем закладки…");
  const load=useCallback(async()=>{
    if(!supabase)return;
    const {data,error}=await supabase.from("post_bookmarks").select("user_id,post_id,created_at").order("created_at",{ascending:false});
    if(error){setNotice("Не удалось загрузить закладки: "+error.message);return;}
    const rows=(data||[]) as Saved[];setSaved(rows);
    const ids=rows.map(x=>x.post_id);
    if(!ids.length){setPosts({});setNotice("Вы пока ничего не сохранили. Добавляйте публикации в закладки из ленты.");return;}
    const {data:postRows,error:postError}=await supabase.from("posts").select("id,user_id,content,image_url,created_at").in("id",ids);
    if(postError){setNotice("Не удалось загрузить публикации: "+postError.message);return;}
    const postMap:Record<string,Post>={};(postRows||[]).forEach(p=>postMap[p.id]=p as Post);setPosts(postMap);
    const authorIds=[...new Set((postRows||[]).map(p=>p.user_id))];
    if(authorIds.length){const {data:profileRows}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",authorIds);const map:Record<string,Person>={};(profileRows||[]).forEach(p=>map[p.user_id]=p as Person);setPeople(map);}
    setNotice("");
  },[]);
  useEffect(()=>{void load();},[load]);
  async function remove(postId:string){
    if(!supabase)return;const {error}=await supabase.from("post_bookmarks").delete().eq("post_id",postId);
    if(error){setNotice("Не удалось удалить закладку: "+error.message);return;}
    setSaved(current=>current.filter(x=>x.post_id!==postId));
  }
  return <main className="tool-page feature-page"><section className="tool-content feature-content">
    <div className="tool-eyebrow">THE DOUBLE / YOUR SPACE</div><div className="feature-heading"><div><h1>Закладки</h1><p className="tool-intro">Публикации, к которым хочется вернуться.</p></div><span className="feature-count">{saved.length} сохранено</span></div>
    <div className="feature-list">{saved.map(item=>{const post=posts[item.post_id];if(!post)return null;const author=people[post.user_id];return <article className="feature-bookmark" key={item.post_id}>
      <div className="feature-bookmark-meta"><a href={author?.username?"/profile/"+encodeURIComponent(author.username):"#"}>{author?.display_name||"Участник"} {author?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</a><time>{new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</time></div>
      <p>{post.content}</p>{post.image_url&&<img className="feature-bookmark-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/>}
      <div className="feature-bookmark-actions"><a href={"/feed?post="+post.id}>К публикации ↗</a><button className="tool-secondary" type="button" onClick={()=>void remove(item.post_id)}>Убрать из закладок</button></div>
    </article>;})}</div>
    {notice&&<p className="tool-status" role="status">{notice}</p>}
  </section></main>;
}
