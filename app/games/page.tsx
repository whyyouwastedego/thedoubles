"use client";
import DoubleLogo from "../../components/brand/DoubleLogo";
export default function GamesPage(){
 return <main className="tool-page"><header className="tool-topbar"><a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/board">Доска</a></nav></header>
 <section className="tool-content games-content"><div className="tool-eyebrow">THE DOUBLE / PLAY</div><h1>Игры</h1><p className="tool-intro">Игровая зона The Double. Выбери игру — остальные появятся позже.</p>
 <a className="game-card" href="/games/chess"><span className="game-card-art">♜ ♞ ♝ ♛</span><span><strong>Шахматы</strong><small>Классические правила · локальная партия на одном устройстве</small></span><span>↗</span></a>
 </section></main>;
}
