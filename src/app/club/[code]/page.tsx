import { Navbar } from "@/components/Navbar";
import { ClubRoomClient } from "@/components/ClubRoomClient";

export default async function ClubRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
      <Navbar />
      <ClubRoomClient code={code.trim().toUpperCase()} />
    </div>
  );
}
