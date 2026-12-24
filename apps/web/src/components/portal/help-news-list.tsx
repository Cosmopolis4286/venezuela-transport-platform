import { todayInVenezuela } from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { isRecentNews, newsDateLabel, sortNews } from '@/lib/help-news';

interface NewsItem {
  id: string;
  title: string;
  body: string;
  date: string | null;
}

/**
 * The «Novedades» block of the help center: newest first, «Nuevo» for the recent ones. The portal
 * and the admin's preview show the same thing; `badge` adds a mark per item (draft, scheduled).
 */
export function HelpNewsList({
  items,
  badge,
}: {
  items: NewsItem[];
  badge?: (item: NewsItem) => React.ReactNode;
}) {
  const today = todayInVenezuela();
  return (
    <section className="flex flex-col gap-3" aria-labelledby="novedades">
      <h2
        id="novedades"
        className="scroll-mt-20 text-lg font-semibold text-navy dark:text-foreground"
      >
        Novedades
      </h2>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          Aún no hay novedades.
        </p>
      ) : null}
      {sortNews(items).map((item) => (
        <Card key={item.id}>
          <CardContent className="flex flex-col gap-1 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{item.title}</CardTitle>
              {isRecentNews(item.date, today) ? <Badge>Nuevo</Badge> : null}
              {badge?.(item)}
            </div>
            {item.date ? (
              <p className="text-xs text-muted-foreground">{newsDateLabel(item.date)}</p>
            ) : null}
            <p className="text-sm whitespace-pre-line">{item.body}</p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
