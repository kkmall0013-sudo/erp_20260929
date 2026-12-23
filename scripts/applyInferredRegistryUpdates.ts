import fs from 'fs';
import { getDatabase } from '../src/db/core/dbInit';
import { getAllBusinessPartners } from '../src/db/sqlite';
import type { CustomerStagingPayload } from '../src/types/customerStaging';

const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (compatible; ERP-CustomerStaging/1.0)'
};
const GCIS_COMPANY_URL =
  'https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6';
const GCIS_BUSINESS_URL =
  'https://data.gcis.nat.gov.tw/od/data/api/426D5542-5F05-43EB-83F9-F1300F14E1F1';
const G0V_SHOW_URL = 'https://company.g0v.ronny.tw/api/show';

function toHalfWidth(str: string): string {
  return str
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCapital(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const digits = String(raw).replace(/,/g, '').replace(/\D/g, '');
  if (!digits) return String(raw).trim();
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
      return toHalfWidth(String(v));
    }
  }
  return '';
}

async function fetchJsonSafe(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function fetchOfficialByTax(taxId: string) {
  let result: {
    taxId: string;
    companyName: string;
    representative: string;
    businessStatus: string;
    address: string;
    capital: string;
    source: string;
  } | null = null;

  const coData = await fetchJsonSafe(
    `${GCIS_COMPANY_URL}?$format=json&$filter=Business_Accounting_NO%20eq%20${taxId}`
  );
  if (Array.isArray(coData) && coData.length > 0 && typeof coData[0] === 'object') {
    const row = coData[0] as Record<string, unknown>;
    result = {
      taxId: pickStr(row, ['Business_Accounting_NO']) || taxId,
      companyName: pickStr(row, ['Company_Name']),
      representative: pickStr(row, ['Responsible_Name']),
      businessStatus: pickStr(row, ['Company_Status_Desc']),
      address: pickStr(row, ['Company_Location']),
      capital: formatCapital(row['Paid_In_Capital_Amount'] ?? row['Capital_Stock_Amount']),
      source: '經濟部反推(住址/負責人→公司登記)'
    };
  }

  if (!result) {
    const bizData = await fetchJsonSafe(
      `${GCIS_BUSINESS_URL}?$format=json&$filter=President_No%20eq%20${taxId}`
    );
    if (Array.isArray(bizData) && bizData.length > 0 && typeof bizData[0] === 'object') {
      const row = bizData[0] as Record<string, unknown>;
      result = {
        taxId: pickStr(row, ['President_No']) || taxId,
        companyName: pickStr(row, ['Business_Name']),
        representative: pickStr(row, ['Responsible_Name']),
        businessStatus: pickStr(row, ['Business_Current_Status_Desc']),
        address: pickStr(row, ['Business_Address']),
        capital: formatCapital(row['Business_Register_Funds']),
        source: '經濟部反推(住址/負責人→商業登記)'
      };
    }
  }

  if (!result || !result.representative || !result.address || !result.capital) {
    const g0v = (await fetchJsonSafe(`${G0V_SHOW_URL}/${taxId}`)) as {
      data?: Record<string, unknown>;
    } | null;
    const inner = g0v?.data;
    if (inner) {
      const mof =
        inner['財政部'] && typeof inner['財政部'] === 'object'
          ? (inner['財政部'] as Record<string, unknown>)
          : undefined;
      const gName =
        pickStr(inner, ['公司名稱', '商業名稱']) || pickStr(mof, ['營業人名稱']);
      const gRep =
        pickStr(inner, ['代表人姓名', '負責人姓名']) || pickStr(mof, ['負責人姓名']);
      const gAddr =
        pickStr(inner, ['公司所在地', '地址']) || pickStr(mof, ['營業地址']);
      const gStatus = pickStr(inner, ['公司狀況', '現況']) || (mof ? '財政部有稅籍' : '');
      const gCap = formatCapital(
        pickStr(inner, ['實收資本額(元)', '資本總額(元)', '資本額(元)']) ||
          pickStr(mof, ['資本額'])
      );
      if (!result) {
        result = {
          taxId,
          companyName: gName,
          representative: gRep,
          businessStatus: gStatus,
          address: gAddr,
          capital: gCap,
          source: '經濟部/財政部反推(住址/負責人)'
        };
      } else {
        if (!result.companyName && gName) result.companyName = gName;
        if (!result.representative && gRep) result.representative = gRep;
        if (!result.address && gAddr) result.address = gAddr;
        if (!result.capital && gCap) result.capital = gCap;
      }
    }
  }

  return result;
}

// Verified reverse-lookup inferences (from original address and/or representative name)
const INFERRED_BY_ADDRESS_OR_REP: Array<{
  importKey: string;
  taxId: string;
  reason: string;
  override?: {
    companyName?: string;
    representative?: string;
    businessStatus?: string;
    address?: string;
    source?: string;
  };
}> = [
  {
    importKey: 'CUST-001',
    taxId: '27137057',
    reason: '【負責人反推】由原負責人「張振芳」及虎尾光復路反推，登記為「遠芳汽車電機行」（原表地址光復路946號現為王牌精品會館 87089190，請確認是否遷址）'
  },
  {
    importKey: 'CUST-010',
    taxId: '64985912',
    reason: '【住址反推】由原住址「斗六市榮譽路52號」反推，同址登記為「正佳營造有限公司」（與 CUST-009 同一體系，建議確認是否併檔或關聯）'
  },
  {
    importKey: 'CUST-032',
    taxId: '64368805',
    reason: '【住址＋負責人反推】原工廠登記(99653805)位於頂南路420號、負責人陳振雄，與原表完全一致，現行商工登記為「振裕記工廠」'
  },
  {
    importKey: 'CUST-051',
    taxId: '23674631',
    reason: '【負責人反推】原「王清江」曾任「華三營造股份有限公司」董監事（原址亦在嘉義縣大林鎮），疑似「華山／華三」同音誤植，請人工複核'
  },
  {
    importKey: 'CUST-073',
    taxId: '89364263',
    reason: '【住址反推】由原住址「雲林縣大埤鄉豐田工業區豐田路61號」反推，該廠址現行登記為「合美電機股份有限公司」（請確認是否轉租／更名／關聯企業）'
  },
  {
    importKey: 'CUST-095',
    taxId: '70825081',
    reason: '【住址反推】由原住址「高雄市岡山區介壽路74號」＋「理賠處」反推，確認為「旺旺友聯產物保險股份有限公司北高雄分公司」'
  },
  {
    importKey: 'CUST-136',
    taxId: '05257161',
    reason: '【住址反推】由原住址「雲林縣莿桐鄉延平路12號」反推，該址為「全翊纖維工業股份有限公司雲林廠」（PE編織淋膜帆布製造），與原名「全一帆布」業務吻合'
  },
  {
    importKey: 'CUST-139',
    taxId: '25013832',
    reason: '【住址＋品牌反推】由原住址「雲林縣土庫鎮林森路80號」及「椿野山茶花」反推，確認為「優質人生實業有限公司」（順發油品／順發食品館）'
  },
  {
    importKey: 'CUST-180',
    taxId: '80242965',
    reason: '【負責人反推】由原負責人「陳雷忠」反推，原名「力氏國際股份有限公司」（後更名金億達航運興業）；注意現行狀態為「廢止」'
  },
  {
    importKey: 'CUST-182',
    taxId: '90590816',
    reason: '【負責人反推】由原負責人「張德耀」反推，確認為彰化「苣豐實業有限公司」（修正先前僅同名比對高雄 24668019 之誤判）'
  },
  {
    importKey: 'CUST-256',
    taxId: '72418363',
    reason: '【負責人＋路段反推】由原負責人「楊志德」及麥寮鄉新興路反推，名下登記商號為「東億商店」（新興路2之100號1樓），請確認是否與大大超市同一業主'
  },
  {
    importKey: 'CUST-293',
    taxId: '12840211',
    reason: '【住址＋負責人反推】由原住址「嘉義市興業西路423巷20號」及董事「關博元」反推，同址登記為「溍陽生化實業有限公司」（修正先前同名比對臺北 05088166 之誤判）'
  },
  {
    importKey: 'CUST-301',
    taxId: '80405334',
    reason: '【住址＋負責人反推】由原住址「雲林縣麥寮鄉泰順路342號」及負責人「許振昌」反推，確認登記名稱為「兆揚工程有限公司」（非原表「勁揚」）'
  },
  {
    importKey: 'CUST-342',
    taxId: '47855111',
    reason: '【住址反推】由原住址「嘉義縣大林鎮中林里中林74之43號」反推，同址登記為「中林農產行」（修正先前同名比對臺南 36821494 之誤判）'
  },
  {
    importKey: 'CUST-358',
    taxId: '90429237',
    reason: '【鄰址＋負責人反推】原「柯博鈞」任董事之「嘉楠餐飲股份有限公司」登記於隔壁四維路291號（原表為287號），請確認是否為嘉楠關係企業（先前同名斗南 54815122 負責人不同）'
  },
  {
    importKey: 'CUST-394',
    taxId: '39856030',
    reason: '【住址反推】由原住址「雲林縣土庫鎮中華路100號」反推，確認為立案機構「雲林縣私立養生老人長期照顧中心（養護型）」',
    override: {
      companyName: '雲林縣私立養生老人長期照顧中心（養護型）',
      businessStatus: '立案長照機構',
      address: '雲林縣土庫鎮忠正里中華路100號',
      source: '長照機構/稅籍反推(住址)'
    }
  }
];

const EXTRA_NOTES: Array<{ importKey: string; note: string }> = [
  {
    importKey: 'CUST-020',
    note: '【住址反推參考】大埔美園區二路9號現登記為英發全球(83069378)／全勝國際(82963670)，與原表共用聯絡人蔡雪李；「珠友建設」本身查無登記'
  },
  {
    importKey: 'CUST-022',
    note: '【住址反推參考】大埔美園區二路9號為英發全球(83069378)／全勝國際(82963670)廠址；同名 84867300 全美營造(水林鄉/蔡亞君)負責人與原表不同，待人工確認'
  },
  {
    importKey: 'CUST-144',
    note: '【住址＋負責人反推參考】斗六鎮南路149號歷史曾登記進裕企業(84860720, 已解散)，現為滑輪溜冰委員會(總幹事楊威盛)；另斗六有宏春企業社(18335443, 嘉東中路2-2號)'
  },
  {
    importKey: 'CUST-249',
    note: '【住址反推參考】元長鄉龍岩村252號為農機經銷點「正達農機／正達農機企業社」，經濟部商工公開資料庫查無統編登記'
  }
];

(async () => {
  await getDatabase();
  const existingPartners = getAllBusinessPartners();
  const existingByTax = new Map(
    existingPartners
      .filter(p => p.taxId && /^\d{8}$/.test(p.taxId.replace(/\D/g, '')))
      .map(p => [p.taxId!.replace(/\D/g, ''), p])
  );

  const stagingPath = 'src/data/customerImportStaging.json';
  const payload = JSON.parse(fs.readFileSync(stagingPath, 'utf8')) as CustomerStagingPayload;

  let inferredApplied = 0;
  for (const item of INFERRED_BY_ADDRESS_OR_REP) {
    const m = payload.masters.find(r => r.importKey === item.importKey);
    if (!m) continue;
    const official = await fetchOfficialByTax(item.taxId);
    m.registryStatus = 'INFERRED_BY_ADDRESS_OR_REP';
    m.registryTaxId = item.taxId;
    m.registryCompanyName = item.override?.companyName || official?.companyName || m.registryCompanyName;
    m.registryRepresentative = item.override?.representative || official?.representative || '';
    m.registryBusinessStatus = item.override?.businessStatus || official?.businessStatus || '';
    m.registryAddress = item.override?.address || official?.address || '';
    m.registryCapital = official?.capital || '';
    m.registrySource = item.override?.source || official?.source || '經濟部商工登記反推(住址/負責人)';
    m.registryNote = item.reason;
    inferredApplied++;
    console.log(
      `INFERRED ${item.importKey}: ${m.name} -> ${m.registryTaxId} | ${m.registryCompanyName} | ${m.registryRepresentative || '-'} | ${m.registryAddress} | ${m.registryBusinessStatus}`
    );
  }

  for (const ex of EXTRA_NOTES) {
    const m = payload.masters.find(r => r.importKey === ex.importKey);
    if (!m) continue;
    m.registryNote = ex.note;
  }

  // Re-verify review flags & vendor overlaps
  let newOverlaps = 0;
  for (const m of payload.masters) {
    if (m.entityType !== 'COMPANY') continue;
    const flagSet = new Set(
      m.reviewFlag
        .split('、')
        .map(s => s.trim())
        .filter(
          s =>
            s &&
            !s.startsWith('商工查無') &&
            !s.startsWith('商工同名待確認') &&
            !s.startsWith('登記異常') &&
            !s.startsWith('住址/負責人反推')
        )
    );

    if (m.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP') {
      flagSet.add('住址/負責人反推(綠底，請複核)');
    } else if (m.registryStatus === 'AMBIGUOUS') {
      flagSet.add('商工同名待確認');
    } else if (m.registryStatus === 'NOT_FOUND') {
      flagSet.add('商工查無登記');
    }
    if (m.registryBusinessStatus && !isActiveStatus(m.registryBusinessStatus) && m.registryBusinessStatus !== '立案長照機構') {
      flagSet.add(`登記異常(${m.registryBusinessStatus})`);
    }

    if (m.roleAction === 'NEW_CUSTOMER' && /^\d{8}$/.test(m.registryTaxId)) {
      const matchedVendor = existingByTax.get(m.registryTaxId);
      if (matchedVendor) {
        m.roleAction = 'UPGRADE_BOTH';
        m.overlapMatchType = 'TAX_EXACT';
        m.existingBpCode = matchedVendor.bpCode || '';
        m.existingPartnerId = matchedVendor.id;
        m.existingVendorName = matchedVendor.name;
        flagSet.add('與既有合作廠商重疊(統編相符)');
        newOverlaps++;
        payload.reviews.push({
          origSeq: m.origSeq,
          importKey: m.importKey,
          category: '與現有廠商重疊(升級雙重身分)',
          companyName: m.name,
          detail: `經住址／負責人反推查得統編 ${m.registryTaxId} 後，確認與既有合作廠商「${matchedVendor.name}」（${matchedVendor.bpCode}）統編完全相符。`,
          suggestion: '請人工複核反推對象正確後，將既有廠商升級為 BOTH（業主兼廠商）。',
          rawSnippet: `${m.origSeq} | ${m.rawCompanyName.replace(/\n/g, '/')}`
        });
      }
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
  console.log(`\nDone! Applied ${inferredApplied} inferred updates, ${newOverlaps} new vendor overlaps.`);
  console.log('Summary:', JSON.stringify(payload.summary, null, 2));
})();
