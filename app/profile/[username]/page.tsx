"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import DoubleLogo from "../../../components/brand/DoubleLogo";
import ThemeToggle from "../../../components/ThemeToggle";
import { useOnlineUsers } from "../../../lib/useOnlineUsers";
import ProfilePageBuilder from "../../tools/page-builder/page";

type Profile = { user_id:string; username:string; display_name:string; avatar_url:string|null; banner_url:string|null; description:string|null; telegram_url:string|null; github_url:string|null; discord_url:string|null; max_url:string|null; is_verified:boolean; messages_friends_only?:boolean };
type FriendRequestRow = {id:string;sender_id:string;receiver_id:string;status:"pending"|"accepted"|"declined"};
type PollOption = { id:string; label:string; position:number };
type PollVote = { option_id:string; user_id:string };
type Poll = { id:string; question:string; poll_options:PollOption[]; poll_votes:PollVote[] };
type Post = { id:string; user_id:string; content:string; image_url:string|null; created_at:string; shared_post_id?:string|null; post_polls:Poll[]|Poll|null };
type Like = {post_id:string;user_id:string};
type Comment = {id:string;post_id:string;user_id:string;content:string;created_at:string};
type PublicQuestion = {id:string;question:string;answer:string;created_at:string};
type ProfilePageSettings = {headline:string;intro:string;accent_color:"brass"|"mint"|"blue"};
type ProfileLink = {id:string;label:string;url:string;position:number};
type Person = {user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified:boolean};
const socials = [["telegram_url","Telegram"],["github_url","GitHub"],["discord_url","Discord"],["max_url","MAX"]] as const;

export default function PublicProfilePage() {
 const params=useParams<{username:string}>();
 const username=params.username||"";
 const [profile,setProfile]=useState<Profile|null>(null);
 const onlineUsers=useOnlineUsers();
 const [pageSettings,setPageSettings]=useState<ProfilePageSettings|null>(null);
 const [profileLinks,setProfileLinks]=useState<ProfileLink[]>([]);
 const [publishedQuestions,setPublishedQuestions]=useState<PublicQuestion[]>([]);
 const [posts,setPosts]=useState<Post[]>([]);
 const [isOwner,setIsOwner]=useState(false);
 const [isAdmin,setIsAdmin]=useState(false);
 const [userId,setUserId]=useState("");
 const [pinnedPost,setPinnedPost]=useState<string|null>(null);
 const [likes,setLikes]=useState<Like[]>([]);
 const [comments,setComments]=useState<Comment[]>([]);
 const [people,setPeople]=useState<Record<string,Person>>({});
 const [drafts,setDrafts]=useState<Record<string,string>>({});
 const [views,setViews]=useState<Record<string,number>>({});
 const [friendsCount,setFriendsCount]=useState(0);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("Загружаем профиль…");
 const [friendState,setFriendState]=useState<"none"|"sent"|"incoming"|"friends">("none");
 const [friendRequestId,setFriendRequestId]=useState<string|null>(null);

 async function load() {
  if(!supabase)return;
  const [{data:auth},{data,error}]=await Promise.all([
   supabase.auth.getUser(),
   supabase.from("profiles").select("user_id,username,display_name,avatar_url,banner_url,description,telegram_url,github_url,discord_url,max_url,is_verified,messages_friends_only").eq("username",username).maybeSingle()
  ]);
  if(error||!data){setNotice(error?.message||"Пользователь не найден.");return;}
  const uid=auth.user?.id||"";
  setUserId(uid);
  setIsOwner(uid===data.user_id);
  const {data:admin}=uid?await supabase.rpc("is_admin"):{data:false};
  setIsAdmin(admin===true);
  setProfile(data as Profile);
  const [pageRow,linkRows,questionRows]=await Promise.all([
   supabase.from("profile_pages").select("headline,intro,accent_color").eq("user_id",data.user_id).maybeSingle(),
   supabase.from("profile_links").select("id,label,url,position").eq("user_id",data.user_id).order("position"),
   supabase.from("anonymous_questions").select("id,question,answer,created_at").eq("recipient_id",data.user_id).eq("is_published",true).not("answer","is",null).order("created_at",{ascending:false}).limit(20)
  ]);
  setPageSettings((pageRow.data||null) as ProfilePageSettings|null);
  setProfileLinks((linkRows.data||[]) as ProfileLink[]);
  setPublishedQuestions((questionRows.data||[]) as PublicQuestion[]);
  const {count:friendCount}=await supabase.from("friend_requests").select("id",{count:"exact",head:true}).eq("status","accepted").or("sender_id.eq."+data.user_id+",receiver_id.eq."+data.user_id);
  setFriendsCount(friendCount||0);
  if(uid && uid!==data.user_id){
   const {data:friendResult}=await supabase.from("friend_requests").select("id,sender_id,receiver_id,status")
      .or("and(sender_id.eq."+uid+",receiver_id.eq."+data.user_id+"),and(sender_id.eq."+data.user_id+",receiver_id.eq."+uid+")")
      .order("created_at",{ascending:false}).limit(10);
   const relations=(friendResult||[]) as FriendRequestRow[];
   const accepted=relations.find(item=>item.status==="accepted");
   const pendingIncoming=relations.find(item=>item.status==="pending"&&item.receiver_id===uid);
   const pendingOutgoing=relations.find(item=>item.status==="pending"&&item.sender_id===uid);
   if(accepted){setFriendState("friends");setFriendRequestId(accepted.id);}
   else if(pendingIncoming){setFriendState("incoming");setFriendRequestId(pendingIncoming.id);}
   else if(pendingOutgoing){setFriendState("sent");setFriendRequestId(pendingOutgoing.id);}
   else{setFriendState("none");setFriendRequestId(null);}
  }else{setFriendState("none");setFriendRequestId(null);}
  const [{data:pin},{data:rows,error:postError}]=await Promise.all([
   supabase.from("pinned_posts").select("post_id").eq("user_id",data.user_id).maybeSingle(),
   supabase.from("posts").select("id,user_id,content,image_url,created_at,shared_post_id,post_polls(id,question,poll_options(id,label,position),poll_votes(option_id,user_id))").eq("user_id",data.user_id).order("created_at",{ascending:false}).limit(100)
  ]);
  setPinnedPost(pin?.post_id||null);
  if(postError){setNotice("Не удалось загрузить публикации: "+postError.message);return;}
  const list=(rows||[]) as unknown as Post[];
  setPosts(list);
  const ids=list.map(post=>post.id);
  if(!ids.length){setLikes([]);setComments([]);setViews({});setNotice("");return;}
  const [likeRows,commentRows,viewRows]=await Promise.all([
   supabase.from("post_likes").select("post_id,user_id").in("post_id",ids),
   supabase.from("post_comments").select("id,post_id,user_id,content,created_at").in("post_id",ids).order("created_at",{ascending:true}),
   uid?supabase.rpc("get_post_view_counts",{target_post_ids:ids}):Promise.resolve({data:[],error:null})
  ]);
  setLikes((likeRows.data||[]) as Like[]);
  setComments((commentRows.data||[]) as Comment[]);
  const counts:Record<string,number>={};
  (viewRows.data||[]).forEach((item:{post_id:string;view_count:number})=>{counts[item.post_id]=Number(item.view_count)||0;});
  setViews(counts);
  const authorIds=[...new Set((commentRows.data||[]).map(item=>item.user_id))];
  if(authorIds.length){
   const {data:persons}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",authorIds);
   const map:Record<string,Person>={};
   (persons||[]).forEach(person=>{map[person.user_id]=person as Person;});
   setPeople(map);
  }
  setNotice(viewRows.error?"Не удалось загрузить просмотры: "+viewRows.error.message+" (проверьте миграцию 202612060005_post_views_repair.sql).":"");
 }

 useEffect(()=>{void load();},[username]);
 useEffect(()=>{
  if(!supabase||!userId||!posts.length||typeof IntersectionObserver==="undefined")return;
  const recording=new Set<string>();
  const observer=new IntersectionObserver(entries=>{
   entries.forEach(entry=>{
    if(!entry.isIntersecting)return;
    const postId=(entry.target as HTMLElement).dataset.postId;
    if(!postId)return;
    if(recording.has(postId))return;
    recording.add(postId);
    void supabase!.rpc("record_post_views",{target_post_ids:[postId]}).then(({data,error})=>{
     recording.delete(postId);
     if(error){setNotice("Не удалось записать просмотр: "+error.message+" (проверьте миграцию 202612060005_post_views_repair.sql).");return;}
     observer.unobserve(entry.target);
     const count=Number((data||[]).find((row:{post_id:string;view_count:number})=>row.post_id===postId)?.view_count)||0;
     setViews(current=>({...current,[postId]:count}));
    });
   });
  },{threshold:0.15});
  document.querySelectorAll<HTMLElement>(".profile-view-post[data-post-id]").forEach(node=>observer.observe(node));
  return()=>observer.disconnect();
 },[posts,userId]);


 async function sendFriendRequest(){
  if(!supabase||!userId||!profile||isOwner)return;
  setBusy(true);
  const {data,error}=await supabase.rpc("request_friend",{p_user_id:profile.user_id});
  if(error)setNotice("Не удалось отправить заявку: "+error.message);
  else{
   if(data==="accepted"){setFriendState("friends");setNotice("Заявки совпали — теперь вы друзья.");}
   else{setFriendState("sent");setNotice("Заявка в друзья отправлена.");}
  }
  setBusy(false);
 }

 async function answerFriendRequest(accept:boolean){
  if(!supabase||!friendRequestId)return;
  setBusy(true);
  const {data,error}=await supabase.rpc("respond_friend_request",{p_request_id:friendRequestId,p_accept:accept});
  if(error)setNotice("Не удалось обработать заявку: "+error.message);
  else{
   setFriendState(accept&&data==="accepted"?"friends":"none");
   setFriendRequestId(null);
   setNotice(accept?"Заявка принята. Теперь вы друзья.":"Заявка отклонена.");
  }
  setBusy(false);
 }

 async function removeFriend(){
  if(!supabase||!profile)return;
  if(!window.confirm("Убрать этого пользователя из друзей?"))return;
  setBusy(true);
  const {error}=await supabase.rpc("remove_friend",{p_user_id:profile.user_id});
  if(error)setNotice("Не удалось удалить из друзей: "+error.message);
  else{setFriendState("none");setFriendRequestId(null);setNotice("Пользователь удалён из друзей.");}
  setBusy(false);
 }

 async function toggleLike(postId:string){
  if(!supabase||!userId)return;
  const liked=likes.some(item=>item.post_id===postId&&item.user_id===userId);
  const result=liked
   ?await supabase.from("post_likes").delete().eq("post_id",postId).eq("user_id",userId)
   :await supabase.from("post_likes").insert({post_id:postId,user_id:userId});
  if(result.error)setNotice("Не удалось изменить лайк: "+result.error.message);
  else await load();
 }

 async function vote(pollId:string,optionId:string){
  if(!supabase||!userId)return;
  const {error}=await supabase.from("poll_votes").insert({poll_id:pollId,option_id:optionId,user_id:userId});
  if(error)setNotice(error.code==="23505"?"Вы уже голосовали в этом опросе.":"Не удалось проголосовать: "+error.message);
  else await load();
 }

 async function addComment(postId:string){
  if(!supabase||!userId)return;
  const content=(drafts[postId]||"").trim();
  if(!content)return;
  const {error}=await supabase.from("post_comments").insert({post_id:postId,user_id:userId,content});
  if(error)setNotice("Не удалось отправить комментарий: "+error.message);
  else{setDrafts(current=>({...current,[postId]:""}));await load();}
 }

 async function sharePost(post:Post){
  if(!supabase||!userId)return;
  const {error}=await supabase.from("posts").insert({
   user_id:userId,
   content:"↗ Поделился публикацией\n\n"+post.content+"\n\nОригинал: "+window.location.origin+"/feed?post="+post.id,
   shared_post_id:post.id
  });
  if(error)setNotice("Не удалось сделать репост: "+error.message);
  else setNotice("Репост опубликован в вашей ленте.");
 }

 async function deleteComment(item:Comment){
  if(!supabase||(!isAdmin&&item.user_id!==userId))return;
  const {error}=await supabase.from("post_comments").delete().eq("id",item.id);
  if(error)setNotice(error.message);
  else await load();
 }

 return <main className="tool-page">
  <header className="tool-topbar"><a className="tool-brand" href="/feed" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/tools">Все разделы</a><a href="/account">Мой аккаунт</a></nav><ThemeToggle /></header>
  <section className="tool-content feed-content">
   <div className="tool-eyebrow">THE DOUBLE / PROFILE</div>
   {profile&&<>
    <div className={"public-profile-card"+(profile.banner_url?" has-banner":"")}>
     {profile.banner_url&&<div className="public-profile-banner" style={{backgroundImage:"url("+JSON.stringify(profile.banner_url)+")"}}/>}
     <div className="public-profile-main">
      <div className="public-profile-avatar">{profile.avatar_url?<img src={profile.avatar_url} alt="Аватар"/>:(profile.display_name||"?").slice(0,1).toUpperCase()}<i className={"presence-dot profile-presence-dot"+(onlineUsers.has(profile.user_id)?" online":"")} title={onlineUsers.has(profile.user_id)?"В сети":"Не в сети"}/></div>
      <div className="public-profile-identity"><h1>{profile.display_name} {profile.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</h1><p>@{profile.username}</p><small className={"profile-online-label"+(onlineUsers.has(profile.user_id)?" online":"")}>{onlineUsers.has(profile.user_id)?"● В сети":"Не в сети"}</small></div>
      {isOwner&&<a className="tool-secondary profile-edit-link" href="/account/settings">Настроить профиль</a>}
      {userId&&!isOwner&&<div className="public-profile-social-actions">
       {friendState==="none"&&<button type="button" className="tool-primary" disabled={busy} onClick={()=>void sendFriendRequest()}>＋ Добавить в друзья</button>}
       {friendState==="sent"&&<button type="button" className="tool-secondary" disabled>Заявка отправлена</button>}
       {friendState==="incoming"&&<button type="button" className="tool-primary" disabled={busy} onClick={()=>void answerFriendRequest(true)}>Принять заявку</button>}
       {friendState==="friends"&&<><span className="profile-friends-pill">✓ Вы друзья</span><button type="button" className="tool-secondary" disabled={busy} onClick={()=>void removeFriend()}>Убрать из друзей</button></>}
       {(!profile.messages_friends_only||friendState==="friends")&&<a className="tool-secondary" href="/chats">Написать</a>}
       {profile.messages_friends_only&&friendState!=="friends"&&<small className="profile-private-message-note">Личные сообщения доступны только друзьям.</small>}
      </div>}
     </div>
     {profile.description&&<p className="public-profile-bio">{profile.description}</p>}
     <div className="profile-socials">{socials.map(([field,label])=>profile[field]?<a key={field} href={profile[field]!} target="_blank" rel="noopener noreferrer">{label} ↗</a>:null)}</div>
     {(isOwner||((pageSettings&&(pageSettings.headline||pageSettings.intro))||profileLinks.length>0))&&<section className={"profile-builder-panel accent-"+(pageSettings?.accent_color||"brass")}><div className="tool-eyebrow">PERSONAL PAGE</div>{pageSettings?.headline&&<h2>{pageSettings.headline}</h2>}{pageSettings?.intro&&<p>{pageSettings.intro}</p>}{profileLinks.length>0&&<div className="profile-builder-links">{profileLinks.map(link=><a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>)}</div>}{isOwner&&<details className="profile-inline-builder-toggle"><summary>Редактировать личную страницу</summary><ProfilePageBuilder /></details>}</section>}
     {!isOwner&&<a className="profile-anonymous-link" href={"/tools/anonymous?to="+encodeURIComponent(profile.username)}>Задать анонимный вопрос ↗</a>}
     {publishedQuestions.length>0&&<section className="profile-public-answers"><h2>Ответы на анонимные вопросы</h2>{publishedQuestions.map(item=><article key={item.id}><p className="profile-question-label">Анонимный вопрос</p><p>{item.question}</p><p className="profile-answer-label">Ответ</p><p>{item.answer}</p></article>)}</section>}
     <div className="public-profile-stats" aria-label="Статистика профиля"><div><strong>{posts.length}</strong><span>Публикаций</span></div><div><strong>{friendsCount}</strong><span>Друзей</span></div></div>
    </div>
    <h2 className="feed-section-title">Публикации</h2>
    <div className="feed-list">{posts.slice().sort((a,b)=>(a.id===pinnedPost?-1:0)-(b.id===pinnedPost?-1:0)||new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).map(post=>{
     const poll=Array.isArray(post.post_polls)?post.post_polls[0]:post.post_polls;
     const postLikes=likes.filter(item=>item.post_id===post.id);
     const postComments=comments.filter(item=>item.post_id===post.id);
     return <article className={"feed-post profile-view-post"+(pinnedPost===post.id?" pinned-profile-post":"")} key={post.id} data-post-id={post.id}>
      <div className="profile-post-toolbar">
       {pinnedPost===post.id&&<span className="pinned-label">📌 Закреплено</span>}
       <div className="feed-post-date">{new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</div>
       {isOwner&&<div className="profile-post-actions">
        <button className="tool-secondary" disabled={busy} onClick={async()=>{
         if(!supabase||busy)return;setBusy(true);
         const result=pinnedPost===post.id?await supabase.from("pinned_posts").delete().eq("user_id",profile.user_id):await supabase.from("pinned_posts").upsert({user_id:profile.user_id,post_id:post.id});
         if(result.error)setNotice(result.error.message);else setPinnedPost(pinnedPost===post.id?null:post.id);
         setBusy(false);
        }}>{pinnedPost===post.id?"Открепить":"Закрепить"}</button>
        <button className="post-delete" onClick={async()=>{
         if(!supabase||!window.confirm("Удалить публикацию?"))return;
         const {error}=await supabase.from("posts").delete().eq("id",post.id);
         if(error)setNotice(error.message);else await load();
        }}>Удалить</button>
       </div>}
      </div>
      <p className="feed-post-content">{post.content}</p>
      {post.image_url&&<a className="feed-post-image-link" href={post.image_url} target="_blank" rel="noopener noreferrer"><img className="feed-post-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/></a>}
      {poll&&<section className="feed-poll profile-feed-poll"><h3>{poll.question}</h3>{poll.poll_options.slice().sort((a,b)=>a.position-b.position).map(option=>{const votes=poll.poll_votes||[],total=votes.length,count=votes.filter(v=>v.option_id===option.id).length,percent=total?Math.round(count/total*100):0,myVote=votes.some(v=>v.user_id===userId);return <button type="button" className={"profile-poll-result"+(votes.some(v=>v.user_id===userId&&v.option_id===option.id)?" chosen":"")} key={option.id} disabled={!userId||myVote} onClick={()=>void vote(poll.id,option.id)}><span>{option.label}</span><i style={{width:myVote?percent+"%":"0%"}}/><small>{myVote?percent+"% · "+count:userId?"Голосовать":"Войдите, чтобы голосовать"}</small></button>;})}<div className="poll-total">{(poll.poll_votes||[]).length} голосов</div></section>}
      <div className="post-actions">
       <button type="button" className={postLikes.some(item=>item.user_id===userId)?"liked":""} onClick={()=>toggleLike(post.id)}>♥ Лайк</button>
       <span>Комментарии · {postComments.length}</span>
       <button type="button" onClick={()=>sharePost(post)}>↗ Репост</button>
       <span>◉ {views[post.id]||0} просмотров</span>
      </div>
      <section className="post-comments">
       <h3>Комментарии</h3>
       {postComments.map(item=><div className="post-comment" key={item.id}>
        <a className="post-comment-avatar" href={people[item.user_id]?.username?"/profile/"+encodeURIComponent(people[item.user_id].username):"#"}>{people[item.user_id]?.avatar_url?<img src={people[item.user_id].avatar_url||undefined} alt=""/>:(people[item.user_id]?.display_name||"У").slice(0,1).toUpperCase()}</a>
        <div className="post-comment-body"><a className="post-comment-author" href={people[item.user_id]?.username?"/profile/"+encodeURIComponent(people[item.user_id].username):"#"}>{people[item.user_id]?.display_name||"Участник"}</a><p>{item.content}</p></div>
        {(isAdmin||item.user_id===userId)&&<button className="post-comment-delete" onClick={()=>deleteComment(item)}>Удалить</button>}
       </div>)}
       {userId&&<form className="post-comment-form" onSubmit={event=>{event.preventDefault();void addComment(post.id);}}>
        <input value={drafts[post.id]||""} maxLength={2000} onChange={event=>setDrafts(current=>({...current,[post.id]:event.target.value}))} placeholder="Написать комментарий…"/>
        <button className="tool-secondary" disabled={!drafts[post.id]?.trim()}>Отправить</button>
       </form>}
      </section>
     </article>;
    })}{posts.length===0&&!notice&&<p className="tool-empty">У пользователя пока нет публикаций.</p>}</div>
   </>}
   {!profile&&<h1>Профиль</h1>}
   <p className="tool-status" aria-live="polite">{notice}</p>
  </section>
 </main>;
}
