"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import "@excalidraw/excalidraw/index.css";
import "./board.css";

const Excalidraw = dynamic(
  () => import("@excalidraw/excalidraw").then((module) => module.Excalidraw),
  {
    ssr: false,
    loading: () => <div className="board-loading">Подготавливаем бесконечный холст…</div>,
  },
);

type Board = { id: string; name: string; owner_id: string };
type Scene = {
  elements: any[];
  appState: Record<string, any>;
  files: Record<string, any>;
};

const EMPTY_SCENE: Scene = { elements: [], appState: {}, files: {} };
const LOCAL_SCENE_KEY = "the-double-excalidraw-scene-v1";

function getStoredScene(): Scene {
  try {
    const raw = localStorage.getItem(LOCAL_SCENE_KEY);
    if (!raw) return EMPTY_SCENE;
    const value = JSON.parse(raw);
    if (!value || !Array.isArray(value.elements)) return EMPTY_SCENE;
    return { ...EMPTY_SCENE, ...value };
  } catch {
    return EMPTY_SCENE;
  }
}

function sceneForStorage(elements: any[], appState: any, files: any): Scene {
  const {
    collaborators,
    selectedElementIds,
    selectedGroupIds,
    editingElement,
    editingLinearElement,
    cursorButton,
    cursorType,
    activeTool,
    openMenu,
    contextMenu,
    ...stableAppState
  } = appState || {};
  return {
    elements,
    appState: stableAppState,
    files: files || {},
  };
}

export default function BoardWorkspace() {
  const [mode, setMode] = useState<"local" | "online">("local");
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState("");
  const [boardName, setBoardName] = useState("Новое расследование");
  const [scene, setScene] = useState<Scene>(EMPTY_SCENE);
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState("Личная доска");
  const [loading, setLoading] = useState(false);
  const apiRef = useRef<any>(null);
  const channelRef = useRef<any>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteUpdateRef = useRef(false);
  const sceneRef = useRef<Scene>(EMPTY_SCENE);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  useEffect(() => {
    let alive = true;
    const loadAccount = async () => {
      if (!supabase) {
        setStatus("Supabase не настроен — доступен локальный режим");
        return;
      }
      const { data, error } = await supabase.auth.getUser();
      if (!alive) return;
      if (error || !data.user) {
        setStatus("Войди в аккаунт, чтобы открыть онлайн-доски");
        return;
      }
      setUserId(data.user.id);
      const { data: rows, error: boardsError } = await supabase
        .from("boards")
        .select("id,name,owner_id")
        .order("created_at", { ascending: false });
      if (!alive) return;
      if (boardsError) {
        setStatus("Не удалось загрузить список досок: " + boardsError.message);
        return;
      }
      const list = (rows || []) as Board[];
      setBoards(list);
      if (list.length) setBoardId(list[0].id);
      setStatus("Аккаунт подключён");
    };
    void loadAccount();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (mode === "local") {
      const local = getStoredScene();
      setScene(local);
      setStatus("Личная доска сохраняется на этом устройстве");
      return;
    }
    if (!supabase || !boardId) {
      setScene(EMPTY_SCENE);
      return;
    }

    let alive = true;
    const board = boardId;
    setLoading(true);
    setStatus("Загружаем онлайн-доску…");

    const channel = supabase
      .channel("excalidraw-board-" + board, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "scene" }, ({ payload }: any) => {
        if (!alive || !payload?.scene || payload.userId === userId) return;
        const incoming = payload.scene as Scene;
        remoteUpdateRef.current = true;
        sceneRef.current = incoming;
        setScene(incoming);
        apiRef.current?.updateScene({
          elements: incoming.elements,
          appState: incoming.appState,
          captureUpdate: "NEVER",
        });
        apiRef.current?.addFiles(Object.values(incoming.files || {}));
        setTimeout(() => {
          remoteUpdateRef.current = false;
        }, 0);
        setStatus("Получены изменения участника");
      })
      .subscribe((state: string) => {
        if (state === "SUBSCRIBED" && alive) setStatus("Онлайн-соединение активно");
        if ((state === "CHANNEL_ERROR" || state === "TIMED_OUT") && alive) {
          setStatus("Проблема соединения с Realtime");
        }
      });
    channelRef.current = channel;

    void (async () => {
      const { data, error } = await supabase
        .from("board_items")
        .select("data")
        .eq("id", board)
        .eq("board_id", board)
        .maybeSingle();
      if (!alive) return;
      if (error) {
        setStatus("Не удалось загрузить холст: " + error.message);
        setLoading(false);
        return;
      }
      const stored = data?.data;
      const next: Scene =
        stored?.kind === "excalidraw-scene"
          ? { elements: stored.elements || [], appState: stored.appState || {}, files: stored.files || {} }
          : EMPTY_SCENE;
      sceneRef.current = next;
      setScene(next);
      apiRef.current?.updateScene({
        elements: next.elements,
        appState: next.appState,
        captureUpdate: "NEVER",
      });
      apiRef.current?.addFiles(Object.values(next.files || {}));
      setLoading(false);
      setStatus("Онлайн-соединение активно");
    })();

    return () => {
      alive = false;
      if (channelRef.current === channel) channelRef.current = null;
      void supabase?.removeChannel(channel);
    };
  }, [mode, boardId, userId]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistScene = useCallback(
    (next: Scene) => {
      sceneRef.current = next;
      if (mode === "local") {
        try {
          localStorage.setItem(LOCAL_SCENE_KEY, JSON.stringify(next));
          setStatus("Все изменения сохранены локально");
        } catch {
          setStatus("Не удалось сохранить доску в браузере");
        }
        return;
      }
      const client = supabase;
      if (!client || !boardId || !userId || remoteUpdateRef.current) return;

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        const payload = {
          kind: "excalidraw-scene",
          elements: next.elements,
          appState: next.appState,
          files: next.files,
        };
        const { error } = await client
          .from("board_items")
          .upsert(
            {
              id: boardId,
              board_id: boardId,
              data: payload,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" },
          );
        if (error) {
          setStatus("Ошибка сохранения: " + error.message);
          return;
        }
        await channelRef.current?.send({
          type: "broadcast",
          event: "scene",
          payload: { scene: next, userId },
        });
        setStatus("Синхронизировано");
      }, 650);
    },
    [mode, boardId, userId],
  );

  const handleChange = useCallback(
    (elements: readonly any[], appState: any, files: any) => {
      if (remoteUpdateRef.current) return;
      const next = sceneForStorage([...elements], appState, files);
      persistScene(next);
    },
    [persistScene],
  );

  const createBoard = async () => {
    if (!supabase || !userId) {
      setStatus("Сначала войди в аккаунт");
      return;
    }
    const name = boardName.trim() || "Новое расследование";
    const { data, error } = await supabase
      .from("boards")
      .insert({ name, owner_id: userId })
      .select("id,name,owner_id")
      .single();
    if (error) {
      setStatus("Не удалось создать доску: " + error.message);
      return;
    }
    const created = data as Board;
    setBoards((current) => [created, ...current]);
    setBoardId(created.id);
    setMode("online");
    setStatus("Онлайн-доска создана");
  };

  const switchMode = (next: "local" | "online") => {
    if (next === "online" && !userId) {
      setStatus("Для онлайн-доски войди в аккаунт");
      return;
    }
    setMode(next);
  };

  return (
    <main className="board-shell">
      <header className="board-header">
        <a className="board-brand" href="/board" aria-label="The Double — доска">
          <span className="board-brand-mark">D</span>
          <span>THE DOUBLE</span>
        </a>
        <div className="board-heading">
          <strong>Доска расследования</strong>
          <span>{mode === "local" ? "Личное пространство" : "Совместная работа"}</span>
        </div>
        <div className="board-mode-switch">
          <button className={mode === "local" ? "active" : ""} onClick={() => switchMode("local")}>
            Локальная
          </button>
          <button className={mode === "online" ? "active" : ""} onClick={() => switchMode("online")}>
            Онлайн
          </button>
        </div>
        {mode === "online" && (
          <>
            <select
              aria-label="Выбрать доску"
              value={boardId}
              onChange={(event) => setBoardId(event.target.value)}
            >
              <option value="">Выбери доску</option>
              {boards.map((board) => (
                <option key={board.id} value={board.id}>{board.name}</option>
              ))}
            </select>
            <input
              className="board-name-input"
              value={boardName}
              onChange={(event) => setBoardName(event.target.value)}
              aria-label="Название новой доски"
              placeholder="Название доски"
            />
            <button className="board-create-button" onClick={createBoard}>＋ Создать</button>
          </>
        )}
        <span className="board-status"><i />{loading ? "Загрузка…" : status}</span>
      </header>
      <section className="board-canvas">
        <Excalidraw
          key={mode + ":" + (mode === "online" ? boardId : "local")}
          excalidrawAPI={(api: any) => {
            apiRef.current = api;
            const current = sceneRef.current;
            if (current.elements.length) {
              api.updateScene({ elements: current.elements, appState: current.appState, captureUpdate: "NEVER" });
              api.addFiles(Object.values(current.files || {}));
            }
          }}
          initialData={scene}
          onChange={handleChange}
          theme="dark"
          name="The Double — Investigation Board"
          langCode="ru-RU"
          gridModeEnabled
          UIOptions={{
            canvasActions: {
              loadScene: true,
              saveToActiveFile: true,
              export: { saveFileToDisk: true },
              toggleTheme: true,
              changeViewBackgroundColor: true,
            },
          }}
        />
      </section>
    </main>
  );
}
