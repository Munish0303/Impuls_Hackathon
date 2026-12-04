import {englishCopy} from './site-copy.js';

const preferenceKey = 'hamm-loop-language';
const changes = new EventTarget();
export let language = 'de';
try {
  if (localStorage.getItem(preferenceKey) === 'en') language = 'en';
} catch {
  // The switch still works on this page if storage is unavailable.
}

export function t(english, german) {
  return language === 'de' ? german : english;
}

export function onLanguageChange(render) {
  changes.addEventListener('change', render);
}

const numberFormats = new Map();
export function formatNumber(value, digits = 0, useGrouping = true) {
  const key = [language, digits, useGrouping].join();
  if (!numberFormats.has(key)) {
    numberFormats.set(key, new Intl.NumberFormat(t('en-GB', 'de-DE'), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping,
    }));
  }
  return numberFormats.get(key).format(value);
}

export function formatEuro(value, digits = 0, useGrouping = true) {
  const amount = formatNumber(value, digits, useGrouping);
  return t('€' + amount, amount + '\u00a0€');
}

const staticCopy = [];
const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  const original = node.data;
  const german = original.trim();
  if (!Object.hasOwn(englishCopy, german)) continue;
  staticCopy.push(() => {
    node.data = t(original.replace(german, () => englishCopy[german]), original);
  });
}
for (const element of document.querySelectorAll('[aria-label], [placeholder], [title], [alt], meta[name="description"]')) {
  for (const attribute of ['aria-label', 'placeholder', 'title', 'alt', 'content']) {
    const german = element.getAttribute(attribute);
    if (!Object.hasOwn(englishCopy, german)) continue;
    staticCopy.push(() => element.setAttribute(attribute, t(englishCopy[german], german)));
  }
}

const buttons = document.querySelectorAll('[data-language]');
function renderLanguage() {
  document.documentElement.lang = language;
  staticCopy.forEach(render => render());
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (language === button.dataset.language) return;
    language = button.dataset.language;
    try {
      localStorage.setItem(preferenceKey, language);
    } catch {
      // The active page still switches.
    }
    renderLanguage();
    changes.dispatchEvent(new Event('change'));
  });
}
renderLanguage();
