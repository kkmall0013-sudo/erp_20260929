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
      source: '經濟部商工登記網站(findbiz/GCIS 公司)'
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
        source: '經濟部商工登記網站(findbiz/GCIS 商業)'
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
          source: '經濟部商工登記網站/g0v複查'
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

// High-confidence MOEA website (findbiz.nat.gov.tw) verified mappings (confirmed rep/address/typo)
const VERIFIED_MOEA_MAP: Array<{
  importKey: string;
  taxId: string;
  note: string;
  isTypoFix?: boolean;
}> = [
  {
    importKey: 'CUST-015',
    taxId: '64965802',
    note: '經濟部登記複查確認：負責人林樹林、地址麥寮鄉後安村後安1之72號與原表一致（原表簡稱台全飼料行）'
  },
  {
    importKey: 'CUST-092',
    taxId: '64427706',
    note: '經濟部登記複查確認：麥寮鄉麥豐村中山路385號與原表完全一致（原表註記集美飼料製油工廠）'
  },
  {
    importKey: 'CUST-093',
    taxId: '25084575',
    note: '經濟部登記複查：關聯母體「集美農產股份有限公司」位於隔壁中山路383號1樓（請確認是否與集美牧場併檔）'
  },
  {
    importKey: 'CUST-108',
    taxId: '89513221',
    note: '經濟部登記複查確認：負責人黃贊生一致；原嘉義義竹地址已遷址至高雄市鼓山區逢甲路182號5樓'
  },
  {
    importKey: 'CUST-125',
    taxId: '64350489',
    note: '經濟部登記複查確認：崙背鄉南陽村中山路128號1樓與原表一致（登記名稱：泰興鐵工部）'
  },
  {
    importKey: 'CUST-162',
    taxId: '97600439',
    note: '經濟部登記複查更正：原表統編 97602439 疑筆誤，實為 97600439（名稱與地址斗南鎮田頭里田頭中路90號完全一致）',
    isTypoFix: true
  },
  {
    importKey: 'CUST-175',
    taxId: '13131244',
    note: '經濟部登記複查確認：負責人「劉俊良」與原表「劉俊良 徐顧問」一致；原表雲林地址疑為廠區，登記址在高雄市新興區'
  },
  {
    importKey: 'CUST-177',
    taxId: '23509099',
    note: '經濟部登記複查更正：原表統編 23509100 疑筆誤，實為 23509099（公司名與負責人蔡明峰完全一致；登記址遷至斗南鎮）',
    isTypoFix: true
  },
  {
    importKey: 'CUST-181',
    taxId: '53965426',
    note: '經濟部登記複查確認：原表「環釔」疑誤植，登記為「寰釔科技有限公司」，虎尾鎮竹圍路86號完全一致；注意已解散'
  },
  {
    importKey: 'CUST-185',
    taxId: '63218603',
    note: '經濟部登記複查：斗南公糧登記「保興碾米工廠」（原表未填地址與負責人）；注意登記現況為停業，請人工確認'
  },
  {
    importKey: 'CUST-192',
    taxId: '38780287',
    note: '經濟部登記複查：斗南鎮「炎卿文創坊」；注意登記現況為歇業／撤銷，地址與原表建國三路506號不同，請確認'
  },
  {
    importKey: 'CUST-198',
    taxId: '16698051',
    note: '經濟部登記複查：臺南市新營區原「富垣營造有限公司」已更名為「光曜工程有限公司」（請確認現任負責人與地址）'
  },
  {
    importKey: 'CUST-207',
    taxId: '12437181',
    note: '經濟部登記複查更正：原表統編 09233535 疑筆誤，實為 12437181（名稱與三重區興德路123之3號4樓完全一致）',
    isTypoFix: true
  },
  {
    importKey: 'CUST-222',
    taxId: '54513082',
    note: '經濟部登記複查更正：原表統編 09827926 疑筆誤，對應褒忠鄉中民村「展拓農業股份有限公司」（請人工複核是否已改名）',
    isTypoFix: true
  },
  {
    importKey: 'CUST-239',
    taxId: '25020313',
    note: '經濟部登記複查：雲林縣麥寮鄉「鴻捷營造有限公司」（原表未填地址，僅記周孟鋒）'
  },
  {
    importKey: 'CUST-279',
    taxId: '97601227',
    note: '經濟部登記複查確認：負責人李銘洲、地址斗六市中華路200號完全一致（登記全銜：振合營造事業股份有限公司）'
  },
  {
    importKey: 'CUST-282',
    taxId: '86219028',
    note: '經濟部登記複查：雲林縣斗南鎮「福綠織造股份有限公司」（原表僅註記福綠織造_曾順興）'
  },
  {
    importKey: 'CUST-291',
    taxId: '72412608',
    note: '經濟部登記複查：虎尾鎮林森路二段451號「高誠汽車」（鄰近原表455號）；注意登記現況為歇業／撤銷'
  },
  {
    importKey: 'CUST-329',
    taxId: '99865195',
    note: '經濟部登記複查：斗南鎮「宏業科技社」（商工/財政部對應原表斗南鎮民生路123號）'
  },
  {
    importKey: 'CUST-360',
    taxId: '45122719',
    note: '經濟部登記複查確認：嘉義縣大林鎮平林里「全日光有限公司」（原表地址同平林里民權路42號）'
  },
  {
    importKey: 'CUST-373',
    taxId: '39866488',
    note: '經濟部登記複查：雲林縣土庫鎮「秝豪花生商行」（與原表虎尾鎮地址不同，請確認是否為工廠／門市差異）'
  },
  {
    importKey: 'CUST-377',
    taxId: '28917545',
    note: '經濟部登記複查確認：負責人陳怡文、地址虎尾鎮興南里興南路113號2樓完全一致'
  },
  {
    importKey: 'CUST-398',
    taxId: '22562855',
    note: '經濟部登記複查確認：欽大玻璃股份有限公司（官方另設斗南廠於東明里成功路39-16號，與原表地址一致）'
  }
];

// Close-but-different address/name candidates: mark AMBIGUOUS honestly so user verifies without auto-filling
const CANDIDATE_NOTES: Array<{ importKey: string; note: string }> = [
  {
    importKey: 'CUST-001',
    note: '經濟部查無「遠芳汽車保養廠」；鄰近相關參考：27137057 遠芳汽車電機行（雲林縣虎尾鎮廉使里光復路868之1號，核准設立）'
  },
  {
    importKey: 'CUST-032',
    note: '經濟部查無「振裕記碾米工廠」；同區相關參考：64368805 振裕記工廠（雲林縣虎尾鎮三合里舊部1之13號，核准設立）'
  },
  {
    importKey: 'CUST-144',
    note: '經濟部查無「宏春企業」（斗六市鎮南路149號）；同區相關參考：18335443 宏春企業社（斗六市嘉東里嘉東中路2之2號，核准設立）'
  },
  {
    importKey: 'CUST-155',
    note: '經濟部查無全名；同區相關參考：43929181 聯福碾米廠（桃園市蘆竹區宏竹里宏昌街411號，核准設立）'
  },
  {
    importKey: 'CUST-209',
    note: '經濟部查得 97261487（原二崙鄉「沅滄工程」關聯）現已變更為「耀富營造股份有限公司」（屏東縣佳冬鄉），待人工確認'
  },
  {
    importKey: 'CUST-263',
    note: '經濟部查無原表地址；同名參考：66648129 連信營造有限公司（林家維，臺中市沙鹿區鹿峰里中山路780號，核准設立）'
  },
  {
    importKey: 'CUST-301',
    note: '經濟部查無「勁揚鋁門窗」；同鄉相關參考：38793179 勁揚工程行（雲林縣麥寮鄉施厝村興安路59號1樓，核准設立）'
  },
  {
    importKey: 'CUST-283',
    note: '非營利／教育機構（經濟部商工登記不含幼兒園）；查得稅籍參考：99544125 嘉義縣私立格林威爾幼兒園（嘉義縣民雄鄉建國路二段273巷10號）'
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

  let applied = 0;
  for (const item of VERIFIED_MOEA_MAP) {
    const m = payload.masters.find(r => r.importKey === item.importKey);
    if (!m) continue;
    const official = await fetchOfficialByTax(item.taxId);
    if (!official) {
      console.warn(`MISS fetching ${item.importKey} (${item.taxId})`);
      continue;
    }
    m.registryStatus = item.isTypoFix ? 'MATCHED_BY_NAME' : 'MATCHED_BY_NAME';
    m.registryCompanyName = official.companyName;
    m.registryTaxId = official.taxId;
    m.registryRepresentative = official.representative;
    m.registryBusinessStatus = official.businessStatus;
    m.registryAddress = official.address;
    m.registryCapital = official.capital;
    m.registrySource = official.source;
    m.registryNote = item.note;
    applied++;
    console.log(
      `UPDATED ${item.importKey}: ${m.name} -> ${official.taxId} | ${official.companyName} | ${official.representative} | ${official.address} | ${official.businessStatus}`
    );
  }

  for (const c of CANDIDATE_NOTES) {
    const m = payload.masters.find(r => r.importKey === c.importKey);
    if (!m) continue;
    m.registryStatus = 'AMBIGUOUS';
    m.registrySource = '經濟部商工登記網站(人工比對參考)';
    m.registryNote = c.note;
    console.log(`AMBIGUOUS ${c.importKey}: ${m.name}`);
  }

  // Re-check vendor overlaps & review flags across all COMPANY rows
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
            !s.startsWith('原表統編疑筆誤')
        )
    );

    if (m.registryNote.includes('原表統編') && m.registryNote.includes('疑筆誤')) {
      flagSet.add('原表統編疑筆誤(已依經濟部補正)');
    }
    if (m.registryStatus === 'AMBIGUOUS') flagSet.add('商工同名待確認');
    if (m.registryStatus === 'NOT_FOUND') flagSet.add('商工查無登記');
    if (m.registryBusinessStatus && !isActiveStatus(m.registryBusinessStatus)) {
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
          detail: `經經濟部商工登記網站補查統編 ${m.registryTaxId} 後，確認與既有合作廠商「${matchedVendor.name}」（${matchedVendor.bpCode}）統編完全相符。`,
          suggestion: '匯入時直接將既有廠商升級為 BOTH（業主兼廠商），不重複新增。',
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
    registryAmbiguousCount: payload.masters.filter(m => m.registryStatus === 'AMBIGUOUS').length,
    registryNotFoundCount: payload.masters.filter(m => m.registryStatus === 'NOT_FOUND').length
  };

  fs.writeFileSync(stagingPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`\nDone! Applied ${applied} verified MOEA updates, ${CANDIDATE_NOTES.length} candidate notes, ${newOverlaps} new vendor overlaps.`);
  console.log('Summary:', JSON.stringify(payload.summary, null, 2));
})();
