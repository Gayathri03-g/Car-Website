/**
 * NOCTIS — Global Configuration
 * Tune section heights, scroll chapter ranges, frame counts, paths,
 * dismantle callout coordinates, and lineup model specifications here.
 */

window.NOCTIS_CONFIG = {
  /* Breakpoint for switching to -mobile frame sets and stacked lineup */
  mobileBreakpoint: 768,

  /* Preloader blocks initial reveal until this many hero frames are decoded */
  preloader: {
    initialHeroFrames: 40,
  },

  /* Scroll-scrubbed image sequences */
  sequences: {
    hero: {
      frameCount: 598,
      desktopPath: "assets/frames/hero/frame_{index}.webp",
      mobilePath: "assets/frames/hero-mobile/frame_{index}.webp",
      sectionHeightVh: 600,
      lerp: 0.15,
      /* Over the final 5% of hero scroll, canvas fades to solid black */
      fadeOutStart: 0.95,
      /* HUD telemetry mapping across 0 -> 1 scroll progress */
      maxSpeedKmh: 118,
      maxDistanceKm: 4.2,
    },
    dismantle: {
      frameCount: 200,
      desktopPath: "assets/frames/dismantle/frame_{index}.webp",
      mobilePath: "assets/frames/dismantle-mobile/frame_{index}.webp",
      sectionHeightVh: 350,
      lerp: 0.15,
      calloutThreshold: 0.70,
    },
  },

  /* Hero pinned chapters (progress ranges 0.0 -> 1.0) */
  heroChapters: [
    {
      id: "01",
      start: 0.0,
      end: 0.12,
      fadeOutBuffer: 0.03,
    },
    {
      id: "02",
      start: 0.22,
      end: 0.40,
      fadeOutBuffer: 0.03,
    },
    {
      id: "03",
      start: 0.50,
      end: 0.68,
      fadeOutBuffer: 0.03,
    },
    {
      id: "04",
      start: 0.80,
      end: 1.0,
      fadeOutBuffer: 0.0,
    },
  ],

  /* Reduced-motion static frame ratios for Hero (0%, 35%, 65%, 100%) and Dismantle (0%, 100%) */
  reducedMotion: {
    heroChapterRatios: [0.0, 0.35, 0.65, 1.0],
    dismantleRatios: [0.0, 1.0],
  },

  /* Dismantle engineering callouts (coordinates are % of the rendered frame) */
  dismantleCallouts: [
    {
      id: "body",
      label: "BODY",
      text: "Carbon composite monocoque",
      dotX: 52,
      dotY: 16,
      labelX: 68,
      labelY: 11,
      align: "left",
      revealAt: 0.70,
    },
    {
      id: "light",
      label: "LIGHT",
      text: "Single-line LED signature",
      dotX: 25,
      dotY: 54,
      labelX: 7,
      labelY: 37,
      align: "left",
      revealAt: 0.75,
    },
    {
      id: "battery",
      label: "BATTERY",
      text: "110 kWh structural pack",
      dotX: 59,
      dotY: 71,
      labelX: 70,
      labelY: 85,
      align: "left",
      revealAt: 0.80,
    },
    {
      id: "drive",
      label: "DRIVE",
      text: "Dual axial-flux motors, 680 kW",
      dotX: 75,
      dotY: 59,
      labelX: 81,
      labelY: 34,
      align: "left",
      revealAt: 0.85,
    },
  ],

  /* Lineup accordion models */
  lineup: [
    {
      index: "01",
      id: "gt-e",
      name: "GT-E",
      tagline: "The grand tourer.",
      image: "assets/cars/gt-e.webp",
      alt: "NOCTIS GT-E matte graphite electric grand tourer coupe in studio side profile",
      specs: [
        { label: "RANGE", value: "640 KM" },
        { label: "0–100 KM/H", value: "3.1 S" },
        { label: "POWER", value: "680 KW" },
      ],
      swatches: [
        { name: "Matte Graphite", hex: "#2A2D34" },
        { name: "Obsidian Black", hex: "#111317" },
        { name: "Bone Satin", hex: "#D6D2C9" },
        { name: "Midnight Slate", hex: "#1C2430" },
      ],
    },
    {
      index: "02",
      id: "s",
      name: "S",
      tagline: "Four doors, no compromise.",
      image: "assets/cars/s.webp",
      alt: "NOCTIS S satin bone white four-door electric sport sedan in studio side profile",
      specs: [
        { label: "RANGE", value: "600 KM" },
        { label: "0–100 KM/H", value: "3.6 S" },
        { label: "POWER", value: "520 KW" },
      ],
      swatches: [
        { name: "Bone Satin", hex: "#EDEAE4" },
        { name: "Asphalt Grey", hex: "#23262C" },
        { name: "Deep Iron", hex: "#15171C" },
        { name: "Cold Silver", hex: "#9BA3AE" },
      ],
    },
    {
      index: "03",
      id: "x",
      name: "X",
      tagline: "Higher, never heavier.",
      image: "assets/cars/x.webp",
      alt: "NOCTIS X midnight blue electric coupe SUV in studio side profile",
      specs: [
        { label: "RANGE", value: "560 KM" },
        { label: "0–100 KM/H", value: "4.2 S" },
        { label: "POWER", value: "480 KW" },
      ],
      swatches: [
        { name: "Midnight Blue", hex: "#182338" },
        { name: "Graphite", hex: "#272A30" },
        { name: "Bone Satin", hex: "#D6D2C9" },
        { name: "Carbon Black", hex: "#121418" },
      ],
    },
    {
      index: "04",
      id: "r",
      name: "R",
      tagline: "Built for the track.",
      image: "assets/cars/r.webp",
      alt: "NOCTIS R satin black electric track coupe with fixed rear wing in studio side profile",
      specs: [
        { label: "RANGE", value: "420 KM" },
        { label: "0–100 KM/H", value: "2.4 S" },
        { label: "POWER", value: "900 KW" },
      ],
      swatches: [
        { name: "Satin Black / Red", hex: "#14161A" },
        { name: "Signal Red", hex: "#E1251B" },
        { name: "Raw Carbon", hex: "#222428" },
        { name: "Titanium", hex: "#6B7078" },
      ],
    },
    {
      index: "05",
      id: "one",
      name: "ONE",
      tagline: "The future, early.",
      image: "assets/cars/one.webp",
      alt: "NOCTIS ONE liquid silver electric concept hypercar in studio side profile",
      specs: [
        { label: "STATUS", value: "CONCEPT" },
        { label: "ARCHITECTURE", value: "900V" },
        { label: "PRODUCTION", value: "LIMITED" },
      ],
      swatches: [
        { name: "Liquid Silver", hex: "#B9BFC7" },
        { name: "Xenon Tint", hex: "#CFE3FF" },
        { name: "Stealth Graphite", hex: "#25282E" },
        { name: "Void Black", hex: "#0C0E12" },
      ],
    },
  ],
};
