import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'relative grid w-full grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-xs [&>svg]:mt-0.5 [&>svg]:size-4',
  {
    variants: {
      variant: {
        default: 'border-border bg-card/85 text-foreground [&>svg]:text-muted-foreground',
        brand: 'border-brand-dim/70 bg-brand-soft text-foreground [&>svg]:text-brand',
        warn: 'border-warn/40 bg-warn-soft/85 text-foreground [&>svg]:text-warn-strong',
        destructive: 'border-bad/45 bg-bad-soft/85 text-foreground [&>svg]:text-bad-strong',
        ok: 'border-ok/35 bg-ok-soft/85 text-foreground [&>svg]:text-ok-strong',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div role="alert" data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('col-start-2 font-heading text-xs font-semibold', className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('col-start-2 text-[11.5px] leading-relaxed text-muted-foreground', className)}
      {...props}
    />
  );
}
