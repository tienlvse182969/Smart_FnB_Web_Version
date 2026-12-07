import { useEffect, useRef } from "react";
import Hero from "./Hero";
import SiteHeader from "./SiteHeader";
import ProblemSection from "./ProblemSection";
import HowItWorks from "./HowItWorks";
import Differentiators from "./Differentiators";
import RoleCards from "./RoleCards";
import MultiBranchDashboard from "./MultiBranchDashboard";
import FitSection from "./FitSection";
import FaqSection from "./FaqSection";
import Footer from "./Footer";
import { useScrollReveal } from "./useScrollReveal";

type LandingPageProps = {
  onGoToLogin: () => void;
};

export default function LandingPage({ onGoToLogin }: LandingPageProps) {
  // Đo chiều cao header để Hero lấp vừa phần còn lại của màn hình đầu tiên.
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    const root = rootRef.current;
    if (!header || !root) return;
    const sync = () => root.style.setProperty("--landing-header-h", `${header.offsetHeight}px`);
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  // Các khối gắn data-reveal hiện dần khi cuộn tới.
  useScrollReveal(rootRef);

  return (
    <div ref={rootRef} className="overflow-x-clip bg-white">
      <SiteHeader ref={headerRef} onLogin={onGoToLogin} />

      <Hero />
      <ProblemSection />
      <HowItWorks />
      <Differentiators />
      <RoleCards />
      <MultiBranchDashboard />
      <FitSection />
      <FaqSection />
      <Footer />
    </div>
  );
}
