import {
  CalendarDays,
  Car,
  CircleHelp,
  ClipboardCheck,
  HandCoins,
  LayoutDashboard,
  Settings,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export const RAIL_ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  CalendarDays,
  Users,
  ClipboardCheck,
  Wallet,
  UserCog,
  Car,
  Settings,
  CircleHelp,
  HandCoins,
};

export function RailIcon({ name }: { name: string }) {
  const Icon = RAIL_ICONS[name] ?? LayoutDashboard;
  return <Icon size={20} strokeWidth={1.8} aria-hidden />;
}
