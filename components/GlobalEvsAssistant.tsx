"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Maximize2, MessageSquare, Minus, RotateCcw, Send, X } from "lucide-react";
import { useAssistant } from "@/components/AssistantContext";

function getPageMeta(pathname: string): {
  label: string;
  suggestions: string[];
} {
  if (pathname === "/dashboard") {
    return {
      label: "Dashboard",
      suggestions: [
        "How much CO2 did my previous trip produce?",
        "How can I reduce my monthly CO2 and NOx emissions?",
        "Compare petrol, diesel, CNG, EV, and Metro emissions",
      ],
    };
  }
  if (pathname.startsWith("/dashboard/plan")) {
    return {
      label: "Plan a Trip",
      suggestions: [
        "Which transportation option is best for my current trip?",
        "Compare CO2, NOx, and PM2.5 for my current route",
        "Why were walking or bicycle options filtered?",
      ],
    };
  }
  if (pathname.startsWith("/dashboard/groups")) {
    return {
      label: "Group Trips",
      suggestions: [
        "Which option produces the least emissions for our group?",
        "Compare separate cars vs one shared car for our group",
        "How does vehicle capacity affect group CO2e?",
      ],
    };
  }
  if (pathname.startsWith("/dashboard/history")) {
    return {
      label: "My Trips",
      suggestions: [
        "How much CO2 did my previous trip produce?",
        "How much money can I save using public transport?",
        "What is my multi-pollutant emission summary?",
      ],
    };
  }
  if (pathname.startsWith("/dashboard/profile")) {
    return {
      label: "Profile",
      suggestions: [
        "What is my preferred mode and vehicle setup?",
        "How does my electricity grid factor affect EV emissions?",
        "Which eco-friendly transport option fits my commute?",
      ],
    };
  }
  return {
    label: "EVS Workspace",
    suggestions: [
      "Which transportation option is best for my commute?",
      "Compare petrol, diesel, CNG, EV, and Metro emissions",
      "How does group travel reduce CO2 and NOx?",
    ],
  };
}

export function GlobalEvsAssistant() {
  const pathname = usePathname();
  const {
    messages,
    isOpen,
    isMinimized,
    setIsOpen,
    setIsMinimized,
    addMessage,
    clearConversation,
    planTripContext,
    activeGroupId,
  } = useAssistant();

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(0);

  const pageMeta = getPageMeta(pathname);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isMinimized]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    setInput("");
    seqRef.current += 1;
    addMessage({
      id: `u-${seqRef.current}`,
      role: "user",
      text: trimmed,
      pageLabel: pageMeta.label,
    });
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          pageContext: {
            pathname,
            pageLabel: pageMeta.label,
            planTrip: pathname.startsWith("/dashboard/plan") ? planTripContext ?? undefined : undefined,
            groupId: pathname.startsWith("/dashboard/groups") ? activeGroupId ?? undefined : undefined,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error ?? "EVS Assistant failed to respond.");
      }
      seqRef.current += 1;
      addMessage({
        id: `a-${seqRef.current}`,
        role: "assistant",
        text: json.answer,
        engine: json.engine,
        pageLabel: json.pageLabel ?? pageMeta.label,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error reaching EVS Assistant.";
      setError(msg);
      seqRef.current += 1;
      addMessage({
        id: `e-${seqRef.current}`,
        role: "assistant",
        text: `Unable to complete request: ${msg}`,
        engine: "Connection Error",
      });
    } finally {
      setLoading(false);
    }
  }

  function handleLauncherClick() {
    if (!isOpen) {
      setIsOpen(true);
      setIsMinimized(false);
    } else if (isMinimized) {
      setIsMinimized(false);
    } else {
      setIsOpen(false);
    }
  }

  return (
    <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {isOpen && (
        <section
          aria-label="EVS Assistant Panel"
          className="flex w-[calc(100vw-2rem)] max-w-[410px] flex-col overflow-hidden rounded-2xl border border-emerald-800/25 bg-white shadow-2xl dark:border-emerald-500/30 dark:bg-[#111c19]"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-[#062920] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-emerald-950">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-bold leading-tight">EVS Assistant</p>
                <p className="text-[11px] text-emerald-300/80">
                  Context: {pageMeta.label}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={clearConversation}
                title="Start new conversation"
                aria-label="Clear conversation"
                className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-900 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsMinimized(!isMinimized)}
                title={isMinimized ? "Expand" : "Minimize"}
                aria-label={isMinimized ? "Expand EVS Assistant" : "Minimize EVS Assistant"}
                className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-900 hover:text-white"
              >
                {isMinimized ? <Maximize2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close"
                aria-label="Close EVS Assistant"
                className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-900 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!isMinimized && (
            <>
              {/* Page-aware suggested prompts */}
              <div className="border-b border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-emerald-950 dark:bg-[#0b1412]">
                <div className="flex flex-wrap gap-1.5">
                  {pageMeta.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={loading}
                      onClick={() => sendQuestion(s)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-left text-[11px] font-medium text-slate-700 hover:border-emerald-500 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-[#111c19] dark:text-emerald-100 dark:hover:bg-emerald-950"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Conversation History */}
              <div className="h-72 space-y-2.5 overflow-y-auto p-3.5">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 text-xs whitespace-pre-line ${
                      m.role === "user"
                        ? "ml-auto max-w-[85%] bg-emerald-800 text-white"
                        : "max-w-[92%] bg-slate-100 text-slate-900 dark:bg-[#0b1412] dark:text-emerald-50"
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.engine && (
                      <p className="mt-1 text-[10px] opacity-60">
                        {m.engine}
                      </p>
                    )}
                  </div>
                ))}
                {loading && (
                  <div className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-[#0b1412] dark:text-emerald-200">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                    EVS Assistant is analysing...
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {error && <p className="px-3.5 pb-1 text-[11px] text-red-600">{error}</p>}

              {/* Input Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuestion(input);
                }}
                className="flex items-center gap-2 border-t border-slate-100 p-3 dark:border-emerald-950"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={`Ask EVS Assistant (${pageMeta.label})...`}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-[#0d1815]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="inline-flex items-center justify-center rounded-xl bg-emerald-800 p-2 text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={handleLauncherClick}
        aria-label="Toggle EVS Assistant"
        className="inline-flex items-center gap-2 rounded-full bg-emerald-800 px-4 py-3 text-xs font-bold text-white shadow-lg ring-2 ring-white/80 transition hover:bg-emerald-900 dark:ring-emerald-950"
      >
        <MessageSquare className="h-4 w-4" />
        <span>{isOpen && !isMinimized ? "Hide EVS Assistant" : "EVS Assistant"}</span>
      </button>
    </div>
  );
}
