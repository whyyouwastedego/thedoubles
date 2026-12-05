import type { Metadata } from "next";
import "./globals.css";
import AuthGate from "../components/AuthGate";

export const metadata: Metadata = {
  title: "The Double — сообщество и пространство идей",
  description: "Общение, совместная работа, идеи и полезные инструменты в одном пространстве.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body><AuthGate>{children}</AuthGate></body></html>;
}
