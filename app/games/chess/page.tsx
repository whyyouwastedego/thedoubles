"use client";
import { useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import DoubleLogo from "../../../components/brand/DoubleLogo";
const files="abcdefgh";
const glyph:Record<string,string>={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
export default function ChessPage(){
 const game=useRef(new Chess());
 const [fen,setFen]=useState(game.current.fen());
 const [selected,setSelected]=useState<Square|null>(null);
 const [targets,setTargets]=useState<Square[]>([]);
 const [notice,setNotice]=useState("Белые начинают");
 const [history,setHistory]=useState<string[]>([]);
 const current=new Chess(fen);
 const board=useMemo(()=>new Chess(fen).board(),[fen]);
 function refresh(message?:string){
  setFen(game.current.fen());setHistory(game.current.history());setSelected(null);setTargets([]);
  if(message){setNotice(message);return;}
  if(game.current.isCheckmate())setNotice("Мат. Победили "+(game.current.turn()==="w"?"чёрные":"белые")+".");
  else if(game.current.isDraw())setNotice("Ничья.");
  else if(game.current.isCheck())setNotice("Шах! Ход "+(game.current.turn()==="w"?"белых":"чёрных")+".");
  else setNotice("Ход "+(game.current.turn()==="w"?"белых":"чёрных")+".");
 }
 function clickSquare(square:Square){
  if(current.isGameOver())return;
  if(selected&&targets.includes(square)){
   try{game.current.move({from:selected,to:square,promotion:"q"});refresh();return;}catch{}
  }
  const piece=game.current.get(square);
  if(piece&&piece.color===game.current.turn()){
   setSelected(square);setTargets(game.current.moves({square,verbose:true}).map(move=>move.to));
  }else{setSelected(null);setTargets([]);}
 }
 function undo(){if(game.current.undo())refresh("Последний ход отменён.");}
 function reset(){game.current=new Chess();setFen(game.current.fen());setHistory([]);setSelected(null);setTargets([]);setNotice("Новая партия. Белые начинают.");}
 return <main className="tool-page"><header className="tool-topbar"><a className="tool-brand" href="/games"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/games">Все игры</a><a href="/feed">Лента</a></nav></header>
 <section className="tool-content chess-content"><div className="tool-eyebrow">THE DOUBLE / GAMES</div><div className="chess-heading"><div><h1>Шахматы</h1><p className="tool-intro">Классические правила. Выбери фигуру, затем клетку для хода.</p></div><a className="tool-secondary" href="/games">← Игры</a></div>
 <div className="chess-layout"><div className="chess-board" role="grid" aria-label="Шахматная доска">{board.flatMap((rank,row)=>rank.map((piece,col)=>{
  const square=(files[col]+(8-row)) as Square, dark=(row+col)%2===1, target=targets.includes(square);
  return <button key={square} type="button" role="gridcell" aria-label={square} className={"chess-square "+(dark?"dark":"light")+(selected===square?" selected":"")+(target?" target":"")} onClick={()=>clickSquare(square)}>
   {piece&&<span className={"chess-piece "+(piece.color==="w"?"white-piece":"black-piece")}>{glyph[piece.color+piece.type]}</span>}
   {target&&!piece&&<span className="chess-dot"/>}{target&&piece&&<span className="chess-capture"/>}
   {col===0&&<small className="chess-rank">{8-row}</small>}{row===7&&<small className="chess-file">{files[col]}</small>}
  </button>;
 }))}</div>
 <aside className="chess-panel"><div className="chess-turn"><span className={"turn-indicator "+(current.turn()==="w"?"white-turn":"black-turn")}/><strong>{current.turn()==="w"?"Ход белых":"Ход чёрных"}</strong></div><p className="chess-notice">{notice}</p>
 {current.isGameOver()&&<p className="chess-result">Партия завершена</p>}
 <div className="chess-controls"><button className="tool-secondary" onClick={undo} disabled={!history.length}>↶ Отменить ход</button><button className="tool-primary" onClick={reset}>Новая партия</button></div>
 <h3>История ходов</h3><div className="chess-history">{history.length?Array.from({length:Math.ceil(history.length/2)},(_,i)=><div key={i}><b>{i+1}.</b> {history[i*2]} <span>{history[i*2+1]||""}</span></div>):<small>Ходы появятся здесь</small>}</div>
 <small className="chess-footnote">Локальная партия для двух игроков за одним устройством. Онлайн-матчи и часы можно добавить следующим этапом.</small>
 </aside></div></section></main>;
}
