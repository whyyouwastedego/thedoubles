import DoubleLogo from "../../../components/brand/DoubleLogo";

function ToolIcon({kind}:{kind:"cipher"|"file"|"key"|"password"}) {
  const common={viewBox:"0 0 64 64",fill:"none",stroke:"currentColor",strokeWidth:1.7,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,"aria-hidden":true as const};
  if(kind==="cipher") return <svg {...common}><path d="M12 18h40M12 32h40M12 46h40"/><circle cx="22" cy="18" r="5" fill="currentColor" stroke="none"/><circle cx="43" cy="32" r="5" fill="currentColor" stroke="none"/><circle cx="29" cy="46" r="5" fill="currentColor" stroke="none"/><path d="m26 22 13 6M39 37l-7 5" opacity=".5"/></svg>;
  if(kind==="file") return <svg {...common}><path d="M17 9h20l11 11v35H17z"/><path d="M37 9v12h11M24 33h17M24 41h17M24 49h10"/><path d="M9 17v39h33" opacity=".45"/></svg>;
  if(kind==="key") return <svg {...common}><circle cx="23" cy="25" r="12"/><path d="m32 34 18 18M43 45l5-5M48 50l5-5"/><circle cx="23" cy="25" r="4"/></svg>;
  return <svg {...common}><rect x="12" y="27" width="40" height="27" rx="5"/><path d="M21 27v-7a11 11 0 0 1 22 0v7M32 37v8"/><circle cx="32" cy="37" r="2.5" fill="currentColor"/></svg>;
}

const tools=[
  {number:"01",kind:"cipher" as const,eyebrow:"ТЕКСТ · ШИФРЫ · АНАЛИЗ",title:"Шифратор и дешифратор",description:"Классические шифры, автоматическое определение метода, машина Энигма и каталог шифров.",href:"/decrypt",action:"Открыть шифратор"},
  {number:"02",kind:"file" as const,eyebrow:"AES-256-GCM",title:"Шифрование файлов",description:"Зашифруй файл паролем или расшифруй ранее созданный файл .tdf. Обработка идёт в браузере.",href:"/files",action:"Открыть шифрование"},
  {number:"03",kind:"key" as const,eyebrow:"WEB CRYPTO API",title:"Генератор ключей",description:"Создавай криптографически стойкие ключи длиной 128, 192 или 256 бит в форматах Base64URL и HEX.",href:"/keys",action:"Создать ключ"},
  {number:"04",kind:"password" as const,eyebrow:"ЗАЩИТА АККАУНТОВ",title:"Генератор паролей",description:"Настраивай длину и состав символов, создавай и копируй случайные надёжные пароли.",href:"/passwords",action:"Создать пароль"}
];

export default function CryptographyPage() {
  return (
    <main className="tool-page tools-hub-page">
      <header className="tool-topbar">
        <a className="tool-brand" href="/feed"><DoubleLogo style={{height:34,color:"var(--chrome)"}}/></a>
        <nav><a href="/tools">Все инструменты</a><a href="/games">Игры</a></nav>
      </header>
      <section className="tool-content tools-content">
        <div className="tools-breadcrumb"><a href="/tools">Инструменты</a><span>/</span><span>Криптография</span></div>
        <div className="tools-hero tools-category-hero">
          <div className="tools-hero-copy">
            <div className="tool-eyebrow">THE DOUBLE / TOOLS / CRYPTOGRAPHY</div>
            <h1>Криптография</h1>
            <p className="tool-intro">Инструменты для шифрования, анализа и безопасной работы с данными. Выбери нужный инструмент.</p>
          </div>
          <div className="tools-hero-aside" aria-hidden="true"><span>CRYPTOGRAPHY</span><strong>04 <i>/</i> TOOLS</strong><small>PRIVATE BY DESIGN</small></div>
        </div>
        <div className="tools-section-heading">
          <div><span>КАТЕГОРИЯ 01</span><h2>Инструменты криптографии</h2></div>
          <small>4 инструмента</small>
        </div>
        <div className="tools-grid">
          {tools.map(tool=><a className="tools-tool-card" href={tool.href} key={tool.number}>
            <div className="tools-tool-card-top"><span>{tool.eyebrow}</span><small>{tool.number}</small></div>
            <div className="tools-tool-icon"><ToolIcon kind={tool.kind}/></div>
            <div className="tools-tool-copy"><h2>{tool.title}</h2><p>{tool.description}</p></div>
            <div className="tools-tool-action"><span>{tool.action}</span><b>↗</b></div>
          </a>)}
        </div>
      </section>
    </main>
  );
}
