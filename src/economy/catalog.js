// Skins and accessories for sale (spec 6.2, 6.3, plus cartoon skins). Names double as display text.

const t = (ru, uz, en, de) => ({ ru, uz, en, de });
const skin = (id, price, name, about, extra = {}) => ({ id, kind: 'skin', price, name, about, ...extra });
const gear = (id, slot, price, name, about) => ({ id, kind: 'accessory', slot, price, name, about });

export const SKINS = [
  skin('oddiy', 0, t('Обычный', 'Oddiy', 'Plain', 'Schlicht'), t('Серый ишак, с которого всё начинается', 'Hammasi boshlanadigan kulrang eshak', 'The grey donkey where it all begins', 'Der graue Esel, mit dem alles beginnt')),
  skin('afandi', 500, t('Классический Афанди', 'Afandi klassik', 'Afandi Classic', 'Afandi Klassik'), t('Чалма и полосатый чапан', 'Salla va yoʻl-yoʻl chopon', 'A turban and a striped chapan', 'Turban und gestreifter Tschapan')),
  skin('ia', 1200, t('Иа', 'Ia', 'Eeyore', 'I-Ah'), t('Грустные уши и бантик на хвосте', 'Maʼyus quloqlar va dumida bantik', 'Gloomy ears and a bow on the tail', 'Traurige Ohren und eine Schleife am Schwanz')),
  skin('oshpaz', 1200, t('Ошпаз', 'Oshpaz', 'Oshpaz the Cook', 'Oshpaz der Koch'), t('Колпак повара и казан на спине', 'Oshpaz qalpogʻi va orqada qozon', 'A chef’s hat and a qozon on the back', 'Kochmütze und ein Kasan auf dem Rücken')),
  skin('bremen', 1400, t('Бременский', 'Bremenlik', 'Bremen Donkey', 'Bremer Esel'), t('Гитара за спиной и колокольчик', 'Orqasida gitara va qoʻngʻiroqcha', 'A guitar on the back and a bell', 'Eine Gitarre auf dem Rücken und ein Glöckchen')),
  skin('shrek', 1500, t('Осёл', 'Eshak', 'Donkey', 'Esel'), t('Большие глаза и вечная болтовня', 'Katta koʻzlar va tinimsiz gap', 'Big eyes and endless chatter', 'Große Augen und endloses Geplapper')),
  skin('yuliy', 1500, t('Юлий', 'Yuliy', 'Julius', 'Julius'), t('Рыжая грива и манеры говорящего коня', 'Malla yol va gapiruvchi ot odobi', 'A ginger mane and the manners of a talking horse', 'Rote Mähne und die Manieren eines sprechenden Pferdes')),
  skin('cheburashka', 1600, t('Чебурашка', 'Cheburashka', 'Cheburashka', 'Tscheburaschka'), t('Уши как блюдца и добрые глаза', 'Likopchadek quloqlar va mehribon koʻzlar', 'Ears like saucers and kind eyes', 'Ohren wie Untertassen und gütige Augen')),
  skin('ogr', 1800, t('Огр', 'Ogr', 'Ogre', 'Oger'), t('Зелёный, с ушами-трубочками и жилеткой', 'Yashil, naychadek quloqlar va nimcha', 'Green, with trumpet ears and a vest', 'Grün, mit Trompetenohren und Weste')),
  skin('luntik', 1800, t('Лунтик', 'Luntik', 'Luntik', 'Luntik'), t('Фиолетовый гость с Луны', 'Oydan kelgan binafsha mehmon', 'A purple visitor from the Moon', 'Ein lila Besucher vom Mond')),
  skin('samarqand', 2000, t('Самарканд', 'Samarqand', 'Samarkand', 'Samarkand'), t('Майолика Регистана на шкуре', 'Registon sirkorligi teri ustida', 'Registan tilework on the coat', 'Registan-Kacheln auf dem Fell')),
  skin('kot', 2000, t('Кот в сапогах', 'Etik kiygan mushuk', 'Puss in Boots', 'Der gestiefelte Kater'), t('Шляпа с пером, сапоги и рыжие полоски', 'Patli shlyapa, etik va malla yoʻllar', 'A feathered hat, boots and ginger stripes', 'Federhut, Stiefel und rote Streifen')),
  skin('minion', 2000, t('Миньон', 'Minion', 'Minion', 'Minion'), t('Жёлтый, комбинезон и очки-гогглы', 'Sariq, kombinezon va goggl koʻzoynak', 'Yellow, with overalls and goggles', 'Gelb, mit Latzhose und Schutzbrille')),
  skin('stich', 2200, t('Стич', 'Stich', 'Stitch', 'Stitch'), t('Синий, огромные уши и хитрый взгляд', 'Koʻk, ulkan quloqlar va ayyor nigoh', 'Blue, with huge ears and a sly look', 'Blau, mit riesigen Ohren und schlauem Blick')),
  skin('pikachu', 2400, t('Пикачу', 'Pikachu', 'Pikachu', 'Pikachu'), t('Жёлтый, красные щёки и хвост-молния', 'Sariq, qizil yuzlar va chaqmoq dum', 'Yellow, red cheeks and a lightning tail', 'Gelb, rote Backen und ein Blitzschwanz')),
  skin('kosmo', 2500, t('Космо', 'Kosmo', 'Kosmo', 'Kosmo'), t('Скафандр и шлем-пузырь', 'Skafandr va shaffof dubulgʻa', 'A spacesuit and a bubble helmet', 'Raumanzug und Blasenhelm')),
  skin('panda', 2800, t('Панда Кунг-фу', 'Kung-fu panda', 'Kung Fu Panda', 'Kung-Fu-Panda'), t('Чёрно-белый мастер кунг-фу', 'Oq-qora kung-fu ustasi', 'A black-and-white kung fu master', 'Ein schwarz-weißer Kung-Fu-Meister')),
  skin('kiber', 3000, t('Кибер', 'Kiber', 'Cyber', 'Cyber'), t('Неоновые линии и светящиеся глаза', 'Neon chiziqlar va yonuvchi koʻzlar', 'Neon lines and glowing eyes', 'Neonlinien und leuchtende Augen')),
  skin('oltin', 5000, t('Золотой ишак', 'Oltin eshak', 'Golden Donkey', 'Goldener Esel'), t('Золотой, для тех, кто дошёл до 15 уровня', 'Oltin, 15-darajaga yetganlar uchun', 'Gold, for those who reach level 15', 'Golden, für alle ab Level 15'), { minLevel: 15 }),
];

export const ACCESSORIES = [
  gear('metan', 'back', 2000, t('Метановый двигатель', 'Metan dvigatel', 'Methane Engine', 'Methanmotor'), t('Форсаж: один раз пропустить вопрос без потери жизни', 'Forsaj: bir marta savolni jon yoʻqotmay oʻtkazish', 'Boost: skip one question without losing a life', 'Boost: eine Frage überspringen, ohne ein Leben zu verlieren')),
  gear('raketa', 'back', 2500, t('Ракеты', 'Raketa', 'Rockets', 'Raketen'), t('Комбо начинается с ×2', 'Kombo ×2 dan boshlanadi', 'Combo starts at ×2', 'Combo startet bei ×2')),
  gear('arava', 'back', 1500, t('Арава', 'Arava', 'Arava Cart', 'Arava-Karren'), t('×1,5 фунта за забег, но скорость −15 %', 'Yugurish uchun ×1,5 funt, tezlik −15 %', '×1.5 pounds per run, but speed −15 %', '×1,5 Pfund pro Lauf, aber Tempo −15 %')),
  gear('propeller', 'back', 1000, t('Пропеллер', 'Propeller', 'Propeller', 'Propeller'), t('Для красоты: ишак парит над дорогой', 'Chiroy uchun: eshak yoʻl ustida suzadi', 'For style: the donkey floats above the road', 'Zum Angeben: Der Esel schwebt über der Straße')),
  gear('doppi', 'head', 800, t('Дуппи', 'Doʻppi', 'Doppi', 'Doppi'), t('+1 жизнь', '+1 jon', '+1 life', '+1 Leben')),
  gear('kozoynak', 'head', 600, t('Очки', 'Koʻzoynak', 'Glasses', 'Brille'), t('+2 секунды на каждый вопрос', 'Har bir savolga +2 soniya', '+2 seconds for every question', '+2 Sekunden pro Frage')),
  gear('soyabon', 'head', 400, t('Зонтик', 'Soyabon', 'Parasol', 'Sonnenschirm'), t('Для красоты: зонт от солнца Чимгана', 'Chiroy uchun: Chimyon quyoshidan soyabon', 'For style: shade from the Chimgan sun', 'Zum Angeben: Schatten vor der Chimgan-Sonne')),
];

const ALL = [...SKINS, ...ACCESSORIES];

export const findItem = (id) => ALL.find((item) => item.id === id);
