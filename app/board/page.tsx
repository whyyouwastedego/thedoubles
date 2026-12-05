"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";

type Item = { id: string; kind: "stroke" | "note" | "text" | "rect" | "ellipse" | "line"; x: number; y: number; w: number; h: number; text?: string; color: string; points?: {x:number;y:number}[] };
type Board = { id: string; name: string; owner_id: string };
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
  const [zoom,setZoom] = useState(1);
  const [saving,setSaving] = useState(false);
  const [userId,setUserId] = useState<string|null>(null);
  const [boards,setBoards] = useState<Board[]>([]);
  const [boardId,setBoardId] = useState<string|null>(null);
  const [boardName,setBoardName] = useState("Моя доска");
  const [inviteName,setInviteName] = useState("");
  const [members,setMembers] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{id:string;startX:number;startY:number;originX:number;originY:number}|null>(null);
  const changedRef = useRef(false);

  const persist = useCallback(async (next: Item[]) => {
    if (mode === "offline") {
      try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next)); setNotice("Сохранено на этом устройстве"); }
      catch { setNotice("Не удалось сохранить данные в браузере"); }
      return;
    }
    if (!supabase || !boardId) return;
    setSaving(true);
    const { error } = await supabase.from("board_items").upsert(next.map(item => ({id:item.id,board_id:boardId,data:item,updated_at:new Date().toISOString()})), {onConflict:"id"});
    if (error) setNotice("Не удалось сохранить: "+error.message);
    else setNotice("Изменения сохранены онлайн");
    setSaving(false);
  }, [mode,boardId]);

  const refresh = useCallback(async () => {
    if (mode === "offline") {
      try { const raw=window.localStorage.getItem(LOCAL_KEY); setItems(raw?JSON.parse(raw) as Item[]:[]); }
      catch { setItems([]); setNotice("Не удалось прочитать локальную доску"); }
      setLoading(false); return;
    }
    if (!supabase || !boardId) { setItems([]); setLoading(false); return; }
    const {data,error} = await supabase.from("board_items").select("data").eq("board_id",boardId).order("created_at");
    if (error) setNotice(error.message);
    else setItems((data||[]).map(row=>row.data as Item));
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
    setBoardId(current=>current && next.some(board=>board.id===current)?current:next[0]?.id||null);
  },[userId]);

  useEffect(()=>{ if(mode==="online" && userId) void loadBoards(); },[mode,userId,loadBoards]);
  useEffect(()=>{ setLoading(true); setSelected(null); void refresh(); },[refresh]);
  useEffect(()=>{ const timer=window.setInterval(()=>{ if(mode==="online" && !dragRef.current && !draft) void refresh(); },5000); return ()=>window.clearInterval(timer); },[refresh,mode,draft]);

  useEffect(()=>{
    let active=true;
    async function loadMembers(){
      if(mode!=="online" || !supabase || !boardId){setMembers([]);return;}
      const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
      if(active)setMembers((data||[]).map(row=>row.user_id));
    }
    void loadMembers();
    return ()=>{active=false;};
  },[mode,boardId]);

  function point(event: React.PointerEvent<SVGSVGElement>) {
    const rect=event.currentTarget.getBoundingClientRect();
    return {x:(event.clientX-rect.left)/rect.width*2400,y:(event.clientY-rect.top)/rect.height*1500};
  }

  function pointerDown(event: React.PointerEvent<SVGSVGElement>) {
    const p=point(event);
    const target=(event.target as SVGElement).closest("[data-item]") as SVGElement|null;
    const id=target?.getAttribute("data-item");
    if(tool==="select" && id) {
      const item=items.find(v=>v.id===id);
      if(item){setSelected(id);dragRef.current={id,startX:p.x,startY:p.y,originX:item.x,originY:item.y};event.currentTarget.setPointerCapture(event.pointerId);}
      return;
    }
    if(tool==="erase" && id){ const next=items.filter(v=>v.id!==id);setItems(next);void persist(next).then(async()=>{if(mode==="online"&&supabase&&boardId) await supabase.from("board_items").delete().eq("id",id).eq("board_id",boardId);});return; }
    if(tool==="draw" || tool==="line") {
      const item:Item={id:crypto.randomUUID(),kind:"stroke",x:p.x,y:p.y,w:0,h:0,color,points:[{x:0,y:0}]};
      setDraft(item);event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    if(tool==="note" || tool==="text" || tool==="rect" || tool==="ellipse") {
      const item:Item={id:crypto.randomUUID(),kind:tool==="note"?"note":tool==="text"?"text":tool,x:p.x,y:p.y,w:tool==="text"?300:260,h:tool==="text"?80:170,text:tool==="note"?"Новая заметка":tool==="text"?"Введите текст":"",color};
      const next=[...items,item];setItems(next);setSelected(item.id);void persist(next);setTool("select");
    }
  }

  function pointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const p=point(event);
    if(draft) setDraft({...draft,points:[...(draft.points||[]),{x:p.x-draft.x,y:p.y-draft.y}]});
    if(dragRef.current) {
      const d=dragRef.current;
      setItems(prev=>prev.map(item=>item.id===d.id?{...item,x:d.originX+(p.x-d.startX),y:d.originY+(p.y-d.startY)}:item));
      changedRef.current=true;
    }
  }

  async function pointerUp() {
    if(draft){const next=[...items,draft];setItems(next);setDraft(null);await persist(next);}
    if(dragRef.current){dragRef.current=null;if(changedRef.current){changedRef.current=false;await persist(items);}}
  }

  function editText(item:Item) {
    const value=window.prompt("Текст элемента",item.text||"");
    if(value===null)return;
    const next=items.map(v=>v.id===item.id?{...v,text:value}:v);
    setItems(next);void persist(next);
  }

  async function removeSelected() {
    if(!selected)return;
    const next=items.filter(v=>v.id!==selected);setItems(next);setSelected(null);await persist(next);
    if(mode==="online" && supabase && boardId) await supabase.from("board_items").delete().eq("id",selected).eq("board_id",boardId);
  }

  async function createBoard(){
    if(!supabase || !userId){setNotice("Для онлайн-доски войдите в аккаунт");return;}
    setBusy(true);
    const {data,error}=await supabase.from("boards").insert({name:boardName.trim()||"Новая доска",owner_id:userId}).select("id,name,owner_id").single();
    if(error || !data){setNotice("Не удалось создать доску: "+(error?.message||"ошибка"));setBusy(false);return;}
    const {error:memberError}=await supabase.from("board_members").insert({board_id:data.id,user_id:userId,role:"owner"});
    if(memberError){setNotice("Доска создана, но не удалось добавить владельца: "+memberError.message);setBusy(false);return;}
    setBoards(prev=>[data as Board,...prev]);setBoardId(data.id);setItems([]);setNotice("Онлайн-доска создана");setBusy(false);
  }

  async function inviteMember(){
    if(!supabase || !boardId || !userId || !inviteName.trim())return;
    setBusy(true);
    const {data:profile,error:findError}=await supabase.from("profiles").select("user_id,username").ilike("username",inviteName.trim()).maybeSingle();
    if(findError || !profile){setNotice("Пользователь с таким именем не найден");setBusy(false);return;}
    if(profile.user_id===userId){setNotice("Вы уже владелец этой доски");setBusy(false);return;}
    const {error}=await supabase.from("board_members").upsert({board_id:boardId,user_id:profile.user_id,role:"member"},{onConflict:"board_id,user_id"});
    setNotice(error?"Не удалось пригласить: "+error.message:"Пользователь добавлен на доску");
    setInviteName("");setBusy(false);
    const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
    setMembers((data||[]).map(row=>row.user_id));
  }

  const isOwner=boards.find(board=>board.id===boardId)?.owner_id===userId;

  return <main className="tool-page board-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools">THE DOUBLE</a><nav><a href="/tools">Все разделы</a><a href="/chats">Сообщения</a></nav></header>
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
          {!userId && <p className="board-mode-description">Войдите в аккаунт, чтобы создавать и открывать онлайн-доски.</p>}
        </div>}
      <div className="board-toolbar">
        {(["select","draw","note","text","rect","ellipse","line","erase"] as const).map(v=><button key={v} className={tool===v?"active":""} onClick={()=>setTool(v)}>{({select:"Выбор",draw:"Карандаш",note:"Стикер",text:"Текст",rect:"Прямоугольник",ellipse:"Эллипс",line:"Линия",erase:"Ластик"})[v]}</button>)}
        <span className="board-tool-divider"/>
        {COLORS.map(c=><button key={c} className={"board-color "+(color===c?"chosen":"")} style={{background:c}} aria-label="Цвет" onClick={()=>setColor(c)}/>)}
        <span className="board-tool-divider"/>
        <button onClick={()=>setZoom(z=>Math.max(.5,z-.1))}>−</button><span className="board-zoom">{Math.round(zoom*100)}%</span><button onClick={()=>setZoom(z=>Math.min(1.5,z+.1))}>＋</button>
        <button disabled={!selected} onClick={removeSelected}>Удалить</button>
        <span className="board-save">{saving?"Сохранение…":notice}</span>
      </div>
      <div className="board-stage" style={{"--board-zoom":zoom} as React.CSSProperties}>
        {loading?<div className="board-loading">Загружаем доску…</div>:<svg ref={svgRef} viewBox={`0 0 ${2400/zoom} ${1500/zoom}`} preserveAspectRatio="xMidYMid meet" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
          <defs><pattern id="board-grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#626a68" opacity=".35"/></pattern></defs>
          <rect width="2400" height="1500" fill="#171b1a"/><rect width="2400" height="1500" fill="url(#board-grid)"/>
          {items.map(item=><g key={item.id} data-item={item.id} className={selected===item.id?"board-selected":""} onDoubleClick={()=>editText(item)}>
            {item.kind==="stroke" && <polyline points={(item.points||[]).map(p=>`${item.x+p.x},${item.y+p.y}`).join(" ")} fill="none" stroke={item.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" data-item={item.id}/>}
            {item.kind==="note" && <g data-item={item.id}><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="5" fill={item.color}/><foreignObject x={item.x+14} y={item.y+12} width={item.w-28} height={item.h-24}><div xmlns="http://www.w3.org/1999/xhtml" className="board-note-text">{item.text}</div></foreignObject></g>}
            {item.kind==="text" && <g data-item={item.id}><text x={item.x} y={item.y+28} fill={item.color} fontSize="30">{item.text||"Дважды нажмите, чтобы изменить"}</text><rect x={item.x-5} y={item.y-5} width={item.w} height={item.h} fill="transparent"/></g>}
            {item.kind==="rect" && <rect data-item={item.id} x={item.x} y={item.y} width={item.w} height={item.h} fill="none" stroke={item.color} strokeWidth="5"/>}
            {item.kind==="ellipse" && <ellipse data-item={item.id} cx={item.x+item.w/2} cy={item.y+item.h/2} rx={item.w/2} ry={item.h/2} fill="none" stroke={item.color} strokeWidth="5"/>}
          </g>)}
          {draft && <polyline points={(draft.points||[]).map(p=>`${draft.x+p.x},${draft.y+p.y}`).join(" ")} fill="none" stroke={draft.color} strokeWidth="5" strokeLinecap="round"/>}
        </svg>}
      </div>
      <p className="tool-status">Выберите инструмент сверху. Для изменения текста дважды нажмите на стикер или текстовый блок. {notice}</p>
      <div className="board-item-list">{items.filter(i=>i.kind==="note"||i.kind==="text").map(i=><button key={i.id} onClick={()=>editText(i)}>Изменить: {(i.text||"Без текста").slice(0,42)}</button>)}</div>
    </section>
  </main>;
}
