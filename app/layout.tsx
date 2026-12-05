import type { Metadata } from "next";
import "./globals.css";
import AuthGate from "../components/AuthGate";

export const metadata: Metadata = {
  title: "The Double — криптография и инструменты",
  description: "Криптографические инструменты, дешифратор, профили пользователей и библиотека знаний.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body><AuthGate>{children}</AuthGate></body></html>;
}
