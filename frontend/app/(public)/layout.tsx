import type { ReactNode } from "react";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { VisitCounter } from "@/features/visit-counter";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      <VisitCounter />
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
