"use client";

import Link from "./safe-link";
import { motion, MotionConfig } from "motion/react";
import { ArtModelCarousel } from "./art-model-carousel";
import { Window } from "./window";

export function Hero() {
  return (
    <MotionConfig reducedMotion="user">
      <section className="hero grid-noise" aria-labelledby="hero-title">
        <div className="site-shell hero-grid">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
          >
            <p className="eyebrow">Acervo de arte</p>
            <h1 id="hero-title" className="display">Arte em<br /><em>muitas</em><br />formas.</h1>
            <p className="lead">O InovArt reúne obras, trajetórias e processos criativos em linguagens tradicionais e digitais.</p>
            <div className="actions">
              <Link className="button primary" href="/trabalhos">Explorar obras</Link>
              <Link className="button" href="/participar">Enviar meu trabalho</Link>
            </div>
          </motion.div>

          <motion.div
            className="hero-visual"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.12 }}
          >
            <Window label="Estudo tridimensional">
              <ArtModelCarousel />
            </Window>
          </motion.div>
        </div>
      </section>
    </MotionConfig>
  );
}
