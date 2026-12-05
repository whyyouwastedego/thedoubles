import DoubleLogo from "../../components/brand/DoubleLogo";
const tools = [
  { number: "00", title: "Лента", description: "Публикации и идеи участников", href: "/feed", tag: "СООБЩЕСТВО" },
  { number: "01", title: "Дешифратор", description: "Работа с текстом и шифрами", href: "/decrypt", tag: "ТЕКСТ" },
  { number: "02", title: "Генератор ключей", description: "Создание случайных ключей", href: "/keys", tag: "ГЕНЕРАТОРЫ" },
  { number: "03", title: "Генератор паролей", description: "Надёжные пароли для аккаунтов", href: "/passwords", tag: "БЕЗОПАСНОСТЬ" },
  { number: "04", title: "Работа с файлами", description: "Защита файлов на устройстве", href: "/files", tag: "ФАЙЛЫ" },
  { number: "05", title: "Библиотека", description: "Материалы, заметки и идеи", href: "/library", tag: "ЗНАНИЯ" },
  { number: "06", title: "Сообщения", description: "Личные чаты и обмен изображениями", href: "/chats", tag: "СООБЩЕСТВО" },
  { number: "07", title: "Общая доска", description: "Рисуйте, планируйте и собирайте идеи вместе", href: "/board", tag: "СОВМЕСТНАЯ РАБОТА" },
  { number: "08", title: "Обратная связь", description: "Жалобы, предложения и идеи", href: "/feedback", tag: "СООБЩЕСТВО" },
];

export default function ToolsPage() {
  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/" aria-label="THE DOUBLE"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a><nav><a href="/feed">Лента</a><a href="/account">Профиль</a><a href="/chats">Сообщения</a><a href="/board">Доска</a></nav></header>
    <section className="tool-content tools-dashboard">
      <div className="tool-eyebrow">THE DOUBLE / WORKSPACE</div>
      <h1>Ваше пространство</h1>
      <p className="tool-intro">Инструменты, общение и совместные проекты — всё в одном месте.</p>
      <div className="tools-grid">{tools.map(tool => <a className="tools-card" href={tool.href} key={tool.number}>
        <div className="tools-card-top"><span>{tool.number} / SPACE</span><span>{tool.tag}</span></div>
        <h2>{tool.title}</h2><p>{tool.description}</p><span className="tools-card-arrow">Открыть ↗</span>
      </a>)}</div>
    </section>
  </main>;
}
