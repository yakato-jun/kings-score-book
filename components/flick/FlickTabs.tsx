"use client";
// フリック入力の中のタブ(入力・オーダー・ボックス・テキスト・AI集計)。試合画面のタブ(GameViewTabs)と同じ見た目(tabnav)。
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS: [string, string][] = [["", "入力"], ["/order", "オーダー"], ["/box", "ボックス"], ["/text", "テキスト"], ["/submit", "AI集計"]];

/** href=タブの起点のURL */
export function FlickTabs({ href }: { href: string }) {
  const path = usePathname();
  const tabs = TABS.map(([p, l]) => [href + p, l]);
  return (
    <nav className="tabnav">
      {tabs.map(([href, label]) => <Link key={href} href={href} className={path === href ? "active" : ""}>{label}</Link>)}
    </nav>
  );
}
