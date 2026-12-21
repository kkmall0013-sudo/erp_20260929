import React from 'react';
import { MapPin, Search, Users2 } from 'lucide-react';
import { BusinessPartner, PartnerAddress, PartnerContact } from '../../../types/erp';
import { formatTaiwanPhoneInput } from '../../../utils/phoneFormat';
import { BRANCH_TYPE_LABELS } from '../tabs/PartnerAddressesContactsTab';

interface PartnerBranchesContactsPanelProps {
  partner: BusinessPartner;
  shouldMergeGroup: boolean;
  branchEntityList: Array<{ addr: PartnerAddress; entityName: string }>;
  filteredBranchEntities: Array<{ addr: PartnerAddress; entityName: string }>;
  historicalAddressesCount: number;
  branchSearch: string;
  onBranchSearchChange: (value: string) => void;
  contactEntityList: Array<{
    con: PartnerContact;
    entityName: string;
    resolvedBranchName?: string;
  }>;
}

export const PartnerBranchesContactsPanel: React.FC<PartnerBranchesContactsPanelProps> = ({
  partner,
  shouldMergeGroup,
  branchEntityList,
  filteredBranchEntities,
  historicalAddressesCount,
  branchSearch,
  onBranchSearchChange,
  contactEntityList
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
            <MapPin className="w-4 h-4 text-indigo-600" />
            <span>
              {shouldMergeGroup ? '體系多廠區與據點地址' : '廠區與據點地址'} ({branchEntityList.length})
            </span>
          </h4>
        </div>

        {branchEntityList.length >= 3 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={branchSearch}
              onChange={e => onBranchSearchChange(e.target.value)}
              placeholder="篩選廠區名稱、行號、縣市或電話..."
              className="w-full pl-8 pr-2.5 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        )}

        {branchEntityList.length > 0 ? (
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
            {filteredBranchEntities.map(({ addr, entityName }, idx) => (
              <div
                key={`${entityName}-${addr.id || idx}`}
                className={`p-2.5 rounded-lg border space-y-1 ${
                  addr.addressType === 'FACTORY'
                    ? 'bg-amber-50/40 border-amber-200/80'
                    : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="flex items-center gap-1.5 flex-wrap">
                  {shouldMergeGroup && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200">
                      {entityName}
                    </span>
                  )}
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                    {addr.label || BRANCH_TYPE_LABELS[addr.addressType] || `據點 #${idx + 1}`}
                  </span>
                  {addr.addressType === 'FACTORY' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                      廠區 / 加工廠
                    </span>
                  )}
                  {addr.postalCode && (
                    <span className="font-mono text-[10px] text-slate-500">[{addr.postalCode}]</span>
                  )}
                </div>
                <div className="text-slate-800 font-medium break-words">
                  {addr.fullAddress ||
                    `${addr.city || ''}${addr.district || ''}${addr.streetAddress || ''}` ||
                    '未填寫詳細地址'}
                </div>
                {(addr.phone || addr.fax || addr.contactPerson || addr.notes) && (
                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1 border-t border-slate-200/60">
                    {addr.contactPerson && <span>駐廠：{addr.contactPerson}</span>}
                    {addr.phone && (
                      <span className="font-mono">電話：{formatTaiwanPhoneInput(addr.phone)}</span>
                    )}
                    {addr.fax && (
                      <span className="font-mono">傳真：{formatTaiwanPhoneInput(addr.fax)}</span>
                    )}
                    {addr.notes && <span className="text-amber-800">註：{addr.notes}</span>}
                  </div>
                )}
              </div>
            ))}
            {filteredBranchEntities.length === 0 && (
              <div className="p-3 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg">
                查無符合條件的廠區／據點
              </div>
            )}
            {historicalAddressesCount > 0 && (
              <div className="text-[11px] text-slate-400 pt-1">
                另有 {historicalAddressesCount} 筆已封存歷史舊址（可於編輯器內檢視）
              </div>
            )}
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700">
            {partner.address || '未登記地址'}
          </div>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
        <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
          <Users2 className="w-4 h-4 text-indigo-600" />
          <span>
            {shouldMergeGroup ? '體系聯絡人名冊' : '聯絡人名冊'} ({contactEntityList.length})
          </span>
        </h4>
        {contactEntityList.length > 0 ? (
          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
            {contactEntityList.map(({ con, entityName, resolvedBranchName }, idx) => (
              <div
                key={`${entityName}-${con.id || idx}`}
                className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                      {shouldMergeGroup && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                          {entityName}
                        </span>
                      )}
                      <span>{con.name || '未命名聯絡人'}</span>
                      {con.title && (
                        <span className="text-[11px] font-normal text-slate-500">· {con.title}</span>
                      )}
                      {resolvedBranchName && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                          📍 {resolvedBranchName}
                        </span>
                      )}
                    </div>
                    {con.email && <div className="text-[11px] text-slate-500 mt-0.5">{con.email}</div>}
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-700 shrink-0">
                    {con.mobile && <div>{formatTaiwanPhoneInput(con.mobile)}</div>}
                    {con.phone && (
                      <div className="text-slate-500">
                        {formatTaiwanPhoneInput(con.phone)}
                        {con.extension ? ` #${con.extension}` : ''}
                      </div>
                    )}
                  </div>
                </div>
                {con.notes && (
                  <div className="text-[11px] text-amber-900 bg-amber-50/75 border border-amber-200/70 rounded px-2 py-0.5">
                    備註：{con.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
            尚無額外聯絡人窗口
          </div>
        )}
      </section>
    </div>
  );
};
