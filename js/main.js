/* =====================================================
   main.js — Application entry point.

   Loads every HTML component independently (Promise.allSettled),
   so a single failing fetch never blocks the rest of the page.
   Once components are in the DOM, each feature module is
   initialised in its own try/catch for the same reason: a bug
   in one module (e.g. the game) must not take down navigation,
   language switching or the rest of the page.
===================================================== */

import { initLanguage } from './language.js';
import { initNavigation, initScrollBehavior, closeMenu } from './navigation.js';
import { initProjects, closeModal as closeBlogModal } from './projects.js';
import { initLightbox, initNetworkCanvas } from './ui.js';
import { initCyberveille } from './cyberveille.js';
import { initGame } from './game.js';
import { initDocumentViewer, closeDocViewer } from './documentViewer.js';
import { initTitanDashboard } from './titan-dashboard.js';

/* Component name → DOM mount point id (see index.html). */
const COMPONENTS = [
  ['header',          'header-mount'],
  ['navigation',      'navigation-mount'],
  ['hero',            'hero-mount'],
  ['about',           'about-mount'],
  ['experience',      'experience-mount'],
  ['projects',        'projects-mount'],
  ['certifications',  'certifications-mount'],
  ['veille',          'veille-mount'],
  ['cyberveille',     'cyberveille-mount'],
  ['blogs',           'blogs-mount'],
  ['titan-dashboard', 'titan-dashboard-mount'],
  ['contact',         'contact-mount'],
  ['game',            'game-mount'],
  ['footer',          'footer-mount'],
  ['modals',          'modals-mount'],
];

async function loadComponent([name, mountId]) {
  const mount = document.getElementById(mountId);
  if (!mount) return;
  try {
    const res = await fetch(`components/${name}.html`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mount.innerHTML = await res.text();
  } catch (err) {
    console.error(`[main] Échec du chargement du composant "${name}":`, err);
    mount.innerHTML = '';
  }
}

function safeInit(label, fn) {
  try { fn(); }
  catch (err) { console.error(`[main] Échec de l'initialisation "${label}":`, err); }
}

function bindEscapeHandler() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    closeBlogModal();
    closeDocViewer();
    document.dispatchEvent(new Event('portfolio-close-difficulty'));
    closeMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const modal = document.querySelector('.modal.open, #lightbox:not(.hidden)');
    if (!modal) return;
    const focusable = [...modal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hidden && el.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

/* Background canvas + click delegation work immediately, even
   before components are injected — start them right away so the
   page feels alive as soon as possible. */
safeInit('network-canvas', initNetworkCanvas);
safeInit('navigation-delegation', initNavigation);

async function bootstrap() {
  await Promise.allSettled(COMPONENTS.map(loadComponent));

  safeInit('language', initLanguage);
  safeInit('scroll-behavior', initScrollBehavior);
  safeInit('lightbox', initLightbox);
  safeInit('projects', initProjects);
  safeInit('cyberveille', initCyberveille);
  safeInit('game', initGame);
  safeInit('document-viewer', initDocumentViewer);
  safeInit('titan-dashboard', initTitanDashboard);
  bindEscapeHandler();
}

bootstrap();
