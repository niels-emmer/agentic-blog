import type { Article } from '@/content/articles';
import { EntryCard } from '@/components/EntryCard';

export function ArticleCard({
  article,
  featured = false,
}: {
  article: Article;
  featured?: boolean;
}) {
  return (
    <EntryCard
      href={`/articles/${article.slug}`}
      date={article.logged}
      status={article.status}
      title={article.title}
      excerpt={article.dek}
      tags={article.tags}
      featured={featured}
    />
  );
}
