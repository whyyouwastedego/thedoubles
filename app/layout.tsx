import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Double — Шифрование и дешифрование",
  description: "Инструмент для шифрования, дешифрования и распознавания шифров.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
