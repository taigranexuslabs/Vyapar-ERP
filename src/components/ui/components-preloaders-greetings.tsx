"use client";

import { AnimatePresence, motion } from "framer-motion";
import gsap from "gsap";
import { useCallback, useEffect, useRef, useState } from "react";

export interface Greeting {
  text: string;
  language: string;
}

interface DynamicTextProps {
  onComplete?: () => void;
  greetingList?: Greeting[];
  intervalMs?: number;
}

const defaultGreetings: Greeting[] = [
  { text: "Hello", language: "English" },
  { text: "Namaste", language: "Nepali" },
  { text: "Bonjour", language: "French" },
  { text: "Hola", language: "Spanish" },
  { text: "Ciao", language: "Italian" },
  { text: "Hallo", language: "German" },
  { text: "नमस्ते", language: "Hindi" },
  { text: "Welcome", language: "Vyapar ERP" },
];

function DynamicText({
  onComplete,
  greetingList,
  intervalMs = 650,
}: DynamicTextProps) {
  const greetings =
    greetingList && greetingList.length > 0 ? greetingList : defaultGreetings;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    if (!isAnimating) return;

    const interval = window.setInterval(() => {
      setCurrentIndex((previousIndex) => {
        const nextIndex = previousIndex + 1;
        if (nextIndex >= greetings.length) {
          window.clearInterval(interval);
          setIsAnimating(false);
          onComplete?.();
          return previousIndex;
        }
        return nextIndex;
      });
    }, intervalMs);

    return () => window.clearInterval(interval);
  }, [greetings, intervalMs, isAnimating, onComplete]);

  const textVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: { y: 0, opacity: 1 },
    exit: { y: -100, opacity: 0 },
  };

  return (
    <section
      className="flex min-h-[200px] items-center justify-center p-4"
      aria-label="Welcome greetings"
    >
      <div className="relative flex h-20 w-full max-w-[280px] items-center justify-center overflow-visible">
        {isAnimating ? (
          <AnimatePresence mode="popLayout">
            <motion.div
              key={currentIndex}
              className="absolute flex items-center gap-3 text-2xl font-medium text-slate-900 xl:text-3xl"
              aria-live="off"
              initial={textVariants.hidden}
              animate={textVariants.visible}
              exit={textVariants.exit}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <div
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600"
                aria-hidden="true"
              />
              {greetings[currentIndex].text}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="flex items-center gap-3 text-2xl font-medium text-slate-900">
            <div
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600"
              aria-hidden="true"
            />
            {greetings[currentIndex].text}
          </div>
        )}
      </div>
    </section>
  );
}

export default function GreetingPreloader({
  greetings,
  intervalMs = 650,
  fullPage = true,
}: {
  greetings?: Greeting[];
  intervalMs?: number;
  fullPage?: boolean;
}) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    gsap.set(overlay, { y: 0, zIndex: fullPage ? 11000 : 20 });
  }, [fullPage]);

  const handleComplete = useCallback(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const timeline = gsap.timeline({
      defaults: { ease: "power2.out", duration: 0.8 },
      onComplete: () => setDone(true),
    });

    timeline.to(overlay, { yPercent: -110, duration: 0.8 });
  }, []);

  if (done) return null;

  return (
    <div
      ref={overlayRef}
      className={
        fullPage
          ? "fixed inset-0 z-[9999] flex items-center justify-center bg-white"
          : "absolute inset-0 z-[20] flex items-center justify-center bg-white"
      }
      role="status"
      aria-label="Loading Vyapar ERP"
    >
      <div className="text-center">
        <DynamicText
          onComplete={handleComplete}
          greetingList={greetings}
          intervalMs={intervalMs}
        />
      </div>
    </div>
  );
}
