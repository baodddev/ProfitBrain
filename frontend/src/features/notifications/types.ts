/** Khớp `NotificationDto` của backend. */
export interface AppNotification {
  id: string;
  type: 'report.completed' | 'report.failed' | 'kpi.alert' | string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}
