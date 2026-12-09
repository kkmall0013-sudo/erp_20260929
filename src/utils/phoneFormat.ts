// 台灣電話／手機／傳真號碼自動分段格式化工具

/**
 * 判斷是否為台灣行動電話號碼 (09 開頭)
 */
export function isTaiwanMobilePhone(raw?: string): boolean {
  if (!raw) return false;
  const main = raw.split(/[#分機ext]/i)[0].replace(/\D/g, '');
  return /^09\d{2,}$/.test(main);
}

/**
 * 自動分段台灣市話、傳真與行動電話：
 * - 手機 (09xx): 0953-513597 (4-6 分段，最多 10 碼)
 * - 免付費/4碼區碼 (0800/0809/0826/0836): 0800-xxxxxx
 * - 3碼區碼 (037/049/082/089): 037-xxxxxx
 * - 2碼區碼 (02/03/04/05/06/07/08): 06-2664306 / 02-23456789
 * - 支援保留「#分機」後綴（例：02-23456789#102）
 * - 倒車刪除時不會卡在連字號（只有超過區碼長度才補 `-`）
 */
export function formatTaiwanPhoneInput(raw: string): string {
  if (!raw) return '';

  // 分離分機後綴（支援 `#`、`,`、`分機`、`ext`）
  const hashIdx = raw.indexOf('#');
  const mainRaw = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const extRaw = hashIdx >= 0 ? raw.slice(hashIdx + 1).replace(/[^\d]/g, '') : '';
  const hasHash = hashIdx >= 0;

  const digits = mainRaw.replace(/\D/g, '');
  if (!digits) {
    return hasHash ? `#${extRaw}` : '';
  }

  let formatted = digits;

  if (digits.startsWith('09')) {
    const capped = digits.slice(0, 10);
    formatted = capped.length > 4 ? `${capped.slice(0, 4)}-${capped.slice(4)}` : capped;
  } else if (/^(0800|0809|0826|0836)/.test(digits)) {
    const capped = digits.slice(0, 10);
    formatted = capped.length > 4 ? `${capped.slice(0, 4)}-${capped.slice(4)}` : capped;
  } else if (/^(037|049|082|089)/.test(digits)) {
    const capped = digits.slice(0, 10);
    formatted = capped.length > 3 ? `${capped.slice(0, 3)}-${capped.slice(3)}` : capped;
  } else if (/^0[2345678]/.test(digits)) {
    // 若使用者正要打 037 / 049 / 080 / 082 / 083 / 089 的前 3 碼，先不急著在第 2 碼後加 '-'，避免跳動
    const maybeThreeOrFourPrefix =
      digits === '037' ||
      digits === '049' ||
      digits === '080' ||
      digits === '082' ||
      digits === '083' ||
      digits === '089';

    if (maybeThreeOrFourPrefix) {
      formatted = digits;
    } else {
      const capped = digits.slice(0, 10);
      formatted = capped.length > 2 ? `${capped.slice(0, 2)}-${capped.slice(2)}` : capped;
    }
  } else {
    formatted = digits.slice(0, 12);
  }

  if (hasHash) {
    return `${formatted}#${extRaw}`;
  }
  return formatted;
}

/**
 * 將使用者輸入或已格式化的台灣電話號碼轉為純數字儲存格式：
 * - 例如 '0953-513597' -> '0953513597'
 * - 例如 '06-2664306' -> '062664306'
 * - 若含分機保留 '#分機數字'（例：'02-23456789#102' -> '0223456789#102'）
 * - 輸入階段設定 keepTrailingHash=true 可保留剛輸入的 '#' 避免無法打分機
 */
export function stripTaiwanPhoneForStorage(
  raw?: string,
  keepTrailingHash: boolean = false
): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const normalized = trimmed.replace(/(?:分機|ext\.?|轉)/gi, '#');
  const hashIdx = normalized.indexOf('#');
  const mainPart = (hashIdx >= 0 ? normalized.slice(0, hashIdx) : normalized)
    .replace(/\D/g, '')
    .slice(0, 12);
  const extPart =
    hashIdx >= 0 ? normalized.slice(hashIdx + 1).replace(/\D/g, '').slice(0, 6) : '';

  if (!mainPart && !extPart) {
    return keepTrailingHash && hashIdx >= 0 ? '#' : '';
  }

  if (hashIdx >= 0) {
    if (extPart) return `${mainPart}#${extPart}`;
    return keepTrailingHash ? `${mainPart}#` : mainPart;
  }

  return mainPart;
}

