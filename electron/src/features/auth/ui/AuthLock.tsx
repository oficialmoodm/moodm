import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import MoodmFrame from "@/features/moodm/MoodmFrame";
import { MoGuide } from "@/features/moodm/MoGuide";

export function AuthLock({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const status = useAuthStore((state) => state.status);
  const initialize = useAuthStore((state) => state.initialize);

  const allowExplicitLoginRoute =
    pathname === "/login" && new URLSearchParams(search).get("switch") === "1";

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    if (status === "anonymous" && pathname !== "/login") {
      navigate("/login", { replace: true });
    }
    if (
      (status === "authenticated" || status === "local") &&
      pathname === "/login" &&
      !allowExplicitLoginRoute
    ) {
      navigate("/", { replace: true });
    }
  }, [pathname, allowExplicitLoginRoute, navigate, status]);

  if (
    status === "initializing" ||
    (status === "anonymous" && pathname !== "/login") ||
    ((status === "authenticated" || status === "local") &&
      pathname === "/login" &&
      !allowExplicitLoginRoute)
  ) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-bg-primary">
        <span className="h-[22px] w-[22px] animate-spin rounded-full border-2 border-text-tertiary border-t-text-primary" />
      </div>
    );
  }

  return pathname === "/login" ? children : (
    <>
      <MoodmFrame>{children}</MoodmFrame>
      <MoGuide />
    </>
  );
}

export default AuthLock;
