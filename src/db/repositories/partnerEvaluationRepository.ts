import type {
  PartnerCooperationTier,
  PartnerEvalApprovalStatus,
  PartnerEvalDimension,
  PartnerEvalSeverity,
  PartnerEvalStage,
  PartnerEvaluationEvent,
  StoredMediaFile
} from '../../types/erp';
import {
  getDbInstance,
  notifyListeners,
  parseJsonArraySafe,
  saveDatabaseSnapshot
} from '../core/dbContext';
import { recordAuditLog } from './auditRepository';

export const DEFAULT_PARTNER_SCORE_BASE = 85;

export const SEVERITY_DEFAULT_DELTA: Record<PartnerEvalSeverity, number> = {
  POSITIVE: 5,
  MINOR: -2,
  MODERATE: -5,
  MAJOR: -15
};

export interface PartnerEvalSummary {
  partnerId: string;
  scoreBase: number;
  currentScore: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  positiveCount: number;
  minorCount: number;
  moderateCount: number;
  majorCount: number;
  totalApprovedDelta: number;
  lastOccurredDate?: string;
  dimensionStats: Record<
    PartnerEvalDimension,
    { positive: number; negative: number; delta: number }
  >;
}

function emptyDimensionStats(): PartnerEvalSummary['dimensionStats'] {
  return {
    DELIVERY_ACCURACY: { positive: 0, negative: 0, delta: 0 },
    QUALITY: { positive: 0, negative: 0, delta: 0 },
    DOCUMENT_COMPLIANCE: { positive: 0, negative: 0, delta: 0 },
    RESPONSIVENESS: { positive: 0, negative: 0, delta: 0 }
  };
}

function ensureEvaluationSchema(): void {
  const db = getDbInstance();
  if (!db) return;
  try { db.run(`ALTER TABLE business_partners ADD COLUMN isFavorite INTEGER DEFAULT 0;`); } catch (_) {}
  try { db.run(`ALTER TABLE business_partners ADD COLUMN cooperationTier TEXT DEFAULT 'STANDARD';`); } catch (_) {}
  try { db.run(`ALTER TABLE business_partners ADD COLUMN fitTags TEXT DEFAULT '[]';`); } catch (_) {}
  try { db.run(`ALTER TABLE business_partners ADD COLUMN scoreBase REAL DEFAULT 85;`); } catch (_) {}
  try {
    db.run(`
      CREATE TABLE IF NOT EXISTS partner_evaluation_events (
        id TEXT PRIMARY KEY,
        partnerId TEXT NOT NULL,
        projectId TEXT,
        projectName TEXT NOT NULL,
        workScope TEXT,
        stage TEXT NOT NULL DEFAULT 'DELIVERY',
        dimension TEXT NOT NULL DEFAULT 'QUALITY',
        severity TEXT NOT NULL DEFAULT 'MODERATE',
        scoreDelta REAL NOT NULL DEFAULT -5,
        summary TEXT NOT NULL,
        evidenceFiles TEXT DEFAULT '[]',
        occurredDate TEXT NOT NULL,
        reportedById TEXT,
        reportedByName TEXT NOT NULL,
        approvalStatus TEXT NOT NULL DEFAULT 'PENDING',
        reviewedById TEXT,
        reviewedByName TEXT,
        reviewedAt TEXT,
        reviewNote TEXT,
        isDeleted INTEGER DEFAULT 0,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
    `);
  } catch (_) {}
}

function mapEventRow(row: any[]): PartnerEvaluationEvent {
  return {
    id: String(row[0]),
    partnerId: String(row[1]),
    projectId: row[2] ? String(row[2]) : undefined,
    projectName: String(row[3] || ''),
    workScope: row[4] ? String(row[4]) : undefined,
    stage: (String(row[5] || 'DELIVERY') as PartnerEvalStage),
    dimension: (String(row[6] || 'QUALITY') as PartnerEvalDimension),
    severity: (String(row[7] || 'MODERATE') as PartnerEvalSeverity),
    scoreDelta: Number(row[8] ?? 0),
    summary: String(row[9] || ''),
    evidenceFiles: parseJsonArraySafe<StoredMediaFile>(row[10]),
    occurredDate: String(row[11] || ''),
    reportedById: row[12] ? String(row[12]) : undefined,
    reportedByName: String(row[13] || '系統人員'),
    approvalStatus: (String(row[14] || 'PENDING') as PartnerEvalApprovalStatus),
    reviewedById: row[15] ? String(row[15]) : undefined,
    reviewedByName: row[16] ? String(row[16]) : undefined,
    reviewedAt: row[17] ? String(row[17]) : undefined,
    reviewNote: row[18] ? String(row[18]) : undefined,
    isDeleted: Boolean(row[19]),
    createdAt: String(row[20] || ''),
    updatedAt: String(row[21] || '')
  };
}

export function getAllPartnerEvaluationEvents(options?: {
  partnerId?: string;
  approvalStatus?: PartnerEvalApprovalStatus;
}): PartnerEvaluationEvent[] {
  const db = getDbInstance();
  if (!db) return [];
  ensureEvaluationSchema();

  const conditions: string[] = ['isDeleted = 0'];
  const params: any[] = [];
  if (options?.partnerId) {
    conditions.push('partnerId = ?');
    params.push(options.partnerId);
  }
  if (options?.approvalStatus) {
    conditions.push('approvalStatus = ?');
    params.push(options.approvalStatus);
  }

  const sql = `
    SELECT
      id, partnerId, projectId, projectName, workScope, stage, dimension,
      severity, scoreDelta, summary, evidenceFiles, occurredDate,
      reportedById, reportedByName, approvalStatus,
      reviewedById, reviewedByName, reviewedAt, reviewNote,
      isDeleted, createdAt, updatedAt
    FROM partner_evaluation_events
    WHERE ${conditions.join(' AND ')}
    ORDER BY occurredDate DESC, createdAt DESC;
  `;

  try {
    const stmt = db.prepare(sql);
    const results: PartnerEvaluationEvent[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        results.push(mapEventRow(stmt.get()));
      }
    } finally {
      stmt.free();
    }
    return results;
  } catch (err) {
    console.error('getAllPartnerEvaluationEvents failed:', err);
    return [];
  }
}

export function getPartnerEvaluationEvents(partnerId: string): PartnerEvaluationEvent[] {
  return getAllPartnerEvaluationEvents({ partnerId });
}

export function getPartnerEvaluationSummaryMap(): Map<string, PartnerEvalSummary> {
  const db = getDbInstance();
  const map = new Map<string, PartnerEvalSummary>();
  if (!db) return map;
  ensureEvaluationSchema();

  const baseScores = new Map<string, number>();
  try {
    const bpRes = db.exec(
      `SELECT id, scoreBase FROM business_partners WHERE isDeleted = 0;`
    );
    if (bpRes.length && bpRes[0].values) {
      for (const row of bpRes[0].values) {
        const id = String(row[0]);
        const base = row[1] !== null && row[1] !== undefined ? Number(row[1]) : DEFAULT_PARTNER_SCORE_BASE;
        baseScores.set(id, Number.isFinite(base) ? base : DEFAULT_PARTNER_SCORE_BASE);
      }
    }
  } catch (_) {}

  const events = getAllPartnerEvaluationEvents();
  for (const ev of events) {
    let summary = map.get(ev.partnerId);
    if (!summary) {
      const scoreBase = baseScores.get(ev.partnerId) ?? DEFAULT_PARTNER_SCORE_BASE;
      summary = {
        partnerId: ev.partnerId,
        scoreBase,
        currentScore: scoreBase,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
        positiveCount: 0,
        minorCount: 0,
        moderateCount: 0,
        majorCount: 0,
        totalApprovedDelta: 0,
        lastOccurredDate: undefined,
        dimensionStats: emptyDimensionStats()
      };
      map.set(ev.partnerId, summary);
    }

    if (ev.approvalStatus === 'PENDING') {
      summary.pendingCount += 1;
      continue;
    }
    if (ev.approvalStatus === 'REJECTED') {
      summary.rejectedCount += 1;
      continue;
    }

    // APPROVED events count toward score & stats
    summary.approvedCount += 1;
    summary.totalApprovedDelta += ev.scoreDelta;
    if (!summary.lastOccurredDate || ev.occurredDate > summary.lastOccurredDate) {
      summary.lastOccurredDate = ev.occurredDate;
    }
    if (ev.severity === 'POSITIVE') summary.positiveCount += 1;
    else if (ev.severity === 'MINOR') summary.minorCount += 1;
    else if (ev.severity === 'MODERATE') summary.moderateCount += 1;
    else if (ev.severity === 'MAJOR') summary.majorCount += 1;

    const dim = summary.dimensionStats[ev.dimension];
    if (dim) {
      if (ev.scoreDelta > 0) dim.positive += 1;
      else if (ev.scoreDelta < 0) dim.negative += 1;
      dim.delta += ev.scoreDelta;
    }

    summary.currentScore = Math.max(
      0,
      Math.min(100, Math.round(summary.scoreBase + summary.totalApprovedDelta))
    );
  }

  return map;
}

export function recomputePartnerScore(partnerId: string): number {
  const db = getDbInstance();
  if (!db) return DEFAULT_PARTNER_SCORE_BASE;
  ensureEvaluationSchema();

  let scoreBase = DEFAULT_PARTNER_SCORE_BASE;
  try {
    const stmt = db.prepare(`SELECT scoreBase FROM business_partners WHERE id = ? LIMIT 1;`);
    try {
      stmt.bind([partnerId]);
      if (stmt.step()) {
        const val = stmt.get()[0];
        if (val !== null && val !== undefined && Number.isFinite(Number(val))) {
          scoreBase = Number(val);
        }
      }
    } finally {
      stmt.free();
    }
  } catch (_) {}

  let totalDelta = 0;
  try {
    const stmt = db.prepare(`
      SELECT COALESCE(SUM(scoreDelta), 0)
      FROM partner_evaluation_events
      WHERE partnerId = ? AND approvalStatus = 'APPROVED' AND isDeleted = 0;
    `);
    try {
      stmt.bind([partnerId]);
      if (stmt.step()) {
        totalDelta = Number(stmt.get()[0] || 0);
      }
    } finally {
      stmt.free();
    }
  } catch (_) {}

  const nextScore = Math.max(0, Math.min(100, Math.round(scoreBase + totalDelta)));
  const now = new Date().toISOString();
  db.run(`UPDATE business_partners SET currentScore = ?, updatedAt = ? WHERE id = ?;`, [
    nextScore,
    now,
    partnerId
  ]);
  return nextScore;
}

export interface CreatePartnerEvaluationEventInput {
  partnerId: string;
  projectId?: string;
  projectName: string;
  workScope?: string;
  stage: PartnerEvalStage;
  dimension: PartnerEvalDimension;
  severity: PartnerEvalSeverity;
  scoreDelta?: number;
  summary: string;
  evidenceFiles?: StoredMediaFile[];
  occurredDate: string;
  autoApprove?: boolean;
  reviewNote?: string;
}

export function createPartnerEvaluationEvent(
  input: CreatePartnerEvaluationEventInput,
  operator: { id?: string; name: string; canApprove?: boolean }
): PartnerEvaluationEvent {
  const db = getDbInstance();
  if (!db) throw new Error('資料庫尚未初始化');
  ensureEvaluationSchema();

  const cleanSummary = input.summary.trim();
  const cleanProject = input.projectName.trim();
  if (!cleanProject) throw new Error('請選擇或填寫關聯案場名稱');
  if (!cleanSummary) throw new Error('請填寫事件說明');

  const now = new Date().toISOString();
  const id = `PEV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const scoreDelta =
    input.scoreDelta !== undefined && Number.isFinite(Number(input.scoreDelta))
      ? Number(input.scoreDelta)
      : SEVERITY_DEFAULT_DELTA[input.severity];
  const shouldApprove = Boolean(input.autoApprove && operator.canApprove);
  const approvalStatus: PartnerEvalApprovalStatus = shouldApprove ? 'APPROVED' : 'PENDING';

  const record: PartnerEvaluationEvent = {
    id,
    partnerId: input.partnerId,
    projectId: input.projectId?.trim() || undefined,
    projectName: cleanProject,
    workScope: input.workScope?.trim() || undefined,
    stage: input.stage,
    dimension: input.dimension,
    severity: input.severity,
    scoreDelta,
    summary: cleanSummary,
    evidenceFiles: input.evidenceFiles || [],
    occurredDate: input.occurredDate || now.slice(0, 10),
    reportedById: operator.id,
    reportedByName: operator.name || '系統人員',
    approvalStatus,
    reviewedById: shouldApprove ? operator.id : undefined,
    reviewedByName: shouldApprove ? operator.name : undefined,
    reviewedAt: shouldApprove ? now : undefined,
    reviewNote: shouldApprove ? input.reviewNote?.trim() || '主管填報直接核准' : undefined,
    isDeleted: false,
    createdAt: now,
    updatedAt: now
  };

  db.run(
    `
    INSERT INTO partner_evaluation_events (
      id, partnerId, projectId, projectName, workScope, stage, dimension,
      severity, scoreDelta, summary, evidenceFiles, occurredDate,
      reportedById, reportedByName, approvalStatus,
      reviewedById, reviewedByName, reviewedAt, reviewNote,
      isDeleted, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);
  `,
    [
      record.id,
      record.partnerId,
      record.projectId || null,
      record.projectName,
      record.workScope || null,
      record.stage,
      record.dimension,
      record.severity,
      record.scoreDelta,
      record.summary,
      JSON.stringify(record.evidenceFiles || []),
      record.occurredDate,
      record.reportedById || null,
      record.reportedByName,
      record.approvalStatus,
      record.reviewedById || null,
      record.reviewedByName || null,
      record.reviewedAt || null,
      record.reviewNote || null,
      record.createdAt,
      record.updatedAt
    ]
  );

  if (shouldApprove) {
    recomputePartnerScore(record.partnerId);
  }

  recordAuditLog(
    operator.name,
    shouldApprove ? '新增並核准廠商事件' : '提報廠商事件待審',
    'partner_evaluation_events',
    record.id,
    {
      廠商ID: record.partnerId,
      案場: record.projectName,
      階段: record.stage,
      加減分: record.scoreDelta,
      狀態: approvalStatus,
      摘要: record.summary
    },
    operator.id
  );
  return record;
}

export function reviewPartnerEvaluationEvent(
  eventId: string,
  decision: 'APPROVED' | 'REJECTED',
  reviewNote: string,
  reviewer: { id?: string; name: string }
): void {
  const db = getDbInstance();
  if (!db) throw new Error('資料庫尚未初始化');
  ensureEvaluationSchema();

  let partnerId = '';
  try {
    const stmt = db.prepare(`SELECT partnerId FROM partner_evaluation_events WHERE id = ? AND isDeleted = 0 LIMIT 1;`);
    try {
      stmt.bind([eventId]);
      if (stmt.step()) partnerId = String(stmt.get()[0] || '');
    } finally {
      stmt.free();
    }
  } catch (_) {}

  if (!partnerId) throw new Error('找不到該筆廠商事件紀錄');

  const now = new Date().toISOString();
  db.run(
    `
    UPDATE partner_evaluation_events
    SET approvalStatus = ?,
        reviewedById = ?,
        reviewedByName = ?,
        reviewedAt = ?,
        reviewNote = ?,
        updatedAt = ?
    WHERE id = ?;
  `,
    [
      decision,
      reviewer.id || null,
      reviewer.name || '主管',
      now,
      reviewNote.trim() || null,
      now,
      eventId
    ]
  );

  const nextScore = recomputePartnerScore(partnerId);

  recordAuditLog(
    reviewer.name,
    decision === 'APPROVED' ? '核准廠商評分事件' : '退回廠商評分事件',
    'partner_evaluation_events',
    eventId,
    {
      廠商ID: partnerId,
      審核結果: decision,
      審核備註: reviewNote.trim(),
      最新評分: nextScore
    },
    reviewer.id
  );
}

export function deletePartnerEvaluationEvent(
  eventId: string,
  operatorName: string = '系統管理員'
): void {
  const db = getDbInstance();
  if (!db) throw new Error('資料庫尚未初始化');
  ensureEvaluationSchema();

  let partnerId = '';
  try {
    const stmt = db.prepare(`SELECT partnerId FROM partner_evaluation_events WHERE id = ? LIMIT 1;`);
    try {
      stmt.bind([eventId]);
      if (stmt.step()) partnerId = String(stmt.get()[0] || '');
    } finally {
      stmt.free();
    }
  } catch (_) {}

  const now = new Date().toISOString();
  db.run(`UPDATE partner_evaluation_events SET isDeleted = 1, updatedAt = ? WHERE id = ?;`, [
    now,
    eventId
  ]);

  if (partnerId) {
    recomputePartnerScore(partnerId);
  }

  recordAuditLog(
    operatorName,
    '刪除廠商評分事件',
    'partner_evaluation_events',
    eventId
  );
}

export function togglePartnerFavorite(
  partnerId: string,
  nextFavorite: boolean,
  operatorName: string = '系統人員'
): void {
  const db = getDbInstance();
  if (!db) return;
  ensureEvaluationSchema();

  const now = new Date().toISOString();
  db.run(`UPDATE business_partners SET isFavorite = ?, updatedAt = ? WHERE id = ?;`, [
    nextFavorite ? 1 : 0,
    now,
    partnerId
  ]);

  recordAuditLog(
    operatorName,
    nextFavorite ? '設為常用廠商' : '取消常用廠商',
    'business_partners',
    partnerId
  );
}

export function updatePartnerEvaluationProfile(
  partnerId: string,
  patch: {
    cooperationTier?: PartnerCooperationTier;
    fitTags?: string[];
    isFavorite?: boolean;
  },
  operatorName: string = '主管'
): void {
  const db = getDbInstance();
  if (!db) return;
  ensureEvaluationSchema();

  const sets: string[] = [];
  const params: any[] = [];

  if (patch.cooperationTier !== undefined) {
    sets.push('cooperationTier = ?');
    params.push(patch.cooperationTier);
  }
  if (patch.fitTags !== undefined) {
    const cleanTags = Array.from(
      new Set(patch.fitTags.map(t => t.trim()).filter(Boolean))
    );
    sets.push('fitTags = ?');
    params.push(JSON.stringify(cleanTags));
  }
  if (patch.isFavorite !== undefined) {
    sets.push('isFavorite = ?');
    params.push(patch.isFavorite ? 1 : 0);
  }

  if (sets.length === 0) return;

  const now = new Date().toISOString();
  sets.push('updatedAt = ?');
  params.push(now, partnerId);

  db.run(`UPDATE business_partners SET ${sets.join(', ')} WHERE id = ?;`, params);

  recordAuditLog(
    operatorName,
    '更新廠商合作分級與情境標籤',
    'business_partners',
    partnerId,
    patch
  );
}
