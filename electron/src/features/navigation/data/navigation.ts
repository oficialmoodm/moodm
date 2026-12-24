import type { ComponentType } from "react";
import {
  Home7Fill,
  Search3Fill,
  BookmarksFill,
  User2Fill,
  Settings4Fill,
} from "@mingcute/react";

export interface NavItem {
  id: string;
  label: string;
  href?: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
}

export const sidebarNavItems: NavItem[] = [
  { id: "home", label: "Inicio", href: "/", Icon: Home7Fill },
  { id: "search", label: "Buscar", Icon: Search3Fill },
  { id: "library", label: "Biblioteca", href: "/library", Icon: BookmarksFill },
  { id: "profile", label: "Perfil y Personas", href: "/profile", Icon: User2Fill },
  { id: "settings", label: "Configuración", Icon: Settings4Fill },
];
