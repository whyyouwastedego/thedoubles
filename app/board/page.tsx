"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Item = { id: string; kind: "stroke" | "note" | "text" | "rect" | "ellipse" | "line" | "connector" | "image"; x: number; y: number; w: number; h: number; text?: string; color: string; points?: {x:number;y:number}[]; fromId?: string; toId?: string; imagePath?: string; imageUrl?: string; imageData?: string };
type Board = { id: string; name: string; owner_id: string };
type BoardPerson={user_id:string;username:string;display_name:string;avatar_url:string|null;is_verified:boolean};
type BoardMessage={id:string;user_id:string;content:string;created_at:string};
const COLORS = ["#f3d88b", "#9ec8b8", "#a9b9e8", "#e7a9a9", "#f0eee7"];
const LOCAL_KEY = "the-double-local-board-v1";

export default function BoardPage() {
  const [mode,setMode] = useState<"offline"|"online">("offline");
  const [items,setItems] = useState<Item[]>([]);
  const [tool,setTool] = useState<"select"|"draw"|"note"|"text"|"rect"|"ellipse"|"line"|"erase">("select");
  const [color,setColor] = useState(COLORS[0]);
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState("Личная доска на этом устройстве");
  const [draft,setDraft] = useState<Item|null>(null);
  const [selected,setSelected] = useState<string|null>(null);
  const [editingId,setEditingId] = useState<string|null>(null);
  const [editingText,setEditingText] = useState("");
  const [connectionStart,setConnectionStart] = useState<string|null>(null);
  const [zoom,setZoom] = useState(1);
  const [viewport,setViewport] = useState({x:0,y:0});
  const [saving,setSaving] = useState(false);
  const [userId,setUserId] = useState<string|null>(null);
  const [boards,setBoards] = useState<Board[]>([]);
  const [boardId,setBoardId] = useState<string|null>(null);
  const [boardName,setBoardName] = useState("Моя доска");
  const [inviteName,setInviteName] = useState("");
  const [members,setMembers] = useState<string[]>([]);
  const [memberProfiles,setMemberProfiles]=useState<Record<string,BoardPerson>>({});
  const [boardMessages,setBoardMessages]=useState<BoardMessage[]>([]);
  const [boardDraft,setBoardDraft]=useState("");
  const [onlineIds,setOnlineIds]=useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [imageBusy,setImageBusy] = useState(false);
  const itemsRef = useRef<Item[]>([]);
  const resizeRef = useRef<{id:string;startX:number;startY:number;originW:number;originH:number}|null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{id:string;startX:number;startY:number;originX:number;originY:number}|null>(null);
  const changedRef = useRef(false);
  const panRef = useRef<{clientX:number;clientY:number;originX:number;originY:number}|null>(null);

  useEffect(() => { itemsRef.current = items; }, [items]);

  const persist = useCallback(async (next: Item[]) => {
    if (mode === "offline") {
      try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next.map(item=>{const {imageUrl,...stored}=item;return stored;}))); setNotice("Сохранено на этом устройстве"); }
      catch { setNotice("Не удалось сохранить данные в браузере"); }
      return;
    }
    if (!supabase || !boardId) return;
    setSaving(true);
    const { error } = await supabase.from("board_items").upsert(next.map(item => { const { imageUrl, ...stored } = item; return {id:item.id,board_id:boardId,data:stored,updated_at:new Date().toISOString()}; }), {onConflict:"id"});
    if (error) setNotice("Не удалось сохранить: "+error.message);
    else setNotice("Изменения сохранены онлайн");
    setSaving(false);
  }, [mode,boardId]);

  const refresh = useCallback(async () => {
    if (mode === "offline") {
      try { const raw=window.localStorage.getItem(LOCAL_KEY); const stored=raw?JSON.parse(raw) as Item[]:[]; setItems(stored.map(item=>item.kind==="image"?{...item,imageUrl:item.imageData}:item)); }
      catch { setItems([]); setNotice("Не удалось прочитать локальную доску"); }
      setLoading(false); return;
    }
    if (!supabase || !boardId) { setItems([]); setLoading(false); return; }
    const {data,error} = await supabase.from("board_items").select("data").eq("board_id",boardId).order("created_at");
    if (error) setNotice(error.message);
    else {
      const loaded=(data||[]).map(row=>row.data as Item);
      const withUrls=await Promise.all(loaded.map(async item=>{
        if(item.kind!=="image" || !item.imagePath || !supabase) return item;
        const {data:signed}=await supabase.storage.from("board-images").createSignedUrl(item.imagePath,3600);
        return {...item,imageUrl:signed?.signedUrl};
      }));
      setItems(withUrls);
    }
    setLoading(false);
  }, [mode,boardId]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({data})=>setUserId(data.user?.id||null));
  }, []);

  const loadBoards = useCallback(async () => {
    if (!supabase || !userId) return;
    const {data: memberships,error} = await supabase.from("board_members").select("board_id").eq("user_id",userId);
    if (error) { setNotice("Не удалось загрузить список досок: "+error.message); return; }
    const ids=(memberships||[]).map(row=>row.board_id);
    if (!ids.length) { setBoards([]); setBoardId(null); return; }
    const {data: rows,error: boardError}=await supabase.from("boards").select("id,name,owner_id").in("id",ids).order("created_at",{ascending:false});
    if (boardError) { setNotice(boardError.message); return; }
    const next=(rows||[]) as Board[]; setBoards(next);
    const requestedBoard=new URLSearchParams(window.location.search).get("board");setBoardId(current=>current && next.some(board=>board.id===current)?current:requestedBoard&&next.some(board=>board.id===requestedBoard)?requestedBoard:next[0]?.id||null);
  },[userId]);

  useEffect(()=>{ if(mode==="online" && userId) void loadBoards(); },[mode,userId,loadBoards]);
  useEffect(()=>{ setLoading(true); setSelected(null); void refresh(); },[refresh]);
  useEffect(()=>{ const timer=window.setInterval(()=>{ if(mode==="online" && !dragRef.current && !resizeRef.current && !draft && !editingId) void refresh(); },5000); return ()=>window.clearInterval(timer); },[refresh,mode,draft,editingId]);

  useEffect(()=>{
    let active=true;
    async function loadMembers(){
      if(mode!=="online" || !supabase || !boardId){setMembers([]);return;}
      const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
      if(active){const ids=(data||[]).map(row=>row.user_id);setMembers(ids);if(ids.length){const {data:people}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);const map:Record<string,BoardPerson>={};(people||[]).forEach(p=>map[p.user_id]=p as BoardPerson);if(active)setMemberProfiles(map);}else setMemberProfiles({});}
    }
    void loadMembers();
    const timer=window.setInterval(()=>{void loadMembers();},4000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[mode,boardId]);

  useEffect(()=>{if(mode!=="online"||!boardId||!userId||!supabase){setOnlineIds([]);return;}const channel=supabase.channel("board-presence-"+boardId,{config:{presence:{key:userId}}});channel.on("presence",{event:"sync"},()=>{const state=channel.presenceState() as Record<string,{user_id:string}[]>;const ids=[...new Set(Object.values(state).flat().map(person=>person.user_id))];setOnlineIds(ids);}).subscribe(async status=>{if(status==="SUBSCRIBED")await channel.track({user_id:userId});});return()=>{void supabase!.removeChannel(channel);};},[mode,boardId,userId]);

  useEffect(()=>{if(mode!=="online"||!boardId||!supabase)return;let active=true;const loadChat=async()=>{const {data}=await supabase!.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);if(active)setBoardMessages((data||[]) as BoardMessage[]);};void loadChat();const timer=window.setInterval(loadChat,2500);return()=>{active=false;window.clearInterval(timer);};},[mode,boardId]);

  async function sendBoardMessage(event:React.FormEvent){event.preventDefault();const content=boardDraft.trim();if(!supabase||!boardId||!userId||!content)return;const {error}=await supabase.from("board_chat_messages").insert({board_id:boardId,user_id:userId,content});if(error)setNotice("Не удалось отправить сообщение: "+error.message);else{setBoardDraft("");const {data}=await supabase.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);setBoardMessages((data||[]) as BoardMessage[]);}}
  async function shareBoardToFeed(){if(!supabase||!userId||!boardId)return;const board=boards.find(x=>x.id===boardId);const url=window.location.origin+"/board?board="+boardId;const {error}=await supabase.from("posts").insert({user_id:userId,content:"Приглашаю посмотреть мою доску «"+(board?.name||"Совместная доска")+"»: "+url});setNotice(error?"Не удалось поделиться доской: "+error.message:"Ссылка на доску опубликована в ленте.");}

  function point(event: React.PointerEvent<SVGSVGElement>) {
    const rect=event.currentTarget.getBoundingClientRect();
    const view=event.currentTarget.viewBox.baseVal;
    return {x:view.x+(event.clientX-rect.left)/rect.width*view.width,y:view.y+(event.clientY-rect.top)/rect.height*view.height};
  }

  function pointerDown(event: React.PointerEvent<SVGSVGElement>) {
    const p=point(event);
    const targetElement=event.target as SVGElement;
    const clickedItem=targetElement.closest("[data-item]");
    if(event.button===1 || event.button===2 || (tool==="select" && !clickedItem)) {
      event.preventDefault();
      panRef.current={clientX:event.clientX,clientY:event.clientY,originX:viewport.x,originY:viewport.y};
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const resizeTarget=(event.target as SVGElement).closest("[data-resize-id]") as SVGElement|null;
    const resizeId=resizeTarget?.getAttribute("data-resize-id");
    if(tool==="select" && resizeId) {
      const item=items.find(v=>v.id===resizeId);
      if(item){setSelected(resizeId);resizeRef.current={id:resizeId,startX:p.x,startY:p.y,originW:item.w,originH:item.h};event.currentTarget.setPointerCapture(event.pointerId);}
      return;
    }
    const target=(event.target as SVGElement).closest("[data-item]") as SVGElement|null;
    const id=target?.getAttribute("data-item");
    if(tool==="line") {
      if(!id) return;
      const targetItem=items.find(v=>v.id===id);
      if(!targetItem || !["note","text","rect","ellipse","image"].includes(targetItem.kind)) return;
      if(!connectionStart) { setConnectionStart(id); setSelected(id); setNotice("Выберите второй блок для соединения"); }
      else if(connectionStart!==id) {
        const connector:Item={id:crypto.randomUUID(),kind:"connector",x:0,y:0,w:0,h:0,color,fromId:connectionStart,toId:id};
        const next=[...items,connector]; setItems(next); void persist(next); setConnectionStart(null); setSelected(connector.id); setNotice("Соединение создано");
      }
      return;
    }
    if(tool==="select" && id) {
      const item=items.find(v=>v.id===id);
      if(item){setSelected(id);dragRef.current={id,startX:p.x,startY:p.y,originX:item.x,originY:item.y};event.currentTarget.setPointerCapture(event.pointerId);}
      return;
    }
    if(tool==="erase" && id){ const next=items.filter(v=>v.id!==id);setItems(next);void persist(next).then(async()=>{if(mode==="online"&&supabase&&boardId) await supabase.from("board_items").delete().eq("id",id).eq("board_id",boardId);});return; }
    if(tool==="draw") {
      const item:Item={id:crypto.randomUUID(),kind:"stroke",x:p.x,y:p.y,w:0,h:0,color,points:[{x:0,y:0}]};
      setDraft(item);event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    if(tool==="note" || tool==="text" || tool==="rect" || tool==="ellipse") {
      const item:Item={id:crypto.randomUUID(),kind:tool==="note"?"note":tool==="text"?"text":tool,x:p.x,y:p.y,w:tool==="text"?300:260,h:tool==="text"?80:170,text:tool==="note"?"Новая заметка":tool==="text"?"Введите текст":"",color};
      const next=[...items,item];itemsRef.current=next;setItems(next);setSelected(item.id);void persist(next);
      if(item.kind==="text" || item.kind==="note") { setEditingId(item.id); setEditingText(item.text||""); }
      setTool("select");
    }
  }

  function pointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if(panRef.current) {
      const pan=panRef.current;
      const rect=event.currentTarget.getBoundingClientRect();
      const view=event.currentTarget.viewBox.baseVal;
      setViewport({x:pan.originX-(event.clientX-pan.clientX)*view.width/rect.width,y:pan.originY-(event.clientY-pan.clientY)*view.height/rect.height});
      return;
    }
    const p=point(event);
    if(draft) setDraft({...draft,points:[...(draft.points||[]),{x:p.x-draft.x,y:p.y-draft.y}]});
    if(dragRef.current) {
      const d=dragRef.current;
      const next=itemsRef.current.map(item=>item.id===d.id?{...item,x:d.originX+(p.x-d.startX),y:d.originY+(p.y-d.startY)}:item);
      itemsRef.current=next; setItems(next); changedRef.current=true;
    }
    if(resizeRef.current) {
      const d=resizeRef.current;
      const next=itemsRef.current.map(item=>item.id===d.id?{...item,w:Math.max(60,d.originW+(p.x-d.startX)),h:Math.max(45,d.originH+(p.y-d.startY))}:item);
      itemsRef.current=next; setItems(next); changedRef.current=true;
    }
  }

  async function pointerUp() {
    panRef.current=null;
    if(draft){const next=[...itemsRef.current,draft];itemsRef.current=next;setItems(next);setDraft(null);await persist(next);}
    if(dragRef.current || resizeRef.current){dragRef.current=null;resizeRef.current=null;if(changedRef.current){changedRef.current=false;await persist(itemsRef.current);}}
  }

  async function addImage(file?: File) {
    if(!file) return;
    if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){setNotice("Поддерживаются JPG, PNG, WebP и GIF.");return;}
    const limit=mode==="offline"?3:8;
    if(file.size>limit*1024*1024){setNotice(`Размер изображения не должен превышать ${limit} МБ.`);return;}
    setImageBusy(true);
    try {
      const item:Item={id:crypto.randomUUID(),kind:"image",x:180,y:160,w:420,h:300,color};
      if(mode==="offline") {
        const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Не удалось прочитать изображение"));reader.readAsDataURL(file);});
        item.imageData=imageData; item.imageUrl=imageData;
      } else {
        if(!supabase || !boardId || !userId) throw new Error("Для загрузки на онлайн-доску войдите в аккаунт и выберите доску.");
        const path=`${boardId}/${userId}/${item.id}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
        const {error}=await supabase.storage.from("board-images").upload(path,file,{contentType:file.type,upsert:false});
        if(error) throw error;
        item.imagePath=path;
        const {data:signed,error:signedError}=await supabase.storage.from("board-images").createSignedUrl(path,3600);
        if(signedError) throw signedError;
        item.imageUrl=signed.signedUrl;
      }
      const next=[...itemsRef.current,item]; itemsRef.current=next; setItems(next); setSelected(item.id); await persist(next); setNotice("Изображение добавлено на доску");
    } catch(error) { setNotice("Не удалось добавить изображение: "+(error instanceof Error?error.message:"ошибка")); }
    finally { setImageBusy(false); }
  }

  async function saveEditedText() {
    if (!editingId) return;
    const id = editingId;
    const next = itemsRef.current.map(item => item.id === id ? { ...item, text: editingText } : item);
    itemsRef.current = next;
    setItems(next);
    setEditingId(null);
    setEditingText("");
    await persist(next);
  }

  function editText(item:Item) {
    setSelected(item.id);
    setEditingId(item.id);
    setEditingText(item.text||"");
  }

  async function removeSelected() {
    if(!selected)return;
    const next=items.filter(v=>v.id!==selected);setItems(next);setSelected(null);await persist(next);
    if(mode==="online" && supabase && boardId) await supabase.from("board_items").delete().eq("id",selected).eq("board_id",boardId);
  }

  async function createBoard(){
    if(!supabase || !userId){setNotice("Для онлайн-доски войдите в аккаунт");return;}
    setBusy(true);
    const {data:newBoardId,error}=await supabase.rpc("create_shared_board",{board_name:boardName.trim()||"Новая доска"});
    if(error || !newBoardId){setNotice("Не удалось создать доску: "+(error?.message||"ошибка"));setBusy(false);return;}
    const {data,error:loadError}=await supabase.from("boards").select("id,name,owner_id").eq("id",newBoardId).single();
    if(loadError || !data){setNotice("Доска создана, но не удалось загрузить её: "+(loadError?.message||"ошибка"));setBusy(false);return;}
    setBoards(prev=>[data as Board,...prev]);setBoardId(data.id);setItems([]);setMembers([userId]);setNotice("Онлайн-доска создана");setBusy(false);
  }

  async function inviteMember(){
    if(!supabase || !boardId || !userId || !inviteName.trim())return;
    setBusy(true);
    const {data:profile,error:findError}=await supabase.from("profiles").select("user_id,username").ilike("username",inviteName.trim()).maybeSingle();
    if(findError || !profile){setNotice("Пользователь с таким именем не найден");setBusy(false);return;}
    if(profile.user_id===userId){setNotice("Вы уже владелец этой доски");setBusy(false);return;}
    const {error}=await supabase.from("board_members").insert({board_id:boardId,user_id:profile.user_id,role:"member"});
    setNotice(error?"Не удалось пригласить: "+error.message:"Пользователь добавлен на доску");
    setInviteName("");setBusy(false);
    const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
    setMembers((data||[]).map(row=>row.user_id));
  }

  const isOwner=boards.find(board=>board.id===boardId)?.owner_id===userId;

  return <main className="tool-page board-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{color:"var(--chrome)",height:34}}/></a><nav><a href="/tools">Все разделы</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content board-content">
      <div className="tool-eyebrow">THE DOUBLE / COLLABORATION</div><h1>Доска идей</h1>
      <p className="tool-intro">Работайте самостоятельно без сети или создайте онлайн-доску и пригласите участника.</p>
      <div className="board-mode-switch">
        <button className={mode==="offline"?"active":""} onClick={()=>setMode("offline")}>Оффлайн · личная</button>
        <button className={mode==="online"?"active":""} onClick={()=>setMode("online")}>Онлайн · совместная</button>
      </div>
      {mode==="offline" ? <p className="board-mode-description">Локальная доска сохраняется в памяти этого браузера и не отправляется на сервер.</p> :
        <div className="board-online-panel">
          <div className="board-create-row"><input value={boardName} onChange={e=>setBoardName(e.target.value)} placeholder="Название новой доски"/><button onClick={createBoard} disabled={busy || !userId}>Создать доску</button></div>
          {boards.length>0 ? <div className="board-create-row"><select value={boardId||""} onChange={e=>setBoardId(e.target.value)}>{boards.map(board=><option key={board.id} value={board.id}>{board.name}{board.owner_id===userId?" · моя":""}</option>)}</select></div> : <p className="board-mode-description">Пока нет онлайн-досок. Создайте свою, чтобы пригласить участника.</p>}
          {boardId && <div className="board-invite-row">{isOwner ? <><input value={inviteName} onChange={e=>setInviteName(e.target.value)} placeholder="Имя пользователя для приглашения"/><button onClick={inviteMember} disabled={busy || !inviteName.trim()}>Пригласить</button></> : <span>Вы участник этой доски. Приглашать может её владелец.</span>}<span className="board-member-count">Участников: {members.length}</span></div>}
          {boardId && <div className="board-collab-grid"><section className="board-members"><strong>Сейчас на доске · {onlineIds.length||members.length}</strong><div className="board-members-list">{onlineIds.length===0&&<small>Пока никто не подключён</small>}{onlineIds.map(id=>{const person=memberProfiles[id];return <div className="board-member" key={id}><span className="board-member-avatar">{person?.avatar_url?<img src={person.avatar_url} alt=""/>:(person?.display_name||"?").slice(0,1).toUpperCase()}</span><span>{person?.display_name||"Участник"} {person?.is_verified&&<span className="verified-badge">✓</span>}<small> @{person?.username||"user"}</small></span></div>;})}</div><details className="post-share-menu board-share-menu"><summary aria-label="Поделиться доской" title="Поделиться доской">↗</summary><div><button type="button" onClick={shareBoardToFeed}>Опубликовать ссылку в ленте</button></div></details></section><section className="board-chat"><strong>Сообщения доски</strong><div className="board-chat-messages">{boardMessages.map(message=><div className="board-chat-message" key={message.id}><small>{memberProfiles[message.user_id]?.display_name||"Участник"} · {new Date(message.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</small>{message.content}</div>)}</div><form className="board-chat-form" onSubmit={sendBoardMessage}><input value={boardDraft} onChange={e=>setBoardDraft(e.target.value)} maxLength={1000} placeholder="Сообщение…"/><button className="tool-secondary" disabled={!boardDraft.trim()}>➤</button></form></section></div>}
          {!userId && <p className="board-mode-description">Войдите в аккаунт, чтобы создавать и открывать онлайн-доски.</p>}
        </div>}
      <div className="board-toolbar">
        {(["select","draw","note","text","rect","ellipse","line","erase"] as const).map(v=><button key={v} className={tool===v?"active":""} onClick={()=>{setTool(v);if(v!=="line")setConnectionStart(null);}}>{({select:"Выбор",draw:"Карандаш",note:"Стикер",text:"Текст",rect:"Прямоугольник",ellipse:"Эллипс",line:"Соединить",erase:"Ластик"})[v]}</button>)}
        <span className="board-tool-divider"/>
        {COLORS.map(c=><button key={c} className={"board-color "+(color===c?"chosen":"")} style={{background:c}} aria-label="Цвет" onClick={()=>setColor(c)}/>)}
        <span className="board-tool-divider"/>
        <label className="board-image-upload">{imageBusy?"Загрузка…":"＋ Фото"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={imageBusy} onChange={e=>{void addImage(e.target.files?.[0]);e.currentTarget.value="";}}/></label>
        <button onClick={()=>setZoom(z=>Math.max(.5,z-.1))}>−</button><span className="board-zoom">{Math.round(zoom*100)}%</span><button onClick={()=>setZoom(z=>Math.min(1.5,z+.1))}>＋</button>
        <button disabled={!selected} onClick={removeSelected}>Удалить</button>
        <span className="board-save">{saving?"Сохранение…":notice}</span>
      </div>
      <div className="board-stage" style={{"--board-zoom":zoom,touchAction:"none"} as React.CSSProperties}>
        {loading?<div className="board-loading">Загружаем доску…</div>:<svg ref={svgRef} viewBox={`${viewport.x} ${viewport.y} ${2400/zoom} ${1500/zoom}`} preserveAspectRatio="xMidYMid meet" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onContextMenu={event=>event.preventDefault()} onWheel={event=>{event.preventDefault();setZoom(value=>Math.max(.2,Math.min(3.5,value*(event.deltaY<0?1.1:.9))));}}>
          <defs><pattern id="board-grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#626a68" opacity=".35"/></pattern></defs>
          <rect x="-100000" y="-100000" width="200000" height="200000" fill="#171b1a"/><rect x="-100000" y="-100000" width="200000" height="200000" fill="url(#board-grid)"/>
          <defs><marker id="board-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#c8a96e"/></marker></defs>
          {items.filter(item=>item.kind==="connector").map(item=>{const from=items.find(v=>v.id===item.fromId);const to=items.find(v=>v.id===item.toId);if(!from||!to)return null;const cx=(v:Item)=>v.x+v.w/2;const cy=(v:Item)=>v.y+v.h/2;return <line key={item.id} data-item={item.id} x1={cx(from)} y1={cy(from)} x2={cx(to)} y2={cy(to)} stroke={item.color||"#c8a96e"} strokeWidth="4" markerEnd="url(#board-arrow)" onDoubleClick={()=>{setSelected(item.id);}}/>;})}
          {items.filter(item=>item.kind!=="connector").map(item=><g key={item.id} data-item={item.id} className={selected===item.id?"board-selected":""} onDoubleClick={()=>{if(item.kind==="note"||item.kind==="text")editText(item);}}>
            {item.kind==="stroke" && <polyline points={(item.points||[]).map(p=>`${item.x+p.x},${item.y+p.y}`).join(" ")} fill="none" stroke={item.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" data-item={item.id}/>}
            {item.kind==="image" && <g data-item={item.id}><rect x={item.x} y={item.y} width={item.w} height={item.h} fill="#252b29" stroke={selected===item.id?"#c8a96e":"#59625e"} strokeWidth="3"/>{item.imageUrl && <image href={item.imageUrl} x={item.x+3} y={item.y+3} width={Math.max(1,item.w-6)} height={Math.max(1,item.h-6)} preserveAspectRatio="xMidYMid meet" pointerEvents="none"/>}</g>}
            {item.kind==="note" && <g data-item={item.id}><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="5" fill={item.color}/><foreignObject x={item.x+14} y={item.y+12} width={item.w-28} height={item.h-24}>{editingId===item.id?<textarea className="board-inline-editor" autoFocus value={editingText} onChange={e=>setEditingText(e.target.value)} onBlur={saveEditedText} onDoubleClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();saveEditedText();}}}/>:<div className="board-note-text" onDoubleClick={event=>{event.stopPropagation();editText(item);}}>{item.text}</div>}</foreignObject></g>}
            {item.kind==="text" && <g data-item={item.id}><rect x={item.x-5} y={item.y-5} width={item.w} height={item.h} rx="4" fill="transparent" stroke={selected===item.id?"#c8a96e":"transparent"} strokeWidth="2"/><foreignObject x={item.x} y={item.y} width={item.w} height={item.h}>{editingId===item.id?<textarea className="board-inline-editor board-inline-editor-text" autoFocus value={editingText} placeholder="Введите текст…" onChange={e=>setEditingText(e.target.value)} onBlur={saveEditedText} onDoubleClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();saveEditedText();}}}/>:<div className="board-text-display" onDoubleClick={event=>{event.stopPropagation();editText(item);}}>{item.text||"Дважды нажмите, чтобы изменить"}</div>}</foreignObject></g>}
            {item.kind==="rect" && <rect data-item={item.id} x={item.x} y={item.y} width={item.w} height={item.h} fill="none" stroke={item.color} strokeWidth="5"/>}
            {item.kind==="ellipse" && <ellipse data-item={item.id} cx={item.x+item.w/2} cy={item.y+item.h/2} rx={item.w/2} ry={item.h/2} fill="none" stroke={item.color} strokeWidth="5"/>}
            {selected===item.id && ["note","text","rect","ellipse","image"].includes(item.kind) && <rect data-resize-id={item.id} x={item.x+item.w-10} y={item.y+item.h-10} width="20" height="20" rx="3" fill="#c8a96e" stroke="#171b1a" strokeWidth="2" style={{cursor:"nwse-resize"}}/>}
          </g>)}
          {draft && <polyline points={(draft.points||[]).map(p=>`${draft.x+p.x},${draft.y+p.y}`).join(" ")} fill="none" stroke={draft.color} strokeWidth="5" strokeLinecap="round"/>}
        </svg>}
      </div>
      <p className="tool-status">Колесо мыши — масштаб, перетаскивание пустого места или правая/средняя кнопка — перемещение бесконечного полотна. «Текст» и «Стикер»: вводите текст сразу после создания или нажмите дважды для редактирования. «Соединить»: нажмите на первый, затем на второй стикер или текстовый блок. «＋ Фото» добавляет изображение. Потяните за угол выделенного объекта, чтобы изменить его размер. Ctrl+Enter сохраняет текст. {notice}</p>
      <div className="board-item-list">{items.filter(i=>i.kind==="note"||i.kind==="text").map(i=><button key={i.id} onClick={()=>editText(i)}>Изменить: {(i.text||"Без текста").slice(0,42)}</button>)}</div>
    </section>
  </main>;
}
