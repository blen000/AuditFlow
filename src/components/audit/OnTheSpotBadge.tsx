'use client';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Zap } from 'lucide-react';
import { ON_THE_SPOT_LABEL } from '@/lib/onTheSpot';

/** Marks a finding that was identified and rectified during the audit (no follow-up). */
export function OnTheSpotBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        'w-fit gap-1.5 whitespace-nowrap py-1 px-2.5 text-xs font-semibold',
        'border-teal-500/50 bg-teal-500/10 text-teal-700 dark:text-teal-400 dark:bg-teal-500/20 dark:border-teal-500/40',
        className
      )}
    >
      <Zap className="h-3.5 w-3.5" />
      <span>{ON_THE_SPOT_LABEL}</span>
    </Badge>
  );
}
