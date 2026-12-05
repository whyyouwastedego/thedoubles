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
        <div className="games-hero">
          <div className="games-hero-copy">
            <div className="tool-eyebrow">THE DOUBLE / PLAY</div>
            <h1>Игровая комната</h1>
            <p className="tool-intro">Небольшая передышка или серьёзная партия — выбирай соперника и начинай играть.</p>
          </div>
          <div className="games-hero-aside" aria-hidden="true">
            <span>PLAY TOGETHER</span>
            <strong>01 <i>/</i> 02</strong>
            <small>ИГРАЙ · ДУМАЙ · ПОБЕЖДАЙ</small>
          </div>
        </div>

        <div className="games-section-heading">
          <div>
            <span>ВЫБЕРИ РЕЖИМ</span>
            <h2>Доступные игры</h2>
          </div>
          <small>1 игра доступна сейчас</small>
        </div>

        <div className="games-featured-grid">
          <a className="games-feature-card games-chess-card" href="/games/chess">
            <div className="games-card-topline">
              <span>СТРАТЕГИЯ <i>·</i> 2 ИГРОКА ИЛИ ИИ</span>
              <small>01</small>
            </div>
            <div className="games-feature-body">
              <div className="games-feature-copy">
                <strong>Шахматы</strong>
                <span>Играй онлайн по ссылке, с другом за одним экраном или против Stockfish 19 с восемью уровнями сложности.</span>
                <em>Открыть игру <b aria-hidden="true">↗</b></em>
              </div>
              <div className="games-feature-art" aria-hidden="true">
                <div className="games-feature-board"/>
                <span className="games-feature-piece">♞</span>
                <small>THE DOUBLE / CHESS</small>
              </div>
            </div>
          </a>

          <div className="games-coming-card">
            <div className="games-coming-symbol" aria-hidden="true">◈</div>
            <div className="games-coming-copy">
              <small>СКОРО</small>
              <strong>Другие игры</strong>
              <span>Новые режимы, матчи и поводы бросить вызов друзьям появятся здесь.</span>
            </div>
            <span className="games-coming-status">В разработке</span>
          </div>
        </div>
      </section>
    </main>
  );
}
