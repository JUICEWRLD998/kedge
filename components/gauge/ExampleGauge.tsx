'use client';
import { DraftGauge } from './DraftGauge';

/** The rules, drawn: the gauge for $1,000 of shares with $350 borrowed, held. An illustration, labelled as one. */
export function ExampleGauge({ marketState }: { marketState: 'open' | 'closed' }) {
  return (
    <DraftGauge
      valueMicro={1_000_000_000n}
      levelBps={3500}
      marketState={marketState}
      tone="water"
      held
      interactive={false}
      valueText="$1,000.00"
      sharesText="Example: $350 borrowed"
      levelLabel="35% of the shares' value"
    />
  );
}
