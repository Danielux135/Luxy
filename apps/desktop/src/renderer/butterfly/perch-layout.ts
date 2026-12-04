import { approachAt, flightFrame, planFlight, samePoint, type ButterflyPoint, type Flight } from './flight.js';
import { wingProjection } from './wingbeat.js';

type Landing = { flying: boolean; place: string | null; visit: number };
type Perch = { node: HTMLElement; point: ButterflyPoint };

function flightArt(visual: HTMLElement) {
  const part = (selector: string): SVGElement | null => visual.querySelector(selector);
  const body = part('.butterfly-body');
  const abdomen = part('.butterfly-abdomen');
  const wings = ([-1, 1] as const).map(side => {
    const group = side < 0 ? '.butterfly-wing--left' : '.butterfly-wing--right';
    const front = part(group + ' .butterfly-forewing');
    return { side, front, hind: part(group + ' .butterfly-hindwing'),
      sheen: front?.querySelector<SVGElement>('[fill-opacity]') };
  });
  return {
    body,
    paint(frame: ReturnType<typeof flightFrame>): void {
      if (body) body.style.transform = `rotate(${frame.bank}deg) scaleY(${1 - .12*frame.strength - .0015*frame.fold})`;
      if (abdomen) abdomen.style.transform = `rotate(${frame.flex}deg)`;
      for (const wing of wings) {
        if (wing.front) wing.front.style.transform = wingProjection(frame.fold,frame.roll,wing.side,.30);
        if (wing.hind) wing.hind.style.transform = wingProjection(frame.hindFold,frame.roll,wing.side,.18);
        // el reflejo original se estrecha y pierde intensidad cuando el lóbulo se ve de canto.
        if (wing.sheen) wing.sheen.style.opacity = String(1 - .55*Math.sin((frame.fold+wing.side*frame.roll)*Math.PI/180)**2);
      }
    },
    release(): void {
      for (const node of [body, abdomen, ...wings.flatMap(wing => [wing.front,wing.hind])]) node?.style.removeProperty('transform');
      for (const wing of wings) wing.sheen?.style.removeProperty('opacity');
    },
  };
}

function measure(node: HTMLElement): Perch | null {
  const rect = node.getBoundingClientRect();
  if (!rect.width || !rect.height || rect.left < -1 || rect.top < -1 ||
    rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  // elementsFromPoint respeta scroll, recortes y paneles superpuestos. El posadero es inerte.
  const visible = [[x,y],[rect.left+1,rect.top+1],[rect.right-1,rect.bottom-1]].every(([px,py]) => {
    const top = document.elementsFromPoint(px!, py!).find(el => !el.closest('.butterfly'));
    return top && node.contains(top);
  });
  if (!visible) return null;
  return { node, point: { x, y, size: Math.min(rect.width, rect.height) } };
}

/** sólo se piden fotogramas durante el traslado o al recibir una notificación de layout. */
export class PerchLayout {
  private nodes = new Map<HTMLElement,string>();
  private visual: HTMLElement | null = null;
  private carrier: HTMLElement | null = null;
  private observer: ResizeObserver | null = null;
  private intersections: IntersectionObserver | null = null;
  private frame = 0;
  private flight: Flight | null = null;
  private paintedAt = 0;
  private art: ReturnType<typeof flightArt> | null = null;
  private point: ButterflyPoint | null = null;
  private target: HTMLElement | null = null;
  private nativeX = 0;
  private nativeY = 0;
  private nativeMoved = false;
  private resized = false;
  private visit = 0;
  private scene = '';
  private landing: Landing = { flying: false, place: null, visit:0 };
  private approval = '';
  private visibleReview = false;
  private reduced = false;
  private route: string | null = null;
  private newPage = false;

  constructor(private readonly onLand: (state: Landing) => void) {}

  register = (node: HTMLElement, scene: string): (() => void) => {
    this.nodes.set(node,scene);
    this.observer?.observe(node);
    this.intersections?.observe(node);
    this.schedule();
    return () => {
      if (this.target === node && this.visual && this.carrier?.parentNode === node) {
        this.point = this.painted() ?? this.point;
        if (this.point) this.floatAt(this.visual, this.point);
        document.body.append(this.carrier);
      }
      this.nodes.delete(node);
      this.observer?.unobserve(node);
      this.intersections?.unobserve(node);
      this.schedule();
    };
  };

  private painted(): ButterflyPoint | null {
    if (!this.visual?.isConnected || !this.visual.hasAttribute('data-docked')) return null;
    const box = this.visual.getBoundingClientRect();
    const figure = this.visual.dataset.pose === 'twirl' ? this.visual.querySelector('.butterfly-figure') : null;
    const rect = figure?.getBoundingClientRect() ?? box;
    return box.width ? { x: rect.x + rect.width/2, y: rect.y + rect.height/2, size: box.width } : null;
  }

  private floatAt(visual: HTMLElement, point: ButterflyPoint): void {
    visual.removeAttribute('data-docked');
    visual.style.transform = `translate3d(${point.x - point.size / 2}px,${point.y - point.size / 2}px,0) scale(${point.size / 100})`;
  }

  private schedule = (): void => {
    if (this.visual && !this.frame && !document.hidden) this.frame = requestAnimationFrame(this.update);
  };

  configure(approval: string, reduced: boolean, route: string, visibleReview: boolean): void {
    this.visibleReview = visibleReview;
    this.newPage = this.route !== null && route !== this.route;
    this.route = route;
    this.approval = approval;
    this.reduced = reduced;
    this.update();
  }

  private notify(flying: boolean, place: string | null): void {
    if (this.landing.flying === flying && this.landing.place === place && this.landing.visit === this.visit) return;
    this.landing = { flying, place, visit:this.visit };
    this.onLand(this.landing);
  }

  private pick(): Perch | null {
    const nodes = [...this.nodes.keys()];
    const byPlace = (place: string): Perch | undefined => {
      for (const node of nodes) {
        if (node.dataset.butterflyPerch !== place || (place === 'approval' && this.approval && node.dataset.job !== this.approval)) continue;
        const perch = measure(node);
        if (perch) return perch;
      }
    };
    return (this.approval || this.visibleReview ? byPlace('approval') : undefined) ?? byPlace('dialog') ??
      byPlace('composer') ?? byPlace('panel') ?? byPlace('home') ?? byPlace('section') ?? byPlace('header') ?? null;
  }

  private update = (): void => {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const visual = this.visual;
    const carrier = this.carrier;
    if (!visual || !carrier || document.hidden) return;
    const perch = this.pick();
    if (!perch) {
      visual.style.visibility = 'hidden';
      this.nativeMoved = Boolean(this.point) && !document.querySelector('dialog[open]');
      if (carrier.parentNode !== document.body) document.body.append(carrier);
      this.target = null;
      this.flight = null;
      this.notify(false, null);
      return;
    }
    const now = performance.now();
    const previous = this.target && carrier.parentNode === this.target ? this.painted() ?? this.point : this.point;
    const moved = this.nativeMoved || this.nativeX !== window.screenX || this.nativeY !== window.screenY;
    this.nativeX = window.screenX;
    this.nativeY = window.screenY;
    this.nativeMoved = false;
    const change = this.target !== perch.node ||
      this.target?.dataset.job !== perch.node.dataset.job;
    const scene = this.nodes.get(perch.node) ?? '';
    const from = this.target?.dataset.butterflyPerch;
    const to = perch.node.dataset.butterflyPerch;
    const threadPanel = (from === 'panel' && to === 'composer') || (from === 'composer' && to === 'panel');
    const visit = this.newPage || ((from === to || threadPanel) && this.scene !== scene);
    this.scene = scene;
    const hiddenTarget = change && this.target?.isConnected && !measure(this.target);
    const fallback = perch.node.dataset.butterflyPerch === 'header' && [...this.nodes.keys()].some(n =>
      ['home','composer','section','panel'].includes(n.dataset.butterflyPerch ?? ''));
    // la entrada de la página mueve su cabecera durante unos cuadros. La curva sigue esa
    // corrección sin arrancar un segundo reloj; un cambio grande o un resize sí necesita otra tangente.
    const shifted = this.flight && Math.hypot(this.flight.to.x - perch.point.x, this.flight.to.y - perch.point.y) >
      Math.max(32,perch.point.size*.75);
    const sameLanding = this.flight?.circle && samePoint(this.flight.to,perch.point);
    const reroute = ((visit || change) && !sameLanding) || shifted || (this.flight && (this.resized || (moved && !this.flight.fade)));
    const dialog = perch.node.closest('dialog[open]');
    if (!previous || this.reduced || dialog || (reroute && !visit && !moved && samePoint(previous, perch.point))) this.flight = null;
    else if (reroute) {
      const outside = previous.x - previous.size/2 < -1 || previous.y - previous.size/2 < -1 ||
        previous.x + previous.size/2 > innerWidth + 1 || previous.y + previous.size/2 > innerHeight + 1;
      const approach = this.flight ? approachAt(this.flight, this.paintedAt) : undefined;
      // si la carga terminó antes de levantar el vuelo, todavía cabe el despegue de Inicio.
      // ya en el aire se enlaza con la bajada desde el lugar y la tangente que se ven.
      const leavingWait = from === 'header' && (!this.flight ||
        Math.hypot(previous.x-this.flight.from.x,previous.y-this.flight.from.y) > 4);
      const descending = from === to && !visit && approach && approach.frame.support > .5;
      const title = to === 'composer' && perch.node.closest('.chat-reader')?.querySelector('.chat-title-switch > span');
      const heading = title ? title.getBoundingClientRect() : null;
      const clearHeading = heading && previous.x > heading.right && Math.abs(previous.y-heading.bottom) < previous.size;
      // la entrada en perspectiva desplaza el lector entero. El vuelo dura más y rodea su posición de reposo.
      const workspace = perch.node.closest<HTMLElement>('#workspace');
      const area = workspace?.getBoundingClientRect();
      const empty = clearHeading && perch.node.closest('.chat-reader')?.querySelector('.chat-empty-reader');
      const question = empty && empty.querySelector('h3')?.getBoundingClientRect();
      const hint = empty && empty.querySelector('p')?.getBoundingClientRect();
      const offset = workspace && area ? area.left-workspace.offsetLeft : 0;
      const message = heading && question && hint ? {
        left:Math.min(question.left,hint.left)-offset, right:Math.max(question.right,hint.right)-offset,
        top:question.top, bottom:hint.bottom,
      } : undefined;
      this.flight = planFlight(previous, perch.point, innerWidth, innerHeight, now,
        Boolean(moved || (hiddenTarget && !visit) || fallback || outside), approach, visit,
        area?.top,
        to === 'composer' ? (leavingWait || descending ? 'handoff' : clearHeading ? 'reader-edge' : 'composer') :
          from === 'home' && to === 'section' ? 'nearby' : undefined, message);
    } else if (this.flight && !samePoint(this.flight.to, perch.point)) {
      // el nuevo destino puede moverse en cada fotograma por la transición de la página.
      // se conserva el plazo para que esa transición no prolongue el aterrizaje.
      this.flight.to = perch.point;
    }
    // la vuelta de una pestaña ya tiene su propio aterrizaje. El saludo de la sección se reserva para entrar en ella.
    if (visit && (this.newPage || !this.flight?.circle)) this.visit++;
    this.newPage = false;
    this.resized = false;
    this.target = perch.node;
    let point = perch.point;
    let opacity = 1;
    if (this.flight) {
      const current = flightFrame(this.flight, now);
      this.paintedAt = now;
      point = current;
      opacity = current.opacity;
      if (!this.art?.body?.isConnected) this.art = flightArt(visual);
      this.art.paint(current);
      if (current.done) this.flight = null;
      else this.schedule();
    }
    this.point = point;
    // posada, la figura vive dentro de su hueco y recibe el mismo scroll y transform.
    // en vuelo sale de todo contenedor recortado sin desmontar el SVG ni sus animaciones.
    const parent = this.flight ? document.body : perch.node;
    if (carrier.parentNode !== parent) parent.append(carrier);
    if (this.flight) this.floatAt(visual, point);
    else {
      this.art?.release();
      this.art = null;
      visual.setAttribute('data-docked', '');
      visual.style.transform = `scale(${perch.node.clientWidth / 100})`;
    }
    visual.style.opacity = String(opacity);
    visual.style.visibility = 'visible';
    this.notify(Boolean(this.flight), perch.node.dataset.butterflyPerch ?? null);
  };

  private resize = (): void => { this.resized = true; this.schedule(); };

  private visibility = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.flight = null;
      this.nativeMoved = true;
    } else this.update();
  };

  attach(visual: HTMLElement, carrier: HTMLElement): () => void {
    this.visual = visual;
    this.carrier = carrier;
    carrier.style.display = 'contents';
    document.body.append(carrier);
    this.observer = new ResizeObserver(this.schedule);
    this.intersections = new IntersectionObserver(this.schedule, { threshold: [0, 1] });
    for (const node of this.nodes.keys()) {
      this.observer.observe(node);
      this.intersections.observe(node);
    }
    const shifts = new PerformanceObserver(this.schedule);
    shifts.observe({ type: 'layout-shift' });
    window.addEventListener('resize', this.resize);
    document.addEventListener('scroll', this.schedule, true);
    document.addEventListener('animationend', this.schedule);
    document.addEventListener('toggle', this.schedule, true);
    document.addEventListener('visibilitychange', this.visibility);
    this.update();
    return () => {
      this.visual = null;
      this.art?.release();
      this.art = null;
      this.carrier = null;
      carrier.remove();
      this.observer?.disconnect();
      this.intersections?.disconnect();
      shifts.disconnect();
      window.removeEventListener('resize', this.resize);
      document.removeEventListener('scroll', this.schedule, true);
      document.removeEventListener('animationend', this.schedule);
      document.removeEventListener('toggle', this.schedule, true);
      document.removeEventListener('visibilitychange', this.visibility);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    };
  }
}
