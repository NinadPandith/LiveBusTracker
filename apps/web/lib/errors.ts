import { t } from '@bus/shared';

/** Never show raw database errors (Content Guidelines); map the ones we expect. */
export function friendlyError(err: { message?: string; code?: string; hint?: string } | null | undefined): string {
  const msg = err?.message ?? '';
  if (msg.includes('route_too_few_stops')) return t('admin.msg.routeTooFewStops');
  if (msg.includes('route_no_path')) return t('admin.msg.routeNoPath');
  if (msg.includes('slug_taken')) return t('admin.msg.slugTaken', { suggestion: err?.hint ?? '' });
  if (msg.includes('drivers_phone_key') || msg.includes('duplicate_phone')) return t('admin.msg.duplicatePhone');
  if (msg.includes('buses_label_check') || msg.includes('label')) return t('admin.msg.labelTooLong');
  return t('admin.msg.saveFailed');
}
