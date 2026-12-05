"use client";

import { useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import DoubleLogo from "../../components/brand/DoubleLogo";

const files="abcdefgh";
const glyphs:Record<string,string>={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};

export default function GamesPage(){
  const game=useRef(new Chess());
  const [fen,setFen]=useState(game.current.fen());
  const [selected,setSelected]=useState<Square|null>(null);
  const [targets,setTargets]=useState<Square[]>([]);
  const [history,setHistory]=useState<string[]>([]);
  const [flipped,setFlipped]=useState(false);
  const [,refresh]=useState(0);
  const board=useMemo(()=>{const rows=game.current.board();return flipped?rows.slice().reverse().map(row=>row.slice().reverse()):rows;},[fen,flipped]);
  const status=game.current.isCheckmate()?"Мат — "+(game.current.turn()==="w"?"чёрные":"белые")+" победили":game.current.isDraw()?"Ничья":game.current.isCheck()?"Шах — ход "+(game.current.turn()==="w"?"белых":"чёрных"):"Ход "+(game.current.turn()==="w"?"белых":"чёрных");
  function clickSquare(square:Square){
    if(selected&&targets.includes(square)){
      try{const move=game.current.move({from:selected,to:square,promotion:"q"});if(move){setHistory(game.current.history());setFen(game.current.fen());setSelected(null);setTargets([]);return;}}catch{}
    }
    const piece=game.current.get(square);
    if(piece&&piece.color===game.current.turn()){
      setSelected(square);setTargets(game.current.moves({square,verbose:true}).map(move=>move.to as Square));
    }else{setSelected(null);setTargets([]);}
  }
  function reset(){game.current.reset();setFen(game.current.fen());setHistory([]);setSelected(null);setTargets([]);}
  function undo(){game.current.undo();setFen(game.current.fen());setHistory(game.current.history());setSelected(null);setTargets([]);}
  return <main className="tool-page games-page">
    <header className="tool-topbar"><a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/board">Доска</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content games-content">
      <div className="tool-eyebrow">THE DOUBLE / ARCADE</div><h1>Игры</h1><p className="tool-intro">Игровая комната The Double. Сейчас доступна шахматная доска с полными правилами.</p>
      <div className="games-layout">
        <section className="chess-card">
          <div className="chess-head"><div><strong>Шахматы</strong><span>{status}</span></div><span className={"chess-turn "+(game.current.turn()==="w"?"white":"black")}>{game.current.turn()==="w"?"Ход белых":"Ход чёрных"}</span></div>
          <div className="chess-board" role="grid" aria-label="Шахматная доска">
            {board.flatMap((row,r)=>row.map((piece,c)=>{
              const displayRow=flipped?7-r:r,displayCol=flipped?7-c:c;
              const square=(files[displayCol]+(8-displayRow)) as Square;
              const light=(displayRow+displayCol)%2===0;
              const isTarget=targets.includes(square),isSelected=selected===square;
              return <button key={square} type="button" role="gridcell" aria-label={square} className={"chess-square "+(light?"light":"dark")+(isSelected?" selected":"")+(isTarget?" target":"")} onClick={()=>clickSquare(square)}>
                {piece&&<span className={"chess-piece "+(piece.color==="w"?"white-piece":"black-piece")}>{glyphs[piece.color+piece.type]}</span>}
                {isTarget&&!piece&&<i/>}{isTarget&&piece&&<b/>}
                {c===0&&<small>{8-displayRow}</small>}{r===7&&<em>{files[displayCol]}</em>}
              </button>;
            }))}
          </div>
          <div className="chess-controls"><button className="tool-secondary" onClick={undo} disabled={!history.length}>← Отменить ход</button><button className="tool-secondary" onClick={()=>setFlipped(value=>!value)}>↻ Перевернуть</button><button className="tool-primary" onClick={reset}>Новая партия</button></div>
        </section>
        <aside className="chess-sidebar"><h2>Партия</h2><p className="chess-status">{status}</p><div className="chess-moves">{history.length?Array.from({length:Math.ceil(history.length/2)},(_,i)=><div key={i}><span>{i+1}.</span><strong>{history[i*2]}</strong><strong>{history[i*2+1]||"…"}</strong></div>):<p>Сделайте первый ход, чтобы начать партию.</p>}</div><p className="chess-hint">Нажмите на фигуру, затем на подсвеченное поле. Превращение пешки автоматически выполняется в ферзя. Игра локальная: два игрока ходят по очереди на одном устройстве.</p></aside>
      </div>
    </section>
  </main>;
}
