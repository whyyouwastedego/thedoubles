const tools = [
  { number: "01", title: "Дешифратор", description: "Расшифровка и анализ текста", href: "/decrypt", tag: "ТЕКСТ" },
  { number: "02", title: "Генератор ключей", description: "Криптографические ключи 128–256 бит", href: "/keys", tag: "КЛЮЧИ" },
  { number: "03", title: "Генератор паролей", description: "Надёжные случайные пароли", href: "/passwords", tag: "БЕЗОПАСНОСТЬ" },
  { number: "04", title: "Шифрование файлов", description: "AES-256-GCM для локальных файлов", href: "/files", tag: "ФАЙЛЫ" },
  { number: "05", title: "Библиотека", description: "Материалы и заметки по криптографии", href: "/library", tag: "ЗНАНИЯ" },
  { number: "06", title: "Сообщения", description: "Личные чаты с другими участниками", href: "/chats", tag: "COMMUNITY" },
];

export default function ToolsPage() {
  return <main className="tool-page">
    <header className="tool-topbar"><a className="tool-brand" href="/">THE DOUBLE</a><nav><a href="/account">Профиль</a><a href="/chats">Сообщения</a></nav></header>
    <section className="tool-content tools-dashboard">
      <div className="tool-eyebrow">THE DOUBLE / WORKSPACE</div>
      <h1>Все инструменты</h1>
      <p className="tool-intro">Рабочее пространство TheDouble. Выберите нужный инструмент.</p>
      <div className="tools-grid">{tools.map(tool => <a className="tools-card" href={tool.href} key={tool.number}>
        <div className="tools-card-top"><span>{tool.number} / TOOL</span><span>{tool.tag}</span></div>
        <h2>{tool.title}</h2><p>{tool.description}</p><span className="tools-card-arrow">Открыть ↗</span>
      </a>)}</div>
    </section>
  </main>;
}
