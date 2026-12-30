import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { UploadResumeDialog } from "@/features/resumes/components/upload-resume-dialog";
import type {
  UploadResumeAction,
  UploadResumeResult,
} from "@/features/resumes/types";
import { messages } from "@/lib/messages";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  unstable_rethrow: () => {},
}));

const text = messages.resumes.upload;
const { errors } = messages.resumes;

const BYTES_PER_MB = 1024 * 1024;
const LIMITS = { maxBytes: BYTES_PER_MB, nameMaxLength: 40 };
const TRIGGER = "Open the modal";

const pdf = (size = 10) =>
  new File([new Uint8Array(size)], "resume.pdf", { type: "application/pdf" });

beforeEach(() => {
  push.mockClear();
});

// Opens the dialog and fills it in, ready to save.
async function openAndFill(action: UploadResumeAction, file = pdf()) {
  const user = userEvent.setup();

  render(
    <UploadResumeDialog action={action} limits={LIMITS}>
      {TRIGGER}
    </UploadResumeDialog>,
  );
  await user.click(screen.getByRole("button", { name: TRIGGER }));
  await user.upload(await screen.findByLabelText(text.fileLabel), file);
  await user.type(screen.getByLabelText(text.nameLabel), "Laravel");

  return user;
}

const save = () => screen.getByRole("button", { name: text.submit });

describe("UploadResumeDialog", () => {
  test("sends the file, name and primary choice, then opens the new tab", async () => {
    const action = vi.fn<UploadResumeAction>(async () => ({
      resumeId: "new-id",
      error: null,
    }));

    const user = await openAndFill(action);

    await user.click(screen.getByRole("checkbox"));
    await user.click(save());

    await waitFor(() => expect(push).toHaveBeenCalledWith("/?resume=new-id"));

    const form = action.mock.calls[0][0];

    expect((form.get("file") as File).name).toBe("resume.pdf");
    expect(form.get("name")).toBe("Laravel");
    expect(form.get("isPrimary")).toBe("on");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  test("keeps the file and name after an error", async () => {
    const user = await openAndFill(async () => ({
      resumeId: null,
      error: "EMBEDDING_FAILED",
    }));

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      errors.EMBEDDING_FAILED,
    );
    expect(screen.getByLabelText(text.nameLabel)).toHaveValue("Laravel");
    expect(
      screen.getByLabelText<HTMLInputElement>(text.fileLabel).files,
    ).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
  });

  test("asks for a file when none is picked", async () => {
    const action = vi.fn<UploadResumeAction>();
    const user = userEvent.setup();

    render(
      <UploadResumeDialog action={action} limits={LIMITS}>
        {TRIGGER}
      </UploadResumeDialog>,
    );
    await user.click(screen.getByRole("button", { name: TRIGGER }));
    await user.type(await screen.findByLabelText(text.nameLabel), "Laravel");
    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      errors.FILE_REQUIRED,
    );
    expect(action).not.toHaveBeenCalled();
  });

  test("rejects an oversize file without sending it", async () => {
    const action = vi.fn<UploadResumeAction>();
    const user = await openAndFill(action, pdf(LIMITS.maxBytes + 1));

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      errors.TOO_LARGE(1),
    );
    expect(action).not.toHaveBeenCalled();
  });

  test("shows a plain error when the request itself fails", async () => {
    const user = await openAndFill(async () => {
      throw new Error("network down");
    });

    await user.click(save());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      errors.SAVE_FAILED,
    );
  });

  test("stays open while saving, so the outcome is always seen", async () => {
    const { promise, resolve } = Promise.withResolvers<UploadResumeResult>();
    const user = await openAndFill(() => promise);

    await user.click(save());

    expect(
      await screen.findByRole("button", { name: text.submitting }),
    ).toBeDisabled();

    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog")).toBeInTheDocument();

    resolve({ resumeId: null, error: "SAVE_FAILED" });

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  test("forgets an old error when reopened", async () => {
    const user = await openAndFill(async () => ({
      resumeId: null,
      error: "NAME_TAKEN",
    }));

    await user.click(save());
    await screen.findByRole("alert");
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: TRIGGER }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
