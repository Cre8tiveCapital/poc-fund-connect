import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { getMyNotifications, markNotificationRead } from "@/lib/viral.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";

export function NotificationsCard() {
  const fetchNotifications = useServerFn(getMyNotifications);
  const markRead = useServerFn(markNotificationRead);
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => fetchNotifications(),
  });
  const notifications = data?.notifications ?? [];
  if (notifications.length === 0) return null;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bell className="h-4 w-4 text-primary" /> Notifications
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {notifications.map((n: any) => (
          <div
            key={n.id}
            className={`rounded-xl border p-3 ${n.read_at ? "opacity-60" : "border-primary/40 bg-primary/5"}`}
          >
            <p className="text-sm font-medium text-card-foreground">{n.title}</p>
            {n.body && <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {n.link && (
                <Link to={n.link} className="text-xs font-medium text-primary hover:underline">
                  View
                </Link>
              )}
              {!n.read_at && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2 text-xs"
                  onClick={async () => {
                    await markRead({ data: { id: n.id } });
                    qc.invalidateQueries({ queryKey: ["my-notifications"] });
                  }}
                >
                  Mark read
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
