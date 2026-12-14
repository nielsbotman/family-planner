import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { api } from "../lib/api";
import { Modal } from "./Modal";
import { PinLogin } from "./PinLogin";

/** Shows its children only to a logged-in parent; otherwise asks for a PIN first. */
export function ParentGate({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: api.me });
  if (!me) return null;
  if (me.parent) return <>{children}</>;
  return (
    <Modal onClose={onClose}>
      <PinLogin />
    </Modal>
  );
}
