'use client';
import { useEffect, useState } from 'react';
import { t } from '@bus/shared';
import { keys, readLocal, writeLocal } from '@/lib/storage';
import { isStandalone } from '@/lib/rider';
import { Button } from '@/components/ui/Button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** "Add to Home Screen for one-tap access", shown once a stop is saved (Android/Chrome). */
export function InstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone() || readLocal(keys.installDismissed, false)) return;
    const handler = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!event) return null;
  const dismiss = () => {
    writeLocal(keys.installDismissed, true);
    setEvent(null);
  };
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-2 px-4 py-2 text-sm">
      <span>{t('rider.install')}</span>
      <div className="flex gap-1">
        <Button
          onClick={async () => {
            await event.prompt();
            await event.userChoice;
            dismiss();
          }}
        >
          {t('rider.install.button')}
        </Button>
        <Button variant="ghost" aria-label={t('common.cancel')} onClick={dismiss}>✕</Button>
      </div>
    </div>
  );
}
