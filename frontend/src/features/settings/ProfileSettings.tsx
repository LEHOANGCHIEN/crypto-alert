import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ApiError } from '../../shared/api/http';
import type { UserMe } from '../../shared/api/types';
import { useAuth } from '../../shared/auth/auth.store';
import { COMMUNITY } from '../../shared/community/queries';
import { errorText, issueText } from '../../shared/i18n/errorText';
import { Button } from '../../shared/ui/Button';
import { FormField } from '../../shared/ui/FormField';
import { TextAreaField } from '../../shared/ui/TextAreaField';
import { toast } from '../../shared/ui/toast';
import { useForm } from '../../shared/ui/useForm';
import { validateDisplayName, validateText, validateUsername, type Issue } from '../../shared/validation/rules';

const BIO_MAX = 160;
type Values = { displayName: string; username: string; bio: string };
const valuesOf = (u: UserMe): Values => ({ displayName: u.displayName, username: u.username, bio: u.bio ?? '' });

function validate(v: Values): Partial<Record<keyof Values, Issue>> {
  const issues = { displayName: validateDisplayName(v.displayName), username: validateUsername(v.username), bio: validateText(v.bio, 0, BIO_MAX) };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue));
}

/** "Public profile" of `/settings` (AC-COMM-01): unlike the other settings it is saved with a button. */
export function ProfileSettings({ user }: { user: UserMe }) {
  const { t } = useTranslation();
  const updateProfile = useAuth((s) => s.updateProfile);
  const queries = useQueryClient();
  const form = useForm<Values>(valuesOf(user), validate);
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTaken(false);
    if (!form.beginSubmit()) return;
    setBusy(true);
    try {
      const saved = await updateProfile({ displayName: form.values.displayName.trim(), username: form.values.username.trim().toLowerCase(), bio: form.values.bio.trim() || null });
      form.setValues(valuesOf(saved));
      void queries.invalidateQueries({ queryKey: [COMMUNITY] });
      toast.success(t('settings.profile.saved'));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'USERNAME_TAKEN') setTaken(true);
      else if (!form.applyServerErrors(err instanceof ApiError ? err.details : undefined)) toast.error(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const field = (name: 'displayName' | 'username') => ({
    name,
    label: t(`fields.${name}`),
    value: form.values[name],
    onBlur: () => form.blur(name),
  });
  return (
    <form noValidate onSubmit={onSubmit} data-testid="profile-settings-form" className="flex max-w-xl flex-col gap-4 py-4">
      <p className="text-meta text-text-muted">{t('settings.profile.hint')}</p>
      <FormField {...field('displayName')} autoComplete="name" error={issueText(t, form.issueOf('displayName'))} onChange={(e) => form.setValue('displayName', e.target.value)} />
      <div className="flex flex-col gap-1">
        <FormField
          {...field('username')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={taken ? t('errors.USERNAME_TAKEN') : issueText(t, form.issueOf('username'))}
          onChange={(e) => {
            setTaken(false);
            form.setValue('username', e.target.value);
          }}
        />
        <p className="text-meta text-text-faint">{t('settings.profile.usernameHint')}</p>
      </div>
      <TextAreaField name="bio" label={t('fields.bio')} rows={3} max={BIO_MAX} value={form.values.bio} error={issueText(t, form.issueOf('bio'))} onChange={(e) => form.setValue('bio', e.target.value)} onBlur={() => form.blur('bio')} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={busy} data-testid="save-public-profile">
          {t('settings.profile.save')}
        </Button>
        <Link to={`/u/${user.username}`} data-testid="view-public-profile" className="text-body text-accent hover:underline">
          {t('settings.profile.view')}
        </Link>
      </div>
    </form>
  );
}
