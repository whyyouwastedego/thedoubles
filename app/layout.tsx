import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Double — криптография и библиотека",
  description: "Криптографические инструменты, генераторы, аккаунты и библиотека материалов.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
