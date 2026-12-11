# Afandi — этапы 0–1: фундамент и движок контента. План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Опубликованный на Vercel SPA-сайт Afandi, где ученик проходит онбординг, выбирает предмет и тему, читает теорию с формулами, решает ДЗ и олимпиадный сборник с автопроверкой и получает танга/bilim в хурджун; каталог показывает все 14 предметов, 4 предмета ядра имеют по одной полной теме.

**Architecture:** Vite-проект на ванильных ES-модулях: history-роутер с ленивыми экранами, один реактивный стор с персистенцией в `localStorage` (`afandi.v1`), чистые функции экономики и прогресса (под vitest), контент в JSON с валидатором, UI-компоненты как фабрики DOM-элементов. Без Three.js и GSAP на этих этапах — они приходят с этапами 3–5.

**Tech Stack:** Node ≥ 18 (на машине 24.11), Vite, Vitest + jsdom, Lenis, KaTeX, Vercel CLI (установлен, вход выполнен).

**Spec:** `docs/superpowers/specs/2026-11-02-afandi-lms-design.md` (разделы 3, 4, 5.1–5.3, 8.2–8.3, 8.6, 9, 10, 11, этапы 0–1 из 12).

**Следующие планы:** этап 2 (экономика в UI: магазин, серии, уровни, радар, профиль, загадка дня, демо-рейтинг, пробная олимпиада), этап 3 (ишак и гараж), этап 4 (раннер), этап 5 (главная, переходы, контент остальных тем), этап 6 (QA и релиз).

## Global Constraints

- Язык кода и идентификаторов — английский; тексты интерфейса только через i18n, ключи в `src/i18n/ru.json` и `src/i18n/uz.json`; `ru` обязателен, `uz` — предупреждение валидатора при отсутствии.
- Без UI-фреймворков: ванильные ES-модули, компоненты — функции `create*()` → `HTMLElement`.
- Цвета только токенами в `:root`: `--clay #C2573A`, `--saffron #F2B134`, `--lapis #1F4FA3`, `--turquoise #2BA3A0`, `--bone #F4EFE6`, `--ink #1E1B18`; тёмная тема `--night #0E1420`, текст `#EDE7DA` — через `@media (prefers-color-scheme: dark)` с `:root:not([data-theme="light"])` и через `:root[data-theme="dark"]`.
- Шрифты: Tektur (дисплей), Onest (текст), JetBrains Mono (моно) с Google Fonts, `display=swap`; формулы — KaTeX с `output: 'htmlAndMathml'`.
- Ключ хранилища `afandi.v1`, поле `version: 1`; запись с троттлингом 500 мс и при `visibilitychange`.
- Идентификаторы контента — точечные слаги: `mat.alg.lin-eq`, задачи `mat.alg.lin-eq.hw.3`; префиксы предметов: mat, fiz, kim, bio, inf, ona, adb, rus, eng, uzt, jht, geo, huq, ast.
- Названия сущностей в интерфейсе: Tanga, Bilim, Yoʻl, Fanlar, Oʻyin, Garaj, Bozor, Men, Xurjun (узбекские формы в обоих языках).
- Контраст AA, видимый фокус, клавиатурный путь у каждого действия, `prefers-reduced-motion` отключает анимации, масштабирование страницы не блокируется (`user-scalable` не трогать).
- Первый экран ≤ 1,2 МБ передачи (gzip-колонка `vite build`).
- Коммит после каждой задачи; сообщения на английском в стиле `feat:`, `test:`, `content:`, `chore:`; подпись `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. Числовой ответ в формах `7,5`, ` 7.5 `, `+7`, `7,50` — все должны приниматься как 7.5; `7 см` — не число, результат «неверно», без исключения. → тест в Задаче 12.
2. Короткий ответ с узбекскими апострофами (`oʻ`, `o'`, `o’`, `` o` ``) и кириллической `ё`/`е`, в любом регистре и с двойными пробелами — должен совпадать с эталоном. → тест в Задаче 12.
3. `localStorage` выбрасывает исключение (приватный режим, квота) — приложение работает в памяти, `loadState` возвращает начальное состояние, `saveState` не падает. → тест в Задаче 4.
4. В хранилище мусор, не-JSON или состояние с `version: 99` — `loadState` возвращает начальное состояние, не бросает. → тест в Задаче 4.
5. Двойной клик «Проверить» на уже решённой задаче или повторный вызов награды — ровно одно событие и одно начисление. → тест в Задаче 13.

---

## Структура файлов

```
index.html                         оболочка SPA, шрифты, корневой <main id="app">
vite.config.js                     vitest environment jsdom
vercel.json                        rewrites → /index.html
package.json                       dev / build / preview / test / content:check / deploy
public/favicon.svg
src/main.js                        сборка приложения: стор, персист, i18n, роутер, Lenis, оболочка
src/styles/tokens.css              цвета, шрифты, радиусы, тени, тёмная тема
src/styles/base.css                сброс, типографика, фокус, reduced-motion
src/styles/components.css          компас, хурджун, веер, дорога, карточки, плеер задач
src/ui/dom.js                      h(), on(), clear()
src/ui/settings-corner.js          тема + язык (верхний левый угол)
src/ui/compass-nav.js              радиальная навигация (правый нижний угол)
src/ui/xurjun-hud.js               баланс tanga/bilim (правый верхний угол)
src/ui/toast.js                    всплывающие уведомления
src/ui/math.js                     KaTeX: блочные формулы и $…$ в тексте
src/ui/answer-fan.js               варианты ответов веером
src/ui/progress-road.js            вертикальная дорога с маркером-ишаком
src/ui/task-player.js              одна задача: ввод по типу, подсказка, проверка, разбор, далее
src/i18n/i18n.js  ru.json  uz.json
src/store/store.js                 createStore
src/store/initial.js               initialState()
src/store/persist.js               load/save/migrate/export/import/attachPersistence
src/store/progress.js              запись попыток, статусы темы, селекторы
src/economy/rules.js               константы наград (спека 5.1–5.2)
src/economy/earn.js                события и начисления (идемпотентно)
src/content/schema.js              валидатор тем, индексов, каталога
src/content/load.js                ленивые импорты JSON через import.meta.glob
src/content/check.js               проверка ответов 5 типов
src/router.js                      matchRoute, createRouter, guard
src/views/home.js  start.js  subjects.js  subject.js  topic.js  theory.js  homework.js  olympiad.js  not-found.js
scripts/content-check.mjs          CLI валидатора
content/subjects.json              14 предметов + этапы олимпиады
content/subjects/<subject>/index.json   темы предмета
content/subjects/<subject>/<topic>.json тема целиком
tests/**                           зеркалит src/
```

---

### Task 1: Каркас проекта и DOM-хелпер

**Files:**
- Create: `package.json`, `vite.config.js`, `index.html`, `vercel.json`, `public/favicon.svg`, `src/main.js`, `src/styles/tokens.css`, `src/styles/base.css`, `src/styles/components.css`, `src/ui/dom.js`
- Test: `tests/ui/dom.test.js`

**Interfaces:**
- Produces: `h(tag: string, props?: Record<string, any> | null, ...children: (Node|string|null|false|Array)[]): HTMLElement` — `props.class` → className, `props.dataset` → data-атрибуты, ключи `on*` → слушатели, `props.aria` → объект aria-атрибутов, остальное через `setAttribute`; `clear(el): void`; `on(el, event, handler): () => void` (возвращает отписку).

- [ ] **Step 1: Инициализировать проект и зависимости**

```bash
npm init -y && npm pkg set type=module scripts.dev=vite scripts.build=vite\ build scripts.preview=vite\ preview scripts.test=vitest\ run scripts.test:watch=vitest "scripts.content:check=node scripts/content-check.mjs" "scripts.deploy=vercel deploy --prod --yes" engines.node=">=18"
npm i lenis katex && npm i -D vite vitest jsdom
```

- [ ] **Step 2: Написать падающий тест**

```js
// tests/ui/dom.test.js
import { h, clear } from '../../src/ui/dom.js';
test('h builds element with class, dataset, aria and listener', () => {
  let hits = 0;
  const el = h('button', { class: 'x', dataset: { id: 'a' }, aria: { label: 'Go' }, onclick: () => hits++ }, 'Hi', null, ['!', h('b', null, '1')]);
  el.click();
  expect(el.tagName).toBe('BUTTON'); expect(el.className).toBe('x'); expect(el.dataset.id).toBe('a');
  expect(el.getAttribute('aria-label')).toBe('Go'); expect(el.textContent).toBe('Hi!1'); expect(hits).toBe(1);
});
test('clear removes all children', () => { const el = h('div', null, 'a', 'b'); clear(el); expect(el.childNodes.length).toBe(0); });
```

- [ ] **Step 3: Запустить — убедиться, что падает** — `npx vitest run tests/ui/dom.test.js` → FAIL (module not found).

- [ ] **Step 4: Создать `vite.config.js` (`test: { environment: 'jsdom' }`), `src/ui/dom.js` с `h`, `clear`, `on`**

- [ ] **Step 5: Создать `index.html`** — `<html lang="ru">`, meta viewport без `user-scalable`, `<title>Afandi</title>`, preconnect + link на Google Fonts `Tektur:wght@400..900`, `Onest:wght@400..800`, `JetBrains+Mono:wght@400;600`, `<main id="app"></main>`, `<script type="module" src="/src/main.js">`.

- [ ] **Step 6: Создать стили** — `tokens.css` с палитрой из Global Constraints и семействами `--font-display`, `--font-text`, `--font-mono`, радиусами `--r-1: 6px`, `--r-2: 14px`; `base.css` — сброс, `body { background: var(--bg); color: var(--ink) }`, `:focus-visible { outline: 3px solid var(--saffron); outline-offset: 2px }`, `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important } }`; `components.css` пустой с комментарием-планом секций. `src/main.js` импортирует три css и пишет в `#app` заголовок `Afandi`.

- [ ] **Step 7: Создать `vercel.json`** — `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`; `public/favicon.svg` — силуэт головы ишака с длинными ушами в цвете `--clay`.

- [ ] **Step 8: Проверить** — `npx vitest run` → 2 passed; `npm run build` → `dist/index.html` создан; `npm run dev` открывается, видно «Afandi» шрифтом Tektur.

- [ ] **Step 9: Commit** — `chore: scaffold vite project, tokens and dom helper`

---

### Task 2: i18n

**Files:**
- Create: `src/i18n/i18n.js`, `src/i18n/ru.json`, `src/i18n/uz.json`
- Test: `tests/i18n/i18n.test.js`

**Interfaces:**
- Produces: `createI18n(dicts: {ru: object, uz: object}, lang: 'ru'|'uz'): I18n`; `I18n = { lang, setLang(l), onChange(fn): () => void, t(key: string, params?: Record<string, string|number>): string, tx(obj: {ru?: string, uz?: string}): string, txMissing(obj): boolean, plural(n: number, forms: {ru: [string,string,string], uz: [string]}): string, fmt(n: number): string }`. `t` подставляет `{name}`; неизвестный ключ возвращает сам ключ. `tx` возвращает `obj[lang]`, иначе `obj.ru`; `txMissing` — true, когда `lang==='uz'` и `uz` пуст. `fmt(1240) === '1 240'`.

- [ ] **Step 1: Написать падающие тесты**

```js
import { createI18n } from '../../src/i18n/i18n.js';
const d = { ru: { hi: 'Привет, {name}', 'nav.yol': 'Yoʻl' }, uz: { hi: 'Salom, {name}' } };
test('t with params and fallback to key', () => { const i = createI18n(d, 'uz'); expect(i.t('hi', { name: 'Ali' })).toBe('Salom, Ali'); expect(i.t('nope')).toBe('nope'); });
test('t falls back to ru when uz key missing', () => { expect(createI18n(d, 'uz').t('nav.yol')).toBe('Yoʻl'); });
test('tx and txMissing', () => { const i = createI18n(d, 'uz'); expect(i.tx({ ru: 'а' })).toBe('а'); expect(i.txMissing({ ru: 'а' })).toBe(true); expect(i.txMissing({ ru: 'а', uz: 'b' })).toBe(false); });
test('plural ru and uz', () => { const f = { ru: ['класс', 'класса', 'классов'], uz: ['sinf'] }; const ru = createI18n(d, 'ru'); expect([1, 2, 5, 11, 21, 22].map(n => ru.plural(n, f))).toEqual(['класс', 'класса', 'классов', 'классов', 'класс', 'класса']); expect(createI18n(d, 'uz').plural(5, f)).toBe('sinf'); });
test('fmt uses narrow no-break space', () => { expect(createI18n(d, 'ru').fmt(1240)).toBe('1 240'); expect(createI18n(d, 'ru').fmt(999)).toBe('999'); });
test('setLang notifies', () => { const i = createI18n(d, 'ru'); let got; i.onChange(l => got = l); i.setLang('uz'); expect(got).toBe('uz'); expect(i.lang).toBe('uz'); });
```

- [ ] **Step 2: Запустить — FAIL.**

- [ ] **Step 3: Реализовать `src/i18n/i18n.js`.** Плюрализация ru: `n%10===1 && n%100!==11` → [0]; `2..4 && !(12..14)` → [1]; иначе [2].

- [ ] **Step 4: Заполнить `ru.json` и `uz.json` ключами этого плана:** `nav.yol/fanlar/oyin/garaj/bozor/men`, `nav.open`, `nav.close`, `hud.tanga`, `hud.bilim`, `theme.auto/light/dark`, `lang.ru/uz`, `home.title`, `home.lead`, `home.cta`, `start.title`, `start.name`, `start.namePlaceholder`, `start.grade`, `start.lang`, `start.go`, `subjects.title`, `subjects.soon`, `subjects.progress`, `subject.grade` (с плюралом в `subject.gradeForms`), `subject.map.title`, `subject.map.lead`, `stage.maktab/tuman/viloyat/respublika`, `topic.tabs.theory/homework/olympiad/game`, `topic.game.locked`, `topic.game.unlocked`, `theory.check.title`, `theory.check.done`, `theory.next`, `task.check`, `task.hint`, `task.next`, `task.correct`, `task.wrong`, `task.explain`, `task.yourAnswer`, `task.numericPlaceholder`, `task.orderUp`, `task.orderDown`, `homework.title`, `homework.done`, `olympiad.title`, `olympiad.setDone`, `olympiad.perfect`, `toast.reward`, `translation.missing`, `storage.unavailable`, `notFound.title`, `notFound.back`. Узбекский — полный.

- [ ] **Step 5: Запустить — PASS. Commit** — `feat: i18n with plural, tx fallback and number format`

---

### Task 3: Стор и начальное состояние

**Files:**
- Create: `src/store/store.js`, `src/store/initial.js`
- Test: `tests/store/store.test.js`

**Interfaces:**
- Produces: `createStore(initial: object): Store`; `Store = { getState(): object, setState(next: object | ((state) => object)): void, subscribe(fn: (state, prev) => void): () => void }` — `setState` с объектом делает поверхностное слияние; с функцией — заменяет состояние её результатом; подписчики вызываются только если ссылка на состояние изменилась.
- `initialState(): State` — ровно:
  ```js
  { version: 1, profile: null, wallet: { tanga: 0, bilim: 0 }, events: [], progress: {},
    inventory: { skins: ['oddiy'], accessories: [], equipped: { skin: 'oddiy', back: null, head: null }, freezes: 0 },
    streak: { days: 0, lastDay: null, best: 0 }, daily: { date: null, gameTanga: 0, riddleDone: false },
    settings: { theme: 'auto', sound: false, lang: 'ru' } }
  ```
  Отклонение от спеки 10.2: `lang` лежит в `settings`, а не в `profile`, чтобы переключатель языка работал до онбординга; `profile = { donkeyName: string, grade: 5..11, createdAt: number }`.

- [ ] **Step 1: Написать падающие тесты** — `setState` с объектом сливает (`wallet` заменяется целиком, `profile` остаётся); с функцией заменяет; подписчик получает `(state, prev)`; отписка работает; `setState(s => s)` не вызывает подписчиков; `initialState()` deep-equals объекту выше и каждый вызов — новый объект.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: reactive store and initial state`

---

### Task 4: Персистенция

**Files:**
- Create: `src/store/persist.js`
- Test: `tests/store/persist.test.js`

**Interfaces:**
- Consumes: `createStore`, `initialState` (Task 3).
- Produces: `STORAGE_KEY = 'afandi.v1'`; `SCHEMA_VERSION = 1`; `loadState(storage = globalThis.localStorage): State`; `saveState(state, storage): boolean` (false при исключении); `migrate(raw: unknown): State | null` (null, если не объект, нет `version`, или `version > SCHEMA_VERSION`; при `version < SCHEMA_VERSION` — цепочка миграций, пока пустая; поля, отсутствующие в raw, берутся из `initialState()`); `attachPersistence(store, storage, { throttleMs = 500, win = globalThis } = {}): () => void` — сохраняет не чаще раза в `throttleMs`, сразу при `visibilitychange` → hidden, возвращает отписку; `exportState(state): string`; `importState(json: string): State | null`.

- [ ] **Step 1: Написать падающие тесты** (с `fakeStorage()` на Map и `vi.useFakeTimers()`):
  - `loadState` на пустом хранилище → `initialState()`.
  - round-trip `saveState` → `loadState` сохраняет `wallet.tanga = 15`.
  - **Review Focus 4:** хранилище с `'{not json'` → `initialState()`; с `{"version":99}` → `initialState()`; с `{"version":1,"wallet":{"tanga":5}}` → `tanga 5`, остальные поля из `initialState()`.
  - **Review Focus 3:** хранилище, у которого `getItem`/`setItem` бросают → `loadState` возвращает `initialState()`, `saveState` возвращает `false` и не бросает.
  - `attachPersistence`: два `setState` подряд → одна запись после `advanceTimersByTime(500)`; `visibilitychange` при `document.hidden === true` → запись немедленно; после отписки записи нет.
  - `importState(exportState(s))` deep-equals `s`; `importState('{"version":99}')` → null.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: localStorage persistence with migrations and throttling`

---

### Task 5: Роутер

**Files:**
- Create: `src/router.js`, `src/views/not-found.js`
- Test: `tests/router.test.js`

**Interfaces:**
- Produces: `matchRoute(routes: Route[], pathname: string): { route: Route, params: Record<string,string> } | null`; `Route = { path: string, load: () => Promise<{ render: (ctx) => HTMLElement | Promise<HTMLElement>, unmount?: () => void }> }`; `createRouter({ routes, outlet: HTMLElement, ctx: object, guard?: (pathname, ctx) => string | null, notFound: Route['load'], win = window }): Router`; `Router = { start(): Promise<void>, navigate(path: string, { replace = false } = {}): Promise<void>, current: { path, params, query } }`.
- Экран получает `ctx = { ...ctx, params, query: URLSearchParams, navigate }`; перед рендером нового экрана вызывается `unmount` предыдущего; `outlet` очищается; после рендера фокус ставится на первый `h1` (`tabindex="-1"`), `window.scrollTo(0,0)`. Клики по `<a href="/...">` внутри `document` перехватываются (без модификаторов, тот же origin). `guard` возвращает путь редиректа или `null`.

- [ ] **Step 1: Написать падающие тесты**
  - `matchRoute`: `/s/:subject/:topic/theory` матчит `/s/matematika/mat.alg.lin-eq/theory` с params `{subject:'matematika', topic:'mat.alg.lin-eq'}`; `/` не матчит `/x`; порядок — первый подходящий; хвостовой слэш игнорируется.
  - `createRouter` в jsdom: `navigate('/a')` рендерит экран A в outlet и `history.length` растёт; `navigate('/missing')` рендерит `notFound`; guard `p => p === '/secret' ? '/start?next=%2Fsecret' : null` → при `navigate('/secret')` outlet содержит экран `/start` и `current.query.get('next') === '/secret'`; `unmount` предыдущего экрана вызван; `popstate` ре-рендерит.

- [ ] **Step 2: FAIL → Step 3: реализовать `src/router.js`; `not-found.js` рендерит `h1 = t('notFound.title')` и ссылку `/` с `t('notFound.back')` → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: history router with lazy views and guard`

---

### Task 6: Оболочка приложения: сборка, тема и язык

**Files:**
- Create: `src/ui/settings-corner.js`, `src/views/home.js`
- Modify: `src/main.js`, `src/styles/components.css`
- Test: `tests/ui/settings-corner.test.js`

**Interfaces:**
- Consumes: Task 2–5.
- Produces: `createSettingsCorner({ store, i18n, doc = document }): HTMLElement` — две кнопки-переключателя: тема (цикл `auto → light → dark`, пишет `settings.theme` и `doc.documentElement.dataset.theme` = `light|dark`, при `auto` атрибут удаляется) и язык (`ru ⇄ uz`, пишет `settings.lang`, вызывает `i18n.setLang`, ставит `doc.documentElement.lang`). `applyTheme(theme, doc)`.
- `src/main.js` экспортирует `bootstrap({ win = window, storage = localStorage } = {}): Promise<{ store, i18n, router }>` и вызывает её, если `import.meta.env.MODE !== 'test'`. Внутри: проба хранилища (`storage.setItem('afandi.probe','1')` + `removeItem` в `try/catch` → `storageOk: boolean`, попадает в `ctx`), `createStore(loadState(storage))`, `attachPersistence`, `createI18n` с `settings.lang`, `applyTheme`, Lenis (`new Lenis({ autoRaf: true })`, не в reduced-motion), оболочка: `settings-corner`, `<main id="outlet">`, компас и хурджун (добавятся в Task 7–8), роутер с маршрутами из таблицы 4.1 спеки (экраны этого плана: `/`, `/start`, `/subjects`, `/s/:subject`, `/s/:subject/:topic`, `/s/:subject/:topic/theory`, `/s/:subject/:topic/homework`, `/s/:subject/:topic/olympiad`; остальные — `notFound` до своих этапов), guard `requireProfile`: без `profile` любой путь кроме `/` и `/start` → `/start?next=<encodeURIComponent(path)>`.
- `home.js` (заглушка до этапа 5): `h1 = t('home.title')`, `p = t('home.lead')`, ссылка-кнопка `t('home.cta')` → `/subjects`.

- [ ] **Step 1: Написать падающие тесты** — клик по кнопке темы трижды: `dataset.theme` = `light`, затем `dark`, затем отсутствует; `store.getState().settings.theme` соответствует; клик по языку: `settings.lang === 'uz'`, `documentElement.lang === 'uz'`, подпись кнопки сменилась.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Проверить в браузере** — `npm run dev`: тема и язык переключаются и переживают перезагрузку; `/subjects` без профиля ведёт на `/start?next=%2Fsubjects` (экран `/start` пока — `notFound`, это ожидаемо до Task 20).

- [ ] **Step 6: Commit** — `feat: app bootstrap with theme, language and route guard`

---

### Task 7: Компас-навигация

**Files:**
- Create: `src/ui/compass-nav.js`
- Modify: `src/main.js`, `src/styles/components.css`
- Test: `tests/ui/compass-nav.test.js`

**Interfaces:**
- Produces: `createCompassNav({ items: { id, path, labelKey }[], i18n, navigate }): HTMLElement & { setActive(path): void }`. Items фиксированы в `main.js`: `yol → /`, `fanlar → /subjects`, `oyin → /play`, `garaj → /garage`, `bozor → /shop`, `men → /me`. Корень — `<nav aria-label="…">` с кнопкой-триггером (`aria-expanded`) и `<ul role="menu">` из 6 `<button role="menuitem">`, раскрывающихся веером на 150° (CSS-переменная `--i` на элементе, трансформ в css); roving tabindex: `ArrowRight/ArrowDown` — следующий, `ArrowLeft/ArrowUp` — предыдущий, `Home/End`, `Escape` закрывает и возвращает фокус на триггер; `Enter/Space` на пункте вызывает `navigate(path)` и закрывает. Активный пункт — `aria-current="page"`. При ширине ≥ 1024px и `:focus-within` пункты также доступны в раскрытом виде по `Tab`.

- [ ] **Step 1: Написать падающие тесты** — триггер открывает (`aria-expanded="true"`), фокус на первом пункте; `ArrowRight` ×2 → третий пункт `tabindex="0"`, остальные `-1`; `End` → шестой; `Enter` на пункте вызывает `navigate('/shop')` для `bozor` и закрывает; `Escape` закрывает и фокус на триггере; `setActive('/subjects')` ставит `aria-current` на `fanlar`.

- [ ] **Step 2: FAIL → Step 3: реализовать компонент и CSS (правый нижний угол, `position: fixed`, 64px триггер, пункты 48px, веер по `--i`) → Step 4: PASS.**

- [ ] **Step 5: Подключить в `main.js`** (`setActive` на каждом `navigate`), проверить мышью, пальцем (эмуляция mobile) и клавиатурой.

- [ ] **Step 6: Commit** — `feat: radial compass navigation with roving tabindex`

---

### Task 8: Хурджун (HUD баланса)

**Files:**
- Create: `src/ui/xurjun-hud.js`
- Modify: `src/main.js`, `src/styles/components.css`
- Test: `tests/ui/xurjun-hud.test.js`

**Interfaces:**
- Produces: `createXurjunHud({ store, i18n, win = window }): HTMLElement & { destroy(): void }` — `<aside aria-live="polite">` с двумя счётчиками (`data-field="tanga"`, `data-field="bilim"`), текст через `i18n.fmt`; при изменении баланса счётчик «перекручивается» от старого к новому за 600 мс через `requestAnimationFrame` (мгновенно при reduced-motion или если `win.requestAnimationFrame` отсутствует); иконка танга — inline SVG монеты, bilim — SVG звезды. Правый верхний угол, `position: fixed`.

- [ ] **Step 1: Написать падающие тесты** — при `wallet {tanga: 1240, bilim: 300}` текст `1 240` и `300`; после `setState` с `tanga: 1270` и `win` без rAF — текст сразу `1 270`; смена языка перерисовывает подписи; `destroy()` отписывает (дальнейшие `setState` не меняют текст).

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS → подключить в `main.js`.**

- [ ] **Step 5: Commit** — `feat: xurjun balance hud`

---

### Task 9: Деплой каркаса на Vercel

**Files:**
- Modify: `package.json` (скрипт `deploy` уже есть), `.gitignore` (`.vercel/` уже есть)

- [ ] **Step 1: Собрать и проверить бюджет** — `npm run build`; сумма gzip-колонки для `index.html` + css + js ≤ 1 200 kB (ожидается < 60 kB).

- [ ] **Step 2: Связать и задеплоить** — `vercel link --yes --project afandi` (создаёт проект в аккаунте, в который выполнен вход), затем `npm run deploy`. Ожидается URL вида `https://afandi.vercel.app`; если это имя на `vercel.app` занято, Vercel выдаст `afandi-<hash>.vercel.app` — использовать его во всех последующих проверках и записать в README (Task 24).

- [ ] **Step 3: Проверить** — `curl -sI https://afandi.vercel.app/subjects | head -1` → `HTTP/2 200` (rewrite работает); открыть URL в браузере: компас, хурджун, переключатели.

- [ ] **Step 4: Commit** — `chore: vercel project link and deploy script` (в коммит попадает только `package.json`/`vercel.json`, `.vercel/` игнорируется).

**Этап 0 завершён.**

---

### Task 10: Схема контента и валидатор

**Files:**
- Create: `src/content/schema.js`, `scripts/content-check.mjs`
- Modify: `package.json` (`pretest`, `prebuild` → `npm run content:check`)
- Test: `tests/content/schema.test.js`, фикстуры в `tests/content/fixtures/`

**Interfaces:**
- Produces: `validateTopic(topic, { core = false } = {}): { errors: string[], warnings: string[] }`; `validateSubjectIndex(index, topicsById: Record<string, object>): { errors, warnings }`; `validateCatalog(subjects): { errors, warnings }`; `validateContent({ subjects, indexes: Record<subjectId, index>, topics: Record<topicId, topic> }): { errors, warnings }`. Каждое сообщение — `"<id>: <что не так>"`.
- Правила темы (ошибки): есть `id` по шаблону `^[a-z]{3}(\.[a-z0-9-]+){2,}$`; `title.ru`; `grade` 5..11; `stage` ∈ `maktab|tuman|viloyat|respublika`; `theory.blocks` непустой, типы ∈ `p|h2|math|svg|example|note`, у `p/h2/example/note` есть `ru`, у `math` — `latex`, у `svg` — `markup` и `alt.ru`; `theory.check` ровно 3 задачи типа `choice`; `homework` ≥ 5; суммарно по уровням `olympiad` ≥ 10 (≥ 12 при `core`); `runner` ≥ 30 и все `choice`; id задач уникальны внутри темы и начинаются с `<topicId>.`; задача: `type` ∈ 5 типов, `q.ru`, `explain.ru`, по типу: `choice` — `options` 2..5 и `answer` — валидный индекс; `multi` — `answer` непустой массив валидных индексов; `numeric` — `answer` число, `tolerance` ≥ 0 если есть; `short` — `accept` непустой массив строк; `order` — `items` ≥ 3 и `answer` — перестановка индексов. Предупреждения: отсутствие `uz` в любом текстовом поле (`title`, блоки, `q`, `options`, `items`, `hint`, `explain`); отсутствие `hint`.
- Правила индекса: `subject` совпадает с ключом; `topics[]` с `id`, `title.ru`, `grade`, `stage`, `available: boolean`; для `available: true` тема есть в `topicsById`; id уникальны. Каталог: ровно 14 предметов с `id`, `name.ru`, `name.uz`, `prefix` (3 буквы), `color`, `order`; `stages` с 4 ключами и `ru/uz` у `title` и `when`.
- CLI: читает `content/subjects.json`, все `content/subjects/*/index.json` и `*.json`-темы, собирает дерево, печатает предупреждения и ошибки, завершает кодом 1 при ошибках; флаг `--core=matematika,fizika,informatika,ingliz-tili` применяет `core: true` к темам этих предметов.

- [ ] **Step 1: Написать падающие тесты** — фикстура валидной темы (минимальные счётчики) → 0 ошибок; мутации по одной на правило из списка выше → ровно одна ожидаемая ошибка с нужным id в тексте; тема без `uz` → предупреждения, без ошибок; индекс с `available: true` без файла темы → ошибка; каталог из 13 предметов → ошибка.

- [ ] **Step 2: FAIL → Step 3: реализовать `schema.js` и CLI → Step 4: PASS;** `npm run content:check` на пустом `content/` печатает ошибку каталога (файла ещё нет) — ожидаемо до Task 11.

- [ ] **Step 5: Commit** — `feat: content schema validator and cli`

---

### Task 11: Каталог предметов и загрузчик

**Files:**
- Create: `content/subjects.json`, `content/subjects/<14 папок>/index.json`, `src/content/load.js`
- Modify: `src/main.js` — в `ctx` роутера добавить `content: { loadSubjects, loadSubjectIndex, loadTopic }`
- Test: `tests/content/load.test.js`, `tests/content/content.test.js`

**Interfaces:**
- Produces: `loadSubjects(): Promise<{ subjects: Subject[], stages: Stages }>`; `loadSubjectIndex(subjectId): Promise<Index>`; `loadTopic(subjectId, topicId): Promise<Topic>` (reject с `Error('topic not found')`); реализация — `import.meta.glob('../../content/**/*.json')` с ленивыми импортами и кэшем.
- Данные: 14 предметов — `matematika` (mat, Математика/Matematika), `fizika` (fiz, Физика/Fizika), `kimyo` (kim, Химия/Kimyo), `biologiya` (bio, Биология/Biologiya), `informatika` (inf, Информатика/Informatika), `ona-tili` (ona, Родной язык/Ona tili), `adabiyot` (adb, Литература/Adabiyot), `rus-tili` (rus, Русский язык/Rus tili), `ingliz-tili` (eng, Английский язык/Ingliz tili), `ozbekiston-tarixi` (uzt, История Узбекистана/Oʻzbekiston tarixi), `jahon-tarixi` (jht, Всемирная история/Jahon tarixi), `geografiya` (geo, География/Geografiya), `huquq` (huq, Право/Huquq), `astronomiya` (ast, Астрономия/Astronomiya); `color` — hex из палитры или близкий; `stages`: maktab «Школьный этап / Maktab bosqichi — ноябрь (пример)», tuman «Районный / Tuman — декабрь (пример)», viloyat «Областной / Viloyat — январь (пример)», respublika «Республиканский / Respublika — март (пример)».
- Индексы: у каждого предмета 3–5 тем (у ядра 5) с `available: false`, кроме четырёх тем Task 15, 21–23, помеченных `available: true`. Темы берутся из программы 5–11 классов РУз; названия ru + uz.

- [ ] **Step 1: Написать падающие тесты** — `loadSubjects()` → 14 предметов, отсортированных по `order`, `stages` с 4 ключами; `loadSubjectIndex('matematika')` → содержит `mat.alg.lin-eq`; `loadTopic('matematika','nope')` → reject. `content.test.js`: собирает дерево через `load.js` и ждёт `validateContent(...).errors` равным `[]` (пока тем нет — тест проходит на индексах с `available: false`).

- [ ] **Step 2: FAIL → Step 3: создать JSON и `load.js` → Step 4: PASS;** `npm run content:check` → 0 ошибок.

- [ ] **Step 5: Commit** — `content: subject catalog, olympiad stages and topic indexes`

---

### Task 12: Проверка ответов

**Files:**
- Create: `src/content/check.js`
- Test: `tests/content/check.test.js`

**Interfaces:**
- Produces: `checkAnswer(task, answer): { correct: boolean }`; `parseNumber(input: string | number): number | null`; `normalizeShort(s: string): string`. Форматы `answer` по типу: `choice` → number; `multi` → number[]; `numeric` → string | number; `short` → string; `order` → number[].
- `parseNumber`: trim, убрать пробелы и ` ` внутри, `,` → `.`, допустимы ведущие `+`/`-`; иначе `null`. `numeric` верен, если `parsed !== null && Math.abs(parsed - task.answer) <= (task.tolerance ?? 0)`.
- `normalizeShort`: trim, схлопнуть пробелы, нижний регистр, `ё → е`, любые из `ʻ ʼ ' ’ ‘ \``→`'`, убрать точку в конце. Верен, если нормализованный ответ есть среди нормализованных `accept`.

- [ ] **Step 1: Написать падающие тесты**
  - choice/multi/order: верно, неверно, `multi` не зависит от порядка `[2,0]` vs `[0,2]`.
  - **Review Focus 1:** для `answer 7.5`: `'7,5'`, `' 7.5 '`, `'+7.5'`, `'7,50'` → correct; `'7 см'`, `''`, `'abc'` → `{correct:false}` без исключения; `tolerance 0.01` принимает `7.505`.
  - **Review Focus 2:** `accept: ["o'zbek tili", "узбекский язык"]`: `'Oʻzbek  tili'`, `'o’zbek tili.'`, `'УЗБЕКСКИЙ ЯЗЫК'`, `'узбекский язык'` с `ё`-вариантом в другой фикстуре (`'Семён' ≡ 'семен'`) → correct.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: answer checking for five task types`

---

### Task 13: Правила экономики и начисления

**Files:**
- Create: `src/economy/rules.js`, `src/economy/earn.js`
- Test: `tests/economy/earn.test.js`

**Interfaces:**
- Produces `rules.js`:
  ```js
  export const REWARDS = {
    theory: { tanga: 10, bilim: 10 },
    homework: { tanga: 20, bilim: 20, firstTryMul: 1.5, hintMul: 0.5 },
    olympiadTask: { tanga: 10, bilim: 15 },
    olympiadSet: { tanga: 50, bilim: 50, perfectBonusTanga: 100 },
    mock: { tanga: 300, bilim: 150, placeBonus: [50, 30, 10] },
    streak: { 3: 30, 7: 150, 30: 1000 }, riddle: { tanga: 20 },
    game: { perCorrect: 5, maxCombo: 3, dailyCap: 300, perfectBonus: 50 },
  };
  export const LEVEL_THRESHOLDS = [0, 100, 250, 500, 900, 1400, 2000, 2800, 3800, 5000];
  export const PRICES = { rename: 100, streakFreeze: 200 };
  ```
- Produces `earn.js`: `eventId(type, source) = \`${type}:${source}\``; `hasEvent(state, type, source): boolean`; `applyEvent(state, { type, source, tanga, bilim, at }): State` — добавляет событие `{ id, type, source, tanga, bilim, at }` в `events` и прибавляет к `wallet`; если событие с таким `id` уже есть — возвращает то же состояние без изменений; `rewardTheory(state, topicId, at)`; `rewardHomework(state, taskId, { firstTry, hinted }, at)` — множитель `hinted ? 0.5 : firstTry ? 1.5 : 1` к tanga и bilim, округление `Math.round`; `rewardOlympiadTask(state, taskId, at)`; `rewardOlympiadSet(state, topicId, { perfect }, at)` — tanga `50 (+100 при perfect)`, bilim 50. Типы событий: `theory`, `homework`, `olympiad-task`, `olympiad-set`.

- [ ] **Step 1: Написать падающие тесты** — `rewardTheory` даёт `{tanga:10,bilim:10}` и событие `theory:mat.alg.lin-eq`; `rewardHomework` первая попытка → 30/30; с подсказкой (и первая попытка) → 10/10; обычная → 20/20; `rewardOlympiadTask` → 10/15; `rewardOlympiadSet` perfect → 150/50, не perfect → 50/50; **Review Focus 5:** двойной `rewardHomework` с тем же `taskId` → один элемент в `events`, баланс 30; `applyEvent` возвращает ту же ссылку при повторе.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: economy rules and idempotent reward events`

---

### Task 14: Прогресс и попытки

**Files:**
- Create: `src/store/progress.js`
- Test: `tests/store/progress.test.js`

**Interfaces:**
- Produces: `topicProgress(state, topicId): { theory: boolean, check: Record<taskId, TaskProg>, homework: Record<taskId, TaskProg>, olympiad: Record<taskId, TaskProg>, attempts: Attempt[] }` (дефолт при отсутствии); `TaskProg = { done: boolean, attempts: number, firstTry: boolean, hinted: boolean }`; `Attempt = { taskId, section, correct, at }`; `recordAttempt(state, { topicId, section: 'check'|'homework'|'olympiad', taskId, correct, hinted, at }): State` — `attempts + 1`, `done = done || correct`, `firstTry = prevAttempts === 0 && correct`, `hinted = prev.hinted || hinted`, `attempts[]` хранит последние 200; `markTheoryDone(state, topicId): State`; `isGameUnlocked(state, topicId): boolean`; `sectionDone(state, topicId, section, taskIds: string[]): boolean` (у всех `attempts ≥ 1`); `sectionPerfect(state, topicId, section, taskIds): boolean` (у всех `firstTry && !hinted`); `subjectCompletion(state, index): { done: number, total: number }` — `total` = темы с `available: true`, `done` = из них с `theory: true`.

- [ ] **Step 1: Написать падающие тесты** — на пустом состоянии `topicProgress` даёт дефолт; верная первая попытка → `{done:true, attempts:1, firstTry:true, hinted:false}`; неверная затем верная → `firstTry:false, attempts:2`; `hinted` липкий; 201 попытка → длина 200; `sectionDone`/`sectionPerfect` на наборе из 3 id; `subjectCompletion` на индексе с 2 available из 5 и одной пройденной теорией → `{done:1,total:2}`; `isGameUnlocked` после `markTheoryDone`.

- [ ] **Step 2: FAIL → Step 3: реализовать (иммутабельно) → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: progress recording and topic selectors`

---

### Task 15: Первая тема — Matematika «Линейные уравнения»

**Files:**
- Create: `content/subjects/matematika/mat.alg.lin-eq.json`
- Modify: `content/subjects/matematika/index.json` (`available: true` у `mat.alg.lin-eq`)
- Test: `tests/content/content.test.js` (уже есть — должен остаться зелёным)

**Содержание темы:** `title` «Линейные уравнения / Chiziqli tenglamalar», `grade: 7`, `stage: 'maktab'`. Теория (ru + uz полностью, 600–1200 слов): `h2` «Что такое уравнение», `p` с определением и `$ax + b = 0$`, `h2` «Равносильные преобразования», `p`+`math` (перенос слагаемых, деление на коэффициент), `example` решение `$3x - 7 = 11$`, `note` про `$a = 0$` (нет корней / бесконечно много), `svg` — числовая прямая с отмеченным корнем (`alt` ru/uz), `h2` «Уравнения с дробями и скобками», `example`. `check`: 3 `choice` на определение, перенос слагаемых и число корней. `homework`: 6 задач — 3 `numeric` (корни), 1 `choice`, 1 `short` (ответ словами «нет корней»/«ildizi yoʻq»), 1 `order` (порядок шагов решения). `olympiad`: `maktab` 4, `tuman` 3, `viloyat` 3, `respublika` 2 — уравнения с параметром, модулем, текстовые задачи, сводящиеся к линейным; у каждой `explain` с полным решением. `runner`: 30 `choice` по 4 варианта, быстрые (устный счёт корней, равносильность). `hint` у всех задач. Все тексты ru + uz.

- [ ] **Step 1: Написать JSON темы.**
- [ ] **Step 2: Проверить** — `npm run content:check -- --core=matematika,fizika,informatika,ingliz-tili` → 0 ошибок, 0 предупреждений по этой теме; `npx vitest run tests/content` → PASS.
- [ ] **Step 3: Commit** — `content: matematika — linear equations topic (ru+uz)`

---

### Task 16: UI-примитивы: формулы, веер ответов, тосты

**Files:**
- Create: `src/ui/math.js`, `src/ui/answer-fan.js`, `src/ui/toast.js`
- Modify: `src/styles/components.css`, `src/main.js` (импорт `katex/dist/katex.min.css`)
- Test: `tests/ui/math.test.js`, `tests/ui/answer-fan.test.js`, `tests/ui/toast.test.js`

**Interfaces:**
- `renderMathBlock(latex: string): HTMLElement` — `katex.renderToString(latex, { displayMode: true, throwOnError: false, output: 'htmlAndMathml' })`; `renderInline(text: string): DocumentFragment` — сегменты `$…$` рендерятся KaTeX inline, остальное — текстовые узлы (без `innerHTML` для текста).
- `createAnswerFan({ options: string[], multi = false, onChange?: (selected: number[]) => void }): HTMLElement & { getValue(): number[], setDisabled(v: boolean): void, markResult({ correct: number[], chosen: number[] }): void }` — `<div role="group">` (или `role="radiogroup"` при `!multi`), кнопки `role="radio"|"checkbox"` с `aria-checked`, стрелки влево/вправо двигают фокус; CSS: карточки веером через `--i` и `--n`, активная приподнята.
- `createToaster({ root = document.body }): { show(message: string, { kind = 'info'|'reward'|'warn', ttl = 3500 } = {}): HTMLElement }` — контейнер `role="status" aria-live="polite"`, на телефоне над компасом (нижний отступ 96px), на десктопе — снизу по центру. В `main.js` тостер создаётся в `bootstrap` и кладётся в `ctx.toast`; если `ctx.storageOk === false`, сразу показывается `t('storage.unavailable')` с `kind: 'warn'`, `ttl: 8000` (спека 10.4).

- [ ] **Step 1: Написать падающие тесты** — `renderInline('a $x^2$ b')` → 3 узла, второй содержит `.katex`; `renderMathBlock` содержит `<math>`; веер: клик выбирает один (radio) — второй клик по другому переключает; в `multi` — накапливает; `getValue()`; `setDisabled(true)` блокирует клики; `markResult` ставит `data-result="correct|wrong"`; тост появляется и исчезает после `ttl` (fake timers).

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: math rendering, answer fan and toaster`

---

### Task 17: Экран теории и дорога-прогресс

**Files:**
- Create: `src/ui/progress-road.js`, `src/views/theory.js`
- Modify: `src/styles/components.css`
- Test: `tests/ui/progress-road.test.js`, `tests/views/theory.test.js`

**Interfaces:**
- `createProgressRoad({ stops: { id, label }[], onJump: (index) => void }): HTMLElement & { setActive(index): void }` — вертикальная «дорога» слева (`position: sticky`), остановки — точки с подписями, маркер — inline-SVG ишак, который сдвигается к активной остановке (CSS `transform`, 400 мс, без анимации при reduced-motion); маркер — `<button aria-label=t('theory.next')>` и вызывает `onJump(active + 1)`.
- `theory.js` `render(ctx)`: `loadTopic(params.subject, params.topic)`; `h1 = tx(title)`; блоки по типу: `p/example/note` → `renderInline(tx(block))`, `h2` → заголовок (и остановка на дороге), `math` → `renderMathBlock`, `svg` → контейнер с `markup` и `aria-label = tx(alt)`; при `txMissing` — бейдж `t('translation.missing')`; в конце секция `theory.check.title` с тремя `createAnswerFan` и кнопкой `t('task.check')`; активная остановка — по `IntersectionObserver` (если есть), иначе первая. Когда все 3 верны: `recordAttempt` для каждого (`section: 'check'`), `markTheoryDone`, `rewardTheory` (если ещё нет события), тост `t('toast.reward', { tanga: 10, bilim: 10 })`, текст `theory.check.done`, кнопка → `/s/:subject/:topic/homework`. Неверные — подсвечиваются через `markResult`, можно поправить и проверить снова; награда одна.

- [ ] **Step 1: Написать падающие тесты** — дорога: 4 остановки, `setActive(2)` → маркер `data-active="2"`, клик по маркеру → `onJump(3)`; теория (jsdom, фикстура темы, фейковый `ctx.content.loadTopic`): рендер содержит `h1` и `.katex`; выбор 3 верных и клик «Проверить» → `wallet.tanga === 10`, `progress[topic].theory === true`, повторный клик не меняет баланс; при одном неверном — `theory === false` и `data-result="wrong"` у него.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS; проверить в браузере на `/s/matematika/mat.alg.lin-eq/theory` (вручную создав профиль через консоль до Task 20 или временно пройдя guard).**

- [ ] **Step 5: Commit** — `feat: theory view with progress road and check questions`

---

### Task 18: Плеер задач

**Files:**
- Create: `src/ui/task-player.js`
- Modify: `src/styles/components.css`
- Test: `tests/ui/task-player.test.js`

**Interfaces:**
- `createTaskPlayer({ task, i18n, onCheck: (answer, { hinted }) => { correct: boolean }, onNext: () => void, index, total }): HTMLElement` — шапка `index/total`, вопрос через `renderInline(tx(q))`, ввод по типу: `choice`/`multi` → `createAnswerFan`; `numeric` → `<input inputmode="decimal">` + `tx(unit)`; `short` → `<input type="text" autocomplete="off">`; `order` → список с кнопками `task.orderUp/orderDown` (и перетаскивание не требуется); кнопка `task.hint` (показывает `tx(hint)`, выставляет `hinted = true`, скрывается, если `hint` нет); кнопка `task.check` (disabled до ввода); после `onCheck` — плашка `task.correct|task.wrong` (`role="status"`), блок `task.explain` с `renderInline(tx(explain))`, ввод блокируется, появляется `task.next` → `onNext()`. `Enter` в поле ввода = «Проверить».

- [ ] **Step 1: Написать падающие тесты** — для `choice`: выбор + «Проверить» вызывает `onCheck(2, {hinted:false})`, при `{correct:true}` виден `task.correct` и `explain`, «Далее» вызывает `onNext`; подсказка → `hinted:true`; для `numeric`: ввод `'7,5'` и Enter → `onCheck('7,5', …)`; для `order`: «вниз» на первом элементе → `onCheck([1,0,2], …)`; кнопка «Проверить» disabled без ввода.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Commit** — `feat: task player for five task types`

---

### Task 19: Экраны ДЗ и сборника

**Files:**
- Create: `src/views/homework.js`, `src/views/olympiad.js`, `src/views/_task-section.js` (общая логика)
- Test: `tests/views/task-section.test.js`

**Interfaces:**
- `_task-section.js`: `createTaskSection({ ctx, topic, section: 'homework'|'olympiad', tasks, onAllDone }): HTMLElement` — последовательно показывает `createTaskPlayer` для первой задачи с `done: false` (по `topicProgress`), `onCheck` = `checkAnswer(task, answer)` → `firstTry = prev.attempts === 0`; `store.setState(s => recordAttempt(s, …))`; при `correct && !prevDone` — `rewardHomework(s, task.id, { firstTry, hinted }, now)` в `homework` или `rewardOlympiadTask` в `olympiad`; тост с суммой события; `onNext` → следующая нерешённая или `onAllDone()`; шапка-прогресс `решено/всего`.
- `homework.js`: `h1 = t('homework.title')` + `tx(title)`, секция с `topic.homework`, по завершении — текст `homework.done` и ссылка на `/s/:subject/:topic/olympiad`.
- `olympiad.js`: вкладки уровней `stage.*` (`role="tablist"`), в каждой — секция с задачами уровня; после каждой попытки: если `sectionDone(state, topicId, 'olympiad', allIds)` и нет события `olympiad-set:<topicId>` → `rewardOlympiadSet(s, topicId, { perfect: sectionPerfect(...) }, now)` и тост `olympiad.setDone` (+ `olympiad.perfect` при perfect).

- [ ] **Step 1: Написать падающие тесты** (jsdom, фикстура из 2 ДЗ-задач и 3 олимпиадных) — ДЗ: верный ответ с первой попытки → `tanga 30`, событие `homework:<id>`; тот же экран после перезагрузки стора показывает вторую задачу; сборник: ответить на все 3 (две верно без подсказки, одна с подсказкой) → события `olympiad-task` ×2 и `olympiad-set` с tanga 50 (не perfect); все три верно с первой попытки без подсказок → set tanga 150.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS; проверить в браузере полный проход темы.**

- [ ] **Step 5: Commit** — `feat: homework and olympiad views with rewards`

---

### Task 20: Онбординг, каталог, тропа предмета, привал

**Files:**
- Create: `src/views/start.js`, `src/views/subjects.js`, `src/views/subject.js`, `src/views/topic.js`
- Modify: `src/styles/components.css`
- Test: `tests/views/start.test.js`, `tests/views/subject.test.js`

**Interfaces:**
- `start.js`: форма из трёх шагов на одном экране — имя ишака (`maxlength 20`, обязательно), класс (`<select>` 5..11, плюрал `subject.gradeForms`), язык (две радиокнопки, меняют `settings.lang` сразу); «Начать» → `profile = { donkeyName, grade, createdAt: Date.now() }` и `navigate(query.get('next') || '/subjects')`. Если профиль уже есть — редирект на `/subjects`.
- `subjects.js`: карточки-«вершины» 14 предметов (цвет `--subject` из каталога, `name` через `tx`), прогресс `subjectCompletion` как `done/total` или бейдж `subjects.soon`, если `total === 0`; ссылка на `/s/:id`.
- `subject.js`: темы, сгруппированные по `grade` (заголовок `N класс` с плюралом), каждая — ссылка на привал или `subjects.soon`, индикаторы теория/ДЗ/сборник из `topicProgress`; секция `subject.map.title`: 4 этапа из `stages` с `when` и списком тем этапа, этап подсвечен, если все его доступные темы с `theory: true`. Кнопка «Продолжить» у первой непройденной доступной темы.
- `topic.js`: `h1 = tx(title)`, три вкладки-ссылки `topic.tabs.*` на `theory|homework|olympiad` с галочками состояния и четвёртая карточка `topic.tabs.game` с текстом `topic.game.locked|unlocked` по `isGameUnlocked` (ссылки на `/play` пока нет — этап 4).

- [ ] **Step 1: Написать падающие тесты** — старт: отправка с именем `Boyvachcha` и классом 8 → `profile.grade === 8`, `navigate` вызван с `'/s/matematika'` при `?next=%2Fs%2Fmatematika`; пустое имя — профиль не создан, поле `aria-invalid`; предмет (фикстура индекса из 3 тем в 7 и 8 классах, одна недоступна) → два заголовка классов, одна карточка с `subjects.soon`, этап `maktab` подсвечен после `markTheoryDone`.

- [ ] **Step 2: FAIL → Step 3: реализовать → Step 4: PASS.**

- [ ] **Step 5: Проверить в браузере** — чистый профиль: `/` → CTA → `/start` → `/subjects` → Matematika → привал → теория → ДЗ → сборник; хурджун растёт; перезагрузка сохраняет всё; то же на ширине 375px и с клавиатуры.

- [ ] **Step 6: Commit** — `feat: onboarding, subject catalog, subject trail and topic hub`

---

### Task 21: Тема Fizika «Равномерное прямолинейное движение»

**Files:**
- Create: `content/subjects/fizika/fiz.mech.uniform-motion.json`; Modify: `content/subjects/fizika/index.json` (`available: true`)

**Содержание:** `grade: 7`, `stage: 'maktab'`. Теория: механическое движение, тело отсчёта, путь и перемещение, скорость `$v = \frac{s}{t}$`, единицы и перевод км/ч ↔ м/с, графики `s(t)` и `v(t)` (два `svg`), средняя скорость (`note`: не среднее арифметическое). `check` 3 `choice`. `homework` 6: 4 `numeric` (с `unit`, `tolerance` 0.01 где нужно), 1 `choice` по графику, 1 `short`. `olympiad` 12: maktab 4, tuman 3, viloyat 3, respublika 2 (встречное движение, движение по реке, относительность, графики). `runner` 30 `choice`. ru + uz, `hint` у всех.

- [ ] **Step 1: Написать JSON.** — [ ] **Step 2: `npm run content:check -- --core=…` → 0 ошибок/предупреждений по теме; `npx vitest run tests/content` PASS.** — [ ] **Step 3: Commit** — `content: fizika — uniform motion topic (ru+uz)`

---

### Task 22: Тема Informatika «Системы счисления»

**Files:**
- Create: `content/subjects/informatika/inf.num.systems.json`; Modify: `content/subjects/informatika/index.json`

**Содержание:** `grade: 8`, `stage: 'maktab'`. Теория: позиционные системы, развёрнутая запись, перевод 10 → 2/8/16 и обратно, арифметика в двоичной, зачем компьютеру двоичная (`note`), таблица степеней двойки (`svg`-таблица или `math`). `check` 3 `choice`. `homework` 6: 3 `numeric` (перевод), 2 `short` (двоичные строки в `accept`), 1 `order` (шаги алгоритма деления). `olympiad` 12: уравнения с неизвестным основанием, подсчёт цифр, задачи на свойства чисел в разных системах. `runner` 30 `choice`. ru + uz.

- [ ] **Step 1–3:** как в Task 21. Commit — `content: informatika — number systems topic (ru+uz)`

---

### Task 23: Тема Ingliz tili «Present Simple»

**Files:**
- Create: `content/subjects/ingliz-tili/eng.gram.present-simple.json`; Modify: `content/subjects/ingliz-tili/index.json`

**Содержание:** `grade: 6`, `stage: 'maktab'`. Теория (объяснения ru/uz, примеры на английском): употребление, образование утверждения/отрицания/вопроса, -s/-es в 3-м лице (`svg`-схема), наречия частотности, типичные ошибки (`note`). `check` 3 `choice`. `homework` 6: 3 `choice`, 2 `short` (правильная форма глагола: `accept` с вариантами), 1 `order` (порядок слов в вопросе). `olympiad` 12: задания олимпиадного формата — исправление ошибок (`short`), выбор по контексту (`choice`), word order (`order`), по уровням 4/3/3/2. `runner` 30 `choice`. ru + uz.

- [ ] **Step 1–3:** как в Task 21. Commit — `content: ingliz tili — present simple topic (ru+uz)`

---

### Task 24: Сборка, чек-лист и деплой этапа 1

**Files:**
- Create: `README.md` (команды, структура, как добавить тему, как задеплоить — по образцу kometa/README.md)
- Modify: `content/subjects/*/index.json` при необходимости

- [ ] **Step 1: Полный прогон** — `npm test` (включая `pretest` → `content:check`) → все зелёные, 0 ошибок контента; `npm run build` → gzip-сумма первого экрана ≤ 1 200 kB (KaTeX css+js ожидаемо ~ 100 kB).
- [ ] **Step 2: Ручной чек-лист в браузере (десктоп и 375px, обе темы, оба языка, reduced-motion, только клавиатура):** онбординг → каталог (14 предметов, 4 с прогрессом, 10 «скоро») → каждая из 4 тем проходится до конца → суммы в хурджуне совпадают с таблицей 5.1 (теория 10, ДЗ 6 задач, сборник 12 задач + набор) → перезагрузка сохраняет → экспорт/импорт состояния не нужен в UI на этом этапе (функции покрыты тестами).
- [ ] **Step 3: Деплой** — `npm run deploy`; `curl -sI https://afandi.vercel.app/s/matematika | head -1` → 200; повторить чек-лист по публичной ссылке на телефоне.
- [ ] **Step 4: Commit** — `docs: readme and phase 1 release`

**Этап 1 завершён.**
