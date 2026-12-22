import { Navbar } from "@/components/Navbar";
import { LoginClient } from "@/components/LoginClient";

function sanitizeNextPath(raw?: string): string {
  if (!raw || typeof raw !== "string") return "/clubs";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/clubs";
  }
  return trimmed;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  const resolved = await searchParams;
  const safeNext = sanitizeNextPath(resolved.next);
  const initialMode = resolved.mode === "signup" ? "signup" : "signin";

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
      <Navbar />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6">
        <LoginClient nextPath={safeNext} initialMode={initialMode} />
      </main>
    </div>
  );
}
