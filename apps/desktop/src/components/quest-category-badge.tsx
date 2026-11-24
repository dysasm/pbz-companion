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
    badgeClass: 'border-brand-dim/70 bg-[#231d10] text-brand',
    dotClass: 'bg-brand',
    textClass: 'text-brand',
  },
  mystery: {
    label: 'Mysteries',
    icon: <Sparkles className="size-3 shrink-0" />,
    badgeClass: 'border-[#7c5fb5]/50 bg-[#1e172c] text-[#c7aef7]',
    dotClass: 'bg-[#b496e6]',
    textClass: 'text-[#c7aef7]',
  },
  tale: {
    label: 'Tales',
    icon: <BookOpen className="size-3 shrink-0" />,
    badgeClass: 'border-[#3d808c]/50 bg-[#122227] text-[#84ceda]',
    dotClass: 'bg-[#72b8c4]',
    textClass: 'text-[#84ceda]',
  },
  collect: {
    label: 'Collectibles',
    icon: <Gem className="size-3 shrink-0" />,
    badgeClass: 'border-[#9e7738]/55 bg-[#241c10] text-[#e6be78]',
    dotClass: 'bg-ochre',
    textClass: 'text-[#e6be78]',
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
