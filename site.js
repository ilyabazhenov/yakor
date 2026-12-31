// Примеры на главной и «Отправить себе на Mac». Без скрипта страница читается целиком.
for (const demo of document.querySelectorAll('[data-demo]'))
  demo.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b);
    if (b.dataset.set) Object.assign(demo.dataset, { on: b.dataset.set, touched: '' });
    else
      for (const o of demo.querySelectorAll('[data-out]'))
        o.classList.toggle('is-off', o.dataset.out !== b.dataset.run);
  });
for (const b of document.querySelectorAll('[data-share]'))
  b.addEventListener('click', async () => {
    const url = location.href.split('#')[0];
    try {
      if (navigator.share) return await navigator.share({ title: document.title, url });
      await navigator.clipboard.writeText(url);
      b.lastElementChild.textContent = b.dataset.done;
    } catch {
      // Человек закрыл окно «Поделиться»: это не ошибка.
    }
  });
// Список языков закрывается щелчком мимо и клавишей Esc, как обычное меню.
const menu = document.querySelector('[data-menu]');
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target)) menu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  menu.firstElementChild.focus();
});
