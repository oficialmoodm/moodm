import { ReactNode } from "react";
import { TitleBar } from "../components/window/TitleBar";
import { Sidebar, NavTabId } from "../components/navigation/Sidebar";

interface AppLayoutProps {
  currentTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  children: ReactNode;
}

export function AppLayout({ currentTab, onSelectTab, children }: AppLayoutProps) {
  return (
    <div className="app-shell">
      <TitleBar />
      <div className="workspace">
        <Sidebar currentTab={currentTab} onSelectTab={onSelectTab} />
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
