import { Navbar } from "@/components/Navbar";
import { SplitSandbox } from "@/components/SplitSandbox";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F2]">
      <Navbar />
      <SplitSandbox />
    </div>
  );
}
