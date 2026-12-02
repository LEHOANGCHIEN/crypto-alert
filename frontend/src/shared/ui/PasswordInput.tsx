import { useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { FormField } from "./FormField";

type Props = Omit<ComponentProps<typeof FormField>, "type" | "adornment">;

/** Password field with a show/hide button (AC-AUTH-11). The button never submits the form. */
export function PasswordInput(props: Props) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <FormField
      {...props}
      type={shown ? "text" : "password"}
      adornment={
        <button
          type="button"
          data-testid="password-toggle"
          aria-label={shown ? t("auth.password.hide") : t("auth.password.show")}
          aria-pressed={shown}
          onClick={() => setShown((v) => !v)}
          className="absolute right-0 top-0 flex h-full min-h-11 w-11 min-w-11 items-center justify-center rounded-input text-text-muted hover:text-text"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M3 3l18 18" />}
          </svg>
        </button>
      }
    />
  );
}
