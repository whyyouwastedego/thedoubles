"use client";
import {useMemo,useState} from "react";
import DoubleLogo from "../../components/brand/DoubleLogo";
type Piece={side:"w"|"b";kind:"K"|"Q"|"R"|"B"|"N"|"P"}|null;
const initial:Piece[]=[
 {side:"b",kind:"R"},{side:"b",kind:"N"},{side:"b",kind:"B"},{side:"b",kind:"Q"},{side:"b",kind:"K"},{side:"b",kind:"B"},{side:"b",kind:"N"},{side:"b",kind:"R"},
 ...Array.from({length:8},()=>({side:"b",kind:"P"} as Piece)),...Array.from({length:32},()=>null),
 ...Array.from({length:8},()=>({side:"w",kind:"P"} as Piece)),
 {side:"w",kind:"R"},{side:"w",kind:"N"},{side:"w",kind:"B"},{side:"w",kind:"Q"},{side:"w",kind:"K"},{side:"w",kind:"B"},{side:"w",kind:"N"},{side:"w",kind:"R"}
];
const glyph:Record<string,string>={wK:"♔",wQ:"♕",wR:"♖",wB:"♗",wN:"♘",wP:"♙",bK:"♚",bQ:"♛",bR:"♜",bB:"♝",bN:"♞",bP:"♟"};
function legal(board:Piece[],from:number,to:number,turn:"w"|"b"){
 const p=board[from],target=board[to];if(!p||p.side!==turn||target?.side===turn||from===to)return false;
 const fx=from%8,fy=Math.floor(from/8),tx=to%8,ty=Math.floor(to/8),dx=tx-fx,dy=ty-fy,ax=Math.abs(dx),ay=Math.abs(dy);
 const clear=()=>{const sx=Math.sign(dx),sy=Math.sign(dy);let x=fx+sx,y=fy+sy;while(x!==tx||y!==ty){if(board[y*8+x])return false;x+=sx;y+=sy;}return true;};
 if(p.kind==="P"){const dir=p.side==="w"?-1:1,start=p.side==="w"?6:1;if(dx===0&&!target&&(dy===dir||(fy===start&&dy===2*dir&&!board[(fy+dir)*8+fx])))return true;return ax===1&&dy===dir&&!!target;}
 if(p.kind==="N")return(ax===1&&ay===2)||(ax===2&&ay===1);
 if(p.kind==="K")return ax<=1&&ay<=1;
 if(p.kind==="R")return(dx===0||dy===0)&&clear();
 if(p.kind==="B")return ax===ay&&clear();
 if(p.kind==="Q")return(dx===0||dy===0||ax===ay)&&clear();
 return false;
}
export default function GamesPage(){
 const [board,setBoard]=useState<Piece[]>(initial),[turn,setTurn]=useState<"w"|"b">("w"),[selected,setSelected]=useState<number|null>(null),[history,setHistory]=useState<string[]>([]),[flipped,setFlipped]=useState(false);
 const kingAlive=useMemo(()=>({w:board.some(p=>p?.side==="w"&&p.kind==="K"),b:board.some(p=>p?.side==="b"&&p.kind==="K")}),[board]);
 const status=!kingAlive.w?"Чёрные победили":!kingAlive.b?"Белые победили":("Ход "+(turn==="w"?"белых":"чёрных"));
 function clickSquare(index:number){if(selected===null){if(board[index]?.side===turn)setSelected(index);return;}if(selected===index){setSelected(null);return;}if(legal(board,selected,index,turn)){const next=[...board];const piece=next[selected];next[index]=piece;if(piece?.kind==="P"&&(Math.floor(index/8)===0||Math.floor(index/8)===7))next[index]={...piece,kind:"Q"};next[selected]=null;setBoard(next);setHistory(h=>[...h,(String.fromCharCode(97+selected%8))+(8-Math.floor(selected/8))+" → "+String.fromCharCode(97+index%8)+(8-Math.floor(index/8))]);setTurn(turn==="w"?"b":"w");}else if(board[index]?.side===turn)setSelected(index);else setSelected(null);}
 function reset(){setBoard(initial);setTurn("w");setSelected(null);setHistory([]);}
 const indices=Array.from({length:64},(_,i)=>i);if(flipped)indices.reverse();
 return <main className="tool-page"><header className="tool-topbar"><a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/tools">Все разделы</a></nav></header><section className="tool-content games-content"><div className="tool-eyebrow">THE DOUBLE / GAMES</div><h1>Игры</h1><p className="tool-intro">Игровое пространство. Сейчас доступна шахматная партия на одном устройстве.</p><div className="chess-layout"><div className="chess-main"><div className="chess-player">♚ Чёрные <span>{turn==="b"?"Ход":"Ожидание"}</span></div><div className="chess-board">{indices.map(index=>{const p=board[index];return <button type="button" key={index} onClick={()=>clickSquare(index)} className={"chess-square "+((Math.floor(index/8)+index%8)%2?"dark":"light")+(selected===index?" selected":"")} aria-label={"Клетка "+index}><span>{p?glyph[p.side+p.kind]:""}</span></button>;})}</div><div className="chess-player">♔ Белые <span>{turn==="w"?"Ход":"Ожидание"}</span></div></div><aside className="chess-panel"><div className="tool-eyebrow">ПАРТИЯ</div><h2>{status}</h2><p>Классические фигуры и поле 8×8. Выбирай фигуру, затем клетку назначения. Пешка автоматически превращается в ферзя на последней горизонтали.</p><div className="tool-actions"><button className="tool-primary" onClick={reset}>Новая партия</button><button className="tool-secondary" onClick={()=>setFlipped(x=>!x)}>Перевернуть доску</button></div><h3>История ходов</h3><ol className="chess-history">{history.map((move,i)=><li key={i}>{move}</li>)}</ol><small>Это первая локальная версия: пока без онлайн-матчмейкинга, часов, рокировки и проверки шаха.</small></aside></div></section></main>;
}
