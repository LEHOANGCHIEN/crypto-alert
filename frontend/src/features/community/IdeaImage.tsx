import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { API_BASE, requestBlob } from '../../shared/api/http';
import type { IdeaCard } from '../../shared/api/types';
import { COMMUNITY, useViewer } from '../../shared/community/queries';

type Props = { idea: Pick<IdeaCard, 'id' | 'title' | 'status'>; className?: string; lazy?: boolean };

/** Snapshot of an idea. A hidden one is only for its author and admins, so it is loaded with the access token. */
export function IdeaImage(props: Props) {
  return props.idea.status === 'published' ? <Picture {...props} src={`${API_BASE}/ideas/${props.idea.id}/image`} /> : <PrivateImage {...props} />;
}

function Picture({ idea, className = '', lazy, src }: Props & { src: string }) {
  const { t } = useTranslation();
  return <img data-testid="idea-image" src={src} alt={t('community.ideas.imageAlt', { title: idea.title })} loading={lazy ? 'lazy' : 'eager'} decoding="async" className={className} />;
}

function PrivateImage(props: Props) {
  const viewer = useViewer();
  const image = useQuery({ queryKey: [COMMUNITY, 'image', props.idea.id, viewer], queryFn: () => requestBlob(`/ideas/${props.idea.id}/image`), enabled: viewer !== null, staleTime: Infinity, gcTime: 0, retry: false });
  const src = useMemo(() => (image.data ? URL.createObjectURL(image.data) : null), [image.data]);
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);
  return src ? <Picture {...props} src={src} /> : <div className={`aspect-video bg-surface-2 ${props.className ?? ''}`} />;
}
