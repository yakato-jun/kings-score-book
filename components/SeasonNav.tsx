import Link from "next/link";

export function SeasonNav({
  seasons,
  current,
  basePath,
  extraQuery = "",
}: {
  seasons: string[];
  current: string;
  basePath: string;
  extraQuery?: string; // 年を切り替えても引き継ぐクエリ(例 "&all=1")
}) {
  return (
    <div className="seasonnav">
      {seasons.map((s) => (
        <Link key={s} href={`${basePath}?season=${s}${extraQuery}`} className={s === current ? "active" : ""}>
          {s}年
        </Link>
      ))}
    </div>
  );
}
