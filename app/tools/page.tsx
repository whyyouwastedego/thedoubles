import DoubleLogo from "../../components/brand/DoubleLogo";

export default function ToolsPage() {
  return (
    <main className="tool-page tools-hub-page">
      <header className="tool-topbar">
        <a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a>
        <nav><a href="/feed">Лента</a><a href="/chats">Сообщения</a><a href="/games">Игры</a></nav>
      </header>
      <section className="tool-content tools-content">
        <div className="tools-hero">
          <div className="tools-hero-copy">
            <div className="tool-eyebrow">THE DOUBLE / WORKSPACE</div>
            <h1>Инструменты</h1>
            <p className="tool-intro">Набор полезных инструментов для работы, защиты данных и повседневных задач. Выбери категорию, чтобы открыть её инструменты.</p>
          </div>
          <div className="tools-hero-aside" aria-hidden="true">
            <span>THE DOUBLE</span>
            <strong>TOOLS <i>/</i> 01</strong>
            <small>СОЗДАВАЙ · ЗАЩИЩАЙ · РАБОТАЙ</small>
          </div>
        </div>
        <div className="tools-section-heading">
          <div><span>КАТЕГОРИИ</span><h2>Все направления</h2></div>
          <small>4 направления · 7 инструментов</small>
        </div>
        <div className="tools-category-grid">
          <a className="tools-category-card tools-crypto-category" href="/tools/cryptography">
            <div className="tools-category-top"><span>БЕЗОПАСНОСТЬ И ДАННЫЕ</span><small>01</small></div>
            <div className="tools-category-art" aria-hidden="true">
              <div className="tools-crypto-orbit tools-orbit-one"></div>
              <div className="tools-crypto-orbit tools-orbit-two"></div>
              <svg viewBox="0 0 100 100" role="presentation"><rect x="23" y="42" width="54" height="42" rx="8"/><path d="M34 42V30a16 16 0 0 1 32 0v12"/><circle cx="50" cy="59" r="4"/><path d="M50 63v9"/></svg>
            </div>
            <div className="tools-category-copy">
              <h2>Криптография</h2>
              <p>Шифрование и дешифрование текста, работа с файлами, генерация ключей и надёжных паролей.</p>
              <div className="tools-category-footer"><span>4 ИНСТРУМЕНТА</span><strong>Открыть категорию <b>↗</b></strong></div>
            </div>
          </a>
          <a className="tools-category-card tools-crypto-category tools-investigation-category" href="/board">
            <div className="tools-category-top"><span>АНАЛИЗ · СВЯЗИ · ДОКУМЕНТЫ</span><small>02</small></div>
            <div className="tools-category-art" aria-hidden="true">
              <div className="tools-crypto-orbit tools-orbit-one"></div><div className="tools-crypto-orbit tools-orbit-two"></div>
              <svg viewBox="0 0 100 100" role="presentation"><circle cx="23" cy="27" r="9"/><circle cx="75" cy="25" r="9"/><circle cx="50" cy="75" r="9"/><path d="m31 31 32-2M28 35l17 31m28-32L55 66" /></svg>
            </div>
            <div className="tools-category-copy">
              <h2>Расследования</h2>
              <p>Единая доска, граф связей, материалы дела и создание отчётов с импортом и экспортом.</p>
              <div className="tools-category-footer"><span>ДОСКА · ГРАФ · ОТЧЁТЫ</span><strong>Открыть категорию <b>↗</b></strong></div>
            </div>
          </a>
        </div>
        <div className="tools-extra-grid">
          <a className="tools-extra-card" href="/tools/notes"><small>02 / PERSONAL</small><strong>Личные заметки</strong><span>Приватные записи, черновики и идеи в одном месте.</span></a>
          <a className="tools-extra-card" href="/tools/anonymous"><small>03 / COMMUNITY</small><strong>Анонимные вопросы</strong><span>Получайте вопросы, отвечайте и публикуйте лучшие ответы.</span></a>
          <a className="tools-extra-card" href="/tools/page-builder"><small>04 / PROFILE STUDIO</small><strong>Конструктор страницы</strong><span>Соберите персональную страницу со ссылками и описанием.</span></a>
        </div>
      </section>
    </main>
  );
}
