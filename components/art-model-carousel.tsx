"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import Link from "./safe-link";
import { ModelArtifact } from "./model-artifact";
import { getModelScene, MODEL_SCENES } from "@/lib/model-scenes";

const interval = 9000;
export function ArtModelCarousel() {
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [manual, setManual] = useState(false);
  const reduced = useReducedMotion();
  const scene = MODEL_SCENES[position];
  const { label } = getModelScene(scene);
  useEffect(() => {
    if (paused || engaged || hovered || reduced !== false) return;
    const timer = setTimeout(() => {
      setManual(false);
      setPosition((value) => (value + 1) % MODEL_SCENES.length);
    }, interval);
    return () => clearTimeout(timer);
  }, [paused, engaged, hovered, reduced, position]);
  function move(step: number) {
    setManual(true);
    setPosition((value) => (value + step + MODEL_SCENES.length) % MODEL_SCENES.length);
  }
  return <div className="art-model-carousel" aria-label="Carrossel de objetos tridimensionais"
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
    onPointerLeave={() => setHovered(false)}
    onFocus={() => setEngaged(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false); }}>
    <div className="hero-artwork">
      <ModelArtifact key={scene} scene={scene} label={label} animate={!paused} />
    </div>
    <div className="meta mono" aria-live={manual ? "polite" : "off"}><span>{label}</span><span>{position + 1} / {MODEL_SCENES.length}</span></div>
    <div className="art-model-controls">
      <button type="button" className="button" onClick={() => move(-1)} aria-label="Objeto anterior">Anterior</button>
      <button type="button" className="button" onClick={() => move(1)} aria-label="Próximo objeto">Próximo</button>
      {reduced === false && <button type="button" className="button" onClick={() => setPaused(!paused)}>{paused ? "Retomar movimento" : "Pausar movimento"}</button>}
      <Link className="text-link" href="/creditos-modelos">Créditos 3D</Link>
    </div>
  </div>;
}
