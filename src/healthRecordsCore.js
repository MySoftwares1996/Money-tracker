/**
 * Pure Health Records helpers, shared by the Health Records screen and the
 * single app backup. File I/O is passed in, so this runs under plain node.
 *
 * Shape: patients[] -> doctors[] -> { prescriptions, reports, vaccinations }[]
 * -> attachments[] ({ id, uri, name, kind: 'image' | 'pdf' }).
 */
import { uid } from './storeCore';

const DOC_TYPE_KEYS = ['prescriptions', 'reports', 'vaccinations'];

/** Every attachment in the tree, flattened. */
export function allAttachments(patients = []) {
  const out = [];
  for (const p of patients) {
    for (const d of p.doctors || []) {
      for (const k of DOC_TYPE_KEYS) {
        for (const doc of d[k] || []) out.push(...(doc.attachments || []));
      }
    }
  }
  return out;
}

/** Rebuilds the tree with every attachment passed through `fn` (may be async). */
async function mapAttachments(patients = [], fn) {
  const out = [];
  for (const p of patients) {
    const doctors = [];
    for (const d of p.doctors || []) {
      const nd = { ...d };
      for (const k of DOC_TYPE_KEYS) {
        const docs = [];
        for (const doc of d[k] || []) {
          const attachments = [];
          for (const a of doc.attachments || []) {
            const mapped = await fn(a);
            if (mapped) attachments.push(mapped);
          }
          docs.push({ ...doc, attachments });
        }
        nd[k] = docs;
      }
      doctors.push(nd);
    }
    out.push({ ...p, doctors });
  }
  return out;
}

const extOf = (uri = '') => (uri.split('?')[0].split('.').pop() || '').toLowerCase();

/**
 * For export: each attachment's file content goes into the JSON as base64,
 * so the one backup file carries the photos and PDFs with it. A file that is
 * missing on disk is skipped rather than failing the whole backup.
 */
export async function packHealthRecords(hr, readBase64) {
  const patients = await mapAttachments(hr?.patients || [], async (a) => {
    try {
      const base64 = await readBase64(a.uri);
      if (!base64) return a;                    // files left out of this backup: keep the reference, so a restore here keeps the file
      return { id: a.id, name: a.name, kind: a.kind, ext: extOf(a.uri) || (a.kind === 'pdf' ? 'pdf' : a.kind === 'file' ? 'bin' : 'jpg'), base64 };
    } catch {
      return null;
    }
  });
  return { ...(hr || {}), patients };
}

/** For restore: writes each embedded file back to local storage and points the record at it. */
export async function unpackHealthRecords(hr, writeBase64, exists = null) {
  const patients = await mapAttachments(hr?.patients || [], async (a) => {
    if (a.uri && !a.base64) return !exists || await exists(a.uri) ? a : null;   // already a local file reference: kept when the file is on this phone
    if (!a.base64) return null;
    const uri = await writeBase64(a.base64, a.ext || (a.kind === 'pdf' ? 'pdf' : a.kind === 'file' ? 'bin' : 'jpg'));
    return { id: a.id || uid(), uri, name: a.name, kind: a.kind === 'pdf' || a.kind === 'file' ? a.kind : 'image' };
  });
  return { ...(hr || {}), patients };
}

function mergeById(cur = [], add = [], mergeOne) {
  const out = [...cur];
  for (const item of add) {
    if (!item) continue;
    const i = out.findIndex((x) => x.id === item.id);
    if (i === -1) out.push(item);
    else if (mergeOne) out[i] = mergeOne(out[i], item);
  }
  return out;
}

/**
 * Merge restore: keeps everything already on the phone and adds what is
 * missing, level by level - a new doctor under an existing patient, or a new
 * report under an existing doctor, is added instead of being dropped because
 * the patient already existed. Where both sides have the same record, the
 * phone's copy wins.
 */
export function mergeHealthRecords(cur = {}, add = {}) {
  const patients = mergeById(cur.patients || [], add.patients || [], (p, ap) => ({
    ...p,
    doctors: mergeById(p.doctors || [], ap.doctors || [], (d, ad) => {
      const nd = { ...d };
      for (const k of DOC_TYPE_KEYS) nd[k] = mergeById(d[k] || [], ad[k] || []);
      return nd;
    }),
  }));
  return { ...cur, patients };
}

/** The old separate Health Records backup file: { app, exportedAt, patients }. */
export const isLegacyHealthBackup = (parsed) => !!parsed && !parsed.data && Array.isArray(parsed.patients);

/* ---------- views for the Health Records screen ---------- */

/** Every record of one person, newest first, each with its doctor and type: { doc, doctor, docType }. */
export function recordsOf(patient) {
  const out = [];
  for (const d of patient?.doctors || []) {
    for (const k of DOC_TYPE_KEYS) for (const doc of d[k] || []) out.push({ doc, doctor: d, docType: k });
  }
  return out.sort((a, b) => new Date(b.doc.date || 0) - new Date(a.doc.date || 0));
}

/** Every record of everyone, newest first, with the person too. */
export function allRecords(patients = []) {
  return patients.flatMap((p) => recordsOf(p).map((r) => ({ ...r, patient: p })))
    .sort((a, b) => new Date(b.doc.date || 0) - new Date(a.doc.date || 0));
}

/** Whole years from a date of birth to `now`; null when unknown. */
export function ageFrom(dob, now = new Date()) {
  if (!dob) return null;
  const b = new Date(dob);
  if (Number.isNaN(b.getTime()) || b > now) return null;
  let age = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) age--;
  return age;
}

/** "AR" from "Amma Rao", "S" from "Self". */
export const initialsOf = (name = '') => String(name).trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0].toUpperCase()).join('') || '?';

/** Records grouped under "October 2026" headings, keeping the newest-first order. */
export function groupByMonth(records = []) {
  const groups = [];
  for (const r of records) {
    const d = new Date(r.doc.date || 0);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) { g = { key, label: d.toLocaleDateString([], { month: 'long', year: 'numeric' }), rows: [] }; groups.push(g); }
    g.rows.push(r);
  }
  return groups;
}

/**
 * Saves one record into a person's tree: under `toDoctorId` and `docType`,
 * taken out of wherever it was before (a record moved to another doctor or
 * type is not left behind as a copy). Returns the new patients list.
 */
export function placeRecord(patients = [], patientId, doc, toDoctorId, docType) {
  return patients.map((p) => {
    if (p.id !== patientId) return p;
    // The doctor is gone (removed while the form was open): leave everything as it was rather than lose the record.
    if (!(p.doctors || []).some((d) => d.id === toDoctorId)) return p;
    return {
      ...p,
      doctors: (p.doctors || []).map((d) => {
        const nd = { ...d };
        for (const k of DOC_TYPE_KEYS) nd[k] = (d[k] || []).filter((x) => x.id !== doc.id);
        if (d.id === toDoctorId) nd[docType] = [...nd[docType], { ...doc, doctorId: toDoctorId, docType, patientId }];
        return nd;
      }),
    };
  });
}

/**
 * Where an id is, for "open this item" (search, a notification): a person, a doctor, or one record.
 * { patientId, doctorId, kind } (kind is 'all' or the record's DOC_TYPE_KEYS entry), or null when it is not there.
 */
export function locateRecord(patients = [], id) {
  if (!id) return null;
  for (const p of patients || []) {
    if (p.id === id) return { patientId: p.id, doctorId: null, kind: 'all' };
    for (const d of p.doctors || []) {
      if (d.id === id) return { patientId: p.id, doctorId: d.id, kind: 'all' };
      for (const k of DOC_TYPE_KEYS) if ((d[k] || []).some((r) => r && r.id === id)) return { patientId: p.id, doctorId: d.id, kind: k };
    }
  }
  return null;
}
