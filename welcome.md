i want this type of preloader which will greet and welcome the useer on startup

Greeting Preloader · @odysseyui
https://21st.dev/@odysseyui/components/components-preloaders-greetings

You are given a task to integrate an existing React component in the codebase

The codebase should support:
- shadcn project structure  
- Tailwind CSS
- Typescript

If it doesn't, provide instructions on how to setup project via shadcn CLI, install Tailwind or Typescript.

Determine the default path for components and styles. 
If default path for components is not /components/ui, provide instructions on why it's important to create this folder
Copy-paste this component to /components/ui folder:
```tsx
components-preloaders-greetings.tsx
"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { motion, AnimatePresence } from "framer-motion";

interface Greeting {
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
  { text: "Bonjour", language: "French" },
  { text: "안녕하세요", language: "Korean" },
  { text: "Hola", language: "Spanish" },
  { text: "Ciao", language: "Italian" },
  { text: "Hallo", language: "German" },
  { text: "नमस्ते", language: "Hindi" },
  { text: "こんにちは", language: "Japanese" },
];

function DynamicText({
  onComplete,
  greetingList,
  intervalMs = 300,
}: DynamicTextProps) {
  const greetings =
    greetingList && greetingList.length > 0 ? greetingList : defaultGreetings;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    if (!isAnimating) return;

    const interval = setInterval(() => {
      setCurrentIndex((prevIndex) => {
        const nextIndex = prevIndex + 1;
        if (nextIndex >= greetings.length) {
          clearInterval(interval);
          setIsAnimating(false);
          if (onComplete) onComplete();
          return prevIndex;
        }
        return nextIndex;
      });
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isAnimating, greetings, onComplete, intervalMs]);

  const textVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: { y: 0, opacity: 1 },
    exit: { y: -100, opacity: 0 },
  };

  return (
    <section
      className="flex min-h-50 items-center justify-center gap-1 p-4"
      aria-label="Rapid greetings in different languages"
    >
      <div className="relative h-16 w-60 flex items-center justify-center overflow-visible">
        {isAnimating ? (
          <AnimatePresence mode="popLayout">
            <motion.div
              key={currentIndex}
              className="absolute flex items-center gap-2 text-2xl xl:text-3xl font-medium text-foreground"
              aria-live="off"
              initial={textVariants.hidden}
              animate={textVariants.visible}
              exit={textVariants.exit}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <div
                className="h-2 w-2 rounded-full bg-foreground"
                aria-hidden="true"
              />
              {greetings[currentIndex].text}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="flex items-center gap-2 text-2xl font-medium text-foreground">
            <div
              className="h-2 w-2 rounded-full bg-foreground"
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
  intervalMs = 300,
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

    gsap.set(overlay, { y: 0 });

    if (!fullPage) return;

    overlay.style.zIndex = "11000";
    gsap.set(overlay, { zIndex: 11000 });
    gsap.set("#navbar", { autoAlpha: 0, y: -30 });
    gsap.set("#main-content h1, #main-content h2", { autoAlpha: 0, y: 30 });
    gsap.set("#projectHeader", { autoAlpha: 0, y: 20 });
    gsap.set("#hr", {
      autoAlpha: 0,
      scaleX: 0,
      width: "100%",
      transformOrigin: "center center",
    });
  }, [fullPage]);

  const handleComplete = () => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const tl = gsap.timeline({
      defaults: { ease: "power2.out", duration: 0.8 },
      onComplete: () => setDone(true),
    });

    tl.to(overlay, { yPercent: -110, duration: 1 });

    if (!fullPage) return;

    tl.to("#navbar", { y: 0, autoAlpha: 1, duration: 0.6 }, "-=0.6");
    tl.to(
      "#main-content h1, #main-content h2",
      { y: 0, autoAlpha: 1, stagger: 0.12, duration: 0.8 },
      "-=0.4",
    );
    tl.to("#projectHeader", { y: 0, autoAlpha: 1, duration: 0.6 }, "-=0.4");
    tl.to(
      "#hr",
      {
        scaleX: 1,
        autoAlpha: 1,
        duration: 0.8,
        transformOrigin: "center center",
      },
      "-=0.4",
    );
  };

  if (done) return null;

  return (
    <div
      ref={overlayRef}
      className={
        fullPage
          ? "fixed inset-0 z-9999 flex items-center justify-center bg-background"
          : "absolute inset-0 z-20 flex items-center justify-center bg-background"
      }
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


demo.tsx
"use client";

import GreetingPreloader from "@/components/ui/components-preloaders-greetings";

export default function GreetingPreloaderDemo() {
  return (
    <div className="relative w-full h-screen bg-background">
      <GreetingPreloader fullPage={false} />
    </div>
  );
}

```

Install NPM dependencies:
```bash
gsap, framer-motion
```

Implementation Guidelines
 1. Analyze the component structure and identify all required dependencies
 2. Review the component's argumens and state
 3. Identify any required context providers or hooks and install them
 4. Questions to Ask
 - What data/props will be passed to this component?
 - Are there any specific state management requirements?
 - Are there any required assets (images, icons, etc.)?
 - What is the expected responsive behavior?
 - What is the best place to use this component in the app?

Steps to integrate
 0. Copy paste all the code above in the correct directories
 1. Install external dependencies
 2. Fill image assets with Unsplash stock images you know exist
 3. Use lucide-react icons for svgs or logos if component requires them

# Personal taste
Personal · v1