'use client';
import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ds/button';
import { setTheme, useTheme } from '@/lib/app/theme';

export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <Button variant="ghost" size="icon" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}
      className="size-9 text-muted-foreground hover:text-foreground" onClick={() => setTheme(next)}>
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}
