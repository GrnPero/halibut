"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type ReactNode,
  type SubmitEvent,
  useId,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type {
  ResumeErrorCode,
  UploadLimits,
  UploadResumeAction,
  UploadResumeResult,
} from "@/features/resumes/types";
import { messages } from "@/lib/messages";

const text = messages.resumes.upload;

const BYTES_PER_MB = 1024 * 1024;

/** Props for {@link UploadResumeDialog}. */
export type UploadResumeDialogProps = {
  /** The upload Server Action. */
  action: UploadResumeAction;
  /** The largest file and longest name accepted. */
  limits: UploadLimits;
  /** What the button that opens the modal shows. */
  children: ReactNode;
};

/**
 * A button that opens the Upload Resume modal. Saving opens the new resume's
 * tab; a failure keeps everything the user filled in.
 *
 * @param props - The action, the limits and the button's contents.
 * @returns The button and its modal.
 */
export function UploadResumeDialog({
  action,
  limits,
  children,
}: UploadResumeDialogProps) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<ResumeErrorCode | null>(null);
  const [saving, startSaving] = useTransition();

  function handleOpenChange(next: boolean) {
    // Closing mid-save would hide how it ended.
    if (saving) return;

    setFile(null);
    setError(null);
    setOpen(next);
  }

  // Not <form action>: React resets the form after an action, dropping the file.
  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const fileError = checkFile(file, limits);

    setError(fileError);

    if (!file || fileError) return;

    const form = new FormData(event.currentTarget);

    form.set("file", file);

    startSaving(async () => {
      const result = await submit(action, form);

      // State set after an await needs its own transition.
      startSaving(() => {
        if (result.error !== null) {
          setError(result.error);

          return;
        }

        setOpen(false);
        router.push(`/?resume=${result.resumeId}`);
      });
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        {children}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-file`}>{text.fileLabel}</FieldLabel>
              <Input
                id={`${id}-file`}
                type="file"
                accept=".pdf,.docx"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>{text.nameLabel}</FieldLabel>
              <Input
                id={`${id}-name`}
                name="name"
                autoComplete="off"
                maxLength={limits.nameMaxLength}
                required
              />
              <FieldDescription>{text.nameHint}</FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <Checkbox id={`${id}-primary`} name="isPrimary" />
              <FieldContent>
                <FieldLabel htmlFor={`${id}-primary`}>
                  {text.primaryLabel}
                </FieldLabel>
                <FieldDescription>{text.primaryHint}</FieldDescription>
              </FieldContent>
            </Field>
            {error && <FieldError>{errorText(error, limits)}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? text.submitting : text.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Next rejects an oversize body before the action runs, so size is checked here too.
function checkFile(
  file: File | null,
  limits: UploadLimits,
): ResumeErrorCode | null {
  if (!file) return "FILE_REQUIRED";

  return file.size > limits.maxBytes ? "TOO_LARGE" : null;
}

async function submit(
  action: UploadResumeAction,
  form: FormData,
): Promise<UploadResumeResult> {
  try {
    return await action(form);
  } catch (error) {
    // Lets the redirect to the login page through when the session expired.
    unstable_rethrow(error);

    return { resumeId: null, error: "SAVE_FAILED" };
  }
}

function errorText(code: ResumeErrorCode, limits: UploadLimits): string {
  const { errors } = messages.resumes;

  return code === "TOO_LARGE"
    ? errors.TOO_LARGE(limits.maxBytes / BYTES_PER_MB)
    : errors[code];
}
