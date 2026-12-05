"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, CSSProperties } from "react";
import { supabase } from "../../lib/supabase";
import DoubleLogo from "../../components/brand/DoubleLogo";
import "./board.css";

type Tool = "select" | "hand" | "pen" | "note" | "text" | "rect" | "ellipse" | "diamond" | "frame" | "connector";
type Kind = "stroke" | "note" | "text" | "rect" | "ellipse" | "diamond" | "frame" | "connector" | "image";
type Point = { x: number; y: number };
type Item = {
  id: string; kind: Kind; x: number; y: number; w: number; h: number;
  text?: string; color: string; points?: Point[]; fromId?: string; toId?: string;
  imagePath?: string; imageUrl?: string; imageData?: string;
};
type Board = { id: string; name: string; owner_id: string };
type Person = { user_id: string; username: string; display_name: string; avatar_url: string | null; is_verified: boolean };
type BoardMessage = { id: string; user_id: string; content: string; created_at: string };
type DragState = { id: string; start: Point; origin: Point; before: Item[] };
type ResizeState = { id: string; start: Point; origin: { w: number; h: number }; before: Item[] };
const PALETTE = ["#FFE58F", "#C7F0D8", "#CFE2FF", "#F8D0E1", "#E6D7FF", "#FFD7B5", "#FFFFFF", "#20252B"];
const LOCAL_KEY = "the-double-miro-board-v2";
const TOOLS: { id: Tool; icon: string; label: string; hint: string }[] = [
  { id: "select", icon: "↖", label: "Выбор", hint: "V" },
  { id: "hand", icon: "✋", label: "Рука", hint: "H" },
  { id: "note", icon: "▤", label: "Стикер", hint: "N" },
  { id: "text", icon: "T", label: "Текст", hint: "T" },
  { id: "rect", icon: "▱", label: "Фигура", hint: "R" },
  { id: "ellipse", icon: "◯", label: "Эллипс", hint: "O" },
  { id: "diamond", icon: "◇", label: "Ромб", hint: "D" },
  { id: "frame", icon: "▣", label: "Фрейм", hint: "F" },
  { id: "connector", icon: "↗", label: "Связь", hint: "C" },
  { id: "pen", icon: "✎", label: "Рисовать", hint: "P" }
];

function withoutTemporaryUrl(item: Item): Item {
  const { imageUrl, ...stored } = item;
  return stored;
}

export default function BoardPage() {
  const [mode, setMode] = useState<"offline" | "online">("offline");
  const [tool, setTool] = useState<Tool>("select");
  const [items, setItems] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Item | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [color, setColor] = useState(PALETTE[0]);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<Point>({ x: 100, y: 70 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("Личная доска · сохраняется в этом браузере");
  const [userId, setUserId] = useState<string | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [boardName, setBoardName] = useState("Новая доска");
  const [inviteName, setInviteName] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, Person>>({});
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<BoardMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [undoStack, setUndoStack] = useState<Item[][]>([]);
  const [redoStack, setRedoStack] = useState<Item[][]>([]);
  const [spaceDown, setSpaceDown] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Item[]>([]);
  const draftRef = useRef<Item | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const resizeRef = useRef<ResizeState | null>(null);
  const panRef = useRef<{ x: number; y: number; start: Point; origin: Point } | null>(null);
  const connectFromRef = useRef<string | null>(null);
  const offsetRef = useRef(offset);
  const zoomRef = useRef(zoom);

  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { offsetRef.current = offset; }, [offset]);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  const activeBoard = boards.find(board => board.id === boardId) || null;
  const isOwner = activeBoard?.owner_id === userId;
  const selectedItem = items.find(item => item.id === selected) || null;

  const persist = useCallback(async (next: Item[], deletedIds: string[] = []) => {
    if (mode === "offline") {
      try {
        window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next.map(withoutTemporaryUrl)));
        setNotice("Все изменения сохранены");
      } catch {
        setNotice("Не удалось сохранить доску в браузере. Возможно, закончилось место для локальных данных.");
      }
      return;
    }
    if (!supabase || !boardId) return;
    setSaving(true);
    const stored = next.map(item => ({ id: item.id, board_id: boardId, data: withoutTemporaryUrl(item), updated_at: new Date().toISOString() }));
    const { error } = stored.length
      ? await supabase.from("board_items").upsert(stored, { onConflict: "id" })
      : { error: null };
    if (!error && deletedIds.length) {
      const { error: deleteError } = await supabase.from("board_items").delete().in("id", deletedIds).eq("board_id", boardId);
      if (deleteError) setNotice("Не удалось удалить объект: " + deleteError.message);
    }
    if (error) setNotice("Ошибка сохранения: " + error.message);
    else setNotice("Сохранено в общей доске");
    setSaving(false);
  }, [mode, boardId]);

  const commitItems = useCallback(async (next: Item[], deletedIds: string[] = []) => {
    setUndoStack(stack => [...stack.slice(-39), itemsRef.current]);
    setRedoStack([]);
    itemsRef.current = next;
    setItems(next);
    await persist(next, deletedIds);
  }, [persist]);

  const refreshItems = useCallback(async () => {
    if (mode === "offline") {
      try {
        const raw = window.localStorage.getItem(LOCAL_KEY);
        const stored = raw ? JSON.parse(raw) as Item[] : [];
        const loaded = stored.map(item => item.kind === "image" ? { ...item, imageUrl: item.imageData || item.imageUrl } : item);
        itemsRef.current = loaded;
        setItems(loaded);
      } catch {
        setItems([]);
        itemsRef.current = [];
        setNotice("Не удалось прочитать локальную доску");
      }
      setLoading(false);
      return;
    }
    if (!supabase || !boardId) {
      setItems([]);
      itemsRef.current = [];
      setLoading(false);
      return;
    }
    const { data, error } = await supabase.from("board_items").select("data").eq("board_id", boardId).order("created_at");
    if (error) setNotice("Не удалось загрузить объекты: " + error.message);
    else {
      const loaded = await Promise.all((data || []).map(async row => {
        const item = row.data as Item;
        if (item.kind !== "image" || !item.imagePath) return item;
        const { data: signed } = await supabase!.storage.from("board-images").createSignedUrl(item.imagePath, 3600);
        return { ...item, imageUrl: signed?.signedUrl || undefined };
      }));
      itemsRef.current = loaded;
      setItems(loaded);
    }
    setLoading(false);
  }, [mode, boardId]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id || null));
  }, []);

  const loadBoards = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data: memberships, error } = await supabase.from("board_members").select("board_id").eq("user_id", userId);
    if (error) { setNotice("Не удалось загрузить доски: " + error.message); return; }
    const ids = (memberships || []).map(row => row.board_id);
    if (!ids.length) { setBoards([]); setBoardId(null); setLoading(false); return; }
    const { data, error: boardError } = await supabase.from("boards").select("id,name,owner_id").in("id", ids).order("created_at", { ascending: false });
    if (boardError) { setNotice(boardError.message); return; }
    const next = (data || []) as Board[];
    setBoards(next);
    const requested = new URLSearchParams(window.location.search).get("board");
    setBoardId(current => current && next.some(board => board.id === current)
      ? current
      : requested && next.some(board => board.id === requested)
        ? requested
        : next[0]?.id || null);
  }, [userId]);

  useEffect(() => {
    if (mode === "online" && userId) void loadBoards();
  }, [mode, userId, loadBoards]);

  useEffect(() => {
    setLoading(true);
    setSelected(null);
    setUndoStack([]);
    setRedoStack([]);
    void refreshItems();
  }, [refreshItems]);

  useEffect(() => {
    if (mode !== "online" || !boardId || !supabase) return;
    const timer = window.setInterval(() => {
      if (!dragRef.current && !resizeRef.current && !draftRef.current && !panRef.current) void refreshItems();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [mode, boardId, refreshItems]);

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      if (mode !== "online" || !supabase || !boardId) { setMembers([]); setMemberProfiles({}); return; }
      const { data } = await supabase.from("board_members").select("user_id").eq("board_id", boardId);
      const ids = (data || []).map(row => row.user_id);
      if (!active) return;
      setMembers(ids);
      if (ids.length) {
        const { data: people } = await supabase.from("profiles").select("user_id,username,display_name,avatar_url,is_verified").in("user_id", ids);
        const map: Record<string, Person> = {};
        (people || []).forEach(person => { map[person.user_id] = person as Person; });
        if (active) setMemberProfiles(map);
      }
    };
    void loadMembers();
    const timer = window.setInterval(() => void loadMembers(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [mode, boardId]);

  useEffect(() => {
    if (mode !== "online" || !boardId || !userId || !supabase) { setOnlineIds([]); return; }
    const channel = supabase.channel("miro-presence-" + boardId, { config: { presence: { key: userId } } });
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState() as Record<string, { user_id: string }[]>;
      setOnlineIds([...new Set(Object.values(state).flat().map(person => person.user_id))]);
    }).subscribe(async status => {
      if (status === "SUBSCRIBED") await channel.track({ user_id: userId });
    });
    return () => { void supabase.removeChannel(channel); };
  }, [mode, boardId, userId]);

  useEffect(() => {
    if (mode !== "online" || !boardId || !supabase) { setMessages([]); return; }
    let active = true;
    const load = async () => {
      const { data } = await supabase!.from("board_chat_messages").select("id,user_id,content,created_at")
        .eq("board_id", boardId).order("created_at", { ascending: true }).limit(120);
      if (active) setMessages((data || []) as BoardMessage[]);
    };
    void load();
    const timer = window.setInterval(() => void load(), 2800);
    return () => { active = false; window.clearInterval(timer); };
  }, [mode, boardId]);

  async function createBoard() {
    if (!supabase || !userId) { setNotice("Для создания общей доски войдите в аккаунт."); return; }
    setInviteBusy(true);
    const { data: newId, error } = await supabase.rpc("create_shared_board", { board_name: boardName.trim() || "Новая доска" });
    if (error || !newId) setNotice("Не удалось создать доску: " + (error?.message || "ошибка"));
    else {
      const { data } = await supabase.from("boards").select("id,name,owner_id").eq("id", newId).single();
      if (data) {
        setBoards(current => [data as Board, ...current]);
        setBoardId(data.id);
        setBoardName(data.name);
        setItems([]);
        itemsRef.current = [];
        setNotice("Общая доска создана");
        window.history.replaceState({}, "", "/board?board=" + data.id);
      }
    }
    setInviteBusy(false);
  }

  async function inviteMember() {
    if (!supabase || !boardId || !userId || !inviteName.trim()) return;
    setInviteBusy(true);
    const { data: person } = await supabase.from("profiles").select("user_id").ilike("username", inviteName.trim()).maybeSingle();
    if (!person) { setNotice("Пользователь с таким username не найден."); setInviteBusy(false); return; }
    if (person.user_id === userId) { setNotice("Вы уже участник этой доски."); setInviteBusy(false); return; }
    const { error } = await supabase.from("board_members").insert({ board_id: boardId, user_id: person.user_id, role: "member" });
    setNotice(error ? "Не удалось пригласить: " + error.message : "Участник добавлен на доску.");
    setInviteName("");
    setInviteBusy(false);
    await loadBoards();
  }

  async function sendChatMessage(event: React.FormEvent) {
    event.preventDefault();
    const content = messageDraft.trim();
    if (!supabase || !boardId || !userId || !content) return;
    const { error } = await supabase.from("board_chat_messages").insert({ board_id: boardId, user_id: userId, content });
    if (error) setNotice("Не удалось отправить сообщение: " + error.message);
    else setMessageDraft("");
  }

  async function shareBoardToFeed() {
    if (!supabase || !userId || !boardId) return;
    const url = window.location.origin + "/board?board=" + boardId;
    const { error } = await supabase.from("posts").insert({
      user_id: userId,
      content: "Приглашаю посмотреть мою доску «" + (activeBoard?.name || "Совместная доска") + "»: " + url
    });
    setNotice(error ? "Не удалось поделиться: " + error.message : "Ссылка на доску опубликована в ленте.");
  }

  async function copyBoardLink() {
    if (!boardId) return;
    try {
      await navigator.clipboard.writeText(window.location.origin + "/board?board=" + boardId);
      setNotice("Ссылка на доску скопирована.");
    } catch {
      setNotice("Ссылка: " + window.location.origin + "/board?board=" + boardId);
    }
    setShareOpen(false);
  }

  function worldPoint(event: ReactPointerEvent<HTMLDivElement>): Point {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (event.clientX - rect.left - offsetRef.current.x) / zoomRef.current,
      y: (event.clientY - rect.top - offsetRef.current.y) / zoomRef.current
    };
  }

  async function addImage(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setNotice("Загружайте JPG, PNG, WebP или GIF."); return;
    }
    if (file.size > (mode === "offline" ? 4 : 12) * 1024 * 1024) {
      setNotice(mode === "offline" ? "Для личной доски лимит файла — 4 МБ." : "Для общей доски лимит файла — 12 МБ.");
      return;
    }
    setImageBusy(true);
    try {
      const item: Item = { id: crypto.randomUUID(), kind: "image", x: 420, y: 280, w: 360, h: 260, color };
      if (mode === "offline") {
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
          reader.readAsDataURL(file);
        });
        item.imageData = data;
        item.imageUrl = data;
      } else {
        if (!supabase || !boardId || !userId) throw new Error("Войдите в аккаунт и выберите общую доску.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = boardId + "/" + userId + "/" + item.id + "-" + safeName;
        const { error } = await supabase.storage.from("board-images").upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
        item.imagePath = path;
        const { data, error: urlError } = await supabase.storage.from("board-images").createSignedUrl(path, 3600);
        if (urlError) throw urlError;
        item.imageUrl = data.signedUrl;
      }
      await commitItems([...itemsRef.current, item]);
      setSelected(item.id);
      setTool("select");
      setNotice("Изображение добавлено на холст.");
    } catch (error) {
      setNotice("Не удалось добавить изображение: " + (error instanceof Error ? error.message : "ошибка"));
    } finally {
      setImageBusy(false);
    }
  }

  function createItem(kind: Exclude<Kind, "stroke" | "connector" | "image">, point: Point) {
    const sizes: Record<string, { w: number; h: number }> = {
      note: { w: 240, h: 190 }, text: { w: 300, h: 90 }, rect: { w: 260, h: 170 },
      ellipse: { w: 220, h: 170 }, diamond: { w: 210, h: 180 }, frame: { w: 620, h: 440 }
    };
    const size = sizes[kind];
    const item: Item = {
      id: crypto.randomUUID(), kind, x: point.x - size.w / 2, y: point.y - size.h / 2,
      w: size.w, h: size.h, color,
      text: kind === "note" ? "Новая идея…" : kind === "text" ? "Введите текст…" : kind === "frame" ? "Название фрейма" : undefined
    };
    void commitItems([...itemsRef.current, item]);
    setSelected(item.id);
    setTool("select");
    if (kind === "note" || kind === "text" || kind === "frame") {
      setEditingId(item.id);
      setEditingText(item.text || "");
    }
  }

  function onStagePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (tool === "hand" || spaceDown) {
      panRef.current = { x: event.clientX, y: event.clientY, start: { x: event.clientX, y: event.clientY }, origin: offsetRef.current };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const point = worldPoint(event);
    if (tool === "pen") {
      const item: Item = { id: crypto.randomUUID(), kind: "stroke", x: point.x, y: point.y, w: 0, h: 0, color, points: [{ x: 0, y: 0 }] };
      draftRef.current = item;
      setDraft(item);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "note" || tool === "text" || tool === "rect" || tool === "ellipse" || tool === "diamond" || tool === "frame") {
      createItem(tool, point);
      return;
    }
    if (tool === "connector") {
      setNotice("Чтобы соединить объекты, нажмите на первый блок, затем на второй.");
      return;
    }
    setSelected(null);
    connectFromRef.current = null;
  }

  function onItemPointerDown(event: ReactPointerEvent<HTMLDivElement>, item: Item) {
    if (tool === "hand" || spaceDown || tool === "pen") return;
    event.stopPropagation();
    if (tool === "connector") {
      if (!connectFromRef.current) {
        connectFromRef.current = item.id;
        setSelected(item.id);
        setNotice("Теперь выберите второй объект.");
      } else if (connectFromRef.current !== item.id) {
        const connector: Item = {
          id: crypto.randomUUID(), kind: "connector", x: 0, y: 0, w: 0, h: 0,
          color: "#6877D8", fromId: connectFromRef.current, toId: item.id
        };
        connectFromRef.current = null;
        void commitItems([...itemsRef.current, connector]);
        setSelected(connector.id);
        setTool("select");
        setNotice("Связь добавлена.");
      }
      return;
    }
    if (tool !== "select") return;
    const point = worldPoint(event);
    const resizeHandle = (event.target as HTMLElement).closest("[data-resize-handle]");
    setSelected(item.id);
    stageRef.current?.setPointerCapture(event.pointerId);
    if (resizeHandle) {
      resizeRef.current = { id: item.id, start: point, origin: { w: item.w, h: item.h }, before: itemsRef.current };
      return;
    }
    dragRef.current = { id: item.id, start: point, origin: { x: item.x, y: item.y }, before: itemsRef.current };
  }

  function onStagePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (panRef.current) {
      const pan = panRef.current;
      setOffset({ x: pan.origin.x + event.clientX - pan.x, y: pan.origin.y + event.clientY - pan.y });
      return;
    }
    const point = worldPoint(event);
    if (draftRef.current) {
      const active = draftRef.current;
      const updated = { ...active, points: [...(active.points || []), { x: point.x - active.x, y: point.y - active.y }] };
      draftRef.current = updated;
      setDraft(updated);
      return;
    }
    if (dragRef.current) {
      const drag = dragRef.current;
      const next = itemsRef.current.map(item => item.id === drag.id
        ? { ...item, x: drag.origin.x + point.x - drag.start.x, y: drag.origin.y + point.y - drag.start.y }
        : item);
      itemsRef.current = next;
      setItems(next);
    }
    if (resizeRef.current) {
      const resize = resizeRef.current;
      const next = itemsRef.current.map(item => item.id === resize.id
        ? { ...item, w: Math.max(80, resize.origin.w + point.x - resize.start.x), h: Math.max(60, resize.origin.h + point.y - resize.start.y) }
        : item);
      itemsRef.current = next;
      setItems(next);
    }
  }

  async function onStagePointerUp() {
    if (panRef.current) { panRef.current = null; return; }
    if (draftRef.current) {
      const next = [...itemsRef.current, draftRef.current];
      draftRef.current = null;
      setDraft(null);
      await commitItems(next);
      return;
    }
    if (dragRef.current) {
      const before = dragRef.current.before;
      dragRef.current = null;
      setUndoStack(stack => [...stack.slice(-39), before]);
      setRedoStack([]);
      await persist(itemsRef.current);
    }
    if (resizeRef.current) {
      const before = resizeRef.current.before;
      resizeRef.current = null;
      setUndoStack(stack => [...stack.slice(-39), before]);
      setRedoStack([]);
      await persist(itemsRef.current);
    }
  }

  async function saveEditedText() {
    if (!editingId) return;
    const id = editingId;
    const next = itemsRef.current.map(item => item.id === id ? { ...item, text: editingText.trim() || " " } : item);
    setEditingId(null);
    setEditingText("");
    await commitItems(next);
  }

  async function deleteSelected() {
    if (!selected) return;
    const next = itemsRef.current.filter(item => item.id !== selected);
    const removed = selected;
    setSelected(null);
    await commitItems(next, [removed]);
  }

  async function duplicateSelected() {
    if (!selectedItem) return;
    const duplicate = { ...selectedItem, id: crypto.randomUUID(), x: selectedItem.x + 32, y: selectedItem.y + 32 };
    await commitItems([...itemsRef.current, duplicate]);
    setSelected(duplicate.id);
  }

  async function undo() {
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack(stack => [...stack, itemsRef.current]);
    setUndoStack(stack => stack.slice(0, -1));
    itemsRef.current = previous;
    setItems(previous);
    await persist(previous);
  }

  async function redo() {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack(stack => [...stack, itemsRef.current]);
    setRedoStack(stack => stack.slice(0, -1));
    itemsRef.current = next;
    setItems(next);
    await persist(next);
  }

  function updateSelectedColor(nextColor: string) {
    if (!selected) { setColor(nextColor); return; }
    const next = itemsRef.current.map(item => item.id === selected ? { ...item, color: nextColor } : item);
    void commitItems(next);
    setColor(nextColor);
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const nextZoom = Math.min(2.2, Math.max(0.35, zoomRef.current * (event.deltaY < 0 ? 1.08 : 0.92)));
    const ratio = nextZoom / zoomRef.current;
    setOffset({ x: px - (px - offsetRef.current.x) * ratio, y: py - (py - offsetRef.current.y) * ratio });
    setZoom(nextZoom);
  }

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable) return;
      if (event.code === "Space") { event.preventDefault(); setSpaceDown(true); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) void redo(); else void undo(); return; }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") { event.preventDefault(); void redo(); return; }
      if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); void deleteSelected(); return; }
      const shortcut = TOOLS.find(entry => entry.hint.toLowerCase() === event.key.toLowerCase());
      if (shortcut) { setTool(shortcut.id); if (shortcut.id !== "connector") connectFromRef.current = null; }
    };
    const keyUp = (event: KeyboardEvent) => { if (event.code === "Space") setSpaceDown(false); };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    return () => { window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); };
  });

  const strokeItems = items.filter(item => item.kind === "stroke");
  const connectorItems = items.filter(item => item.kind === "connector");
  const visualItems = items.filter(item => item.kind !== "stroke" && item.kind !== "connector");
  const stageStyle: CSSProperties = {
    backgroundSize: (28 * zoom) + "px " + (28 * zoom) + "px",
    backgroundPosition: offset.x + "px " + offset.y + "px",
    cursor: tool === "hand" || spaceDown ? "grab" : tool === "pen" ? "crosshair" : "default"
  };
  const worldStyle: CSSProperties = { transform: "translate(" + offset.x + "px," + offset.y + "px) scale(" + zoom + ")" };
  const connectorPoint = (id: string) => {
    const item = items.find(value => value.id === id);
    return item ? { x: item.x + item.w / 2, y: item.y + item.h / 2 } : null;
  };

  return (
    <main className="miro-app">
      <header className="miro-topbar">
        <a href="/tools" className="miro-brand" aria-label="The Double"><DoubleLogo style={{ height: 30, color: "#f3f4f6" }} /></a>
        <span className="miro-top-divider"/>
        <div className="miro-board-title">
          {mode === "online" && boards.length > 0
            ? <select aria-label="Выбрать доску" value={boardId || ""} onChange={event => { setBoardId(event.target.value); window.history.replaceState({}, "", "/board?board=" + event.target.value); }}>
                {boards.map(board => <option key={board.id} value={board.id}>{board.name}</option>)}
              </select>
            : <input value={boardName} onChange={event => setBoardName(event.target.value)} aria-label="Название доски" />}
          <small>{mode === "online" ? "Общая доска" : "Личное пространство"}</small>
        </div>
        <div className="miro-top-spacer"/>
        <div className="miro-presence">
          {onlineIds.slice(0, 5).map(id => {
            const person = memberProfiles[id];
            return <span className="miro-avatar" title={person?.display_name || "Участник"} key={id}>
              {person?.avatar_url ? <img src={person.avatar_url} alt=""/> : (person?.display_name || "?").slice(0, 1).toUpperCase()}
            </span>;
          })}
          {mode === "online" && <span className="miro-online-count">{onlineIds.length} онлайн</span>}
        </div>
        <div className="miro-mode-switch">
          <button className={mode === "offline" ? "active" : ""} onClick={() => setMode("offline")}>Личная</button>
          <button className={mode === "online" ? "active" : ""} onClick={() => setMode("online")}>Общая</button>
        </div>
        <button className="miro-top-button" onClick={() => setChatOpen(value => !value)} title="Чат доски">☏ <span>Чат</span></button>
        <div className="miro-share-wrap">
          <button className="miro-share-button" onClick={() => setShareOpen(value => !value)}>Поделиться ↗</button>
          {shareOpen && <div className="miro-share-menu">
            {mode === "online" && boardId ? <>
              <button onClick={() => void copyBoardLink()}>Скопировать ссылку</button>
              <button onClick={() => void shareBoardToFeed()}>Опубликовать в ленте</button>
            </> : <span>Переключитесь на общую доску, чтобы пригласить участников.</span>}
          </div>}
        </div>
      </header>

      {mode === "online" && (
        <div className="miro-online-bar">
          {boardId
            ? <>
              <span>{isOwner ? "Вы владелец доски" : "Совместная работа"} · участников: {members.length}</span>
              {isOwner && <div className="miro-invite-inline"><input value={inviteName} onChange={event => setInviteName(event.target.value)} placeholder="username участника"/><button disabled={inviteBusy || !inviteName.trim()} onClick={() => void inviteMember()}>{inviteBusy ? "…" : "＋ Пригласить"}</button></div>}
              {!isOwner && <span>Приглашать участников может владелец</span>}
            </>
            : <div className="miro-create-inline"><span>Создайте общую доску и приглашайте людей для совместной работы</span><input value={boardName} onChange={event => setBoardName(event.target.value)} placeholder="Название доски"/><button disabled={inviteBusy || !userId} onClick={() => void createBoard()}>{inviteBusy ? "Создаём…" : "Создать доску"}</button></div>}
          {!userId && <a href="/login">Войдите, чтобы создавать общие доски</a>}
        </div>
      )}

      <div className="miro-workspace">
        <aside className="miro-tool-rail" aria-label="Инструменты доски">
          <div className="miro-rail-label">ИНСТРУМЕНТЫ</div>
          {TOOLS.map(entry => <button key={entry.id} className={tool === entry.id ? "active" : ""} title={entry.label + " · " + entry.hint} onClick={() => { setTool(entry.id); if (entry.id !== "connector") connectFromRef.current = null; }}>
            <span>{entry.icon}</span><small>{entry.label}</small>
          </button>)}
          <div className="miro-rail-separator"/>
          <label className="miro-rail-upload" title="Добавить изображение">
            <span>{imageBusy ? "…" : "▧"}</span><small>Фото</small>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={imageBusy} onChange={event => { void addImage(event.target.files?.[0]); event.currentTarget.value = ""; }}/>
          </label>
          <div className="miro-rail-bottom"><span>?</span><small>Помощь</small></div>
        </aside>

        <section className="miro-canvas-area">
          <div className="miro-canvas-tools">
            <button title="Отменить · Ctrl+Z" disabled={!undoStack.length} onClick={() => void undo()}>↶</button>
            <button title="Повторить · Ctrl+Y" disabled={!redoStack.length} onClick={() => void redo()}>↷</button>
            <span/>
            <button title="Уменьшить" onClick={() => setZoom(value => Math.max(.35, value - .1))}>−</button>
            <b>{Math.round(zoom * 100)}%</b>
            <button title="Увеличить" onClick={() => setZoom(value => Math.min(2.2, value + .1))}>＋</button>
            <button title="Сбросить вид" onClick={() => { setZoom(1); setOffset({ x: 100, y: 70 }); }}>⌂</button>
          </div>

          <div ref={stageRef} className="miro-stage" style={stageStyle}
            onPointerDown={onStagePointerDown} onPointerMove={onStagePointerMove}
            onPointerUp={() => void onStagePointerUp()} onPointerCancel={() => void onStagePointerUp()}
            onWheel={handleWheel}>
            {loading ? <div className="miro-loading">Открываем доску…</div> : mode === "online" && !boardId
              ? <div className="miro-empty"><strong>Сначала создайте общую доску</strong><span>После этого здесь появится бесконечный холст.</span></div>
              : <div className="miro-world" style={worldStyle}>
                <svg className="miro-ink-layer" width="6000" height="4000" viewBox="0 0 6000 4000">
                  <defs><marker id="miro-arrow" markerWidth="12" markerHeight="12" refX="9" refY="6" orient="auto"><path d="M0 0 L12 6 L0 12 z" fill="#6877D8"/></marker></defs>
                  {connectorItems.map(item => {
                    const from = item.fromId ? connectorPoint(item.fromId) : null;
                    const to = item.toId ? connectorPoint(item.toId) : null;
                    return from && to ? <line key={item.id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={item.color || "#6877D8"} strokeWidth="4" markerEnd="url(#miro-arrow)"/> : null;
                  })}
                  {strokeItems.map(item => <polyline key={item.id} points={(item.points || []).map(point => (item.x + point.x) + "," + (item.y + point.y)).join(" ")} fill="none" stroke={item.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>)}
                  {draft && <polyline points={(draft.points || []).map(point => (draft.x + point.x) + "," + (draft.y + point.y)).join(" ")} fill="none" stroke={draft.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>}
                </svg>

                {visualItems.map(item => {
                  const isSelected = selected === item.id;
                  const style: CSSProperties = { left: item.x, top: item.y, width: item.w, height: item.h, background: item.kind === "note" ? item.color : item.kind === "image" ? "#fff" : "transparent", borderColor: item.kind === "rect" || item.kind === "ellipse" || item.kind === "diamond" ? item.color : undefined };
                  return (
                    <div key={item.id} data-item={item.id}
                      className={"miro-object miro-object-" + item.kind + (isSelected ? " selected" : "")}
                      style={style}
                      onPointerDown={event => onItemPointerDown(event, item)}
                      onDoubleClick={event => { event.stopPropagation(); if (item.kind === "note" || item.kind === "text" || item.kind === "frame") { setSelected(item.id); setEditingId(item.id); setEditingText(item.text || ""); } }}>
                      {item.kind === "image" && <img src={item.imageUrl || item.imageData || ""} alt="Объект на доске" draggable={false}/>}
                      {item.kind === "note" && (editingId === item.id
                        ? <textarea autoFocus value={editingText} onChange={event => setEditingText(event.target.value)} onBlur={() => void saveEditedText()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void saveEditedText(); } }}/>
                        : <div className="miro-note-copy">{item.text}</div>)}
                      {item.kind === "text" && (editingId === item.id
                        ? <textarea autoFocus value={editingText} onChange={event => setEditingText(event.target.value)} onBlur={() => void saveEditedText()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { event.stopPropagation(); if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void saveEditedText(); } }}/>
                        : <div className="miro-text-copy">{item.text}</div>)}
                      {item.kind === "frame" && <>{editingId === item.id
                        ? <input className="miro-frame-title" autoFocus value={editingText} onChange={event => setEditingText(event.target.value)} onBlur={() => void saveEditedText()} onPointerDown={event => event.stopPropagation()}/>
                        : <span className="miro-frame-title">{item.text || "Фрейм"}</span>}</>}
                      {item.kind === "rect" && <span className="miro-shape-label">{item.text || " "}</span>}
                      {item.kind === "ellipse" && <span className="miro-shape-label">{item.text || " "}</span>}
                      {item.kind === "diamond" && <span className="miro-shape-label">{item.text || " "}</span>}
                      {isSelected && item.kind !== "stroke" && <button data-resize-handle className="miro-resize-handle" aria-label="Изменить размер" onPointerDown={event => event.stopPropagation()}/>}
                    </div>
                  );
                })}
              </div>}
          </div>
          <div className="miro-bottom-hint"><span>Пробел + перетаскивание — двигать холст</span><span>Ctrl + колесо — масштаб</span><span>Двойной клик по тексту — редактировать</span></div>
        </section>

        <aside className={"miro-properties" + (chatOpen ? " chat-visible" : "")}>
          {chatOpen ? <>
            <div className="miro-side-heading"><strong>Чат доски</strong><button onClick={() => setChatOpen(false)}>×</button></div>
            <div className="miro-chat-messages">{messages.map(message => <div key={message.id} className="miro-chat-message">
              <small>{memberProfiles[message.user_id]?.display_name || "Участник"} · {new Date(message.created_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</small>
              <p>{message.content}</p>
            </div>)}</div>
            <form className="miro-chat-compose" onSubmit={sendChatMessage}><input value={messageDraft} onChange={event => setMessageDraft(event.target.value)} maxLength={1000} placeholder="Сообщение…"/><button disabled={!messageDraft.trim()}>➤</button></form>
          </> : selectedItem ? <>
            <div className="miro-side-heading"><strong>Свойства объекта</strong><button onClick={() => setSelected(null)}>×</button></div>
            <div className="miro-property-type"><span>{selectedItem.kind === "note" ? "▤" : selectedItem.kind === "text" ? "T" : selectedItem.kind === "image" ? "▧" : "◇"}</span><strong>{({ note: "Стикер", text: "Текст", rect: "Прямоугольник", ellipse: "Эллипс", diamond: "Ромб", frame: "Фрейм", image: "Изображение", stroke: "Рисунок", connector: "Связь" } as Record<Kind, string>)[selectedItem.kind]}</strong></div>
            {(selectedItem.kind === "note" || selectedItem.kind === "text" || selectedItem.kind === "frame") && <label className="miro-property-label">ТЕКСТ<textarea value={selectedItem.text || ""} onChange={event => {
              const next = itemsRef.current.map(item => item.id === selectedItem.id ? { ...item, text: event.target.value } : item);
              itemsRef.current = next; setItems(next);
            }} onBlur={() => void persist(itemsRef.current)} rows={5}/></label>}
            <div className="miro-property-label">ЦВЕТ</div>
            <div className="miro-palette">{PALETTE.map(value => <button key={value} className={selectedItem.color === value ? "active" : ""} style={{ background: value }} onClick={() => updateSelectedColor(value)} aria-label={"Цвет " + value}/>)}</div>
            <div className="miro-property-actions"><button onClick={() => void duplicateSelected()}>⧉ Дублировать</button><button className="danger" onClick={() => void deleteSelected()}>⌫ Удалить</button></div>
            <p className="miro-property-hint">Перетаскивайте объект для перемещения. Потяните за правый нижний угол, чтобы изменить размер.</p>
          </> : <>
            <div className="miro-side-heading"><strong>Рабочая область</strong><span className="miro-save-state">{saving ? "Сохраняем…" : "● Сохранено"}</span></div>
            <div className="miro-welcome">
              <span className="miro-welcome-icon">✦</span>
              <h3>Идеи становятся планом</h3>
              <p>Добавляйте заметки, фигуры, тексты и изображения. Соединяйте блоки и раскладывайте идеи по фреймам.</p>
            </div>
            <div className="miro-side-section"><strong>БЫСТРЫЕ ДЕЙСТВИЯ</strong>
              <button onClick={() => setTool("note")}>＋ Добавить стикер</button>
              <button onClick={() => setTool("text")}>T Добавить текст</button>
              <label>▧ Добавить изображение<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => { void addImage(event.target.files?.[0]); event.currentTarget.value = ""; }}/></label>
            </div>
            <div className="miro-side-section"><strong>ЦВЕТ ПО УМОЛЧАНИЮ</strong><div className="miro-palette">{PALETTE.map(value => <button key={value} className={color === value ? "active" : ""} style={{ background: value }} onClick={() => setColor(value)} aria-label={"Цвет " + value}/>)}</div></div>
            <div className="miro-help-tip"><strong>Подсказка</strong><span>Нажмите V для выбора, H для руки, N для стикера. Ctrl+Z отменяет последнее действие.</span></div>
          </>}
        </aside>
      </div>
      <footer className="miro-footer"><span>{notice}</span><span>{items.length} объектов · {mode === "online" ? "Общая доска" : "Локально"}</span></footer>
    </main>
  );
}
