import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import type { PostStatus, TargetType } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { errorText } from '../../shared/i18n/errorText';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { Dropdown, type DropdownItem } from '../../shared/ui/Dropdown';
import { toast } from '../../shared/ui/toast';
import { DotsIcon } from './icons';
import { refreshCommunity, useDecision } from './queries';
import { ReportDialog } from './ReportDialog';

type Props = {
  type: TargetType;
  id: number;
  status: PostStatus | 'deleted';
  canEdit: boolean;
  onEdit: () => void;
  /** Leaves the page of an item that is gone, before the lists are asked again. */
  onDeleted?: () => void | Promise<void>;
};

/** The "⋯" menu of an idea, a mind or a comment: the author edits and deletes, admins remove and restore, other users report. Guests have no menu. */
export function ItemMenu({ type, id, status, canEdit, onEdit, onDeleted }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const role = useAuth((s) => s.user?.role);
  const decision = useDecision(type, id);
  const [dialog, setDialog] = useState<'delete' | 'remove' | 'report' | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => setDialog(null);

  const items: DropdownItem[] = [];
  if (canEdit) {
    items.push({ id: 'edit', label: t('community.menu.edit'), onSelect: onEdit }, { id: 'delete', label: t('community.menu.delete'), onSelect: () => setDialog('delete') });
  } else if (role === 'admin') {
    if (status !== 'published') items.push({ id: 'restore', label: t('community.menu.restore'), onSelect: () => decision.mutate('restore') });
    if (status !== 'removed') items.push({ id: 'remove', label: t('community.menu.remove'), onSelect: () => setDialog('remove') });
  } else if (role) {
    items.push({ id: 'report', label: t('community.menu.report'), onSelect: () => setDialog('report') });
  }
  if (items.length === 0) return null;

  const remove = async () => {
    setBusy(true);
    try {
      await request('DELETE', `/${type}s/${id}`);
      toast.success(t('community.deleted'));
      close();
      await onDeleted?.();
      await refreshCommunity(client);
    } catch (e) {
      toast.error(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dropdown testId={`menu-${type}-${id}`} label={t('community.menu.label')} align="right" chevron={false} items={items} className="shrink-0">
        <span className="flex h-8 w-8 items-center justify-center rounded-button text-text-muted hover:bg-surface-2 hover:text-text">
          <DotsIcon />
        </span>
      </Dropdown>
      {dialog === 'delete' && <ConfirmDialog text={t(`community.confirm.${type}`)} confirmLabel={t('community.menu.delete')} cancelLabel={t('community.cancel')} busy={busy} onConfirm={() => void remove()} onCancel={close} />}
      {dialog === 'remove' && <RemoveDialog decision={decision} onClose={close} />}
      {dialog === 'report' && <ReportDialog type={type} id={id} onClose={close} />}
    </>
  );
}

/** An admin confirms a removal, from the menu and from the queue. */
export function RemoveDialog({ decision, onClose }: { decision: ReturnType<typeof useDecision>; onClose: () => void }) {
  const { t } = useTranslation();
  return <ConfirmDialog text={t('community.moderation.confirmRemove')} confirmLabel={t('community.menu.remove')} cancelLabel={t('community.cancel')} busy={decision.isPending} onConfirm={() => decision.mutate('remove', { onSettled: onClose })} onCancel={onClose} />;
}
