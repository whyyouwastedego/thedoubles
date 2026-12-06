"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type PollOption={id:string;label:string;position:number};
type PollVote={option_id:string;user_id:string};
type Poll={id:string;question:string;poll_options:PollOption[];poll_votes:PollVote[]};
type Post={id:string;user_id:string;content:string;image_url:string|null;created_at:string;post_polls:Poll[]|Poll|null};
type Profile={user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified?:boolean};
type Comment={id:string;post_id:string;user_id:string;content:string;created_at:string};
type Like={post_id:string;user_id:string};

const imageTypes=["image/jpeg","image/png","image/webp","image/gif"];
export default function FeedPage(){
 const [userId,setUserId]=useState(""),[isAdmin,setIsAdmin]=useState(false),[draft,setDraft]=useState(""),[photo,setPhoto]=useState<File|null>(null),[composerOpen,setComposerOpen]=useState(false);
 const [pollEnabled,setPollEnabled]=useState(false),[pollQuestion,setPollQuestion]=useState(""),[pollOptions,setPollOptions]=useState(["",""]);
 const [posts,setPosts]=useState<Post[]>([]),[profiles,setProfiles]=useState<Record<string,Profile>>({}),[people,setPeople]=useState<Profile[]>([]);
 const [likes,setLikes]=useState<Like[]>([]),[comments,setComments]=useState<Comment[]>([]),[commentDrafts,setCommentDrafts]=useState<Record<string,string>>({}),[views,setViews]=useState<Record<string,number>>({}),[bookmarks,setBookmarks]=useState<string[]>([]);
 const [shareTargets,setShareTargets]=useState<Record<string,string>>({}),[notice,setNotice]=useState("Загружаем ленту…"),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  if(!supabase){setNotice("Supabase не подключён.");return;}
  const {data:auth}=await supabase.auth.getUser();if(!auth.user){setNotice("Войдите в аккаунт.");return;}setUserId(auth.user.id);
  const {data:admin}=await supabase.rpc("is_admin");setIsAdmin(admin===true);
  const [p,l,c,allPeople,saved]=await Promise.all([
   supabase.from("posts").select("id,user_id,content,image_url,created_at,post_polls(id,question,poll_options(id,label,position),poll_votes(option_id,user_id))").order("created_at",{ascending:false}).limit(100),
   supabase.from("post_likes").select("post_id,user_id"),
   supabase.from("post_comments").select("id,post_id,user_id,content,created_at").order("created_at",{ascending:true}).limit(1000),
   supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").neq("user_id",auth.user.id).order("display_name").limit(500),
   supabase.from("post_bookmarks").select("post_id")
  ]);
  if(p.error){setNotice("Не удалось загрузить публикации: "+p.error.message);return;}
  const rows=(p.data||[]) as unknown as Post[];setPosts(rows);setLikes((l.data||[]) as Like[]);setComments((c.data||[]) as Comment[]);setPeople((allPeople.data||[]) as Profile[]);setBookmarks((saved.data||[]).map(x=>x.post_id));
  let viewNotice="";
  const postIds=rows.map(post=>post.id);
  if(postIds.length){
   const {data:viewRows,error:viewError}=await supabase.rpc("get_post_view_counts",{target_post_ids:postIds});
   if(!viewError){const viewCounts:Record<string,number>={};(viewRows||[]).forEach((view:{post_id:string;view_count:number})=>viewCounts[view.post_id]=Number(view.view_count)||0);setViews(viewCounts);}
   else {setViews({});viewNotice="Счётчик просмотров ещё не настроен. Примените миграцию 202612060005_post_views_repair.sql в Supabase.";}
  }else setViews({});
  const ids=[...new Set([...rows.map(x=>x.user_id),(c.data||[]).map(x=>x.user_id)].flat())];
  if(ids.length){const {data:peopleRows}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);const map:Record<string,Profile>={};(peopleRows||[]).forEach(x=>map[x.user_id]=x as Profile);setProfiles(map);}
  setNotice(viewNotice);
 },[]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{const postId=new URLSearchParams(window.location.search).get("post");if(!postId||!posts.length)return;const target=document.getElementById("post-"+postId);if(target)window.requestAnimationFrame(()=>target.scrollIntoView({behavior:"smooth",block:"center"}));},[posts]);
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
  document.querySelectorAll<HTMLElement>(".feed-post[data-post-id]").forEach(node=>observer.observe(node));
  return()=>observer.disconnect();
 },[posts,userId]);
 async function publish(e:React.FormEvent){e.preventDefault();const content=draft.trim();if(!supabase||!userId||!content||busy)return;
  if(pollEnabled&&(!pollQuestion.trim()||pollOptions.filter(x=>x.trim()).length<2)){setNotice("Для опроса нужны вопрос и минимум два варианта.");return;}
  if(photo&&(!imageTypes.includes(photo.type)||photo.size>8*1024*1024)){setNotice("Фото должно быть JPG, PNG, WebP или GIF и не больше 8 МБ.");return;}
  setBusy(true);let imageUrl:string|null=null,uploadedPath="";
  if(photo){uploadedPath=userId+"/"+Date.now()+"-"+photo.name.replace(/[^a-zA-Z0-9._-]/g,"_");const {error}=await supabase.storage.from("community-media").upload(uploadedPath,photo);if(error){setNotice("Не удалось загрузить фото: "+error.message);setBusy(false);return;}imageUrl=supabase.storage.from("community-media").getPublicUrl(uploadedPath).data.publicUrl;}
  const {data:post,error}=await supabase.from("posts").insert({user_id:userId,content,image_url:imageUrl}).select("id").single();
  if(error||!post){if(uploadedPath)await supabase.storage.from("community-media").remove([uploadedPath]);setNotice("Не удалось опубликовать: "+(error?.message||"ошибка"));setBusy(false);return;}
  if(pollEnabled){const {data:poll,error:pollError}=await supabase.from("post_polls").insert({post_id:post.id,question:pollQuestion.trim()}).select("id").single();
   if(pollError||!poll){await supabase.from("posts").delete().eq("id",post.id);setNotice(pollError?.message||"Не удалось создать опрос.");setBusy(false);return;}
   const options=pollOptions.map((label,position)=>({poll_id:poll.id,label:label.trim(),position})).filter(x=>x.label);const {error:optionError}=await supabase.from("poll_options").insert(options);
   if(optionError){await supabase.from("posts").delete().eq("id",post.id);setNotice(optionError.message);setBusy(false);return;}
  }
  setDraft("");setPhoto(null);setPollEnabled(false);setPollQuestion("");setPollOptions(["",""]);await load();setBusy(false);
 }
 async function vote(pollId:string,optionId:string){if(!supabase||!userId)return;const {error}=await supabase.from("poll_votes").insert({poll_id:pollId,option_id:optionId,user_id:userId});if(error)setNotice(error.code==="23505"?"Вы уже голосовали в этом опросе.":"Не удалось проголосовать: "+error.message);else await load();}
 async function toggleBookmark(postId:string){if(!supabase||!userId)return;const saved=bookmarks.includes(postId);const result=saved?await supabase.from("post_bookmarks").delete().eq("post_id",postId):await supabase.from("post_bookmarks").insert({user_id:userId,post_id:postId});if(result.error)setNotice("Не удалось изменить закладку: "+result.error.message);else setBookmarks(current=>saved?current.filter(id=>id!==postId):[...current,postId]);}
 async function toggleLike(postId:string){if(!supabase||!userId)return;const liked=likes.some(x=>x.post_id===postId&&x.user_id===userId);const result=liked?await supabase.from("post_likes").delete().eq("post_id",postId).eq("user_id",userId):await supabase.from("post_likes").insert({post_id:postId,user_id:userId});if(result.error)setNotice("Не удалось поставить лайк: "+result.error.message);else await load();}
 async function addComment(postId:string){if(!supabase||!userId)return;const content=(commentDrafts[postId]||"").trim();if(!content)return;const {error}=await supabase.from("post_comments").insert({post_id:postId,user_id:userId,content});if(error)setNotice("Не удалось отправить комментарий: "+error.message);else{setCommentDrafts(x=>({...x,[postId]:""}));await load();}}
 async function deleteComment(comment:Comment){if(!supabase||(!isAdmin&&comment.user_id!==userId)||!window.confirm("Удалить комментарий?"))return;const {error}=await supabase.from("post_comments").delete().eq("id",comment.id);if(error)setNotice("Не удалось удалить комментарий: "+error.message);else await load();}
 async function shareBoardToFeed(){if(!supabase||!userId)return;const url=window.location.origin+"/board";const {error}=await supabase.from("posts").insert({user_id:userId,content:"Моя доска для совместной работы: "+url});if(error)setNotice("Не удалось поделиться доской: "+error.message);else{setNotice("Ссылка на доску опубликована в ленте.");await load();}}
 async function reportPost(post:Post){if(!supabase||!userId)return;const reason=window.prompt("Почему вы жалуетесь на эту публикацию?");if(!reason?.trim())return;const {error}=await supabase.from("post_reports").insert({post_id:post.id,reporter_id:userId,reason:reason.trim()});setNotice(error?(error.code==="23505"?"Вы уже отправляли жалобу на этот пост.":"Не удалось отправить жалобу: "+error.message):"Жалоба отправлена модераторам.");}
 async function shareToPage(post:Post){if(!supabase||!userId)return;const {error}=await supabase.from("posts").insert({user_id:userId,content:"↗ Поделился публикацией\n\n"+post.content+"\n\nОригинал: "+window.location.origin+"/feed?post="+post.id,shared_post_id:post.id});if(error)setNotice("Не удалось поделиться: "+error.message);else{setNotice("Публикация добавлена на вашу страницу.");await load();}}
 async function shareToChat(post:Post){if(!supabase||!userId)return;const otherId=shareTargets[post.id];if(!otherId){setNotice("Выберите получателя.");return;}const {data:found}=await supabase.from("conversations").select("id,user_one,user_two").or("and(user_one.eq."+userId+",user_two.eq."+otherId+"),and(user_one.eq."+otherId+",user_two.eq."+userId+")").maybeSingle();let conversation=found;
  if(!conversation){const {data,error}=await supabase.from("conversations").insert({user_one:userId,user_two:otherId}).select("id,user_one,user_two").single();if(error){setNotice("Не удалось открыть диалог: "+error.message);return;}conversation=data;}
  const url=window.location.origin+"/feed?post="+post.id;const {error}=await supabase.from("messages").insert({conversation_id:conversation.id,sender_id:userId,body:"Поделился публикацией: "+url,attachment_path:null,attachment_name:null,attachment_type:null});if(error)setNotice("Не удалось отправить: "+error.message);else setNotice("Публикация отправлена в личные сообщения.");
 }
 async function deletePost(post:Post){if(!supabase||(!isAdmin&&post.user_id!==userId)||!window.confirm("Удалить публикацию?"))return;setBusy(true);const {error}=await supabase.from("posts").delete().eq("id",post.id);if(error)setNotice("Не удалось удалить: "+error.message);else await load();setBusy(false);}
 return <main className="tool-page"><header className="tool-topbar feed-dashboard-topbar"><a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav className="feed-desktop-nav"><a href="/feed">Лента</a><a href="/account">Мой профиль</a><a href="/chats">Сообщения</a><a href="/friends">Друзья</a><a href="/feedback">Обратная связь</a></nav>{isAdmin&&<a className="feed-admin-link" href="/admin">Админ-панель ↗</a>}</header>
 <section className="tool-content feed-content"><div className="tool-eyebrow">THE DOUBLE / COMMUNITY</div><div className="feed-title-row"><div><h1>Лента</h1><p className="tool-intro">Мысли, новости и идеи участников The Double.</p></div><div className="feed-dashboard-actions"><a className="tool-secondary" href="/friends">Друзья</a><button className="feed-add-button" type="button" onClick={()=>setComposerOpen(value=>!value)} aria-label="Создать публикацию">{composerOpen?"×":"＋"}</button></div></div>
 {composerOpen&&<form className="tool-panel post-composer" onSubmit={publish}><label className="tool-field"><span>Новая публикация</span><textarea rows={4} maxLength={5000} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Чем хочешь поделиться?"/></label>
 <div className="post-extra-controls"><label className="chat-attach-button">＋ Фото<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>setPhoto(e.target.files?.[0]||null)} hidden/></label>{photo&&<span className="post-photo-name">{photo.name} <button type="button" onClick={()=>setPhoto(null)}>×</button></span>}<label className="post-poll-toggle"><input type="checkbox" checked={pollEnabled} onChange={e=>setPollEnabled(e.target.checked)}/> Добавить опрос</label></div>
 {pollEnabled&&<div className="post-poll-editor"><label className="tool-field"><span>Вопрос</span><input maxLength={240} value={pollQuestion} onChange={e=>setPollQuestion(e.target.value)} placeholder="Задайте вопрос"/></label>{pollOptions.map((option,index)=><div className="poll-option-edit" key={index}><input maxLength={120} value={option} onChange={e=>setPollOptions(items=>items.map((item,i)=>i===index?e.target.value:item))} placeholder={"Вариант "+(index+1)}/>{pollOptions.length>2&&<button type="button" onClick={()=>setPollOptions(items=>items.filter((_,i)=>i!==index))}>×</button>}</div>)}{pollOptions.length<10&&<button type="button" className="tool-secondary" onClick={()=>setPollOptions(items=>[...items,""])}>＋ Добавить вариант</button>}</div>}
 <div className="post-compose-footer"><span>{draft.length}/5000</span><button className="tool-primary" disabled={busy||!draft.trim()}>{busy?"Публикуем…":"Опубликовать"}</button></div></form>}
 <div className="feed-list">{posts.map(post=>{const author=profiles[post.user_id],poll=Array.isArray(post.post_polls)?post.post_polls[0]:post.post_polls,votes=poll?.poll_votes||[],myVote=votes.some(v=>v.user_id===userId),totalVotes=votes.length,postLikes=likes.filter(x=>x.post_id===post.id),myLike=postLikes.some(x=>x.user_id===userId),postComments=comments.filter(x=>x.post_id===post.id);
 return <article className="feed-post" key={post.id} id={"post-"+post.id} data-post-id={post.id}><div className="feed-post-head"><a className="feed-author-avatar" href={author?.username?"/profile/"+encodeURIComponent(author.username):"#"}>{author?.avatar_url?<img src={author.avatar_url} alt=""/>:(author?.display_name||"У").slice(0,1).toUpperCase()}</a><div className="feed-author"><a href={author?.username?"/profile/"+encodeURIComponent(author.username):"#"}>{author?.display_name||"Участник"} {author?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</a><span>@{author?.username||"user"} · {new Date(post.created_at).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"})}</span></div>{(post.user_id===userId||isAdmin)&&<button className="post-delete" type="button" disabled={busy} onClick={()=>deletePost(post)}>Удалить</button>}</div>
 <p className="feed-post-content">{post.content}</p>{post.image_url&&<a className="feed-post-image-link" href={post.image_url} target="_blank" rel="noopener noreferrer"><img className="feed-post-image" src={post.image_url} alt="Изображение публикации" loading="lazy"/></a>}
 {poll&&<section className="feed-poll"><h3>{poll.question}</h3>{poll.poll_options.slice().sort((a,b)=>a.position-b.position).map(option=>{const count=votes.filter(v=>v.option_id===option.id).length,percent=totalVotes?Math.round(count/totalVotes*100):0;return <button type="button" className={"feed-poll-option"+(votes.some(v=>v.user_id===userId&&v.option_id===option.id)?" chosen":"")} key={option.id} disabled={myVote} onClick={()=>vote(poll.id,option.id)}><span className="poll-option-label">{option.label}</span><span className="poll-option-result" style={{width:myVote?percent+"%":"0%"}}/><small>{myVote?percent+"% · "+count:"Голосовать"}</small></button>;})}<div className="poll-total">{totalVotes} голосов {myVote?"· Вы проголосовали":"· Выберите вариант"}</div></section>}
 <div className="post-actions"><button type="button" className={myLike?"liked":""} onClick={()=>toggleLike(post.id)}>♥ {myLike?"Нравится":"Лайк"} · {postLikes.length}</button><button type="button" className={bookmarks.includes(post.id)?"is-bookmarked":""} onClick={()=>void toggleBookmark(post.id)}>{bookmarks.includes(post.id)?"◆ В закладках":"◇ Сохранить"}</button><a href="#comments">Комментарии · {postComments.length}</a><button type="button" onClick={()=>reportPost(post)}>Пожаловаться</button><span className="post-view-count">◉ {views[post.id]||0} просмотров</span></div>
 <details className="post-share-menu"><summary aria-label="Поделиться" title="Поделиться">↗</summary><div><button type="button" onClick={()=>shareToPage(post)}>В свою ленту</button><select value={shareTargets[post.id]||""} onChange={e=>setShareTargets(x=>({...x,[post.id]:e.target.value}))}><option value="">Кому отправить в личку…</option>{people.map(p=><option key={p.user_id} value={p.user_id}>{p.display_name} (@{p.username})</option>)}</select><button type="button" onClick={()=>shareToChat(post)}>Отправить в чат</button></div></details>
 <section className="post-comments" id="comments"><h3>Комментарии</h3>{postComments.map(comment=><div className="post-comment" key={comment.id}><a className="post-comment-avatar" href={profiles[comment.user_id]?.username?"/profile/"+encodeURIComponent(profiles[comment.user_id].username):"#"}>{profiles[comment.user_id]?.avatar_url?<img src={profiles[comment.user_id].avatar_url||undefined} alt=""/>:(profiles[comment.user_id]?.display_name||"У").slice(0,1).toUpperCase()}</a><div className="post-comment-body"><a className="post-comment-author" href={profiles[comment.user_id]?.username?"/profile/"+encodeURIComponent(profiles[comment.user_id].username):"#"}>{profiles[comment.user_id]?.display_name||"Участник"} {profiles[comment.user_id]?.is_verified&&<span className="verified-badge" title="Официальный аккаунт">✓</span>}</a><p>{comment.content}</p><small>{new Date(comment.created_at).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"})}</small></div>{(comment.user_id===userId||isAdmin)&&<button className="post-comment-delete" type="button" onClick={()=>deleteComment(comment)}>Удалить</button>}</div>)}<form onSubmit={e=>{e.preventDefault();addComment(post.id);}} className="post-comment-form"><input value={commentDrafts[post.id]||""} maxLength={2000} onChange={e=>setCommentDrafts(x=>({...x,[post.id]:e.target.value}))} placeholder="Написать комментарий…"/><button className="tool-secondary" disabled={!commentDrafts[post.id]?.trim()}>Отправить</button></form></section>
 </article>;})}{!posts.length&&!notice&&<p className="tool-empty">Лента пока пуста. Опубликуй первый пост!</p>}</div><p className="tool-status" aria-live="polite">{notice}</p></section></main>;
}
