"use client";

import { useRef, useState, useEffect } from "react";
import { motion, useMotionValue, useTransform } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Wallet,
  CalendarDays,
  Clock,
  BadgeCheck,
  CheckCircle,
  XCircle,
  Monitor,
  Bookmark,
} from "lucide-react";
import { getSwipeDirection } from "@/features/internships/feedUtils.mjs";
import {
  formatApplicationEndDate,
  formatStipend,
  formatWorkMode,
  formatLocation,
  getCompanyProfileUrl,
  normalizeOptionalText,
  resolveKnownCompanyLogo,
  shouldAutoScrollSkills,
} from "@/lib/internshipDeck";

/**
 * InternshipCard — Interactive, swipeable internship card.
 *
 * Supports:
 * - Mouse and touch swipe gestures.
 * - Animated ACCEPT and SKIP stamps.
 * - Stacked cards with depth scaling.
 * - Programmatic swipe triggers via action buttons.
 * - Work mode display: Remote, Hybrid, or On-site.
 */
export default function InternshipCard({
  internship,
  isTopCard = false,
  indexOffset = 0,
  onSwipe,
  onOpenDetails,
  swipeDirection = null,
}) {
  const {
    companyName,
    companyLogoText,
    companyLogoSubText,
    roleTitle,
    location,
    mode,
    stipend,
    duration,
    skills = [],
    isVerified,
    isSaved,
    jobType,
    postedTime,
    description,
    applicationDeadline,
  } = internship;

  const cleanDescription = normalizeOptionalText(description);
  const endDateText = formatApplicationEndDate(applicationDeadline);
  const skillsList = Array.isArray(skills) ? skills : [];
  const skillsRef = useRef(null);
  const firstSetRef = useRef(null);
  const animIdRef = useRef(null);
  const isHoveringRef = useRef(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [showRightFade, setShowRightFade] = useState(false);
  const [showLeftFade, setShowLeftFade] = useState(false);

  const getFirstSetWidth = () => {
    if (!firstSetRef.current) return 0;
    const parent = skillsRef.current;
    let gap = 6;
    if (parent && typeof window !== "undefined") {
      const computedGap = parseFloat(
        window.getComputedStyle(parent).columnGap ||
        window.getComputedStyle(parent).gap
      );
      if (!isNaN(computedGap)) gap = computedGap;
    }
    return firstSetRef.current.offsetWidth + gap;
  };

  const checkScroll = () => {
    const el = skillsRef.current;
    const firstSet = firstSetRef.current;
    if (!el) return;
    const contentWidth = firstSet ? firstSet.offsetWidth : el.scrollWidth;
    const overflow = contentWidth > el.clientWidth + 1;
    setHasOverflow(overflow);
    setShowLeftFade(el.scrollLeft > 4);
    setShowRightFade(overflow);
  };

  const stopAutoScroll = (resetToStart = true) => {
    if (animIdRef.current) {
      cancelAnimationFrame(animIdRef.current);
      animIdRef.current = null;
    }
    isHoveringRef.current = false;
    if (resetToStart && skillsRef.current) {
      skillsRef.current.scrollTo({ left: 0, behavior: "smooth" });
    }
  };

  const startAutoScroll = () => {
    const el = skillsRef.current;
    if (!el) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const setWidth = getFirstSetWidth();
    if (!shouldAutoScrollSkills(setWidth, el.clientWidth, prefersReducedMotion)) {
      return;
    }

    if (isHoveringRef.current) return;
    isHoveringRef.current = true;

    let lastTime = null;
    const speed = 35; // pixels per second steady movement

    const step = (timestamp) => {
      if (!isHoveringRef.current || !skillsRef.current) return;

      if (!lastTime) lastTime = timestamp;
      const dt = (timestamp - lastTime) / 1000;
      lastTime = timestamp;

      const currentSetWidth = getFirstSetWidth();
      if (currentSetWidth <= 0) {
        animIdRef.current = requestAnimationFrame(step);
        return;
      }

      let nextScroll = skillsRef.current.scrollLeft + speed * dt;

      // When reaching or passing the end of the first set, wrap seamlessly with no pause or snap
      if (nextScroll >= currentSetWidth) {
        nextScroll -= currentSetWidth;
      }

      skillsRef.current.scrollLeft = nextScroll;
      animIdRef.current = requestAnimationFrame(step);
    };

    animIdRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    checkScroll();
    const timer = setTimeout(checkScroll, 60);
    const handleResize = () => checkScroll();
    window.addEventListener("resize", handleResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", handleResize);
      if (animIdRef.current) {
        cancelAnimationFrame(animIdRef.current);
        animIdRef.current = null;
      }
    };
  }, [skills]);

  const handleSkillsWheel = (e) => {
    if (!skillsRef.current) return;
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
      stopAutoScroll(false);
      skillsRef.current.scrollLeft += e.deltaY;
    }
  };

  // Horizontal drag and rotation
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-250, 250], [-18, 18]);

  // Swipe stamp opacity
  const acceptStampOpacity = useTransform(x, [20, 120], [0, 1]);
  const skipStampOpacity = useTransform(x, [-20, -120], [0, 1]);

  // Handle drag release
  const handleDragEnd = (_, info) => {
    if (!isTopCard) return;
    const direction = getSwipeDirection(info.offset.x, info.velocity.x);
    if (direction) onSwipe?.(direction);
  };

  // Background card stack
  const targetScale = 1 - indexOffset * 0.04;
  const targetY = indexOffset * 8;
  const targetOpacity = 1 - indexOffset * 0.15;
  const cardZIndex = 50 - indexOffset * 10;

  // Exit animations
  const variants = {
    initial: {
      scale: targetScale,
      y: targetY,
      opacity: targetOpacity,
      x: 0,
      rotate: 0,
      zIndex: cardZIndex,
    },
    animate: {
      scale: targetScale,
      y: targetY,
      opacity: targetOpacity,
      zIndex: isTopCard ? 50 : cardZIndex,
      transition: {
        duration: 0.25,
        ease: "easeOut",
      },
    },
    exit: (direction) => {
      if (direction === "left") {
        return {
          x: -500,
          rotate: -25,
          opacity: 0,
          zIndex: 1000,
          transition: {
            duration: 0.3,
            ease: "easeIn",
          },
        };
      }

      if (direction === "right") {
        return {
          x: 500,
          rotate: 25,
          opacity: 0,
          zIndex: 1000,
          transition: {
            duration: 0.3,
            ease: "easeIn",
          },
        };
      }

      if (direction === "save") {
        return {
          y: -250,
          scale: 0.85,
          opacity: 0,
          zIndex: 1000,
          transition: {
            duration: 0.3,
            ease: "easeIn",
          },
        };
      }

      return {
        opacity: 0,
        zIndex: 1000,
      };
    },
  };

  const workMode = formatWorkMode(mode);
  const displayLocation = formatLocation(location, mode);
  const companyProfileUrl =
    internship.companyProfileUrl ||
    getCompanyProfileUrl(companyName, internship.companyUsername);
  const resolvedCompanyLogo = resolveKnownCompanyLogo(
    internship.companyLogo,
    companyName,
    internship.companyUsername
  );
  const isDarkLogo = /\/XyphXlogo\.png(\?.*)?$/i.test(resolvedCompanyLogo);
  const router = useRouter();

  const handleOpenDetails = () => {
    if (!isTopCard || !internship?.id) return;
    if (typeof onOpenDetails === "function") {
      onOpenDetails(internship);
      return;
    }
    router.push(`/internships/details?id=${encodeURIComponent(internship.id)}`);
  };

  return (
    <motion.div
      id={`internship-card-${internship.id}`}
      style={
        isTopCard
          ? {
              x,
              rotate,
              touchAction: "none",
            }
          : {}
      }
      custom={swipeDirection}
      variants={variants}
      initial="initial"
      animate="animate"
      exit="exit"
      drag={isTopCard ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.7}
      onDragEnd={handleDragEnd}
      onTap={isTopCard ? handleOpenDetails : undefined}
      role={isTopCard ? "button" : undefined}
      tabIndex={isTopCard ? 0 : -1}
      aria-label={isTopCard ? `View details for ${roleTitle} at ${companyName}` : undefined}
      title={isTopCard ? "Click to view internship details" : undefined}
      onKeyDown={(e) => {
        if (isTopCard && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          handleOpenDetails();
        }
      }}
      whileTap={isTopCard ? { cursor: "grabbing" } : {}}
      className={`absolute top-0 left-0 w-full h-full bg-white rounded-2xl shadow-xl shadow-black/8 border border-gray-100 overflow-hidden select-none flex flex-col justify-between group transition-colors ${
        isTopCard
          ? "cursor-pointer hover:border-[#4B9C93]/40 focus:outline-none focus:ring-2 focus:ring-[#4B9C93]/30"
          : "pointer-events-none"
      }`}
    >
      {/* ACCEPT stamp */}
      {isTopCard && (
        <motion.div
          style={{ opacity: acceptStampOpacity }}
          className="absolute top-5 left-5 z-40 border-4 border-[#4B9C93] text-[#4B9C93] bg-white/90 backdrop-blur-xs font-black text-base sm:text-lg px-3.5 py-0.5 rounded-xl rotate-[-12deg] flex items-center gap-1.5 shadow-lg pointer-events-none"
        >
          <CheckCircle className="w-5 h-5 stroke-[3]" />
          ACCEPT
        </motion.div>
      )}

      {/* SKIP stamp */}
      {isTopCard && (
        <motion.div
          style={{ opacity: skipStampOpacity }}
          className="absolute top-5 right-5 z-40 border-4 border-red-500 text-red-500 bg-white/90 backdrop-blur-xs font-black text-base sm:text-lg px-3.5 py-0.5 rounded-xl rotate-[12deg] flex items-center gap-1.5 shadow-lg pointer-events-none"
        >
          <XCircle className="w-5 h-5 stroke-[3]" />
          SKIP
        </motion.div>
      )}

      {/* Company logo / poster image area (fills remaining balance space) */}
      <div className="relative px-5 sm:px-6 pt-3.5 pb-2 flex-1 min-h-[80px] flex flex-col">
        <div className="w-full h-full rounded-xl border border-gray-100 bg-gray-50/50 flex flex-col items-center justify-center gap-1 overflow-hidden">
          {internship.posterImage ? (
            <img
              src={internship.posterImage}
              alt={roleTitle || companyName}
              className="w-full h-full object-cover"
            />
          ) : resolvedCompanyLogo ? (
            <div
              className={`max-h-full max-w-full rounded-xl flex items-center justify-center ${
                isDarkLogo ? "bg-black p-4" : "p-3"
              }`}
            >
              <img
                src={resolvedCompanyLogo}
                alt={companyName}
                className="max-h-24 max-w-full object-contain"
              />
            </div>
          ) : (
            <>
              <span className="text-2xl sm:text-3xl font-extrabold text-[#4B9C93] tracking-wider">
                {companyLogoText}
              </span>

              {companyLogoSubText && (
                <span className="text-[10px] sm:text-[11px] font-semibold text-gray-400 tracking-[0.25em] uppercase">
                  {companyLogoSubText}
                </span>
              )}
            </>
          )}
        </div>

        {/* Saved badge */}
        {isSaved && (
          <span
            id={`saved-badge-${internship.id}`}
            className="absolute top-6 left-7 sm:left-8 inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B9C93] bg-[#E6F7F3] border border-[#4B9C93]/30 rounded-full px-2.5 py-0.5 shadow-2xs z-30"
          >
            <Bookmark className="w-3 h-3 fill-[#4B9C93] text-[#4B9C93]" />
            Saved
          </span>
        )}

        {/* Verified badge — genuine company verification badge only */}
        {isVerified && (
          <span
            id={`verified-badge-${internship.id}`}
            className="absolute top-6 right-7 sm:right-8 inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B9C93] bg-[#E6F7F3] border border-[#4B9C93]/20 rounded-full px-2.5 py-0.5 shadow-2xs"
          >
            <BadgeCheck className="w-3.5 h-3.5" />
            Verified
          </span>
        )}
      </div>

      {/* Card body (anchored to bottom) */}
      <div className="px-5 sm:px-6 pb-4 shrink-0 flex flex-col">
        <div>
          {/* Role and company */}
          <h2 className="text-base sm:text-lg font-bold text-gray-900 leading-snug truncate group-hover:text-[#4B9C93] transition-colors">
            {roleTitle}
          </h2>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              router.push(companyProfileUrl);
            }}
            className="text-xs sm:text-sm text-gray-500 hover:text-[#4B9C93] hover:underline mt-0.5 mb-2 truncate text-left w-fit cursor-pointer transition-colors"
          >
            {companyName}
          </button>

          {/* Metadata row */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-600 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span>{workMode}</span>
            </span>

            {displayLocation && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span className="truncate">{displayLocation}</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span>{stipend || "Unpaid"}</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span>{duration || "N/A"}</span>
            </span>

            {endDateText && (
              <span className="inline-flex items-center gap-1.5 text-gray-600">
                <CalendarDays className="w-3.5 h-3.5 text-[#4B9C93] shrink-0" />
                <span>Ends {endDateText}</span>
              </span>
            )}
          </div>

          {/* Description (omitted when empty/absent/invalid) */}
          {Boolean(cleanDescription) && (
            <p className="text-xs sm:text-[13px] text-gray-500 leading-relaxed mb-2.5 line-clamp-2">
              <span className="text-gray-400 mr-1">📋</span>
              {cleanDescription}
            </p>
          )}

          {/* Skills tags - single horizontal scrolling row */}
          {skillsList.length > 0 && (
            <div
              className="relative mb-3"
              onPointerEnter={startAutoScroll}
              onPointerLeave={() => stopAutoScroll(true)}
            >
              <div
                ref={skillsRef}
                onScroll={checkScroll}
                onWheel={handleSkillsWheel}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  if (isTopCard) handleOpenDetails();
                }}
                onTouchStart={(e) => {
                  stopAutoScroll(false);
                  e.stopPropagation();
                }}
                onTouchMove={(e) => e.stopPropagation()}
                tabIndex={0}
                role="region"
                aria-label="Required skills"
                style={{ touchAction: "pan-x" }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    stopAutoScroll(false);
                    skillsRef.current?.scrollBy({ left: -40, behavior: "smooth" });
                  } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    stopAutoScroll(false);
                    skillsRef.current?.scrollBy({ left: 40, behavior: "smooth" });
                  } else if (e.key === "Enter") {
                    if (isTopCard) {
                      e.preventDefault();
                      handleOpenDetails();
                    }
                  }
                }}
                className="flex items-center gap-1.5 flex-nowrap overflow-x-auto py-0.5 focus:outline-none focus:ring-1 focus:ring-[#4B9C93]/30 rounded-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {/* Original set of skills (accessible to screen readers and keyboard users) */}
                <div ref={firstSetRef} className="flex items-center gap-1.5 shrink-0">
                  {skillsList.map((skill, idx) => (
                    <span
                      key={`skill-${skill}-${idx}`}
                      className="text-[11px] font-semibold text-[#4B9C93] bg-[#E6F7F3] px-2.5 py-0.5 rounded-full shrink-0 whitespace-nowrap"
                    >
                      {skill}
                    </span>
                  ))}
                </div>

                {/* Duplicated sequence for seamless continuous looping without visual jump (hidden from assistive technologies) */}
                {hasOverflow && (
                  <div aria-hidden="true" className="flex items-center gap-1.5 shrink-0">
                    {skillsList.map((skill, idx) => (
                      <span
                        key={`dup-${skill}-${idx}`}
                        tabIndex={-1}
                        className="text-[11px] font-semibold text-[#4B9C93] bg-[#E6F7F3] px-2.5 py-0.5 rounded-full shrink-0 whitespace-nowrap"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Gradient indicators when skills overflow */}
              {showRightFade && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white via-white/80 to-transparent rounded-r-md"
                />
              )}
              {showLeftFade && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-0 bottom-0 w-6 bg-gradient-to-r from-white via-white/80 to-transparent rounded-l-md"
                />
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2.5 border-t border-gray-100 shrink-0">
          <span className="text-[11px] font-medium text-gray-500 border border-gray-200 rounded-full px-2.5 py-0.5">
            {jobType || "Internship"}
          </span>

          <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
            <Clock className="w-3.5 h-3.5" />
            {postedTime || "Recently posted"}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
