"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type FormEvent, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";
import "./board.css";

type Mode = "offline" | "online";
type Tool = "select" | "hand" | "note" | "text" | "rect" | "ellipse" | "diamond" | "connector" | "pen" | "frame" | "checklist" | "comment" | "sticker";
type Kind = "note" | "text" | "rect" | "ellipse" | "diamond" | "connector" | "stroke" | "image" | "frame" | "checklist" | "line" | "comment";
type Point = { x:number; y:number };
type Item = {
  id:string; kind:Kind; x:number; y:number; w:number; h:number; text?:string; color:string;
  points?:Point[]; fromId?:string; toId?:string; imagePath?:string; imageUrl?:string; imageData?:string; fontSize?:number; bold?:boolean; align?:"left"|"center"|"right";
};
type Board = { id:string; name:string; owner_id:string };
type Profile = { user_id:string; username:string; display_name:string; avatar_url:string|null; is_verified?:boolean };
type Message = { id:string; user_id:string; content:string; created_at:string };
type RemoteCursor = { user_id:string; name:string; x:number; y:number; color:string; updated:number };
type Box = { x:number; y:number; w:number; h:number };

const LOCAL_KEY = "the-double-miro-board-v2";
const COLORS = ["#F9E58A","#F7B8B8","#FFD4A8","#C7E9C0","#B8E6F5","#D5C8FA","#F2C6E8","#F4F5F6","#343A40"];
type BoardIconName = "select"|"hand"|"note"|"text"|"rect"|"ellipse"|"diamond"|"connector"|"pen"|"frame"|"checklist"|"comment"|"sticker"|"image"|"template"|"settings"|"panelClose"|"panelOpen"|"chat"|"download"|"upload"|"share"|"undo"|"redo"|"duplicate"|"copy"|"paste"|"delete"|"fit"|"grid"|"zoomOut"|"zoomIn"|"close"|"alignLeft"|"alignCenter"|"alignRight"|"plus";

function BoardIcon({name,size=18}:{name:BoardIconName;size?:number}){
  const shapes:Record<BoardIconName,ReactNode>={
    select:<path d="M5 3.5v16l4.2-4.2 2.8 5.9 2.4-1.1-2.8-5.8h6.1L5 3.5Z"/>,
    hand:<path d="M8 12V5.8a1.5 1.5 0 0 1 3 0V11 4.8a1.5 1.5 0 0 1 3 0V11 6.2a1.5 1.5 0 0 1 3 0v6.2l.8-1.1a1.7 1.7 0 0 1 2.8 1.8l-3.1 5.1a4 4 0 0 1-3.4 1.8h-2.3a4 4 0 0 1-3-1.4l-3-3.6A1.7 1.7 0 0 1 8 12Z"/>,
    note:<><path d="M5 3.5h9l5 5v12H5z"/><path d="M14 3.5v5h5M8 13h8M8 17h6"/></>,
    text:<><path d="M4 6V4h16v2M12 4v16M8.5 20h7"/></>,
    rect:<rect x="4" y="5" width="16" height="14" rx="1.8"/>,
    ellipse:<circle cx="12" cy="12" r="8"/>,
    diamond:<path d="m12 3 9 9-9 9-9-9 9-9Z"/>,
    connector:<><path d="M6 18 18 6M10 6h8v8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/></>,
    pen:<><path d="m4 20 4.4-1 10.8-10.8a2.1 2.1 0 0 0-3-3L5.4 16 4 20Z"/><path d="m14.8 7.2 3 3"/></>,
    frame:<><rect x="3.5" y="4" width="17" height="16" rx="1.6"/><path d="M3.5 9h17M8 4v5"/></>,
    checklist:<><rect x="4" y="4" width="5" height="5" rx="1"/><path d="m5.5 6.5 1.2 1.2L9 5.4M12 6.5h8"/><rect x="4" y="14" width="5" height="5" rx="1"/><path d="M12 16.5h8"/></>,
    comment:<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z"/>,
    sticker:<path d="m12 3 2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.9L12 3Z"/>,
    image:<><rect x="3.5" y="4.5" width="17" height="15" rx="1.8"/><circle cx="9" cy="10" r="1.8"/><path d="m5 17 5-4 3 2 3-3 4 4"/></>,
    template:<><rect x="3.5" y="4" width="7.5" height="7" rx="1.2"/><rect x="13" y="4" width="7.5" height="7" rx="1.2"/><rect x="3.5" y="13" width="7.5" height="7" rx="1.2"/><rect x="13" y="13" width="7.5" height="7" rx="1.2"/></>,
    settings:<><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.1 1.9-2 2-1.9-1.1a8 8 0 0 1-1.7.7l-.6 2.1h-2.8l-.6-2.1a8 8 0 0 1-1.7-.7l-1.9 1.1-2-2L5.5 15a8 8 0 0 1-.7-1.7L2.7 12.7V10l2.1-.6a8 8 0 0 1 .7-1.7L4.4 5.8l2-2 1.9 1.1a8 8 0 0 1 1.7-.7l.6-2.1h2.8l.6 2.1a8 8 0 0 1 1.7.7l1.9-1.1 2 2-1.1 1.9a8 8 0 0 1 .7 1.7l2.1.6v2.8l-2.1.6a8 8 0 0 1-.7 1.6Z"/></>,
    panelClose:<><rect x="3.5" y="4" width="17" height="16" rx="1.8"/><path d="M9 4v16M15 9l-3 3 3 3"/></>,
    panelOpen:<><rect x="3.5" y="4" width="17" height="16" rx="1.8"/><path d="M9 4v16M13 9l3 3-3 3"/></>,
    chat:<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5a7.5 7.5 0 1 1 17-3Z"/>,
    download:<><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 17v3h14v-3"/></>,
    upload:<><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M5 17v3h14v-3"/></>,
    share:<><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/></>,
    undo:<><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 7 7v2"/></>,
    redo:<><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a7 7 0 0 0-7 7v2"/></>,
    duplicate:<><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1.5 1.5 0 0 0-1.5-1.5h-9A1.5 1.5 0 0 0 4 5v9A1.5 1.5 0 0 0 5.5 15H8"/></>,
    copy:<><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5a1.5 1.5 0 0 0-1.5-1.5h-9A1.5 1.5 0 0 0 4 5v9A1.5 1.5 0 0 0 5.5 15H8"/></>,
    paste:<><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1"/></>,
    delete:<><path d="M4 7h16M10 11v6m4-6v6"/><path d="m6 7 1 13h10l1-13M9 7V4h6v3"/></>,
    fit:<><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M9 4v4H5m10-4v4h4M9 20v-4H5m10 4v-4h4"/></>,
    grid:<><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M9.2 3.5v17m5.6-17v17M3.5 9.2h17m-17 5.6h17"/></>,
    zoomOut:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M7.5 10.5h6"/></>,
    zoomIn:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M7.5 10.5h6m-3-3v6"/></>,
    close:<path d="m6 6 12 12M18 6 6 18"/>,
    alignLeft:<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>,
    alignCenter:<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>,
    alignRight:<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>,
    plus:<path d="M12 5v14M5 12h14"/>
  };
  return <svg className="wb-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
}

const TOOLS: {id:Tool;label:string;key:string;icon:BoardIconName}[] = [
  {id:"select",label:"Выбор",key:"V",icon:"select"},
  {id:"hand",label:"Рука",key:"H",icon:"hand"},
  {id:"note",label:"Стикер",key:"N",icon:"note"},
  {id:"text",label:"Текст",key:"T",icon:"text"},
  {id:"rect",label:"Прямоугольник",key:"R",icon:"rect"},
  {id:"ellipse",label:"Эллипс",key:"O",icon:"ellipse"},
  {id:"diamond",label:"Ромб",key:"D",icon:"diamond"},
  {id:"connector",label:"Связь",key:"C",icon:"connector"},
  {id:"pen",label:"Рисование",key:"P",icon:"pen"},
  {id:"frame",label:"Фрейм",key:"F",icon:"frame"},
  {id:"checklist",label:"Список",key:"L",icon:"checklist"},
  {id:"comment",label:"Комментарий",key:"M",icon:"comment"},
  {id:"sticker",label:"Стикер",key:"S",icon:"sticker"}
];

function makeId(){
  if(typeof crypto!=="undefined"&&"randomUUID" in crypto)return crypto.randomUUID();
  // board_items.id is a PostgreSQL UUID. Keep the fallback UUID-shaped too,
  // so offline/insecure contexts can still create items that sync online.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,char=>{
    const random=Math.floor(Math.random()*16);
    return (char==="x"?random:(random&0x3)|0x8).toString(16);
  });
}
function copyItems(items:Item[]){return items.map(item=>({...item,points:item.points?.map(point=>({...point}))}));}
function itemBounds(item:Item):Box{
  if(item.kind!=="text"||typeof document==="undefined")return {x:item.x,y:item.y,w:item.w,h:item.h};
  const fontSize=item.fontSize||22,padding=10,lineHeight=fontSize*1.36,maxWidth=Math.max(40,item.w-padding*2);
  const ctx=document.createElement("canvas").getContext("2d");
  if(!ctx)return {x:item.x,y:item.y,w:item.w,h:item.h};
  ctx.font="500 "+fontSize+"px Inter, system-ui, sans-serif";
  let lineCount=0,maxLine=0;
  (item.text||"").split("\n").forEach(sourceLine=>{
    if(!sourceLine){lineCount++;return;}
    let line="";
    sourceLine.split(/\s+/).forEach(word=>{
      const candidate=line?line+" "+word:word;
      if(line&&ctx.measureText(candidate).width>maxWidth){maxLine=Math.max(maxLine,ctx.measureText(line).width);line=word;lineCount++;}
      else line=candidate;
    });
    if(line){maxLine=Math.max(maxLine,ctx.measureText(line).width);lineCount++;}
  });
  const width=Math.min(maxWidth,Math.max(38,maxLine))+padding*2;
  const height=Math.min(item.h,Math.max(lineHeight,lineCount*lineHeight))+padding*2;
  return {x:item.x,y:item.y,w:width,h:height};
}
function edgePoint(item:Item,dx:number,dy:number):Point{
  const box=itemBounds(item),cx=box.x+box.w/2,cy=box.y+box.h/2;
  const ux=dx/(Math.hypot(dx,dy)||1),uy=dy/(Math.hypot(dx,dy)||1);
  const hw=Math.max(1,box.w/2),hh=Math.max(1,box.h/2);
  let k=1;
  if(item.kind==="ellipse")k=1/Math.sqrt((ux/hw)**2+(uy/hh)**2);
  else if(item.kind==="diamond")k=1/(Math.abs(ux)/hw+Math.abs(uy)/hh);
  else k=Math.min(Math.abs(ux)>0.0001?hw/Math.abs(ux):Infinity,Math.abs(uy)>0.0001?hh/Math.abs(uy):Infinity);
  return {x:cx+ux*k,y:cy+uy*k};
}
function connectorPoints(from:Item,to:Item){
  const a=itemBounds(from),b=itemBounds(to);
  const dx=b.x+b.w/2-(a.x+a.w/2),dy=b.y+b.h/2-(a.y+a.h/2);
  const start=edgePoint(from,dx,dy),end=edgePoint(to,-dx,-dy);
  return {start,end};
}

export default function BoardWorkspace(){
  const [mode,setMode]=useState<Mode>("offline");
  const [access,setAccess]=useState<"checking"|"allowed"|"denied">("checking");
  const [userId,setUserId]=useState<string|null>(null);
  const [boards,setBoards]=useState<Board[]>([]);
  const [boardId,setBoardId]=useState<string|null>(null);
  const [boardName,setBoardName]=useState("Новая доска");
  const [inviteName,setInviteName]=useState("");
  const [members,setMembers]=useState<string[]>([]);
  const [profiles,setProfiles]=useState<Record<string,Profile>>({});
  const [onlineIds,setOnlineIds]=useState<string[]>([]);
  const [cursors,setCursors]=useState<Record<string,RemoteCursor>>({});
  const [items,setItems]=useState<Item[]>([]);
  const [tool,setTool]=useState<Tool>("select");
  const [selected,setSelected]=useState<string[]>([]);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [editValue,setEditValue]=useState("");
  const [zoom,setZoom]=useState(1);
  const [view,setView]=useState({x:500,y:350});
  const [notice,setNotice]=useState("Готово к работе");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [grid,setGrid]=useState(true);
  const [panel,setPanel]=useState<"none"|"properties"|"chat">("none");
  const [chatDraft,setChatDraft]=useState("");
  const [messages,setMessages]=useState<Message[]>([]);
  const [draftStroke,setDraftStroke]=useState<Item|null>(null);
  const [draftConnector,setDraftConnector]=useState<{fromId:string;to:Point}|null>(null);
  const [lasso,setLasso]=useState<Box|null>(null);
  const [activeColor,setActiveColor]=useState(COLORS[0]);
  const [showColorPicker,setShowColorPicker]=useState(false);
  const [templateOpen,setTemplateOpen]=useState(false);
  const [stickerPickerOpen,setStickerPickerOpen]=useState(false);
  const [stickerChoice,setStickerChoice]=useState("⭐");
  const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
  const [fullscreen,setFullscreen]=useState(false);

  const itemsRef=useRef<Item[]>([]);
  const zoomRef=useRef(zoom);
  const viewRef=useRef(view);
  zoomRef.current=zoom;viewRef.current=view;
  const shellRef=useRef<HTMLElement>(null);
  const viewportRef=useRef<HTMLDivElement>(null);
  const sidebarBeforeFullscreenRef=useRef(false);
  const fullscreenFallbackRef=useRef(false);
  const channelRef=useRef<any>(null);
  const dragRef=useRef<{ids:string[];start:Point;origins:Record<string,Point>}|null>(null);
  const resizeRef=useRef<{id:string;start:Point;w:number;h:number}|null>(null);
  const panRef=useRef<{start:Point;view:Point}|null>(null);
  const strokeRef=useRef<Item|null>(null);
  const lassoRef=useRef<Point|null>(null);
  const connectFromRef=useRef<string|null>(null);
  const connectorDragRef=useRef<string|null>(null);
  const lastPointerRef=useRef({x:0,y:0});
  const historyRef=useRef<Item[][]>([]);
  const futureRef=useRef<Item[][]>([]);
  const clipboardRef=useRef<Item[]>([]);
  const previousToolRef=useRef<Tool>("select");
  const persistQueueRef=useRef<Promise<void>>(Promise.resolve());
  const lastCursorAtRef=useRef(0);
  const profileRef=useRef<Profile|null>(null);
  const selectedItem=items.find(item=>selected.includes(item.id))||null;
  const isOwner=boards.some(board=>board.id===boardId&&board.owner_id===userId);

  useEffect(()=>{itemsRef.current=items;},[items]);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    if(params.get("mode")==="shared"||params.has("board"))setMode("online");
    else if(params.get("mode")==="local")setMode("offline");
  },[]);
  useEffect(()=>{
    let active=true;
    const verify=async()=>{
      if(!supabase){setAccess("denied");return;}
      const {data,error}=await supabase.auth.getUser();
      if(!active)return;
      if(error||!data.user){setAccess("denied");return;}
      setUserId(data.user.id);setAccess("allowed");
      const {data:profile}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url").eq("user_id",data.user.id).maybeSingle();
      if(active&&profile)profileRef.current=profile as Profile;
    };
    void verify();
    return()=>{active=false;};
  },[]);

  useEffect(()=>{
    const node=viewportRef.current;
    if(!node||typeof ResizeObserver==="undefined")return;
    let previous:{width:number;height:number}|null=null;
    const observer=new ResizeObserver(entries=>{
      const rect=entries[0]?.contentRect;
      if(!rect)return;
      if(!previous){setView({x:rect.width/2,y:rect.height/2});previous={width:rect.width,height:rect.height};return;}
      const dx=(rect.width-previous.width)/2,dy=(rect.height-previous.height)/2;
      previous={width:rect.width,height:rect.height};
      if(dx||dy)setView(current=>({x:current.x+dx,y:current.y+dy}));
    });
    observer.observe(node);
    return()=>observer.disconnect();
  },[access]);

  useEffect(()=>{
    const viewport=viewportRef.current;
    if(!viewport)return;
    const onWheel=(event:WheelEvent)=>{
      const factor=event.deltaMode===1?16:event.deltaMode===2?Math.max(1,viewport.clientHeight):1;
      const deltaX=event.deltaX*factor,deltaY=event.deltaY*factor;
      if(event.ctrlKey||event.metaKey){
        if(event.cancelable)event.preventDefault();
        const rect=viewport.getBoundingClientRect();
        zoomAt(zoomRef.current*Math.exp(-deltaY*0.0018),{x:event.clientX-rect.left,y:event.clientY-rect.top});
      }else{
        if(event.cancelable)event.preventDefault();
        const current=viewRef.current;
        const next={x:current.x-deltaX,y:current.y-deltaY};
        viewRef.current=next;setView(next);
      }
    };
    viewport.addEventListener("wheel",onWheel,{passive:false});
    return()=>viewport.removeEventListener("wheel",onWheel);
  },[access]);

  useEffect(()=>{
    const className="board-page-sidebar-collapsed";
    document.body.classList.toggle(className,sidebarCollapsed);
    return()=>document.body.classList.remove(className);
  },[sidebarCollapsed]);

  useEffect(()=>{
    const onFullscreenChange=()=>{
      const active=!!document.fullscreenElement&&document.fullscreenElement===shellRef.current;
      setFullscreen(active||fullscreenFallbackRef.current);
      if(!active&&!fullscreenFallbackRef.current)setSidebarCollapsed(sidebarBeforeFullscreenRef.current);
    };
    document.addEventListener("fullscreenchange",onFullscreenChange);
    return()=>document.removeEventListener("fullscreenchange",onFullscreenChange);
  },[]);

  async function toggleFullscreen(){
    if(document.fullscreenElement){
      await document.exitFullscreen();
      return;
    }
    if(fullscreenFallbackRef.current){
      fullscreenFallbackRef.current=false;setFullscreen(false);
      setSidebarCollapsed(sidebarBeforeFullscreenRef.current);
      return;
    }
    sidebarBeforeFullscreenRef.current=sidebarCollapsed;
    setSidebarCollapsed(true);
    if(shellRef.current?.requestFullscreen){
      try{await shellRef.current.requestFullscreen({navigationUI:"hide"});setFullscreen(true);return;}
      catch{/* use the in-page full-window fallback below */}
    }
    fullscreenFallbackRef.current=true;setFullscreen(true);
  }

  const loadBoards=useCallback(async()=>{
    if(!supabase||!userId)return;
    const [membershipResult,ownedResult]=await Promise.all([
      supabase.from("board_members").select("board_id").eq("user_id",userId),
      supabase.from("boards").select("id,name,owner_id").eq("owner_id",userId).order("created_at",{ascending:false})
    ]);
    const memberIds=(membershipResult.data||[]).map(row=>row.board_id);
    let memberBoards:Board[]=[];
    if(memberIds.length){
      const {data,error}=await supabase.from("boards").select("id,name,owner_id").in("id",memberIds).order("created_at",{ascending:false});
      if(error)setNotice("Не удалось загрузить приглашённые доски: "+error.message);
      else memberBoards=(data||[]) as Board[];
    }
    const combined=[...((ownedResult.data||[]) as Board[]),...memberBoards];
    const next=[...new Map(combined.map(board=>[board.id,board])).values()];
    setBoards(next);
    if(membershipResult.error&&!next.length&&ownedResult.error){
      setNotice("Не удалось загрузить общие доски: "+membershipResult.error.message);
      return;
    }
    if(ownedResult.error&&membershipResult.error)setNotice("Не удалось загрузить общие доски: "+ownedResult.error.message);
    else if(membershipResult.error)setNotice("Часть общих досок не загрузилась: "+membershipResult.error.message);
    const requested=new URLSearchParams(window.location.search).get("board");
    setBoardId(current=>current&&next.some(board=>board.id===current)?current:requested&&next.some(board=>board.id===requested)?requested:next[0]?.id||null);
    if(!next.length&&!membershipResult.error&&!ownedResult.error)setNotice("Общих досок пока нет. Создай первую — она появится здесь.");
  },[userId]);

  useEffect(()=>{if(mode==="online"&&userId)void loadBoards();},[mode,userId,loadBoards]);

  const restoreItems=useCallback(async(raw:Item[])=>{
    if(mode==="offline")return raw.map(item=>item.kind==="image"?{...item,imageUrl:item.imageData||item.imageUrl}:item);
    if(!supabase)return raw;
    return Promise.all(raw.map(async item=>{
      if(item.kind!=="image"||!item.imagePath)return item;
      const {data}=await supabase!.storage.from("board-images").createSignedUrl(item.imagePath,3600);
      return {...item,imageUrl:data?.signedUrl};
    }));
  },[mode]);

  const refreshBoard=useCallback(async()=>{
    setLoading(true);
    if(mode==="offline"){
      try{
        const raw=window.localStorage.getItem(LOCAL_KEY)||window.localStorage.getItem("the-double-local-board-v1");
        const parsed=raw?JSON.parse(raw) as Item[]:[];
        const restored=await restoreItems(parsed);
        itemsRef.current=restored;setItems(restored);setNotice("Личная доска сохранена локально");
      }catch{itemsRef.current=[];setItems([]);setNotice("Не удалось прочитать локальную доску");}
      setLoading(false);return;
    }
    if(!supabase||!boardId){itemsRef.current=[];setItems([]);setLoading(false);return;}
    const {data,error}=await supabase.from("board_items").select("id,data").eq("board_id",boardId).order("created_at",{ascending:true});
    if(error){setNotice("Не удалось загрузить доску: "+error.message);setLoading(false);return;}
    const loaded=(data||[]).map(row=>row.data as Item);
    const restored=await restoreItems(loaded);
    itemsRef.current=restored;setItems(restored);setLoading(false);
    setNotice("Общая доска синхронизирована");
  },[mode,boardId,restoreItems]);

  useEffect(()=>{setSelected([]);setEditingId(null);historyRef.current=[];futureRef.current=[];void refreshBoard();},[refreshBoard]);

  const saveSnapshot=useCallback(()=>{historyRef.current=[...historyRef.current.slice(-49),copyItems(itemsRef.current)];futureRef.current=[];},[]);

  const persistChanges=useCallback((next:Item[],changedIds:string[],removedIds:string[])=>{
    const board=boardId,activeMode=mode;
    persistQueueRef.current=persistQueueRef.current.then(async()=>{
      if(activeMode==="offline"){
        try{
          window.localStorage.setItem(LOCAL_KEY,JSON.stringify(next.map(item=>{const {imageUrl,...rest}=item;return rest;})));
          setNotice("Сохранено на этом устройстве");
        }catch{setNotice("Не удалось сохранить личную доску: возможно, превышен лимит хранилища");}
        return;
      }
      if(!supabase||!board)return;
      setSaving(true);
      if(removedIds.length){
        const {error}=await supabase.from("board_items").delete().eq("board_id",board).in("id",removedIds);
        if(error)setNotice("Ошибка удаления: "+error.message);
      }
      const rows=next.filter(item=>changedIds.includes(item.id)).map(item=>{
        const {imageUrl,imageData,...data}=item;
        return {id:item.id,board_id:board,data,updated_at:new Date().toISOString()};
      });
      if(rows.length){
        const {error}=await supabase.from("board_items").upsert(rows,{onConflict:"id"});
        if(error)setNotice("Ошибка сохранения: "+error.message);
      }
      setSaving(false);
      if(!removedIds.length)setNotice("Все изменения синхронизированы");
    }).catch(error=>setNotice("Ошибка сохранения: "+(error instanceof Error?error.message:"неизвестная ошибка")));
    return persistQueueRef.current;
  },[mode,boardId]);

  const commit=useCallback(async(next:Item[],changedIds:string[]=[],removedIds:string[]=[] ,record=true)=>{
    if(record)saveSnapshot();
    itemsRef.current=next;setItems(next);
    setSelected(current=>current.filter(id=>next.some(item=>item.id===id)));
    await persistChanges(next,changedIds,removedIds);
  },[persistChanges,saveSnapshot]);

  useEffect(()=>{
    if(mode!=="online"||!boardId||!supabase)return;
    let active=true;
    const loadMeta=async()=>{
      const {data:memberRows}=await supabase!.from("board_members").select("user_id").eq("board_id",boardId);
      if(!active)return;
      const ids=(memberRows||[]).map(row=>row.user_id);
      setMembers(ids);
      if(ids.length){
        const {data:people}=await supabase!.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);
        if(active){const map:Record<string,Profile>={};(people||[]).forEach(person=>map[person.user_id]=person as Profile);setProfiles(map);}
      }else setProfiles({});
    };
    void loadMeta();
    const channel=supabase.channel("whiteboard-"+boardId,{config:{presence:{key:userId||"guest"},broadcast:{self:false}}});
    channelRef.current=channel;
    channel.on("presence",{event:"sync"},()=>{
      const state=channel.presenceState() as Record<string,{user_id:string}[]>;
      const online=[...new Set(Object.values(state).flat().map(person=>person.user_id))];
      setOnlineIds(online);
    });
    channel.on("broadcast",{event:"cursor"},({payload}:any)=>{
      const cursor=payload as RemoteCursor;
      if(!cursor?.user_id||cursor.user_id===userId)return;
      setCursors(current=>({...current,[cursor.user_id]:{...cursor,updated:Date.now()}}));
    });
    channel.on("broadcast",{event:"clear"},()=>{itemsRef.current=[];setItems([]);setSelected([]);});
    channel.on("postgres_changes",{event:"*",schema:"public",table:"board_items",filter:"board_id=eq."+boardId},async(payload:any)=>{
      const event=payload.eventType;
      const id=event==="DELETE"?payload.old?.id:payload.new?.id;
      if(!id)return;
      if(event==="DELETE"){
        const next=itemsRef.current.filter(item=>item.id!==id);
        itemsRef.current=next;setItems(next);setSelected(current=>current.filter(value=>value!==id));return;
      }
      const row=payload.new;
      if(!row?.data)return;
      let item=row.data as Item;
      if(item.kind==="image"&&item.imagePath){
        const {data}=await supabase!.storage.from("board-images").createSignedUrl(item.imagePath,3600);
        item={...item,imageUrl:data?.signedUrl};
      }
      setItems(current=>{
        if(dragRef.current?.ids.includes(id))return current;
        const existing=current.find(value=>value.id===id);
        if(existing&&JSON.stringify(existing)===JSON.stringify(item))return current;
        const next=existing?current.map(value=>value.id===id?item:value):[...current,item];
        itemsRef.current=next;return next;
      });
    });
    channel.on("postgres_changes",{event:"*",schema:"public",table:"board_chat_messages",filter:"board_id=eq."+boardId},async()=>{
      const {data}=await supabase!.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);
      if(active)setMessages((data||[]) as Message[]);
    });
    channel.subscribe(async(status:string)=>{
      if(status==="SUBSCRIBED"&&userId)await channel.track({user_id:userId});
    });
    return()=>{active=false;if(channelRef.current===channel)channelRef.current=null;void supabase!.removeChannel(channel);};
  },[mode,boardId,userId]);

  useEffect(()=>{
    if(mode!=="online"||!boardId||!supabase){setMessages([]);return;}
    let active=true;
    void supabase.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100)
      .then(({data})=>{if(active)setMessages((data||[]) as Message[]);});
    return()=>{active=false;};
  },[mode,boardId]);

  useEffect(()=>{
    if(!Object.keys(cursors).length)return;
    const timer=window.setInterval(()=>setCursors(current=>{
      const cutoff=Date.now()-6500;const next={...current};
      Object.keys(next).forEach(id=>{if(next[id].updated<cutoff)delete next[id];});
      return next;
    }),2500);
    return()=>window.clearInterval(timer);
  },[Object.keys(cursors).length>0]);

  const sendCursor=useCallback((point:Point)=>{
    if(mode!=="online"||!channelRef.current||!userId)return;
    const now=Date.now();if(now-lastCursorAtRef.current<100)return;
    lastCursorAtRef.current=now;
    const cursor:RemoteCursor={user_id:userId,name:profileRef.current?.display_name||profileRef.current?.username||"Участник",x:point.x,y:point.y,color:"#3978E8",updated:now};
    void channelRef.current.send({type:"broadcast",event:"cursor",payload:cursor});
  },[mode,userId]);

  async function createBoard(){
    if(!supabase||!userId)return;
    setSaving(true);
    const {data:id,error}=await supabase.rpc("create_shared_board",{board_name:boardName.trim()||"Новая доска"});
    if(error||!id){setNotice("Не удалось создать доску: "+(error?.message||"ошибка"));setSaving(false);return;}
    const {data,error:loadError}=await supabase.from("boards").select("id,name,owner_id").eq("id",id).single();
    if(loadError||!data){setNotice("Доска создана, но не удалось её открыть");setSaving(false);return;}
    setBoards(current=>[data as Board,...current]);setBoardId(data.id);itemsRef.current=[];setItems([]);setMembers([userId]);setOnlineIds([userId]);historyRef.current=[];futureRef.current=[];setSaving(false);setNotice("Общая доска создана");
  }

  async function inviteMember(){
    if(!supabase||!boardId||!isOwner||!inviteName.trim())return;
    setSaving(true);
    const {data:person}=await supabase.from("profiles").select("user_id").ilike("username",inviteName.trim()).maybeSingle();
    if(!person){setNotice("Пользователь не найден");setSaving(false);return;}
    const {error}=await supabase.from("board_members").insert({board_id:boardId,user_id:person.user_id,role:"member"});
    setNotice(error?"Не удалось пригласить: "+error.message:"Участник добавлен");
    setInviteName("");setSaving(false);
    const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
    setMembers((data||[]).map(row=>row.user_id));
  }

  async function sendMessage(event:FormEvent){
    event.preventDefault();const content=chatDraft.trim();
    if(!supabase||!boardId||!userId||!content)return;
    const {error}=await supabase.from("board_chat_messages").insert({board_id:boardId,user_id:userId,content});
    if(error)setNotice("Не удалось отправить сообщение: "+error.message);
    else setChatDraft("");
  }

  async function addImage(file?:File){
    if(!file)return;
    if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){setNotice("Поддерживаются JPG, PNG, WebP и GIF");return;}
    const limit=mode==="offline"?3:8;
    if(file.size>limit*1024*1024){setNotice("Размер изображения — до "+limit+" МБ");return;}
    try{
      const rect=viewportRef.current?.getBoundingClientRect();
      const point={x:rect?(rect.width/2-view.x)/zoom:0,y:rect?(rect.height/2-view.y)/zoom:0};
      const item:Item={id:makeId(),kind:"image",x:point.x,y:point.y,w:420,h:300,color:"#fff"};
      if(mode==="offline"){
        const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Не удалось прочитать файл"));reader.readAsDataURL(file);});
        item.imageData=data;item.imageUrl=data;
      }else{
        if(!supabase||!boardId||!userId)throw new Error("Выбери общую доску");
        const path=boardId+"/"+userId+"/"+item.id+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        const {error}=await supabase.storage.from("board-images").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
        if(error)throw error;
        item.imagePath=path;
        const {data}=await supabase.storage.from("board-images").createSignedUrl(path,3600);
        item.imageUrl=data?.signedUrl;
      }
      const next=[...itemsRef.current,item];setSelected([item.id]);await commit(next,[item.id],[]);
    }catch(error){setNotice("Не удалось добавить изображение: "+(error instanceof Error?error.message:"ошибка"));}
  }

  async function clearBoard(){
    if(!itemsRef.current.length)return;
    if(mode==="online"&&!isOwner){setNotice("Очистить общую доску может только владелец");return;}
    if(!window.confirm("Очистить всю доску? Все объекты и связи будут удалены."))return;
    if(mode==="offline"){
      try{window.localStorage.setItem(LOCAL_KEY,"[]");}catch{setNotice("Не удалось очистить доску");return;}
    }else{
      if(!supabase||!boardId)return;
      setSaving(true);
      const {error}=await supabase.rpc("clear_board_items",{p_board_id:boardId});
      setSaving(false);
      if(error){setNotice("Не удалось очистить доску: "+error.message);return;}
      await channelRef.current?.send({type:"broadcast",event:"clear",payload:{}});
    }
    saveSnapshot();itemsRef.current=[];setItems([]);setSelected([]);setEditingId(null);setNotice("Доска очищена");
  }

  async function shareBoard(){
    if(!boardId||!supabase||!userId)return;
    const link=window.location.origin+"/board?mode=shared&board="+encodeURIComponent(boardId);
    try{await navigator.clipboard.writeText(link);setNotice("Ссылка на доску скопирована");}
    catch{setNotice(link);}
  }

  function canvasPoint(event:{clientX:number;clientY:number}):Point{
    const rect=viewportRef.current?.getBoundingClientRect();
    if(!rect)return {x:0,y:0};
    return {x:(event.clientX-rect.left-view.x)/zoom,y:(event.clientY-rect.top-view.y)/zoom};
  }

  function makeItem(kind:Tool,point:Point):Item{
    const dims:Record<string,{w:number;h:number}>={note:{w:250,h:220},text:{w:340,h:150},rect:{w:210,h:130},ellipse:{w:190,h:130},diamond:{w:190,h:150},frame:{w:640,h:420},checklist:{w:300,h:250},comment:{w:250,h:112},sticker:{w:100,h:100}};
    const size=dims[kind]||{w:200,h:130};
    const defaults:Record<string,string>={note:"Новая идея",text:"Текст",rect:"",ellipse:"",diamond:"",frame:"Новый фрейм",checklist:"☐ Первая задача\n☐ Вторая задача\n☐ Третья задача",comment:"Напиши комментарий…",sticker:stickerChoice};
    const actualKind:Kind=kind==="sticker"?"text":kind as Kind;
    return {id:makeId(),kind:actualKind,x:Math.round(point.x),y:Math.round(point.y),w:size.w,h:size.h,text:defaults[kind]||"",color:kind==="note"||kind==="rect"||kind==="ellipse"||kind==="diamond"?activeColor:kind==="comment"?"#FFF7DE":"#718096",fontSize:kind==="sticker"?68:undefined};
  }

  function createAt(point:Point,kind:Tool){
    const item=makeItem(kind,point);
    const next=[...itemsRef.current,item];setSelected([item.id]);void commit(next,[item.id],[]);
    if(kind==="text"||kind==="note"||kind==="checklist"||kind==="frame"||kind==="comment"){setEditingId(item.id);setEditValue(item.text||"");}
    setTool("select");
  }

  function onNodeDown(event:ReactPointerEvent<HTMLDivElement>,item:Item){
    if(event.button!==0)return;
    event.stopPropagation();
    const point=canvasPoint(event);
    if(tool==="select"&&event.altKey){
      connectorDragRef.current=item.id;setDraftConnector({fromId:item.id,to:point});
      viewportRef.current?.setPointerCapture(event.pointerId);return;
    }
    if(tool==="connector"){
      const from=connectFromRef.current;
      if(!from){connectFromRef.current=item.id;setSelected([item.id]);setNotice("Выбери второй объект для соединения");}
      else if(from!==item.id){
        const connection:Item={id:makeId(),kind:"connector",x:0,y:0,w:0,h:0,color:"#66758A",fromId:from,toId:item.id};
        connectFromRef.current=null;setNotice("Связь добавлена");void commit([...itemsRef.current,connection],[connection.id],[]);
      }
      return;
    }
    if(tool==="pen"){
      saveSnapshot();
      const stroke:Item={id:makeId(),kind:"stroke",x:point.x,y:point.y,w:0,h:0,color:activeColor,points:[{x:0,y:0}]};
      strokeRef.current=stroke;setDraftStroke(stroke);viewportRef.current?.setPointerCapture(event.pointerId);return;
    }
    if(tool==="hand"){panRef.current={start:{x:event.clientX,y:event.clientY},view:{...view}};event.currentTarget.setPointerCapture(event.pointerId);return;}
    if(tool!=="select")return;
    let ids=selected.includes(item.id)?selected:[item.id];
    if(event.shiftKey)ids=selected.includes(item.id)?selected.filter(id=>id!==item.id):[...selected,item.id];
    setSelected(ids);
    if(ids.includes(item.id)){
      saveSnapshot();
      const origins:Record<string,Point>={};
      itemsRef.current.filter(value=>ids.includes(value.id)).forEach(value=>origins[value.id]={x:value.x,y:value.y});
      dragRef.current={ids,start:point,origins};
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if(event.detail===2&&["note","text","checklist","frame","rect","ellipse","diamond","comment"].includes(item.kind)){
      setEditingId(item.id);setEditValue(item.text||"");
    }
  }

  function onResizeDown(event:ReactPointerEvent<HTMLButtonElement>,item:Item){
    event.stopPropagation();event.preventDefault();
    saveSnapshot();
    resizeRef.current={id:item.id,start:canvasPoint(event),w:item.w,h:item.h};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onCanvasDown(event:ReactPointerEvent<HTMLDivElement>){
    if(event.button===1||tool==="hand"){
      panRef.current={start:{x:event.clientX,y:event.clientY},view:{...view}};
      event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    if(event.button!==0)return;
    const point=canvasPoint(event);
    if(tool==="note"||tool==="text"||tool==="rect"||tool==="ellipse"||tool==="diamond"||tool==="frame"||tool==="checklist"||tool==="comment"||tool==="sticker"){createAt(point,tool);return;}
    if(tool==="pen"){
      saveSnapshot();
      const stroke:Item={id:makeId(),kind:"stroke",x:point.x,y:point.y,w:0,h:0,color:activeColor,points:[{x:0,y:0}]};
      strokeRef.current=stroke;setDraftStroke(stroke);event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    setSelected([]);
    lassoRef.current=point;setLasso({x:point.x,y:point.y,w:0,h:0});
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onCanvasMove(event:ReactPointerEvent<HTMLDivElement>){
    const point=canvasPoint(event);
    if(connectorDragRef.current){setDraftConnector({fromId:connectorDragRef.current,to:point});return;}
    if(panRef.current){
      const pan=panRef.current;
      setView({x:pan.view.x+(event.clientX-pan.start.x),y:pan.view.y+(event.clientY-pan.start.y)});
      return;
    }
    if(dragRef.current){
      const drag=dragRef.current,dx=point.x-drag.start.x,dy=point.y-drag.start.y;
      const next=itemsRef.current.map(item=>drag.origins[item.id]?{...item,x:drag.origins[item.id].x+dx,y:drag.origins[item.id].y+dy}:item);
      itemsRef.current=next;setItems(next);
    }
    if(resizeRef.current){
      const resize=resizeRef.current,dx=point.x-resize.start.x,dy=point.y-resize.start.y;
      const next=itemsRef.current.map(item=>item.id===resize.id?{...item,w:Math.max(90,resize.w+dx),h:Math.max(64,resize.h+dy)}:item);
      itemsRef.current=next;setItems(next);
    }
    if(strokeRef.current){
      const stroke=strokeRef.current;
      const points=[...(stroke.points||[]),{x:point.x-stroke.x,y:point.y-stroke.y}];
      const xs=points.map(value=>value.x),ys=points.map(value=>value.y);
      const next={...stroke,points,w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
      strokeRef.current=next;setDraftStroke(next);
    }
    if(lassoRef.current){
      const start=lassoRef.current;
      setLasso({x:Math.min(start.x,point.x),y:Math.min(start.y,point.y),w:Math.abs(point.x-start.x),h:Math.abs(point.y-start.y)});
    }
    sendCursor(point);
  }

  async function onCanvasUp(){
    if(connectorDragRef.current){
      const fromId=connectorDragRef.current;connectorDragRef.current=null;setDraftConnector(null);
      const target=document.elementFromPoint(lastPointerRef.current.x,lastPointerRef.current.y)?.closest<HTMLElement>("[data-board-item]")?.dataset.boardItem;
      if(target&&target!==fromId){const connection:Item={id:makeId(),kind:"connector",x:0,y:0,w:0,h:0,color:"#66758A",fromId,toId:target};await commit([...itemsRef.current,connection],[connection.id],[]);}
      return;
    }
    panRef.current=null;
    if(dragRef.current){
      const ids=dragRef.current.ids;dragRef.current=null;
      await persistChanges(itemsRef.current,ids,[]);
    }
    if(resizeRef.current){
      const id=resizeRef.current.id;resizeRef.current=null;
      await persistChanges(itemsRef.current,[id],[]);
    }
    if(strokeRef.current){
      const stroke=strokeRef.current;strokeRef.current=null;setDraftStroke(null);
      const next=[...itemsRef.current,stroke];itemsRef.current=next;setItems(next);
      await persistChanges(next,[stroke.id],[]);
    }
    if(lassoRef.current&&lasso){
      const area=lasso;const found=itemsRef.current.filter(item=>{
        const b=itemBounds(item);return b.x<=area.x+area.w&&b.x+b.w>=area.x&&b.y<=area.y+area.h&&b.y+b.h>=area.y;
      }).map(item=>item.id);
      setSelected(found);
    }
    lassoRef.current=null;setLasso(null);
  }

  async function saveText(){
    if(!editingId)return;
    const id=editingId;const next=itemsRef.current.map(item=>item.id===id?{...item,text:editValue}:item);
    setEditingId(null);setEditValue("");await commit(next,[id],[]);
  }

  async function deleteSelected(){
    if(!selected.length)return;
    const removed=itemsRef.current.filter(item=>selected.includes(item.id)||selected.includes(item.fromId||"")||selected.includes(item.toId||"")).map(item=>item.id);
    const next=itemsRef.current.filter(item=>!removed.includes(item.id));
    await commit(next,[],removed);setSelected([]);
  }

  async function duplicateSelected(){
    if(!selected.length)return;
    const clones=itemsRef.current.filter(item=>selected.includes(item.id)).map(item=>({...item,id:makeId(),x:item.x+28,y:item.y+28,points:item.points?.map(point=>({...point}))}));
    const next=[...itemsRef.current,...clones];setSelected(clones.map(item=>item.id));await commit(next,clones.map(item=>item.id),[]);
  }

  function copySelected(){
    if(!selected.length)return;
    const chosen=itemsRef.current.filter(item=>selected.includes(item.id));
    const ids=new Set(chosen.map(item=>item.id));
    const connected=itemsRef.current.filter(item=>(item.kind==="connector"||item.kind==="line")&&!!item.fromId&&!!item.toId&&ids.has(item.fromId)&&ids.has(item.toId));
    clipboardRef.current=copyItems([...chosen,...connected]);setNotice("Скопировано объектов: "+chosen.length);
  }

  async function pasteCopied(){
    if(!clipboardRef.current.length)return;
    const map=new Map<string,string>();clipboardRef.current.forEach(item=>map.set(item.id,makeId()));
    const clones=clipboardRef.current.map(item=>({...item,id:map.get(item.id)||makeId(),x:item.x+32,y:item.y+32,fromId:item.fromId?(map.get(item.fromId)||item.fromId):undefined,toId:item.toId?(map.get(item.toId)||item.toId):undefined,points:item.points?.map(point=>({...point}))}));
    const next=[...itemsRef.current,...clones];setSelected(clones.filter(item=>item.kind!=="connector"&&item.kind!=="line").map(item=>item.id));await commit(next,clones.map(item=>item.id),[]);
  }

  async function undo(){
    const snapshot=historyRef.current.pop();if(!snapshot)return;
    futureRef.current=[...futureRef.current,copyItems(itemsRef.current)];
    const oldIds=itemsRef.current.map(item=>item.id),newIds=snapshot.map(item=>item.id);
    await commit(snapshot,newIds.filter(id=>!oldIds.includes(id)||JSON.stringify(itemsRef.current.find(item=>item.id===id))!==JSON.stringify(snapshot.find(item=>item.id===id))),oldIds.filter(id=>!newIds.includes(id)),false);
  }

  async function redo(){
    const snapshot=futureRef.current.pop();if(!snapshot)return;
    historyRef.current=[...historyRef.current,copyItems(itemsRef.current)];
    const oldIds=itemsRef.current.map(item=>item.id),newIds=snapshot.map(item=>item.id);
    await commit(snapshot,newIds.filter(id=>!oldIds.includes(id)||JSON.stringify(itemsRef.current.find(item=>item.id===id))!==JSON.stringify(snapshot.find(item=>item.id===id))),oldIds.filter(id=>!newIds.includes(id)),false);
  }

  function applyTemplate(template:string){
    const rect=viewportRef.current?.getBoundingClientRect();
    const center={x:(rect?(rect.width/2-view.x)/zoom:0)-420,y:(rect?(rect.height/2-view.y)/zoom:0)-180};
    const fresh:Item[]=[];
    const addText=(value:string,x:number,y:number)=>fresh.push({id:makeId(),kind:"text",x,y,w:560,h:64,text:value,color:"#3b4653",fontSize:30,bold:true});
    const addNote=(value:string,x:number,y:number,color:string)=>fresh.push({id:makeId(),kind:"note",x,y,w:220,h:160,text:value,color});
    const addFrame=(value:string,x:number,y:number)=>fresh.push({id:makeId(),kind:"frame",x,y,w:245,h:410,text:value,color:"#9aa9b8"});
    const addLink=(from:Item,to:Item)=>fresh.push({id:makeId(),kind:"connector",x:0,y:0,w:0,h:0,color:"#8292a5",fromId:from.id,toId:to.id});
    if(template==="flow"){
      addText("БЛОК-СХЕМА",center.x,center.y-100);
      const nodes:Item[]=[
        {id:makeId(),kind:"ellipse",x:center.x,y:center.y+20,w:170,h:100,text:"Старт",color:"#81B6A5"},
        {id:makeId(),kind:"rect",x:center.x+260,y:center.y+20,w:190,h:110,text:"Шаг 1",color:"#85A9D5"},
        {id:makeId(),kind:"rect",x:center.x+540,y:center.y+20,w:190,h:110,text:"Шаг 2",color:"#85A9D5"},
        {id:makeId(),kind:"ellipse",x:center.x+830,y:center.y+20,w:170,h:100,text:"Финиш",color:"#81B6A5"}
      ];
      fresh.push(...nodes);for(let i=0;i<nodes.length-1;i++)addLink(nodes[i],nodes[i+1]);
    }else if(template==="retro"){
      addText("РЕТРОСПЕКТИВА",center.x,center.y-110);
      ["ПОЛУЧИЛОСЬ","УЛУЧШИТЬ","ДЕЙСТВИЯ"].forEach((label,index)=>{
        const x=center.x+index*280;addFrame(label,x,center.y);
        addNote("Добавь наблюдения…",x+13,center.y+58,COLORS[index]);
        addNote("Следующая идея…",x+13,center.y+238,COLORS[index+3]);
      });
    }else if(template==="mind"){
      addText("КАРТА МЫСЛЕЙ",center.x+180,center.y-160);
      const root:Item={id:makeId(),kind:"note",x:center.x+360,y:center.y+100,w:230,h:150,text:"Главная идея",color:COLORS[0]};fresh.push(root);
      [["Ветка 1",center.x,center.y-70],["Ветка 2",center.x+850,center.y-70],["Ветка 3",center.x,center.y+380],["Ветка 4",center.x+850,center.y+380]].forEach(([label,x,y])=>{
        const branch:Item={id:makeId(),kind:"note",x:Number(x),y:Number(y),w:210,h:140,text:String(label),color:COLORS[3]};fresh.push(branch);addLink(root,branch);
      });
    }else if(template==="business"){
      addText("БИЗНЕС-МОДЕЛЬ",center.x,center.y-110);
      ["Партнёры","Активности","Ресурсы","Ценность","Отношения","Каналы","Сегменты","Расходы","Доходы"].forEach((label,index)=>{
        const x=center.x+(index%3)*270,y=center.y+Math.floor(index/3)*230;addFrame(label,x,y);addNote("Добавь идеи…",x+13,y+58,COLORS[index%COLORS.length]);
      });
    }else if(template==="roadmap"){
      addText("ДОРОЖНАЯ КАРТА",center.x,center.y-110);
      ["СЕЙЧАС","СЛЕДОМ","ПОЗЖЕ","КОГДА-НИБУДЬ"].forEach((label,index)=>{
        const x=center.x+index*270;addFrame(label,x,center.y);addNote("Новая задача",x+13,center.y+58,COLORS[index]);addNote("Ещё одна задача",x+13,center.y+238,COLORS[index+4]);
      });
    }else{
      addText("МОЗГОВОЙ ШТУРМ",center.x,center.y-110);
      ["Идея 1","Идея 2","Идея 3","Идея 4","Идея 5","Идея 6"].forEach((label,index)=>addNote(label,center.x+(index%3)*260,center.y+Math.floor(index/3)*190,COLORS[index]));
    }
    const next=[...itemsRef.current,...fresh];setSelected(fresh.filter(item=>item.kind!=="connector").map(item=>item.id));
    void commit(next,fresh.map(item=>item.id),[]);setTemplateOpen(false);setTool("select");setNotice("Шаблон добавлен на доску");
  }

  function fitBoard(){
    if(!items.length){setZoom(1);const rect=viewportRef.current?.getBoundingClientRect();if(rect)setView({x:rect.width/2,y:rect.height/2});return;}
    const boxes=items.map(item=>itemBounds(item));
    const minX=Math.min(...boxes.map(b=>b.x)),minY=Math.min(...boxes.map(b=>b.y));
    const maxX=Math.max(...boxes.map(b=>b.x+b.w)),maxY=Math.max(...boxes.map(b=>b.y+b.h));
    const rect=viewportRef.current?.getBoundingClientRect();if(!rect)return;
    const nextZoom=Math.max(.15,Math.min(1.5,Math.min((rect.width-180)/(maxX-minX+80),(rect.height-180)/(maxY-minY+80))));
    setZoom(nextZoom);setView({x:rect.width/2-(minX+maxX)/2*nextZoom,y:rect.height/2-(minY+maxY)/2*nextZoom});
  }

  function zoomAt(requestedZoom:number,anchor?:Point){
    const nextZoom=Math.max(.15,Math.min(2.5,requestedZoom));
    const rect=viewportRef.current?.getBoundingClientRect();
    if(!rect){zoomRef.current=nextZoom;setZoom(nextZoom);return;}
    const px=anchor?.x??rect.width/2,py=anchor?.y??rect.height/2;
    const currentZoom=zoomRef.current||1,currentView=viewRef.current;
    const worldX=(px-currentView.x)/currentZoom,worldY=(py-currentView.y)/currentZoom;
    const nextView={x:px-worldX*nextZoom,y:py-worldY*nextZoom};
    zoomRef.current=nextZoom;viewRef.current=nextView;
    setZoom(nextZoom);setView(nextView);
  }

  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement|null;
      if(target&&(target.tagName==="INPUT"||target.tagName==="TEXTAREA"||target.isContentEditable))return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"){event.preventDefault();if(event.shiftKey)void redo();else void undo();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="y"){event.preventDefault();void redo();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="d"){event.preventDefault();void duplicateSelected();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="c"){event.preventDefault();copySelected();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="v"){event.preventDefault();void pasteCopied();return;}
      if(event.key==="Delete"||event.key==="Backspace"){event.preventDefault();void deleteSelected();return;}
      if(event.key==="Escape"){setSelected([]);setEditingId(null);setTool("select");connectFromRef.current=null;return;}
      if(event.code==="Space"){event.preventDefault();if(!event.repeat){previousToolRef.current=tool;setTool("hand");}return;}
      const match=TOOLS.find(entry=>entry.key.toLowerCase()===event.key.toLowerCase());
      if(match&&!event.ctrlKey&&!event.metaKey)setTool(match.id);
    };
    const onKeyUp=(event:KeyboardEvent)=>{if(event.code==="Space")setTool(previousToolRef.current);};
    window.addEventListener("keydown",onKey);window.addEventListener("keyup",onKeyUp);
    return()=>{window.removeEventListener("keydown",onKey);window.removeEventListener("keyup",onKeyUp);};
  });

  function updateSelected(patch:Partial<Item>){
    if(!selected.length)return;
    const next=itemsRef.current.map(item=>selected.includes(item.id)?{...item,...patch}:item);
    void commit(next,selected,[]);
  }

  function exportBoard(){
    const data={format:"thedouble-board",version:2,exportedAt:new Date().toISOString(),items:itemsRef.current.map(item=>{const {imageUrl,...rest}=item;return rest;})};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),anchor=document.createElement("a");
    anchor.href=url;anchor.download="thedouble-board.json";anchor.click();URL.revokeObjectURL(url);
  }

  async function importBoard(file?:File){
    if(!file)return;
    try{
      if(file.size>12*1024*1024)throw new Error("Файл больше 12 МБ");
      const parsed=JSON.parse(await file.text()),source=Array.isArray(parsed)?parsed:parsed.items;
      if(!Array.isArray(source)||source.length>3000)throw new Error("Неподдерживаемый файл доски");
      const allowed:Kind[]=["note","text","rect","ellipse","diamond","connector","stroke","image","frame","checklist","line","comment"];
      const valid=source.filter((item:any)=>item&&typeof item.id==="string"&&allowed.includes(item.kind)&&[item.x,item.y,item.w,item.h].every((value:any)=>typeof value==="number"&&Number.isFinite(value))&&typeof item.color==="string")
        .map((item:any)=>({...item,id:makeId(),imageUrl:undefined} as Item));
      if(!valid.length)throw new Error("В файле нет объектов доски");
      const next=[...itemsRef.current,...valid];await commit(next,valid.map(item=>item.id),[]);setNotice("Импортировано объектов: "+valid.length);
    }catch(error){setNotice("Не удалось импортировать: "+(error instanceof Error?error.message:"ошибка"));}
  }

  if(access!=="allowed"){
    return <main className="wb-auth"><div className="wb-auth-card"><DoubleLogo style={{height:36,color:"var(--chrome)"}}/><h1>Рабочая доска</h1><p>{access==="checking"?"Проверяем доступ…":"Войди в аккаунт, чтобы открыть личную или совместную доску."}</p><a href="/feed">Вернуться в ленту</a></div></main>;
  }

  const activeBoard=boards.find(board=>board.id===boardId);
  const zoomPercent=Math.round(zoom*100);
  const worldStyle:CSSProperties={transform:"translate3d("+view.x+"px,"+view.y+"px,0) scale("+zoom+")"};
  const gridStyle:CSSProperties={backgroundPosition:view.x+"px "+view.y+"px",backgroundSize:(32*zoom)+"px "+(32*zoom)+"px"};
  const drawItems=items.filter(item=>item.kind!=="connector"&&item.kind!=="line");
  const linkItems=items.filter(item=>item.kind==="connector"||item.kind==="line");

  return <main ref={shellRef} className={"wb-shell"+(fullscreen?" wb-fullscreen":"")}>
    <header className="wb-topbar">
      <a className="wb-brand" href="/tools" aria-label="THE DOUBLE"><DoubleLogo style={{height:29,color:"var(--chrome)"}}/></a>
      <button className="wb-top-button wb-sidebar-toggle" onClick={()=>setSidebarCollapsed(value=>!value)} title={sidebarCollapsed?"Развернуть боковое меню":"Свернуть боковое меню"} aria-label={sidebarCollapsed?"Развернуть боковое меню":"Свернуть боковое меню"}><BoardIcon name={sidebarCollapsed?"panelOpen":"panelClose"} size={16}/></button>
      <div className="wb-doc"><span>РАБОЧЕЕ ПРОСТРАНСТВО</span><strong>{mode==="online"?(activeBoard?.name||"Совместная доска"):"Личная доска"}</strong></div>
      <div className="wb-mode-switch"><button className={mode==="offline"?"active":""} onClick={()=>{setMode("offline");window.history.replaceState(null,"","/board?mode=local");}}>Личная</button><button className={mode==="online"?"active":""} onClick={()=>{setMode("online");window.history.replaceState(null,"","/board?mode=shared");}}>Онлайн-доска</button></div>
      {mode==="online"&&boardId&&<div className="wb-presence" title="Участники на доске">{(onlineIds.length?onlineIds:members).slice(0,5).map(id=><span className="wb-avatar" key={id}>{profiles[id]?.avatar_url?<img src={profiles[id].avatar_url} alt=""/>:(profiles[id]?.display_name||"?").slice(0,1).toUpperCase()}</span>)}{members.length>5&&<span className="wb-avatar wb-more">+{members.length-5}</span>}</div>}
      <div className="wb-top-actions">
        <button className={"wb-top-button"+(panel==="chat"?" active":"")} onClick={()=>setPanel(panel==="chat"?"none":"chat")}><BoardIcon name="chat" size={15}/>Чат</button>
        <button className="wb-top-button" onClick={exportBoard}><BoardIcon name="download" size={15}/>Экспорт</button>
        <button className="wb-top-button wb-fullscreen-toggle" onClick={()=>void toggleFullscreen()} title={fullscreen?"Выйти из полноэкранного режима":"Развернуть доску на весь экран"}>{fullscreen?"Свернуть экран":"Во весь экран"} <BoardIcon name={fullscreen?"close":"fit"} size={15}/></button>
        <label className="wb-top-button wb-import"><BoardIcon name="upload" size={15}/>Импорт<input type="file" accept=".json,application/json" onChange={event=>{void importBoard(event.target.files?.[0]);event.currentTarget.value="";}}/></label>
        {mode==="online"&&boardId&&<button className="wb-primary" onClick={()=>void shareBoard()}><BoardIcon name="share" size={15}/>Поделиться</button>}
      </div>
    </header>

    {mode==="online"&&<div className="wb-boardbar">
      <div className="wb-board-select"><span>ДОСКА</span><select value={boardId||""} onChange={event=>{setBoardId(event.target.value||null);window.history.replaceState(null,"","/board?mode=shared&board="+encodeURIComponent(event.target.value));}}><option value="">Выбери доску</option>{boards.map(board=><option key={board.id} value={board.id}>{board.name}{board.owner_id===userId?" · владелец":""}</option>)}</select></div>
      <div className="wb-create-board"><input value={boardName} onChange={event=>setBoardName(event.target.value)} onKeyDown={event=>{if(event.key==="Enter")void createBoard();}} placeholder="Название новой доски"/><button onClick={()=>void createBoard()} disabled={saving}><BoardIcon name="plus" size={14}/>Создать доску</button></div>
      {boardId&&isOwner&&<div className="wb-invite"><input value={inviteName} onChange={event=>setInviteName(event.target.value)} onKeyDown={event=>{if(event.key==="Enter")void inviteMember();}} placeholder="@username"/><button onClick={()=>void inviteMember()} disabled={saving||!inviteName.trim()}>Пригласить</button></div>}
      {boardId&&<span className="wb-member-count">{onlineIds.length} в сети · {members.length} участников</span>}
    </div>}

    <div className="wb-editor">
      <aside className="wb-toolbar" aria-label="Инструменты доски">
        <div className="wb-tool-section">
          {TOOLS.map(entry=><button key={entry.id} className={"wb-tool"+(tool===entry.id?" active":"")} title={entry.label+" · "+entry.key} aria-label={entry.label} onClick={()=>{if(entry.id==="sticker"){setStickerPickerOpen(value=>!value);return;}setTool(entry.id);setStickerPickerOpen(false);connectFromRef.current=null;}}><span className="wb-tool-icon"><BoardIcon name={entry.icon} size={19}/></span><small>{entry.label}</small></button>)}
          {stickerPickerOpen&&<div className="wb-sticker-picker">{["⭐","💡","❤️","🎯","🔥","✅","❗","🎉","🚀","👀","💬","👏"].map(emoji=><button key={emoji} onClick={()=>{setStickerChoice(emoji);setTool("sticker");setStickerPickerOpen(false);}}>{emoji}</button>)}</div>}
        </div>
        <div className="wb-tool-bottom">
          <label className="wb-tool wb-upload" title="Добавить изображение"><span className="wb-tool-icon"><BoardIcon name="image" size={19}/></span><small>Фото</small><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event=>{void addImage(event.target.files?.[0]);event.currentTarget.value="";}}/></label>
          <button className="wb-tool" title="Шаблоны" onClick={()=>setTemplateOpen(true)}><span className="wb-tool-icon"><BoardIcon name="template" size={19}/></span><small>Шаблоны</small></button>
          <button className="wb-tool" title="Свойства" onClick={()=>setPanel(panel==="properties"?"none":"properties")}><span className="wb-tool-icon"><BoardIcon name="settings" size={19}/></span><small>Свойства</small></button>
        </div>
      </aside>

      <section className="wb-canvas-wrap">
        <div className="wb-canvas-actions">
          <div className="wb-action-group">
            <button title="Отменить · Ctrl+Z" aria-label="Отменить" onClick={()=>void undo()} disabled={!historyRef.current.length}><BoardIcon name="undo"/></button>
            <button title="Повторить · Ctrl+Shift+Z" aria-label="Повторить" onClick={()=>void redo()} disabled={!futureRef.current.length}><BoardIcon name="redo"/></button>
            <i/>
            <button title="Дублировать · Ctrl+D" aria-label="Дублировать" onClick={()=>void duplicateSelected()} disabled={!selected.length}><BoardIcon name="duplicate"/></button>
            <button title="Копировать · Ctrl+C" aria-label="Копировать" onClick={copySelected} disabled={!selected.length}><BoardIcon name="copy"/></button>
            <button title="Вставить · Ctrl+V" aria-label="Вставить" onClick={()=>void pasteCopied()} disabled={!clipboardRef.current.length}><BoardIcon name="paste"/></button>
            <button title="Удалить · Delete" aria-label="Удалить" onClick={()=>void deleteSelected()} disabled={!selected.length}><BoardIcon name="delete"/></button>
          </div>
          <div className="wb-color-strip" aria-label="Цвет объектов">{COLORS.slice(0,8).map(color=><button key={color} title={"Цвет "+color} className={activeColor===color?"active":""} style={{background:color}} onClick={()=>{setActiveColor(color);if(selected.length)updateSelected({color});}}/>)}</div>
          <div className="wb-action-group">
            <button title="Очистить доску" className="wb-danger" onClick={()=>void clearBoard()} disabled={!items.length||(mode==="online"&&!isOwner)}>Очистить всё</button>
            <button title="Показать все объекты" aria-label="Вписать доску" onClick={fitBoard}><BoardIcon name="fit"/></button>
            <button className={grid?"active":""} title="Сетка" aria-label="Сетка" onClick={()=>setGrid(value=>!value)}><BoardIcon name="grid"/></button>
          </div>
        </div>

        <div ref={viewportRef} className={"wb-viewport"+(tool==="hand"?" hand-mode":"")} style={grid?gridStyle:{backgroundImage:"none"}} onPointerDown={onCanvasDown} onPointerMove={event=>{lastPointerRef.current={x:event.clientX,y:event.clientY};onCanvasMove(event);}} onPointerUp={()=>void onCanvasUp()} onPointerCancel={()=>void onCanvasUp()} onContextMenu={event=>event.preventDefault()}>
          {loading?<div className="wb-loading">Загружаем доску…</div>:mode==="online"&&!boardId?<div className="wb-empty"><div><BoardIcon name="frame" size={42}/></div><strong>Создай совместную доску</strong><p>Или выбери уже существующую в верхней панели.</p></div>:null}
          <div className="wb-world" style={worldStyle}>
            <svg className="wb-connectors" viewBox="-100000 -100000 200000 200000" aria-hidden="true">
              <defs><marker id="wb-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 L10 5 L0 10 z" fill="#68788d"/></marker></defs>
              {linkItems.map(item=>{
                const from=items.find(value=>value.id===item.fromId),to=items.find(value=>value.id===item.toId);
                if(!from||!to)return null;
                const points=connectorPoints(from,to);
                return <g key={item.id}><path d={"M "+points.start.x+" "+points.start.y+" L "+points.end.x+" "+points.end.y} fill="none" stroke={item.color||"#68788d"} strokeWidth="2.2" markerEnd="url(#wb-arrow)"/><path d={"M "+points.start.x+" "+points.start.y+" L "+points.end.x+" "+points.end.y} fill="none" stroke="transparent" strokeWidth="16"/></g>;
              })}
              {draftConnector&&(()=>{const from=items.find(value=>value.id===draftConnector.fromId);if(!from)return null;const b=itemBounds(from),start=edgePoint(from,draftConnector.to.x-(b.x+b.w/2),draftConnector.to.y-(b.y+b.h/2));return <path d={`M ${start.x} ${start.y} L ${draftConnector.to.x} ${draftConnector.to.y}`} fill="none" stroke="#397fe0" strokeWidth="2.5" strokeDasharray="6 5"/>;})()}
              {drawItems.filter(item=>item.kind==="stroke").map(item=><polyline key={item.id} points={(item.points||[]).map(point=>(item.x+point.x)+","+(item.y+point.y)).join(" ")} fill="none" stroke={item.color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>)}
              {draftStroke&&<polyline points={(draftStroke.points||[]).map(point=>(draftStroke.x+point.x)+","+(draftStroke.y+point.y)).join(" ")} fill="none" stroke={draftStroke.color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>}
            </svg>
            {drawItems.filter(item=>item.kind!=="stroke").map(item=><div key={item.id} data-board-item={item.id} className={"wb-item wb-"+item.kind+(selected.includes(item.id)?" selected":"")} style={{left:item.x,top:item.y,width:item.w,height:item.h,"--item-color":item.color} as CSSProperties} onPointerDown={event=>onNodeDown(event,item)} onDoubleClick={event=>{if(["note","text","checklist","frame","rect","ellipse","diamond","comment"].includes(item.kind)){event.stopPropagation();setEditingId(item.id);setEditValue(item.text||"");}}}>
              {item.kind==="comment"&&<div className="wb-comment-card">{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:<><span><BoardIcon name="comment" size={16}/></span><p>{item.text||"Комментарий"}</p><small>Комментарий</small></>}</div>}
              {item.kind==="note"&&<div className="wb-note-content" style={{fontSize:item.fontSize||16,fontWeight:item.bold?700:520,textAlign:item.align||"left"}}>{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Escape"){setEditingId(null);setEditValue("");}if(event.key==="Enter"&&(event.metaKey||event.ctrlKey)){event.preventDefault();void saveText();}}}/>:<div>{item.text||"Напиши что-нибудь…"}</div>}</div>}
              {item.kind==="text"&&(editingId===item.id?<textarea className="wb-text-editor" autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Escape"){setEditingId(null);setEditValue("");}if(event.key==="Enter"&&(event.metaKey||event.ctrlKey)){event.preventDefault();void saveText();}}}/>:<div className="wb-text-content" style={{fontSize:item.fontSize||22,fontWeight:item.bold?700:500,textAlign:item.align||"left"}}>{item.text||"Текст"}</div>)}
              {item.kind==="rect"&&<div className="wb-shape-box" style={{fontSize:item.fontSize||15,fontWeight:item.bold?700:600,textAlign:item.align||"center"}}>{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:<span>{item.text}</span>}</div>}
              {item.kind==="ellipse"&&<div className="wb-shape-ellipse" style={{fontSize:item.fontSize||15,fontWeight:item.bold?700:600,textAlign:item.align||"center"}}>{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:<span>{item.text}</span>}</div>}
              {item.kind==="diamond"&&<div className="wb-shape-diamond" style={{fontSize:item.fontSize||15,fontWeight:item.bold?700:600,textAlign:item.align||"center"}}>{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:<span>{item.text}</span>}</div>}
              {item.kind==="frame"&&<><div className="wb-frame-heading">{editingId===item.id?<input autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:item.text||"Фрейм"}</div><div className="wb-frame-body"/></>}
              {item.kind==="checklist"&&<div className="wb-checklist"><strong>Список задач</strong>{editingId===item.id?<textarea autoFocus value={editValue} onChange={event=>setEditValue(event.target.value)} onBlur={()=>void saveText()} onPointerDown={event=>event.stopPropagation()}/>:<p>{item.text}</p>}</div>}
              {item.kind==="image"&&<div className="wb-image-wrap">{item.imageUrl?<img src={item.imageUrl} alt="Изображение на доске" draggable={false}/>:<span>Изображение недоступно</span>}</div>}
              {selected.includes(item.id)&&selected.length===1&&<button className="wb-resize" aria-label="Изменить размер" onPointerDown={event=>onResizeDown(event,item)}/>}
            </div>)}
            {lasso&&<div className="wb-lasso" style={{left:lasso.x,top:lasso.y,width:lasso.w,height:lasso.h}}/>}
          </div>
          {Object.values(cursors).map(cursor=><div key={cursor.user_id} className="wb-remote-cursor" style={{left:view.x+cursor.x*zoom,top:view.y+cursor.y*zoom}}><span><BoardIcon name="select" size={18}/></span><b>{cursor.name}</b></div>)}
          {!loading&&<div className="wb-canvas-hint">{tool==="connector"?"Нажми на первый объект, затем на второй":tool==="pen"?"Зажми и веди, чтобы рисовать":"Перетаскивай поле для перемещения · Ctrl/⌘ + колёсико — масштаб"}</div>}
          <div className="wb-zoom"><button title="Уменьшить масштаб" aria-label="Уменьшить масштаб" onClick={()=>zoomAt(zoomRef.current-.1)}><BoardIcon name="zoomOut" size={16}/></button><span>{zoomPercent}%</span><button title="Увеличить масштаб" aria-label="Увеличить масштаб" onClick={()=>zoomAt(zoomRef.current+.1)}><BoardIcon name="zoomIn" size={16}/></button></div>
        </div>
        <div className="wb-statusbar"><span><i className={mode==="online"?"online":""}/>{mode==="online"?"Совместный режим":"Личный режим"}</span><span>{items.length} объектов</span><span>{saving?"Сохраняем…":notice}</span></div>
      </section>

      {templateOpen&&<div className="wb-modal-backdrop" onPointerDown={event=>{if(event.target===event.currentTarget)setTemplateOpen(false);}}><section className="wb-template-modal"><header><div><span>БЫСТРЫЙ СТАРТ</span><h2>Шаблоны доски</h2></div><button onClick={()=>setTemplateOpen(false)}>×</button></header><div className="wb-template-grid">{[{id:"brain",title:"Мозговой штурм",desc:"Свободное поле для идей",icon:"sticker"},{id:"flow",title:"Блок-схема",desc:"Последовательность шагов",icon:"connector"},{id:"mind",title:"Карта мыслей",desc:"Центральная идея и ветви",icon:"diamond"},{id:"retro",title:"Ретроспектива",desc:"Что сработало и что улучшить",icon:"checklist"},{id:"business",title:"Бизнес-модель",desc:"Девять ключевых блоков",icon:"grid"},{id:"roadmap",title:"Дорожная карта",desc:"Приоритеты по времени",icon:"fit"}].map(template=><button key={template.id} onClick={()=>applyTemplate(template.id)}><span><BoardIcon name={template.icon as BoardIconName} size={20}/></span><strong>{template.title}</strong><small>{template.desc}</small></button>)}</div></section></div>}
    {panel!=="none"&&<aside className="wb-sidepanel">
        <div className="wb-panel-head"><strong>{panel==="chat"?"Чат доски":"Свойства"}</strong><button aria-label="Закрыть панель" onClick={()=>setPanel("none")}><BoardIcon name="close"/></button></div>
        {panel==="chat"?<><div className="wb-chat-messages">{messages.map(message=><article key={message.id}><small>{profiles[message.user_id]?.display_name||profiles[message.user_id]?.username||"Участник"} · {new Date(message.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</small><p>{message.content}</p></article>)}{!messages.length&&<p className="wb-panel-empty">Сообщений пока нет</p>}</div><form className="wb-chat-form" onSubmit={event=>void sendMessage(event)}><textarea value={chatDraft} onChange={event=>setChatDraft(event.target.value)} placeholder="Напиши сообщение…" maxLength={1000}/><button disabled={!chatDraft.trim()||mode!=="online"||!boardId}>Отправить</button></form></>:<div className="wb-properties">
          {!selectedItem?<p className="wb-panel-empty">Выбери объект на доске, чтобы изменить его параметры.</p>:<>
            <label>Цвет</label><div className="wb-color-grid">{COLORS.map(color=><button key={color} style={{background:color}} className={selectedItem.color===color?"active":""} onClick={()=>updateSelected({color})}/>)}</div>
            {selectedItem.text!==undefined&&<><label>Текст</label><textarea value={selectedItem.text||""} onChange={event=>{const id=selectedItem.id;const next=itemsRef.current.map(item=>item.id===id?{...item,text:event.target.value}:item);itemsRef.current=next;setItems(next);}} onBlur={()=>{const id=selectedItem.id;void persistChanges(itemsRef.current,[id],[]);}}/><div className="wb-text-format"><button className={selectedItem.bold?"active":""} onClick={()=>updateSelected({bold:!selectedItem.bold})}>B</button><button title="Уменьшить текст" onClick={()=>updateSelected({fontSize:Math.max(12,(selectedItem.fontSize||22)-2)})}>A−</button><button title="Увеличить текст" onClick={()=>updateSelected({fontSize:Math.min(64,(selectedItem.fontSize||22)+2)})}>A＋</button><button className={selectedItem.align==="left"||!selectedItem.align?"active":""} title="По левому краю" onClick={()=>updateSelected({align:"left"})}><BoardIcon name="alignLeft" size={15}/></button><button className={selectedItem.align==="center"?"active":""} title="По центру" onClick={()=>updateSelected({align:"center"})}><BoardIcon name="alignCenter" size={15}/></button><button className={selectedItem.align==="right"?"active":""} title="По правому краю" onClick={()=>updateSelected({align:"right"})}><BoardIcon name="alignRight" size={15}/></button></div></>}
            <label>Размер</label><div className="wb-size-grid"><input type="number" min="40" value={Math.round(selectedItem.w)} onChange={event=>updateSelected({w:Math.max(40,Number(event.target.value)||40)})}/><input type="number" min="40" value={Math.round(selectedItem.h)} onChange={event=>updateSelected({h:Math.max(40,Number(event.target.value)||40)})}/></div>
            <button className="wb-delete-property" onClick={()=>void deleteSelected()}>Удалить объект</button>
          </>}
        </div>}
      </aside>}
    </div>
  </main>;
}
