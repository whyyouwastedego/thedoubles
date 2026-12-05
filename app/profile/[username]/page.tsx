"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import DoubleLogo from "../../../components/brand/DoubleLogo";

type Profile = { user_id:string; username:string; display_name:string; avatar_url:string|null; banner_url:string|null; description:string|null; telegram_url:string|null; github_url:string|null; discord_url:string|null; max_url:string|null; is_verified:boolean };
type PollOption = { id:string; label:string; position:number };
type Poll = { id:string; question:string; poll_options:PollOption[] };
type Post = { id:string; user_id:string; content:string; image_url:string|null; created_at:string; post_polls:Poll[]|Poll|null };
type Like = { post_id:string; user_id:string };
type Comment = { id:string; post_id:string; user_id:string; content:string; created_at:string };
type Person = { user_id:string; username:string; display_name:string; avatar_url:string|null; is_verified:boolean };

const socials = [
  ["telegram_url","Telegram"],["github_url","GitHub"],["discord_url","Discord"],["max_url","MAX"]
] as const;

export default function PublicProfilePage() {
  const params = useParams<{ username:string }>();
  const username = params.username || "";
  const [profile,setProfile] = useState<Profile|null>(null);
  const [posts,setPosts] = useState<Post[]>([]);
  const [isOwner,setIsOwner] = useState(false);
  const [pinnedPost,setPinnedPost] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [userId,setUserId] = useState("");
  const [isAdmin,setIsAdmin] = useState(false);
  const [likes,setLikes] = useState<Like[]>([]);
  const [comments,setComments] = useState<Comment[]>([]);
  const [commentDrafts,setCommentDrafts] = useState<Record<string,string>>({});
  const [people,setPeople] = useState<Record<string,Person>>({});
  const [notice,setNotice] = useState("Загружаем профиль…");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setNotice("Supabase не подключён."); return; }
      const [{data:auth},{data,error}] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("profiles").select("user_id,username,display_name,avatar_url,banner_url,description,telegram_url,github_url,discord_url,max_url,is_verified").eq("username",username).maybeSingle()
      ]);
      if (!active) return;
      if (error || !data) { setNotice(error?.message || "Пользователь не найден."); return; }
      setProfile(data as Profile); setIsOwner(auth.user?.id === data.user_id);
      const {data:pin}=await supabase.from("pinned_posts").select("post_id").eq("user_id",data.user_id).maybeSingle();
      setPinnedPost(pin?.post_id||null);
      const {data:rows,error:postError} = await supabase.from("posts")
        .select("id,user_id,content,image_url,created_at,post_polls(id,question,poll_options(id,label,position))")
        .eq("user_id",data.user_id).order("created_at",{ascending:false}).limit(100);
      if (!active) return;
      if (postError) setNotice("Не удалось загрузить публикации: " + postError.message);
      else {
        const postRows=(rows||[]) as unknown as Post[];
        setPosts(postRows);
        setUserId(auth.user?.id||"");
        const [{data:likeRows},{data:commentRows},{data:adminFlag}] = await Promise.all([
          supabase.from("post_likes").select("post_id,user_id"),
          postRows.length ? supabase.from("post_comments").select("id,post_id,user_id,content,created_at").in("post_id",postRows.map(x=>x.id)).order("created_at",{ascending:true}) : Promise.resolve({data:[]}),
          supabase.rpc("is_admin")
        ]);
        const loadedComments=(commentRows||[]) as Comment[];
        setLikes((likeRows||[]) as Like[]); setComments(loadedComments); setIsAdmin(adminFlag===true);
        const ids=[...new Set([data.user_id,...loadedComments.map(x=>x.user_id)])];
        const {data:peopleRows}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);
        const map:Record<string,Person>={}; (peopleRows||[]).forEach(person=>map[person.user_id]=person as Person);
        setPeople(map); setNotice("");
      }
    }
    load();
    return () => { active = false; };
  },[username]);

  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/tools">Все разделы</a><a href="/account">Мой аккаунт</a></nav></header>
    <section className="tool-content feed-content">
      <div className="tool-eyebrow">THE DOUBLE / PROFILE</div>
      {profile && <>
        <div className="public-profile-card">
          {profile.banner_url && <div className="public-profile-banner" style={{backgroundImage:"url("+JSON.stringify(profile.banner_url)+")"}}/>}
          <div className="public-profile-main">
            <div className="public-profile-avatar">{profile.avatar_url ? <img src={profile.avatar_url} alt="Аватар"/> : (profile.display_name||"?").slice(0,1).toUpperCase()}</div>
            <div className="public-profile-identity"><h1>{profile.display_name} {profile.is_verified&&<span className="verified-badge" title="Подтверждённый профиль">✓</span>}</h1><p>@{profile.username}</p></div>
            {isOwner && <a className="tool-secondary profile-edit-link" href="/account/settings">Настроить профиль</a>}
          </div>
          {profile.description && <p className="public-profile-bio">{profile.description}</p>}
          <div className="profile-socials">{socials.map(([field,label]) => profile[field] ? <a key={field} href={profile[field]!} target="_blank" rel="noopener noreferrer">{label} ↗</a> : null)}</div>
          <div className="public-profile-count">{posts.length} публикаций</div>

        </div>
        <h2 className="feed-section-title">Публикации</h2>
        <div className="feed-list">{posts.slice().sort((a,b)=>(a.id===pinnedPost?-1:0)-(b.id===pinnedPost?-1:0)||new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).map(post => {
          const poll=Array.isArray(post.post_polls) ? post.post_polls[0] : post.post_polls;
          return <article className={"feed-post"+(pinnedPost===post.id?" pinned-profile-post":"")} key={post.id}>
            <div className="profile-post-toolbar">{pinnedPost===post.id&&<span className="pinned-label">📌 Закреплено</span>}<div className="feed-post-date">{new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</div>{isOwner&&<div className="profile-post-actions"><button className="tool-secondary" onClick={async()=>{if(!supabase||busy)return;setBusy(true);const result=pinnedPost===post.id?await supabase.from("pinned_posts").delete().eq("user_id",profile!.user_id):await supabase.from("pinned_posts").upsert({user_id:profile!.user_id,post_id:post.id});if(result.error)setNotice(result.error.message);else setPinnedPost(pinnedPost===post.id?null:post.id);setBusy(false);}}>{pinnedPost===post.id?"Открепить":"Закрепить"}</button><button className="post-delete" onClick={async()=>{if(!supabase||!window.confirm("Удалить публикацию?"))return;setBusy(true);const {error}=await supabase.from("posts").delete().eq("id",post.id);if(error)setNotice(error.message);else{setPosts(items=>items.filter(item=>item.id!==post.id));if(pinnedPost===post.id)setPinnedPost(null);}setBusy(false);}}>Удалить</button></div>}</div>
            <p className="feed-post-content">{post.content}</p>
            {post.image_url && <a className="feed-post-image-link" href={post.image_url} target="_blank" rel="noopener noreferrer"><img className="feed-post-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/></a>}
            {poll && <section className="feed-poll"><h3>{poll.question}</h3>{poll.poll_options.slice().sort((a,b)=>a.position-b.position).map(option=><div className="profile-poll-result" key={option.id}><span>{option.label}</span></div>)}</section>}
          </article>;
        })}{posts.length===0 && !notice && <p className="tool-empty">У пользователя пока нет публикаций.</p>}</div>
      </>}
      {!profile && <h1>Профиль</h1>}
      <p className="tool-status" aria-live="polite">{notice}</p>
    </section>
  </main>;
}
