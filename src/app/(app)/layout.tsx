import { FamilyProvider } from "@/components/family-provider";
import { BottomNav } from "@/components/bottom-nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <FamilyProvider>
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+6.5rem)]">{children}</div>
      <BottomNav />
    </FamilyProvider>
  );
}
