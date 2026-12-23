import fs from 'fs';
import path from 'path';
import { getDatabase } from '../src/db/core/dbInit';
import { getAllBusinessPartners } from '../src/db/sqlite';

import type {
  StagingMasterRow,
  StagingAddressRow,
  StagingContactRow,
  StagingReviewRow,
  CustomerStagingPayload
} from '../src/types/customerStaging';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = '';
      } else if (ch !== '\r') {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

const CORPORATE_KEYWORD_RE =
  /(有限公司|股份有限公司|\(股\)公司|（股）公司|工程行|企業社|土木包工業|建設|營造|營建機構|工廠|農會|合作社|合作農場|牧場|畜牧場|養豬|屠宰場|碾米|事務所|基金會|學會|委員會|幼兒園|長照|照顧中心|公所|宮|廟|保養廠|輪胎行|汽車服務|汽車材料|資源回收|環保場|飼料行|電器行|電腦行|建材行|農機行|農產行|素食行|食品廠|食品|生技|科技|工業|重工|能源|實業|國際|開發|貿易|企業|機械|門窗|玻璃|金屬|鋼鐵|塑膠|橡膠|纖維|織造|紙業|油脂|豆菓|藥|超[市商]|花店|茶具|早餐|鵝肉|小吃部|餐廳|砂石|加油站|清運行|鋁門窗|冷鏈|帆布|花生|美工社|文創|行銷|地產|投資|裝修|保險|理賠|顧問)/;

function isCompanyName(name: string): boolean {
  if (!name) return false;
  return CORPORATE_KEYWORD_RE.test(name);
}

function normalizeTaiwanAddress(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/台北縣/g, '新北市')
    .replace(/臺北縣/g, '新北市')
    .replace(/新店市/g, '新店區')
    .replace(/泰山鄉/g, '泰山區')
    .replace(/桃園縣/g, '桃園市')
    .replace(/楊梅市/g, '楊梅區')
    .replace(/龍潭鄉/g, '龍潭區')
    .replace(/蘆竹鄉/g, '蘆竹區')
    .replace(/台中縣/g, '臺中市')
    .replace(/台南縣/g, '臺南市')
    .replace(/高雄縣/g, '高雄市')
    .trim();
}

function inferAreaCodeFromAddress(addr: string): string {
  if (/雲林|斗六|斗南|虎尾|土庫|麥寮|二崙|西螺|大埤|元長|褒忠|東勢|台西|四湖|口湖|水林|北港|林內|古坑|莿桐|嘉義|大林|民雄|水上|梅山|太保|六腳|義竹/.test(addr)) return '05';
  if (/台中|臺中|彰化|南投|二林|大城|北斗|和美|福興|秀水|埔心|竹塘|竹山|大里|烏日|霧峰|南屯|西屯|北屯|大甲|太平/.test(addr)) return '04';
  if (/台南|臺南|新營|仁德/.test(addr)) return '06';
  if (/高雄|岡山|仁武|大寮|鳳山|小港|三民|苓雅|前鎮|橋頭|前金|林園/.test(addr)) return '07';
  if (/台北|臺北|新北|汐止|新店|三重|土城|中和|林口|板橋|泰山/.test(addr)) return '02';
  if (/桃園|楊梅|龍潭|蘆竹|中壢|龜山|新竹|竹北|宜蘭/.test(addr)) return '03';
  if (/屏東/.test(addr)) return '08';
  return '';
}

function normalizePhoneDigits(raw: string, areaHint = ''): { digits: string; ext: string } {
  let s = raw.trim();
  if (!s) return { digits: '', ext: '' };
  let ext = '';
  const extMatch = s.match(/(?:#|轉|分機|\/)(\d{2,5})\b/);
  if (extMatch) {
    ext = extMatch[1];
    s = s.replace(extMatch[0], '').trim();
  }
  const digits = s.replace(/\D/g, '');
  if (!digits) return { digits: '', ext };
  if (/^09\d{8}$/.test(digits)) return { digits, ext };
  if (/^0[2-8]\d{7,8}$/.test(digits)) return { digits, ext };
  if (/^0800\d{6}$/.test(digits)) return { digits, ext };
  if (digits.length === 7 && areaHint) return { digits: `${areaHint}${digits}`, ext };
  return { digits, ext };
}

function extractMobiles(raw: string): string[] {
  const matches = raw.match(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/g) || [];
  return [...new Set(matches.map(m => m.replace(/\D/g, '')))];
}

function extractLandlines(raw: string, areaHint: string): Array<{ phone: string; ext: string }> {
  const out: Array<{ phone: string; ext: string }> = [];
  const fullRe = /\(?0[2-8]\)?[-\s]?\d{3,4}[-\s]?\d{3,4}(?:\s*(?:#|\/|轉|分機)\s*\d{2,5})?/g;
  const fullMatches = raw.match(fullRe) || [];
  const usedRanges = new Set<string>();
  for (const m of fullMatches) {
    const parsed = normalizePhoneDigits(m, areaHint);
    if (parsed.digits) {
      out.push(parsed);
      usedRanges.add(parsed.digits.slice(-7));
    }
  }
  // 補抓 7 碼無區碼市話（如 532-1133、662-6583、597-0970）
  if (areaHint) {
    const shortRe = /(?<!\d)\d{3}[-\s]?\d{4}(?:\s*(?:#|\/|轉|分機)\s*\d{2,5})?(?!\d)/g;
    const shortMatches = raw.match(shortRe) || [];
    for (const m of shortMatches) {
      const cleaned = m.replace(/\D/g, '').slice(0, 7);
      if (cleaned.startsWith('09') || usedRanges.has(cleaned)) continue;
      const parsed = normalizePhoneDigits(m, areaHint);
      if (parsed.digits && parsed.digits.length >= 9) {
        out.push(parsed);
        usedRanges.add(cleaned);
      }
    }
  }
  return out;
}

function extractEmails(raw: string): string[] {
  const compact = raw.replace(/\s*@\s*/g, '@');
  const matches = compact.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  return [...new Set(matches)];
}

function inferRoleType(text: string): 'SALES' | 'PRIMARY' | 'FINANCE' | 'ENGINEERING' | 'OTHER' {
  if (/業務/.test(text)) return 'SALES';
  if (/會計|帳款|財|總務|出納/.test(text)) return 'FINANCE';
  if (/廠長|工務|主任|工程師|技師|課長|組長|設計師|建築師|老師傅|副廠/.test(text)) return 'ENGINEERING';
  if (/採購/.test(text)) return 'PRIMARY';
  if (/代書|跑照|弟|兄|哥|妹|太太|兒子|女兒|父親|老闆娘|特助/.test(text)) return 'OTHER';
  return 'PRIMARY';
}

function splitCompanyNames(rawName: string): { names: string[]; extraNote: string } {
  const extraNotes: string[] = [];
  let text = rawName.replace(/\r/g, '').trim();

  // Handle parenthetical notes that aren't (股)
  const noteHints = text.match(/\(?(?:陳紀綸的客人|公司已更名|原華崗|租僑保廠房|李麟兒子|周永富介紹|周其田妹妹|林進福的兒子|林金福兒子|耳朵不好[^)]*|模板工程|太陽能光電|高興|養護型|斗南舊社\(屏東\)|黑人|老六|福哥)\)?/g);
  if (noteHints) {
    for (const nh of noteHints) {
      extraNotes.push(nh.replace(/[()]/g, '').trim());
    }
  }

  // Known explicit non-split names
  if (
    /^聯福米廠-行政院農業委員會委託倉庫$/.test(text) ||
    /^順發油脂-椿野山茶花$/.test(text) ||
    /^光璧企業\(股\)公司-(斗六廠|雲科廠)$/.test(text) ||
    /^彰化大城-/.test(text) ||
    /^斗六市調解委員會\/陳岐峯$/.test(text) ||
    /^和園人造花-房東張金木$/.test(text) ||
    /^勇伯汽車-廢車拖吊處理$/.test(text) ||
    /^新富汽機車材料資源環保場$/.test(text) ||
    /^弘松工程有限公司$/.test(text) ||
    /^杰燊國際有限公司-斗南$/.test(text) ||
    /^昇暉企業社-工廠租賃$/.test(text) ||
    /^周振德-營管服務$/.test(text) ||
    /^郭慶成\/郭王玉美$/.test(text) ||
    /^李國銘-豬舍廢水區/.test(text) ||
    /^謝朝安-元素早餐$/.test(text) ||
    /^奇利牧場-吳宗銘$/.test(text)
  ) {
    return { names: [text.replace(/\n+/g, ' ').trim()], extraNote: extraNotes.join('；') };
  }

  // Split by newline first
  let parts = text
    .split(/\n+/)
    .map(p => p.trim())
    .filter(Boolean);

  // Also split inline space/slash-separated multiple corporate entities
  const expanded: string[] = [];
  for (const part of parts) {
    // Strip trailing pure remark line
    if (/^\(.*\)$/.test(part) || /^(陳紀綸的客人|周永富介紹)$/.test(part)) {
      extraNotes.push(part.replace(/[()]/g, '').trim());
      continue;
    }
    // Check slash between two company names like 台清工程行/超清工程行
    if (part.includes('/') && part.split('/').every(s => isCompanyName(s.trim()))) {
      expanded.push(...part.split('/').map(s => s.trim()).filter(Boolean));
      continue;
    }
    // Space-separated corporate names (e.g. "英發全球企業股份有限公司 全勝國際企業股份有限公司")
    const tokens = part.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      const grouped: string[] = [];
      let buf = '';
      for (const tok of tokens) {
        buf = buf ? `${buf} ${tok}` : tok;
        // If buf ends with a corporate suffix AND next token looks like a fresh entity name
        if (
          /(股份有限公司|\(股\)公司|有限公司|工程行|企業社|土木包工業|木材行|加油站\(股\)公司|清運行|砂石公司|海鮮餐廳|製油工廠|長壽俱樂部|信用部|農會|鋁門窗|電子有限公司|牧場|廠|行)$/.test(
            tok
          ) &&
          !tok.startsWith('(')
        ) {
          grouped.push(buf.trim());
          buf = '';
        }
      }
      if (buf.trim()) {
        if (grouped.length > 0 && !isCompanyName(buf)) {
          grouped[grouped.length - 1] += ` ${buf.trim()}`;
        } else {
          grouped.push(buf.trim());
        }
      }
      // Only accept space split if every piece looks like a valid distinct entity (avoid splitting "陳傳旺 ...")
      if (grouped.length > 1 && grouped.every(g => g.length >= 4 && isCompanyName(g))) {
        expanded.push(...grouped);
        continue;
      }
    }
    expanded.push(part);
  }

  // Clean trivial prefixes on split names
  const finalNames = expanded
    .map(n => n.replace(/^(公司已更名|陳紀綸的客人|周永富介紹)$/, '').trim())
    .filter(n => n && !/^\(.*\)$/.test(n));

  return { names: finalNames.length > 0 ? finalNames : [text.replace(/\n+/g, ' ')], extraNote: extraNotes.join('；') };
}

function extractTaxEntries(rawTax: string): Array<{ tax: string; label?: string }> {
  const results: Array<{ tax: string; label?: string }> = [];
  if (!rawTax) return results;
  // Pattern: "標籤1234-5678" or "1234-5678(標籤)"
  const re = /(?:([\u4e00-\u9fa5]{2,8})\s*)?(\d{4}[-\s]?\d{4})(?:\s*\(([\u4e00-\u9fa5]{1,8})\))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawTax)) !== null) {
    const tax = m[2].replace(/\D/g, '');
    if (tax.length === 8) {
      results.push({ tax, label: (m[1] || m[3] || '').trim() || undefined });
    }
  }
  return results;
}

function splitAddresses(rawAddr: string, rawZip: string): Array<{
  label: string;
  addressType: 'CONTACT' | 'REGISTERED' | 'FACTORY' | 'OFFICE' | 'BILLING' | 'SITE' | 'HISTORICAL';
  postalCode: string;
  fullAddress: string;
  notes: string;
}> {
  if (!rawAddr) return [];
  const zips = (rawZip.match(/\d{3}(?:-\d{2})?|\d{5}/g) || []).map(z => z.replace(/-/g, ''));
  let text = normalizeTaiwanAddress(rawAddr.replace(/\n+/g, ' | '));

  // Detect embedded labels like 公司:, 工廠:, 1廠:, 2廠:, 門市:, 稅籍:, 宅:, 新址:, 舊址:, 聯絡處:, 會計:, 發票:, 發票寄:
  const labelSplit = text
    .split(/\s*\|\s*|\s+(?=(?:公司|工廠|1廠|2廠|門市|地址|稅籍|聯絡處|會計|發票寄?|新址|舊址|台北廠|宅|社|廠)\s*[:：])|\s+(?=(?:\d{3}\s*)?(?:台北市|臺北市|新北市|桃園市|新竹市|新竹縣|苗栗縣|台中市|臺中市|彰化縣|南投縣|雲林縣|嘉義市|嘉義縣|台南市|臺南市|高雄市|屏東縣|宜蘭縣|花蓮縣|台東縣|臺東縣|金門縣))/)
    .map(s => s.trim())
    .filter(Boolean);

  return labelSplit.map((chunk, idx) => {
    let notes = '';
    let label = idx === 0 ? '聯絡通訊住址' : `其他聯絡據點 #${idx + 1}`;
    let addressType: 'CONTACT' | 'REGISTERED' | 'FACTORY' | 'OFFICE' | 'BILLING' | 'SITE' | 'HISTORICAL' = idx === 0 ? 'CONTACT' : 'OFFICE';

    const prefixMatch = chunk.match(/^(公司|工廠|1廠|2廠|門市|地址|稅籍|聯絡處|會計|發票寄?|新址|舊址|台北廠|宅|社|廠)\s*[:：]\s*/);
    if (prefixMatch) {
      const p = prefixMatch[1];
      chunk = chunk.slice(prefixMatch[0].length).trim();
      label = p === '地址' ? '工廠/主要地址' : p;
      if (/廠/.test(p)) addressType = 'FACTORY';
      else if (/舊址/.test(p)) addressType = 'HISTORICAL';
      else if (/發票|會計|稅籍/.test(p)) addressType = 'BILLING';
      else if (/聯絡處|門市|公司|社/.test(p)) addressType = 'OFFICE';
    }

    if (/貨櫃/.test(chunk)) {
      label = '工地貨櫃';
      addressType = 'SITE';
    } else if (/郵寄/.test(chunk)) {
      notes = '郵寄地址';
      if (label.startsWith('地址據點')) label = '郵寄地址';
    } else if (/倉庫/.test(chunk)) {
      label = '倉庫';
      addressType = 'FACTORY';
    } else if (/工廠/.test(chunk)) {
      if (label.startsWith('地址據點')) label = '工廠';
      addressType = 'FACTORY';
    } else if (/發票|稅籍/.test(chunk)) {
      addressType = 'BILLING';
    }

    let postalCode = zips[idx] || (idx === 0 ? zips[0] : '') || '';
    const inlineZip = chunk.match(/^(\d{3,5})\s*(?=[\u4e00-\u9fa5])/);
    if (inlineZip) {
      postalCode = inlineZip[1];
      chunk = chunk.slice(inlineZip[0].length).trim();
    }

    return {
      label,
      addressType,
      postalCode,
      fullAddress: chunk,
      notes
    };
  });
}

function cleanPersonName(raw: string): { name: string; title: string; notes: string } {
  let s = raw.trim();
  const notes: string[] = [];
  let title = '';

  const parenMatches = s.match(/\([^)]*\)|（[^）]*）/g) || [];
  for (const pm of parenMatches) {
    notes.push(pm.slice(1, -1).trim());
    s = s.replace(pm, '').trim();
  }

  // Known titles
  const titleRe = /(執行董事|副總經理|總經理|董事長|副董|副總裁|副總|理事長|理事主席|主任委員|總幹事|主委|鄉長|副廠長|廠長|管理部副理|業務經理|業務|工務主任|特助\.土木技師|特助|一級專員|建築師|代書|跑照|執行長|經理|副理|課長|組長|店長|設計|設計師|會計|採購助理|採購|總務課長|總務|工程師|工務|財|董事|董|師娘|老師傅|場長|小老闆)/g;
  const tm = s.match(titleRe);
  if (tm) {
    title = [...new Set(tm)].join('/');
    s = s.replace(titleRe, '').replace(/[-:：/／\s]+/g, ' ').trim();
  }

  // Strip stray numbers/emails
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '').replace(/ID:\w+/gi, '').replace(/\d{3,}/g, '').trim();
  s = s.replace(/^[-:/／\s]+|[-:/／\s]+$/g, '').trim();

  if (/過世|歿/.test(raw)) {
    notes.push('原表註記已故/過世');
    s = s.replace(/過世|歿/g, '').trim();
  }

  return { name: s, title, notes: notes.join('；') };
}

function normalizeVendorNameForMatch(name: string): string {
  return name
    .replace(/[\s()（）]/g, '')
    .replace(/股份有限公司|股公司|有限公司/g, '')
    .trim();
}

(async () => {
  await getDatabase();
  const existingPartners = getAllBusinessPartners();
  const existingByTax = new Map(
    existingPartners
      .filter(p => p.taxId)
      .map(p => [p.taxId!.replace(/\D/g, ''), p])
  );
  const existingByNormName = new Map(
    existingPartners.map(p => [normalizeVendorNameForMatch(p.name), p])
  );

  const raw = fs.readFileSync('public/assets/aistudio/______7140f672', 'utf8');
  const rows = parseCsv(raw);
  const data = rows.slice(2).filter(r => r.some(c => c));

  const masters: StagingMasterRow[] = [];
  const addresses: StagingAddressRow[] = [];
  const contacts: StagingContactRow[] = [];
  const reviews: StagingReviewRow[] = [];

  let keySeq = 1;
  let groupSeq = 1;

  // Track seen tax IDs across the file for duplicate alerts
  const seenTaxInCsv = new Map<string, string>();
  const duplicateRowGroups = [
    { match: /光璧/, msg: '與 #36/#37/#38 光璧企業為同一公司之總部／斗六廠／雲科廠，建議合併為 1 家主檔＋3 個廠區。' },
    { match: /新樂園老人/, msg: '與 #184/#244 同統編 45693739（新樂園長照中心），建議核對是否併為單一主檔。' },
    { match: /李大祥/, msg: '#135「李大祥經理」為 #134「鍾慶科技開發(股)公司」之聯絡經理，建議併入 #134 聯絡人。' },
    { match: /振東營造/, msg: '#127 振東營造與 #29（無名列，許啟謀 0935-547679）同負責人同電話，建議核對合併。' },
    { match: /台全飼料行/, msg: '#14 台全飼料行與 #15（林樹林-弟/林柏宏）疑為相關聯絡人，建議核對。' }
  ];

  for (const r of data) {
    const [origSeq, rawName = '', rawTax = '', rawRep = '', rawRepMob = '', rawCp = '', rawCpMob = '', rawTel1 = '', rawTel2 = '', rawFax = '', rawZip = '', rawAddr = ''] = r;
    const rawSnippet = `${origSeq || '-'} | ${rawName.replace(/\n/g, '/')} | ${rawTax.replace(/\n/g, '/')} | ${rawRep.replace(/\n/g, '/')} | ${rawCp.replace(/\n/g, '/')}`.slice(0, 140);

    // Handle rows with empty company name or bare location label (e.g. "斗南-", "斗南") -> use rep/contact name
    let effectiveRawName = rawName.trim();
    if (!effectiveRawName) {
      const cleanedFallback = cleanPersonName(rawRep.split('\n')[0] || rawCp.split('\n')[0] || `未命名客戶_${origSeq}`);
      effectiveRawName = cleanedFallback.name || `未命名客戶_${origSeq}`;
    } else if (/^(斗南|斗六|虎尾|土庫|麥寮|二崙|西螺|大埤|元長|褒忠|東勢|台西|大城|彰化大城)-?$/.test(effectiveRawName)) {
      const repHint = cleanPersonName(rawRep.split('\n')[0] || rawCp.split('\n')[0] || '').name;
      if (repHint) effectiveRawName = `${effectiveRawName.replace(/-$/, '')}-${repHint}`;
    }

    const { names: splitNames, extraNote: nameExtraNote } = splitCompanyNames(effectiveRawName);
    const taxEntries = extractTaxEntries(rawTax);
    const parsedAddresses = splitAddresses(rawAddr, rawZip);
    const primaryAddr = parsedAddresses[0];
    const areaHint = inferAreaCodeFromAddress(rawAddr + ' ' + rawName);
    const emails = extractEmails(r.join(' '));
    const tel1List = extractLandlines(rawTel1, areaHint);
    const tel2List = extractLandlines(rawTel2, areaHint);
    const faxList = extractLandlines(rawFax, areaHint);

    // Garbage tax ID leftovers (notes/people mistakenly put in tax column)
    const taxLeftoverNote =
      rawTax &&
      !/^(\d{4}[-\s]?\d{4}|\d{8}|[\s\n\d\-\u4e00-\u9fa5()]+)$/.test(rawTax.trim())
        ? `原統編欄文字：${rawTax.replace(/\n+/g, ' / ')}`
        : rawTax && taxEntries.length === 0
        ? `原統編欄文字：${rawTax.replace(/\n+/g, ' / ')}`
        : '';
    const taiwanIdMatch = rawTax.match(/[A-Z]\d{9}/);

    const isMultiEntity = splitNames.length > 1;
    const groupCode = isMultiEntity ? `CG-${String(groupSeq++).padStart(3, '0')}` : '';

    // Map tax IDs to each split company name (respecting explicit labels so labeled tax IDs never leak onto row[0])
    const assignedTaxes: string[] = splitNames.map((n, idx) => {
      if (taxEntries.length === 0) return '';
      const matched = taxEntries.find(te => te.label && n.includes(te.label));
      if (matched) return matched.tax;
      if (taxEntries.length === splitNames.length) {
        const candidate = taxEntries[idx];
        // If labeled for a different name in this row, don't misassign
        if (candidate.label && !n.includes(candidate.label) && splitNames.some(other => other.includes(candidate.label!))) {
          return '';
        }
        return candidate.tax;
      }
      if (idx === 0 && taxEntries.length === 1) {
        const only = taxEntries[0];
        if (only.label && !n.includes(only.label) && splitNames.some(other => other.includes(only.label!))) {
          return '';
        }
        return only.tax;
      }
      return '';
    });

    // Build contacts list once for the row (attach to primary entity if multi-company)
    const rowContacts: Omit<StagingContactRow, 'importKey' | 'companyName'>[] = [];
    const repMobiles = extractMobiles(rawRepMob);
    const cpMobiles = extractMobiles(rawCpMob);
    const tel2Mobiles = extractMobiles(rawTel2);

    // Rep line(s): first clean name goes to representative field; additional lines go to contacts
    const repLines = rawRep
      .split(/\n+/)
      .map(s => s.trim())
      .filter(Boolean);
    const primaryRepCleaned = repLines.length > 0 ? cleanPersonName(repLines[0]) : { name: '', title: '', notes: '' };
    const repNameOnly = primaryRepCleaned.name;

    // Contact person(s)
    const cpLines = rawCp
      .split(/\n+/)
      .map(s => s.trim())
      .filter(Boolean);
    cpLines.forEach((line, idx) => {
      const cleaned = cleanPersonName(line);
      if (!cleaned.name && !cleaned.title) return;
      const lineEmails = extractEmails(line);
      const lineMobs = extractMobiles(line);
      const lineTel = extractLandlines(line, areaHint)[0];
      rowContacts.push({
        name: cleaned.name || cleaned.title || '聯絡窗口',
        roleType: inferRoleType(line + ' ' + rawCpMob),
        title: cleaned.title,
        branchLabel: '',
        mobile: lineMobs[0] || cpMobiles[idx] || (idx === 0 && cpMobiles.length === 1 ? cpMobiles[0] : ''),
        phone: lineTel?.phone || '',
        extension: lineTel?.ext || (line.match(/#(\d+)/)?.[1] || ''),
        email: lineEmails[0] || '',
        notes: cleaned.notes
      });
    });

    // If rawRepMob has a mobile not yet assigned to any contact, add a contact entry for rep if rep is present
    if (repNameOnly && (repMobiles.length > 0 || primaryRepCleaned.notes || primaryRepCleaned.title)) {
      rowContacts.unshift({
        name: repNameOnly,
        roleType: inferRoleType(repLines[0] || ''),
        title: primaryRepCleaned.title || '負責人',
        branchLabel: '',
        mobile: repMobiles[0] || '',
        phone: '',
        extension: '',
        email: '',
        notes: [primaryRepCleaned.notes, repMobiles.length > 1 ? `其他手機：${repMobiles.slice(1).join(' / ')}` : '']
          .filter(Boolean)
          .join('；')
      });
    }

    // If someone is jammed in rawTel2 (e.g. "採購助理 王素怡 03-4702008/224")
    if (rawTel2 && /[\u4e00-\u9fa5]{2,}/.test(rawTel2) && !/^(\d|廠|住|二崙|工廠)/.test(rawTel2.trim())) {
      const cleaned = cleanPersonName(rawTel2.replace(/\n+/g, ' '));
      const t2Phone = tel2List[0];
      rowContacts.push({
        name: cleaned.name || '其他窗口',
        roleType: inferRoleType(rawTel2),
        title: cleaned.title,
        branchLabel: '',
        mobile: tel2Mobiles[0] || '',
        phone: t2Phone?.phone || '',
        extension: t2Phone?.ext || '',
        email: '',
        notes: '原位於表格「電話2」欄，已自動抽出'
      });
    }

    // If rawCpMob had text like "業務-張卿虹" or "怡婷" or "會計 05-5973129"
    if (rawCpMob && /[\u4e00-\u9fa5]{2,}/.test(rawCpMob) && !rawCp.includes(rawCpMob.trim())) {
      const extraMobs = extractMobiles(rawCpMob);
      const extraTels = extractLandlines(rawCpMob, areaHint);
      const cleaned = cleanPersonName(rawCpMob.replace(/\n+/g, ' '));
      if (cleaned.name || cleaned.title) {
        rowContacts.push({
          name: cleaned.name || cleaned.title,
          roleType: inferRoleType(rawCpMob),
          title: cleaned.title,
          branchLabel: '',
          mobile: extraMobs[0] || '',
          phone: extraTels[0]?.phone || '',
          extension: extraTels[0]?.ext || '',
          email: '',
          notes: '原位於表格「聯絡人行動」欄，已自動抽出'
        });
      }
    }

    const rowKeys: string[] = [];
    const baseKeyPrefix = `CUST-${String(keySeq).padStart(3, '0')}`;

    splitNames.forEach((companyName, idx) => {
      const importKey = `CUST-${String(keySeq++).padStart(3, '0')}`;
      rowKeys.push(importKey);

      const cleanTax = assignedTaxes[idx] || (taiwanIdMatch && idx === 0 ? taiwanIdMatch[0] : '');
      const isCorp = isCompanyName(companyName);
      const entityType: StagingMasterRow['entityType'] = isCorp ? 'COMPANY' : 'NATURAL_PERSON';

      // Match existing 576 vendors (tax ID first, then normalized name)
      const matchedByTax = cleanTax.length === 8 ? existingByTax.get(cleanTax) : undefined;
      const matchedByName = !matchedByTax ? existingByNormName.get(normalizeVendorNameForMatch(companyName)) : undefined;
      const matchedVendor = matchedByTax || matchedByName;

      const roleAction: StagingMasterRow['roleAction'] = matchedVendor ? 'UPGRADE_BOTH' : 'NEW_CUSTOMER';
      const overlapMatchType: StagingMasterRow['overlapMatchType'] = matchedVendor
        ? matchedByTax
          ? 'TAX_EXACT'
          : 'NAME_ONLY'
        : '';
      const taxIdStatus: StagingMasterRow['taxIdStatus'] =
        cleanTax.length === 8 || cleanTax.length === 10
          ? 'OK'
          : entityType === 'NATURAL_PERSON'
          ? 'NATURAL_PERSON_EXEMPT'
          : 'MISSING_COMPANY_TAX';

      const flags: string[] = [];
      if (matchedVendor) {
        flags.push(
          matchedByTax ? '與既有合作廠商重疊(統編相符)' : '與既有合作廠商同名(待核對)'
        );
      }
      if (isMultiEntity) flags.push(`體系拆分(${groupCode})`);
      if (taxIdStatus === 'MISSING_COMPANY_TAX') flags.push('缺統編');
      if (taxLeftoverNote) flags.push('統編欄雜訊');
      if (/過世|歿|耳朵不好/.test(rawRep + rawCp)) flags.push('特殊備註');
      if (!rawRep && !rawRepMob && !rawCp && !rawCpMob && !rawTel1 && !rawTel2 && !rawFax) flags.push('缺聯絡方式');

      const contactPersonSummary = rowContacts
        .filter(c => c.title !== '負責人' || c.name !== repNameOnly || rowContacts.length === 1)
        .map(c => {
          const role =
            c.roleType === 'SALES'
              ? '業務'
              : c.roleType === 'FINANCE'
              ? '會計'
              : c.roleType === 'ENGINEERING'
              ? '工務/廠長'
              : '';
          const phoneBit = [c.mobile, c.phone ? `${c.phone}${c.extension ? `#${c.extension}` : ''}` : '']
            .filter(Boolean)
            .join('/');
          const titleBit = c.title || role;
          return `${c.name}${titleBit ? `(${titleBit})` : ''}${phoneBit ? ` ${phoneBit}` : ''}`;
        })
        .join('；');

      const masterNotes = [
        nameExtraNote,
        isMultiEntity ? `原列 #${origSeq || '未編'} 含多家公司，已拆分並綁定集團 ${groupCode}` : '',
        taxLeftoverNote,
        !isCorp && !rawName ? '原表無公司名稱，已以人名列為自然人業主' : '',
        rawTel1 && /~|\/|\s/.test(rawTel1) ? `原電話1：${rawTel1.replace(/\n+/g, ' / ')}` : '',
        rawFax && /[\u4e00-\u9fa5]/.test(rawFax) ? `原傳真欄備註：${rawFax.replace(/\n+/g, ' / ')}` : '',
        rawAddr && /草嶺山莊/.test(rawAddr) ? `備註：${rawAddr.replace(/\n+/g, ' ')}` : ''
      ]
        .filter(Boolean)
        .join('；');

      masters.push({
        importKey,
        groupCode,
        origSeq: origSeq || '(空白)',
        name: companyName,
        aliasOrNote: nameExtraNote,
        roleAction,
        overlapMatchType,
        existingBpCode: matchedVendor?.bpCode || '',
        existingPartnerId: matchedVendor?.id || '',
        existingVendorName: matchedVendor?.name || '',
        entityType,
        taxId: cleanTax,
        taxIdStatus,
        representative: isCorp ? repNameOnly : repNameOnly || companyName,
        contactPersonSummary,
        companyPhone: tel1List[0]?.phone || '',
        companyFax: faxList[0]?.phone || '',
        email: emails[0] || '',
        zipCode: primaryAddr?.postalCode || rawZip.replace(/\D/g, '').slice(0, 5),
        primaryAddress: primaryAddr?.fullAddress || '',
        businessStatus: /公司已更名/.test(rawName) ? 'CHECK_STATUS' : 'ACTIVE',
        notes: masterNotes,
        reviewFlag: flags.join('、'),
        registryStatus: entityType === 'NATURAL_PERSON' ? 'SKIPPED_NATURAL_PERSON' : 'NOT_FOUND',
        registryCompanyName: '',
        registryTaxId: '',
        registryRepresentative: '',
        registryBusinessStatus: '',
        registryAddress: '',
        registryCapital: '',
        registrySource: '',
        registryNote: '',
        rawSeq: origSeq,
        rawCompanyName: rawName,
        rawTaxId: rawTax,
        rawRepresentative: rawRep,
        rawRepMobile: rawRepMob,
        rawContactPerson: rawCp,
        rawContactMobile: rawCpMob,
        rawPhone1: rawTel1,
        rawPhone2: rawTel2,
        rawFax: rawFax,
        rawZip: rawZip,
        rawAddress: rawAddr
      });

      // Attach addresses & contacts to all split records only for first entity (to avoid N-times duplication in review),
      // while clearly noting shared group code. If single entity, attach directly.
      if (idx === 0) {
        parsedAddresses.forEach((ad, aIdx) => {
          addresses.push({
            importKey,
            companyName,
            branchLabel: ad.label,
            addressType: ad.addressType,
            postalCode: ad.postalCode,
            fullAddress: ad.fullAddress,
            phone: aIdx === 0 ? tel1List[0]?.phone || '' : tel1List[aIdx]?.phone || '',
            fax: aIdx === 0 ? faxList[0]?.phone || '' : faxList[aIdx]?.phone || '',
            notes: ad.notes
          });
        });

        rowContacts.forEach(c => {
          contacts.push({
            importKey,
            companyName,
            ...c
          });
        });
      }

      // Track reviews
      if (matchedVendor) {
        reviews.push({
          origSeq: origSeq || '(空白)',
          importKey,
          category: '與現有廠商重疊(升級雙重身分)',
          companyName,
          detail: `對照既有廠商「${matchedVendor.name}」（${matchedVendor.bpCode}${matchedVendor.taxId ? ` / ${matchedVendor.taxId}` : ''}），比對方式：${matchedByTax ? '統一編號完全相符' : '公司名稱相符'}。`,
          suggestion: '匯入時直接將既有廠商升級為 BOTH（業主兼廠商），補齊客戶端電話與窗口，不新增重複筆。',
          rawSnippet
        });
      }

      if (cleanTax.length === 8) {
        const prevKey = seenTaxInCsv.get(cleanTax);
        if (prevKey && prevKey !== importKey) {
          reviews.push({
            origSeq: origSeq || '(空白)',
            importKey,
            category: '同公司分列/重複提醒',
            companyName,
            detail: `統編 ${cleanTax} 與先前記錄 ${prevKey} 重複。`,
            suggestion: '請確認是否為同一家公司重複建檔，或分拆錯置。',
            rawSnippet
          });
        } else {
          seenTaxInCsv.set(cleanTax, importKey);
        }
      }

      if (taxIdStatus === 'MISSING_COMPANY_TAX') {
        reviews.push({
          origSeq: origSeq || '(空白)',
          importKey,
          category: '公司缺統一編號',
          companyName,
          detail: isMultiEntity
            ? `原列共 ${splitNames.length} 家公司，僅取得 ${taxEntries.length} 組統編，此筆尚未配對到統編。`
            : '公司／行號欄位未填寫 8 碼統一編號。',
          suggestion: '匯入前可依公司名稱補查統編，或暫留空白後續補登。',
          rawSnippet
        });
      }
    });

    if (isMultiEntity) {
      reviews.push({
        origSeq: origSeq || '(空白)',
        importKey: rowKeys.join(', '),
        category: '一列多家拆分(同集團)',
        companyName: splitNames.join(' / '),
        detail: `原表格將 ${splitNames.length} 家公司寫在同一列，已拆分為獨立主檔並共用集團代碼 ${groupCode}；地址與聯絡人暫掛於首家 ${splitNames[0]}（${baseKeyPrefix}）。`,
        suggestion: '請檢視各公司是否需個別指派不同統編、地址或主要窗口。',
        rawSnippet
      });
    }

    if (!rawRep && !rawRepMob && !rawCp && !rawCpMob && !rawTel1 && !rawTel2 && !rawFax) {
      reviews.push({
        origSeq: origSeq || '(空白)',
        importKey: rowKeys[0],
        category: '資料極簡/缺聯絡方式',
        companyName: splitNames[0],
        detail: '該列無電話、手機、傳真與聯絡窗口資料。',
        suggestion: '請確認是否保留或併入母公司／略過匯入。',
        rawSnippet
      });
    }

    for (const d of duplicateRowGroups) {
      if (d.match.test(rawName + rawRep + rawCp)) {
        reviews.push({
          origSeq: origSeq || '(空白)',
          importKey: rowKeys[0],
          category: '同公司分列/重複提醒',
          companyName: splitNames[0],
          detail: d.msg,
          suggestion: '請於檢視試算表時確認合併方式。',
          rawSnippet
        });
      }
    }

    if (taxLeftoverNote || /過世|歿|耳朵不好/.test(rawRep + rawCp) || (rawFax && /[\u4e00-\u9fa5]/.test(rawFax))) {
      reviews.push({
        origSeq: origSeq || '(空白)',
        importKey: rowKeys[0],
        category: '欄位雜訊/特殊備註',
        companyName: splitNames[0],
        detail: [taxLeftoverNote, rawFax && /[\u4e00-\u9fa5]/.test(rawFax) ? `傳真欄含文字：${rawFax.replace(/\n+/g, ' ')}` : '', /過世|歿|耳朵不好/.test(rawRep + rawCp) ? '含已故／聯絡方式提醒備註' : ''].filter(Boolean).join('；'),
        suggestion: '已保留於主檔或聯絡人備註欄，避免污染核心欄位。',
        rawSnippet
      });
    }
  }

  const payload: CustomerStagingPayload = {
    generatedAt: new Date().toISOString(),
    sourceFile: '客戶聯絡資料（362 列原始名單）',
    rawRowCount: data.length,
    summary: {
      masterCount: masters.length,
      newCustomerCount: masters.filter(m => m.roleAction === 'NEW_CUSTOMER').length,
      upgradeBothCount: masters.filter(m => m.roleAction === 'UPGRADE_BOTH').length,
      vendorOverlapExactCount: masters.filter(m => m.overlapMatchType === 'TAX_EXACT').length,
      vendorOverlapNameOnlyCount: masters.filter(m => m.overlapMatchType === 'NAME_ONLY').length,
      companyCount: masters.filter(m => m.entityType === 'COMPANY').length,
      naturalPersonCount: masters.filter(m => m.entityType === 'NATURAL_PERSON').length,
      groupCount: groupSeq - 1,
      addressCount: addresses.length,
      contactCount: contacts.length,
      reviewCount: reviews.length,
      missingCompanyTaxCount: masters.filter(m => m.taxIdStatus === 'MISSING_COMPANY_TAX').length,
      registryMatchedByTaxCount: 0,
      registryMatchedByNameCount: 0,
      registryInferredCount: 0,
      registryAmbiguousCount: 0,
      registryNotFoundCount: masters.filter(m => m.entityType === 'COMPANY').length
    },
    masters,
    addresses,
    contacts,
    reviews
  };

  fs.mkdirSync('src/data', { recursive: true });
  fs.writeFileSync('src/data/customerImportStaging.json', JSON.stringify(payload, null, 2), 'utf8');
  console.log('Generated src/data/customerImportStaging.json');
  console.log('Summary:', JSON.stringify(payload.summary, null, 2));
})();
