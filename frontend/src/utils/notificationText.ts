import type { NotificationDto } from "@/stores/notifications/types";

export function notificationPreview(item: NotificationDto) {
  const { type, payload } = item;
  const name = String(
    payload.senderName ??
      payload.requesterName ??
      payload.friendName ??
      "Пользователь"
  );
  const sender = String(
    payload.senderId ?? payload.requesterId ?? payload.friendId ?? name
  );

  if (type === "SYSTEM") {
    return {
      group: "system",
      title:
        payload.category === "RELEASE" ? "Обновление Favorite" : "Favorite",
      text: String(payload.title ?? "Новость Favorite"),
      icon: "ph:film-slate-fill",
      sender: null,
    };
  }

  if (type === "CHAT_MESSAGE") {
    return {
      group: "chat",
      title: name,
      text: String(payload.preview ?? "").trim() || "Новое сообщение",
      icon: "ph:chat-circle",
      sender,
    };
  }

  const [text, icon] = {
    FRIEND_REQUEST: ["Хочет добавить вас в друзья", "ph:user-plus"],
    FRIEND_ACCEPTED: ["Заявка в друзья принята", "ph:user-check"],
    FRIEND_REJECTED: ["Заявка в друзья отклонена", "ph:user-minus"],
  }[type] ?? ["Событие дружбы", "ph:users"];

  return { group: "friends", title: name, text, icon, sender };
}

export function notificationTarget(item: NotificationDto): string {
  if (item.type === "SYSTEM") return "/notifications?section=system";
  if (item.type === "CHAT_MESSAGE") {
    const id = item.payload.senderId;

    return typeof id === "string" && id
      ? `/chat/${encodeURIComponent(id)}`
      : "/chat";
  }

  return item.type === "FRIEND_REQUEST" ? "/friends?tab=requests" : "/friends";
}
