import fs from 'fs';
import { getDatabase } from '../src/db/core/dbInit';
import { getAllBusinessPartners } from '../src/db/sqlite';
import type {
  CustomerStagingPayload,
  StagingMasterRow
} from '../src/types/customerStaging';

const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (compatible; ERP-CustomerStaging/1.0)'
};

const GCIS_COMPANY_URL =
  'https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6';
const GCIS_BUSINESS_URL =
  'https://data.gcis.nat.gov.tw/od/data/api/426D5542-5F05-43EB-83F9-F1300F14E1F1';
const G0V_SHOW_URL = 'https://company.g0v.ronny.tw/api/show';
const G0V_SEARCH_URL = 'https://company.g0v.ronny.tw/api/search';

const RETRY_MODE = process.argv.includes('--retry-missing');
const CONCURRENCY = RETRY_MODE ? 2 : 4;
const REQUEST_TIMEOUT_MS = RETRY_MODE ? 14000 : 10000;

interface RegistryRecord {
  taxId: string;
  companyName: string;
  representative: string;
  businessStatus: string;
  address: string;
  capital: string;
  source: string;
  rawIsCompany: boolean;
}

const sleep = (ms: number) => new Promise(res => setTimeout(res, ms));

function toHalfWidth(str: string): string {
  return str
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim();
}

function normalizeTextForCompare(s: string): string {
  return toHalfWidth(s)
    .replace(/臺/g, '台')
    .replace(/[\s()（）\-_.,，、。]/g, '')
    .trim();
}

function normalizeCorpSuffix(s: string): string {
  return toHalfWidth(s)
    .replace(/\(股\)公司|（股）公司/g, '股份有限公司')
    .replace(/\(股\)|（股）/g, '股份')
    .trim();
}

function stripBranchSuffix(name: string): string {
  return normalizeCorpSuffix(name)
    .replace(/-(斗六廠|雲科廠|工廠租賃|斗南|台北廠|總部|台中|彰化|嘉義|二廠|一廠|廢水區.*|元素早餐|吳宗銘|房東.*|營管服務|委託倉庫.*|椿野山茶花|廢車拖吊處理)$/g, '')
    .replace(/\s*\([^)]*(?:廠|店|租|更名|原|介紹|兒子|妹妹|養護)[^)]*\)\s*/g, '')
    .trim();
}

function extractCounty(addr: string): string {
  const norm = toHalfWidth(addr).replace(/臺/g, '台');
  const m = norm.match(/(台北市|新北市|桃園市|台中市|台南市|高雄市|基隆市|新竹市|嘉義市|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義縣|屏東縣|宜蘭縣|花蓮縣|台東縣|澎湖縣|金門縣|連江縣)/);
  if (m) return m[1];
  if (/斗六|斗南|虎尾|土庫|麥寮|二崙|西螺|大埤|元長|褒忠|東勢|台西|四湖|口湖|水林|北港|林內|古坑|莿桐/.test(norm)) return '雲林縣';
  if (/大林|民雄|水上|梅山|太保|六腳|義竹|朴子|中埔/.test(norm)) return '嘉義縣';
  if (/二林|大城|北斗|和美|福興|秀水|埔心|竹塘|員林|溪湖|芳苑|伸港|田尾|埤頭/.test(norm)) return '彰化縣';
  if (/竹山|草屯|埔里|集集/.test(norm)) return '南投縣';
  if (/大里|烏日|霧峰|南屯|西屯|北屯|大甲|太平|豐原|沙鹿|清水|梧棲|潭子/.test(norm)) return '台中市';
  if (/新營|仁德|永康|善化|新市|歸仁|安南/.test(norm)) return '台南市';
  if (/岡山|仁武|大寮|鳳山|小港|三民|苓雅|前鎮|橋頭|前金|林園|大社/.test(norm)) return '高雄市';
  if (/楊梅|龍潭|蘆竹|中壢|龜山|大園|觀音|平鎮|八德/.test(norm)) return '桃園市';
  if (/汐止|新店|三重|土城|中和|永和|林口|板橋|泰山|新莊|五股|蘆洲|樹林/.test(norm)) return '新北市';
  return '';
}

function extractTownship(addr: string): string {
  const norm = toHalfWidth(addr).replace(/臺/g, '台');
  const m = norm.match(/([\u4e00-\u9fa5]{1,3}[市鎮鄉區])/);
  return m ? m[1] : '';
}

function formatCapital(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const s = String(raw).trim();
  if (!s) return '';
  const digits = s.replace(/,/g, '').replace(/\D/g, '');
  if (!digits) return s;
  return Number(digits).toLocaleString('en-US');
}

function isActiveStatus(status: string): boolean {
  if (!status) return false;
  if (/解散|廢止|撤銷|停業|歇業|已遷出|清算/.test(status)) return false;
  return /核准設立|營業中|核准|存續/.test(status);
}

function pickStr(obj: Record<string, unknown> | undefined, keys: string[]): string {
  if (!obj) return '';
  for (const k of keys) {
    const v = obj[k];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      return toHalfWidth(String(v).replace(/\s+/g, ' ').trim());
    }
  }
  return '';
}

async function fetchJsonSafe(url: string, retries = 2): Promise<unknown | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        if (attempt < retries) {
          await sleep(450 * (attempt + 1));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const text = (await res.text()).trim();
      if (!text) return null;
      return JSON.parse(text);
    } catch {
      clearTimeout(timer);
      if (attempt < retries) {
        await sleep(350 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

const taxCache = new Map<string, RegistryRecord | null>();
const searchCache = new Map<string, RegistryRecord[]>();

function parseG0vEntry(raw: Record<string, unknown>, source: string): RegistryRecord | null {
  const mof =
    raw['財政部'] && typeof raw['財政部'] === 'object'
      ? (raw['財政部'] as Record<string, unknown>)
      : undefined;

  const taxId = (pickStr(raw, ['統一編號']) || pickStr(mof, ['統一編號'])).replace(/\D/g, '');
  const companyName =
    pickStr(raw, ['公司名稱', '商業名稱', '機構名稱', '名稱']) ||
    pickStr(mof, ['營業人名稱']);
  if (!companyName && !taxId) return null;

  const representative =
    pickStr(raw, ['代表人姓名', '負責人姓名', '負責人']) ||
    pickStr(mof, ['負責人姓名']);
  const businessStatus =
    pickStr(raw, ['公司狀況', '現況', '營業狀況', '狀態']) ||
    (mof ? '財政部有稅籍' : '');
  const address =
    pickStr(raw, ['公司所在地', '地址', '登記地址']) ||
    pickStr(mof, ['營業地址']);
  const capital = formatCapital(
    pickStr(raw, ['實收資本額(元)', '資本總額(元)', '資本額(元)', '登記資本額']) ||
      pickStr(mof, ['資本額'])
  );

  return {
    taxId,
    companyName,
    representative,
    businessStatus,
    address,
    capital,
    source,
    rawIsCompany: Boolean(pickStr(raw, ['公司名稱']))
  };
}

async function lookupByTaxId(taxId: string): Promise<RegistryRecord | null> {
  if (!/^\d{8}$/.test(taxId)) return null;
  if (taxCache.has(taxId)) return taxCache.get(taxId)!;

  let record: RegistryRecord | null = null;

  // 1. Official MOEA GCIS Company Registry
  const coUrl = `${GCIS_COMPANY_URL}?$format=json&$filter=Business_Accounting_NO%20eq%20${taxId}`;
  const coData = await fetchJsonSafe(coUrl);
  if (Array.isArray(coData) && coData.length > 0 && typeof coData[0] === 'object') {
    const row = coData[0] as Record<string, unknown>;
    record = {
      taxId: pickStr(row, ['Business_Accounting_NO']) || taxId,
      companyName: pickStr(row, ['Company_Name']),
      representative: pickStr(row, ['Responsible_Name']),
      businessStatus: pickStr(row, ['Company_Status_Desc']),
      address: pickStr(row, ['Company_Location']),
      capital: formatCapital(row['Paid_In_Capital_Amount'] ?? row['Capital_Stock_Amount']),
      source: '經濟部商工登記(公司)',
      rawIsCompany: true
    };
  }

  // 2. Official MOEA GCIS Business Registry (行號/工程行/企業社)
  if (!record) {
    const bizUrl = `${GCIS_BUSINESS_URL}?$format=json&$filter=President_No%20eq%20${taxId}`;
    const bizData = await fetchJsonSafe(bizUrl);
    if (Array.isArray(bizData) && bizData.length > 0 && typeof bizData[0] === 'object') {
      const row = bizData[0] as Record<string, unknown>;
      record = {
        taxId: pickStr(row, ['President_No']) || taxId,
        companyName: pickStr(row, ['Business_Name']),
        representative: pickStr(row, ['Responsible_Name']),
        businessStatus: pickStr(row, ['Business_Current_Status_Desc']),
        address: pickStr(row, ['Business_Address']),
        capital: formatCapital(row['Business_Register_Funds']),
        source: '經濟部商工登記(商業)',
        rawIsCompany: false
      };
    }
  }

  // 3. Fallback / supplement via g0v merged MOEA + MOF API
  if (!record || !record.address || !record.representative || !record.companyName) {
    const g0vData = (await fetchJsonSafe(`${G0V_SHOW_URL}/${taxId}`)) as Record<string, unknown> | null;
    const inner =
      g0vData && g0vData.data && typeof g0vData.data === 'object'
        ? (g0vData.data as Record<string, unknown>)
        : null;
    if (inner) {
      const parsed = parseG0vEntry(
        inner,
        record ? `${record.source} + g0v/財政部` : 'g0v台灣公司資料/財政部'
      );
      if (parsed) {
        if (!record) {
          record = { ...parsed, taxId: parsed.taxId || taxId };
        } else {
          if (!record.companyName && parsed.companyName) record.companyName = parsed.companyName;
          if (!record.representative && parsed.representative) record.representative = parsed.representative;
          if (!record.address && parsed.address) record.address = parsed.address;
          if (!record.businessStatus && parsed.businessStatus) record.businessStatus = parsed.businessStatus;
          if (!record.capital && parsed.capital) record.capital = parsed.capital;
          if (parsed.representative || parsed.address || parsed.capital) {
            record.source = parsed.source;
          }
        }
      }
    }
  }

  taxCache.set(taxId, record);
  return record;
}

async function searchByName(queryName: string): Promise<RegistryRecord[]> {
  const key = queryName.trim();
  if (!key || key.length < 2) return [];
  if (searchCache.has(key)) return searchCache.get(key)!;

  const url = `${G0V_SEARCH_URL}?q=${encodeURIComponent(key)}`;
  const data = (await fetchJsonSafe(url)) as { data?: unknown[] } | null;
  const rows: RegistryRecord[] = [];
  if (data && Array.isArray(data.data)) {
    for (const item of data.data) {
      if (item && typeof item === 'object') {
        const parsed = parseG0vEntry(item as Record<string, unknown>, 'g0v台灣公司資料(名稱比對)');
        if (parsed && parsed.companyName) {
          rows.push(parsed);
        }
      }
    }
  }

  searchCache.set(key, rows);
  return rows;
}

function buildSearchQueries(rawName: string): string[] {
  const stripped = stripBranchSuffix(rawName);
  const queries: string[] = [];
  const push = (q: string) => {
    const clean = q.trim();
    if (clean.length >= 2 && !queries.includes(clean)) queries.push(clean);
  };

  push(stripped);
  // If hyphenated prefix/suffix exists, try clean part
  if (stripped.includes('-')) {
    const parts = stripped.split('-').map(p => p.trim()).filter(Boolean);
    const corpPart = parts.find(p => /(公司|工程行|企業社|土木包工業|建設|營造|牧場|農場|合作社|建材行|輪胎行|飼料行|農機行|環保場|資源回收|保養廠|工廠|米廠|食品|生技|科技|工業|實業|機械|鋼鐵|塑膠|貿易|開發|事務所)/.test(p));
    if (corpPart) push(corpPart);
  }
  // If "臺" vs "台", try normalized version
  const taiNorm = stripped.replace(/臺/g, '台');
  push(taiNorm);

  // If ends with 公司 / 股份有限公司 / 有限公司, don't truncate blindly — only use exact full name first.
  // Allow a secondary stem query ONLY for exact comparison later.
  const withoutTrailingParen = stripped.replace(/\([^)]*\)|（[^）]*）/g, '').trim();
  push(withoutTrailingParen);

  return queries.slice(0, 3);
}

function pickNameMatch(
  m: StagingMasterRow,
  candidates: RegistryRecord[]
): {
  status: 'MATCHED_BY_NAME' | 'AMBIGUOUS' | 'NOT_FOUND';
  record?: RegistryRecord;
  note: string;
} {
  if (candidates.length === 0) {
    return { status: 'NOT_FOUND', note: '商工公開資料查無完全相符之登記紀錄' };
  }

  const targetFull = normalizeTextForCompare(stripBranchSuffix(m.name));
  const targetAlt = normalizeTextForCompare(
    stripBranchSuffix(m.name).split('-')[0] || m.name
  );
  const targetCounty = extractCounty(m.primaryAddress || m.rawAddress || m.name);
  const targetTown = extractTownship(m.primaryAddress || m.rawAddress || '');
  const targetRep = normalizeTextForCompare(m.representative || '').replace(
    /(先生|小姐|董事長|總經理|經理|負責人|廠長|老闆|代書|老師傅)/g,
    ''
  );

  // Deduplicate candidates by taxId (or name+address if no taxId)
  const uniq = new Map<string, RegistryRecord>();
  for (const c of candidates) {
    const k = c.taxId || `${c.companyName}|${c.address}`;
    if (!uniq.has(k)) uniq.set(k, c);
  }
  const deduped = [...uniq.values()];

  // 1. Strict exact normalized full name match
  let exact = deduped.filter(c => {
    const cn = normalizeTextForCompare(c.companyName);
    return cn === targetFull || (targetAlt.length >= 4 && cn === targetAlt);
  });

  // Allow exact match between "XX有限公司" vs "XX股份有限公司" ONLY when county matches? No, keep strict!
  if (exact.length === 0) {
    // Check if there are close candidates to list for manual verification (do NOT auto-accept)
    const targetCore = targetFull.replace(/(股份有限公司|有限公司|公司)$/, '');
    const similar =
      targetCore.length >= 2
        ? deduped
            .filter(c => normalizeTextForCompare(c.companyName).includes(targetCore))
            .slice(0, 3)
        : deduped.slice(0, 2);
    const hint = similar
      .map(c => `${c.companyName}${c.taxId ? `(${c.taxId})` : ''}${c.address ? ` ${c.address.slice(0, 12)}` : ''}`)
      .join('；');
    return {
      status: 'NOT_FOUND',
      note: hint ? `查無完全同名登記；近似參考：${hint}` : '商工公開資料查無完全相符之登記紀錄'
    };
  }

  // If multiple exact matches exist, disambiguate using active status, county, township, representative
  if (exact.length > 1) {
    if (targetRep.length >= 2) {
      const byRep = exact.filter(c => {
        const cr = normalizeTextForCompare(c.representative);
        return cr && (cr === targetRep || (targetRep.length === 1 ? false : cr.includes(targetRep)));
      });
      if (byRep.length === 1) {
        return {
          status: 'MATCHED_BY_NAME',
          record: byRep[0],
          note: `同名多筆，依負責人「${m.representative}」精準確認`
        };
      }
      if (byRep.length > 1) exact = byRep;
    }

    if (targetCounty) {
      const byCounty = exact.filter(c => extractCounty(c.address) === targetCounty);
      if (byCounty.length === 1) {
        return {
          status: 'MATCHED_BY_NAME',
          record: byCounty[0],
          note: `同名多筆，依縣市「${targetCounty}」確認`
        };
      }
      if (byCounty.length > 1) exact = byCounty;
    }

    if (targetTown) {
      const byTown = exact.filter(c => c.address.includes(targetTown));
      if (byTown.length === 1) {
        return {
          status: 'MATCHED_BY_NAME',
          record: byTown[0],
          note: `同名多筆，依鄉鎮區「${targetTown}」確認`
        };
      }
      if (byTown.length > 1) exact = byTown;
    }

    const activeOnly = exact.filter(c => isActiveStatus(c.businessStatus));
    if (activeOnly.length === 1) {
      return {
        status: 'MATCHED_BY_NAME',
        record: activeOnly[0],
        note: `同名 ${exact.length} 筆中僅 1 筆為核准設立／營業中`
      };
    }

    const summaryList = (activeOnly.length > 0 ? activeOnly : exact)
      .slice(0, 4)
      .map(
        c =>
          `${c.taxId || '無統編'} ${c.companyName}｜${c.representative || '無負責人'}｜${c.address || '無地址'}｜${c.businessStatus || '-'}`
      )
      .join(' ； ');
    return {
      status: 'AMBIGUOUS',
      note: `同名共 ${exact.length} 筆，待人工確認：${summaryList}`
    };
  }

  const single = exact[0];
  // Sanity check: if original record has a known county AND the matched record has a DIFFERENT county AND no rep match, flag as AMBIGUOUS unless very specific company name
  const matchedCounty = extractCounty(single.address);
  if (
    targetCounty &&
    matchedCounty &&
    targetCounty !== matchedCounty &&
    targetRep.length >= 2 &&
    single.representative &&
    !normalizeTextForCompare(single.representative).includes(targetRep)
  ) {
    return {
      status: 'AMBIGUOUS',
      note: `同名僅 1 筆但縣市/負責人與原表不同，待人工確認：${single.taxId} ${single.companyName}｜${single.representative}｜${single.address}`
    };
  }

  const noteParts: string[] = [];
  if (targetCounty && matchedCounty && targetCounty !== matchedCounty) {
    noteParts.push(`原表地址為${targetCounty}，登記所在地為${matchedCounty}（可能為總部／廠區差異）`);
  }
  if (!isActiveStatus(single.businessStatus) && single.businessStatus) {
    noteParts.push(`登記現況：${single.businessStatus}`);
  }
  return {
    status: 'MATCHED_BY_NAME',
    record: single,
    note: noteParts.join('；')
  };
}

async function runPool<T>(items: T[], worker: (item: T, idx: number) => Promise<void>) {
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
      if (RETRY_MODE) await sleep(180);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => next()));
}

(async () => {
  await getDatabase();
  const existingPartners = getAllBusinessPartners();
  const existingByTax = new Map(
    existingPartners
      .filter(p => p.taxId && /^\d{8}$/.test(p.taxId.replace(/\D/g, '')))
      .map(p => [p.taxId!.replace(/\D/g, ''), p])
  );
  const existingById = new Map(existingPartners.map(p => [p.id, p]));

  const stagingPath = 'src/data/customerImportStaging.json';
  const payload = JSON.parse(fs.readFileSync(stagingPath, 'utf8')) as CustomerStagingPayload;
  // Clean whitespace in all existing registry strings
  for (const m of payload.masters) {
    if (m.registryBusinessStatus) {
      m.registryBusinessStatus = m.registryBusinessStatus.replace(/\s+/g, ' ').trim();
    }
  }
  const companyRows = payload.masters.filter(m => {
    if (m.entityType !== 'COMPANY') return false;
    if (!RETRY_MODE) return true;
    return (
      m.registryStatus === 'NOT_FOUND' ||
      (m.registryStatus === 'MATCHED_BY_NAME' && m.registryBusinessStatus === '財政部有稅籍' && /^\d{8}$/.test(m.registryTaxId))
    );
  });

  console.log(`Starting Taiwan MOEA/g0v registry lookup (${RETRY_MODE ? 'RETRY' : 'FULL'}) for ${companyRows.length} COMPANY rows...`);
  let done = 0;

  await runPool(companyRows, async m => {
    if (
      RETRY_MODE &&
      m.registryStatus === 'MATCHED_BY_NAME' &&
      m.registryBusinessStatus === '財政部有稅籍' &&
      /^\d{8}$/.test(m.registryTaxId)
    ) {
      const detail = await lookupByTaxId(m.registryTaxId);
      if (detail) {
        m.registryCompanyName = detail.companyName || m.registryCompanyName;
        m.registryRepresentative = detail.representative || m.registryRepresentative;
        m.registryBusinessStatus = detail.businessStatus || m.registryBusinessStatus;
        m.registryAddress = detail.address || m.registryAddress;
        m.registryCapital = detail.capital || m.registryCapital;
        m.registrySource = `${detail.source} (名稱查得)`;
        if (m.registryBusinessStatus && isActiveStatus(m.registryBusinessStatus) && m.registryNote === '登記現況：財政部有稅籍') {
          m.registryNote = '';
        } else if (m.registryBusinessStatus && !isActiveStatus(m.registryBusinessStatus)) {
          m.registryNote = `注意：登記現況為「${m.registryBusinessStatus}」`;
        }
      }
      done++;
      if (done % 25 === 0 || done === companyRows.length) {
        console.log(`Progress: ${done}/${companyRows.length}`);
      }
      return;
    }

    const cleanTax = (m.taxId || '').replace(/\D/g, '');
    if (cleanTax.length === 8) {
      const found = await lookupByTaxId(cleanTax);
      if (found) {
        m.registryStatus = 'MATCHED_BY_TAX';
        m.registryCompanyName = found.companyName;
        m.registryTaxId = found.taxId || cleanTax;
        m.registryRepresentative = found.representative;
        m.registryBusinessStatus = found.businessStatus;
        m.registryAddress = found.address;
        m.registryCapital = found.capital;
        m.registrySource = found.source;
        const notes: string[] = [];
        if (
          found.companyName &&
          normalizeTextForCompare(found.companyName) !== normalizeTextForCompare(stripBranchSuffix(m.name))
        ) {
          notes.push(`原表名稱與登記全銜不同（原：${m.name}）`);
        }
        if (found.businessStatus && !isActiveStatus(found.businessStatus)) {
          notes.push(`注意：登記現況為「${found.businessStatus}」`);
        }
        m.registryNote = notes.join('；');
      } else {
        m.registryStatus = 'NOT_FOUND';
        m.registryNote = `依統編 ${cleanTax} 於經濟部/g0v查無公開登記（可能為農會/醫院/學校/機構或非營利組織）`;
        m.registrySource = '經濟部商工登記/g0v';
      }
    } else {
      const queries = buildSearchQueries(m.name);
      const pooled: RegistryRecord[] = [];
      for (const q of queries) {
        const res = await searchByName(q);
        pooled.push(...res);
        if (res.length > 0) {
          const check = pickNameMatch(m, pooled);
          if (check.status === 'MATCHED_BY_NAME') break;
        }
      }
      const match = pickNameMatch(m, pooled);
      m.registryStatus = match.status;
      m.registryNote = match.note;
      if (match.status === 'MATCHED_BY_NAME' && match.record) {
        let enriched = match.record;
        if (
          enriched.taxId &&
          /^\d{8}$/.test(enriched.taxId) &&
          (!enriched.address ||
            !enriched.representative ||
            !enriched.capital ||
            enriched.businessStatus === '財政部有稅籍')
        ) {
          const detail = await lookupByTaxId(enriched.taxId);
          if (detail) {
            enriched = {
              taxId: enriched.taxId,
              companyName: detail.companyName || enriched.companyName,
              representative: detail.representative || enriched.representative,
              businessStatus: detail.businessStatus || enriched.businessStatus,
              address: detail.address || enriched.address,
              capital: detail.capital || enriched.capital,
              source: `${detail.source} (名稱查得)`,
              rawIsCompany: detail.rawIsCompany
            };
          }
        }
        m.registryCompanyName = enriched.companyName;
        m.registryTaxId = enriched.taxId;
        m.registryRepresentative = enriched.representative;
        m.registryBusinessStatus = enriched.businessStatus;
        m.registryAddress = enriched.address;
        m.registryCapital = enriched.capital;
        m.registrySource = enriched.source;
        if (enriched.businessStatus && isActiveStatus(enriched.businessStatus) && m.registryNote === '登記現況：財政部有稅籍') {
          m.registryNote = '';
        }
      } else {
        m.registrySource = 'g0v台灣公司資料';
      }
    }

    done++;
    if (done % 40 === 0 || done === companyRows.length) {
      console.log(`Progress: ${done}/${companyRows.length}`);
    }
  });

  // Re-verify vendor overlaps using newly discovered official registry tax IDs!
  let upgradedFromRegistry = 0;
  let downgradedFalseNameMatch = 0;

  for (const m of payload.masters) {
    if (m.entityType !== 'COMPANY') continue;

    const effectiveTax =
      /^\d{8}$/.test(m.registryTaxId)
        ? m.registryTaxId
        : /^\d{8}$/.test(m.taxId)
        ? m.taxId
        : '';

    const flagSet = new Set(
      m.reviewFlag
        .split('、')
        .map(s => s.trim())
        .filter(
          s =>
            s &&
            !s.startsWith('與既有合作廠商') &&
            !s.startsWith('商工查無') &&
            !s.startsWith('商工同名待確認') &&
            !s.startsWith('登記異常')
        )
    );

    if (m.roleAction === 'UPGRADE_BOTH' && m.overlapMatchType === 'NAME_ONLY') {
      const vendor = existingById.get(m.existingPartnerId);
      const vendorTax = (vendor?.taxId || '').replace(/\D/g, '');
      if (effectiveTax && vendorTax.length === 8 && effectiveTax !== vendorTax) {
        // Different tax IDs => NOT the same company! Downgrade to pure customer!
        const oldVendorName = m.existingVendorName;
        const oldBpCode = m.existingBpCode;
        m.roleAction = 'NEW_CUSTOMER';
        m.overlapMatchType = '';
        m.existingBpCode = '';
        m.existingPartnerId = '';
        m.existingVendorName = '';
        downgradedFalseNameMatch++;
        payload.reviews.push({
          origSeq: m.origSeq,
          importKey: m.importKey,
          category: '商工統編排除同名誤判',
          companyName: m.name,
          detail: `原名稱相似合作廠商「${oldVendorName}」（${oldBpCode} / 統編 ${vendorTax}），經查商工登記統編為 ${effectiveTax}，兩者統編不同，已改列為純業主（非我方合作廠商）。`,
          suggestion: '確認無誤後以純業主身分匯入。',
          rawSnippet: `${m.origSeq} | ${m.rawCompanyName.replace(/\n/g, '/')}`
        });
      } else if (effectiveTax && vendorTax.length === 8 && effectiveTax === vendorTax) {
        m.overlapMatchType = 'TAX_EXACT';
        flagSet.add('與既有合作廠商重疊(統編相符)');
      } else {
        flagSet.add('與既有合作廠商同名(待核對)');
      }
    } else if (m.roleAction === 'UPGRADE_BOTH' && m.overlapMatchType === 'TAX_EXACT') {
      flagSet.add('與既有合作廠商重疊(統編相符)');
    } else if (m.roleAction === 'NEW_CUSTOMER' && effectiveTax) {
      const matchedVendor = existingByTax.get(effectiveTax);
      if (matchedVendor) {
        m.roleAction = 'UPGRADE_BOTH';
        m.overlapMatchType = 'TAX_EXACT';
        m.existingBpCode = matchedVendor.bpCode || '';
        m.existingPartnerId = matchedVendor.id;
        m.existingVendorName = matchedVendor.name;
        flagSet.add('與既有合作廠商重疊(統編相符)');
        upgradedFromRegistry++;
        payload.reviews.push({
          origSeq: m.origSeq,
          importKey: m.importKey,
          category: '與現有廠商重疊(升級雙重身分)',
          companyName: m.name,
          detail: `補查商工登記統編 ${effectiveTax} 後，確認與既有合作廠商「${matchedVendor.name}」（${matchedVendor.bpCode}）統編完全相符。`,
          suggestion: '匯入時直接將既有廠商升級為 BOTH（業主兼廠商），不重複新增。',
          rawSnippet: `${m.origSeq} | ${m.rawCompanyName.replace(/\n/g, '/')}`
        });
      }
    }

    if (m.registryStatus === 'AMBIGUOUS') flagSet.add('商工同名待確認');
    if (m.registryStatus === 'NOT_FOUND') flagSet.add('商工查無登記');
    if (m.registryBusinessStatus && !isActiveStatus(m.registryBusinessStatus)) {
      flagSet.add(`登記異常(${m.registryBusinessStatus})`);
    }
    m.reviewFlag = [...flagSet].join('、');
  }

  payload.enrichedAt = new Date().toISOString();
  payload.summary = {
    ...payload.summary,
    newCustomerCount: payload.masters.filter(m => m.roleAction === 'NEW_CUSTOMER').length,
    upgradeBothCount: payload.masters.filter(m => m.roleAction === 'UPGRADE_BOTH').length,
    vendorOverlapExactCount: payload.masters.filter(m => m.overlapMatchType === 'TAX_EXACT').length,
    vendorOverlapNameOnlyCount: payload.masters.filter(m => m.overlapMatchType === 'NAME_ONLY').length,
    reviewCount: payload.reviews.length,
    registryMatchedByTaxCount: payload.masters.filter(m => m.registryStatus === 'MATCHED_BY_TAX').length,
    registryMatchedByNameCount: payload.masters.filter(m => m.registryStatus === 'MATCHED_BY_NAME').length,
    registryInferredCount: payload.masters.filter(m => m.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP').length,
    registryAmbiguousCount: payload.masters.filter(m => m.registryStatus === 'AMBIGUOUS').length,
    registryNotFoundCount: payload.masters.filter(m => m.registryStatus === 'NOT_FOUND').length
  };

  fs.writeFileSync(stagingPath, JSON.stringify(payload, null, 2), 'utf8');

  console.log('\n=== Registry Enrichment Complete ===');
  console.log('Upgraded to vendor overlap via registry tax ID:', upgradedFromRegistry);
  console.log('Downgraded false name-only vendor overlap:', downgradedFalseNameMatch);
  console.log('Summary:', JSON.stringify(payload.summary, null, 2));

  // Spot checks
  const checks = [
    '博得生技',
    '博欣',
    '正佳營造',
    '英發全球',
    '大鉦',
    '豐銘壹',
    '大正建材行',
    '冠發鋼鐵',
    '金都土木包工業',
    '鑫元翌',
    '珠友建設'
  ];
  console.log('\n=== Spot Checks ===');
  for (const kw of checks) {
    const found = payload.masters.filter(m => m.name.includes(kw));
    for (const r of found) {
      console.log(
        `[${r.importKey}] ${r.name} | role=${r.roleAction}(${r.overlapMatchType}) ${r.existingBpCode} | rawTax=${r.taxId || '-'} | regStatus=${r.registryStatus} | regTax=${r.registryTaxId || '-'} | regName=${r.registryCompanyName || '-'} | regRep=${r.registryRepresentative || '-'} | regAddr=${r.registryAddress || '-'} | note=${r.registryNote}`
      );
    }
  }
})();
