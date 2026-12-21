// input.js — keyboard and mouse, folded into one stick. Arrows or WASD-ish
// keys fly her; holding the mouse off-centre leans the stick the same way,
// so either hand can be the pilot. Discrete presses queue as events.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.events = [];
    this.mouseX = 0.5; this.mouseY = 0.5;
    this.mouseHeld = false;
    this.mouseSteer = false;
    this.clicks = [];

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.events.push(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX / window.innerWidth;
      this.mouseY = e.clientY / window.innerHeight;
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseHeld = true;
      this.clicks.push({ x: e.clientX, y: e.clientY });
    });
    window.addEventListener('mouseup', () => { this.mouseHeld = false; });
  }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }
  takeEvents() { const e = this.events; this.events = []; return e; }
  takeClicks() { const c = this.clicks; this.clicks = []; return c; }

  // The stick: pitch +1 is nose up, roll +1 banks right.
  stick() {
    let pitch = 0, roll = 0;
    if (this.down('ArrowUp')) pitch += 1;
    if (this.down('ArrowDown')) pitch -= 1;
    if (this.down('ArrowLeft', 'KeyA')) roll -= 1;
    if (this.down('ArrowRight', 'KeyD')) roll += 1;
    if (this.mouseHeld) {
      // mouse as stick: offset from centre, with a dead zone
      const mx = (this.mouseX - 0.5) * 2.4;
      const my = (0.5 - this.mouseY) * 2.4;
      if (Math.abs(mx) > 0.12) roll += Math.max(-1, Math.min(1, mx));
      if (Math.abs(my) > 0.12) pitch += Math.max(-1, Math.min(1, my));
    }
    const clamp1 = (v) => Math.max(-1, Math.min(1, v));
    return { pitch: clamp1(pitch), roll: clamp1(roll) };
  }

  controls() {
    const stick = this.stick();
    let throttleDelta = 0;
    if (this.down('KeyW', 'ShiftLeft', 'ShiftRight')) throttleDelta += 1;
    if (this.down('KeyS', 'ControlLeft', 'ControlRight')) throttleDelta -= 1;
    return {
      pitch: stick.pitch,
      roll: stick.roll,
      throttleDelta,
      brake: this.down('Space'),
    };
  }
}
