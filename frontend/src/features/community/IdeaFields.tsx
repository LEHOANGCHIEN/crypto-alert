import { useTranslation } from 'react-i18next';
import type { IdeaDirection } from '../../shared/api/types';
import { issueText } from '../../shared/i18n/errorText';
import { FormField } from '../../shared/ui/FormField';
import { SegmentedControl } from '../../shared/ui/SegmentedControl';
import { TextAreaField } from '../../shared/ui/TextAreaField';
import type { useForm } from '../../shared/ui/useForm';
import { validateText, type Issue } from '../../shared/validation/rules';

export type IdeaValues = { title: string; body: string; direction: string };
const BODY_MAX = 5000;

/** Same limits as the server (API.md §3.15): title 3–120, text optional, at most 5000. */
export function validateIdea(v: IdeaValues): Partial<Record<keyof IdeaValues, Issue>> {
  const issues = { title: validateText(v.title, 3, 120), body: validateText(v.body, 0, BODY_MAX) };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue));
}

/** The three fields that can be written and edited: title, direction, text. */
export function IdeaFields({ form }: { form: ReturnType<typeof useForm<IdeaValues>> }) {
  const { t } = useTranslation();
  return (
    <>
      <FormField name="title" label={t('fields.title')} placeholder={t('community.ideas.titlePlaceholder')} value={form.values.title} error={issueText(t, form.issueOf('title'))} onChange={(e) => form.setValue('title', e.target.value)} onBlur={() => form.blur('title')} className="h-10" />
      <div className="flex flex-col gap-1">
        <span className="text-meta font-medium text-text-muted">{t('fields.direction')}</span>
        <div>
          <SegmentedControl<IdeaDirection>
            testId="idea-direction-choice"
            label={t('fields.direction')}
            value={form.values.direction as IdeaDirection}
            onChange={(v) => form.setValue('direction', v)}
            options={(['long', 'short', 'neutral'] as const).map((v) => ({ value: v, label: t(`community.direction.${v}`), testId: `idea-direction-${v}` }))}
          />
        </div>
      </div>
      <TextAreaField name="body" label={t('community.ideas.bodyLabel')} placeholder={t('community.ideas.bodyPlaceholder')} rows={10} max={BODY_MAX} value={form.values.body} error={issueText(t, form.issueOf('body'))} onChange={(e) => form.setValue('body', e.target.value)} onBlur={() => form.blur('body')} />
    </>
  );
}
