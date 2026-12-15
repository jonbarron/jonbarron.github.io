"use strict";

const sectionNav = document.querySelector("[data-section-nav]");

if (sectionNav) {
    const siteHeader = document.querySelector(".site-header");
    const sections = Array.from(sectionNav.querySelectorAll("a[href^='#']")).map(link => ({
        link,
        target: document.getElementById(link.hash.slice(1))
    })).filter(section => section.target);
    let lastNavigation = -Infinity;
    let scrollFrame = 0;

    function activateSection(selected) {
        for (const section of sections) {
            if (section === selected) section.link.setAttribute("aria-current", "location");
            else section.link.removeAttribute("aria-current");
        }
    }

    function activateAnchor(hash) {
        const section = sections.find(item => item.link.hash === hash);
        if (!section) return false;
        lastNavigation = performance.now();
        activateSection(section);
        return true;
    }

    function updateScrollPosition() {
        scrollFrame = 0;
        if (performance.now() - lastNavigation < 400) return;

        const readingLine = siteHeader.getBoundingClientRect().bottom + 62;
        let selected = sections[0];
        let closest = -Infinity;

        for (const section of sections) {
            const top = section.target.getBoundingClientRect().top;
            if (top <= readingLine && top > closest + 1) {
                selected = section;
                closest = top;
            }
        }

        activateSection(selected);
    }

    for (const section of sections) {
        section.link.addEventListener("click", () => activateAnchor(section.link.hash));
    }

    window.addEventListener("hashchange", () => {
        if (!activateAnchor(location.hash)) activateSection(sections[0]);
    });
    window.addEventListener("scroll", () => {
        if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollPosition);
    }, { passive: true });

    if (!activateAnchor(location.hash)) updateScrollPosition();
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function enableCarouselRotation(root, delay, advance) {
    let inView = !("IntersectionObserver" in window);
    let timer = 0;

    function refresh() {
        clearInterval(timer);
        if (inView && !reducedMotion.matches && !document.hidden) {
            timer = setInterval(() => {
                const hovering = window.matchMedia("(hover: hover)").matches && root.matches(":hover");
                if (!hovering && !root.contains(document.activeElement) &&
                    !document.documentElement.classList.contains("preview-open")) advance();
            }, delay);
        }
    }

    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting;
            refresh();
        }).observe(root);
    }

    reducedMotion.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
}

const featureCarousel = document.querySelector("[data-feature-carousel]");

if (featureCarousel) {
    const viewport = featureCarousel.querySelector("[data-feature-viewport]");
    const track = featureCarousel.querySelector("[data-feature-track]");
    const cards = Array.from(track.querySelectorAll('[data-home-featured="true"]'));
    const visible = Math.min(cards.length, 3);
    let moving = false;

    function updateFeatureViewport() {
        const lastVisible = cards[visible - 1];
        viewport.style.setProperty("--feature-height", (lastVisible.offsetTop + lastVisible.offsetHeight) + "px");
        for (let index = 0; index < cards.length; index++) cards[index].inert = index >= visible;
    }

    function moveFeature(direction) {
        if (moving) return;
        moving = true;

        if (direction < 0) {
            const last = cards.pop();
            cards.unshift(last);
            track.prepend(last);
        }

        const distance = cards[1].offsetTop - cards[0].offsetTop;

        function finish() {
            if (direction > 0) {
                const first = cards.shift();
                cards.push(first);
                track.append(first);
            }
            moving = false;
            updateFeatureViewport();
        }

        if (reducedMotion.matches || !track.animate) {
            finish();
            return;
        }

        const shifted = "translateY(" + -distance + "px)";
        const offsets = direction > 0 ? ["translateY(0)", shifted] : [shifted, "translateY(0)"];
        const animation = track.animate(offsets.map(transform => ({ transform })), {
            duration: 430, easing: "ease-in-out"
        });
        animation.finished.then(finish, finish);
    }

    if (cards.length > visible) {
        featureCarousel.classList.add("is-ready");
        viewport.tabIndex = 0;
        viewport.setAttribute("role", "region");
        viewport.setAttribute("aria-label", "代表工作轮播，使用方向键上下切换");
        viewport.addEventListener("keydown", event => {
            if (event.target !== viewport || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
            event.preventDefault();
            moveFeature(event.key === "ArrowUp" ? -1 : 1);
        });
        if ("ResizeObserver" in window) new ResizeObserver(updateFeatureViewport).observe(track);
        window.addEventListener("resize", updateFeatureViewport);
        updateFeatureViewport();
        enableCarouselRotation(featureCarousel, 5200, () => moveFeature(1));
    }
}

let photoDetails = {};
try {
    photoDetails = JSON.parse(document.getElementById("team-photo-details")?.textContent || "{}") || {};
} catch (error) {
    console.warn("团队相册说明格式有误", error);
}

const photoCarousel = document.querySelector("[data-photo-carousel]");

if (photoCarousel) {
    const strip = photoCarousel.querySelector("[data-photo-thumbnails]");
    const originals = Array.from(strip.querySelectorAll("[data-photo-choice]"));
    const slide = photoCarousel.querySelector("[data-photo-slide]");
    const image = slide.querySelector("img");
    const albumLink = photoCarousel.closest("section").querySelector("[data-open-album]");
    const previous = photoCarousel.querySelector("[data-photo-previous]");
    const next = photoCarousel.querySelector("[data-photo-next]");
    const buffer = originals.length > 1 ? Math.min(12, originals.length) : 0;
    const leading = buffer ? originals.slice(-buffer).map(copyThumb) : [];
    const trailing = originals.slice(0, buffer).map(copyThumb);
    const thumbs = [...leading, ...originals, ...trailing];
    const sourceOffset = new Map(originals.map((thumb, index) => [thumb.dataset.photoChoice, index + buffer]));
    let active = originals.findIndex(thumb => thumb.hasAttribute("aria-current"));
    active = Math.max(0, active) + buffer;
    let selected = null;
    let destination = null;
    let scrollFrame = 0;
    let settleTimer = 0;
    let focusOnSettle = false;

    function copyThumb(original) {
        const copy = document.createElement("span");
        copy.className = original.className;
        copy.dataset.photoChoice = original.dataset.photoChoice;
        copy.dataset.loopCopy = "";
        copy.setAttribute("aria-hidden", "true");
        copy.append(original.querySelector("img").cloneNode(true));
        return copy;
    }

    function highlight(index) {
        if (selected && index === active) return;
        thumbs[active].removeAttribute("data-centered");

        active = index;
        const thumb = thumbs[index];
        const number = thumb.dataset.photoChoice;
        const original = thumbs[sourceOffset.get(number)];
        thumb.dataset.centered = "";

        // The two copies share one selected photo and one keyboard tab stop.
        if (original === selected) return;
        if (selected) {
            selected.removeAttribute("aria-current");
            selected.tabIndex = -1;
        }
        selected = original;
        original.setAttribute("aria-current", "true");
        original.tabIndex = 0;
        slide.href = albumLink.href = original.href;
        slide.dataset.galleryImage = albumLink.dataset.galleryImage = number;
        slide.setAttribute("aria-label", "在相册中查看第 " + number + " 张照片");
        image.alt = photoDetails[number]?.content || "团队风采第 " + number + " 张照片";
        image.src = original.dataset.previewSrc;
    }

    function findCenteredPhoto() {
        scrollFrame = 0;
        const center = strip.getBoundingClientRect().left + strip.clientWidth / 2;
        let closest = active;
        let distance = Infinity;
        for (let index = 0; index < thumbs.length; index++) {
            const rect = thumbs[index].getBoundingClientRect();
            const delta = Math.abs(rect.left + rect.width / 2 - center);
            if (delta < distance) {
                closest = index;
                distance = delta;
            }
        }
        highlight(closest);
    }

    function finishScroll() {
        clearTimeout(settleTimer);
        findCenteredPhoto();
        const thumb = thumbs[active];
        const canonical = sourceOffset.get(thumb.dataset.photoChoice);

        if (canonical !== active) {
            // Restore the matching part of the strip after the visible motion ends.
            const from = thumb.getBoundingClientRect();
            const to = thumbs[canonical].getBoundingClientRect();
            strip.scrollTo({ left: strip.scrollLeft + to.left - from.left, behavior: "instant" });
            highlight(canonical);
        }

        destination = null;
        if (focusOnSettle && strip.contains(document.activeElement)) {
            thumbs[canonical].focus({ preventScroll: true });
        }
        focusOnSettle = false;
    }

    function scheduleFinish() {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(finishScroll, 150);
    }

    function centerPhoto(index, instant = false) {
        const rect = thumbs[index].getBoundingClientRect();
        const center = strip.getBoundingClientRect().left + strip.clientWidth / 2;
        destination = index;
        const behavior = instant || reducedMotion.matches ? "instant" : "smooth";
        strip.scrollTo({ left: strip.scrollLeft + rect.left + rect.width / 2 - center, behavior });
        if (behavior === "instant") finishScroll();
        else scheduleFinish();
    }

    function stepPhoto(direction, moveFocus = false) {
        const index = (destination ?? active) + direction;
        if (!thumbs[index]) return;
        focusOnSettle = moveFocus;
        centerPhoto(index);
    }

    function sizeStrip() {
        const gap = parseFloat(getComputedStyle(strip).columnGap);
        const first = thumbs[0];
        const last = thumbs[thumbs.length - 1];
        strip.style.setProperty("--strip-start", Math.max(0, (strip.clientWidth - first.offsetWidth) / 2 - gap) + "px");
        strip.style.setProperty("--strip-end", Math.max(0, (strip.clientWidth - last.offsetWidth) / 2 - gap) + "px");
        centerPhoto(sourceOffset.get(thumbs[destination ?? active].dataset.photoChoice), true);
    }

    if (originals.length) {
        strip.prepend(...leading);
        strip.append(...trailing);
        for (const thumb of originals) thumb.tabIndex = -1;
        highlight(active);

        for (const [index, thumb] of thumbs.entries()) {
            thumb.addEventListener("click", event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                focusOnSettle = false;
                centerPhoto(index);
            });
        }

        strip.addEventListener("scroll", () => {
            if (!scrollFrame) scrollFrame = requestAnimationFrame(findCenteredPhoto);
            scheduleFinish();
        }, { passive: true });
        for (const type of ["pointerdown", "wheel"]) {
            strip.addEventListener(type, () => {
                destination = null;
                focusOnSettle = false;
            }, { passive: true });
        }
        previous.addEventListener("click", () => stepPhoto(-1));
        next.addEventListener("click", () => stepPhoto(1));
        photoCarousel.addEventListener("keydown", event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            stepPhoto(event.key === "ArrowLeft" ? -1 : 1, strip.contains(document.activeElement));
        });

        previous.hidden = next.hidden = originals.length < 2;
        sizeStrip();
        if ("ResizeObserver" in window) new ResizeObserver(sizeStrip).observe(strip);
        else window.addEventListener("resize", sizeStrip);
        if (originals.length > 1) {
            enableCarouselRotation(photoCarousel, 4500, () => {
                if (destination === null) stepPhoto(1);
            });
        }
    }
}

const viewer = document.querySelector("[data-image-viewer]");

if (viewer && typeof viewer.showModal === "function") {
    const close = viewer.querySelector("[data-close-viewer]");
    const previous = viewer.querySelector("[data-previous-image]");
    const next = viewer.querySelector("[data-next-image]");
    const media = viewer.querySelector("[data-viewer-media]");
    const picture = document.createElement("img");
    picture.className = "viewer-image";
    const heading = viewer.querySelector("[data-viewer-title]");
    const status = viewer.querySelector("[data-viewer-status]");
    const date = viewer.querySelector("[data-viewer-date]");
    const caption = viewer.querySelector("[data-viewer-caption]");
    const gallery = document.querySelector("[data-gallery-count]");
    const galleryCount = Number(gallery?.dataset.galleryCount || 0);
    let trigger = null;
    let currentPhoto = 0;

    function displayPhotoDetails(details = {}) {
        if (!date || !caption) return;
        date.textContent = details.date || "";
        date.hidden = !date.textContent;
        caption.textContent = details.content || "";
        caption.hidden = !caption.textContent;
    }

    function displayGalleryImage(index) {
        currentPhoto = ((index - 1 + galleryCount) % galleryCount) + 1;
        const details = photoDetails?.[currentPhoto] || {};
        heading.textContent = "团队相册";
        picture.alt = details.content || "团队活动照片";
        picture.src = "activity/" + currentPhoto + ".webp";
        displayPhotoDetails(details);
        status.hidden = false;
        status.textContent = "团队相册 · " + currentPhoto + " / " + galleryCount;
    }

    function openImage(link) {
        trigger = link;
        const photo = Number(link.dataset.galleryImage || 0);
        const hasGallery = photo > 0 && galleryCount > 1;

        previous.hidden = !hasGallery;
        next.hidden = !hasGallery;
        status.hidden = !hasGallery;

        if (hasGallery) {
            displayGalleryImage(photo);
        } else {
            const title = link.dataset.previewTitle;
            currentPhoto = 0;
            heading.textContent = title;
            picture.alt = title;
            picture.src = link.href;
            displayPhotoDetails();
        }

        media.append(picture);
        viewer.showModal();
        document.documentElement.classList.add("preview-open");
        close.focus();
    }

    for (const link of document.querySelectorAll("a[data-preview-title]")) {
        link.addEventListener("click", event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            openImage(link);
        });
    }

    close.addEventListener("click", () => viewer.close());
    previous.addEventListener("click", () => displayGalleryImage(currentPhoto - 1));
    next.addEventListener("click", () => displayGalleryImage(currentPhoto + 1));

    viewer.addEventListener("click", event => {
        if (event.target === viewer) viewer.close();
    });

    viewer.addEventListener("keydown", event => {
        if (event.key === "Tab") {
            const first = currentPhoto ? previous : close;
            const edge = event.shiftKey ? first : close;
            if (document.activeElement === edge) {
                event.preventDefault();
                (event.shiftKey ? close : first).focus();
            }
            return;
        }

        if (!currentPhoto || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
        event.preventDefault();
        displayGalleryImage(currentPhoto + (event.key === "ArrowLeft" ? -1 : 1));
    });

    viewer.addEventListener("close", () => {
        document.documentElement.classList.remove("preview-open");
        picture.remove();
        picture.removeAttribute("src");
        trigger?.focus({ preventScroll: true });
    });

    picture.addEventListener("error", () => {
        status.hidden = false;
        status.textContent = "图片暂时无法加载";
    });
}

const copyEmail = document.querySelector("[data-copy-email]");

if (copyEmail) {
    const status = document.querySelector("[data-copy-status]");
    let copyFeedbackTimer = 0;
    copyEmail.hidden = false;

    copyEmail.addEventListener("click", async () => {
        try {
            const address = copyEmail.dataset.copyEmail;
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(address);
            } else {
                const draft = document.createElement("textarea");
                draft.value = address;
                draft.readOnly = true;
                draft.style.cssText = "position:fixed;opacity:0;pointer-events:none";
                document.body.append(draft);
                let copied = false;
                try {
                    draft.select();
                    copied = document.execCommand("copy");
                } finally {
                    draft.remove();
                    copyEmail.focus({ preventScroll: true });
                }
                if (!copied) throw new Error("Clipboard copy unavailable");
            }
            clearTimeout(copyFeedbackTimer);
            copyEmail.dataset.copied = "";
            copyFeedbackTimer = setTimeout(() => copyEmail.removeAttribute("data-copied"), 1800);
            status.textContent = "邮箱已复制";
        } catch {
            clearTimeout(copyFeedbackTimer);
            copyEmail.removeAttribute("data-copied");
            status.textContent = "可选中上方的邮箱地址手动复制";
        }
    });
}
