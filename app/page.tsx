export default function Home() {
  return (
    <main className="landing-page">
      <header className="landing-nav">
        <a className="landing-brand" href="/">THE DOUBLE</a>
        <nav><a href="/decrypt">Дешифратор</a><a href="/account">Войти</a></nav>
      </header>
      <section className="landing-hero">
        <p className="landing-kicker">КРИПТОГРАФИЯ · ИНСТРУМЕНТЫ · ЗНАНИЯ</p>
        <h1>Скрытый смысл.<br/><span>Ясный результат.</span></h1>
        <p className="landing-lead">Пространство для работы с шифрами, криптографическими инструментами и знаниями. Начните с расшифровки — зарегистрируйтесь, чтобы открыть полный набор возможностей.</p>
        <div className="landing-actions"><a className="landing-cta" href="/decrypt">Открыть дешифратор</a><a className="landing-secondary" href="/account?mode=signup">Создать аккаунт ↗</a></div>
        <div className="landing-note">БАЗОВАЯ РАСШИФРОВКА ДОСТУПНА БЕЗ РЕГИСТРАЦИИ</div>
      </section>
      <section className="landing-features">
        <article><span>01 / PUBLIC</span><h2>Дешифратор</h2><p>Базовая расшифровка текста доступна каждому — без аккаунта и установки.</p><a href="/decrypt">Перейти к инструменту →</a></article>
        <article><span>02 / MEMBERS</span><h2>Инструменты</h2><p>После регистрации открываются генераторы, шифрование файлов, каталог и библиотека.</p><a href="/account?mode=signup">Получить доступ →</a></article>
        <article><span>03 / PROFILE</span><h2>Личный профиль</h2><p>Имя пользователя и аватар помогут оформить ваш профиль в пространстве TheDouble.</p><a href="/account">Мой аккаунт →</a></article>
      </section>
      <footer className="landing-footer"><span>THE DOUBLE</span><span>КРИПТОГРАФИЯ ДЛЯ ЛЮБОПЫТНЫХ</span></footer>
    </main>
  );
}
