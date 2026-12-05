"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import DoubleLogo from "../../../components/brand/DoubleLogo";
import { supabase } from "../../../lib/supabase";
import "./chess.css";

const files = "abcdefgh";
const glyph: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟"
};
type Mode = "local" | "computer" | "online";
type ChessGameRow = {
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
};
type PlayerProfile = { user_id: string; username: string; display_name: string; avatar_url: string | null };

const INITIAL_FEN = new Chess().fen();

function gameResult(game: Chess) {
  if (game.isCheckmate()) return "Мат. Победили " + (game.turn() === "w" ? "чёрные" : "белые") + ".";
  if (game.isStalemate()) return "Пат — ничья.";
  if (game.isThreefoldRepetition()) return "Ничья — троекратное повторение позиции.";
  if (game.isInsufficientMaterial()) return "Ничья — недостаточно материала.";
  if (game.isDraw()) return "Ничья.";
  return "";
}

export default function ChessPage() {
  const [mode, setMode] = useState<Mode>("local");
  const [fen, setFen] = useState(INITIAL_FEN);
  const [selected, setSelected] = useState<Square | null>(null);
  const [targets, setTargets] = useState<Square[]>([]);
  const [notice, setNotice] = useState("Белые начинают");
  const [history, setHistory] = useState<string[]>([]);
  const [engineLevel, setEngineLevel] = useState(8);
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [onlineGameId, setOnlineGameId] = useState<string | null>(null);
  const [onlineGame, setOnlineGame] = useState<ChessGameRow | null>(null);
  const [inviteInput, setInviteInput] = useState("");
  const [profiles, setProfiles] = useState<Record<string, PlayerProfile>>({});
  const [engineError, setEngineError] = useState("");
  const workerRef = useRef<Worker | null>(null);
  const engineReadyRef = useRef(false);
  const pendingFenRef = useRef<string | null>(null);
  const engineLevelRef = useRef(engineLevel);

  const current = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => current.board(), [current]);
  engineLevelRef.current = engineLevel;

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id || null));
    const params = new URLSearchParams(window.location.search);
    const invite = params.get("invite");
    const gameId = params.get("game");
    if (invite) {
      setInviteInput(invite.toUpperCase());
      setMode("online");
      setNotice("Вас пригласили в онлайн-партию. Нажмите «Присоединиться».");
    }
    if (gameId) {
      setMode("online");
      setOnlineGameId(gameId);
    }
  }, []);

  const loadOnlineGame = useCallback(async (id: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("chess_games").select("*").eq("id", id).single();
    if (error || !data) {
      setNotice("Не удалось открыть партию: " + (error?.message || "игра не найдена"));
      return;
    }
    const row = data as ChessGameRow;
    setOnlineGame(row);
    setFen(row.fen);
    setHistory(row.moves || []);
    setSelected(null);
    setTargets([]);
    const ids = [row.white_id, row.black_id].filter(Boolean) as string[];
    if (ids.length) {
      const { data: people } = await supabase.from("profiles")
        .select("user_id,username,display_name,avatar_url").in("user_id", ids);
      const map: Record<string, PlayerProfile> = {};
      (people || []).forEach(person => { map[person.user_id] = person as PlayerProfile; });
      setProfiles(map);
    }
    if (row.status === "waiting") setNotice("Ожидаем второго игрока. Отправьте ему ссылку или код приглашения.");
    else if (row.status === "finished") setNotice(row.result || "Партия завершена.");
    else setNotice("Онлайн-партия активна.");
  }, []);

  useEffect(() => {
    if (mode !== "online" || !onlineGameId || !supabase) return;
    void loadOnlineGame(onlineGameId);
    const channel = supabase.channel("chess-game-" + onlineGameId)
      .on("postgres_changes", {
        event: "*", schema: "public", table: "chess_games", filter: "id=eq." + onlineGameId
      }, payload => {
        const next = payload.new as ChessGameRow;
        if (next?.id) {
          setOnlineGame(next);
          setFen(next.fen);
          setHistory(next.moves || []);
          if (next.status === "finished") setNotice(next.result || "Партия завершена.");
          else if (next.status === "active") setNotice("Онлайн-партия активна.");
        }
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [mode, onlineGameId, loadOnlineGame]);

  useEffect(() => {
    if (mode !== "computer") {
      workerRef.current?.terminate();
      workerRef.current = null;
      engineReadyRef.current = false;
      pendingFenRef.current = null;
      setThinking(false);
      return;
    }
    let active = true;
    try {
      const worker = new Worker("/stockfish/stockfish-19-lite-single.js");
      workerRef.current = worker;
      worker.onmessage = event => {
        const line = String(event.data || "").trim();
        if (line === "uciok") {
          worker.postMessage("setoption name Threads value 1");
          worker.postMessage("isready");
        } else if (line === "readyok") {
          engineReadyRef.current = true;
          const pending = pendingFenRef.current;
          if (pending) {
            pendingFenRef.current = null;
            worker.postMessage("setoption name Skill Level value " + engineLevelRef.current);
            worker.postMessage("position fen " + pending);
            worker.postMessage("go movetime " + Math.round(220 + engineLevelRef.current * 65));
          }
        } else if (line.startsWith("bestmove ")) {
          const uci = line.split(/\s+/)[1];
          if (!uci || uci === "(none)" || uci === "0000") {
            setThinking(false);
            return;
          }
          const position = pendingFenRef.current;
          const from = uci.slice(0, 2) as Square;
          const to = uci.slice(2, 4) as Square;
          const promotion = (uci[4] || "q") as "q" | "r" | "b" | "n";
          if (position) {
            const next = new Chess(position);
            try {
              next.move({ from, to, promotion });
              if (active) {
                setFen(next.fen());
                setHistory(next.history());
                setNotice(gameResult(next) || "Stockfish сделал ход. Ваш ход.");
              }
            } catch {
              if (active) setNotice("Stockfish вернул неподходящий ход. Начните новую партию.");
            }
          }
          setThinking(false);
        }
      };
      worker.onerror = () => {
        if (active) {
          setEngineError("Не удалось запустить Stockfish. Обновите страницу и попробуйте ещё раз.");
          setThinking(false);
        }
      };
      worker.postMessage("uci");
    } catch {
      setEngineError("Браузер не смог запустить Stockfish WebAssembly.");
    }
    return () => {
      active = false;
      workerRef.current?.terminate();
      workerRef.current = null;
      engineReadyRef.current = false;
    };
  }, [mode]);

  const resetLocal = useCallback((nextMode: Mode = mode) => {
    setMode(nextMode);
    setFen(INITIAL_FEN);
    setHistory([]);
    setSelected(null);
    setTargets([]);
    setThinking(false);
    setNotice(nextMode === "computer" ? "Вы играете белыми. Stockfish ждёт вашего хода." : "Новая партия. Белые начинают.");
    setEngineError("");
  }, [mode]);

  function startEngine(position: string) {
    const worker = workerRef.current;
    if (!worker) {
      pendingFenRef.current = position;
      setNotice("Запускаем Stockfish…");
      return;
    }
    if (!engineReadyRef.current) {
      pendingFenRef.current = position;
      return;
    }
    worker.postMessage("setoption name Skill Level value " + engineLevelRef.current);
    worker.postMessage("position fen " + position);
    worker.postMessage("go movetime " + Math.round(220 + engineLevelRef.current * 65));
  }

  async function createOnlineGame() {
    if (!supabase || !userId) { setNotice("Войдите в аккаунт, чтобы играть онлайн."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("create_chess_game");
    if (error || !data) {
      setNotice("Не удалось создать партию: " + (error?.message || "ошибка"));
      setBusy(false);
      return;
    }
    const id = String(data);
    setOnlineGameId(id);
    setOnlineGame(null);
    setMode("online");
    window.history.replaceState({}, "", "/games/chess?game=" + encodeURIComponent(id));
    await loadOnlineGame(id);
    setBusy(false);
  }

  async function joinOnlineGame() {
    if (!supabase || !userId) { setNotice("Войдите в аккаунт, чтобы присоединиться."); return; }
    const code = inviteInput.trim().toUpperCase();
    if (!code) { setNotice("Введите код приглашения."); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("join_chess_game", { p_invite_code: code });
    if (error || !data) {
      setNotice("Не удалось присоединиться: " + (error?.message || "ошибка"));
      setBusy(false);
      return;
    }
    const id = String(data);
    setOnlineGameId(id);
    setMode("online");
    window.history.replaceState({}, "", "/games/chess?game=" + encodeURIComponent(id));
    await loadOnlineGame(id);
    setBusy(false);
  }

  async function copyInvite() {
    if (!onlineGame) return;
    const url = window.location.origin + "/games/chess?invite=" + onlineGame.invite_code;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Ссылка-приглашение скопирована.");
    } catch {
      setNotice("Код приглашения: " + onlineGame.invite_code);
    }
  }

  async function makeMove(from: Square, to: Square) {
    if (thinking || current.isGameOver()) return;
    const previousFen = current.fen();
    const next = new Chess(previousFen);
    let move;
    try { move = next.move({ from, to, promotion: "q" }); }
    catch { return; }
    if (!move) return;
    setSelected(null);
    setTargets([]);

    if (mode === "online") {
      if (!supabase || !onlineGame || !userId) return;
      const color = onlineGame.white_id === userId ? "w" : onlineGame.black_id === userId ? "b" : null;
      if (!color || color !== current.turn()) {
        setNotice("Сейчас ход соперника.");
        return;
      }
      setBusy(true);
      const terminal = gameResult(next);
      const nextTurn = next.turn();
      const { error } = await supabase.rpc("submit_chess_move", {
        p_game_id: onlineGame.id,
        p_expected_fen: previousFen,
        p_next_fen: next.fen(),
        p_move: move.from + move.to + (move.promotion || ""),
        p_next_turn: nextTurn,
        p_finished: Boolean(terminal),
        p_result: terminal || null
      });
      if (error) {
        setNotice("Ход не принят: " + error.message);
        await loadOnlineGame(onlineGame.id);
      } else {
        setFen(next.fen());
        setHistory([...history, move.from + move.to + (move.promotion || "")]);
        setNotice(terminal || "Ход отправлен сопернику.");
        await loadOnlineGame(onlineGame.id);
      }
      setBusy(false);
      return;
    }

    setFen(next.fen());
    setHistory(next.history());
    const terminal = gameResult(next);
    if (terminal) { setNotice(terminal); return; }
    if (mode === "computer") {
      setThinking(true);
      setNotice("Stockfish думает…");
      startEngine(next.fen());
    } else {
      setNotice("Ход " + (next.turn() === "w" ? "белых" : "чёрных") + ".");
    }
  }

  function clickSquare(square: Square) {
    if (busy || thinking || current.isGameOver()) return;
    if (mode === "online") {
      if (!onlineGame || onlineGame.status !== "active" || !userId) return;
      const myColor = onlineGame.white_id === userId ? "w" : onlineGame.black_id === userId ? "b" : null;
      if (!myColor || current.turn() !== myColor) return;
    } else if (mode === "computer" && current.turn() !== "w") return;

    if (selected && targets.includes(square)) {
      void makeMove(selected, square);
      return;
    }
    const piece = current.get(square);
    if (piece && piece.color === current.turn()) {
      setSelected(square);
      setTargets(current.moves({ square, verbose: true }).map(move => move.to));
    } else {
      setSelected(null);
      setTargets([]);
    }
  }

  function undo() {
    if (mode === "online") return;
    const next = new Chess(fen);
    if (!next.undo()) return;
    if (mode === "computer" && next.turn() === "b") next.undo();
    setFen(next.fen());
    setHistory(next.history());
    setSelected(null);
    setTargets([]);
    setNotice("Последний ход отменён.");
  }

  const myColor = onlineGame && userId
    ? onlineGame.white_id === userId ? "w" : onlineGame.black_id === userId ? "b" : null
    : null;
  const canPlayOnline = mode === "online" && onlineGame?.status === "active" && myColor === current.turn();
  const opponentId = onlineGame && userId ? (onlineGame.white_id === userId ? onlineGame.black_id : onlineGame.white_id) : null;
  const opponent = opponentId ? profiles[opponentId] : null;
  const myProfile = userId ? profiles[userId] : null;
  const onlineMoves = onlineGame?.moves || [];
  const currentResult = gameResult(current);
  const displayNotice = currentResult || (mode === "online" && onlineGame?.status === "waiting"
    ? "Ждём второго игрока"
    : mode === "online" && !canPlayOnline && onlineGame?.status === "active"
      ? "Ход соперника"
      : notice);

  return (
    <main className="chess-v2">
      <header className="chess-v2-topbar">
        <a href="/games" className="chess-v2-brand"><DoubleLogo style={{ height: 32, color: "var(--chrome)" }} /></a>
        <nav><a href="/games">Игры</a><a href="/feed">Лента</a><a href="/board">Доска</a></nav>
      </header>
      <section className="chess-v2-content">
        <div className="chess-v2-kicker">THE DOUBLE / PLAY</div>
        <div className="chess-v2-title-row">
          <div><h1>Шахматы</h1><p>Играй с человеком, против Stockfish или по ссылке с другом</p></div>
          <a className="chess-v2-back" href="/games">← Все игры</a>
        </div>

        <div className="chess-v2-modebar">
          <button className={mode === "local" ? "active" : ""} onClick={() => { setOnlineGameId(null); setOnlineGame(null); window.history.replaceState({}, "", "/games/chess"); resetLocal("local"); }}>На одном устройстве</button>
          <button className={mode === "computer" ? "active" : ""} onClick={() => { setOnlineGameId(null); setOnlineGame(null); window.history.replaceState({}, "", "/games/chess"); resetLocal("computer"); }}>Против Stockfish</button>
          <button className={mode === "online" ? "active" : ""} onClick={() => setMode("online")}>Онлайн-партия</button>
        </div>

        {mode === "online" && (
          <section className="chess-online-lobby">
            {!onlineGame && (
              <div className="chess-lobby-grid">
                <div className="chess-lobby-card">
                  <span className="chess-card-icon">♟</span><h2>Создать партию</h2>
                  <p>Создай комнату и отправь сопернику ссылку. Он займёт сторону чёрных.</p>
                  <button className="chess-primary" disabled={busy || !userId} onClick={() => void createOnlineGame()}>{busy ? "Создаём…" : "＋ Новая онлайн-партия"}</button>
                </div>
                <div className="chess-lobby-card">
                  <span className="chess-card-icon">↗</span><h2>Присоединиться</h2>
                  <p>Вставь код приглашения из ссылки, которую прислал соперник.</p>
                  <div className="chess-join-row"><input value={inviteInput} onChange={event => setInviteInput(event.target.value.toUpperCase())} placeholder="Код, например A1B2C3D4" maxLength={8}/><button className="chess-primary" disabled={busy || !inviteInput.trim() || !userId} onClick={() => void joinOnlineGame()}>Войти</button></div>
                </div>
              </div>
            )}
            {onlineGame && (
              <div className="chess-room-card">
                <div><span className="chess-room-live">{onlineGame.status === "active" ? "● LIVE" : onlineGame.status === "finished" ? "ЗАВЕРШЕНА" : "ОЖИДАНИЕ"}</span><strong>Онлайн-комната</strong><small>Код: {onlineGame.invite_code}</small></div>
                {onlineGame.status === "waiting" && onlineGame.white_id === userId && <button className="chess-secondary" onClick={() => void copyInvite()}>Скопировать приглашение ↗</button>}
                <button className="chess-secondary" onClick={() => { setOnlineGameId(null); setOnlineGame(null); window.history.replaceState({}, "", "/games/chess"); setFen(INITIAL_FEN); }}>Выйти из комнаты</button>
              </div>
            )}
          </section>
        )}

        {mode === "computer" && (
          <div className="chess-engine-settings">
            <div><strong>Сила Stockfish</strong><small>Уровень {engineLevel} из 20 · чем выше, тем точнее и быстрее отвечает движок</small></div>
            <input type="range" min="1" max="20" step="1" value={engineLevel} onChange={event => setEngineLevel(Number(event.target.value))}/>
            <span>{engineLevel <= 4 ? "Начальный" : engineLevel <= 8 ? "Любитель" : engineLevel <= 13 ? "Сильный" : engineLevel <= 17 ? "Эксперт" : "Максимум"}</span>
          </div>
        )}

        <div className="chess-v2-layout">
          <div className={"chess-v2-board-wrap" + (mode === "online" && myColor === "b" ? " rotate-board" : "")}>
            <div className="chess-v2-board" role="grid" aria-label="Шахматная доска">
              {Array.from({ length: 64 }, (_, index) => {
                const row = Math.floor(index / 8);
                const col = index % 8;
                const actualRow = mode === "online" && myColor === "b" ? 7 - row : row;
                const actualCol = mode === "online" && myColor === "b" ? 7 - col : col;
                const square = (files[actualCol] + (8 - actualRow)) as Square;
                const piece = board[actualRow][actualCol];
                const isDark = (actualRow + actualCol) % 2 === 1;
                const target = targets.includes(square);
                return (
                  <button key={square} type="button" role="gridcell" aria-label={square}
                    className={"chess-v2-square " + (isDark ? "dark" : "light") + (selected === square ? " selected" : "") + (target ? " target" : "")}
                    onClick={() => clickSquare(square)}>
                    {piece && <span className={"chess-v2-piece " + (piece.color === "w" ? "white-piece" : "black-piece")}>{glyph[piece.color + piece.type]}</span>}
                    {target && !piece && <span className="chess-v2-dot"/>}
                    {target && piece && <span className="chess-v2-capture"/>}
                    {col === 0 && <small className="chess-v2-rank">{8 - actualRow}</small>}
                    {row === 7 && <small className="chess-v2-file">{files[actualCol]}</small>}
                  </button>
                );
              })}
            </div>
            <div className="chess-board-caption">
              <span>{mode === "online" ? (myColor === "w" ? "Вы играете белыми" : "Вы играете чёрными") : mode === "computer" ? "Вы — белые · Stockfish — чёрные" : "Локальная партия · два игрока"}</span>
              <span>{current.isCheck() ? "♔ Шах" : current.isGameOver() ? "Партия завершена" : thinking ? "Stockfish думает…" : "♟ Классические правила"}</span>
            </div>
          </div>

          <aside className="chess-v2-panel">
            <div className="chess-player-card">
              <span className="chess-player-piece">♚</span>
              <div><strong>{mode === "online" ? opponent?.display_name || (onlineGame?.status === "waiting" ? "Ожидаем соперника" : "Соперник") : mode === "computer" ? "Stockfish 19" : "Чёрные"}</strong><small>{mode === "online" ? opponent ? "@" + opponent.username : "Подключение к комнате" : mode === "computer" ? "Движок · уровень " + engineLevel : "Игрок 2"}</small></div>
              <span className={"chess-turn-dot " + (current.turn() === "b" ? "is-active" : "")}/>
            </div>
            <div className="chess-status-strip"><span className={"chess-turn-dot " + (current.turn() === "w" ? "is-active" : "")}/><strong>{displayNotice}</strong></div>
            <div className="chess-player-card">
              <span className="chess-player-piece">♔</span>
              <div><strong>{mode === "online" ? myProfile?.display_name || "Вы" : mode === "computer" ? "Вы" : "Белые"}</strong><small>{mode === "online" ? myColor === "w" ? "Ваша сторона · белые" : "Ваша сторона · чёрные" : mode === "computer" ? "Игрок · белые" : "Игрок 1"}</small></div>
              <span className={"chess-turn-dot " + (current.turn() === "w" ? "is-active" : "")}/>
            </div>

            {mode === "online" && onlineGame?.status === "waiting" && <div className="chess-waiting-note">Отправьте приглашение другу. После входа второго игрока партия начнётся автоматически.</div>}
            <div className="chess-panel-actions">
              {mode !== "online" && <button className="chess-secondary" disabled={!history.length || thinking} onClick={undo}>↶ Отменить</button>}
              <button className="chess-primary" disabled={mode === "online" || thinking} onClick={() => resetLocal(mode)}>＋ Новая партия</button>
            </div>
            {thinking && <div className="chess-thinking"><span/> Stockfish анализирует позицию…</div>}
            {engineError && <p className="chess-error">{engineError}</p>}
            <div className="chess-move-list">
              <div className="chess-section-title"><strong>ХОДЫ</strong><span>{mode === "online" ? onlineMoves.length : history.length}</span></div>
              {(mode === "online" ? onlineMoves : history).length === 0
                ? <p className="chess-empty">Партия ещё не началась</p>
                : Array.from({ length: Math.ceil((mode === "online" ? onlineMoves : history).length / 2) }, (_, index) => {
                    const moves = mode === "online" ? onlineMoves : history;
                    return <div className="chess-move-row" key={index}><b>{index + 1}.</b><span>{moves[index * 2] || "—"}</span><span>{moves[index * 2 + 1] || ""}</span></div>;
                  })}
            </div>
            {mode === "computer" && <p className="chess-license-note">Stockfish 19 Lite работает локально в браузере через WebAssembly. Первый запуск загружает движок (~1,8 МБ).</p>}
          </aside>
        </div>
        <p className="chess-v2-notice" aria-live="polite">{engineError || notice}</p>
      </section>
    </main>
  );
}
