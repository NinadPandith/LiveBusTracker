import { t } from '@bus/shared';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-6 text-center">
      <p className="text-lg">{t('rider.msg.notFound')}</p>
    </main>
  );
}
