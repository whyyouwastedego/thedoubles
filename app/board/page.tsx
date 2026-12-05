"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";

type Item = { id: string; kind: "stroke" | "note" | "text" | "rect" | "ellipse" | "line"; x: number; y: number; w: number; h: number; text?: string; color: string; points?: {x:number;y:number}[] };
const COLORS = ["#f3d88b", "#9ec8b8", "#a9b9e8", "#e7a9a9", "#f0eee7"];
const BOARD_ID = "main";

export default function BoardPage() {
  const [items,setItems] = useState<Item[]>([]);
  const [tool,setTool] = useState<"select"|"draw"|"note"|"text"|"rect"|"ellipse"|"line"|"erase">("select");
  const [color,setColor] = useState(COLORS[0]);
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState("Загружаем общую доску…");
  const [draft,setDraft] = useState<Item|null>(null);
  const [selected,setSelected] = useState<string|null>(null);
  const [zoom,setZoom] = useState(1);
  const [saving,setSaving] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{id:string;startX:number;startY:number;originX:number;originY:number}|null>(null);
  const changedRef = useRef(false);

  const persist = useCallback(async (next: Item[]) => {
    if (!supabase) return;
    setSaving(true);
    const { error } = await supabase.from("board_items").upsert(next.map(item => ({id:item.id,board_id:BOARD_ID,data:item,updated_at:new Date().toISOString()})), {onConflict:"id"});
    if (error) setNotice("Не удалось сохранить: "+error.message);
    else setNotice("Все изменения сохранены");
    setSaving(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!supabase) { setNotice("Supabase не подключён."); setLoading(false); return; }
    const {data,error} = await supabase.from("board_items").select("data").eq("board_id",BOARD_ID).order("created_at");
    if (error) setNotice(error.message);
    else setItems((data||[]).map(row=>row.data as Item));
    setLoading(false);
  }, []);

  useEffect(()=>{ refresh(); },[refresh]);
  useEffect(()=>{ const timer=window.setInterval(()=>{ if(!dragRef.current && !draft) void refresh(); },6000); return ()=>window.clearInterval(timer); },[refresh,draft]);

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
    if(tool==="erase" && id){ const next=items.filter(v=>v.id!==id);setItems(next);void persist(next).then(async()=>{if(supabase) await supabase.from("board_items").delete().eq("id",id);});return; }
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
    if(supabase) await supabase.from("board_items").delete().eq("id",selected);
  }

  return <main className="tool-page board-page">
    <header className="tool-topbar"><a className="tool-brand" href="/tools">THE DOUBLE</a><nav><a href="/tools">Все разделы</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content board-content">
      <div className="tool-eyebrow">THE DOUBLE / COLLABORATION</div><h1>Общая доска</h1>
      <p className="tool-intro">Пространство для идей и планов. Изменения сохраняются в общей доске для участников.</p>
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
