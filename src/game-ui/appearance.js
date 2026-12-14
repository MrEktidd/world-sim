// Browser preferences are independent of campaign saves. Native inputs sanitize
// ranges and supply the defaults for both initial setup and reset.
const key = 'world-sim.appearance.v1';
const form = document.querySelector('.appearance');
const inputs = [...form.querySelectorAll('input')];
const [transparency, blur, highlight] = inputs;
const theme = document.documentElement.style;

function apply() {
 const amount = transparency.valueAsNumber;
 theme.setProperty('--panel-alpha', 1 - amount / 100);
 theme.setProperty('--bar-alpha', 1 - amount / 300);
 theme.setProperty('--frost', amount && blur.valueAsNumber ? 'blur(' + blur.value + 'px)' : 'none');
 theme.setProperty('--highlight', highlight.value);
 transparency.labels[0].querySelector('output').value = amount + '%';
 blur.labels[0].querySelector('output').value = blur.value + ' px';
}

function save() {
 apply();
 try {
  localStorage.setItem(key, JSON.stringify(Object.fromEntries(inputs.map(input => [input.id, input.value]))));
 } catch { /* Keep live controls usable with storage disabled. */ }
}

try {
 const saved = JSON.parse(localStorage.getItem(key));
 for (const input of inputs) {
  const value = saved?.[input.id];
  if (typeof value !== 'string') continue;
  if (input.type === 'color' ? /^#[a-f0-9]{6}$/i.test(value) : /^\d+$/.test(value)) input.value = value;
 }
} catch { /* Invalid or unavailable preferences use the markup defaults. */ }
apply();
form.addEventListener('input', save);
form.querySelector('button').addEventListener('click', () => {
 for (const input of inputs) input.value = input.defaultValue;
 save();
});
