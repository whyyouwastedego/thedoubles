"use client";

import DoubleLogo from "../../components/brand/DoubleLogo";

export default function GamesPage() {
  return (
    <main className="tool-page games-hub-page">
      <header className="tool-topbar">
        <a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a>
        <nav><a href="/feed">Лента</a><a href="/board">Доска</a><a href="/chats">Сообщения</a></nav>
      </header>
      <section className="tool-content games-content">
        <div className="tool-eyebrow">THE DOUBLE / PLAY</div>
        <h1>Игровая комната</h1>
        <p className="tool-intro">Играй с друзьями или тренируйся против движка. Матчи и новые игры собраны здесь.</p>
        <div className="games-featured-grid">
          <a className="games-feature-card games-chess-card" href="/games/chess">
            <span className="games-feature-icon">♞</span>
            <span className="games-feature-copy"><small>СТРАТЕГИЯ · 2 ИГРОКА ИЛИ ИИ</small><strong>Шахматы</strong><span>Онлайн-комнаты по ссылке, партия за одним экраном или Stockfish 19 с восемью уровнями сложности.</span></span>
            <span className="games-feature-arrow">↗</span>
          </a>
          <div className="games-coming-card">
            <span className="games-feature-icon">◈</span>
            <span className="games-feature-copy"><small>СКОРО</small><strong>Другие игры</strong><span>Игровой раздел будет расширяться.</span></span>
          </div>
        </div>
      </section>
    </main>
  );
}
