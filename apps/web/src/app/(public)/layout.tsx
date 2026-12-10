import { Suspense } from "react";
import { SiteFooter } from "@/components/site/site-footer";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>
      {children}
      {/* ! usePathname in the footer requires Suspense with cacheComponents */}
      <Suspense fallback={null}>
        <SiteFooter />
      </Suspense>
    </div>
  );
}
