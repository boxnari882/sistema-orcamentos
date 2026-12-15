import { Suspense } from "react";
import { AreaLogada } from "@/components/Sessao";

export default function LayoutLogado({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex flex-1 items-center justify-center text-sm text-slate-500">Carregando...</div>}>
      <AreaLogada>{children}</AreaLogada>
    </Suspense>
  );
}
