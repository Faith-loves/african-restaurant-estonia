"use client";

import { Bell, CheckCircle2, Gift, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type User } from "firebase/auth";
import { useRouter } from "next/navigation";

import { useAdminAuth } from "@/context/AdminAuthContext";

type NotificationItem = {
  id: string;
  type: "order" | "catering" | "gift-box";
  resourceId: string;
  reference: string;
  requesterName: string | null;
  createdAt: string | null;
  read: boolean;
};

function notificationTitle(type: NotificationItem["type"]) {
  if (type === "order") return "New Order";
  if (type === "gift-box") return "New Gift Box Request";
  return "New Catering Request";
}

function notificationDescription(notification: NotificationItem) {
  if (notification.type === "order") return `New food order${notification.requesterName ? ` from ${notification.requesterName}` : ""}`;
  if (notification.type === "gift-box") return `New Food Gift Box request${notification.requesterName ? ` from ${notification.requesterName}` : ""}`;
  return `New catering request${notification.requesterName ? ` from ${notification.requesterName}` : ""}`;
}

function notificationIcon(type: NotificationItem["type"]) {
  if (type === "order") return ShoppingBag;
  if (type === "gift-box") return Gift;
  return UtensilsCrossed;
}

function relativeTime(value: string | null) {
  if (!value) return "Just now";
  const difference = Date.now() - new Date(value).getTime();
  if (difference < 60_000) return "Just now";
  if (difference < 3_600_000) return `${Math.floor(difference / 60_000)}m ago`;
  if (difference < 86_400_000) return `${Math.floor(difference / 3_600_000)}h ago`;
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(new Date(value));
}

type NotificationResponse =
  | { unchanged: true; revision: string }
  | { notifications: NotificationItem[]; unreadCount: number; revision: string }
  | { retryAfter: number; denied: boolean };

async function loadNotifications(user: User, revision: string | null): Promise<NotificationResponse> {
  const token = await user.getIdToken();
  const query = revision ? "?revision=" + encodeURIComponent(revision) : "";
  const response = await fetch("/api/admin/notifications" + query, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!response.ok) return { retryAfter: response.status === 429 ? 900_000 : 180_000, denied: response.status === 401 || response.status === 403 };
  return await response.json() as NotificationResponse;
}

const POLL_MS = 180_000;
const FULL_REFRESH_MS = 1_800_000;
const OPEN_REFRESH_MS = 60_000;

export default function AdminNotificationBell() {
  const { user, authorized, loading: adminLoading, hasPermission } = useAdminAuth();
  const orders = hasPermission("manageOrders");
  const catering = hasPermission("manageCatering");
  if (!user || !authorized || adminLoading || (!orders && !catering)) return null;
  return <NotificationBellSession key={`${user.uid}:${orders}:${catering}`} user={user}/>;
}

function NotificationBellSession({user}:{user:User}) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const active = useRef(false);
  const inFlight = useRef(false);
  const lastRequest = useRef(0);
  const lastFull = useRef(0);
  const retryAt = useRef(0);
  const revision = useRef<string|null>(null);
  const generation = useRef(0);

  const refresh = useCallback(async (forceFull = false) => {
    const now = Date.now();
    if (!active.current || inFlight.current || now < retryAt.current) return;
    if (forceFull ? now - lastFull.current < OPEN_REFRESH_MS : now - lastRequest.current < 120_000) return;
    const requestedRevision = forceFull || now - lastFull.current >= FULL_REFRESH_MS ? null : revision.current;
    inFlight.current = true;
    lastRequest.current = now;
    const requestGeneration = generation.current;
    try {
      const result = await loadNotifications(user, requestedRevision);
      if (!active.current || requestGeneration !== generation.current) return;
      if ("retryAfter" in result) {
        retryAt.current = Date.now() + result.retryAfter;
        if (result.denied) {
          setNotifications([]); setUnreadCount(0); revision.current = null; lastFull.current = 0;
        }
        return;
      }
      revision.current = result.revision;
      if (!("unchanged" in result)) {
        setNotifications(result.notifications);
        setUnreadCount(result.unreadCount);
        lastFull.current = Date.now();
      }
    } catch {
      retryAt.current = Date.now() + POLL_MS;
    } finally { inFlight.current = false; }
  },[user]);

  useEffect(() => {
    active.current = true;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    refreshIfVisible();
    const timer = window.setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      active.current = false;
      ++generation.current;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refresh]);

  async function openNotification(notification: NotificationItem) {
    if (!notification.read) {
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/admin/notifications", { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ id: notification.id }) });
        if (response.ok && active.current) {
          ++generation.current;
          revision.current = null;
          setNotifications(current => current.map(item => item.id === notification.id ? {...item, read:true} : item));
          setUnreadCount(current => Math.max(0, current - 1));
        }
      } catch {
        // Navigation remains useful if marking read is temporarily unavailable.
      }
    }
    setOpen(false);
    router.push(`/admin/orders#${notification.type === "order" ? "orders" : notification.type === "gift-box" ? "gift-box" : "catering"}`);
  }

  return (
    <div className="fixed right-4 top-20 z-50 sm:right-6">
      <button type="button" onClick={() => { if (!open) void refresh(true); setOpen(!open); }} aria-label={unreadCount ? `${unreadCount} unread notifications` : "Notifications"} aria-expanded={open} aria-controls="admin-notification-panel" className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-[#321B29]/10 bg-white text-[#321B29] shadow-lg transition hover:border-[#D89A27]"><Bell size={19} />{unreadCount > 0 && <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#B9472E] px-1 text-[10px] font-extrabold text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}</button>
      {open && <div id="admin-notification-panel" role="dialog" aria-label="Admin notifications" className="absolute right-0 mt-3 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-[#321B29]/10 bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#321B29]/10 px-4 py-3"><p className="text-sm font-extrabold text-[#321B29]">Notifications</p><CheckCircle2 size={16} className="text-[#B9472E]" /></div><div className="max-h-[min(65vh,460px)] overflow-y-auto">{notifications.length === 0 ? <p className="px-4 py-8 text-center text-sm font-semibold text-[#151313]/55">No new notifications</p> : notifications.map((notification) => { const Icon = notificationIcon(notification.type); return <button key={notification.id} type="button" onClick={() => void openNotification(notification)} className={`flex w-full items-start gap-3 border-b border-[#321B29]/10 px-4 py-3 text-left transition hover:bg-[#FFF8EC] ${notification.read ? "opacity-60" : "bg-[#FFF8EC]/60"}`}><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#321B29] text-[#D89A27]"><Icon size={15} /></span><span className="min-w-0"><span className="block text-xs font-extrabold text-[#321B29]">{notificationTitle(notification.type)}</span><span className="mt-0.5 block break-words text-xs font-bold text-[#321B29]">{notification.reference}</span><span className="mt-1 block text-xs font-semibold leading-5 text-[#151313]/60">{notificationDescription(notification)}</span><span className="mt-1 block text-[10px] font-bold text-[#151313]/45">{relativeTime(notification.createdAt)}</span></span></button>; })}</div></div>}
    </div>
  );
}
