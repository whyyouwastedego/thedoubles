"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import DoubleLogo from "../../../components/brand/DoubleLogo";

type Profile = { user_id:string; username:string; display_name:string; avatar_url:string|null; banner_url:string|null; description:string|null; telegram_url:string|null; github_url:string|null; discord_url:string|null; max_url:string|null; is_verified:boolean };
type PollOption = { id:string; label:string; position:number };
type PollVote = { option_id:string; user_id:string };
type Poll = { id:string; question:string; poll_options:PollOption[]; poll_votes?:PollVote[] };
type Post = { id:string; user_id:string; content:string; image_url:string|null; created_at:string; shared_post_id?:string|null; post_polls:Poll[]|Poll|null };
type Like = {post_id:string;user_id:string};
type Comment = {id:string;post_id:string;user_id:string;content:string;created_at:string};
type Person = {user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified:boolean};
const socials = [["telegram_url","Telegram"],["github_url","GitHub"],["discord_url","Discord"],["max_url","MAX"]] as const;

export default function PublicProfilePage() {
 const params=useParams<{username:string}>(),username=params.username||"";
 const [profile,setProfile]=useState<Profile|null>(null),[posts,setPosts]=useState<Post[]>([]),[isOwner,setIsOwner]=useState(false),[userId,setUserId]=useState(""),[isAdmin,setIsAdmin]=useState(false);
 const [pinnedPost,setPinnedPost]=useState<string|null>(null),[likes,setLikes]=useState<Like[]>([]),[comments,setComments]=useState<Comment[]>([]),[people,setPeople]=useState<Record<string,Person>>({}),[drafts,setDrafts]=useState<Record<string,string>>({}),[views,setViews]=useState<Record<string,number>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("Загружаем профиль…");
 async function load(){
  if(!supabase)return;
  const [{data:auth},{data,error}]=await Promise.all([supabase.auth.getUser(),supabase.from("profiles").select("user_id,username,display_name,avatar_url,banner_url,description,telegram_url,github_url,discord_url,max_url,is_verified").eq("username",username).maybeSingle()]);
  if(error||!data){setNotice(error?.message||"Пользователь не найден.");return;}
  const uid=auth.user?.id||"";setUserId(uid);setIsOwner(uid===data.user_id);
  const [{data:pin},{data:rows,error:postError},{data:admin}]=await Promise.all([
   supabase.from("pinned_posts").select("post_id").eq("user_id",data.user_id).maybeSingle(),
   supabase.from("posts").select("id,user_id,content,image_url,created_at,shared_post_id,post_polls(id,question,poll_options(id,label,position),poll_votes(option_id,user_id))").eq("user_id",data.user_id).order("created_at",{ascending:false}).limit(100),
   supabase.rpc("is_admin")
  ]);
  setProfile(data as Profile);setPinnedPost(pin?.post_id||null);setIsAdmin(admin===true);
  if(postError){setNotice("Не удалось загрузить публикации: "+postError.message);return;}
  const list=(rows||[]) as unknown as Post[];setPosts(list);
  const ids=list.map(p=>p.id);
  const [likeRows,commentRows,viewRows]=await Promise.all([
   ids.length?supabase.from("post_likes").select("post_id,user_id").in("post_id",ids):Promise.resolve({data:[]}),
   ids.length?supabase.from("post_comments").select("id,post_id,user_id,content,created_at").in("post_id",ids).order("created_at"):Promise.resolve({data:[]}),
   ids.length?supabase.from("post_views").select("post_id,user_id").in("post_id",ids):Promise.resolve({data:[]})
  ]);
  setLikes((likeRows.data||[]) as Like[]);setComments((commentRows.data||[]) as Comment[]);
  const countMap:Record<string,number>={};(viewRows.data||[]).forEach((v:any)=>countMap[v.post_id]=(countMap[v.post_id]||0)+1);setViews(countMap);
  const commenterIds=[...new Set((commentRows.data||[]).map((c:any)=>c.user_id))];
  if(commenterIds.length){const {data:ps}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",commenterIds);const map:Record<string,Person>={};(ps||[]).forEach(p=>map[p.user_id]=p as Person);setPeople(map);}
  if(uid&&ids.length) await supabase.rpc("record_post_views",{post_ids:ids});
  setNotice("");
 }
 useEffect(()=>{void load();},[username]);
 async function like(postId:string){if(!supabase||!userId)return;const liked=likes.some(x=>x.post_id===postId&&x.user_id===userId);const result=liked?await supabase.from("post_likes").delete().eq("post_id",postId).eq("user_id",userId):await supabase.from("post_likes").insert({post_id:postId,user_id:userId});if(result.error)setNotice(result.error.message);else await load();}
 async function comment(postId:string){if(!supabase||!userId)return;const content=(drafts[postId]||"").trim();if(!content)return;const {error}=await supabase.from("post_comments").insert({post_id:postId,user_id:userId,content});if(error)setNotice(error.message);else{setDrafts(x=>({...x,[postId]:""}));await load();}}
 async function share(post:Post){if(!supabase||!userId)return;const {error}=await supabase.from("posts").insert({user_id:userId,content:"↗ Поделился публикацией\\n\\n"+post.content+"\\n\\nОригинал: "+window.location.origin+"/feed?post="+post.id,shared_post_id:post.id});if(error)setNotice(error.message);else await load();}
 async function removeComment(item:Comment){if(!supabase||(!isAdmin&&item.user_id!==userId))return;const {error}=await supabase.from("post_comments").delete().eq("id",item.id);if(error)setNotice(error.message);else await load();}
 return <main className="tool-page"><header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/tools">Все разделы</a><a href="/account">Мой аккаунт</a></nav></header>
 <section className="tool-content feed-content"><div className="tool-eyebrow">THE DOUBLE / PROFILE</div>
 {profile&&<><div className="public-profile-card">{profile.banner_url&&<div className="public-profile-banner" style={{backgroundImage:"url("+JSON.stringify(profile.banner_url)+")"}}/>}<div className="public-profile-main"><div className="public-profile-avatar">{profile.avatar_url?<img src={profile.avatar_url} alt="Аватар"/>:(profile.display_name||"?").slice(0,1).toUpperCase()}</div><div className="public-profile-identity"><h1>{profile.display_name} {profile.is_verified&&<span className="verified-badge" title="Подтверждённый профиль">✓</span>}</h1><p>@{profile.username}</p></div>{isOwner&&<a className="tool-secondary profile-edit-link" href="/account/settings">Настроить профиль</a>}</div>{profile.description&&<p className="public-profile-bio">{profile.description}</p>}<div className="profile-socials">{socials.map(([field,label])=>profile[field]?<a key={field} href={profile[field]!} target="_blank" rel="noopener noreferrer">{label} ↗</a>:null)}</div><div className="public-profile-count">{posts.length} публикаций</div></div>
 <h2 className="feed-section-title">Публикации</h2><div className="feed-list">{posts.slice().sort((a,b)=>(a.id===pinnedPost?-1:0)-(b.id===pinnedPost?-1:0)||new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).map(post=>{const poll=Array.isArray(post.post_polls)?post.post_polls[0]:post.post_polls;const postLikes=likes.filter(x=>x.post_id===post.id),postComments=comments.filter(x=>x.post_id===post.id);return <article className={"feed-post"+(pinnedPost===post.id?" pinned-profile-post":"")} key={post.id}>
 <div className="profile-post-toolbar">{pinnedPost===post.id&&<span className="pinned-label">📌 Закреплено</span>}<div className="feed-post-date">{new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</div>{isOwner&&<div className="profile-post-actions"><button className="tool-secondary" onClick={async()=>{if(!supabase||busy)return;setBusy(true);const result=pinnedPost===post.id?await supabase.from("pinned_posts").delete().eq("user_id",profile!.user_id):await supabase.from("pinned_posts").upsert({user_id:profile!.user_id,post_id:post.id});if(result.error)setNotice(result.error.message);else setPinnedPost(pinnedPost===post.id?null:post.id);setBusy(false);}}>{pinnedPost===post.id?"Открепить":"Закрепить"}</button><button className="post-delete" onClick={async()=>{if(!supabase||!window.confirm("Удалить публикацию?"))return;const {error}=await supabase.from("posts").delete().eq("id",post.id);if(error)setNotice(error.message);else{setPosts(items=>items.filter(x=>x.id!==post.id));if(pinnedPost===post.id)setPinnedPost(null);}}}>Удалить</button></div>}</div>
 <p className="feed-post-content">{post.content}</p>{post.image_url&&<a className="feed-post-image-link" href={post.image_url} target="_blank" rel="noopener noreferrer"><img className="feed-post-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/></a>}
 {poll&&<section className="feed-poll"><h3>{poll.question}</h3>{poll.poll_options.slice().sort((a,b)=>a.position-b.position).map(option=><div className="profile-poll-result" key={option.id}><span>{option.label}</span></div>)}</section>}
 <div className="post-engagement"><button type="button" onClick={()=>like(post.id)} className={postLikes.some(x=>x.user_id===userId)?"active":""}>♥ {postLikes.length}</button><span>Комментарии: {postComments.length}</span><button type="button" onClick={()=>share(post)}>↗ Репост</button><span>◉ {views[post.id]||0} просмотров</span></div>
 <div className="post-comments">{postComments.map(item=><div className="post-comment" key={item.id}><span className="post-comment-avatar">{people[item.user_id]?.avatar_url?<img src={people[item.user_id].avatar_url!} alt=""/>:(people[item.user_id]?.display_name||"?").slice(0,1).toUpperCase()}</span><div><strong><a href={"/profile/"+encodeURIComponent(people[item.user_id]?.username||"")}>{people[item.user_id]?.display_name||"Участник"}</a></strong><p>{item.content}</p></div>{(isAdmin||item.user_id===userId)&&<button className="post-delete" onClick={()=>removeComment(item)}>×</button>}</div>)}
 {userId&&<form onSubmit={e=>{e.preventDefault();void comment(post.id);}}><input value={drafts[post.id]||""} onChange={e=>setDrafts(x=>({...x,[post.id]:e.target.value}))} placeholder="Написать комментарий…"/><button className="tool-secondary" disabled={!drafts[post.id]?.trim()}>Отправить</button></form>}</div>
 </article>;})}{posts.length===0&&<p className="tool-empty">У пользователя пока нет публикаций.</p>}</div></>}
 {!profile&&<h1>Профиль</h1>}<p className="tool-status" aria-live="polite">{notice}</p></section></main>;
}
