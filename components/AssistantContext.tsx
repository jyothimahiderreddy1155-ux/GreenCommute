"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { PlanTripPageContext } from "@/lib/domain/assistant";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  engine?: string;
  pageLabel?: string;
};

export const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hi! I'm your EVS Assistant. I can help you plan eco-friendly trips, understand vehicle emissions and find better transportation options. How can I help?",
  engine: "EVS Assistant",
};

type AssistantContextValue = {
  messages: ChatMessage[];
  isOpen: boolean;
  isMinimized: boolean;
  setIsOpen: (open: boolean) => void;
  setIsMinimized: (min: boolean) => void;
  addMessage: (msg: ChatMessage) => void;
  clearConversation: () => void;
  planTripContext: PlanTripPageContext | null;
  setPlanTripContext: (ctx: PlanTripPageContext | null) => void;
  activeGroupId: string | null;
  setActiveGroupId: (id: string | null) => void;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

export function AssistantProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  const storageKey = `evs_assistant_chat_${userId}`;

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = window.sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as ChatMessage[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // ignore storage errors
      }
    }
    return [WELCOME_MESSAGE];
  });

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [planTripContext, setPlanTripContext] = useState<PlanTripPageContext | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, storageKey]);

  const addMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const clearConversation = useCallback(() => {
    const reset = [WELCOME_MESSAGE];
    setMessages(reset);
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(reset));
    } catch {
      // ignore
    }
  }, [storageKey]);

  return (
    <AssistantContext.Provider
      value={{
        messages,
        isOpen,
        isMinimized,
        setIsOpen,
        setIsMinimized,
        addMessage,
        clearConversation,
        planTripContext,
        setPlanTripContext,
        activeGroupId,
        setActiveGroupId,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) {
    throw new Error("useAssistant must be used inside AssistantProvider.");
  }
  return ctx;
}
