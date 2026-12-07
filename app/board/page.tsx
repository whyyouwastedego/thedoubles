"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";

type Tool = "select" | "hand" | "sticky" | "text" | "rectangle" | "ellipse" | "diamond" | "checklist" | "connector" | "pen" | "frame" | "erase";
type ItemKind = "stroke" | "note" | "text" | "rect" | "ellipse" | "diamond" | "checklist" | "line" | "connector" | "image" | "frame";
type Item = {
  id: string; kind: ItemKind; x: number; y: number; w: number; h: number;
  text?: string; color: string; points?: {x:number;y:number}[];
  fromId?: string; toId?: string; imagePath?: string; imageUrl?: string; imageData?: string;
};
type Board = { id: string; name: string; owner_id: string };
type Person = { user_id:string; username:string; display_name:string; avatar_url:string|null; is_verified:boolean };
type BoardMessage = { id:string; user_id:string; content:string; created_at:string };
type BoardNote = {id:string;title:string;content:string;updated_at:string};
function renderInlineMarkdown(source:string):ReactNode[]{
 const tick=String.fromCharCode(96);
 const parts=source.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
 return parts.map((part,index)=>{
  if(part.startsWith("**")&&part.endsWith("**"))return <strong key={index}>{part.slice(2,-2)}</strong>;
  if(part.startsWith("*")&&part.endsWith("*"))return <em key={index}>{part.slice(1,-1)}</em>;
  if(part.includes(tick)){const pieces=part.split(tick);return <span key={index}>{pieces.map((piece,i)=>i%2?<code key={i}>{piece}</code>:piece)}</span>;}
  return <span key={index}>{part}</span>;
 });
}
function MarkdownPreview({source}:{source:string}){
 const blocks:ReactNode[]=[];let code:string[]=[];let inCode=false;
 source.split("\n").forEach((line,index)=>{
  if(line.startsWith("```")||line.startsWith("~~~")){if(inCode){blocks.push(<pre key={"code"+index}><code>{code.join("\n")}</code></pre>);code=[];inCode=false;}else inCode=true;return;}
  if(inCode){code.push(line);return;} if(!line.trim())return;
  const image=line.match(/^!\[([^\]]*)\]\((data:image\/[^)]+)\)$/);
  if(image){blocks.push(<figure key={index}><img src={image[2]} alt={image[1]}/><figcaption>{image[1]}</figcaption></figure>);return;}
  const heading=line.match(/^(#{1,3})\s+(.+)$/);if(heading){const Tag=heading[1].length===1?"h2":heading[1].length===2?"h3":"h4";blocks.push(<Tag key={index}>{renderInlineMarkdown(heading[2])}</Tag>);return;}
  if(line.startsWith("> ")){blocks.push(<blockquote key={index}>{renderInlineMarkdown(line.slice(2))}</blockquote>);return;}
  if(/^---+$/.test(line)){blocks.push(<hr key={index}/>);return;}
  const check=line.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);if(check){blocks.push(<div className="board-note-check" key={index}><span>{check[1].trim()?"✓":""}</span>{renderInlineMarkdown(check[2])}</div>);return;}
  if(/^[-*]\s+/.test(line)){blocks.push(<div className="board-note-list" key={index}><span>•</span>{renderInlineMarkdown(line.replace(/^[-*]\s+/,""))}</div>);return;}
  if(/^\d+\.\s+/.test(line)){blocks.push(<div className="board-note-list" key={index}><span>{line.match(/^\d+/)?.[0]}.</span>{renderInlineMarkdown(line.replace(/^\d+\.\s+/,""))}</div>);return;}
  blocks.push(<p key={index}>{renderInlineMarkdown(line)}</p>);
 });
 if(inCode)blocks.push(<pre key="code-end"><code>{code.join("\n")}</code></pre>);
 return <div className="board-markdown-preview">{blocks.length?blocks:<p className="board-note-placeholder">Предпросмотр появится здесь…</p>}</div>;
}

const COLORS = ["#f7df78","#ffadad","#ffd6a5","#caffbf","#9bf6ff","#bdb2ff","#ffc6ff","#f2f4f6","#293241"];
const LOCAL_KEY = "the-double-miro-board-v2";
const TOOL_LIST: {id:Tool;icon:string;label:string;hint:string}[] = [
  {id:"select",icon:"↖",label:"Выбор",hint:"V"},
  {id:"hand",icon:"✋",label:"Перемещение",hint:"H"},
  {id:"sticky",icon:"▧",label:"Стикер",hint:"N"},
  {id:"text",icon:"T",label:"Текст",hint:"T"},
  {id:"rectangle",icon:"▭",label:"Фигура",hint:"R"},
  {id:"ellipse",icon:"◯",label:"Эллипс",hint:"O"},
  {id:"diamond",icon:"◇",label:"Ромб",hint:"D"},
  {id:"checklist",icon:"☷",label:"Список",hint:"C"},
  {id:"pen",icon:"／",label:"Рисование",hint:"P"},
  {id:"frame",icon:"▣",label:"Рамка",hint:"F"},
  {id:"connector",icon:"↗",label:"Связь",hint:"G"},
  {id:"erase",icon:"⌫",label:"Ластик",hint:"E"}
];

function BoardToolIcon({id}:{id:Tool}) {
  const common={width:20,height:20,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.8,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,"aria-hidden":true as const};
  switch(id) {
    case "select": return <svg {...common}><path d="m5 3 14 12-7 1-3 6z"/></svg>;
    case "hand": return <svg {...common}><path d="M8 12V5a1.7 1.7 0 0 1 3.4 0v5-6a1.7 1.7 0 0 1 3.4 0v6-4a1.7 1.7 0 0 1 3.4 0v7l.8-1a1.8 1.8 0 0 1 3.1 1.4l-1 5.2A5.5 5.5 0 0 1 15.7 23h-2.4a5 5 0 0 1-3.8-1.8L5 15.7a1.8 1.8 0 0 1 2.8-2.3L10 16"/></svg>;
    case "sticky": return <svg {...common}><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h6M8 16h4"/></svg>;
    case "text": return <svg {...common}><path d="M4 5h16M12 5v14M8 19h8"/></svg>;
    case "rectangle": return <svg {...common}><rect x="3.5" y="4.5" width="17" height="15" rx="2"/></svg>;
    case "ellipse": return <svg {...common}><circle cx="12" cy="12" r="8.3"/></svg>;
    case "diamond": return <svg {...common}><path d="m12 3 9 9-9 9-9-9 9-9Z"/></svg>;
    case "checklist": return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m6 9 1.5 1.5L10 8M12 9h6m-12 5 1.5 1.5L10 13m2 1h6"/></svg>;
    case "connector": return <svg {...common}><path d="M5 19 19 5m-9 0h9v9"/><circle cx="5" cy="19" r="2"/></svg>;
    case "pen": return <svg {...common}><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z"/><path d="m14.8 5.7 3.5 3.5"/></svg>;
    case "frame": return <svg {...common}><rect x="3.5" y="4" width="17" height="16" rx="1.7"/><path d="M4 8h16"/></svg>;
    case "erase": return <svg {...common}><path d="m8 4 12 12-5 5H8L3 16l5-12Z"/><path d="m8 4 9 9M12 21h8"/></svg>;
  }
}
function connectorBoundary(item:Item,ux:number,uy:number,padding:number,bounds?:{x:number;y:number;w:number;h:number}){
 const box=bounds||{x:item.x,y:item.y,w:item.w,h:item.h};
 const halfW=Math.max(12,Math.abs(box.w)/2),halfH=Math.max(12,Math.abs(box.h)/2);
 let distance:number;
 if(item.kind==="ellipse")distance=1/Math.sqrt((ux/halfW)**2+(uy/halfH)**2);
 else if(item.kind==="diamond")distance=1/(Math.abs(ux)/halfW+Math.abs(uy)/halfH);
 else distance=Math.min(Math.abs(ux)>0.0001?halfW/Math.abs(ux):Infinity,Math.abs(uy)>0.0001?halfH/Math.abs(uy):Infinity);
 return {x:box.x+box.w/2+ux*(distance+padding),y:box.y+box.h/2+uy*(distance+padding)};
}
function escapeMarkdown(value:string){
 return value.split("\\").join("\\\\").split("*").join("\\*").split("_").join("\\_").split("[").join("\\[").split("]").join("\\]").split("#").join("\\#").split(">").join("\\>");
}
function BoardWorkspace() {
  const [boardAccess,setBoardAccess] = useState<"checking"|"allowed"|"denied">("checking");
  const [mode,setMode] = useState<"offline"|"online">("offline");
  useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.get("mode")==="shared"||params.has("board"))setMode("online");else if(params.get("mode")==="local")setMode("offline");if(params.get("panel")==="notes"){setShowNotes(true);setShowInspector(false);}},[]);
  const [items,setItems] = useState<Item[]>([]);
  const [tool,setTool] = useState<Tool>("select");
  const [color,setColor] = useState(COLORS[0]);
  const [zoom,setZoom] = useState(1);
  const [origin,setOrigin] = useState({x:0,y:0});
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState("Личная доска сохранена в этом браузере");
  const [selected,setSelected] = useState<string|null>(null);
  const [draft,setDraft] = useState<Item|null>(null);
  const [editingId,setEditingId] = useState<string|null>(null);
  const [editingText,setEditingText] = useState("");
  const [connectionStart,setConnectionStart] = useState<string|null>(null);
  const [connectionPreview,setConnectionPreview] = useState<{x:number;y:number}|null>(null);
  const connectionDragRef = useRef<string|null>(null);
  const [showChat,setShowChat] = useState(false);
  const [showNotes,setShowNotes] = useState(false);
  const [boardNotes,setBoardNotes] = useState<BoardNote[]>([]);
  const [noteTitle,setNoteTitle] = useState("");
  const [noteContent,setNoteContent] = useState("");
  const [editingNoteId,setEditingNoteId] = useState<string|null>(null);
  const [notesSearch,setNotesSearch] = useState("");
  const [notesPreview,setNotesPreview] = useState(false);
  const [showInspector,setShowInspector] = useState(true);
  const [gridVisible,setGridVisible] = useState(true);
  const [userId,setUserId] = useState<string|null>(null);
  const [boards,setBoards] = useState<Board[]>([]);
  const [boardId,setBoardId] = useState<string|null>(null);
  const [boardName,setBoardName] = useState("Моя доска");
  const [inviteName,setInviteName] = useState("");
  const [members,setMembers] = useState<string[]>([]);
  const [profiles,setProfiles] = useState<Record<string,Person>>({});
  const [onlineIds,setOnlineIds] = useState<string[]>([]);
  const [messages,setMessages] = useState<BoardMessage[]>([]);
  const [messageDraft,setMessageDraft] = useState("");
  const [busy,setBusy] = useState(false);
  const [imageBusy,setImageBusy] = useState(false);
  const itemsRef = useRef<Item[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointerMapRef = useRef<{left:number;top:number;scale:number;offsetX:number;offsetY:number;originX:number;originY:number}|null>(null);
  const connectedLinksRef = useRef<{lines:SVGLineElement[];other:Item;activeIsFrom:boolean}[]>([]);
  const connectionPreviewLineRef = useRef<SVGLineElement|null>(null);
  const signedImageRefreshAtRef = useRef(0);
  const dragRef = useRef<{id:string;item:Item;startX:number;startY:number;originX:number;originY:number;currentX:number;currentY:number}|null>(null);
  const resizeRef = useRef<{id:string;item:Item;startX:number;startY:number;w:number;h:number;currentW:number;currentH:number}|null>(null);
  const panRef = useRef<{clientX:number;clientY:number;x:number;y:number;currentX:number;currentY:number;scale:number}|null>(null);
  const changedRef = useRef(false);
  const remoteRefreshPendingRef = useRef(false);
  const remoteRefreshTimerRef = useRef<ReturnType<typeof window.setTimeout>|null>(null);
  const boardSyncChannelRef = useRef<{send:(payload:{type:"broadcast";event:string;payload?:Record<string,unknown>})=>Promise<unknown>}|null>(null);
  const lastTextClickRef = useRef<{id:string;at:number}|null>(null);
  const historyRef = useRef<Item[][]>([]);
  const futureRef = useRef<Item[][]>([]);
  const selectedItem = items.find(item=>item.id===selected) || null;
  const isOwner = boards.find(board=>board.id===boardId)?.owner_id===userId;

  useEffect(()=>{itemsRef.current=items;},[items]);
  const loadBoardNotes=useCallback(async()=>{
    if(!supabase||!userId)return;
    const {data,error}=await supabase.from("private_notes").select("id,title,content,updated_at").eq("user_id",userId).order("updated_at",{ascending:false});
    if(error){setNotice("Не удалось загрузить заметки: "+error.message);return;} setBoardNotes((data||[]) as BoardNote[]);
  },[userId]);
  useEffect(()=>{if(userId)void loadBoardNotes();},[userId,loadBoardNotes]);
  const saveBoardNote=async()=>{if(!supabase||!userId||(!noteTitle.trim()&&!noteContent.trim())||busy)return;setBusy(true);const values={title:noteTitle.trim().slice(0,160),content:noteContent.trim(),updated_at:new Date().toISOString()};const result=editingNoteId?await supabase.from("private_notes").update(values).eq("id",editingNoteId).eq("user_id",userId):await supabase.from("private_notes").insert({...values,user_id:userId});if(result.error)setNotice("Не удалось сохранить заметку: "+result.error.message);else{setNoteTitle("");setNoteContent("");setEditingNoteId(null);await loadBoardNotes();setNotice("Заметка сохранена");}setBusy(false);};
  const removeBoardNote=async(id:string)=>{if(!supabase||!userId||!window.confirm("Удалить заметку?"))return;const {error}=await supabase.from("private_notes").delete().eq("id",id).eq("user_id",userId);if(error)setNotice(error.message);else{await loadBoardNotes();if(editingNoteId===id){setEditingNoteId(null);setNoteTitle("");setNoteContent("");}}};
  const exportBoardNote=(note:BoardNote)=>{const body="# "+(note.title||"Без названия")+"\n\n"+note.content+"\n";const url=URL.createObjectURL(new Blob([body],{type:"text/markdown;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=(note.title||"note").replace(/[^\p{L}\p{N}-]+/gu,"-")+".md";a.click();URL.revokeObjectURL(url);};
  const exportAllBoardNotes=()=>{const payload={format:"thedouble-notes",version:1,exportedAt:new Date().toISOString(),notes:boardNotes};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="thedouble-notes-backup.json";a.click();URL.revokeObjectURL(url);};
  const addPhotoToNote=(file?:File)=>{if(!file)return;if(!file.type.startsWith("image/")){setNotice("Выберите изображение");return;}if(file.size>1024*1024){setNotice("Размер изображения — до 1 МБ");return;}const reader=new FileReader();reader.onload=()=>setNoteContent(value=>value+"\n\n!["+file.name.replace(/[\]\n]/g," ")+"]("+String(reader.result||"")+")\n");reader.onerror=()=>setNotice("Не удалось прочитать изображение");reader.readAsDataURL(file);};
  const pinNoteToBoard=async(note:BoardNote)=>{const item:Item={id:crypto.randomUUID(),kind:"note",x:80+(itemsRef.current.length%5)*34,y:80+(itemsRef.current.length%5)*30,w:310,h:230,text:(note.title?"# "+note.title+"\n\n":"")+note.content.slice(0,1600),color:"#f7df78"};await commit([...itemsRef.current,item]);setShowNotes(false);setSelected(item.id);setNotice("Заметка добавлена на холст");};

  const persist = useCallback(async (next:Item[],removedIds:string[]=[] )=>{
    if(mode==="offline"){
      try{
        window.localStorage.setItem(LOCAL_KEY,JSON.stringify(next.map(item=>{const {imageUrl,...rest}=item;return rest;})));
        setNotice("Все изменения сохранены");
      }catch{setNotice("Не удалось сохранить локальную доску. Возможно, изображения слишком большие.");}
      return;
    }
    if(!supabase||!boardId)return;
    setSaving(true);
    if(removedIds.length){
      const {error:deleteError}=await supabase.from("board_items").delete().eq("board_id",boardId).in("id",removedIds);
      if(deleteError)setNotice("Не удалось удалить объект: "+deleteError.message);
    }
    const rows=next.map(item=>{const {imageUrl,imageData,...stored}=item;return {id:item.id,board_id:boardId,data:stored,updated_at:new Date().toISOString()};});
    const {error}=rows.length?await supabase.from("board_items").upsert(rows,{onConflict:"id"}):{error:null};
    if(error)setNotice("Ошибка сохранения: "+error.message);
    else setNotice("Сохранено в общей доске");
    setSaving(false);
  },[mode,boardId]);

  const commit = useCallback(async(next:Item[])=>{
    const previous=itemsRef.current;
    const removed=previous.filter(item=>!next.some(candidate=>candidate.id===item.id)).map(item=>item.id);
    historyRef.current=[...historyRef.current.slice(-39),previous.map(item=>({...item}))];
    futureRef.current=[];
    itemsRef.current=next;setItems(next);
    await persist(next,removed);
  },[persist]);

  const refresh = useCallback(async()=>{
    if(mode==="offline"){
      try{
        const raw=window.localStorage.getItem(LOCAL_KEY)||window.localStorage.getItem("the-double-local-board-v1");
        if(raw&&!window.localStorage.getItem(LOCAL_KEY))window.localStorage.setItem(LOCAL_KEY,raw);
        const stored=raw?JSON.parse(raw) as Item[]:[];
        const restored=stored.map(item=>item.kind==="image"?{...item,imageUrl:item.imageData}:item);
        itemsRef.current=restored;setItems(restored);
      }catch{itemsRef.current=[];setItems([]);setNotice("Не удалось прочитать локальную доску");}
      setLoading(false);return;
    }
    if(!supabase||!boardId){itemsRef.current=[];setItems([]);setLoading(false);return;}
    const {data,error}=await supabase.from("board_items").select("data").eq("board_id",boardId).order("created_at");
    if(error){setNotice("Не удалось загрузить доску: "+error.message);setLoading(false);return;}
    const loaded=(data||[]).map(row=>row.data as Item);
    const currentStored=itemsRef.current.map(({imageUrl,imageData,...item})=>item);
    const boardDataChanged=JSON.stringify(currentStored)!==JSON.stringify(loaded);
    const hasImages=loaded.some(item=>item.kind==="image"&&item.imagePath);
    const renewImageUrls=hasImages&&Date.now()-signedImageRefreshAtRef.current>50*60*1000;
    if(!boardDataChanged&&!renewImageUrls){setLoading(false);return;}
    const restored=await Promise.all(loaded.map(async item=>{
      if(item.kind!=="image"||!item.imagePath||!supabase)return item;
      const {data:signed}=await supabase.storage.from("board-images").createSignedUrl(item.imagePath,3600);
      return {...item,imageUrl:signed?.signedUrl};
    }));
    if(hasImages)signedImageRefreshAtRef.current=Date.now();
    itemsRef.current=restored;setItems(restored);setLoading(false);
  },[mode,boardId]);

  useEffect(()=>{
    let active=true;
    const verifyAccess=async()=>{
      if(!supabase){if(active)setBoardAccess("denied");return;}
      const {data}=await supabase.auth.getUser();
      if(!active)return;
      if(!data.user){setBoardAccess("denied");return;}
      setUserId(data.user.id);setBoardAccess("allowed");
    };
    void verifyAccess();
    return()=>{active=false;};
  },[]);

  const loadBoards=useCallback(async()=>{
    if(!supabase||!userId)return;
    const {data:memberships,error}=await supabase.from("board_members").select("board_id").eq("user_id",userId);
    if(error){setNotice("Не удалось загрузить список досок: "+error.message);return;}
    const ids=(memberships||[]).map(row=>row.board_id);
    if(!ids.length){setBoards([]);setBoardId(null);return;}
    const {data,error:boardError}=await supabase.from("boards").select("id,name,owner_id").in("id",ids).order("created_at",{ascending:false});
    if(boardError){setNotice(boardError.message);return;}
    const next=(data||[]) as Board[];setBoards(next);
    const requested=new URLSearchParams(window.location.search).get("board");
    setBoardId(current=>current&&next.some(board=>board.id===current)?current:requested&&next.some(board=>board.id===requested)?requested:next[0]?.id||null);
  },[userId]);

  useEffect(()=>{if(mode==="online"&&userId)void loadBoards();},[mode,userId,loadBoards]);
  useEffect(()=>{setLoading(true);setSelected(null);historyRef.current=[];futureRef.current=[];void refresh();},[refresh]);
  useEffect(()=>{
    if(mode!=="online"||!boardId||!supabase)return;
    const channel=supabase.channel("miro-sync-"+boardId);
    boardSyncChannelRef.current=channel;
    channel
      .on("broadcast",{event:"clear"},()=>{remoteRefreshPendingRef.current=false;void refresh();})
      .on("postgres_changes",{event:"*",schema:"public",table:"board_items",filter:"board_id=eq."+boardId},()=>{
        if(dragRef.current||resizeRef.current||draft||editingId){remoteRefreshPendingRef.current=true;return;}
        if(remoteRefreshTimerRef.current)window.clearTimeout(remoteRefreshTimerRef.current);
        remoteRefreshTimerRef.current=window.setTimeout(()=>{remoteRefreshTimerRef.current=null;void refresh();},120);
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"board_chat_messages",filter:"board_id=eq."+boardId},async()=>{
        const {data}=await supabase!.from("board_chat_messages").select("id,user_id,content,created_at")
          .eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);
        setMessages((data||[]) as BoardMessage[]);
      }).subscribe();
    return()=>{if(remoteRefreshTimerRef.current){window.clearTimeout(remoteRefreshTimerRef.current);remoteRefreshTimerRef.current=null;}if(boardSyncChannelRef.current===channel)boardSyncChannelRef.current=null;void supabase!.removeChannel(channel);};
  },[mode,boardId,refresh,draft,editingId]);

  useEffect(()=>{
    let active=true;
    const load=async()=>{
      if(mode!=="online"||!supabase||!boardId){setMembers([]);setProfiles({});return;}
      const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);
      if(!active)return;
      const ids=(data||[]).map(row=>row.user_id);
      setMembers(current=>current.length===ids.length&&current.every(id=>ids.includes(id))?current:ids);
      if(ids.length){
        const {data:people}=await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id",ids);
        if(active){
          const map:Record<string,Person>={};(people||[]).forEach(person=>map[person.user_id]=person as Person);
          setProfiles(current=>{
            const oldIds=Object.keys(current),newIds=Object.keys(map);
            const same=oldIds.length===newIds.length&&newIds.every(id=>{
              const a=current[id],b=map[id];
              return !!a&&a.username===b.username&&a.display_name===b.display_name&&a.avatar_url===b.avatar_url&&a.is_verified===b.is_verified;
            });
            return same?current:map;
          });
        }
      }else setProfiles(current=>Object.keys(current).length?{}:current);
    };
    void load();
    return()=>{active=false;};
  },[mode,boardId]);

  useEffect(()=>{
    if(mode!=="online"||!boardId||!userId||!supabase){setOnlineIds([]);return;}
    const channel=supabase.channel("miro-presence-"+boardId,{config:{presence:{key:userId}}});
    channel.on("presence",{event:"sync"},()=>{
      const state=channel.presenceState() as Record<string,{user_id:string}[]>;
      const next=[...new Set(Object.values(state).flat().map(person=>person.user_id))].sort();
      setOnlineIds(current=>current.length===next.length&&current.every((id,index)=>id===next[index])?current:next);
    }).subscribe(async status=>{if(status==="SUBSCRIBED")await channel.track({user_id:userId});});
    return()=>{void supabase!.removeChannel(channel);};
  },[mode,boardId,userId]);

  useEffect(()=>{
    if(mode!=="online"||!boardId||!supabase)return;
    let active=true;
    const load=async()=>{
      const {data}=await supabase!.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);
      if(!active)return;
      const next=(data||[]) as BoardMessage[];
      setMessages(current=>current.length===next.length&&current.every((message,index)=>message.id===next[index]?.id&&message.content===next[index]?.content)?current:next);
    };
    void load();
    return()=>{active=false;};
  },[mode,boardId]);

  async function createBoard(){
    if(!supabase||!userId){setNotice("Войди в аккаунт, чтобы создать общую доску.");return;}
    setBusy(true);
    const {data:id,error}=await supabase.rpc("create_shared_board",{board_name:boardName.trim()||"Новая доска"});
    if(error||!id){setNotice("Не удалось создать доску: "+(error?.message||"ошибка"));setBusy(false);return;}
    const {data,error:loadError}=await supabase.from("boards").select("id,name,owner_id").eq("id",id).single();
    if(error||loadError||!data){setNotice("Доска создана, но не удалось её открыть.");setBusy(false);return;}
    setBoards(current=>[data as Board,...current]);setBoardId(data.id);itemsRef.current=[];setItems([]);setMembers([userId]);setNotice("Общая доска создана");historyRef.current=[];setBusy(false);
  }

  async function inviteMember(){
    if(!supabase||!boardId||!isOwner||!inviteName.trim())return;
    setBusy(true);
    const {data:person,error:findError}=await supabase.from("profiles").select("user_id,username").ilike("username",inviteName.trim()).maybeSingle();
    if(findError||!person){setNotice("Пользователь не найден");setBusy(false);return;}
    const {error}=await supabase.from("board_members").insert({board_id:boardId,user_id:person.user_id,role:"member"});
    setNotice(error?"Не удалось пригласить: "+error.message:"Участник добавлен");
    setInviteName("");setBusy(false);
    const {data}=await supabase.from("board_members").select("user_id").eq("board_id",boardId);setMembers((data||[]).map(row=>row.user_id));
  }

  async function sendMessage(event:FormEvent){
    event.preventDefault();const content=messageDraft.trim();
    if(!supabase||!boardId||!userId||!content)return;
    const {error}=await supabase.from("board_chat_messages").insert({board_id:boardId,user_id:userId,content});
    if(error)setNotice("Не удалось отправить сообщение: "+error.message);
    else{setMessageDraft("");const {data}=await supabase.from("board_chat_messages").select("id,user_id,content,created_at").eq("board_id",boardId).order("created_at",{ascending:true}).limit(100);setMessages((data||[]) as BoardMessage[]);}
  }

  async function shareBoard(){
    if(!supabase||!userId||!boardId)return;
    const board=boards.find(item=>item.id===boardId);
    const url=window.location.origin+"/board?board="+boardId;
    const {error}=await supabase.from("posts").insert({user_id:userId,content:"Присоединяйся к совместной доске «"+(board?.name||"Доска")+"»: "+url});
    setNotice(error?"Не удалось поделиться: "+error.message:"Ссылка на доску опубликована в ленте");
  }

  function canvasPoint(event:PointerEvent<SVGSVGElement>){
    let map=pointerMapRef.current;
    if(!map){
      const rect=event.currentTarget.getBoundingClientRect();
      const width=2400/zoom,height=1500/zoom;
      const scale=Math.min(rect.width/width,rect.height/height);
      map={left:rect.left,top:rect.top,scale,offsetX:(rect.width-width*scale)/2,offsetY:(rect.height-height*scale)/2,originX:origin.x,originY:origin.y};
      pointerMapRef.current=map;
    }
    return {x:map.originX+(event.clientX-map.left-map.offsetX)/map.scale,y:map.originY+(event.clientY-map.top-map.offsetY)/map.scale};
  }

  function captureConnectedLinks(activeId:string){
    const groups=svgRef.current?.querySelectorAll<SVGGElement>("[data-connector-from][data-connector-to]");
    const next:{lines:SVGLineElement[];other:Item;activeIsFrom:boolean}[]=[];
    if(groups){
      for(const group of Array.from(groups)){
        const fromId=group.getAttribute("data-connector-from");
        const toId=group.getAttribute("data-connector-to");
        const activeIsFrom=fromId===activeId;
        if(!activeIsFrom&&toId!==activeId)continue;
        const otherId=activeIsFrom?toId:fromId;
        const other=itemsRef.current.find(item=>item.id===otherId);
        if(!other)continue;
        const lines=Array.from(group.querySelectorAll<SVGLineElement>("line"));
        if(lines.length)next.push({lines,other,activeIsFrom});
      }
    }
    connectedLinksRef.current=next;
  }

  function pointerDown(event:PointerEvent<SVGSVGElement>){
    pointerMapRef.current=null;
    if(tool==="hand"||(event.button===1)){
      lastTextClickRef.current=null;
      const rect=event.currentTarget.getBoundingClientRect();
      const scale=Math.min(rect.width/(2400/zoom),rect.height/(1500/zoom));
      panRef.current={clientX:event.clientX,clientY:event.clientY,x:origin.x,y:origin.y,currentX:origin.x,currentY:origin.y,scale};
      event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    const point=canvasPoint(event);
    const target=event.target as SVGElement;
    const connectEl=target.closest("[data-connect-id]") as SVGElement|null;
    const connectId=connectEl?.getAttribute("data-connect-id");
    if(tool==="select"&&connectId){
      connectionDragRef.current=connectId;
      setConnectionStart(connectId);
      setConnectionPreview(point);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const resizeEl=target.closest("[data-resize-id]") as SVGElement|null;
    const resizeId=resizeEl?.getAttribute("data-resize-id");
    if(tool==="select"&&resizeId){
      const item=itemsRef.current.find(value=>value.id===resizeId);
      if(item){historyRef.current=[...historyRef.current.slice(-39),itemsRef.current.map(value=>({...value}))];futureRef.current=[];setSelected(resizeId);captureConnectedLinks(resizeId);resizeRef.current={id:resizeId,item,startX:point.x,startY:point.y,w:item.w,h:item.h,currentW:item.w,currentH:item.h};event.currentTarget.setPointerCapture(event.pointerId);}
      return;
    }
    const itemEl=target.closest("[data-item]") as SVGElement|null;
    const itemId=itemEl?.getAttribute("data-item");
    if(tool==="select"&&itemId){
      const textItem=itemsRef.current.find(value=>value.id===itemId);
      if(textItem&&["note","text","frame","checklist"].includes(textItem.kind)){
        const now=Date.now();
        const previousClick=lastTextClickRef.current;
        if(previousClick?.id===itemId&&now-previousClick.at<=700){
          lastTextClickRef.current=null;
          event.preventDefault();
          event.stopPropagation();
          setSelected(textItem.id);
          setEditingId(textItem.id);
          setEditingText(textItem.text||"");
          return;
        }
        lastTextClickRef.current={id:itemId,at:now};
      }else{
        lastTextClickRef.current=null;
      }
    }else{
      lastTextClickRef.current=null;
    }
    if(tool==="connector"&&itemId){
      const targetItem=itemsRef.current.find(value=>value.id===itemId);
      if(targetItem&&["note","text","rect","ellipse","diamond","checklist","image","frame"].includes(targetItem.kind)){
        if(!connectionStart){setConnectionStart(itemId);setSelected(itemId);setNotice("Выбери второй объект для стрелки");}
        else if(connectionStart!==itemId){
          const connector:Item={id:crypto.randomUUID(),kind:"connector",x:0,y:0,w:0,h:0,color:"#68717c",fromId:connectionStart,toId:itemId};
          void commit([...itemsRef.current,connector]);setSelected(connector.id);setConnectionStart(null);
        }
      }
      return;
    }
    if(tool==="erase"&&itemId){
      const next=itemsRef.current.filter(value=>value.id!==itemId&&value.fromId!==itemId&&value.toId!==itemId);
      void commit(next);
      if(mode==="online"&&supabase&&boardId)void supabase.from("board_items").delete().eq("id",itemId).eq("board_id",boardId);
      return;
    }
    if(tool==="select"&&itemId){
      const item=itemsRef.current.find(value=>value.id===itemId);
      if(item){
        if(event.shiftKey){setSelected(itemId);return;}
        historyRef.current=[...historyRef.current.slice(-39),itemsRef.current.map(value=>({...value}))];futureRef.current=[];
        setSelected(itemId);
        captureConnectedLinks(itemId);
        const activeGroup=svgRef.current?.querySelector<SVGGElement>('[data-item="'+itemId+'"]');
        if(activeGroup)activeGroup.style.willChange="transform";
        event.currentTarget.classList.add("is-dragging");
        dragRef.current={id:itemId,item,startX:point.x,startY:point.y,originX:item.x,originY:item.y,currentX:item.x,currentY:item.y};
        changedRef.current=false;event.currentTarget.setPointerCapture(event.pointerId);
      }
      return;
    }
    if(tool==="pen"){
      const newItem:Item={id:crypto.randomUUID(),kind:"stroke",x:point.x,y:point.y,w:0,h:0,color,points:[{x:0,y:0}]};
      setDraft(newItem);event.currentTarget.setPointerCapture(event.pointerId);return;
    }
    if(tool==="select"){setSelected(null);return;}
    if(["sticky","text","rectangle","ellipse","diamond","checklist","frame"].includes(tool)){
      const kind:ItemKind=tool==="sticky"?"note":tool==="rectangle"?"rect":tool==="ellipse"?"ellipse":tool==="diamond"?"diamond":tool==="checklist"?"checklist":tool==="frame"?"frame":"text";
      const width=kind==="text"?360:kind==="frame"?640:kind==="checklist"?320:kind==="diamond"?220:260;
      const height=kind==="text"?110:kind==="frame"?420:kind==="note"?210:kind==="checklist"?230:kind==="diamond"?180:180;
      const item:Item={id:crypto.randomUUID(),kind,x:point.x,y:point.y,w:width,h:height,color,text:kind==="note"?"Добавь идею…":kind==="text"?"Нажми дважды, чтобы написать":kind==="frame"?"Новая область":kind==="checklist"?"☐ Первая задача\n☐ Вторая задача\n☐ Третья задача":""};
      const next=[...itemsRef.current,item];setSelected(item.id);void commit(next);
      if(kind==="text"||kind==="note"||kind==="frame"||kind==="checklist"){setEditingId(item.id);setEditingText(item.text||"");}
      setTool("select");
    }
  }

  function connectorTextBounds(item:Item){
    const group=svgRef.current?.querySelector<SVGGElement>('[data-item="'+item.id+'"]');
    const content=group?.querySelector<HTMLElement>(".miro-note-content,.miro-text-content,.miro-frame-title");
    const svg=svgRef.current;
    if(!content||!svg)return null;
    const range=document.createRange();range.selectNodeContents(content);
    const rect=range.getBoundingClientRect(),matrix=svg.getScreenCTM();
    if(!rect.width||!rect.height||!matrix)return null;
    const inverse=matrix.inverse();
    const point=svg.createSVGPoint();
    point.x=rect.left;point.y=rect.top;const a=point.matrixTransform(inverse);
    point.x=rect.right;point.y=rect.bottom;const b=point.matrixTransform(inverse);
    const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);
    return w>1&&h>1?{x,y,w,h}:null;
  }

  function connectorBounds(item:Item){
    if(["note","text","checklist","frame"].includes(item.kind))return connectorTextBounds(item)||{x:item.x,y:item.y,w:item.w,h:item.h};
    return {x:item.x,y:item.y,w:item.w,h:item.h};
  }

  function updateConnectorGeometry(active:Item){
    for(const link of connectedLinksRef.current){
      const from=link.activeIsFrom?active:link.other;
      const to=link.activeIsFrom?link.other:active;
      const vx=to.x+to.w/2-(from.x+from.w/2);
      const vy=to.y+to.h/2-(from.y+from.h/2);
      const length=Math.hypot(vx,vy)||1,ux=vx/length,uy=vy/length;
      const start=connectorBoundary(from,ux,uy,4,connectorBounds(from));
      const end=connectorBoundary(to,-ux,-uy,4,connectorBounds(to));
      for(const line of link.lines){
        line.setAttribute("x1",String(start.x));
        line.setAttribute("y1",String(start.y));
        line.setAttribute("x2",String(end.x));
        line.setAttribute("y2",String(end.y));
      }
    }
  }

  function pointerMove(event:PointerEvent<SVGSVGElement>){
    if(panRef.current){
      const pan=panRef.current;
      pan.currentX=pan.x-(event.clientX-pan.clientX)/pan.scale;
      pan.currentY=pan.y-(event.clientY-pan.clientY)/pan.scale;
      svgRef.current?.setAttribute("viewBox",pan.currentX+" "+pan.currentY+" "+2400/zoom+" "+1500/zoom);
      return;
    }
    const point=canvasPoint(event);
    if(connectionDragRef.current){const line=connectionPreviewLineRef.current;if(line){line.setAttribute("x2",String(point.x));line.setAttribute("y2",String(point.y));}return;}
    if(draft)setDraft(current=>current?{...current,points:[...(current.points||[]),{x:point.x-current.x,y:point.y-current.y}]}:current);
    if(dragRef.current){
      const drag=dragRef.current;
      drag.currentX=drag.originX+(point.x-drag.startX);
      drag.currentY=drag.originY+(point.y-drag.startY);
      const group=svgRef.current?.querySelector<SVGGElement>('[data-item="'+drag.id+'"]');
      group?.setAttribute("transform","translate("+(drag.currentX-drag.originX)+" "+(drag.currentY-drag.originY)+")");
      updateConnectorGeometry({...drag.item,x:drag.currentX,y:drag.currentY});
      changedRef.current=true;
    }
    if(resizeRef.current){
      const resize=resizeRef.current;
      resize.currentW=Math.max(70,resize.w+(point.x-resize.startX));
      resize.currentH=Math.max(55,resize.h+(point.y-resize.startY));
      const item=itemsRef.current.find(value=>value.id===resize.id);
      const group=svgRef.current?.querySelector<SVGGElement>('[data-item="'+resize.id+'"]');
      if(item&&group){
        const sx=resize.currentW/resize.w,sy=resize.currentH/resize.h;
        group.setAttribute("transform","translate("+item.x+" "+item.y+") scale("+sx+" "+sy+") translate("+(-item.x)+" "+(-item.y)+")");
      }
      updateConnectorGeometry({...resize.item,w:resize.currentW,h:resize.currentH});
      changedRef.current=true;
    }
  }

    async function pointerUp(event:PointerEvent<SVGSVGElement>){
    pointerMapRef.current=null;
    event.currentTarget.classList.remove("is-dragging");
    if(panRef.current){
      const pan=panRef.current;panRef.current=null;
      setOrigin({x:pan.currentX,y:pan.currentY});
      connectedLinksRef.current=[];
      return;
    }
    if(connectionDragRef.current){
      const fromId=connectionDragRef.current;
      connectionDragRef.current=null;
      const hit=document.elementFromPoint(event.clientX,event.clientY) as SVGElement|null;
      const toId=hit?.closest("[data-item]")?.getAttribute("data-item");
      if(toId&&toId!==fromId){
        const connector:Item={id:crypto.randomUUID(),kind:"connector",x:0,y:0,w:0,h:0,color:"#65758b",fromId,toId};
        await commit([...itemsRef.current,connector]);setSelected(connector.id);
      }
      setConnectionStart(null);setConnectionPreview(null);connectedLinksRef.current=[];return;
    }
    if(draft){
      const next=[...itemsRef.current,draft];itemsRef.current=next;setItems(next);setDraft(null);
      historyRef.current=[...historyRef.current.slice(-39),itemsRef.current.filter(item=>item.id!==draft.id)];futureRef.current=[];
      await persist(next);
    }
    if(dragRef.current||resizeRef.current){
      const drag=dragRef.current;
      const resize=resizeRef.current;
      dragRef.current=null;resizeRef.current=null;
      if(changedRef.current){
        changedRef.current=false;
        let next=itemsRef.current;
        if(drag){
          next=next.map(item=>item.id===drag.id?{...item,x:drag.currentX,y:drag.currentY}:item);
          const movedGroup=svgRef.current?.querySelector<SVGGElement>('[data-item="'+drag.id+'"]');
          movedGroup?.removeAttribute("transform");
          if(movedGroup)movedGroup.style.willChange="";
        }
        if(resize){
          next=next.map(item=>item.id===resize.id?{...item,w:resize.currentW,h:resize.currentH}:item);
          svgRef.current?.querySelector<SVGGElement>('[data-item="'+resize.id+'"]')?.removeAttribute("transform");
        }
        itemsRef.current=next;
        setItems(next);
        if(mode==="online"&&supabase&&boardId){
          const changedItem=next.find(item=>item.id===(drag?.id||resize?.id));
          if(changedItem){
            const {imageUrl,imageData,...stored}=changedItem;
            setSaving(true);
            const {error}=await supabase.from("board_items").upsert({id:changedItem.id,board_id:boardId,data:stored,updated_at:new Date().toISOString()},{onConflict:"id"});
            setSaving(false);
            if(error)setNotice("Ошибка сохранения объекта: "+error.message);
            else setNotice("Сохранено в общей доске");
          }
        }else{
          await persist(next);
        }
      }
      connectedLinksRef.current=[];
      if(remoteRefreshPendingRef.current){
        remoteRefreshPendingRef.current=false;
        if(mode==="online")void refresh();
      }
    }
  }

  async function saveText(){
    if(!editingId)return;
    const id=editingId;
    const next=itemsRef.current.map(item=>item.id===id?{...item,text:editingText}:item);
    setEditingId(null);setEditingText("");
    await commit(next);
  }

  async function addImage(file?:File){
    if(!file)return;
    if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){setNotice("Поддерживаются JPG, PNG, WebP и GIF");return;}
    const max=mode==="offline"?3:8;
    if(file.size>max*1024*1024){setNotice("Файл слишком большой. Лимит "+max+" МБ.");return;}
    setImageBusy(true);
    try{
      const item:Item={id:crypto.randomUUID(),kind:"image",x:origin.x+240,y:origin.y+170,w:440,h:320,color:"#fff"};
      if(mode==="offline"){
        const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Не удалось прочитать файл"));reader.readAsDataURL(file);});
        item.imageData=data;item.imageUrl=data;
      }else{
        if(!supabase||!boardId||!userId)throw new Error("Войди и выбери общую доску");
        const path=boardId+"/"+userId+"/"+item.id+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        setNotice("Загружаем изображение в общую доску…");
        const {error:uploadError}=await supabase.storage.from("board-images").upload(path,file,{contentType:file.type,cacheControl:"3600",upsert:false});
        if(uploadError)throw uploadError;
        item.imagePath=path;
        const {data:signed,error:signedError}=await supabase.storage.from("board-images").createSignedUrl(path,3600);
        if(signedError){
          await supabase.storage.from("board-images").remove([path]);
          throw signedError;
        }
        if(!signed?.signedUrl)throw new Error("Не удалось получить ссылку на загруженное изображение");
        item.imageUrl=signed.signedUrl;
      }
      await commit([...itemsRef.current,item]);setSelected(item.id);
    }catch(error){setNotice("Не удалось добавить изображение: "+(error instanceof Error?error.message:"ошибка"));}
    finally{setImageBusy(false);}
  }

  async function removeSelected(){
    if(!selected)return;
    const id=selected;
    const next=itemsRef.current.filter(item=>item.id!==id&&item.fromId!==id&&item.toId!==id);
    await commit(next);
    setSelected(null);
  }

  async function undo(){
    const previous=historyRef.current.pop();if(!previous)return;
    const removed=itemsRef.current.filter(item=>!previous.some(candidate=>candidate.id===item.id)).map(item=>item.id);
    futureRef.current=[...futureRef.current,itemsRef.current.map(item=>({...item}))];
    itemsRef.current=previous;setItems(previous);setSelected(null);await persist(previous,removed);setNotice("Действие отменено");
  }
  async function redo(){
    const next=futureRef.current.pop();if(!next)return;
    const removed=itemsRef.current.filter(item=>!next.some(candidate=>candidate.id===item.id)).map(item=>item.id);
    historyRef.current=[...historyRef.current,itemsRef.current.map(item=>({...item}))];
    itemsRef.current=next;setItems(next);await persist(next,removed);setNotice("Действие повторено");
  }
  async function duplicateSelected(){
    if(!selectedItem)return;
    const copy:Item={...selectedItem,id:crypto.randomUUID(),x:selectedItem.x+32,y:selectedItem.y+32,points:selectedItem.points?.map(point=>({...point}))};
    await commit([...itemsRef.current,copy]);setSelected(copy.id);
  }

  useEffect(()=>{
    function onKey(event:KeyboardEvent){
      const target=event.target as HTMLElement|null;
      if(target&&(target.tagName==="INPUT"||target.tagName==="TEXTAREA"||target.isContentEditable))return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"){event.preventDefault();if(event.shiftKey)void redo();else void undo();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="y"){event.preventDefault();void redo();return;}
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="d"){event.preventDefault();void duplicateSelected();return;}
      if((event.key==="Delete"||event.key==="Backspace")&&selected) {event.preventDefault();void removeSelected();return;}
      const match=TOOL_LIST.find(item=>item.hint.toLowerCase()===event.key.toLowerCase());
      if(match&&!event.ctrlKey&&!event.metaKey){setTool(match.id);setConnectionStart(null);}
      if(event.key==="Escape"){setSelected(null);setEditingId(null);setConnectionStart(null);setTool("select");}
    }
    window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);
  });

  const fitView=()=>{
    if(!items.length){setOrigin({x:0,y:0});setZoom(.85);return;}
    const xs=items.flatMap(item=>[item.x,item.x+Math.max(item.w,40)]);
    const ys=items.flatMap(item=>[item.y,item.y+Math.max(item.h,40)]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const nextZoom=Math.max(.25,Math.min(1.8,Math.min(2100/(maxX-minX+260),1280/(maxY-minY+220))));
    setZoom(nextZoom);
    setOrigin({x:(minX+maxX)/2-1200/nextZoom,y:(minY+maxY)/2-750/nextZoom});
  };
  const exportInvestigation=(format:"json"|"md")=>{
    const title=mode==="online"?(boards.find(board=>board.id===boardId)?.name||"Расследование"):"Личное расследование";
    const stamp=new Date().toISOString();
    const payload={format:"thedouble-investigation",version:1,title,exportedAt:stamp,items:itemsRef.current};
    const materialItems=itemsRef.current.filter(item=>item.kind!=="connector"&&item.kind!=="line");
    const connections=itemsRef.current.filter(item=>item.kind==="connector"||item.kind==="line");
    const report=format==="md"?(()=>{
      const lines:string[]=["# "+title,"","> Отчёт расследования · THE DOUBLE","","| Параметр | Значение |","| --- | --- |","| Сформирован | "+new Date(stamp).toLocaleString("ru-RU")+" |","| Материалов | "+materialItems.length+" |","| Связей | "+connections.length+" |","","## Материалы",""];
      if(!materialItems.length)lines.push("_Материалы не добавлены._","");
      materialItems.forEach((item,index)=>{
        const heading=(item.text||"Без названия").replace(/\s+/g," ").slice(0,120);
        lines.push("### "+(index+1)+". "+escapeMarkdown(heading),"");
        lines.push("- **Тип:** "+item.kind,"- **Координаты:** "+Math.round(item.x)+", "+Math.round(item.y),"- **Размер:** "+Math.round(item.w)+" × "+Math.round(item.h)+" px");
        if(item.color)lines.push("- **Цвет:** "+item.color);
        if(item.kind==="image")lines.push("- **Вложение:** изображение"+(item.imagePath?" (файл хранится на доске)":" (сам файл в Markdown не встраивается)"));
        if(item.kind==="stroke")lines.push("- **Рисунок:** "+(item.points?.length||0)+" точек");
        if(item.text?.trim())lines.push("","**Содержание:**","","~~~text",item.text.replace(/~~~/g,"~ ~ ~"),"~~~");
        lines.push("");
      });
      lines.push("## Граф связей","");
      if(!connections.length)lines.push("_Связи не заданы._","");
      connections.forEach((connection,index)=>{
        const from=itemsRef.current.find(x=>x.id===connection.fromId),to=itemsRef.current.find(x=>x.id===connection.toId);
        const a=(from?.text||from?.kind||"Неизвестный объект").replace(/\s+/g," ").trim();
        const b=(to?.text||to?.kind||"Неизвестный объект").replace(/\s+/g," ").trim();
        lines.push((index+1)+". **"+escapeMarkdown(a)+"** → **"+escapeMarkdown(b)+"**");
      });
      lines.push("","---","_Конец отчёта._");return lines.join("\n");
    })():"";
    const content=format==="json"?JSON.stringify(payload,null,2):report;
    const blob=new Blob([content],{type:format==="json"?"application/json":"text/markdown;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`thedouble-investigation-${Date.now()}.${format}`;a.click();URL.revokeObjectURL(url);
    setNotice(format==="json"?"Расследование экспортировано в JSON":"Отчёт Markdown создан");
  };
  const importInvestigation=async(file?:File)=>{
    if(!file)return;
    try{
      if(file.size>5*1024*1024)throw new Error("Файл больше 5 МБ");
      const parsed=JSON.parse(await file.text());
      const source=Array.isArray(parsed)?parsed:parsed?.items;
      if(!Array.isArray(source)||source.length>5000)throw new Error("Неподдерживаемый формат или слишком много объектов");
      const valid=source.filter((item:any)=>item&&typeof item.id==="string"&&["stroke","note","text","rect","ellipse","diamond","checklist","line","connector","image","frame"].includes(item.kind)&&[item.x,item.y,item.w,item.h].every((n:any)=>typeof n==="number"&&Number.isFinite(n))&&typeof item.color==="string").map((item:any)=>({...item,id:crypto.randomUUID(),imageUrl:undefined} as Item));
      if(!valid.length)throw new Error("В файле нет поддерживаемых объектов доски");
      if(!window.confirm(`Импортировать ${valid.length} объектов? Они будут добавлены к текущему содержимому, ничего не удаляя.`))return;
      await commit([...itemsRef.current,...valid]);setNotice(`Импортировано объектов: ${valid.length}`);
    }catch(error){setNotice("Не удалось импортировать: "+(error instanceof Error?error.message:"ошибка файла"));}
  };

  const clearBoard=async()=>{
    if(!itemsRef.current.length)return;
    if(mode==="online"&&!isOwner){setNotice("Очистить общую доску может только владелец");return;}
    if(!window.confirm("Очистить всю "+(mode==="online"?"общую":"личную")+" доску? Это действие удалит все объекты и связи."))return;
    const previous=itemsRef.current.map(item=>({...item}));
    historyRef.current=[...historyRef.current.slice(-39),previous];futureRef.current=[];
    if(mode==="offline"){
      try{window.localStorage.setItem(LOCAL_KEY,"[]");}
      catch{setNotice("Не удалось очистить личную доску");return;}
    }else{
      if(!supabase||!boardId){setNotice("Общая доска не выбрана");return;}
      setSaving(true);
      const {error}=await supabase.rpc("clear_board_items",{p_board_id:boardId});
      setSaving(false);
      if(error){setNotice("Не удалось очистить общую доску: "+error.message);return;}
      await boardSyncChannelRef.current?.send({type:"broadcast",event:"clear",payload:{}});
    }
    itemsRef.current=[];setItems([]);setSelected(null);setEditingId(null);setDraft(null);
    setNotice(mode==="online"?"Общая доска очищена":"Личная доска очищена");
  };

  const shareLink=async()=>{
    if(!boardId)return;
    const link=window.location.origin+"/board?mode=shared&board="+encodeURIComponent(boardId);
    try{await navigator.clipboard.writeText(link);setNotice("Ссылка на доску скопирована");}
    catch{setNotice(link);}
  };

  if(boardAccess!=="allowed"){
    return (
      <main className="tool-page board-development-page">
        <section className="tool-content">
          <div className="tool-eyebrow">THE DOUBLE / WORKSPACE</div>
          <h1>Общая доска</h1>
          <p className="tool-intro">{boardAccess==="checking"?"Проверяем доступ…":"Войди в аккаунт, чтобы открыть личную доску или создать совместное расследование."}</p>
          <a className="tool-secondary" href="/feed">← Вернуться в ленту</a>
        </section>
      </main>
    );
  }

  return (
    <main className="miro-app">
      <header className="miro-topbar">
        <a href="/tools" className="miro-brand"><DoubleLogo style={{height:30,color:"var(--chrome)"}}/></a>
        <div className="miro-doc-title">
          <span className="miro-doc-kicker">THE DOUBLE / WORKSPACE</span>
          <strong>{mode==="online"?(boards.find(board=>board.id===boardId)?.name||"Совместная доска"):"Личная доска"}</strong>
        </div>
        <div className="miro-top-actions">
          <div className="miro-mode-switch">
            <button className={mode==="offline"?"active":""} onClick={()=>setMode("offline")}>Личная</button>
            <button className={mode==="online"?"active":""} onClick={()=>setMode("online")}>Общая</button>
          </div>
          {mode==="online"&&boardId&&<div className="miro-avatars" title="Участники онлайн">{(onlineIds.length?onlineIds:members).slice(0,5).map(id=><span key={id} className="miro-avatar">{profiles[id]?.avatar_url?<img src={profiles[id].avatar_url} alt=""/>:(profiles[id]?.display_name||"?").slice(0,1).toUpperCase()}</span>)}{members.length>5&&<span className="miro-avatar miro-avatar-more">+{members.length-5}</span>}</div>}
          <button className="miro-share-button" onClick={mode==="online"?shareLink:()=>setMode("online")}>{mode==="online"?"Поделиться ↗":"Совместная доска ↗"}</button>
        </div>
      </header>
      {mode==="online"&&<div className="miro-board-picker">
        <input value={boardName} onChange={event=>setBoardName(event.target.value)} placeholder="Название новой доски"/>
        <button onClick={createBoard} disabled={busy||!userId}>＋ Создать</button>
        {boards.length>0&&<select value={boardId||""} onChange={event=>setBoardId(event.target.value)}>{boards.map(board=><option value={board.id} key={board.id}>{board.name}{board.owner_id===userId?" · моя":""}</option>)}</select>}
        {boardId&&isOwner&&<><input value={inviteName} onChange={event=>setInviteName(event.target.value)} placeholder="username участника"/><button onClick={inviteMember} disabled={busy||!inviteName.trim()}>Пригласить</button></>}
        {boardId&&<span className="miro-member-label">{onlineIds.length} онлайн · {members.length} участников</span>}
      </div>}
      <div className="miro-workspace">
        <aside className="miro-left-rail" aria-label="Инструменты доски">
          <div className="miro-tool-stack">
            {TOOL_LIST.map(item=><button key={item.id} className={"miro-tool "+(tool===item.id?"active":"")} onClick={()=>{setTool(item.id);setConnectionStart(null);}} title={item.label+" · "+item.hint} aria-label={item.label}>
              <span className="miro-tool-icon"><BoardToolIcon id={item.id}/></span><small>{item.label}</small>
            </button>)}
          </div>
          <div className="miro-rail-bottom">
            <label className="miro-tool miro-upload-tool" title="Добавить изображение">
              <span>▧</span><small>Фото</small>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={imageBusy} onChange={event=>{void addImage(event.target.files?.[0]);event.currentTarget.value="";}}/>
            </label>
            <button className={"miro-tool "+(showNotes?"active":"")} onClick={()=>{setShowNotes(value=>!value);setShowChat(false);setShowInspector(false);}} title="Заметки"><span>▤</span><small>Заметки</small></button>
            <button className="miro-tool" onClick={()=>setShowChat(value=>!value)} title="Чат доски"><span>☷</span><small>Чат</small></button>
            <button className="miro-tool" onClick={()=>setShowInspector(value=>!value)} title="Настройки объекта"><span>⚙</span><small>Свойства</small></button>
          </div>
        </aside>
        <section className="miro-canvas-column">
          <div className="miro-canvas-toolbar">
            <div className="miro-toolbar-group">
              <button onClick={()=>void undo()} disabled={!historyRef.current.length} title="Отменить · Ctrl+Z">↶</button>
              <button onClick={()=>void redo()} disabled={!futureRef.current.length} title="Повторить · Ctrl+Shift+Z">↷</button>
              <span className="miro-toolbar-divider"/>
              <button onClick={duplicateSelected} disabled={!selectedItem} title="Дублировать · Ctrl+D">▣</button>
              <button onClick={removeSelected} disabled={!selectedItem} title="Удалить · Delete">⌫</button>
              <button className="miro-clear-board" onClick={()=>void clearBoard()} disabled={!items.length||(mode==="online"&&!isOwner)} title={mode==="online"&&!isOwner?"Очистить может только владелец":"Очистить все объекты и связи"}>Очистить всё</button>
            </div>
            <div className="miro-toolbar-group">
              <button onClick={()=>exportInvestigation("json")} title="Экспортировать расследование">Экспорт JSON</button>
              <button onClick={()=>exportInvestigation("md")} title="Сформировать отчёт">Отчёт</button>
              <label className="miro-import-button" title="Импортировать ранее сохранённое расследование">Импорт<input type="file" accept="application/json,.json" onChange={event=>{void importInvestigation(event.target.files?.[0]);event.currentTarget.value="";}}/></label>
            </div>
            <div className="miro-toolbar-group miro-zoom-controls">
              <button onClick={()=>setZoom(value=>Math.max(.25,Math.round((value-.1)*100)/100))}>−</button>
              <span>{Math.round(zoom*100)}%</span>
              <button onClick={()=>setZoom(value=>Math.min(2.25,Math.round((value+.1)*100)/100))}>＋</button>
              <button onClick={fitView} title="Показать всю доску">Подогнать</button>
              <button className={gridVisible?"active":""} onClick={()=>setGridVisible(value=>!value)} title="Сетка">▦</button>
            </div>
            <div className="miro-toolbar-status">{saving?"Сохранение…":notice}</div>
          </div>
          <div className="miro-canvas-stage" onContextMenu={event=>event.preventDefault()}>
            {loading?<div className="miro-loading">Открываем рабочее пространство…</div>:mode==="online"&&!boardId?<div className="miro-empty"><span>▧</span><strong>Создай общую доску</strong><p>Она появится здесь, и ты сможешь пригласить коллег.</p></div>:<svg ref={svgRef} className={"miro-canvas "+(tool==="hand"?"is-hand":"")} viewBox={origin.x+" "+origin.y+" "+2400/zoom+" "+1500/zoom} preserveAspectRatio="xMidYMid meet" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={event=>{connectionDragRef.current=null;setConnectionPreview(null);setConnectionStart(null);void pointerUp(event);}}>
              <defs>
                <pattern id="miro-grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="1.1" fill="#aab2ba"/></pattern>
                <marker id="miro-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0,0 L7,3.5 L0,7 z" fill="#65717f"/></marker>
                <filter id="miro-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="7" floodColor="#344054" floodOpacity=".12"/></filter>
              </defs>
              <rect x="-1000000" y="-1000000" width="2000000" height="2000000" fill="#f6f7f9"/>
              {gridVisible&&<rect x="-1000000" y="-1000000" width="2000000" height="2000000" fill="url(#miro-grid)"/>}
              {items.filter(item=>item.kind==="connector"||item.kind==="line").map(item=>{
                const from=items.find(value=>value.id===item.fromId),to=items.find(value=>value.id===item.toId);
                if(!from||!to)return null;
                const dx=to.x+to.w/2-(from.x+from.w/2),dy=to.y+to.h/2-(from.y+from.h/2);
                const length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length;
                const start=connectorBoundary(from,ux,uy,4,connectorBounds(from)),end=connectorBoundary(to,-ux,-uy,4,connectorBounds(to));
                return <g key={item.id} data-item={item.id} data-connector-from={item.fromId} data-connector-to={item.toId}><line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={item.color||"#687481"} strokeWidth="2.4" markerEnd="url(#miro-arrow)"/><line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="transparent" strokeWidth="16"/></g>;
              })}
              {items.filter(item=>item.kind!=="connector"&&item.kind!=="line").map(item=><g key={item.id} data-item={item.id} className={selected===item.id?"miro-object-selected":""} filter={item.kind==="note"||item.kind==="image"?"url(#miro-shadow)":undefined}>
                {item.kind==="stroke"&&<polyline points={(item.points||[]).map(point=>(item.x+point.x)+","+(item.y+point.y)).join(" ")} fill="none" stroke={item.color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" data-item={item.id}/>}
                {item.kind==="note"&&<g><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="4" fill={item.color}/><foreignObject x={item.x+18} y={item.y+14} width={item.w-36} height={item.h-28}>{editingId===item.id?<textarea className="miro-inline-editor" autoFocus value={editingText} onChange={event=>setEditingText(event.target.value)} onBlur={saveText} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();void saveText();}}}/>:<div className="miro-note-content">{item.text}</div>}</foreignObject></g>}
                {item.kind==="text"&&<g><rect x={item.x-8} y={item.y-8} width={item.w+16} height={item.h+16} rx="3" fill="transparent" stroke={selected===item.id?"#3b82f6":"transparent"} strokeWidth="2"/><foreignObject x={item.x} y={item.y} width={item.w} height={item.h}>{editingId===item.id?<textarea className="miro-inline-editor miro-text-editor" autoFocus value={editingText} onChange={event=>setEditingText(event.target.value)} onBlur={saveText} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();void saveText();}}}/>:<div className="miro-text-content">{item.text}</div>}</foreignObject></g>}
                {item.kind==="rect"&&<rect x={item.x} y={item.y} width={item.w} height={item.h} rx="5" fill={item.color+"26"} stroke={item.color} strokeWidth="5"/>}
                {item.kind==="ellipse"&&<ellipse cx={item.x+item.w/2} cy={item.y+item.h/2} rx={item.w/2} ry={item.h/2} fill={item.color+"20"} stroke={item.color} strokeWidth="5"/>}
                {item.kind==="diamond"&&<polygon points={`${item.x+item.w/2},${item.y} ${item.x+item.w},${item.y+item.h/2} ${item.x+item.w/2},${item.y+item.h} ${item.x},${item.y+item.h/2}`} fill={item.color+"25"} stroke={item.color} strokeWidth="5"/>}
                {item.kind==="checklist"&&<g><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="7" fill="#fff" stroke="#d7dfe8" strokeWidth="2"/><rect x={item.x} y={item.y} width={item.w} height="42" rx="7" fill="#edf2f7"/><text x={item.x+14} y={item.y+27} fill="#465466" fontSize="16" fontWeight="700">Список задач</text><foreignObject x={item.x+14} y={item.y+50} width={item.w-28} height={item.h-60}>{editingId===item.id?<textarea className="miro-inline-editor" autoFocus value={editingText} onChange={event=>setEditingText(event.target.value)} onBlur={saveText} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Enter"&&(event.ctrlKey||event.metaKey)){event.preventDefault();void saveText();}}}/>:<div className="miro-note-content">{item.text}</div>}</foreignObject></g>}
                {item.kind==="frame"&&<g><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="8" fill="#fff" fillOpacity=".23" stroke="#82909d" strokeWidth="3" strokeDasharray="12 8"/><rect x={item.x} y={item.y} width={item.w} height="48" rx="8" fill="#e8edf2"/><foreignObject x={item.x+16} y={item.y+7} width={item.w-32} height="36">{editingId===item.id?<input className="miro-frame-editor" autoFocus value={editingText} onChange={event=>setEditingText(event.target.value)} onBlur={saveText} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();void saveText();}}}/>:<div className="miro-frame-title">{item.text||"Область"}</div>}</foreignObject></g>}
                {item.kind==="image"&&<g><rect x={item.x} y={item.y} width={item.w} height={item.h} rx="4" fill="#fff" stroke="#d1d8df" strokeWidth="2"/>{item.imageUrl&&<image href={item.imageUrl} x={item.x+4} y={item.y+4} width={item.w-8} height={item.h-8} preserveAspectRatio="xMidYMid meet" pointerEvents="none"/>}</g>}
                {selected===item.id&&<g><rect x={item.x-4} y={item.y-4} width={item.w+8} height={item.h+8} rx="5" fill="none" stroke="#2775e8" strokeWidth="2" strokeDasharray="7 4"/><rect data-resize-id={item.id} x={item.x+item.w-9} y={item.y+item.h-9} width="18" height="18" rx="4" fill="#2775e8" stroke="#fff" strokeWidth="2" style={{cursor:"nwse-resize"}}/>{[[item.x+item.w/2,item.y-5],[item.x+item.w+5,item.y+item.h/2],[item.x+item.w/2,item.y+item.h+5],[item.x-5,item.y+item.h/2]].map(([cx,cy],index)=><circle key={index} data-connect-id={item.id} cx={cx} cy={cy} r="7" fill="#fff" stroke="#2775e8" strokeWidth="3" style={{cursor:"crosshair"}}/> )}</g>}
              </g>)}
              {connectionStart&&connectionPreview&&(()=>{const from=items.find(value=>value.id===connectionStart);return from?<line ref={connectionPreviewLineRef} x1={from.x+from.w/2} y1={from.y+from.h/2} x2={connectionPreview.x} y2={connectionPreview.y} stroke="#2775e8" strokeWidth="3" strokeDasharray="8 6" pointerEvents="none"/>:null})()}
              {draft&&<polyline points={(draft.points||[]).map(point=>(draft.x+point.x)+","+(draft.y+point.y)).join(" ")} fill="none" stroke={draft.color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>}
            </svg>}
            {connectionStart&&<div className="miro-hint-banner">Выбери второй объект, чтобы соединить их стрелкой <button onClick={()=>setConnectionStart(null)}>Отмена</button></div>}
            <div className="miro-canvas-tip">Двойной щелчок — редактировать текст · Потяни за синюю точку объекта, чтобы соединить · Ctrl+D — дублировать</div>
          </div>
        </section>
        {(showInspector||showChat||showNotes)&&<aside className={"miro-right-panel"+(showNotes?" miro-right-panel-notes":"")}>
          {showNotes&&<section className="board-notes-panel">
            <div className="miro-panel-heading"><strong>Заметки</strong><button onClick={()=>setShowNotes(false)}>×</button></div>
            <p className="board-notes-intro">Личные записи · Markdown · фото · экспорт</p>
            <input className="board-notes-search" value={notesSearch} onChange={event=>setNotesSearch(event.target.value)} placeholder="Найти заметку…"/>
            <div className="board-note-editor"><input value={noteTitle} onChange={event=>setNoteTitle(event.target.value)} placeholder="Заголовок заметки"/>
              <div className="board-note-editor-tabs"><button className={!notesPreview?"active":""} onClick={()=>setNotesPreview(false)}>Редактор</button><button className={notesPreview?"active":""} onClick={()=>setNotesPreview(true)}>Предпросмотр</button></div>
              {notesPreview?<MarkdownPreview source={noteContent}/>:<textarea value={noteContent} onChange={event=>setNoteContent(event.target.value)} placeholder={"# Заголовок\n\n**Важное** выделяй жирным.\n\n- [ ] Задача\n- [x] Готово\n\n> Цитата\n\n```js\nconst idea = true;\n```"} maxLength={100000}/>}
              <div className="board-note-actions"><button type="button" className="board-note-template" onClick={()=>setNoteContent(value=>value+"\n\n## Контекст\n\n## Факты\n- \n\n## Гипотезы\n- [ ] \n\n## Следующие шаги\n- [ ] \n")}>Шаблон</button><label className="board-note-photo">＋ Фото<input type="file" accept="image/*" onChange={event=>{addPhotoToNote(event.target.files?.[0]);event.currentTarget.value="";}}/></label><button onClick={()=>void saveBoardNote()} disabled={busy||(!noteTitle.trim()&&!noteContent.trim())}>{busy?"Сохраняем…":editingNoteId?"Сохранить":"Добавить заметку"}</button></div>
              {editingNoteId&&<button className="board-note-cancel" onClick={()=>{setEditingNoteId(null);setNoteTitle("");setNoteContent("");}}>Отменить редактирование</button>}
            </div>
            <div className="board-notes-list-head"><strong>Мои заметки</strong><button onClick={exportAllBoardNotes} disabled={!boardNotes.length}>Экспорт всех ↧</button></div>
            <div className="board-notes-list">{boardNotes.filter(note=>(note.title+" "+note.content).toLocaleLowerCase().includes(notesSearch.toLocaleLowerCase())).map(note=><article className="board-note-card" key={note.id}><div><strong>{note.title||"Без названия"}</strong><time>{new Date(note.updated_at).toLocaleDateString("ru-RU")}</time></div><p>{note.content.replace(/!\[[^\]]*\]\(data:image\/[^)]+\)/g,"[фото]").slice(0,180)}</p><footer><button onClick={()=>{setEditingNoteId(note.id);setNoteTitle(note.title);setNoteContent(note.content);setNotesPreview(false);}}>Открыть</button><button onClick={()=>exportBoardNote(note)}>MD ↧</button><button onClick={()=>void pinNoteToBoard(note)}>На холст ↗</button><button onClick={()=>void removeBoardNote(note.id)}>Удалить</button></footer></article>)}{!boardNotes.length&&<p className="board-note-placeholder">Здесь появятся твои записи. Можно писать Markdown и добавлять фото.</p>}</div>
          </section>}
          {showInspector&&<section className="miro-inspector">
            <div className="miro-panel-heading"><strong>Свойства</strong><button onClick={()=>setShowInspector(false)}>×</button></div>
            {selectedItem?<><span className="miro-inspector-type">{({note:"СТИКЕР",text:"ТЕКСТ",rect:"ПРЯМОУГОЛЬНИК",ellipse:"ЭЛЛИПС",diamond:"РОМБ",checklist:"СПИСОК",frame:"РАМКА",image:"ИЗОБРАЖЕНИЕ",stroke:"РИСУНОК",connector:"СОЕДИНИТЕЛЬ",line:"ЛИНИЯ"})[selectedItem.kind]}</span>
              <label>Цвет объекта</label><div className="miro-color-grid">{COLORS.map(value=><button key={value} className={selectedItem.color===value?"chosen":""} style={{background:value}} onClick={()=>{const next=itemsRef.current.map(item=>item.id===selectedItem.id?{...item,color:value}:item);void commit(next);}} aria-label={"Выбрать цвет "+value}/>)}</div>
              <button className="miro-panel-action" onClick={duplicateSelected}>▣ Дублировать</button>
              <button className="miro-panel-action miro-danger" onClick={removeSelected}>⌫ Удалить объект</button>
              <small className="miro-inspector-help">Размер: {Math.round(selectedItem.w)} × {Math.round(selectedItem.h)} px</small>
            </>:<div className="miro-inspector-empty"><span>↖</span><p>Выбери объект на холсте, чтобы изменить его свойства.</p><small>Цвет · текст · размер · дублирование</small></div>}
          </section>}
          {showChat&&<section className="miro-chat-panel">
            <div className="miro-panel-heading"><strong>Чат доски</strong><button onClick={()=>setShowChat(false)}>×</button></div>
            {mode==="online"&&boardId?<><div className="miro-chat-messages">{messages.map(message=><div key={message.id} className="miro-chat-message"><small>{profiles[message.user_id]?.display_name||"Участник"} · {new Date(message.created_at).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"})}</small><p>{message.content}</p></div>)}</div><form onSubmit={sendMessage} className="miro-chat-form"><input value={messageDraft} onChange={event=>setMessageDraft(event.target.value)} placeholder="Написать сообщение…" maxLength={1000}/><button disabled={!messageDraft.trim()}>➤</button></form></>:<p className="miro-inspector-empty">Чат доступен на общей доске.</p>}
          </section>}
        </aside>}
      </div>
      <footer className="miro-statusbar"><span>THE DOUBLE BOARD</span><span>{items.length} объектов</span><span>{mode==="online"?"Совместная доска":"Локальная доска"}</span><span>{saving?"Сохранение…":notice}</span></footer>
    </main>
  );
}


export default function BoardPage() {
  const [access, setAccess] = useState<"checking" | "allowed" | "blocked">("checking");
  useEffect(() => {
    let active = true;
    const checkAccess = async () => {
      if (!supabase) { if (active) setAccess("blocked"); return; }
      const { data } = await supabase.auth.getUser();
      if (active) setAccess(data.user ? "allowed" : "blocked");
    };
    void checkAccess();
    return () => { active = false; };
  }, []);
  if (access === "checking") return <main className="tool-page"><section className="tool-content board-access-state"><p>Проверяем доступ…</p></section></main>;
  if (access === "blocked") return <main className="tool-page"><section className="tool-content board-access-state"><div className="tool-eyebrow">THE DOUBLE / WORKSPACE</div><h1>Войди, чтобы открыть доску</h1><p className="tool-intro">Личная доска и совместные расследования доступны авторизованным пользователям.</p><a className="tool-secondary" href="/feed">Вернуться в ленту</a></section></main>;
  return <BoardWorkspace />;
}
