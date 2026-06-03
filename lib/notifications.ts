import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const STORAGE_KEY = "savify_bill_notif_ids_v2";

type NotifMap = Record<string, string[]>;

async function getMap(): Promise<NotifMap> {
  try {
    const v = await AsyncStorage.getItem(STORAGE_KEY);
    return v ? (JSON.parse(v) as NotifMap) : {};
  } catch {
    return {};
  }
}

async function saveMap(m: NotifMap): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(m));
  } catch {}
}

export async function cancelBillNotifications(billId: string): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const Notifications = await import("expo-notifications");
    const map = await getMap();
    for (const id of map[billId] ?? []) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }
    delete map[billId];
    await saveMap(map);
  } catch {}
}

export async function scheduleBillNotifications(
  billId: string,
  billName: string,
  amount: number,
  currency: string,
  nextDueDateStr: string,
): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const Notifications = await import("expo-notifications");

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    await cancelBillNotifications(billId);

    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return;

    const dueDate = new Date(nextDueDateStr + "T09:00:00");
    const now = new Date();

    const points = [
      {
        days: -7,
        title: "Bill Due in 7 Days",
        body: `${billName}: ${currency} ${amount.toFixed(2)} due in a week`,
      },
      {
        days: -3,
        title: "Bill Due in 3 Days",
        body: `${billName}: ${currency} ${amount.toFixed(2)} due in 3 days`,
      },
      {
        days: -1,
        title: "Bill Due Tomorrow",
        body: `${billName} (${currency} ${amount.toFixed(2)}) is due tomorrow`,
      },
      {
        days: 0,
        title: "Bill Due Today",
        body: `${billName} (${currency} ${amount.toFixed(2)}) is due today`,
      },
      {
        days: 1,
        title: "Bill Overdue!",
        body: `${billName} (${currency} ${amount.toFixed(2)}) was due yesterday`,
      },
    ];

    const ids: string[] = [];

    for (const { days, title, body } of points) {
      const trigger = new Date(dueDate);
      trigger.setDate(trigger.getDate() + days);
      if (trigger > now) {
        try {
          const id = await Notifications.scheduleNotificationAsync({
            content: { title, body, data: { billId } },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: trigger,
            },
          });
          ids.push(id);
        } catch {}
      }
    }

    const map = await getMap();
    map[billId] = ids;
    await saveMap(map);
  } catch {}
}
