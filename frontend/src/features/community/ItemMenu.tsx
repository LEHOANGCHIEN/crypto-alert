import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { request } from '../../shared/api/http';
import { errorText } from '../../shared/i18n/errorText';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { Dropdown, type DropdownItem } from '../../shared/ui/Dropdown';
import { toast } from '../../shared/ui/toast';
import { DotsIcon } from './icons';
import { refreshCommunity } from './queries';

type Props = {
  type: 'idea' | 'mind' | 'comment';
  id: number;
  canEdit: boolean;
  onEdit: () => void;
  /** Leaves the page of an item that is gone, before the lists are asked again. */
  onDeleted?: () => void | Promise<void>;
};

/** The "⋯" menu of an idea, a mind or a comment. Without anything to offer there is no button. */
export function ItemMenu({ type, id, canEdit, onEdit, onDeleted }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const items: DropdownItem[] = canEdit
    ? [
        { id: 'edit', label: t('community.menu.edit'), onSelect: onEdit },
        { id: 'delete', label: t('community.menu.delete'), onSelect: () => setConfirming(true) },
      ]
    : [];
  if (items.length === 0) return null;

  const remove = async () => {
    setBusy(true);
    try {
      await request('DELETE', `/${type}s/${id}`);
      toast.success(t('community.deleted'));
      setConfirming(false);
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
      {confirming && <ConfirmDialog text={t(`community.confirm.${type}`)} confirmLabel={t('community.menu.delete')} cancelLabel={t('community.cancel')} busy={busy} onConfirm={() => void remove()} onCancel={() => setConfirming(false)} />}
    </>
  );
}
