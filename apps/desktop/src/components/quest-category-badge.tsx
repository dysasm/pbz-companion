import { BookOpen, Compass, Gem, Sparkles, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type QuestCategoryId = 'story' | 'mystery' | 'tale' | 'collect' | string;

interface QuestCategoryStyle {
  label: string;
  icon: ReactNode;
  badgeClass: string;
  dotClass: string;
  textClass: string;
}

const STYLES: Record<string, QuestCategoryStyle> = {
  story: {
    label: 'Story',
    icon: <Compass className="size-3 shrink-0" />,
    badgeClass: 'border-brand-dim/70 bg-brand-soft text-brand',
    dotClass: 'bg-brand',
    textClass: 'text-brand',
  },
  mystery: {
    label: 'Mysteries',
    icon: <Sparkles className="size-3 shrink-0" />,
    badgeClass: 'border-cat-mystery-border/60 bg-cat-mystery-bg text-cat-mystery-fg',
    dotClass: 'bg-cat-mystery-fg',
    textClass: 'text-cat-mystery-fg',
  },
  tale: {
    label: 'Tales',
    icon: <BookOpen className="size-3 shrink-0" />,
    badgeClass: 'border-cat-tale-border/60 bg-cat-tale-bg text-cat-tale-fg',
    dotClass: 'bg-cat-tale-fg',
    textClass: 'text-cat-tale-fg',
  },
  collect: {
    label: 'Collectibles',
    icon: <Gem className="size-3 shrink-0" />,
    badgeClass: 'border-cat-collect-border/60 bg-cat-collect-bg text-cat-collect-fg',
    dotClass: 'bg-cat-collect-fg',
    textClass: 'text-cat-collect-fg',
  },
};

const FALLBACK: QuestCategoryStyle = {
  label: 'Quest',
  icon: <Tag className="size-3 shrink-0" />,
  badgeClass: 'border-border bg-secondary text-muted-foreground',
  dotClass: 'bg-muted-foreground',
  textClass: 'text-muted-foreground',
};

export function getQuestCategoryStyle(category: QuestCategoryId): QuestCategoryStyle {
  return STYLES[category] ?? FALLBACK;
}

export function QuestCategoryBadge({
  category,
  label,
  className,
}: {
  category: QuestCategoryId;
  label?: string;
  className?: string;
}) {
  const style = getQuestCategoryStyle(category);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap',
        style.badgeClass,
        className,
      )}
    >
      {style.icon}
      <span>{label || style.label}</span>
    </span>
  );
}
