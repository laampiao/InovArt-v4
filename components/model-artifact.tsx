"use client";

import Image from "next/image";
import { createElement, useEffect, useRef, useState } from "react";
import { getModelScene, MODEL_VIEWER_SRC, type ModelScene } from "@/lib/model-scenes";

type ModelArtifactProps = {
  scene: ModelScene;
  label: string;
  className?: string;
  decorative?: boolean;
  animate?: boolean;
};

let viewerPromise: Promise<void> | null = null;

function loadViewer() {
  if (customElements.get("model-viewer")) return Promise.resolve();
  if (viewerPromise) return viewerPromise;
  viewerPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = MODEL_VIEWER_SRC;
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onload = () => customElements.whenDefined("model-viewer").then(() => resolve());
    script.onerror = () => {
      script.remove();
      viewerPromise = null;
      reject(new Error("Não foi possível carregar o visualizador 3D."));
    };
    document.head.appendChild(script);
  });

  return viewerPromise;
}

export function ModelArtifact({ scene, label, className = "", decorative = false, animate = true }: ModelArtifactProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [viewerReady, setViewerReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);
  const { src, poster, orbit } = getModelScene(scene);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let active = true;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReduceMotion(motion.matches);
    motion.addEventListener("change", syncMotion);
    const load = () => {
      syncMotion();
      loadViewer().then(
        () => { if (active) setViewerReady(true); },
        () => { if (active) setFailed(true); },
      );
    };
    const observer = "IntersectionObserver" in window
      ? new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        load();
      }, { rootMargin: "400px 0px" })
      : null;
    if (observer) observer.observe(root);
    else load();

    return () => {
      active = false;
      observer?.disconnect();
      motion.removeEventListener("change", syncMotion);
    };
  }, []);

  return (
    <figure ref={rootRef} className={`model-artifact ${className}`.trim()} aria-hidden={decorative || undefined}>
      {viewerReady && !failed ? createElement("model-viewer", {
        src,
        poster,
        alt: decorative ? "" : label,
        onError: () => setFailed(true),
        "camera-orbit": orbit,
        "auto-rotate": !decorative && !reduceMotion && animate,
        "auto-rotate-delay": 0,
        "rotation-per-second": "24deg",
        "field-of-view": "32deg",
        "environment-image": "neutral",
        "shadow-intensity": "0.45",
        "camera-controls": !decorative,
        "disable-pan": true,
        "disable-zoom": true,
        "interaction-prompt": "none",
        "touch-action": "pan-y",
        loading: "eager",
      }) : poster ? (
        <Image className="model-artifact__poster" src={poster} alt={label} width={640} height={640} unoptimized />
      ) : !decorative && <p role="status">{failed ? "Modelo 3D indisponível." : "Carregando objeto 3D…"}</p>}
    </figure>
  );
}
