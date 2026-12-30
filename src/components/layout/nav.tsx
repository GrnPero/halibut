import { Upload } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { NavLinks } from "@/components/layout/nav-links";
import { SignOutButton } from "@/components/layout/sign-out-button";
import { UploadResumeDialog } from "@/features/resumes/components/upload-resume-dialog";
import type {
  UploadLimits,
  UploadResumeAction,
} from "@/features/resumes/types";
import { messages } from "@/lib/messages";

// The one file to replace to change the logo everywhere.
const LOGO_SRC = "/logo.png";

// Logo box in px: 32 tall (h-8), wide enough for the PNG's 1024×502 shape.
const LOGO_HEIGHT = 32;
const LOGO_WIDTH = 65;

/** Props for {@link Nav}; the layout passes the Server Actions down. */
export type NavProps = {
  /** The sign-out Server Action. */
  signOutAction: () => Promise<void>;
  /** The upload Server Action. */
  uploadResumeAction: UploadResumeAction;
  /** The largest file and longest name an upload accepts. */
  uploadLimits: UploadLimits;
};

/**
 * The global nav, identical on every page: logo, page links, account buttons.
 *
 * @param props - The Server Actions and upload limits.
 * @returns The top navigation bar.
 */
export function Nav({
  signOutAction,
  uploadResumeAction,
  uploadLimits,
}: NavProps) {
  return (
    <nav className="border-b">
      {/* Below xs the links wrap to a second row, so nothing overlaps the logo. */}
      <div className="mx-auto flex min-h-14 w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-5 px-4 py-2 xs:flex-nowrap xs:py-0 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          {/* Empty alt: the wordmark next to it names the app (hidden visually on phones). */}
          <Image
            src={LOGO_SRC}
            alt=""
            width={LOGO_WIDTH}
            height={LOGO_HEIGHT}
            // The PNG is black on transparent; invert it to white on a dark OS theme.
            className="h-8 w-auto dark:invert"
            loading="eager"
          />
          {/* Logo only on phones; the name stays for screen readers. */}
          <span className="sr-only text-lg font-semibold tracking-tight sm:not-sr-only">
            {messages.app.name}
          </span>
        </Link>

        <div className="order-last w-full xs:order-none xs:w-auto">
          <NavLinks />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <UploadResumeDialog action={uploadResumeAction} limits={uploadLimits}>
            <Upload data-icon="inline-start" />
            {/* Icon only on phones; the label stays for screen readers. */}
            <span className="sr-only sm:not-sr-only">
              {messages.nav.uploadResume}
            </span>
          </UploadResumeDialog>
          <SignOutButton action={signOutAction} />
        </div>
      </div>
    </nav>
  );
}
