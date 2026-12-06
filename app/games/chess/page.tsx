"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import DoubleLogo from "../../../components/brand/DoubleLogo";
import { supabase } from "../../../lib/supabase";

type GameMode = "computer" | "local" | "online";
type OnlineGame = {
  id: string;
  white_id: string;
  black_id: string | null;
  invite_code: string;
  fen: string;
  turn: "w" | "b";
  status: "waiting" | "active" | "finished";
  moves: string[];
  last_move: string | null;
  result: string | null;
  updated_at: string;
};

function ChessModeIcon({type}:{type:"engine"|"online"|"local"}) {
  const common={className:"chess-mode-icon",width:20,height:20,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.65,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,"aria-hidden":true as const};
  if(type==="engine") return <svg {...common}><path d="M5.5 20.5h13M7.5 18.5l1.1-4.1-2-3.4 1.1-5.2 5.2-2.3 4.3 2.4 2.1 4.4-1.5 3.6-1.1 4.6H7.5Z"/><path d="m9 7.2 4.1 2.1 2-3M15.6 11.2h.01M11.2 15.2h3.1"/></svg>;
  if(type==="online") return <svg {...common}><circle cx="8.5" cy="8" r="3.1"/><circle cx="17" cy="9.2" r="2.5"/><path d="M2.8 19c.4-3.1 2.3-4.8 5.7-4.8s5.3 1.7 5.7 4.8M14.2 14.7c3.9-.8 6.3.7 7 4.3M13 5.1a3 3 0 0 1 3.5.3"/></svg>;
  return <svg {...common}><rect x="3" y="3.5" width="18" height="13" rx="2.2"/><path d="M8 20.5h8M12 16.5v4"/><circle cx="8.5" cy="9" r="1.5"/><circle cx="15.5" cy="9" r="1.5"/><path d="M6.5 13c.5-1.1 1.2-1.6 2-1.6s1.5.5 2 1.6M13.5 13c.5-1.1 1.2-1.6 2-1.6s1.5.5 2 1.6"/></svg>;
}

const files = "abcdefgh";
function ChessPiece({type,color}:{type:string;color:"w"|"b"}) {
  const gradientId=useId().replace(/:/g,"");
  const white=color==="w";
  const fill=white?`url(#${gradientId}-white)`:`url(#${gradientId}-black)`;
  const stroke=white?"#4b5158":"#101820";
  const common={fill,stroke,strokeWidth:1.35,strokeLinejoin:"round" as const,strokeLinecap:"round" as const};
  const base=<><path d="M7 28h18l-1.8 3.5H8.8z" {...common}/><path d="M9 25.5h14v2.8H9z" {...common}/></>;
  let shape;
  switch(type){
    case "k": shape=<><path d="M16 3v7M12.5 6.5h7" stroke={stroke} strokeWidth="2.4" strokeLinecap="round"/><path d="M10 12c-1.8 2.4-1.6 5.2.1 7.3l-2.5 6.2h17l-2.5-6.2c1.7-2.1 1.9-4.9.1-7.3-3.2 2-7.8 2-12.2 0Z" {...common}/>{base}</>;break;
    case "q": shape=<><path d="m7 11-3-5 6 2 6-5 6 5 6-2-3 5-2 13H9L7 11Z" {...common}/><path d="M8 14h16M9 20h14" stroke={stroke} strokeWidth="1.2"/>{[4,10,16,22,28].map(x=><circle key={x} cx={x} cy={5+(x===16? -2:0)} r="1.8" {...common}/>)}{base}</>;break;
    case "r": shape=<><path d="M7 5h5v4h3V5h5v4h3v17H7V9h3V5Z" {...common}/><path d="M10 13h12M10 18h12" stroke={stroke} strokeWidth="1.2"/>{base}</>;break;
    case "b": shape=<><path d="M16 4c-5 3-8 7-7 12 .4 2 2 3.5 2 5h10c0-1.5 1.6-3 2-5 1-5-2-9-7-12Z" {...common}/><path d="m12 8 8 8" stroke={stroke} strokeWidth="1.8"/><path d="M11 22h10" stroke={stroke} strokeWidth="1.4"/>{base}</>;break;
    case "n": shape=<><path d="M8 25c1-4-1-7-2-10 3-1 4-4 4-7 4 1 6-1 8-4 4 4 7 8 6 13l-2 8H8Z" {...common}/><path d="m10 8 5 4-3 2M19 11h.1" stroke={stroke} strokeWidth="1.6"/><circle cx="19" cy="11" r="1" fill={stroke}/>{base}</>;break;
    default: shape=<><path d="M16 7c-4 0-7 4-7 9 0 3 1 5 2 7h10c1-2 2-4 2-7 0-5-3-9-7-9Z" {...common}/><circle cx="16" cy="5" r="3.4" {...common}/>{base}</>;
  }
  return <svg className={"chess-piece "+(white?"white-piece":"black-piece")} viewBox="0 0 32 34" aria-hidden="true"><defs><linearGradient id={`${gradientId}-white`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fffef8"/><stop offset="1" stopColor="#c9c8c0"/></linearGradient><linearGradient id={`${gradientId}-black`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#69717b"/><stop offset="1" stopColor="#171c23"/></linearGradient></defs>{shape}</svg>;
}

const levels = [
  { name:"Очень легко", skill:0, depth:5 },
  { name:"Легко", skill:2, depth:7 },
  { name:"Ниже среднего", skill:4, depth:9 },
  { name:"Средне", skill:7, depth:11 },
  { name:"Выше среднего", skill:10, depth:13 },
  { name:"Сложно", skill:13, depth:15 },
  { name:"Очень сложно", skill:16, depth:18 },
  { name:"Максимум", skill:20, depth:22 }
];

function restoreGame(row: OnlineGame) {
  const game = new Chess();
  for (const uci of row.moves || []) {
    try {
      game.move({
        from: uci.slice(0,2) as Square,
        to: uci.slice(2,4) as Square,
        ...(uci.length > 4 ? { promotion: uci[4] } : {})
      });
    } catch {
      // The persisted FEN below remains the authoritative visible position.
      break;
    }
  }
  if (game.fen() !== row.fen) {
    try { game.load(row.fen); } catch { /* Keep the replayed position if a row is malformed. */ }
  }
  return game;
}

export default function ChessPage() {
  const game = useRef(new Chess());
  const worker = useRef<Worker | null>(null);
  const modeRef = useRef<GameMode>("computer");
  const engineFen = useRef("");
  const engineBusy = useRef(false);
  const filesInput = useRef<HTMLInputElement>(null);
  const [fen, setFen] = useState(game.current.fen());
  const [selected, setSelected] = useState<Square | null>(null);
  const [targets, setTargets] = useState<Square[]>([]);
  const [notice, setNotice] = useState("Выбери соперника и начни партию.");
  const [history, setHistory] = useState<string[]>([]);
  const [mode, setMode] = useState<GameMode>("computer");
  const [level, setLevel] = useState(3);
  const [engineReady, setEngineReady] = useState(false);
  const [engineThinking, setEngineThinking] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [engineWake, setEngineWake] = useState(0);
  const [onlineGame, setOnlineGame] = useState<OnlineGame | null>(null);
  const [userId, setUserId] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [promotionChoice, setPromotionChoice] = useState<{from:Square;to:Square}|null>(null);
  const current = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => current.board(), [current]);
  const isOnlinePlayerTurn = !!onlineGame && (
    (current.turn() === "w" && onlineGame.white_id === userId) ||
    (current.turn() === "b" && onlineGame.black_id === userId)
  );

  const refresh = useCallback((message?: string) => {
    const nextFen = game.current.fen();
    setFen(nextFen);
    setHistory(game.current.history());
    setSelected(null);
    setTargets([]);
    setPromotionChoice(null);
    if (message) { setNotice(message); return; }
    if (game.current.isCheckmate()) setNotice("Мат. Победили " + (game.current.turn() === "w" ? "чёрные" : "белые") + ".");
    else if (game.current.isDraw()) setNotice("Ничья.");
    else if (game.current.isCheck()) setNotice("Шах! Ход " + (game.current.turn() === "w" ? "белых" : "чёрных") + ".");
    else setNotice("Ход " + (game.current.turn() === "w" ? "белых" : "чёрных") + ".");
  }, []);

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id || ""));
  }, []);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  // Stockfish is loaded only for computer games; leaving this mode releases the worker.
  useEffect(() => {
    if (mode !== "computer") {
      worker.current?.terminate();
      worker.current = null;
      engineBusy.current = false;
      setEngineReady(false);
      setEngineThinking(false);
      return;
    }
    if (worker.current) return;

    let active = true;
    let readyTimer: number | null = null;
    try {
      const engine = new Worker("/stockfish/stockfish-19-lite-single.js", { name: "Stockfish 19" });
      worker.current = engine;
      engine.onmessage = (event: MessageEvent<string>) => {
        if (!active) return;
        const messages = String(event.data ?? "").split(/\r?\n/).map(item => item.trim()).filter(Boolean);
        for (const line of messages) {
          if (line === "uciok") {
            engine.postMessage("isready");
            continue;
          }
          if (line === "readyok") {
            if (readyTimer !== null) window.clearTimeout(readyTimer);
            readyTimer = null;
            setEngineReady(true);
            setEngineError("");
            continue;
          }
          if (!line.startsWith("bestmove")) continue;

          engineBusy.current = false;
          setEngineThinking(false);
          const move = line.split(/\s+/)[1];
          if (modeRef.current !== "computer") continue;
          if (!move || move === "(none)" || game.current.fen() !== engineFen.current) {
            if (game.current.turn() === "b" && !game.current.isGameOver()) {
              setEngineWake(value => value + 1);
            }
            continue;
          }
          try {
            game.current.move({
              from: move.slice(0,2) as Square,
              to: move.slice(2,4) as Square,
              ...(move.length > 4 ? { promotion: move[4] } : {})
            });
            refresh();
          } catch {
            setEngineError("Stockfish вернул некорректный ход. Перезапусти партию.");
          }
        }
      };
      engine.onerror = () => {
        engineBusy.current = false;
        setEngineReady(false);
        setEngineThinking(false);
        setEngineError("Не удалось загрузить Stockfish. Проверь, что файлы движка опубликованы.");
      };
      engine.onmessageerror = () => {
        engineBusy.current = false;
        setEngineReady(false);
        setEngineThinking(false);
        setEngineError("Браузер не смог прочитать ответ Stockfish.");
      };
      readyTimer = window.setTimeout(() => {
        if (active) {
          setEngineError("Stockfish не ответил при запуске. Обнови страницу и попробуй снова.");
        }
      }, 15000);
      engine.postMessage("uci");
    } catch {
      engineBusy.current = false;
      setEngineError("Браузер не смог запустить Stockfish.");
    }
    return () => {
      active = false;
      if (readyTimer !== null) window.clearTimeout(readyTimer);
      worker.current?.terminate();
      worker.current = null;
      engineBusy.current = false;
      setEngineReady(false);
      setEngineThinking(false);
    };
  }, [mode, refresh]);

  useEffect(() => {
    if (mode !== "computer" || current.turn() !== "b" || current.isGameOver() || !engineReady || engineBusy.current || !worker.current) return;
    // A short pause makes the engine's reply feel like a deliberate move, not an instant jump.
    const replyTimer = window.setTimeout(() => {
      if (modeRef.current !== "computer" || game.current.fen() !== fen || !worker.current || engineBusy.current) return;
      engineBusy.current = true;
      setEngineThinking(true);
      setEngineError("");
      engineFen.current = fen;
      const selectedLevel = levels[level];
      worker.current.postMessage("setoption name Skill Level value " + selectedLevel.skill);
      worker.current.postMessage("position fen " + fen);
      worker.current.postMessage("go depth " + selectedLevel.depth);
    }, 750);
    return () => window.clearTimeout(replyTimer);
  }, [mode, fen, current, engineReady, level, engineWake]);

  const loadOnlineGame = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("chess_games").select("*").eq("id", id).single();
    if (error || !data) { setNotice("Не удалось загрузить онлайн-партию: " + (error?.message || "игра не найдена")); return; }
    const row = data as OnlineGame;
    setOnlineGame(row);
    game.current = restoreGame(row);
    setFen(game.current.fen());
    setHistory(game.current.history());
    setSelected(null);
    setTargets([]);
    setPromotionChoice(null);
    setNotice(row.status === "waiting" ? "Комната создана. Ждём второго игрока." : row.status === "finished" ? (row.result || "Партия завершена.") : "Онлайн-партия подключена. Ход " + (row.turn === "w" ? "белых." : "чёрных."));
  }, []);

  useEffect(() => {
    if (mode !== "online" || !onlineGame || !supabase) return;
    const channel = supabase.channel("chess-game-" + onlineGame.id)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "chess_games", filter: "id=eq." + onlineGame.id
      }, (payload) => {
        if (payload.eventType === "DELETE") { setOnlineGame(null); setNotice("Комната была удалена."); return; }
        const row = payload.new as OnlineGame;
        setOnlineGame(row);
        game.current = restoreGame(row);
        setFen(game.current.fen());
        setHistory(game.current.history());
        setSelected(null);
        setTargets([]);
        setPromotionChoice(null);
        if (row.status === "active") setNotice("Онлайн-партия · ход " + (row.turn === "w" ? "белых." : "чёрных."));
        if (row.status === "finished") setNotice(row.result || "Партия завершена.");
        if (row.status === "waiting" && row.black_id) setNotice("Соперник подключился. Можно начинать.");
      }).subscribe();
    return () => { void supabase!.removeChannel(channel); };
  }, [mode, onlineGame?.id]);

  const createOnlineGame = async () => {
    if (!supabase || !userId) { setNotice("Для онлайн-игры войди в аккаунт."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("create_chess_game");
    if (error || !data) { setNotice("Не удалось создать комнату: " + (error?.message || "ошибка")); setBusy(false); return; }
    setMode("online");
    await loadOnlineGame(data as string);
    setBusy(false);
  };

  const joinOnlineGame = async (codeOverride?: string) => {
    if (!supabase || !userId) { setNotice("Для онлайн-игры войди в аккаунт."); return; }
    const code = (codeOverride || inviteCode).trim().toUpperCase();
    if (!code) { setNotice("Введи код комнаты."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("join_chess_game", { p_invite_code: code });
    if (error || !data) { setNotice("Не удалось присоединиться: " + (error?.message || "комната не найдена")); setBusy(false); return; }
    setMode("online");
    await loadOnlineGame(data as string);
    setBusy(false);
  };

  useEffect(() => {
    if (!userId || !supabase) return;
    const invite = new URLSearchParams(window.location.search).get("invite");
    if (invite && mode !== "online" && !onlineGame) {
      setInviteCode(invite);
      void joinOnlineGame(invite);
    }
    // Run once after authentication; invite-code links are a convenience entry point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const playMove = async (from: Square, to: Square, promotion: "q"|"r"|"b"|"n" = "q") => {
    if (current.isGameOver()) return;
    if (mode === "computer" && current.turn() === "b") return;
    if (mode === "online" && (!onlineGame || onlineGame.status !== "active" || !isOnlinePlayerTurn)) {
      setNotice(onlineGame?.status === "waiting" ? "Отправь ссылку сопернику и дождись подключения." : "Сейчас ход не за тобой.");
      return;
    }
    const previousFen = game.current.fen();
    let played;
    try { played = game.current.move({ from, to, promotion }); }
    catch { return; }
    if (!played) return;
    const nextFen = game.current.fen();
    const uci = played.from + played.to + (played.promotion || "");
    const isFinished = game.current.isGameOver();
    const result = game.current.isCheckmate()
      ? "Мат. Победили " + (game.current.turn() === "w" ? "чёрные." : "белые.")
      : "Ничья.";
    if (mode === "online" && onlineGame && supabase) {
      setBusy(true);
      const { error } = await supabase.rpc("submit_chess_move", {
        p_game_id: onlineGame.id,
        p_expected_fen: previousFen,
        p_next_fen: nextFen,
        p_move: uci,
        p_next_turn: game.current.turn(),
        p_finished: isFinished,
        p_result: result
      });
      if (error) {
        game.current = new Chess(previousFen);
        setFen(previousFen);
        await loadOnlineGame(onlineGame.id);
        setNotice("Ход не принят сервером: " + error.message);
        setBusy(false);
        return;
      }
      setOnlineGame({ ...onlineGame, fen: nextFen, turn: game.current.turn(), moves: [...onlineGame.moves, uci], last_move: uci, status: isFinished ? "finished" : "active", result: isFinished ? result : null });
      refresh(isFinished ? result : "Ход отправлен сопернику.");
      setBusy(false);
      return;
    }
    refresh();
  };

  function clickSquare(square: Square) {
    if (busy || engineThinking || current.isGameOver()) return;
    if (selected && targets.includes(square)) {
      const promotionMoves = game.current.moves({ square: selected, verbose: true }).filter(move => move.to === square && "promotion" in move && !!move.promotion);
      if (promotionMoves.length) {
        setPromotionChoice({ from: selected, to: square });
        return;
      }
      void playMove(selected, square);
      return;
    }
    const piece = game.current.get(square);
    if (piece && piece.color === game.current.turn()) {
      if (mode === "computer" && piece.color === "b") return;
      if (mode === "online" && !isOnlinePlayerTurn) return;
      if (selected === square) {
        setSelected(null);
        setTargets([]);
        return;
      }
      setSelected(square);
      setTargets(game.current.moves({ square, verbose: true }).map(move => move.to));
    } else { setSelected(null); setTargets([]); }
  }

  function stopEngineSearch() {
    if (modeRef.current !== "computer" || !engineBusy.current || !worker.current) return;
    engineFen.current = "";
    try { worker.current.postMessage("stop"); } catch { /* The worker may be shutting down. */ }
    setEngineThinking(false);
  }

  function changeLevel(nextLevel: number) {
    stopEngineSearch();
    setLevel(nextLevel);
  }

  function undo() {
    if (mode === "online") return;
    stopEngineSearch();
    const plies = mode === "computer" && game.current.history().length >= 2 ? 2 : 1;
    let changed = false;
    for (let i = 0; i < plies; i++) changed = !!game.current.undo() || changed;
    if (changed) refresh("Последний ход отменён.");
  }

  function resetLocal(targetMode: GameMode = mode) {
    stopEngineSearch();
    game.current = new Chess();
    setOnlineGame(null);
    setFen(game.current.fen());
    setHistory([]);
    setSelected(null);
    setTargets([]);
    setPromotionChoice(null);
    setNotice(targetMode === "computer" ? "Новая партия против Stockfish." : "Новая локальная партия. Белые начинают.");
  }

  const copyInvite = async () => {
    if (!onlineGame) return;
    const link = window.location.origin + "/games/chess?invite=" + onlineGame.invite_code;
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setNotice("Ссылка: " + link); }
  };

  const playerColor = onlineGame?.white_id === userId ? "w" : onlineGame?.black_id === userId ? "b" : null;
  const sideName = mode === "online" ? (playerColor === "w" ? "Ты играешь белыми" : playerColor === "b" ? "Ты играешь чёрными" : "Создатель комнаты") : mode === "computer" ? "Ты — белые · Stockfish — чёрные" : "Два игрока за одним устройством";
  const status = current.isCheckmate() ? "Мат" : current.isDraw() ? "Ничья" : current.isCheck() ? "Шах" : current.turn() === "w" ? "Ход белых" : "Ход чёрных";
  const displayHistory = Array.from({ length: Math.ceil(history.length / 2) }, (_, index) => ({
    number: index + 1, white: history[index * 2], black: history[index * 2 + 1] || ""
  }));

  return (
    <main className="tool-page chess-app-page">
      <header className="tool-topbar">
        <a className="tool-brand" href="/games"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a>
        <nav><a href="/games">Все игры</a><a href="/feed">Лента</a></nav>
      </header>
      <section className="tool-content chess-content">
        <div className="tool-eyebrow">THE DOUBLE / PLAY</div>
        <div className="chess-heading">
          <div><h1>Шахматы</h1><p className="tool-intro">Играй с Stockfish, с другом на одном устройстве или онлайн по ссылке.</p></div>
          <a className="tool-secondary" href="/games">← Игры</a>
        </div>
        <div className="chess-mode-tabs" role="group" aria-label="Режим игры">
          <button type="button" aria-pressed={mode === "computer"} className={mode === "computer" ? "active" : ""} onClick={() => { setMode("computer"); setOnlineGame(null); resetLocal("computer"); }}><ChessModeIcon type="engine"/><span>Stockfish</span></button>
          <button type="button" aria-pressed={mode === "online"} className={mode === "online" ? "active" : ""} onClick={() => setMode("online")}><ChessModeIcon type="online"/><span>Онлайн</span></button>
          <button type="button" aria-pressed={mode === "local"} className={mode === "local" ? "active" : ""} onClick={() => { setMode("local"); setOnlineGame(null); resetLocal("local"); }}><ChessModeIcon type="local"/><span>За одним экраном</span></button>
        </div>
        {mode === "computer" && <div className="chess-engine-settings">
          <label>Сила Stockfish
            <select value={level} onChange={event => changeLevel(Number(event.target.value))}>
              {levels.map((item,index) => <option key={item.name} value={index}>{index + 1}/8 · {item.name}</option>)}
            </select>
          </label>
          <span className="chess-engine-state">{engineError || (engineReady ? "Stockfish 19 · готов" : "Загрузка движка…")}</span>
        </div>}
        {mode === "online" && <div className="chess-online-tools">
          <button className="tool-primary" onClick={createOnlineGame} disabled={busy || !userId}>＋ Создать комнату</button>
          <form onSubmit={event => { event.preventDefault(); void joinOnlineGame(); }}>
            <input value={inviteCode} onChange={event => setInviteCode(event.target.value.toUpperCase())} maxLength={16} placeholder="Код приглашения"/>
            <button className="tool-secondary" disabled={busy || !inviteCode.trim() || !userId}>Войти</button>
          </form>
          {onlineGame && <div className="chess-invite-box">
            <span><small>Код для соперника</small><strong>{onlineGame.invite_code}</strong></span>
            <button className="tool-secondary" onClick={copyInvite}>{copied ? "Скопировано" : "Копировать ссылку"}</button>
          </div>}
          {!userId && <p>Для онлайн-матчей войди в аккаунт.</p>}
        </div>}
        <div className="chess-layout">
          <div className="chess-board-wrap">
            <div className="chess-player-strip"><span className="chess-player-avatar dark-avatar">{mode === "computer" ? <ChessPiece type="p" color="b"/> : onlineGame?.black_id ? <ChessPiece type="p" color="b"/> : "?"}</span><span><strong>{mode === "computer" ? "Stockfish 19" : mode === "online" && playerColor === "b" ? "Белые" : "Чёрные"}</strong><small>{mode === "computer" ? levels[level].name : mode === "online" ? onlineGame?.black_id ? (playerColor === "b" ? "Соперник подключён" : "Ты играешь белыми") : "Ожидание игрока" : "Чёрные фигуры"}</small></span></div>
            <div className="chess-board" role="grid" aria-label="Шахматная доска">{(mode === "online" && playerColor === "b" ? board.slice().reverse() : board).flatMap((rank,row) => (mode === "online" && playerColor === "b" ? rank.slice().reverse() : rank).map((piece,col) => {
              const flipped = mode === "online" && playerColor === "b";
              const square = (files[flipped ? 7-col : col] + (flipped ? row+1 : 8-row)) as Square;
              const dark = (row + col) % 2 === 1;
              const target = targets.includes(square);
              return <button key={square} type="button" role="gridcell" aria-label={square} className={"chess-square " + (dark ? "dark" : "light") + (selected === square ? " selected" : "") + (target ? " target" : "")} onClick={() => clickSquare(square)}>
                {piece && <ChessPiece type={piece.type} color={piece.color}/>}
                {target && !piece && <span className="chess-dot"/>}{target && piece && <span className="chess-capture"/>}
                {col === 0 && <small className="chess-rank">{flipped ? row+1 : 8-row}</small>}{row === 7 && <small className="chess-file">{files[flipped ? 7-col : col]}</small>}
              </button>;
            }))}</div>
            <div className="chess-player-strip"><span className="chess-player-avatar light-avatar"><ChessPiece type="p" color="w"/></span><span><strong>{mode === "computer" ? "Ты" : mode === "online" && playerColor === "b" ? "Чёрные" : "Белые"}</strong><small>{mode === "online" ? playerColor === "b" ? "Ты играешь чёрными" : "Создатель комнаты" : "Белые фигуры"}</small></span></div>
          </div>
          <aside className="chess-panel">
            <div className="chess-turn"><span className={"turn-indicator " + (current.turn() === "w" ? "white-turn" : "black-turn")}/><strong>{onlineGame?.status === "waiting" ? "Ждём соперника" : status}</strong></div>
            <p className="chess-notice">{notice}</p>
            {promotionChoice && <div className="chess-promotion-picker">
              <strong>Выбери фигуру для превращения</strong>
              <div>
                {(["q","r","b","n"] as const).map(piece => <button key={piece} type="button" onClick={() => { const choice = promotionChoice; if (!choice) return; setPromotionChoice(null); void playMove(choice.from, choice.to, piece); }}>{({q:"Ферзь",r:"Ладья",b:"Слон",n:"Конь"})[piece]}</button>)}
                <button type="button" onClick={() => setPromotionChoice(null)}>Отмена</button>
              </div>
            </div>}
            <small className="chess-player-caption">{sideName}</small>
            {mode === "computer" && engineThinking && <p className="chess-thinking">Stockfish думает…</p>}
            {current.isGameOver() && <p className="chess-result">{current.isCheckmate() ? "Партия завершена матом" : "Партия завершена вничью"}</p>}
            <div className="chess-controls">
              {mode !== "online" && <button className="tool-secondary" onClick={undo} disabled={!history.length}>↶ Отменить ход</button>}
              <button className="tool-primary" onClick={mode === "online" ? createOnlineGame : () => resetLocal()} disabled={busy || (mode === "online" && !userId)}>{mode === "online" ? "Новая комната" : "Новая партия"}</button>
            </div>
            <h3>История ходов</h3>
            <div className="chess-history">{displayHistory.length ? displayHistory.map(item => <div key={item.number}><b>{item.number}.</b><span>{item.white}</span><span>{item.black}</span></div>) : <small>Ходы появятся здесь</small>}</div>
            <small className="chess-footnote">{mode === "online" ? "Ходы синхронизируются между участниками в реальном времени." : mode === "computer" ? "Движок работает прямо в браузере. Уровень можно менять до и во время партии." : "Локальная партия для двух игроков на одном устройстве."}</small>
          </aside>
        </div>
      </section>
    </main>
  );
}
