import { Navbar } from "@/components/Navbar";
import { ClubsLobbyClient } from "@/components/ClubsLobbyClient";

export default function ClubsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
      <Navbar />
      <ClubsLobbyClient />
    </div>
  );
}
