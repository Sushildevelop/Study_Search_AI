import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { ChatApp } from "@/components/chat/chat-app";
import { FullPageSpinner } from "@/components/ui/full-page-spinner";

export const metadata: Metadata = {
  title: "AI Tutor — StudySearch AI",
  description: "Ask questions and get answers grounded in your NCERT textbooks, with the source passage behind every explanation.",
};

export default function ChatPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<FullPageSpinner label="Opening your tutor…" />}>
        <ChatApp />
      </Suspense>
    </RequireAuth>
  );
}
