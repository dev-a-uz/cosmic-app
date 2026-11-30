# Translation terms to check

The spec asks for a list of Uzbek and Russian terms I'm unsure of. Please check these and correct them
in `frontend/src/locales/`. The list grows each stage.

## Stage 1

| English | Uzbek (Latin), my draft | Russian, my draft | What I'm unsure about |
|---|---|---|---|
| Sky above you | Tepangizdagi osmon | Небо над вами | Uzbek: is "Boshingiz ustidagi osmon" more natural? |
| Sky from a star | Yulduzdan koʻrinadigan osmon | Небо с другой звезды | Uzbek: too long for a button? |
| Scale (journey) | Masshtab | Масштаб | Uzbek: "Masshtab" or "Koʻlam"? |
| Why is the sky dark? | Osmon nega qorongʻi? | Почему небо тёмное? | Should it say "night sky" (tun osmoni / ночное небо) in the button too? |
| light-year | yorugʻlik yili | световой год | Uzbek: I believe this is standard; please confirm. |
| parsec | parsek | парсек | — |
| An interactive atlas of the stars around us | Atrofimizdagi yulduzlarning interaktiv atlasi | Интерактивный атлас звёзд вокруг нас | Tone. |

## Spelling convention used

- Uzbek oʻ and gʻ are written with **ʻ (U+02BB, modifier letter turned comma)**, the official form.
  Many websites use a plain apostrophe `'` instead. Search in Stage 3 will treat both as the same
  letter.
- Russian uses **ё** (звёзд, тёмное), not е.

## Stage 4 (map, search, panels)

| English | Uzbek (Latin), my draft | Russian, my draft | What I'm unsure about |
|---|---|---|---|
| AU (astronomical unit) | a.b. | а. е. | Uzbek abbreviation: "a.b." (astronomik birlik)? |
| ly (light-years, short) | yorugʻlik yili | св. лет | Uzbek: is there a usual short form? I used the full words. Russian "св. лет" reads oddly after numbers like 4,2 (should it be "св. года")? |
| pc (parsec, short) | pk | пк | — |
| Moon (object kind) | Yoʻldosh | Спутник | For *the* Moon, "Oy" / "Луна"; for moons in general, "yoʻldosh" / "спутник". I used the general word. |
| Host star | Ona yulduz | Родительская звезда | Russian: "родительская звезда" or "звезда-хозяин"? |
| Apparent magnitude | Koʻrinma yulduz kattaligi | Видимая звёздная величина | Uzbek term? |
| Absolute magnitude | Absolyut yulduz kattaligi | Абсолютная звёздная величина | — |
| Spectral type | Spektral sinf | Спектральный класс | — |
| Colour index (B–V) | Rang koʻrsatkichi | Показатель цвета | — |
| Equilibrium temperature | Muvozanat harorati | Равновесная температура | — |
| Minimum mass (M·sin i) | minimal massa | минимальная масса | — |
| "Light takes 8.3 minutes to get here" | "…{{time}}da yetib keladi" | "Свет идёт сюда {{time}}" | Uzbek: is the suffix -da natural after "8,3 daqiqa"? Russian: "1 минута" should be "1 минуту" after "за"; I used nominative forms. |
| "N BCE" | miloddan avvalgi N-yil | N г. до н. э. | — |
| Constellation | Yulduz turkumi | Созвездие | — |

Star and planet *names* stay in English/Latin, as the spec asks. The exceptions are the Sun's label
on the map, which is translated (Quyosh / Солнце), and the planets' names in search results, which
aren't translated yet (Stage 6).

## Stage 5 (comparison, "Why is the night sky dark?")

The whole Olbers page text is new in Uzbek and Russian (`olbers.*` in the locale files). It's the
page admissions readers are most likely to read, so please read it in full. Specific doubts:

| English | Uzbek (Latin), my draft | Russian, my draft | What I'm unsure about |
|---|---|---|---|
| Olbers' paradox | Olbers paradoksi | парадокс Ольберса | — |
| Heinrich Olbers / Johannes Kepler | Genrix Olbers / Iogann Kepler | Генрих Ольберс / Иоганн Кеплер | Uzbek spelling of the names |
| line of sight | nigoh (yoʻnalishi) | направление взгляда | Uzbek: "nigoh" vs "koʻrish chizigʻi"? |
| surface brightness | sirt yorqinligi | поверхностная яркость | — |
| observable universe | kuzatiladigan koinot | наблюдаемая Вселенная | — |
| expanding universe | kengayayotgan koinot | расширяющаяся Вселенная | — |
| toy model | soddalashtirilgan model | упрощённая модель | — |
| "Compare (3)" | Taqqoslash (3) | Сравнить (3) | — |
| "Fit Betelgeuse" (scale the picture to it) | Betelgeuse boʻyicha | По объекту Betelgeuse | Both read a bit stiffly; better wording? |
| "{{name}}ni olib tashlash" | — | — | Uzbek suffix after a Latin name ending in a vowel/consonant (Siriusni, Betelgeuseni) |
| "In the Solar System" | Quyosh tizimida | В Солнечной системе | — |

## Search names in Russian and Uzbek (`data-pipeline/curated/localized_names.csv`)

Search now also finds objects by Russian and Uzbek names (51 objects: the Sun, planets, Moon,
Pluto and the best-known stars). Please check the file; names I'm least sure of:

| Star | Uzbek drafts to check |
|---|---|
| Sirius | "Shiʼro" (traditional name?) |
| Canopus | "Suhayl" |
| Polaris | "Qutb yulduzi", "Temirqoziq" |
| Venus, Mars, Jupiter, Saturn | traditional "Zuhra", "Mirrix", "Mushtariy", "Zuhal" (are these still used?) |
| Achernar, Hadar, Dubhe | Uzbek Latin spelling with x: "Axernar", "Xadar", "Dubxe" |

Russian: "Альфа Центавра" is mapped to α Cen A (Rigil Kentaurus), "Альфа Центавра B" to Toliman;
Elnath has both "Эльнат" and "Нат".
