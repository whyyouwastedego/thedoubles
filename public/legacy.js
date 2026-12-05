
(function() {
  const EN_UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const EN_LO = 'abcdefghijklmnopqrstuvwxyz';
  const RU_UP = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ';
  const RU_LO = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';

  const MORSE_MAP = {
    'A':'.-','B':'-...','C':'-.-.','D':'-..','E':'.','F':'..-.','G':'--.','H':'....','I':'..','J':'.---',
    'K':'-.-','L':'.-..','M':'--','N':'-.','O':'---','P':'.--.','Q':'--.-','R':'.-.','S':'...','T':'-',
    'U':'..-','V':'...-','W':'.--','X':'-..-','Y':'-.--','Z':'--..',
    'А':'.-','Б':'-...','В':'.--','Г':'--.','Д':'-..','Е':'.','Ж':'...-','З':'--..','И':'..','Й':'.---',
    'К':'-.-','Л':'.-..','М':'--','Н':'-.','О':'---','П':'.--.','Р':'.-.','С':'...','Т':'-','У':'..-',
    'Ф':'..-.','Х':'....','Ц':'-.-.','Ч':'---.','Ш':'----','Щ':'--.-','Ъ':'--.--','Ы':'-.--','Ь':'-..-',
    'Э':'..-..','Ю':'..--','Я':'.-.-',
    '0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.'
  };
  const MORSE_REV_EN = {};
  const MORSE_REV_RU = {};
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').forEach(c => { MORSE_REV_EN[MORSE_MAP[c]] = c; });
  RU_UP.split('').forEach(c => { MORSE_REV_RU[MORSE_MAP[c]] = c; });
  MORSE_MAP['Ё'] = '..--..-';
  MORSE_REV_RU[MORSE_MAP['Ё']] = 'Ё';

  function mod(n, m) { return ((n % m) + m) % m; }

  function utf8ToBytes(str) { return new TextEncoder().encode(str); }
  function bytesToUtf8(bytes) { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }


  function bytesToBase64Url(bytes) {
    let binary = '';
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(value) {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Повреждённый формат AES');
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    const binary = atob(base64);
    return Uint8Array.from(binary, ch => ch.charCodeAt(0));
  }

  async function deriveAesKey(password, salt) {
    if (!password || password.length < 12) throw new Error('Для AES задайте пароль не короче 12 символов или сгенерируйте ключ');
    if (!crypto.subtle) throw new Error('Web Crypto API недоступен. Откройте сайт через HTTPS');
    const material = await crypto.subtle.importKey('raw', utf8ToBytes(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function aesGcmEncrypt(plainText, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(password, salt);
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: utf8ToBytes('TheDouble|AES-256-GCM|v1'), tagLength: 128 },
      key,
      utf8ToBytes(plainText)
    );
    return ['TD1', bytesToBase64Url(salt), bytesToBase64Url(iv), bytesToBase64Url(new Uint8Array(encrypted))].join('.');
  }

  async function aesGcmDecrypt(payload, password) {
    const parts = payload.trim().split('.');
    if (parts.length !== 4 || parts[0] !== 'TD1') throw new Error('Неверный формат AES. Ожидается строка TD1');
    const salt = base64UrlToBytes(parts[1]);
    const iv = base64UrlToBytes(parts[2]);
    const encrypted = base64UrlToBytes(parts[3]);
    if (salt.length !== 16 || iv.length !== 12 || encrypted.length < 16) throw new Error('Повреждённые параметры AES');
    const key = await deriveAesKey(password, salt);
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: utf8ToBytes('TheDouble|AES-256-GCM|v1'), tagLength: 128 },
        key,
        encrypted
      );
      return bytesToUtf8(new Uint8Array(plain));
    } catch {
      throw new Error('Не удалось расшифровать: неверный пароль или данные повреждены');
    }
  }

  function generateAesPassword() {
    return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  }

  async function copyText(value) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return;
    }
    const field = document.createElement('textarea');
    field.value = value;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (!copied) throw new Error('Буфер обмена недоступен');
  }

  function caesarShift(text, shift) {
    let out = '';
    for (const ch of text) {
      let i;
      if ((i = EN_UP.indexOf(ch)) !== -1) out += EN_UP[mod(i + shift, 26)];
      else if ((i = EN_LO.indexOf(ch)) !== -1) out += EN_LO[mod(i + shift, 26)];
      else if ((i = RU_UP.indexOf(ch)) !== -1) out += RU_UP[mod(i + shift, RU_UP.length)];
      else if ((i = RU_LO.indexOf(ch)) !== -1) out += RU_LO[mod(i + shift, RU_LO.length)];
      else out += ch;
    }
    return out;
  }

  function railFenceEncode(text, rails) {
    if (rails < 2 || rails >= text.length) return text;
    const rows = Array.from({ length: rails }, () => '');
    let r = 0, dir = 1;
    for (const ch of text) {
      rows[r] += ch;
      if (r === 0) dir = 1;
      else if (r === rails - 1) dir = -1;
      r += dir;
    }
    return rows.join('');
  }

  function railFenceDecode(text, rails) {
    if (rails < 2 || rails >= text.length) return text;
    const len = text.length;
    const pattern = [];
    let r = 0, dir = 1;
    for (let i = 0; i < len; i++) {
      pattern.push(r);
      if (r === 0) dir = 1;
      else if (r === rails - 1) dir = -1;
      r += dir;
    }
    const counts = Array(rails).fill(0);
    pattern.forEach(p => counts[p]++);
    const rows = [];
    let idx = 0;
    for (let i = 0; i < rails; i++) {
      rows.push(text.slice(idx, idx + counts[i]).split(''));
      idx += counts[i];
    }
    let out = '';
    for (const p of pattern) out += rows[p].shift();
    return out;
  }

  const CIPHERS = [
    {
      id: 'caesar', code: 'CAESAR', name: 'Цезарь', meta: '26/33 ВАР.', icon: 'arrow',
      opts: ['shift'],
      encode: (t, o) => caesarShift(t, o.shift),
      decode: (t, o) => caesarShift(t, -o.shift)
    },
    {
      id: 'rot13', code: 'ROT13', name: 'ROT13', meta: 'ЛАТИНИЦА', icon: 'arrow',
      opts: [],
      encode: (t) => t.replace(/[A-Za-z]/g, c => {
        const b = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b);
      }),
      decode: (t) => CIPHERS[1].encode(t)
    },
    {
      id: 'atbash', code: 'ATBASH', name: 'Атбаш', meta: 'ЗЕРКАЛО', icon: 'diag',
      opts: [],
      encode: (t) => {
        let out = '';
        for (const ch of t) {
          let i;
          if ((i = EN_UP.indexOf(ch)) !== -1) out += EN_UP[25 - i];
          else if ((i = EN_LO.indexOf(ch)) !== -1) out += EN_LO[25 - i];
          else if ((i = RU_UP.indexOf(ch)) !== -1) out += RU_UP[RU_UP.length - 1 - i];
          else if ((i = RU_LO.indexOf(ch)) !== -1) out += RU_LO[RU_LO.length - 1 - i];
          else out += ch;
        }
        return out;
      },
      decode: (t) => CIPHERS[2].encode(t)
    },
    {
      id: 'vigenere', code: 'VIGENERE', name: 'Виженер', meta: 'КЛЮЧ', icon: 'arrow',
      opts: ['key'],
      encode: (t, o) => {
        const key = (o.key || '').trim();
        if (!key) throw new Error('Введите ключ для шифра Виженера');
        let ki = 0, out = '';
        for (const ch of t) {
          let idx, alpha;
          if ((idx = EN_UP.indexOf(ch)) !== -1) alpha = EN_UP;
          else if ((idx = EN_LO.indexOf(ch)) !== -1) alpha = EN_LO;
          else if ((idx = RU_UP.indexOf(ch)) !== -1) alpha = RU_UP;
          else if ((idx = RU_LO.indexOf(ch)) !== -1) alpha = RU_LO;
          else { out += ch; continue; }
          const kch = key[ki % key.length].toUpperCase();
          let kShift = EN_UP.indexOf(kch);
          if (kShift === -1) kShift = RU_UP.indexOf(kch);
          if (kShift === -1) kShift = kch.charCodeAt(0);
          out += alpha[mod(idx + kShift, alpha.length)];
          ki++;
        }
        return out;
      },
      decode: (t, o) => {
        const key = (o.key || '').trim();
        if (!key) throw new Error('Введите ключ для шифра Виженера');
        let ki = 0, out = '';
        for (const ch of t) {
          let idx, alpha;
          if ((idx = EN_UP.indexOf(ch)) !== -1) alpha = EN_UP;
          else if ((idx = EN_LO.indexOf(ch)) !== -1) alpha = EN_LO;
          else if ((idx = RU_UP.indexOf(ch)) !== -1) alpha = RU_UP;
          else if ((idx = RU_LO.indexOf(ch)) !== -1) alpha = RU_LO;
          else { out += ch; continue; }
          const kch = key[ki % key.length].toUpperCase();
          let kShift = EN_UP.indexOf(kch);
          if (kShift === -1) kShift = RU_UP.indexOf(kch);
          if (kShift === -1) kShift = kch.charCodeAt(0);
          out += alpha[mod(idx - kShift, alpha.length)];
          ki++;
        }
        return out;
      }
    },
    {
      id: 'base64', code: 'BASE64', name: 'Base64', meta: 'КОДИР.', icon: 'hash',
      opts: [],
      encode: (t) => {
        const bytes = utf8ToBytes(t);
        let bin = '';
        bytes.forEach(b => bin += String.fromCharCode(b));
        return btoa(bin);
      },
      decode: (t) => {
        const clean = t.trim();
        if (!clean) return '';
        const bin = atob(clean);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return bytesToUtf8(bytes);
      }
    },
    {
      id: 'hex', code: 'HEX', name: 'Hex', meta: 'HEX', icon: 'hash',
      opts: [],
      encode: (t) => Array.from(utf8ToBytes(t)).map(b => b.toString(16).padStart(2, '0')).join(' '),
      decode: (t) => {
        const clean = t.replace(/\s+/g, '');
        if (!clean) return '';
        if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) throw new Error('Некорректная Hex-строка');
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
        return bytesToUtf8(bytes);
      }
    },
    {
      id: 'binary', code: 'BINARY', name: 'Binary', meta: '0 И 1', icon: 'hash',
      opts: [],
      encode: (t) => Array.from(utf8ToBytes(t)).map(b => b.toString(2).padStart(8, '0')).join(' '),
      decode: (t) => {
        const clean = t.replace(/\s+/g, '');
        if (!clean) return '';
        if (!/^[01]+$/.test(clean) || clean.length % 8 !== 0) throw new Error('Бинарная строка должна состоять из 0 и 1 (кратно 8)');
        const bytes = new Uint8Array(clean.length / 8);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 8, i * 8 + 8), 2);
        return bytesToUtf8(bytes);
      }
    },
    {
      id: 'morse', code: 'MORSE', name: 'Морзе', meta: 'КОД МОРЗЕ', icon: 'wave',
      opts: [],
      encode: (t) => t.toUpperCase().split('').map(c => {
        if (c === ' ') return '/';
        const code = MORSE_MAP[c];
        if (!code) return c;
        return RU_UP.includes(c) ? `~${code}` : code;
      }).join(' '),
      decode: (t) => t.trim().split(/\s*\/\s*/).map(w => w.trim().split(/\s+/).map(token => token.startsWith('~') ? (MORSE_REV_RU[token.slice(1)] || token) : (MORSE_REV_EN[token] || token)).join('')).join(' ')
    },
    {
      id: 'a1z26', code: 'A1Z26', name: 'A1Z26', meta: 'ЦИФРЫ', icon: 'circle',
      opts: [],
      encode: (t) => t.toUpperCase().split('').map(c => {
        const i = EN_UP.indexOf(c);
        return i !== -1 ? (i + 1) : c;
      }).join('-').replace(/- -/g, ' '),
      decode: (t) => t.replace(/\d+/g, n => {
        const v = parseInt(n, 10);
        return (v >= 1 && v <= 26) ? EN_UP[v - 1] : n;
      }).replace(/-/g, '')
    },
    {
      id: 'railfence', code: 'RAILFENCE', name: 'Rail Fence', meta: 'РЕЛЬСЫ', icon: 'bars',
      opts: ['rails'],
      encode: (t, o) => railFenceEncode(t, o.rails),
      decode: (t, o) => railFenceDecode(t, o.rails)
    },
    {
      id: 'xor', code: 'XOR', name: 'XOR (повторяющийся ключ)', meta: 'УЧЕБНЫЙ', icon: 'arrow',
      opts: ['key'],
      encode: (t, o) => {
        const k = utf8ToBytes(o.key || '');
        if (!k.length) throw new Error('Введите ключ для XOR');
        const b = utf8ToBytes(t);
        return Array.from(b).map((v, i) => (v ^ k[i % k.length]).toString(16).padStart(2, '0')).join(' ');
      },
      decode: (t, o) => {
        const k = utf8ToBytes(o.key || '');
        if (!k.length) throw new Error('Введите ключ для XOR');
        const clean = t.replace(/\s+/g, '');
        if (!clean) return '';
        if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) throw new Error('Для дешифрования XOR введите Hex-строку');
        const bytes = new Uint8Array(clean.length / 2);
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) ^ k[i % k.length];
        return bytesToUtf8(bytes);
      }
    },
    {
      id: 'aes-gcm', code: 'AES-256-GCM', name: 'AES-256-GCM', meta: 'ЗАЩИЩЁННОЕ ШИФРОВАНИЕ', icon: 'hash',
      opts: ['key'],
      encode: (t, o) => aesGcmEncrypt(t, o.key),
      decode: (t, o) => aesGcmDecrypt(t, o.key)
    },
    {
      id: 'sha256', code: 'SHA-256', name: 'SHA-256', meta: 'ХЕШ · НЕОБРАТИМО', icon: 'hash',
      opts: [],
      encode: async (t) => {
        const digest = await crypto.subtle.digest('SHA-256', utf8ToBytes(t));
        return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
      },
      decode: () => { throw new Error('SHA-256 — необратимое хеширование, расшифровка невозможна'); }
    },
    {
      id: 'rot47', code: 'ROT47', name: 'ROT47', meta: 'ASCII', icon: 'arrow',
      opts: [],
      encode: (t) => t.split('').map(c => {
        const code = c.charCodeAt(0);
        return (code >= 33 && code <= 126) ? String.fromCharCode(33 + ((code - 33 + 47) % 94)) : c;
      }).join(''),
      decode: (t) => CIPHERS.find(c => c.id === 'rot47').encode(t)
    },
    {
      id: 'url', code: 'URL', name: 'URL Encode', meta: '%XX', icon: 'hash',
      opts: [],
      encode: (t) => encodeURIComponent(t),
      decode: (t) => decodeURIComponent(t)
    },
    {
      id: 'reverse', code: 'REVERSE', name: 'Reverse', meta: 'ОБРАТНЫЙ', icon: 'diag',
      opts: [],
      encode: (t) => Array.from(t).reverse().join(''),
      decode: (t) => Array.from(t).reverse().join('')
    },
    {
      id: 'substitution', code: 'SUBSTITUTION', name: 'Шифр замены', meta: 'ТАБЛИЦА', icon: 'diag',
      opts: ['key'],
      encode: (t, o) => {
        const k = (o.key || '').toUpperCase().replace(/[^A-Z]/g, '');
        const uniq = Array.from(new Set((k + EN_UP).split(''))).join('');
        return t.split('').map(c => {
          const iu = EN_UP.indexOf(c); if (iu !== -1) return uniq[iu];
          const il = EN_LO.indexOf(c); if (il !== -1) return uniq[il].toLowerCase();
          return c;
        }).join('');
      },
      decode: (t, o) => {
        const k = (o.key || '').toUpperCase().replace(/[^A-Z]/g, '');
        const uniq = Array.from(new Set((k + EN_UP).split(''))).join('');
        return t.split('').map(c => {
          const iu = uniq.indexOf(c); if (iu !== -1) return EN_UP[iu];
          const il = uniq.indexOf(c.toUpperCase()); if (il !== -1 && c === c.toLowerCase()) return EN_LO[il];
          return c;
        }).join('');
      }
    },
    {
      id: 'playfair', code: 'PLAYFAIR', name: 'Плейфэр', meta: 'ПАРЫ БУКВ', icon: 'arrow',
      opts: ['key'],
      encode: (t, o) => playfairRun(t, o.key || 'KEYWORD', 1),
      decode: (t, o) => playfairRun(t, o.key || 'KEYWORD', -1)
    },
    {
      id: 'hill', code: 'HILL', name: 'Хилл (2×2)', meta: 'МАТРИЦА', icon: 'arrow',
      opts: ['key'],
      encode: (t, o) => hillRun(t, o.key || '3,3,2,5', false),
      decode: (t, o) => hillRun(t, o.key || '3,3,2,5', true)
    },
    {
      id: 'bacon', code: 'BACON', name: 'Bacon', meta: 'ДВОИЧНЫЙ', icon: 'arrow',
      opts: [],
      encode: (t) => t.toUpperCase().split('').map(c => {
        const i = EN_UP.indexOf(c);
        return i === -1 ? c : i.toString(2).padStart(5, '0').replace(/0/g, 'A').replace(/1/g, 'B');
      }).join(' '),
      decode: (t) => t.trim().split(/\s+/).map(g => {
        if (/^[ABab]{5}$/.test(g)) {
          const idx = parseInt(g.toUpperCase().replace(/A/g, '0').replace(/B/g, '1'), 2);
          return EN_UP[idx] || '?';
        }
        return g;
      }).join('')
    },
    {
      id: 'tapcode', code: 'TAPOC', name: 'Tap code', meta: '5×5', icon: 'percent',
      opts: [],
      encode: (t) => {
        const g = 'ABCDEFGHIJLMNOPQRSTUVWXYZ';
        return t.toUpperCase().replace(/K/g, 'C').split('').map(c => {
          const i = g.indexOf(c);
          return i === -1 ? c : `${Math.floor(i / 5) + 1}${ (i % 5) + 1 }`;
        }).join(' ');
      },
      decode: (t) => {
        const g = 'ABCDEFGHIJLMNOPQRSTUVWXYZ';
        return t.trim().split(/\s+/).map(p => {
          if (/^[1-5]{2}$/.test(p)) return g[(+p[0] - 1) * 5 + (+p[1] - 1)];
          return p;
        }).join('');
      }
    },
    {
      id: 'custom', code: 'CUSTOM', name: 'Произвольный алфавит', meta: 'CUSTOM', icon: 'arrow',
      opts: ['shift', 'customAlpha'],
      encode: (t, o) => customAlphaShift(t, o.customAlpha, o.shift),
      decode: (t, o) => customAlphaShift(t, o.customAlpha, -o.shift)
    }
  ];

  function playfairRun(text, key, dir) {
    const cleanKey = (key.toUpperCase().replace(/J/g, 'I').replace(/[^A-Z]/g, '') + 'ABCDEFGHIKLMNOPQRSTUVWXYZ');
    const grid = Array.from(new Set(cleanKey.split(''))).slice(0, 25);
    let clean = text.toUpperCase().replace(/J/g, 'I').replace(/[^A-Z]/g, '');
    if (!clean) return '';
    const pairs = [];
    for (let i = 0; i < clean.length; i += 2) {
      let a = clean[i], b = clean[i + 1] || 'X';
      if (dir === 1 && a === b) { b = 'X'; i--; }
      pairs.push([a, b]);
    }
    return pairs.map(([a, b]) => {
      const ia = grid.indexOf(a), ib = grid.indexOf(b);
      const ra = Math.floor(ia / 5), ca = ia % 5, rb = Math.floor(ib / 5), cb = ib % 5;
      if (ra === rb) return grid[ra * 5 + mod(ca + dir, 5)] + grid[rb * 5 + mod(cb + dir, 5)];
      if (ca === cb) return grid[mod(ra + dir, 5) * 5 + ca] + grid[mod(rb + dir, 5) * 5 + cb];
      return grid[ra * 5 + cb] + grid[rb * 5 + ca];
    }).join('');
  }

  function hillRun(text, keyStr, decode) {
    const nums = keyStr.split(/[\s,;]+/).map(Number).filter(n => !isNaN(n));
    if (nums.length !== 4) throw new Error('Для шифра Хилла введите 4 числа через запятую (напр. 3,3,2,5)');
    let [a, b, c, d] = nums;
    if (decode) {
      const det = mod(a * d - b * c, 26);
      let inv = -1;
      for (let x = 1; x < 26; x++) if (mod(det * x, 26) === 1) inv = x;
      if (inv === -1) throw new Error('Матрица необратима по модулю 26');
      [a, b, c, d] = [mod(d * inv, 26), mod(-b * inv, 26), mod(-c * inv, 26), mod(a * inv, 26)];
    }
    let clean = text.toUpperCase().replace(/[^A-Z]/g, '');
    if (clean.length % 2 !== 0) clean += 'X';
    let out = '';
    for (let i = 0; i < clean.length; i += 2) {
      const x = EN_UP.indexOf(clean[i]), y = EN_UP.indexOf(clean[i + 1]);
      out += EN_UP[mod(a * x + b * y, 26)] + EN_UP[mod(c * x + d * y, 26)];
    }
    return out;
  }

  function customAlphaShift(text, alpha, shift) {
    if (!alpha || Array.from(alpha).length < 2) throw new Error('Задайте алфавит (минимум 2 символа)');
    if (new Set(Array.from(alpha)).size !== Array.from(alpha).length) throw new Error('В произвольном алфавите не должно быть повторяющихся символов');
    let out = '';
    for (const ch of text) {
      const i = alpha.indexOf(ch);
      if (i !== -1) out += alpha[mod(i + shift, alpha.length)];
      else {
        const iu = alpha.indexOf(ch.toUpperCase());
        out += iu !== -1 ? alpha[mod(iu + shift, alpha.length)].toLowerCase() : ch;
      }
    }
    return out;
  }

  
  let currentCipherId = 'caesar';
  let currentMode = 'encode';

  
  const cipherSelect = document.getElementById('cipherSelect');
  const inputText = document.getElementById('inputText');
  const outputText = document.getElementById('outputText');
  const inputCount = document.getElementById('inputCount');
  const outputCount = document.getElementById('outputCount');
  const shiftGroup = document.getElementById('shiftGroup');
  const shiftSlider = document.getElementById('shiftSlider');
  const shiftVal = document.getElementById('shiftVal');
  const keyGroup = document.getElementById('keyGroup');
  const keyInput = document.getElementById('keyInput');
  const railsGroup = document.getElementById('railsGroup');
  const railsSlider = document.getElementById('railsSlider');
  const railsVal = document.getElementById('railsVal');
  const customAlphaGroup = document.getElementById('customAlphaGroup');
  const customAlphaInput = document.getElementById('customAlphaInput');
  const directionLabel = document.getElementById('directionLabel');
  const runBtn = document.getElementById('runBtn');
  const errorBanner = document.getElementById('errorBanner');
  const statusAlgo = document.getElementById('statusAlgo');
  const toastEl = document.getElementById('toast');

  
  CIPHERS.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    cipherSelect.appendChild(opt);
  });

  shiftSlider.max = String(RU_UP.length - 1);
  shiftVal.textContent = shiftSlider.value;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  const aesKeyTools = document.createElement('div');
  aesKeyTools.style.cssText = 'display:none;gap:6px;flex-wrap:wrap;';
  aesKeyTools.innerHTML = '<button class="btn-ghost" id="generateAesKey" type="button">Сгенерировать ключ</button><button class="btn-ghost" id="toggleAesKey" type="button">Показать</button>';
  keyGroup.appendChild(aesKeyTools);
  aesKeyTools.querySelector('#generateAesKey').addEventListener('click', () => {
    try {
      keyInput.value = generateAesPassword();
      showToast('Создан случайный ключ 256 бит');
    } catch {
      showToast('Генерация ключа недоступна');
    }
  });
  aesKeyTools.querySelector('#toggleAesKey').addEventListener('click', event => {
    keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
    event.currentTarget.textContent = keyInput.type === 'password' ? 'Показать' : 'Скрыть';
  });

  function updateOptionsVisibility() {
    const c = CIPHERS.find(x => x.id === currentCipherId);
    shiftGroup.style.display = c.opts.includes('shift') ? 'flex' : 'none';
    keyGroup.style.display = c.opts.includes('key') ? 'flex' : 'none';
    railsGroup.style.display = c.opts.includes('rails') ? 'flex' : 'none';
    customAlphaGroup.style.display = c.opts.includes('customAlpha') ? 'flex' : 'none';
    aesKeyTools.style.display = c.id === 'aes-gcm' ? 'flex' : 'none';
    keyInput.type = c.id === 'aes-gcm' ? 'password' : 'text';
    keyInput.autocomplete = c.id === 'aes-gcm' ? 'new-password' : 'off';
    keyInput.placeholder = c.id === 'aes-gcm' ? 'Пароль или сгенерированный ключ (12+ символов)' : 'Введите ключ…';
    keyLabel.textContent = c.id === 'aes-gcm' ? 'Пароль / ключ AES-256' : 'Ключ';
    if (c.id === 'aes-gcm' && keyInput.value === 'DOUBLE') keyInput.value = '';
    if (c.id === 'hill' && !/^[\d,\s;]+$/.test(keyInput.value)) keyInput.value = '3,3,2,5';
    else if (c.id !== 'hill' && c.id !== 'aes-gcm' && keyInput.value === '3,3,2,5') keyInput.value = 'DOUBLE';
  }

  let cipherRunVersion = 0;
  async function runCipher() {
    const runVersion = ++cipherRunVersion;
    const c = CIPHERS.find(x => x.id === currentCipherId);
    const text = inputText.value;
    inputCount.textContent = `${text.length} симв.`;
    errorBanner.classList.remove('visible');
    try {
      const opts = {
        shift: parseInt(shiftSlider.value, 10),
        key: keyInput.value,
        rails: parseInt(railsSlider.value, 10),
        customAlpha: customAlphaInput.value
      };
      if (c.id === 'aes-gcm' && !opts.key.trim()) throw new Error('Введите пароль или сгенерируйте ключ AES-256');
      const res = await (currentMode === 'encode' ? c.encode(text, opts) : c.decode(text, opts));
      if (runVersion !== cipherRunVersion) return;
      outputText.value = res;
      outputCount.textContent = `${res.length} симв.`;
      const detail = c.opts.includes('shift') ? `Сдвиг ${opts.shift}` : c.opts.includes('rails') ? `${opts.rails} рельса` : c.opts.includes('key') ? `Ключ` : c.meta;
      statusAlgo.textContent = `${c.code} · ${detail}`;
    } catch (e) {
      if (runVersion !== cipherRunVersion) return;
      errorBanner.textContent = e.message || 'Ошибка обработки';
      errorBanner.classList.add('visible');
    }
  }

  function setMode(mode) {
    currentMode = mode;
    document.getElementById('modeEncode').classList.toggle('active', mode === 'encode');
    document.getElementById('modeDecode').classList.toggle('active', mode === 'decode');
    directionLabel.textContent = mode === 'encode' ? 'Шифрование' : 'Дешифрование';
    runBtn.textContent = mode === 'encode' ? 'Зашифровать' : 'Расшифровать';
    runCipher();
  }

  cipherSelect.addEventListener('change', () => {
    currentCipherId = cipherSelect.value;
    updateOptionsVisibility();
    runCipher();
  });

  document.getElementById('modeEncode').addEventListener('click', () => setMode('encode'));
  document.getElementById('modeDecode').addEventListener('click', () => setMode('decode'));
  inputText.addEventListener('input', () => {
    if (currentCipherId === 'aes-gcm') {
      inputCount.textContent = `${inputText.value.length} симв.`;
      return;
    }
    runCipher();
  });
  keyInput.addEventListener('input', () => {
    if (currentCipherId !== 'aes-gcm') runCipher();
  });
  customAlphaInput.addEventListener('input', runCipher);
  shiftSlider.addEventListener('input', () => { shiftVal.textContent = shiftSlider.value; runCipher(); });
  railsSlider.addEventListener('input', () => { railsVal.textContent = railsSlider.value; runCipher(); });
  runBtn.addEventListener('click', runCipher);

  function doSwap() {
    const tmp = outputText.value;
    inputText.value = tmp;
    setMode(currentMode === 'encode' ? 'decode' : 'encode');
  }
  document.getElementById('swapBtn').addEventListener('click', doSwap);
  document.getElementById('swapDiscBtn').addEventListener('click', doSwap);

  document.getElementById('clearBtn').addEventListener('click', () => {
    inputText.value = '';
    outputText.value = '';
    runCipher();
  });

  document.getElementById('copyBtn').addEventListener('click', () => {
    if (!outputText.value) return;
    copyText(outputText.value).then(() => showToast('Результат скопирован')).catch(() => showToast('Не удалось скопировать результат'));
  });

  
  document.querySelectorAll('.keycap').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.keycap').forEach(k => k.classList.remove('lit'));
      btn.classList.add('lit');
      const ch = btn.dataset.key;
      const start = inputText.selectionStart || inputText.value.length;
      const end = inputText.selectionEnd || inputText.value.length;
      inputText.value = inputText.value.slice(0, start) + ch + inputText.value.slice(end);
      inputText.focus();
      inputText.setSelectionRange(start + 1, start + 1);
      runCipher();
    });
  });

  
  const EXAMPLES = [
    { id: 'caesar', text: 'Секретный пакет доставлен на вокзал в полночь.' },
    { id: 'vigenere', text: 'THE DOUBLE CIPHER CONSOLE', key: 'MATRIX' },
    { id: 'morse', text: 'SOS 2025 SIGNAL' },
    { id: 'base64', text: 'Локальное шифрование в браузере' },
    { id: 'railfence', text: 'WE ARE DISCOVERED FLEE AT ONCE' }
  ];
  document.getElementById('randomExampleBtn').addEventListener('click', () => {
    const ex = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
    currentCipherId = ex.id;
    cipherSelect.value = ex.id;
    if (ex.key) keyInput.value = ex.key;
    inputText.value = ex.text;
    updateOptionsVisibility();
    setMode('encode');
  });

  
  function switchView(viewId) {
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    document.getElementById(`view-${viewId}`).classList.add('active');
    document.querySelectorAll('.nav-cell').forEach(n => n.classList.toggle('active', n.dataset.view === viewId));
  }
  document.querySelectorAll('.nav-cell').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('brandBtn').addEventListener('click', () => switchView('cipher'));

  
  const COMMON_WORDS = ['the','and','for','that','this','with','you','from','have','hello','world','что','это','как','для','привет','мир','текст','шифр','работает'];
  function scoreText(str) {
    const lower = str.toLowerCase();
    let score = 0;
    COMMON_WORDS.forEach(w => { if (lower.includes(w)) score += 18; });
    const printable = (str.match(/[a-zA-Zа-яА-ЯёЁ0-9\s.,!?;:\-]/g) || []).length;
    score += (printable / Math.max(1, str.length)) * 30;
    return score;
  }

  const detectInput = document.getElementById('detectInput');
  const detectResults = document.getElementById('detectResults');

  function runDetect() {
    const raw = detectInput.value.trim();
    detectResults.innerHTML = '';
    if (!raw) {
      detectResults.innerHTML = '<div class="hypothesis-card"><span style="color:var(--ink-muted)">Введите или вставьте текст слева для анализа.</span></div>';
      return;
    }
    const hyps = [];

    if (raw.startsWith('TD1.')) {
      hyps.push({ id: 'aes-gcm', name: 'AES-256-GCM', conf: 'high', confLabel: 'Формат распознан', preview: 'Зашифрованные данные. Для расшифровки нужен пароль или ключ.' });
    }

    if (/^[A-Za-z0-9+/=]+$/.test(raw) && raw.length % 4 === 0 && raw.length >= 8) {
      try {
        const dec = CIPHERS.find(c => c.id === 'base64').decode(raw);
        if (dec) hyps.push({ id: 'base64', name: 'Base64', conf: 'high', confLabel: 'Высокая', preview: dec });
      } catch {}
    }
    
    if (/^[01\s]+$/.test(raw) && raw.replace(/\s+/g, '').length % 8 === 0) {
      try {
        const dec = CIPHERS.find(c => c.id === 'binary').decode(raw);
        hyps.push({ id: 'binary', name: 'Binary', conf: 'high', confLabel: 'Высокая', preview: dec });
      } catch {}
    }
    
    if (/^[0-9a-fA-F\s]+$/.test(raw) && raw.replace(/\s+/g, '').length % 2 === 0 && raw.replace(/\s+/g, '').length >= 6) {
      try {
        const dec = CIPHERS.find(c => c.id === 'hex').decode(raw);
        hyps.push({ id: 'hex', name: 'Hex', conf: 'high', confLabel: 'Высокая', preview: dec });
      } catch {}
    }
    
    if (/%[0-9a-fA-F]{2}/.test(raw)) {
      try {
        const dec = decodeURIComponent(raw);
        if (dec !== raw) hyps.push({ id: 'url', name: 'URL-encoded', conf: 'high', confLabel: 'Высокая', preview: dec });
      } catch {}
    }
    
    if (/^[.\-\/\s]+$/.test(raw) && (raw.includes('.') || raw.includes('-'))) {
      const dec = CIPHERS.find(c => c.id === 'morse').decode(raw);
      hyps.push({ id: 'morse', name: 'Код Морзе', conf: 'high', confLabel: 'Высокая', preview: dec });
    }
    
    if (/^(\d{1,2}[\s\-]+)+\d{1,2}$/.test(raw)) {
      const dec = CIPHERS.find(c => c.id === 'a1z26').decode(raw);
      hyps.push({ id: 'a1z26', name: 'A1Z26', conf: 'medium', confLabel: 'Средняя', preview: dec });
    }
    
    let bestC = [];
    for (let s = 1; s <= 25; s++) {
      const dec = caesarShift(raw, -s);
      bestC.push({ s, dec, sc: scoreText(dec) });
    }
    bestC.sort((a, b) => b.sc - a.sc);
    if (bestC[0] && bestC[0].sc > 35) {
      hyps.push({ id: 'caesar', shift: bestC[0].s, name: `Цезарь (сдвиг ${bestC[0].s})`, conf: 'medium', confLabel: 'Средняя', preview: bestC[0].dec });
    }

    if (!hyps.length) {
      hyps.push({ id: 'caesar', name: 'Шифр не определён', conf: 'low', confLabel: 'Низкая', preview: 'Проверено: Base64, Hex, Binary, URL, Морзе, A1Z26, Цезарь.' });
    }

    hyps.forEach(h => {
      const card = document.createElement('div');
      card.className = 'hypothesis-card';
      card.innerHTML = `
        <div class="hyp-top">
          <div class="hyp-name">${h.name} <span class="hyp-badge ${h.conf}">${h.confLabel}</span></div>
          <button class="btn-ghost apply-hyp" type="button">Применить</button>
        </div>
        <div class="hyp-preview"></div>
      `;
      card.querySelector('.hyp-preview').textContent = h.preview.slice(0, 220);
      card.querySelector('.apply-hyp').addEventListener('click', () => {
        currentCipherId = h.id;
        cipherSelect.value = h.id;
        if (h.shift) { shiftSlider.value = h.shift; shiftVal.textContent = h.shift; }
        inputText.value = raw;
        updateOptionsVisibility();
        setMode('decode');
        switchView('cipher');
      });
      detectResults.appendChild(card);
    });
  }

  let detectTimer;
  detectInput.addEventListener('input', () => {
    clearTimeout(detectTimer);
    detectTimer = setTimeout(runDetect, 180);
  });
  document.getElementById('detectClearBtn').addEventListener('click', () => { detectInput.value = ''; runDetect(); });
  document.getElementById('detectSampleB64').addEventListener('click', () => { detectInput.value = '0J/RgNC40LLQtdGCLCDQvNC40YAhIFRoZSBEb3VibGUg0YDQsNCx0L7RgtCw0LXRgi4='; runDetect(); });
  document.getElementById('detectSampleMorse').addEventListener('click', () => { detectInput.value = '.... . .-.. .-.. --- / .-- --- .-. .-.. -..'; runDetect(); });
  document.getElementById('detectSampleCaesar').addEventListener('click', () => { detectInput.value = 'Khoor Zruog! Wklv lv D Fdhvdu flskhu.'; runDetect(); });

  
  const ENIGMA_ROTORS = {
    I:   { w: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', n: 'Q' },
    II:  { w: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', n: 'E' },
    III: { w: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', n: 'V' },
    IV:  { w: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', n: 'J' },
    V:   { w: 'VZBRGITYUPSDNHLXAWMJQOFECK', n: 'Z' }
  };
  const ENIGMA_REFLECTORS = {
    B: 'YRUHQSLDPXNGOKMIEBFZCWVJAT',
    C: 'FVPJIAOYEDRZXWGCTKUQSBNMHL'
  };
  const enigmaState = {
    rotors: [
      { type: 'I', pos: 0, ring: 0 },
      { type: 'II', pos: 0, ring: 0 },
      { type: 'III', pos: 0, ring: 0 }
    ],
    reflector: 'B',
    plugs: {},
    selectedPlug: null,
    inTape: '',
    outTape: ''
  };

  function enigmaStepRotors() {
    const [r0, r1, r2] = enigmaState.rotors;
    const midAtNotch = EN_UP[r1.pos] === ENIGMA_ROTORS[r1.type].n;
    const rightAtNotch = EN_UP[r2.pos] === ENIGMA_ROTORS[r2.type].n;
    if (midAtNotch) {
      r0.pos = mod(r0.pos + 1, 26);
      r1.pos = mod(r1.pos + 1, 26);
    } else if (rightAtNotch) {
      r1.pos = mod(r1.pos + 1, 26);
    }
    r2.pos = mod(r2.pos + 1, 26);
  }

  function enigmaEncryptChar(ch) {
    if (!/^[A-Z]$/.test(ch)) return null;
    enigmaStepRotors();
    let c = enigmaState.plugs[ch] || ch;
    let idx = EN_UP.indexOf(c);

    for (let i = 2; i >= 0; i--) {
      const r = enigmaState.rotors[i];
      const w = ENIGMA_ROTORS[r.type].w;
      const shift = r.pos - r.ring;
      idx = mod(EN_UP.indexOf(w[mod(idx + shift, 26)]) - shift, 26);
    }
    idx = EN_UP.indexOf(ENIGMA_REFLECTORS[enigmaState.reflector][idx]);
    for (let i = 0; i < 3; i++) {
      const r = enigmaState.rotors[i];
      const w = ENIGMA_ROTORS[r.type].w;
      const shift = r.pos - r.ring;
      idx = mod(w.indexOf(EN_UP[mod(idx + shift, 26)]) - shift, 26);
    }
    c = EN_UP[idx];
    return enigmaState.plugs[c] || c;
  }

  const QWERTZ = ['QWERTZUIO', 'ASDFGHJK', 'PYXCVBNML'];

  function renderEnigmaRotors() {
    const wrap = document.getElementById('enigmaRotors');
    wrap.innerHTML = '';
    enigmaState.rotors.forEach((r, idx) => {
      const el = document.createElement('div');
      el.className = 'rotor-unit';
      el.innerHTML = `
        <div class="rotor-top"><span>Ротор ${idx + 1}</span><span>Кольцо ${r.ring + 1}</span></div>
        <div class="rotor-window">
          <button class="rotor-step-btn" data-d="-1" type="button">−</button>
          <span class="rotor-letter">${EN_UP[r.pos]}</span>
          <button class="rotor-step-btn" data-d="1" type="button">+</button>
        </div>
        <div class="rotor-controls">
          <select class="field-select rotor-type">${['I','II','III','IV','V'].map(t => `<option ${t===r.type?'selected':''}>${t}</option>`).join('')}</select>
          <select class="field-select rotor-ring">${Array.from({length:26},(_,i)=>`<option value="${i}" ${i===r.ring?'selected':''}>R${i+1}</option>`).join('')}</select>
        </div>
      `;
      el.querySelectorAll('.rotor-step-btn').forEach(b => b.addEventListener('click', () => {
        r.pos = mod(r.pos + parseInt(b.dataset.d, 10), 26);
        renderEnigmaRotors();
      }));
      el.querySelector('.rotor-type').addEventListener('change', e => { r.type = e.target.value; });
      el.querySelector('.rotor-ring').addEventListener('change', e => { r.ring = parseInt(e.target.value, 10); renderEnigmaRotors(); });
      wrap.appendChild(el);
    });
    const refEl = document.createElement('div');
    refEl.className = 'rotor-unit';
    refEl.innerHTML = `
      <div class="rotor-top"><span>Рефлектор</span></div>
      <div style="flex:1; display:flex; align-items:center;">
        <select class="field-select" id="enigmaRefSelect" style="width:100%;">
          <option value="B" ${enigmaState.reflector==='B'?'selected':''}>UKW-B</option>
          <option value="C" ${enigmaState.reflector==='C'?'selected':''}>UKW-C</option>
        </select>
      </div>
    `;
    refEl.querySelector('#enigmaRefSelect').addEventListener('change', e => { enigmaState.reflector = e.target.value; });
    wrap.appendChild(refEl);
  }

  function renderEnigmaBoards() {
    const lampWrap = document.getElementById('enigmaLampboard');
    const keyWrap = document.getElementById('enigmaKeyboard');
    lampWrap.innerHTML = '';
    keyWrap.innerHTML = '';
    QWERTZ.forEach(row => {
      const lr = document.createElement('div'); lr.className = 'enigma-row';
      const kr = document.createElement('div'); kr.className = 'enigma-row';
      row.split('').forEach(ch => {
        const l = document.createElement('div'); l.className = 'lamp'; l.id = `lamp-${ch}`; l.textContent = ch;
        lr.appendChild(l);
        const k = document.createElement('button'); k.className = 'enigma-key'; k.type = 'button'; k.textContent = ch;
        k.addEventListener('click', () => triggerEnigmaKey(ch));
        kr.appendChild(k);
      });
      lampWrap.appendChild(lr);
      keyWrap.appendChild(kr);
    });
  }

  function renderPlugboard() {
    const pb = document.getElementById('enigmaPlugboard');
    pb.innerHTML = '';
    const pairCount = Object.keys(enigmaState.plugs).length / 2;
    document.getElementById('plugboardLabel').textContent = `Штепсельная панель (Steckerbrett · ${pairCount}/10 пар)`;
    EN_UP.split('').forEach(ch => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'plug-socket';
      if (enigmaState.selectedPlug === ch) btn.classList.add('selected');
      if (enigmaState.plugs[ch]) {
        btn.classList.add('paired');
        btn.textContent = `${ch}↔${enigmaState.plugs[ch]}`;
      } else {
        btn.textContent = ch;
      }
      btn.addEventListener('click', () => {
        if (enigmaState.plugs[ch]) {
          const other = enigmaState.plugs[ch];
          delete enigmaState.plugs[ch];
          delete enigmaState.plugs[other];
          enigmaState.selectedPlug = null;
        } else if (!enigmaState.selectedPlug) {
          if (Object.keys(enigmaState.plugs).length >= 20) return showToast('Максимум 10 пар');
          enigmaState.selectedPlug = ch;
        } else if (enigmaState.selectedPlug === ch) {
          enigmaState.selectedPlug = null;
        } else {
          enigmaState.plugs[enigmaState.selectedPlug] = ch;
          enigmaState.plugs[ch] = enigmaState.selectedPlug;
          enigmaState.selectedPlug = null;
        }
        renderPlugboard();
      });
      pb.appendChild(btn);
    });
  }

  function triggerEnigmaKey(ch) {
    const out = enigmaEncryptChar(ch);
    if (!out) return;
    enigmaState.inTape += ch;
    enigmaState.outTape += out;
    document.getElementById('enigmaInTape').textContent = enigmaState.inTape;
    document.getElementById('enigmaOutTape').textContent = enigmaState.outTape;
    renderEnigmaRotors();
    document.querySelectorAll('.lamp.lit').forEach(l => l.classList.remove('lit'));
    const lamp = document.getElementById(`lamp-${out}`);
    if (lamp) {
      lamp.classList.add('lit');
      clearTimeout(lamp._t);
      lamp._t = setTimeout(() => lamp.classList.remove('lit'), 450);
    }
  }

  document.getElementById('enigmaBatchBtn').addEventListener('click', () => {
    const val = document.getElementById('enigmaBatchInput').value.toUpperCase().replace(/[^A-Z]/g, '');
    for (const ch of val) triggerEnigmaKey(ch);
    document.getElementById('enigmaBatchInput').value = '';
  });
  document.getElementById('enigmaClearTapeBtn').addEventListener('click', () => {
    enigmaState.inTape = ''; enigmaState.outTape = '';
    document.getElementById('enigmaInTape').textContent = '—';
    document.getElementById('enigmaOutTape').textContent = '—';
  });
  document.getElementById('enigmaCopyOutBtn').addEventListener('click', () => {
    if (!enigmaState.outTape) return;
    navigator.clipboard.writeText(enigmaState.outTape).then(() => showToast('Шифротекст скопирован'));
  });
  document.getElementById('enigmaRandomBtn').addEventListener('click', () => {
    const types = ['I','II','III','IV','V'].sort(() => Math.random() - 0.5);
    enigmaState.rotors.forEach((r, i) => {
      r.type = types[i];
      r.pos = Math.floor(Math.random() * 26);
      r.ring = Math.floor(Math.random() * 26);
    });
    enigmaState.reflector = Math.random() > 0.5 ? 'B' : 'C';
    renderEnigmaRotors();
    showToast('Случайная конфигурация установлена');
  });
  document.getElementById('enigmaResetBtn').addEventListener('click', () => {
    enigmaState.rotors = [{type:'I',pos:0,ring:0},{type:'II',pos:0,ring:0},{type:'III',pos:0,ring:0}];
    enigmaState.reflector = 'B';
    enigmaState.plugs = {};
    enigmaState.inTape = ''; enigmaState.outTape = '';
    document.getElementById('enigmaInTape').textContent = '—';
    document.getElementById('enigmaOutTape').textContent = '—';
    renderEnigmaRotors();
    renderPlugboard();
  });
  document.getElementById('enigmaCopyKeyBtn').addEventListener('click', () => {
    const key = `UKW-${enigmaState.reflector} | ${enigmaState.rotors.map(r => `${r.type}:${EN_UP[r.pos]}(R${r.ring+1})`).join(' ')}`;
    navigator.clipboard.writeText(key).then(() => showToast('Ключ Энигмы скопирован'));
  });

  
  function getCatIcon(type) {
    if (type === 'hash') return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg>';
    if (type === 'wave') return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/></svg>';
    if (type === 'bars') return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>';
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>';
  }

  function renderCatalogue(filter = '') {
    const grid = document.getElementById('catalogueGrid');
    grid.innerHTML = '';
    const q = filter.toLowerCase();
    CIPHERS.filter(c => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)).forEach(c => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'cat-row';
      row.innerHTML = `
        <span class="cat-id">${c.code}</span>
        <span class="cat-name">${c.name}</span>
        <span class="cat-meta">${c.meta}</span>
        <span class="cat-mark">${getCatIcon(c.icon)}</span>
      `;
      row.addEventListener('click', () => {
        currentCipherId = c.id;
        cipherSelect.value = c.id;
        updateOptionsVisibility();
        runCipher();
        switchView('cipher');
      });
      grid.appendChild(row);
    });
  }
  document.getElementById('catSearch').addEventListener('input', e => renderCatalogue(e.target.value));

  
  updateOptionsVisibility();
  runCipher();
  runDetect();
  renderEnigmaRotors();
  renderEnigmaBoards();
  renderPlugboard();
  renderCatalogue();
})();
