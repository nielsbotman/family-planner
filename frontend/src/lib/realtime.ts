import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

// Which cached queries to refresh when the server says a topic changed.
const TOPIC_QUERIES: Record<string, string[][]> = {
  profiles: [["profiles"], ["me"]],
  routines: [["routines"], ["today"]],
  progress: [["today"], ["profiles"]],
  rewards: [["rewards"], ["requests"], ["profiles"]],
  calendar: [["events"], ["calendar-accounts"]],
};

/** Keeps every screen live: the wall tablet and parents' phones update without a refresh. */
export function useRealtime() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let stopped = false;

    const connect = () => {
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}://${location.host}/ws`);
      socket.onopen = () => queryClient.invalidateQueries(); // catch up on anything missed while offline
      socket.onmessage = (event) => {
        const { topic } = JSON.parse(event.data);
        for (const key of TOPIC_QUERIES[topic] ?? []) queryClient.invalidateQueries({ queryKey: key });
      };
      socket.onclose = () => {
        if (!stopped) retry = window.setTimeout(connect, 3000);
      };
    };
    connect();

    return () => {
      stopped = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [queryClient]);
}
