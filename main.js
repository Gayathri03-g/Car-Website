/**
 * NOCTIS — Main Application
 * Pure vanilla JS: preloader, pinned canvas sequences, telemetry HUD,
 * film grain, headlight custom cursor, lineup accordion, and allocation modal.
 */

(function () {
  "use strict";

  const CFG = window.NOCTIS_CONFIG;
  if (!CFG) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isFinePointer = window.matchMedia("(pointer: fine)").matches;

  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
  const padNum = (n, width) => String(n).padStart(width, "0");

  /* ========================================================================
     1. Film Grain Overlay (drawn once offscreen, shifted ~8 times/sec)
     ======================================================================== */
  function initFilmGrain() {
    const grainEl = document.querySelector(".film-grain");
    if (!grainEl) return;

    const tile = document.createElement("canvas");
    tile.width = 160;
    tile.height = 160;
    const ctx = tile.getContext("2d");
    const imgData = ctx.createImageData(tile.width, tile.height);
    const data = imgData.data;

    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    grainEl.style.backgroundImage = `url(${tile.toDataURL("image/png")})`;

    if (!prefersReducedMotion) {
      setInterval(() => {
        const rx = Math.floor(Math.random() * 160);
        const ry = Math.floor(Math.random() * 160);
        grainEl.style.backgroundPosition = `${rx}px ${ry}px`;
      }, 125);
    }
  }

  /* ========================================================================
     2. Sequence Manager (Preloading, nearest-frame fallback, cover/contain)
     ======================================================================== */
  class FrameSequence {
    constructor(opts) {
      this.id = opts.id;
      this.canvas = opts.canvas;
      this.ctx = this.canvas ? this.canvas.getContext("2d", { alpha: false }) : null;
      this.wrapper = opts.wrapper;
      this.progressBar = opts.progressBar;
      this.cfg = opts.sequenceCfg;

      this.frameCount = this.cfg.frameCount;
      this.lerp = this.cfg.lerp;
      this.current = 0;
      this.target = 0;
      this.lastDrawn = -1;
      this.needsRedraw = true;
      this.lastProgress = -1;

      this.isMobile = window.innerWidth < CFG.mobileBreakpoint;
      this.frames = new Array(this.frameCount).fill(null);
      this.loadedFlags = new Uint8Array(this.frameCount); // 0=idle, 1=loading, 2=ready
      this.lastDrawRect = { x: 0, y: 0, w: 0, h: 0 };
      this.bulkStarted = false;

      if (this.wrapper && !prefersReducedMotion) {
        this.wrapper.style.height = `${this.cfg.sectionHeightVh}vh`;
      }
    }

    getFrameUrl(indexZeroBased) {
      const num = padNum(indexZeroBased + 1, 4);
      const template = this.isMobile ? this.cfg.mobilePath : this.cfg.desktopPath;
      return template.replace("{index}", num);
    }

    loadFrame(index) {
      if (index < 0 || index >= this.frameCount) return Promise.resolve();
      if (this.loadedFlags[index] !== 0) return Promise.resolve();

      this.loadedFlags[index] = 1;
      const img = new Image();
      img.decoding = "async";
      img.src = this.getFrameUrl(index);

      return new Promise((resolve) => {
        const markReady = () => {
          this.frames[index] = img;
          this.loadedFlags[index] = 2;
          if (Math.round(this.current) === index || this.lastDrawn === -1) {
            this.needsRedraw = true;
          }
          resolve();
        };

        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().then(markReady).catch(markReady);
          } else {
            markReady();
          }
        };

        img.onerror = () => {
          this.loadedFlags[index] = 0;
          resolve();
        };
      });
    }

    async loadRange(start, end, concurrency = 6, onProgress = null) {
      const total = Math.max(1, end - start);
      let completed = 0;
      let cursor = start;

      const worker = async () => {
        while (cursor < end) {
          const idx = cursor++;
          await this.loadFrame(idx);
          completed++;
          if (onProgress) onProgress(completed, total);
        }
      };

      const workers = [];
      for (let i = 0; i < Math.min(concurrency, total); i++) {
        workers.push(worker());
      }
      await Promise.all(workers);
    }

    resetForBreakpoint(isMobileNow) {
      if (this.isMobile === isMobileNow) return;
      this.isMobile = isMobileNow;
      this.frames.fill(null);
      this.loadedFlags.fill(0);
      this.lastDrawn = -1;
      this.needsRedraw = true;
      // Prioritise current frame neighborhood immediately
      const center = clamp(Math.round(this.current), 0, this.frameCount - 1);
      this.loadFrame(center);
      this.loadRange(0, this.frameCount, 6);
    }

    resizeCanvas() {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.needsRedraw = true;
      }
    }

    findNearestLoaded(targetIdx) {
      if (this.loadedFlags[targetIdx] === 2 && this.frames[targetIdx]) {
        return targetIdx;
      }
      for (let d = 1; d < this.frameCount; d++) {
        const prev = targetIdx - d;
        if (prev >= 0 && this.loadedFlags[prev] === 2 && this.frames[prev]) {
          return prev;
        }
        const next = targetIdx + d;
        if (next < this.frameCount && this.loadedFlags[next] === 2 && this.frames[next]) {
          return next;
        }
      }
      return -1;
    }

    drawFrame(targetIdx) {
      if (!this.ctx || !this.canvas) return;
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      if (!cw || !ch) return;

      const usableIdx = this.findNearestLoaded(targetIdx);
      if (usableIdx === -1) return;

      const img = this.frames[usableIdx];
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;

      const isLandscape = window.innerWidth >= window.innerHeight;
      const scale = isLandscape
        ? Math.max(cw / iw, ch / ih)   // cover-fit on landscape
        : Math.min(cw / iw, ch / ih);  // contain-fit on portrait

      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (cw - dw) * 0.5;
      const dy = (ch - dh) * 0.5;

      this.ctx.fillStyle = "#07080A";
      this.ctx.fillRect(0, 0, cw, ch);
      this.ctx.drawImage(img, dx, dy, dw, dh);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.lastDrawRect = {
        x: dx / dpr,
        y: dy / dpr,
        w: dw / dpr,
        h: dh / dpr,
      };

      this.lastDrawn = usableIdx;
      this.needsRedraw = usableIdx !== targetIdx;
    }

    computeProgress() {
      if (!this.wrapper) return 0;
      const scrollable = this.wrapper.offsetHeight - window.innerHeight;
      if (scrollable <= 0) return 0;
      return clamp(-this.wrapper.getBoundingClientRect().top / scrollable, 0, 1);
    }

    update() {
      const progress = this.computeProgress();
      this.target = progress * (this.frameCount - 1);
      this.current += (this.target - this.current) * this.lerp;

      // Snap tiny residual deltas to avoid endless redraws
      if (Math.abs(this.target - this.current) < 0.002) {
        this.current = this.target;
      }

      const desiredFrame = clamp(Math.round(this.current), 0, this.frameCount - 1);
      if (this.loadedFlags[desiredFrame] === 0) {
        this.loadFrame(desiredFrame);
      }
      if (desiredFrame !== this.lastDrawn || this.needsRedraw) {
        this.drawFrame(desiredFrame);
      }

      if (this.progressBar && Math.abs(progress - this.lastProgress) > 0.0005) {
        this.progressBar.style.transform = `scaleX(${progress})`;
        this.lastProgress = progress;
      }

      return progress;
    }
  }

  /* ========================================================================
     3. Hero HUD & Chapters
     ======================================================================== */
  function updateHeroOverlay(progress, heroSeq) {
    // Fade canvas to solid black over the last 5% of hero scroll
    const fadeStart = CFG.sequences.hero.fadeOutStart;
    if (heroSeq.canvas) {
      if (progress >= fadeStart) {
        const t = clamp((progress - fadeStart) / (1 - fadeStart), 0, 1);
        heroSeq.canvas.style.opacity = String(1 - t);
      } else {
        heroSeq.canvas.style.opacity = "1";
      }
    }

    // Chapter text visibility (fade + line reveal)
    const chapterEls = document.querySelectorAll(".hero-chapter");
    let activeChapterIdx = 0;

    CFG.heroChapters.forEach((ch, idx) => {
      const el = chapterEls[idx];
      if (!el) return;
      const inRange = progress >= ch.start && progress <= ch.end;
      el.classList.toggle("is-active", inRange);
      el.classList.toggle("is-revealed", inRange);
      if (progress >= ch.start) activeChapterIdx = idx;
    });

    // Left-edge mono telemetry HUD
    const chNumEl = document.getElementById("hud-chapter-num");
    const speedEl = document.getElementById("hud-speed");
    const distEl = document.getElementById("hud-distance");

    if (chNumEl) chNumEl.textContent = padNum(activeChapterIdx + 1, 2);
    if (speedEl) {
      const speed = Math.round(progress * CFG.sequences.hero.maxSpeedKmh);
      speedEl.textContent = padNum(speed, 3);
    }
    if (distEl) {
      const dist = (progress * CFG.sequences.hero.maxDistanceKm).toFixed(1);
      distEl.textContent = dist;
    }
  }

  /* ========================================================================
     4. Statement Word-by-Word Scroll Reveal
     ======================================================================== */
  function initWordReveal() {
    const el = document.querySelector("[data-word-reveal]");
    if (!el) return null;
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words
      .map((w) => `<span class="word-reveal-word">${w}</span>`)
      .join(" ");
    return {
      section: document.getElementById("statement"),
      words: Array.from(el.querySelectorAll(".word-reveal-word")),
    };
  }

  function updateWordReveal(state) {
    if (!state || !state.section || prefersReducedMotion) return;
    const rect = state.section.getBoundingClientRect();
    const vh = window.innerHeight;
    // Progress spans from section top entering 85% viewport height to top reaching 15%
    const startY = vh * 0.85;
    const endY = vh * 0.15;
    const progress = clamp((startY - rect.top) / (startY - endY), 0, 1);

    const count = state.words.length;
    state.words.forEach((word, i) => {
      const wordStart = i / count;
      const wordEnd = (i + 1.2) / count;
      const t = clamp((progress - wordStart) / (wordEnd - wordStart), 0, 1);
      word.style.opacity = (0.15 + 0.85 * t).toFixed(3);
    });
  }

  /* ========================================================================
     5. Dismantle Engineering Callouts
     ======================================================================== */
  function buildDismantleCallouts() {
    const container = document.getElementById("dismantle-callouts");
    if (!container) return [];

    container.innerHTML = "";
    return CFG.dismantleCallouts.map((c) => {
      const wrap = document.createElement("div");
      wrap.className = "callout";
      wrap.dataset.revealAt = String(c.revealAt);

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("class", "callout-svg");
      const polyline = document.createElementNS(svgNS, "polyline");
      polyline.setAttribute("class", "callout-line");
      svg.appendChild(polyline);

      const dot = document.createElement("span");
      dot.className = "callout-dot";

      const box = document.createElement("div");
      box.className = "callout-box";
      box.innerHTML = `
        <div class="callout-label mono">${c.label}</div>
        <p class="callout-text">${c.text}</p>
      `;

      wrap.appendChild(svg);
      wrap.appendChild(dot);
      wrap.appendChild(box);
      container.appendChild(wrap);

      return { cfg: c, wrap, dot, box, polyline };
    });
  }

  function updateDismantleCallouts(callouts, dismantleSeq, progress) {
    if (!callouts.length || prefersReducedMotion) return;
    const stageRect = dismantleSeq.canvas ? dismantleSeq.canvas.getBoundingClientRect() : null;
    const drawRect = dismantleSeq.lastDrawRect;

    const useDrawRect = drawRect && drawRect.w > 0 && drawRect.h > 0;
    const rx = useDrawRect ? drawRect.x : 0;
    const ry = useDrawRect ? drawRect.y : 0;
    const rw = useDrawRect ? drawRect.w : (stageRect ? stageRect.width : window.innerWidth);
    const rh = useDrawRect ? drawRect.h : (stageRect ? stageRect.height : window.innerHeight);

    callouts.forEach(({ cfg, wrap, dot, box, polyline }) => {
      const visible = progress >= cfg.revealAt;
      wrap.classList.toggle("is-visible", visible);

      const dx = rx + (cfg.dotX / 100) * rw;
      const dy = ry + (cfg.dotY / 100) * rh;

      const stageW = stageRect ? stageRect.width : window.innerWidth;
      const stageH = stageRect ? stageRect.height : window.innerHeight;

      // Clamp label coordinates safely within viewport padding
      const isMob = window.innerWidth < 768;
      const padX = isMob ? 16 : 32;
      const padY = 72;
      const maxBoxW = isMob ? 200 : 320;
      const rawLx = rx + (cfg.labelX / 100) * rw;
      const rawLy = ry + (cfg.labelY / 100) * rh;
      const lx = clamp(rawLx, padX, Math.max(padX, stageW - maxBoxW));
      const ly = clamp(rawLy, padY, Math.max(padY, stageH - 110));

      dot.style.left = `${dx}px`;
      dot.style.top = `${dy}px`;
      box.style.left = `${lx}px`;
      box.style.top = `${ly}px`;

      // Hairline elbow from dot to label box edge
      const elbowX = lx > dx ? lx - 14 : lx + 14;
      polyline.setAttribute("points", `${dx},${dy} ${elbowX},${ly + 14} ${lx},${ly + 14}`);
    });
  }

  /* ========================================================================
     6. Lineup Hover Accordion
     ======================================================================== */
  function initLineup(onOpenConfigure) {
    const container = document.getElementById("lineup-accordion");
    if (!container) return;

    const selectedSwatches = {};
    let activeIndex = 0; // GT-E open by default
    let hoverTimer = null;
    const slideEls = [];

    const setOpenSlide = (idx) => {
      if (idx === activeIndex && slideEls[idx]?.classList.contains("is-open")) return;
      activeIndex = idx;
      slideEls.forEach((slide, i) => {
        const open = i === idx;
        slide.classList.toggle("is-open", open);
        slide.setAttribute("aria-expanded", String(open));
      });
    };

    CFG.lineup.forEach((car, idx) => {
      selectedSwatches[car.id] = car.swatches[0].name;

      const slide = document.createElement("article");
      slide.className = `lineup-slide will-reveal${idx === 0 ? " is-open" : ""}`;
      slide.setAttribute("role", "button");
      slide.setAttribute("tabindex", "0");
      slide.setAttribute("aria-expanded", String(idx === 0));
      slide.setAttribute("aria-label", `${car.index} NOCTIS ${car.name} — ${car.tagline}`);
      slide.dataset.modelId = car.id;
      slide.style.transitionDelay = `${idx * 0.08}s`;

      const specsHtml = car.specs
        .map(
          (s) => `
          <div class="slide-spec">
            <span class="slide-spec-label mono">${s.label}</span>
            <span class="slide-spec-val mono">${s.value}</span>
          </div>`
        )
        .join("");

      const swatchesHtml = car.swatches
        .map(
          (sw, sIdx) => `
          <button
            type="button"
            class="swatch-btn${sIdx === 0 ? " is-active" : ""}"
            style="background-color: ${sw.hex};"
            aria-label="${car.name} finish: ${sw.name}"
            title="${sw.name}"
            data-swatch-name="${sw.name}"
            data-cursor="VIEW"
          ></button>`
        )
        .join("");

      slide.innerHTML = `
        <div class="slide-media">
          <img
            src="${car.image}"
            alt="${car.alt}"
            class="slide-img"
            loading="lazy"
            decoding="async"
          />
        </div>
        <div class="slide-floor" aria-hidden="true"></div>
        <div class="slide-closed-bar" aria-hidden="true">
          <span class="slide-num mono">${car.index}</span>
          <span class="slide-vertical-name mono">${car.name}</span>
        </div>
        <div class="slide-open-content">
          <div class="slide-open-top">
            <div>
              <div class="slide-open-index mono slide-stagger slide-stagger-1">${car.index} — NOCTIS</div>
              <h3 class="display slide-open-title slide-stagger slide-stagger-2">${car.name}</h3>
            </div>
          </div>
          <div class="slide-open-bottom">
            <p class="slide-tagline slide-stagger slide-stagger-2">${car.tagline}</p>
            <div class="slide-specs slide-stagger slide-stagger-3">${specsHtml}</div>
            <div class="slide-controls slide-stagger slide-stagger-4">
              <div class="slide-swatches" role="group" aria-label="${car.name} exterior finishes">
                ${swatchesHtml}
              </div>
              <button type="button" class="text-link mono slide-configure" data-configure="${car.id}" data-cursor="VIEW">
                Configure →
              </button>
            </div>
          </div>
        </div>
      `;

      // Desktop debounced hover (80ms)
      slide.addEventListener("mouseenter", () => {
        if (window.innerWidth < CFG.mobileBreakpoint) return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => setOpenSlide(idx), 80);
      });

      slide.addEventListener("mouseleave", () => {
        clearTimeout(hoverTimer);
      });

      // Click/Tap & Swatch & Configure delegation
      slide.addEventListener("click", (e) => {
        const swatchBtn = e.target.closest(".swatch-btn");
        if (swatchBtn) {
          e.stopPropagation();
          slide.querySelectorAll(".swatch-btn").forEach((b) => b.classList.remove("is-active"));
          swatchBtn.classList.add("is-active");
          selectedSwatches[car.id] = swatchBtn.dataset.swatchName;
          return;
        }

        const configBtn = e.target.closest(".slide-configure");
        if (configBtn) {
          e.stopPropagation();
          onOpenConfigure(car.id, selectedSwatches[car.id]);
          return;
        }

        setOpenSlide(idx);
      });

      // Keyboard navigation (Enter/Space + Arrow keys)
      slide.addEventListener("focus", () => {
        setOpenSlide(idx);
      });

      slide.addEventListener("keydown", (e) => {
        if (e.target !== slide) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setOpenSlide(idx);
        } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          const next = (idx + 1) % slideEls.length;
          setOpenSlide(next);
          slideEls[next].focus();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          const prev = (idx - 1 + slideEls.length) % slideEls.length;
          setOpenSlide(prev);
          slideEls[prev].focus();
        }
      });

      slideEls.push(slide);
      container.appendChild(slide);
    });

    // Reveal slides upward (40px, 0.08s stagger) when entering viewport
    if (prefersReducedMotion) {
      slideEls.forEach((s) => s.classList.remove("will-reveal"));
      container.classList.add("is-inview");
    } else {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            container.classList.add("is-inview");
            slideEls.forEach((s) => s.classList.remove("will-reveal"));
            // Clear stagger delay once initial entrance finishes
            setTimeout(() => {
              slideEls.forEach((s) => (s.style.transitionDelay = "0s"));
            }, 950);
            obs.disconnect();
          });
        },
        { threshold: 0.05 }
      );
      obs.observe(container);
    }

    return {
      selectModel(modelId) {
        const idx = CFG.lineup.findIndex((m) => m.id === modelId);
        if (idx !== -1) setOpenSlide(idx);
      },
      getSwatch(modelId) {
        return selectedSwatches[modelId];
      },
    };
  }

  /* ========================================================================
     7. Custom Cursor ("The Headlight")
     ======================================================================== */
  function initCursor() {
    const cursor = document.getElementById("cursor");
    if (!cursor || !isFinePointer || prefersReducedMotion) return null;

    const labelEl = cursor.querySelector(".cursor-label");
    let mouseX = window.innerWidth * 0.5;
    let mouseY = window.innerHeight * 0.5;
    let curX = mouseX;
    let curY = mouseY;
    let visible = false;
    let pressTimer = null;

    window.addEventListener(
      "mousemove",
      (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        if (!visible) {
          visible = true;
          document.documentElement.classList.add("has-custom-cursor");
          cursor.classList.add("is-visible");
        }

        const target = e.target;
        const interactive = target.closest("[data-cursor], a, button, .lineup-slide");
        if (!interactive) {
          cursor.classList.remove("is-bar");
          labelEl.textContent = "";
          return;
        }

        let label = interactive.getAttribute("data-cursor");
        if (interactive.classList.contains("lineup-slide")) {
          label = interactive.classList.contains("is-open") ? "CONFIGURE" : "OPEN";
        } else if (!label) {
          label = interactive.tagName === "A" ? "VIEW" : "MENU";
        }

        labelEl.textContent = label;
        cursor.classList.add("is-bar");
      },
      { passive: true }
    );

    document.addEventListener("mouseleave", () => {
      visible = false;
      document.documentElement.classList.remove("has-custom-cursor");
      cursor.classList.remove("is-visible");
    });

    window.addEventListener("mousedown", () => {
      cursor.classList.add("is-pressed");
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => cursor.classList.remove("is-pressed"), 120);
    });

    return function updateCursor() {
      curX += (mouseX - curX) * 0.18;
      curY += (mouseY - curY) * 0.18;
      cursor.style.transform = `translate3d(${curX}px, ${curY}px, 0)`;
    };
  }

  /* ========================================================================
     8. Navigation Hide on Scroll Down / Show on Scroll Up
     ======================================================================== */
  function initNav() {
    const nav = document.getElementById("site-nav");
    if (!nav) return;

    let lastY = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        const y = window.scrollY;
        if (y > 80 && y > lastY + 4) {
          nav.classList.add("is-hidden");
        } else if (y < lastY - 4 || y <= 80) {
          nav.classList.remove("is-hidden");
        }
        lastY = y;
      },
      { passive: true }
    );
  }

  /* ========================================================================
     9. Line Reveal Observer (non-pinned headlines)
     ======================================================================== */
  function initLineReveals() {
    const targets = document.querySelectorAll("[data-line-reveal]");
    if (!targets.length) return;

    if (prefersReducedMotion) {
      targets.forEach((el) => el.classList.add("is-revealed"));
      return;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.2 }
    );

    targets.forEach((el) => obs.observe(el));
  }

  /* ========================================================================
     10. Private Allocation Modal (Reserve / Configure)
     ======================================================================== */
  function initModal() {
    const backdrop = document.getElementById("reserve-modal");
    const closeBtn = document.getElementById("modal-close");
    const openReserveBtn = document.getElementById("open-reserve-btn");
    const modelSelect = document.getElementById("modal-model");
    const swatchWrap = document.getElementById("modal-swatches");
    const form = document.getElementById("reserve-form");
    const confirmEl = document.getElementById("modal-confirm");

    if (!backdrop || !modelSelect || !swatchWrap) return () => {};

    CFG.lineup.forEach((car) => {
      const opt = document.createElement("option");
      opt.value = car.id;
      opt.textContent = `${car.index} — NOCTIS ${car.name}`;
      modelSelect.appendChild(opt);
    });

    let activeSwatch = CFG.lineup[0].swatches[0].name;

    const renderSwatches = (modelId, preferredSwatch) => {
      const car = CFG.lineup.find((c) => c.id === modelId) || CFG.lineup[0];
      activeSwatch = preferredSwatch || car.swatches[0].name;
      swatchWrap.innerHTML = "";

      car.swatches.forEach((sw) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `swatch-btn${sw.name === activeSwatch ? " is-active" : ""}`;
        btn.style.backgroundColor = sw.hex;
        btn.style.width = "18px";
        btn.style.height = "18px";
        btn.title = sw.name;
        btn.setAttribute("aria-label", sw.name);
        btn.addEventListener("click", () => {
          activeSwatch = sw.name;
          swatchWrap.querySelectorAll(".swatch-btn").forEach((b) => b.classList.remove("is-active"));
          btn.classList.add("is-active");
        });
        swatchWrap.appendChild(btn);
      });
    };

    modelSelect.addEventListener("change", () => {
      renderSwatches(modelSelect.value);
    });

    const openModal = (modelId = "gt-e", preferredSwatch = null) => {
      modelSelect.value = modelId;
      renderSwatches(modelId, preferredSwatch);
      confirmEl.textContent = "";
      backdrop.hidden = false;
      closeBtn.focus();
    };

    const closeModal = () => {
      backdrop.hidden = true;
    };

    openReserveBtn?.addEventListener("click", () => openModal("gt-e"));
    closeBtn?.addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !backdrop.hidden) closeModal();
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const car = CFG.lineup.find((c) => c.id === modelSelect.value);
      confirmEl.textContent = `ALLOCATION LOGGED — NOCTIS ${car ? car.name : ""} (${activeSwatch})`;
    });

    return openModal;
  }

  /* ========================================================================
     11. Reduced-Motion Static Fallback Population
     ======================================================================== */
  function populateReducedMotionFrames() {
    const isMobile = window.innerWidth < CFG.mobileBreakpoint;
    const makeUrl = (seqCfg, ratio) => {
      const idx = clamp(Math.round(ratio * (seqCfg.frameCount - 1)), 0, seqCfg.frameCount - 1);
      const tpl = isMobile ? seqCfg.mobilePath : seqCfg.desktopPath;
      return tpl.replace("{index}", padNum(idx + 1, 4));
    };

    const heroRm = document.getElementById("hero-rm-frames");
    if (heroRm) {
      const labels = ["01 / PROLOGUE", "02 / BLACKOUT", "03 / SIGNATURE", "04 / GT-E"];
      heroRm.innerHTML = CFG.reducedMotion.heroChapterRatios
        .map(
          (r, i) => `
          <figure class="rm-frame-card">
            <img src="${makeUrl(CFG.sequences.hero, r)}" alt="NOCTIS GT-E chapter ${i + 1}" loading="lazy" />
            <figcaption class="rm-frame-caption mono">${labels[i] || ""}</figcaption>
          </figure>`
        )
        .join("");
    }

    const dismantleRm = document.getElementById("dismantle-rm-frames");
    if (dismantleRm) {
      const labels = ["ASSEMBLED ARCHITECTURE", "DISMANTLED SYSTEMS"];
      dismantleRm.innerHTML = CFG.reducedMotion.dismantleRatios
        .map(
          (r, i) => `
          <figure class="rm-frame-card">
            <img src="${makeUrl(CFG.sequences.dismantle, r)}" alt="NOCTIS GT-E ${labels[i]}" loading="lazy" />
            <figcaption class="rm-frame-caption mono">${labels[i]}</figcaption>
          </figure>`
        )
        .join("");
    }
  }

  /* ========================================================================
     12. Bootstrap
     ======================================================================== */
  async function boot() {
    initFilmGrain();
    initNav();
    initLineReveals();

    const wordState = initWordReveal();
    const updateCursor = initCursor();
    const openModal = initModal();
    const lineupApi = initLineup((modelId, swatch) => openModal(modelId, swatch));

    // Footer shortcut bindings
    document.querySelectorAll("[data-select-model]").forEach((link) => {
      link.addEventListener("click", () => {
        lineupApi?.selectModel(link.dataset.selectModel);
      });
    });

    document.querySelectorAll("[data-open-modal]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        openModal(link.dataset.openModal, lineupApi?.getSwatch(link.dataset.openModal));
      });
    });

    const preloader = document.getElementById("preloader");
    const preloaderLine = document.getElementById("preloader-line");
    const preloaderPct = document.getElementById("preloader-percent");
    const preloaderStatus = document.getElementById("preloader-status");

    const finishPreloader = () => {
      if (preloaderLine) preloaderLine.style.transform = "scaleX(1)";
      if (preloaderPct) preloaderPct.textContent = "100";
      if (preloaderStatus) preloaderStatus.textContent = "READY";
      if (preloader) {
        preloader.classList.add("is-flash");
        setTimeout(() => {
          preloader.classList.add("is-done");
          document.body.classList.remove("is-loading");
        }, 220);
      } else {
        document.body.classList.remove("is-loading");
      }
    };

    if (prefersReducedMotion) {
      populateReducedMotionFrames();
      document.querySelectorAll(".hero-chapter").forEach((el) => el.classList.add("is-revealed"));
      finishPreloader();
      return;
    }

    const heroSeq = new FrameSequence({
      id: "hero",
      canvas: document.getElementById("hero-canvas"),
      wrapper: document.getElementById("hero"),
      progressBar: document.getElementById("hero-progress"),
      sequenceCfg: CFG.sequences.hero,
    });

    const dismantleSeq = new FrameSequence({
      id: "dismantle",
      canvas: document.getElementById("dismantle-canvas"),
      wrapper: document.getElementById("dismantle"),
      progressBar: document.getElementById("dismantle-progress"),
      sequenceCfg: CFG.sequences.dismantle,
    });

    const callouts = buildDismantleCallouts();

    const handleResize = () => {
      const mobileNow = window.innerWidth < CFG.mobileBreakpoint;
      heroSeq.resetForBreakpoint(mobileNow);
      dismantleSeq.resetForBreakpoint(mobileNow);
      heroSeq.resizeCanvas();
      dismantleSeq.resizeCanvas();
    };

    handleResize();
    window.addEventListener("resize", handleResize, { passive: true });

    const ensureDismantleLoading = () => {
      if (dismantleSeq.bulkStarted) return;
      dismantleSeq.bulkStarted = true;
      dismantleSeq.loadRange(0, dismantleSeq.frameCount, 6);
    };

    // Single requestAnimationFrame loop driving both canvases, HUD, word reveal, and cursor
    const tick = () => {
      const heroProgress = heroSeq.update();
      updateHeroOverlay(heroProgress, heroSeq);

      const dismantleProgress = dismantleSeq.update();
      const dRect = dismantleSeq.wrapper ? dismantleSeq.wrapper.getBoundingClientRect() : null;
      const dNearView = dRect && dRect.top < window.innerHeight * 1.5 && dRect.bottom > -window.innerHeight * 0.5;
      if (dNearView) {
        ensureDismantleLoading();
        updateDismantleCallouts(callouts, dismantleSeq, dismantleProgress);
      }

      updateWordReveal(wordState);
      if (updateCursor) updateCursor();

      requestAnimationFrame(tick);
    };

    // Preload hero frames 1..40 + dismantle frame 1 first, then reveal page
    const initialCount = Math.min(CFG.preloader.initialHeroFrames, heroSeq.frameCount);
    await Promise.all([
      heroSeq.loadRange(0, initialCount, 6, (done, total) => {
        const pct = Math.round((done / total) * 100);
        if (preloaderLine) preloaderLine.style.transform = `scaleX(${done / total})`;
        if (preloaderPct) preloaderPct.textContent = padNum(pct, 3);
      }),
      dismantleSeq.loadFrame(0),
    ]);

    // Draw initial frames and reveal page + chapter 01 immediately
    heroSeq.resizeCanvas();
    heroSeq.drawFrame(0);
    dismantleSeq.resizeCanvas();
    dismantleSeq.drawFrame(0);
    updateHeroOverlay(heroSeq.computeProgress(), heroSeq);
    finishPreloader();
    // Re-sync canvas dimensions once scrollbar returns after preloader unlocks scrolling
    setTimeout(handleResize, 240);

    // Start single rAF loop
    requestAnimationFrame(tick);

    // Background load remaining hero frames, then dismantle frames in order
    (async () => {
      await heroSeq.loadRange(initialCount, heroSeq.frameCount, 6);
      ensureDismantleLoading();
    })();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
