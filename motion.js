'use strict';

function createMotion(state) {
  const $ = (id) => document.getElementById(id);
  const controls = [$('duration'), $('demo-duration')];
  const reveals = [...document.querySelectorAll('.reveal span')];
  const answer = $('faq-answer');
  const strip = $('slides');
  const scenes = [...document.querySelectorAll('[data-demo]')];
  let frame = 0,
    elapsed = 0,
    reversed = false,
    idle = true,
    faqOpen = false;
  const descriptions = [
    'Mountain peak',
    'Alpine lake',
    'Sunlit forest',
    'Woodland',
    'Mountain valley',
    'Morning light',
  ];
  for (const [i, alt] of descriptions.entries()) {
    const img = document.createElement('img');
    img.src = 'assets/landscape-' + (i + 1) + '.webp';
    img.alt = alt;
    img.width = 440;
    img.height = 360;
    img.draggable = false;
    strip.append(img);
  }
  function draw() {
    const progress = Curve.evaluate(state.segments, elapsed);
    $('traveler').style.setProperty('--progress', progress);
    const head = $('playhead');
    head.setAttribute('cx', 200 * elapsed);
    head.setAttribute('cy', 200 - 200 * progress);
    head.toggleAttribute('hidden', idle || elapsed === 0 || elapsed === 1);
    const amount = reversed ? 1 - progress : progress;
    if (state.demo === 'text') {
      reveals.forEach((line, i) => {
        const local = Curve.clamp((elapsed - i * 0.055) / (1 - 0.165), 0, 1);
        const p = idle ? 1 : Curve.evaluate(state.segments, local);
        line.style.transform = 'translateY(' + (1 - p) * 112 + '%)';
      });
    } else if (state.demo === 'button') {
      document.querySelector('.flip-strip').style.transform = 'translateY(' + -50 * amount + '%)';
    } else if (state.demo === 'modal') {
      const modal = document.querySelector('.demo-modal');
      const p = idle ? 1 : amount;
      modal.style.transform = 'translateY(' + (1 - p) * 74 + 'px)';
      modal.style.opacity = Curve.clamp(p, 0, 1);
    } else if (state.demo === 'slider') {
      const distance = Math.max(0, strip.scrollWidth - strip.clientWidth);
      strip.style.transform = 'translateX(' + -distance * amount + 'px)';
    } else {
      answer.style.height = Math.max(0, amount * answer.firstElementChild.offsetHeight) + 'px';
      answer.style.opacity = Curve.clamp(amount, 0, 1);
      $('faq-toggle').lastElementChild.style.transform = 'rotate(' + amount * 45 + 'deg)';
      $('faq-toggle').setAttribute('aria-expanded', String(faqOpen));
    }
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function play(reverse = false) {
    stop();
    idle = false;
    reversed = reverse;
    if (state.demo === 'faq') faqOpen = !reverse;
    elapsed = 0;
    draw();
    const start = performance.now(),
      length = state.duration * 1000;
    function tick(now) {
      elapsed = Curve.clamp((now - start) / length, 0, 1);
      draw();
      frame = elapsed < 1 ? requestAnimationFrame(tick) : 0;
    }
    frame = requestAnimationFrame(tick);
  }
  function rest() {
    stop();
    elapsed = 0;
    idle = true;
    reversed = false;
    faqOpen = false;
    draw();
  }
  function scrub(x) {
    stop();
    idle = false;
    reversed = false;
    elapsed = x;
    if (state.demo === 'faq') faqOpen = x > 0;
    draw();
  }
  for (const field of controls) {
    field.addEventListener('input', () => {
      const raw = field.value.trim(),
        value = Number(raw);
      if (!Curve.numeric.test(raw) || !Number.isFinite(value * 1000) || value <= 0) return;
      state.duration = value;
      controls.find((other) => other !== field).value = raw;
      if (frame) play(reversed);
    });
    function commit() {
      for (const item of controls) item.value = String(state.duration);
    }
    field.addEventListener('focusout', commit);
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
    });
  }
  $('play').addEventListener('click', () => play());
  $('demo-play').addEventListener('click', () => play());
  $('demos').addEventListener('change', () => {
    state.demo = $('demos').value;
    for (const scene of scenes) scene.hidden = scene.dataset.demo !== state.demo;
    play();
  });
  $('flip-button').addEventListener('pointerenter', () => play());
  $('flip-button').addEventListener('pointerleave', () => play(true));
  $('flip-button').addEventListener('click', () => play());
  $('close-modal-demo').addEventListener('click', () => play(true));
  $('faq-toggle').addEventListener('click', () => play(faqOpen));
  new ResizeObserver(draw).observe($('stage'));
  return { play, rest, scrub, draw };
}
