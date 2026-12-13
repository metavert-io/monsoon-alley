// The controls: rain, wind, the drains by the puddle, and the storm gust that brings the sign down.
export function createUI(o) {
  const panel = document.getElementById('panel');
  const slider = (label, min, max, value, unit, on) => {
    const l = document.createElement('label');
    l.innerHTML = `<div class="row"><span>${label}</span><span class="v">${value} ${unit}</span></div><input type="range" min="${min}" max="${max}" value="${value}">`;
    const input = l.querySelector('input'), v = l.querySelector('.v');
    input.addEventListener('input', () => { v.textContent = `${input.value} ${unit}`; on(+input.value); });
    panel.appendChild(l); return input;
  };
  const button = (text, on) => { const b = document.createElement('button'); b.textContent = text; b.addEventListener('click', () => on(b)); panel.appendChild(b); return b; };
  slider('Rain', 0, 150, o.rain, 'mm/h', o.onRain);
  slider('Wind', 0, 12, o.wind, 'm/s', o.onWind);
  button('Block the drains by the puddle', b => { const on = !b.classList.toggle('off'); b.textContent = on ? 'Block the drains by the puddle' : 'Open the drains'; o.onBlock(!on); });
  button('Storm gust: bring the sign down', b => { b.disabled = true; b.textContent = 'The sign is coming down...'; o.onDrop(() => { b.textContent = 'Down (reload to hang it again)'; }); });
  button('Bring the tarp down', b => { b.disabled = true; o.onTarp(); b.textContent = 'Down (reload to put it back)'; });
  button('Lightning', () => o.onLightning());
  button('Play the storm again', () => o.onPlay());
  button('Sound off', b => { const off = b.textContent === 'Sound off'; b.textContent = off ? 'Sound on' : 'Sound off'; o.onMute(off); });
  // so the storm can move the sliders when it changes the rain and wind
  return { setRain: v => { const i = panel.querySelectorAll('input')[0]; i.value = v; i.dispatchEvent(new Event('input')); }, setWind: v => { const i = panel.querySelectorAll('input')[1]; i.value = v; i.dispatchEvent(new Event('input')); } };
}
