import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { loadWorkspace } from "./workspace.functions";
import {
  currentMonth,
  useMonth,
  getMemberSession,
  db,
  type Mess,
  type Member,
  type Meal,
  type Expense,
  type Payment,
  type Summary,
  type NotificationItem,
} from "./data";
import { buildLedger, mealRate } from "./accounting";
import { supabase, isSupabaseConfigured } from "@/integrations/supabase/client";
import { getAdminSession, getMessDataById, getMessDataByCode, saveStoredMess } from "./mess-store";
import { loadWorkspaceByCodeFn, loadWorkspaceByIdFn } from "./mess.functions";
import { cacheWorkspaceToIndexedDB, getCachedWorkspaceFromIndexedDB } from "./offline-db";
import { cppApi } from "./api-client";

export interface WorkspacePayload {
  mess: Mess;
  members: Member[];
  isAdmin: boolean;
  meals: Meal[];
  expenses: Expense[];
  payments: Payment[];
  summary: Summary;
  notifications: NotificationItem[];
  userId: string | null;
  ledger?: WorkspaceLedgerEntry[];
}

export interface WorkspaceLedgerEntry {
  id: string;
  name: string;
  status: Member["status"];
  room: string;
  tone: Member["tone"];
  meals: number;
  mealCost: number;
  shared: number;
  due: number;
  deposits: number;
  balance: number;
}

function workspaceScope(): string {
  const memberSession = getMemberSession();
  if (memberSession) return `member:${memberSession.messId || memberSession.code}`;
  const adminSession = getAdminSession();
  if (adminSession) return `admin:${adminSession.messId}`;
  return "authenticated";
}

export const workspaceOptions = (month = currentMonth()) =>
  queryOptions<WorkspacePayload>({
    queryKey: ["workspace", workspaceScope(), month],
    refetchInterval: 3000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<WorkspacePayload> => {
      const memberSession = getMemberSession();
      if (memberSession?.code) {
        let backendError =
          cppApi.getConfigStatus().errorMessage || "Could not load the current mess workspace.";
        // 1. Primary: C++ Drogon REST Backend (when available)
        if (cppApi.isAvailable()) {
          try {
            const cppRes = await cppApi.workspace.getWorkspaceByCode(
              memberSession.code,
              month,
              memberSession.token,
            );
            if (cppRes.data && !cppRes.error) {
              const fullRecord = {
                mess: cppRes.data.mess,
                members: (cppRes.data.members ?? []) as Member[],
                meals: (cppRes.data.meals ?? []) as Meal[],
                expenses: (cppRes.data.expenses ?? []) as Expense[],
                payments: (cppRes.data.payments ?? []) as Payment[],
                notifications: (cppRes.data.notifications ?? []) as NotificationItem[],
              };
              saveStoredMess(cppRes.data.mess.id, fullRecord);
              cacheWorkspaceToIndexedDB(cppRes.data.mess.id, month, cppRes.data).catch(() => {});
              return cppRes.data;
            }
            if (cppRes.error && cppApi.isProduction()) {
              backendError = cppRes.error;
              console.warn(`[Workspace C++ Error] ${cppRes.error}`);
            }
          } catch (err) {
            if (cppApi.isProduction()) {
              backendError = err instanceof Error ? err.message : "C++ backend request failed.";
              console.warn("[Workspace C++ Connection Failed]", err);
            }
          }
        }

        if (cppApi.isProduction()) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            const cachedWs = await getCachedWorkspaceFromIndexedDB<WorkspacePayload>(
              memberSession.messId || memberSession.code,
              month,
            );
            if (cachedWs) return cachedWs;
            throw new Error("You are offline and no cached mess workspace is available.");
          }
          throw new Error(backendError);
        }

        try {
          const sRes = await loadWorkspaceByCodeFn({
            data: {
              code: memberSession.code,
              month,
              memberId: memberSession.memberId || undefined,
              token: memberSession.token,
            },
          });
          if (sRes) {
            const fullRecord = {
              mess: sRes.mess,
              members: (sRes.members ?? []) as Member[],
              meals: (sRes.meals ?? []) as Meal[],
              expenses: (sRes.expenses ?? []) as Expense[],
              payments: (sRes.payments ?? []) as Payment[],
              notifications: (sRes.notifications ?? []) as NotificationItem[],
            };
            saveStoredMess(sRes.mess.id, fullRecord);

            const payload: WorkspacePayload = {
              mess: sRes.mess,
              members: (sRes.members ?? []) as Member[],
              isAdmin: false,
              meals: (sRes.meals ?? []) as Meal[],
              expenses: (sRes.expenses ?? []) as Expense[],
              payments: (sRes.payments ?? []) as Payment[],
              summary: sRes.summary,
              notifications: (sRes.notifications ?? []) as NotificationItem[],
              userId: memberSession.memberId,
            };
            cacheWorkspaceToIndexedDB(sRes.mess.id, month, payload).catch(() => {});
            return payload;
          }
        } catch {
          // ignore
        }

        const storeData = getMessDataByCode(
          memberSession.code,
          month,
          memberSession.memberId || undefined,
        );
        if (storeData) {
          const payload: WorkspacePayload = {
            mess: storeData.mess,
            members: storeData.members,
            isAdmin: false,
            meals: storeData.meals,
            expenses: storeData.expenses,
            payments: storeData.payments,
            summary: storeData.summary,
            notifications: storeData.notifications,
            userId: memberSession.memberId,
          };
          cacheWorkspaceToIndexedDB(storeData.mess.id, month, payload).catch(() => {});
          return payload;
        }

        // Check offline IndexedDB cache if available
        const cachedWs = await getCachedWorkspaceFromIndexedDB<WorkspacePayload>(
          memberSession.messId || memberSession.code,
          month,
        );
        if (cachedWs) {
          return cachedWs;
        }

        // Safe fallback for memberSession to prevent crashes on network hiccups
        return {
          mess: {
            id: memberSession.messId || `mess_${memberSession.code}`,
            name: memberSession.messName || "Shared Mess",
            manager: "Admin",
            address: "Dhaka, Bangladesh",
            start_day: 1,
            currency: "BDT (৳)",
            show_invite_to_members: true,
            meal_categories: [
              "Rice",
              "Vegetables",
              "Fish & meat",
              "Eggs",
              "Cooking oil",
              "Spices",
              "Other food",
            ],
            household_categories: [
              "Wi-Fi",
              "Electricity",
              "Gas",
              "Water",
              "Cleaning",
              "Other household",
            ],
            owner_id: "usr_guest",
          },
          members: [
            {
              id: memberSession.memberId || "mem_guest",
              user_id: null,
              role: "member",
              name: memberSession.memberName || "Member",
              phone: "",
              room: "Unassigned",
              joined: new Date().toISOString().slice(0, 10),
              status: "active",
              tone: "primary",
            },
          ],
          isAdmin: false,
          meals: [],
          expenses: [],
          payments: [],
          summary: {
            food: 0,
            household: 0,
            total_meals: 0,
            deposits: 0,
            active_members: 1,
          },
          notifications: [],
          userId: memberSession.memberId,
        };
      }

      const adminSession = getAdminSession();
      if (adminSession) {
        let backendError =
          cppApi.getConfigStatus().errorMessage || "Could not load the current mess workspace.";
        // 1. Primary: C++ Drogon REST Backend (when available)
        if (cppApi.isAvailable()) {
          try {
            const cppRes = await cppApi.workspace.getWorkspace(month);
            if (cppRes.data && !cppRes.error) {
              const fullRecord = {
                mess: cppRes.data.mess,
                members: (cppRes.data.members ?? []) as Member[],
                meals: (cppRes.data.meals ?? []) as Meal[],
                expenses: (cppRes.data.expenses ?? []) as Expense[],
                payments: (cppRes.data.payments ?? []) as Payment[],
                notifications: (cppRes.data.notifications ?? []) as NotificationItem[],
              };
              saveStoredMess(adminSession.messId, fullRecord);
              if (cppRes.data.mess?.id && cppRes.data.mess.id !== adminSession.messId) {
                saveStoredMess(cppRes.data.mess.id, fullRecord);
              }
              cacheWorkspaceToIndexedDB(adminSession.messId, month, cppRes.data).catch(() => {});
              return cppRes.data;
            }
            if (cppRes.error && cppApi.isProduction()) {
              backendError = cppRes.error;
              console.warn(`[Admin Workspace C++ Error] ${cppRes.error}`);
            }
          } catch (err) {
            if (cppApi.isProduction()) {
              backendError = err instanceof Error ? err.message : "C++ backend request failed.";
              console.warn("[Admin Workspace C++ Connection Failed]", err);
            }
          }
        }

        if (cppApi.isProduction()) {
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            const cachedAdminWs = await getCachedWorkspaceFromIndexedDB<WorkspacePayload>(
              adminSession.messId,
              month,
            );
            if (cachedAdminWs) return cachedAdminWs;
            throw new Error("You are offline and no cached mess workspace is available.");
          }
          throw new Error(backendError);
        }

        try {
          const sRes = await loadWorkspaceByIdFn({
            data: { messId: adminSession.messId, month, token: adminSession.token },
          });
          if (sRes) {
            const fullRecord = {
              mess: sRes.mess,
              members: (sRes.members ?? []) as Member[],
              meals: (sRes.meals ?? []) as Meal[],
              expenses: (sRes.expenses ?? []) as Expense[],
              payments: (sRes.payments ?? []) as Payment[],
              notifications: (sRes.notifications ?? []) as NotificationItem[],
            };
            saveStoredMess(adminSession.messId, fullRecord);

            const payload: WorkspacePayload = {
              mess: sRes.mess,
              members: (sRes.members ?? []) as Member[],
              isAdmin: true,
              meals: (sRes.meals ?? []) as Meal[],
              expenses: (sRes.expenses ?? []) as Expense[],
              payments: (sRes.payments ?? []) as Payment[],
              summary: sRes.summary,
              notifications: (sRes.notifications ?? []) as NotificationItem[],
              userId: adminSession.userId,
            };
            cacheWorkspaceToIndexedDB(adminSession.messId, month, payload).catch(() => {});
            return payload;
          }
        } catch {
          // ignore
        }

        const storeData = getMessDataById(adminSession.messId, month);
        if (storeData) {
          const payload: WorkspacePayload = {
            mess: storeData.mess,
            members: storeData.members,
            isAdmin: true,
            meals: storeData.meals,
            expenses: storeData.expenses,
            payments: storeData.payments,
            summary: storeData.summary,
            notifications: storeData.notifications,
            userId: adminSession.userId,
          };
          cacheWorkspaceToIndexedDB(adminSession.messId, month, payload).catch(() => {});
          return payload;
        }

        // Check offline IndexedDB cache if available
        const cachedAdminWs = await getCachedWorkspaceFromIndexedDB<WorkspacePayload>(
          adminSession.messId,
          month,
        );
        if (cachedAdminWs) {
          return cachedAdminWs;
        }

        // Safe fallback for adminSession
        return {
          mess: {
            id: adminSession.messId,
            name: "My Mess",
            manager: adminSession.name,
            address: "Dhaka, Bangladesh",
            start_day: 1,
            currency: "BDT (৳)",
            show_invite_to_members: true,
            meal_categories: [
              "Rice",
              "Vegetables",
              "Fish & meat",
              "Eggs",
              "Cooking oil",
              "Spices",
              "Other food",
            ],
            household_categories: [
              "Wi-Fi",
              "Electricity",
              "Gas",
              "Water",
              "Cleaning",
              "Other household",
            ],
            owner_id: adminSession.userId,
          },
          members: [
            {
              id: `mem_${adminSession.userId.slice(0, 8)}`,
              user_id: adminSession.userId,
              role: "admin",
              name: adminSession.name,
              phone: "",
              room: "A-1",
              joined: new Date().toISOString().slice(0, 10),
              status: "active",
              tone: "primary",
            },
          ],
          isAdmin: true,
          meals: [],
          expenses: [],
          payments: [],
          summary: {
            food: 0,
            household: 0,
            total_meals: 0,
            deposits: 0,
            active_members: 1,
          },
          notifications: [],
          userId: adminSession.userId,
        };
      }

      if (isSupabaseConfigured()) {
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (user) {
            try {
              const res = (await loadWorkspace({ data: { month } })) as unknown as WorkspacePayload;
              if (res?.mess) {
                cacheWorkspaceToIndexedDB(res.mess.id, month, res).catch(() => {});
                return res;
              }
            } catch {
              const cachedUserWs = await getCachedWorkspaceFromIndexedDB<WorkspacePayload>(
                user.id,
                month,
              );
              if (cachedUserWs) return cachedUserWs;
            }
          }
        } catch {
          // ignore
        }
      }

      if (typeof window !== "undefined") {
        window.location.replace("/");
      }

      return {
        mess: {
          id: "mess_none",
          owner_id: "usr_none",
          name: "Mess Manager",
          manager: "Admin",
          address: "Dhaka, Bangladesh",
          start_day: 1,
          currency: "BDT (৳)",
          show_invite_to_members: true,
          meal_categories: [],
          household_categories: [],
        },
        members: [],
        isAdmin: false,
        meals: [],
        expenses: [],
        payments: [],
        summary: { food: 0, household: 0, total_meals: 0, deposits: 0, active_members: 0 },
        notifications: [],
        userId: null,
      };
    },
  });

export function useWorkspace() {
  const { month } = useMonth();
  const { data } = useSuspenseQuery(workspaceOptions(month));

  const summary = (data?.summary ?? {
    food: 0,
    household: 0,
    total_meals: 0,
    deposits: 0,
    active_members: 0,
  }) as Summary;

  const rate = mealRate(Number(summary?.food ?? 0), Number(summary?.total_meals ?? 0));
  const activeMembersCount = Number(summary?.active_members ?? 0);
  const shared = activeMembersCount > 0 ? Number(summary?.household ?? 0) / activeMembersCount : 0;
  const members = (data?.members ?? []) as Member[];
  const meals = (data?.meals ?? []) as Meal[];
  const payments = (data?.payments ?? []) as Payment[];
  const rawNotifications = (data?.notifications ?? []) as NotificationItem[];
  const ledger = data?.ledger ?? buildLedger(members, meals, payments, rate, shared);

  const targetUserId = data?.userId || (!data?.isAdmin ? getMemberSession()?.memberId : null);
  const ownMember = members.find((m) =>
    targetUserId ? m.id === targetUserId || m.user_id === targetUserId : false,
  );
  const ownLedger = ownMember ? ledger.find((m) => m.id === ownMember.id) : undefined;
  const own = ownMember ? { ...ownMember, ...ownLedger } : undefined;

  const myMemberId =
    own?.id ||
    (data?.userId && members.some((m) => m.id === data.userId) ? data.userId : undefined);
  const myUserId = own?.user_id;

  // Filter notifications: normal members only see broadcasts, notices sent specifically to them, or messages they sent
  const seenNotifKeys = new Set<string>();
  const notifications = rawNotifications.filter((n) => {
    // Deduplicate by ID and recipient key to preserve distinct recipients
    const dedupeKey = `${n.id}_${n.recipient_id ?? "all"}_${n.title}_${n.created_at.slice(0, 16)}`;
    if (seenNotifKeys.has(dedupeKey)) return false;
    seenNotifKeys.add(dedupeKey);

    if (data?.isAdmin) return true;
    if (!n.recipient_id || n.recipient_id === "" || n.recipient_id === "all") return true;
    if (myMemberId && n.recipient_id === myMemberId) return true;
    if (myUserId && n.recipient_id === myUserId) return true;
    if (myMemberId && n.sender_id === myMemberId) return true;
    if (myUserId && n.sender_id === myUserId) return true;
    if (own?.id && (n.recipient_id === own.id || n.sender_id === own.id)) return true;
    return false;
  });

  return {
    ...data,
    month,
    summary,
    rate,
    shared,
    members,
    ledger,
    notifications,
    own,
  };
}
