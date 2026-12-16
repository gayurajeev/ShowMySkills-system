"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  animate,
  motion,
  MotionConfig,
  useMotionValue,
  useScroll,
  useSpring,
} from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

function isFixedOrSticky(el) {
  if (!el || typeof window === "undefined") return false;
  const pos = window.getComputedStyle(el).position;
  return pos === "fixed" || pos === "sticky";
}

export default function PageMotion({ children }) {
  const pathname = usePathname();
  const containerRef = useRef(null);
  const opacity = useMotionValue(1);
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    opacity.set(1);
    if (!pathname) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) return;

    // Route fade-in without transforming root container (keeps fixed/sticky UI intact).
    const animation = animate(opacity, [0.85, 1], {
      duration: 0.24,
      ease: [0.22, 1, 0.36, 1],
    });

    const ctx = gsap.context(() => {
      const root = containerRef.current;
      if (!root) return;

      // 1. Explicit hero elements animate immediately on mount
      const heroes = root.querySelectorAll('[data-animate="hero"]');
      if (heroes.length > 0) {
        gsap.fromTo(
          heroes,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.55,
            stagger: 0.08,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      }

      // 2. Explicit scroll-reveal elements & natural page sections/articles
      const candidates = root.querySelectorAll(
        '[data-animate="reveal"], main > section, main > div > section, article'
      );
      candidates.forEach((el) => {
        if (
          el.dataset.gsapAnimated ||
          el.closest("[data-no-auto-animate]") ||
          isFixedOrSticky(el)
        ) {
          return;
        }
        el.dataset.gsapAnimated = "true";

        const rect = el.getBoundingClientRect();
        const alreadyInView = rect.top < window.innerHeight * 0.92;
        if (alreadyInView) {
          gsap.fromTo(
            el,
            { opacity: 0, y: 16 },
            {
              opacity: 1,
              y: 0,
              duration: 0.45,
              ease: "power2.out",
              clearProps: "transform",
            }
          );
        } else {
          gsap.fromTo(
            el,
            { opacity: 0, y: 24 },
            {
              opacity: 1,
              y: 0,
              duration: 0.55,
              ease: "power3.out",
              clearProps: "transform",
              scrollTrigger: {
                trigger: el,
                start: "top 90%",
                once: true,
              },
            }
          );
        }
      });

      // 3. Explicit stagger groups
      const staggerGroups = root.querySelectorAll("[data-animate-stagger]");
      staggerGroups.forEach((group) => {
        const items = group.querySelectorAll("[data-animate-item]");
        if (!items.length) return;
        gsap.fromTo(
          items,
          { opacity: 0, y: 20, scale: 0.98 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.48,
            stagger: 0.07,
            ease: "power3.out",
            clearProps: "transform",
            scrollTrigger: {
              trigger: group,
              start: "top 88%",
              once: true,
            },
          }
        );
      });
    }, containerRef);

    const refreshTimer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 180);

    const stop = () => {
      animation.stop();
      opacity.set(1);
    };

    preference.addEventListener("change", stop);
    return () => {
      window.clearTimeout(refreshTimer);
      preference.removeEventListener("change", stop);
      stop();
      ctx.revert();
    };
  }, [pathname, opacity]);

  return (
    <MotionConfig reducedMotion="user">
      {/* Global top scroll progress indicator */}
      <motion.div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#009689] via-[#4B9C93] to-teal-300 origin-left z-50 pointer-events-none"
        style={{ scaleX }}
      />
      <motion.div ref={containerRef} data-page-motion style={{ opacity }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}
