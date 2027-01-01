import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  FilePlus2,
  FileSignature,
  FileText,
  Palette,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { HrEmployeeDto } from '../types/operations.ts';
import {
  type AuthorizedSignatoryDto,
  LETTERHEAD_ACCENT_PRESETS,
  LETTER_PRESET_TEMPLATES,
  LETTER_TYPE_LABELS,
  type LetterheadLayout,
  type LetterheadLogoStyle,
  type LetterheadPadDto,
  type LettersSubTab,
  type OfficialLetterDto,
  type OfficialLetterStatus,
  type OfficialLetterType,
  generateLetterReferenceNumber,
  sanitizeSignatureDataUrl,
} from '../types/documents.ts';
import {
  LetterheadPadStationerySpecimen,
  OfficialLetterPaperPreview,
  RoundVerifiedLogoSeal,
} from './LetterheadPreviewSheet.tsx';
import { SignaturePadInput } from './SignaturePadInput.tsx';
import { exportOfficialLetterDocx } from '../utils/docxBuilder.ts';
import { downloadOfficialLetterPdf } from '../utils/invoicePdf.ts';

export interface LetterheadStudioViewProps {
  activeSubTab: LettersSubTab;
  isAdmin: boolean;
  prefillEmployee?: HrEmployeeDto | null;
  onConsumePrefillEmployee?: () => void;
}

function makeBlankLetter(
  defaultPad: LetterheadPadDto | null,
  defaultSignatory: AuthorizedSignatoryDto | null = null
): OfficialLetterDto {
  const today = new Date().toISOString().slice(0, 10);
  const preset = LETTER_PRESET_TEMPLATES[0];
  const org = defaultPad?.organizationName || 'QUBRIX BY ZORTED LABS';
  const sigName = defaultSignatory?.fullName || defaultPad?.signatoryName || 'Shafin Ahmed';
  const sigTitle =
    defaultSignatory?.designation || defaultPad?.signatoryTitle || 'Founder & Chief Executive Officer';
  const built = preset.build({
    organizationName: org,
    recipientName: '',
    recipientRole: '',
    department: '',
    effectiveDate: today,
    compensationSummary: '',
    signatoryName: sigName,
  });
  return {
    id: 0,
    referenceNumber: generateLetterReferenceNumber(),
    letterheadId: defaultPad?.id ?? null,
    letterType: 'appointment',
    title: built.title,
    subject: built.subject,
    recipientName: '',
    recipientEmail: '',
    recipientAddress: '',
    recipientRole: '',
    department: '',
    effectiveDate: today,
    compensationSummary: '',
    bodyContent: built.bodyContent,
    signatoryName: sigName,
    signatoryTitle: sigTitle,
    signatoryDepartment: defaultSignatory?.department || 'Executive Leadership',
    signatoryEmail: defaultSignatory?.email || 'office@qubrix.app',
    signatoryEmployeeCode: defaultSignatory?.employeeCode || 'AUTH-001',
    signatorySignatureDataUrl: defaultSignatory?.signatureDataUrl || '',
    status: 'draft',
    issuedDate: today,
    createdByEmail: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function makeBlankSignatory(): AuthorizedSignatoryDto {
  return {
    id: 0,
    fullName: '',
    designation: '',
    department: '',
    email: '',
    phone: '',
    employeeCode: '',
    signatureDataUrl: '',
    isDefault: false,
    isActive: true,
    createdByEmail: '',
    createdAt: '',
    updatedAt: '',
  };
}

function makeBlankPad(): LetterheadPadDto {
  return {
    id: 0,
    name: '',
    organizationName: 'QUBRIX BY ZORTED LABS',
    tagline: 'Quantitative Market Intelligence & Enterprise Research Systems',
    registrationNo: 'REG-ZL-2026',
    email: 'office@qubrix.app',
    phone: '+1 (415) 890-4420',
    website: 'https://qubrix.app',
    address: '548 Market St, Suite 41200, San Francisco, CA 94104',
    accentColor: '#0F172A',
    logoStyle: 'quantum_cube',
    headerLayout: 'executive_band',
    footerText: 'Official Corporate Correspondence · Verify document reference with Human Resources',
    signatoryName: 'Shafin Ahmed',
    signatoryTitle: 'Founder & Chief Executive Officer',
    isDefault: false,
    createdByEmail: '',
    createdAt: '',
    updatedAt: '',
  };
}

export const LetterheadStudioView: React.FC<LetterheadStudioViewProps> = ({
  activeSubTab,
  isAdmin,
  prefillEmployee,
  onConsumePrefillEmployee,
}) => {
  const { getToken } = useAuth();
  const [letterheads, setLetterheads] = useState<LetterheadPadDto[]>([]);
  const [letters, setLetters] = useState<OfficialLetterDto[]>([]);
  const [signatories, setSignatories] = useState<AuthorizedSignatoryDto[]>([]);
  const [employees, setEmployees] = useState<HrEmployeeDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [draftLetter, setDraftLetter] = useState<OfficialLetterDto>(() => makeBlankLetter(null));
  const [draftPad, setDraftPad] = useState<LetterheadPadDto>(() => makeBlankPad());
  const [draftSignatory, setDraftSignatory] = useState<AuthorizedSignatoryDto>(() => makeBlankSignatory());
  const [archiveFilter, setArchiveFilter] = useState<'all' | OfficialLetterStatus>('all');
  const [archiveQuery, setArchiveQuery] = useState('');
  const [paperTone, setPaperTone] = useState<'archival' | 'gallery'>('archival');

  const defaultSignatory =
    signatories.find((s) => s.isDefault && s.isActive) ||
    signatories.find((s) => s.isActive) ||
    signatories[0] ||
    null;

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [docRes, hrmRes] = await Promise.all([
        siteFetch('/api/documents/overview', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        siteFetch('/api/hrm/overview', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const docJson = await docRes.json();
      if (!docRes.ok) throw new Error(docJson.error || 'Failed to load letterhead studio');
      const loadedPads = (docJson.letterheads || []) as LetterheadPadDto[];
      const loadedLetters = (docJson.letters || []) as OfficialLetterDto[];
      const loadedSignatories = (docJson.signatories || []) as AuthorizedSignatoryDto[];
      setLetterheads(loadedPads);
      setLetters(loadedLetters);
      setSignatories(loadedSignatories);

      if (hrmRes.ok) {
        const hrmJson = await hrmRes.json();
        setEmployees((hrmJson.employees || []) as HrEmployeeDto[]);
      }

      const defaultPad = loadedPads.find((p) => p.isDefault) || loadedPads[0] || null;
      const defaultSig =
        loadedSignatories.find((s) => s.isDefault && s.isActive) ||
        loadedSignatories.find((s) => s.isActive) ||
        loadedSignatories[0] ||
        null;

      setDraftLetter((prev) => {
        if (prev.id > 0 || prev.recipientName.trim()) return prev;
        return makeBlankLetter(defaultPad, defaultSig);
      });
      setDraftPad((prev) => (prev.id > 0 || prev.name.trim() ? prev : defaultPad || makeBlankPad()));
      setDraftSignatory((prev) =>
        prev.id > 0 || prev.fullName.trim() ? prev : defaultSig || makeBlankSignatory()
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load documents studio.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  // Apply employee prefill if navigated from HRM Directory
  useEffect(() => {
    if (!prefillEmployee) return;
    const defaultPad = letterheads.find((p) => p.isDefault) || letterheads[0] || null;
    const type: OfficialLetterType =
      prefillEmployee.employmentType === 'intern' ? 'internship' : 'appointment';
    const tpl =
      LETTER_PRESET_TEMPLATES.find((t) => t.type === type) || LETTER_PRESET_TEMPLATES[0];
    const comp =
      prefillEmployee.baseSalaryUsd > 0
        ? `$${prefillEmployee.baseSalaryUsd.toLocaleString()} / month`
        : 'Per Executive Schedule';
    const built = tpl.build({
      organizationName: defaultPad?.organizationName || 'QUBRIX BY ZORTED LABS',
      recipientName: prefillEmployee.fullName,
      recipientRole: prefillEmployee.jobTitle,
      department: prefillEmployee.department,
      effectiveDate: prefillEmployee.startDate,
      compensationSummary: comp,
      signatoryName: defaultSignatory?.fullName || defaultPad?.signatoryName || 'Shafin Ahmed',
    });

    setDraftLetter({
      ...makeBlankLetter(defaultPad, defaultSignatory),
      letterType: type,
      title: built.title,
      subject: built.subject,
      recipientName: prefillEmployee.fullName,
      recipientEmail: prefillEmployee.email,
      recipientRole: prefillEmployee.jobTitle,
      department: prefillEmployee.department,
      effectiveDate: prefillEmployee.startDate,
      compensationSummary: comp,
      bodyContent: built.bodyContent,
    });
    setFeedback(`Pre-filled ${LETTER_TYPE_LABELS[type]} for ${prefillEmployee.fullName}.`);
    onConsumePrefillEmployee?.();
  }, [prefillEmployee, letterheads, defaultSignatory, onConsumePrefillEmployee]);

  const activePad =
    letterheads.find((p) => p.id === draftLetter.letterheadId) ||
    letterheads.find((p) => p.isDefault) ||
    letterheads[0] ||
    makeBlankPad();

  const applyTemplatePreset = (type: OfficialLetterType) => {
    const tpl = LETTER_PRESET_TEMPLATES.find((t) => t.type === type);
    if (!tpl) return;
    const built = tpl.build({
      organizationName: activePad.organizationName,
      recipientName: draftLetter.recipientName,
      recipientRole: draftLetter.recipientRole,
      department: draftLetter.department,
      effectiveDate: draftLetter.effectiveDate || new Date().toISOString().slice(0, 10),
      compensationSummary: draftLetter.compensationSummary,
      signatoryName: draftLetter.signatoryName || activePad.signatoryName,
    });
    setDraftLetter((prev) => ({
      ...prev,
      letterType: type,
      title: built.title,
      subject: built.subject,
      bodyContent: built.bodyContent,
    }));
  };

  const applyEmployeeFill = (empIdStr: string) => {
    if (!empIdStr) return;
    const emp = employees.find((e) => e.id === Number(empIdStr));
    if (!emp) return;
    const comp =
      emp.baseSalaryUsd > 0 ? `$${emp.baseSalaryUsd.toLocaleString()} / month` : draftLetter.compensationSummary;
    const tpl =
      LETTER_PRESET_TEMPLATES.find((t) => t.type === draftLetter.letterType) ||
      LETTER_PRESET_TEMPLATES[0];
    const built = tpl.build({
      organizationName: activePad.organizationName,
      recipientName: emp.fullName,
      recipientRole: emp.jobTitle,
      department: emp.department,
      effectiveDate: emp.startDate,
      compensationSummary: comp,
      signatoryName: draftLetter.signatoryName || activePad.signatoryName,
    });
    setDraftLetter((prev) => ({
      ...prev,
      recipientName: emp.fullName,
      recipientEmail: emp.email,
      recipientRole: emp.jobTitle,
      department: emp.department,
      effectiveDate: emp.startDate,
      compensationSummary: comp,
      title: built.title,
      subject: built.subject,
      bodyContent: built.bodyContent,
    }));
  };

  const handleSaveLetter = async (targetStatus?: OfficialLetterStatus) => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const payload = {
        ...draftLetter,
        id: draftLetter.id > 0 ? draftLetter.id : undefined,
        letterheadId: activePad.id > 0 ? activePad.id : null,
        status: targetStatus ?? draftLetter.status,
      };
      const res = await siteFetch('/api/documents/letters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save letter');
      const saved = json.letter as OfficialLetterDto;
      setDraftLetter(saved);
      setFeedback(`Saved ${saved.referenceNumber} (${saved.status.toUpperCase()}) to archive.`);
      await loadDocuments();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save letter.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePad = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/documents/letterheads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...draftPad,
          id: draftPad.id > 0 ? draftPad.id : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save letterhead pad');
      setDraftPad(json.letterhead as LetterheadPadDto);
      setFeedback(`Saved letterhead pad "${json.letterhead.name}".`);
      await loadDocuments();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save letterhead pad.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePad = async (id: number) => {
    setBusy(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/documents/letterheads/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to delete letterhead pad');
      }
      if (draftPad.id === id) setDraftPad(makeBlankPad());
      await loadDocuments();
      setFeedback('Letterhead pad removed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLetter = async (id: number) => {
    setBusy(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/documents/letters/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to delete letter');
      }
      if (draftLetter.id === id) setDraftLetter(makeBlankLetter(activePad));
      await loadDocuments();
      setFeedback('Letter deleted from archive.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/documents/signatories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...draftSignatory,
          id: draftSignatory.id > 0 ? draftSignatory.id : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save authorized signatory');
      setDraftSignatory(json.signatory as AuthorizedSignatoryDto);
      setFeedback(`Saved authorized signatory "${json.signatory.fullName}".`);
      await loadDocuments();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save signatory.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSignatory = async (id: number) => {
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/documents/signatories/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to delete authorized signatory');
      }
      if (draftSignatory.id === id) setDraftSignatory(makeBlankSignatory());
      await loadDocuments();
      setFeedback('Authorized signatory removed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Delete signatory failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectLetterSignatory = (sigIdStr: string) => {
    if (!sigIdStr) return;
    const found = signatories.find((s) => s.id === Number(sigIdStr));
    if (!found) return;
    setDraftLetter((prev) => ({
      ...prev,
      signatoryName: found.fullName,
      signatoryTitle: found.designation,
      signatoryDepartment: found.department,
      signatoryEmail: found.email,
      signatoryEmployeeCode: found.employeeCode,
      signatorySignatureDataUrl: found.signatureDataUrl,
    }));
  };

  const handleExportPdf = () => {
    downloadOfficialLetterPdf(draftLetter, activePad, defaultSignatory);
    setFeedback(`Exported ${draftLetter.referenceNumber}.pdf with "${activePad.name}" letterhead & verified seal.`);
  };

  const handleExportDocx = async () => {
    await exportOfficialLetterDocx(draftLetter, activePad, defaultSignatory);
    setFeedback(`Exported ${draftLetter.referenceNumber}.docx with letterhead, signature & verified seal.`);
  };

  const insertBodySnippet = (snippet: string) => {
    setDraftLetter((prev) => ({
      ...prev,
      bodyContent: `${prev.bodyContent.trimEnd()}\n${snippet}`,
    }));
  };

  const filteredArchive = letters.filter((l) => {
    if (archiveFilter !== 'all' && l.status !== archiveFilter) return false;
    const q = archiveQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.referenceNumber.toLowerCase().includes(q) ||
      l.recipientName.toLowerCase().includes(q) ||
      l.subject.toLowerCase().includes(q) ||
      l.title.toLowerCase().includes(q) ||
      l.department.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Studio Header Bar (no internal sub-tabs — driven strictly by sidebar sub-menu) */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <FileSignature className="w-5 h-5 text-sky-500 dark:text-sky-400" />
            {activeSubTab === 'composer' && 'Official Letter Writer & Letterhead Studio'}
            {activeSubTab === 'pads' && 'Corporate Letterhead Pads Designer'}
            {activeSubTab === 'signatories' && 'Authorized Signatories & Verified Corporate Seals'}
            {activeSubTab === 'archive' && 'Issued & Draft Official Letters Archive'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Author Appointment Letters, Internship Letters, Offers, Certificates, or custom correspondence with multi-officer signatures, the round Qubrix Verified Seal, and PDF / Word (.docx) export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDocuments}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* SUB-TAB 1: LETTER WRITER & LIVE A4 LETTERHEAD PREVIEW */}
      {activeSubTab === 'composer' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Editor Panel (5 cols on XL) */}
          <section className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Document Editor
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDraftLetter(makeBlankLetter(activePad, defaultSignatory));
                  setFeedback('Started a fresh letter draft.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                New Draft
              </button>
            </div>

            {/* Letterhead Pad & Template Preset Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Letterhead Pad
                </span>
                <select
                  value={activePad.id || ''}
                  onChange={(e) =>
                    setDraftLetter((p) => ({
                      ...p,
                      letterheadId: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                >
                  {letterheads.map((pad) => (
                    <option key={pad.id} value={pad.id}>
                      {pad.name} {pad.isDefault ? '(Default)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Auto-Fill from HR Directory
                </span>
                <select
                  defaultValue=""
                  onChange={(e) => applyEmployeeFill(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                >
                  <option value="">Select Employee (Optional)...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} · {emp.jobTitle}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Template Preset Buttons */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                Letter Template Preset (1-Click Fill)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {LETTER_PRESET_TEMPLATES.map((tpl) => {
                  const active = draftLetter.letterType === tpl.type;
                  return (
                    <button
                      key={tpl.type}
                      type="button"
                      onClick={() => applyTemplatePreset(tpl.type)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-200'
                          : 'bg-slate-50 dark:bg-[#080C14] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-slate-400'
                      }`}
                      title={tpl.description}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ref # + Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Reference #</span>
                <input
                  type="text"
                  value={draftLetter.referenceNumber}
                  onChange={(e) =>
                    setDraftLetter((p) => ({ ...p, referenceNumber: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Issued Date</span>
                <input
                  type="date"
                  value={draftLetter.issuedDate}
                  onChange={(e) => setDraftLetter((p) => ({ ...p, issuedDate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Effective / Start Date</span>
                <input
                  type="text"
                  value={draftLetter.effectiveDate}
                  onChange={(e) => setDraftLetter((p) => ({ ...p, effectiveDate: e.target.value }))}
                  placeholder="YYYY-MM-DD or text"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            {/* Recipient Block */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Recipient Full Name *</span>
                <input
                  type="text"
                  value={draftLetter.recipientName}
                  onChange={(e) => setDraftLetter((p) => ({ ...p, recipientName: e.target.value }))}
                  placeholder="e.g. Ariana Rahman"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Designation / Role</span>
                <input
                  type="text"
                  value={draftLetter.recipientRole}
                  onChange={(e) => setDraftLetter((p) => ({ ...p, recipientRole: e.target.value }))}
                  placeholder="e.g. Software Engineering Intern"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Department</span>
                <input
                  type="text"
                  value={draftLetter.department}
                  onChange={(e) => setDraftLetter((p) => ({ ...p, department: e.target.value }))}
                  placeholder="e.g. Platform & Quant Engineering"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Recipient Email</span>
                <input
                  type="email"
                  value={draftLetter.recipientEmail}
                  onChange={(e) =>
                    setDraftLetter((p) => ({ ...p, recipientEmail: e.target.value }))
                  }
                  placeholder="candidate@example.com"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Recipient Address</span>
                <input
                  type="text"
                  value={draftLetter.recipientAddress}
                  onChange={(e) =>
                    setDraftLetter((p) => ({ ...p, recipientAddress: e.target.value }))
                  }
                  placeholder="Street, City, Country"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Compensation / Stipend Summary</span>
                <input
                  type="text"
                  value={draftLetter.compensationSummary}
                  onChange={(e) =>
                    setDraftLetter((p) => ({ ...p, compensationSummary: e.target.value }))
                  }
                  placeholder="e.g. $2,000/mo stipend or $90k/yr"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            {/* Subject Line */}
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-500">Official Subject Line *</span>
              <input
                type="text"
                value={draftLetter.subject}
                onChange={(e) => setDraftLetter((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-2.5 py-1.5 font-medium rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
              />
            </label>

            {/* Body Editor */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  Letter Body (Use **bold** and &ldquo;- &rdquo; for bullets)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertBodySnippet('**Key Highlight:** ')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    + Bold
                  </button>
                  <button
                    type="button"
                    onClick={() => insertBodySnippet('- **Clause:** Details here.')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    + Bullet
                  </button>
                </div>
              </div>
              <textarea
                rows={11}
                value={draftLetter.bodyContent}
                onChange={(e) => setDraftLetter((p) => ({ ...p, bodyContent: e.target.value }))}
                className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100 font-sans leading-relaxed"
              />
            </div>

            {/* Multi-Person Signatory Selection & Live Signature Pad */}
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-sky-500" />
                  Authorized Signatory &amp; Signature
                </span>
                <select
                  value=""
                  onChange={(e) => handleSelectLetterSignatory(e.target.value)}
                  className="px-2.5 py-1 rounded-md bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-[11px] text-slate-900 dark:text-slate-100"
                >
                  <option value="">Choose Authorized Officer...</option>
                  {signatories
                    .filter((s) => s.isActive)
                    .map((sig) => (
                      <option key={sig.id} value={sig.id}>
                        {sig.fullName} · {sig.designation}
                        {sig.isDefault ? ' (Default)' : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Signatory Name *</span>
                  <input
                    type="text"
                    value={draftLetter.signatoryName}
                    onChange={(e) => setDraftLetter((p) => ({ ...p, signatoryName: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Signatory Designation</span>
                  <input
                    type="text"
                    value={draftLetter.signatoryTitle}
                    onChange={(e) => setDraftLetter((p) => ({ ...p, signatoryTitle: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Signatory Department</span>
                  <input
                    type="text"
                    value={draftLetter.signatoryDepartment}
                    onChange={(e) =>
                      setDraftLetter((p) => ({ ...p, signatoryDepartment: e.target.value }))
                    }
                    placeholder="e.g. People & Legal Operations"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Officer Auth ID &amp; Email</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    <input
                      type="text"
                      value={draftLetter.signatoryEmployeeCode}
                      onChange={(e) =>
                        setDraftLetter((p) => ({ ...p, signatoryEmployeeCode: e.target.value }))
                      }
                      placeholder="AUTH-002"
                      className="col-span-2 px-2 py-1.5 font-mono rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="email"
                      value={draftLetter.signatoryEmail}
                      onChange={(e) =>
                        setDraftLetter((p) => ({ ...p, signatoryEmail: e.target.value }))
                      }
                      placeholder="officer@qubrix.app"
                      className="col-span-3 px-2 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </label>
              </div>

              <SignaturePadInput
                value={draftLetter.signatorySignatureDataUrl}
                onChange={(url) =>
                  setDraftLetter((p) => ({ ...p, signatorySignatureDataUrl: url }))
                }
                label="Signatory Handwritten Signature (Optional override for this letter)"
                height={104}
              />
            </div>

            {/* Save / Issue Actions */}
            <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSaveLetter('draft')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/[0.15] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSaveLetter('issued')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                Issue &amp; Archive
              </button>
            </div>
          </section>

          {/* Right Live Paper Preview + Export Toolbar (7 cols on XL) */}
          <section className="xl:col-span-7 space-y-4">
            <div className="p-4 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Live A4 Letterhead Preview
                  </span>{' '}
                  · Pad: {activePad.name || 'Default'}
                </span>
                <div className="inline-flex rounded-md border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-[#06090F] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPaperTone('archival')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      paperTone === 'archival'
                        ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Archival Ivory
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperTone('gallery')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      paperTone === 'gallery'
                        ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Gallery Crisp
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={handleExportDocx}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Download Word (.docx)
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.15] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                  title="Print Document"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            <OfficialLetterPaperPreview
              letter={draftLetter}
              pad={activePad}
              fallbackSignatory={defaultSignatory}
              paperTone={paperTone}
            />
          </section>
        </div>
      )}

      {/* SUB-TAB 2: LETTERHEAD PADS DESIGNER */}
      {activeSubTab === 'pads' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Saved Pads List + Form */}
          <section className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Palette className="w-4 h-4 text-sky-500" />
                Saved Letterhead Pads ({letterheads.length})
              </h3>
              <button
                type="button"
                onClick={() => setDraftPad(makeBlankPad())}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                New Pad
              </button>
            </div>

            <div className="space-y-2">
              {letterheads.map((pad) => (
                <div
                  key={pad.id}
                  className={`p-3 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                    draftPad.id === pad.id
                      ? 'border-sky-500/50 bg-sky-500/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#080C14]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDraftPad(pad)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {pad.name} {pad.isDefault ? '· Default' : ''}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {pad.organizationName} · {pad.headerLayout.replace('_', ' ')}
                    </div>
                  </button>
                  {isAdmin && letterheads.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeletePad(pad.id)}
                      className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10"
                      title="Delete Letterhead Pad"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleSavePad} className="space-y-3 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Pad Template Name *</span>
                  <input
                    type="text"
                    required
                    value={draftPad.name}
                    onChange={(e) => setDraftPad((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Executive Slate"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Organization Name *</span>
                  <input
                    type="text"
                    required
                    value={draftPad.organizationName}
                    onChange={(e) =>
                      setDraftPad((p) => ({ ...p, organizationName: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Organization Tagline</span>
                <input
                  type="text"
                  value={draftPad.tagline}
                  onChange={(e) => setDraftPad((p) => ({ ...p, tagline: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Header Layout</span>
                  <select
                    value={draftPad.headerLayout}
                    onChange={(e) =>
                      setDraftPad((p) => ({ ...p, headerLayout: e.target.value as LetterheadLayout }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  >
                    <option value="executive_band">Executive Slate Band</option>
                    <option value="editorial_split">Editorial Split Rule</option>
                    <option value="classic_centered">Classic Centered Crest</option>
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Emblem Style</span>
                  <select
                    value={draftPad.logoStyle}
                    onChange={(e) =>
                      setDraftPad((p) => ({
                        ...p,
                        logoStyle: e.target.value as LetterheadLogoStyle,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  >
                    <option value="quantum_cube">Quantum Hexagon</option>
                    <option value="crest">Institutional Crest</option>
                    <option value="monogram">Circle Monogram</option>
                    <option value="minimal">Minimal Square</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-500 block">Accent Palette</span>
                <div className="flex flex-wrap items-center gap-2">
                  {LETTERHEAD_ACCENT_PRESETS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setDraftPad((p) => ({ ...p, accentColor: c.hex }))}
                      className={`w-7 h-7 rounded-md border-2 transition-transform ${
                        draftPad.accentColor.toUpperCase() === c.hex
                          ? 'border-sky-400 scale-110'
                          : 'border-white/20'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.label}
                    />
                  ))}
                  <input
                    type="text"
                    value={draftPad.accentColor}
                    onChange={(e) => setDraftPad((p) => ({ ...p, accentColor: e.target.value }))}
                    className="w-24 px-2 py-1 font-mono rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Email</span>
                  <input
                    type="email"
                    value={draftPad.email}
                    onChange={(e) => setDraftPad((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Phone</span>
                  <input
                    type="text"
                    value={draftPad.phone}
                    onChange={(e) => setDraftPad((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Website</span>
                  <input
                    type="text"
                    value={draftPad.website}
                    onChange={(e) => setDraftPad((p) => ({ ...p, website: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Registration / Tax ID</span>
                  <input
                    type="text"
                    value={draftPad.registrationNo}
                    onChange={(e) => setDraftPad((p) => ({ ...p, registrationNo: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Registered Office Address</span>
                <input
                  type="text"
                  value={draftPad.address}
                  onChange={(e) => setDraftPad((p) => ({ ...p, address: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Default Signatory Name</span>
                  <input
                    type="text"
                    value={draftPad.signatoryName}
                    onChange={(e) => setDraftPad((p) => ({ ...p, signatoryName: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Default Signatory Title</span>
                  <input
                    type="text"
                    value={draftPad.signatoryTitle}
                    onChange={(e) => setDraftPad((p) => ({ ...p, signatoryTitle: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-500">Running Footer Text</span>
                <input
                  type="text"
                  value={draftPad.footerText}
                  onChange={(e) => setDraftPad((p) => ({ ...p, footerText: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftPad.isDefault}
                  onChange={(e) => setDraftPad((p) => ({ ...p, isDefault: e.target.checked }))}
                />
                <span>Set as default organization letterhead pad (also applied to Invoices &amp; Letters)</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-40"
              >
                {draftPad.id > 0 ? 'Update Letterhead Pad' : 'Create Letterhead Pad'}
              </button>
            </form>
          </section>

          {/* Live Letterhead Pad Header/Footer Sheet Preview */}
          <section className="xl:col-span-7 space-y-4">
            <div className="p-4 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Live Letterhead Stationery Specimen
                </span>{' '}
                · Applied cleanly to PDF &amp; Word (.docx)
              </span>
              <div className="inline-flex rounded-md border border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-[#06090F] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPaperTone('archival')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    paperTone === 'archival'
                      ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Archival Ivory
                </button>
                <button
                  type="button"
                  onClick={() => setPaperTone('gallery')}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    paperTone === 'gallery'
                      ? 'bg-white dark:bg-white/[0.12] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Gallery Crisp
                </button>
              </div>
            </div>
            <LetterheadPadStationerySpecimen pad={draftPad} paperTone={paperTone} />
          </section>
        </div>
      )}

      {/* SUB-TAB 3: ARCHIVE */}
      {activeSubTab === 'archive' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Archive className="w-4 h-4 text-sky-500" />
              Saved &amp; Issued Official Letters ({filteredArchive.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="search"
                value={archiveQuery}
                onChange={(e) => setArchiveQuery(e.target.value)}
                placeholder="Search ref #, recipient, subject..."
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
              />
              <select
                value={archiveFilter}
                onChange={(e) => setArchiveFilter(e.target.value as typeof archiveFilter)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Statuses</option>
                <option value="issued">Issued</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                  <th className="py-2.5 px-3">Ref #</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Issued Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Exports &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] tabular-nums">
                {filteredArchive.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No saved letters match this filter yet.
                    </td>
                  </tr>
                ) : (
                  filteredArchive.map((ltr) => {
                    const pad =
                      letterheads.find((p) => p.id === ltr.letterheadId) ||
                      letterheads.find((p) => p.isDefault) ||
                      activePad;
                    return (
                      <tr key={ltr.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                        <td className="py-2.5 px-3 font-mono font-semibold text-sky-600 dark:text-sky-300">
                          {ltr.referenceNumber}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {LETTER_TYPE_LABELS[ltr.letterType] || ltr.letterType}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {ltr.recipientName}
                          </div>
                          {ltr.recipientRole && (
                            <div className="text-[11px] text-slate-500">{ltr.recipientRole}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs truncate" title={ltr.subject}>
                          {ltr.subject}
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">{ltr.issuedDate}</td>
                        <td className="py-2.5 px-3 uppercase font-semibold">
                          <span
                            className={
                              ltr.status === 'issued'
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : 'text-amber-600 dark:text-amber-300'
                            }
                          >
                            {ltr.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => downloadOfficialLetterPdf(ltr, pad, defaultSignatory)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[11px] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                            title="Export Letterhead PDF"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportOfficialLetterDocx(ltr, pad, defaultSignatory)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[11px] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                            title="Export Word (.docx) with Letterhead"
                          >
                            <FileText className="w-3 h-3" />
                            DOCX
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftLetter(ltr);
                              setFeedback(
                                `Loaded ${ltr.referenceNumber} into editor. Select "Letter Writer" in the sidebar to edit.`
                              );
                            }}
                            className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-200"
                          >
                            Load
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLetter(ltr.id)}
                              className="p-1 rounded text-rose-500 hover:bg-rose-500/10 align-middle"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {/* SUB-TAB 4: AUTHORIZED SIGNATORIES & ROUND SEAL */}
      {activeSubTab === 'signatories' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Authorized Officers Roster & Editor */}
          <section className="xl:col-span-6 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-sky-500" />
                Authorized Signatories Roster ({signatories.length})
              </h3>
              <button
                type="button"
                onClick={() => setDraftSignatory(makeBlankSignatory())}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Add Officer
              </button>
            </div>

            <div className="space-y-2">
              {signatories.map((sig) => (
                <div
                  key={sig.id}
                  className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
                    draftSignatory.id === sig.id
                      ? 'border-sky-500/50 bg-sky-500/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#080C14]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDraftSignatory(sig)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                      <span>{sig.fullName}</span>
                      {sig.employeeCode && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                          {sig.employeeCode}
                        </span>
                      )}
                      {sig.isDefault && (
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                          Default
                        </span>
                      )}
                      {!sig.isActive && (
                        <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {sig.designation}
                      {sig.department ? ` · ${sig.department}` : ''}
                      {sig.email ? ` · ${sig.email}` : ''}
                    </div>
                  </button>

                  {sanitizeSignatureDataUrl(sig.signatureDataUrl) && (
                    <img
                      src={sanitizeSignatureDataUrl(sig.signatureDataUrl)}
                      alt={`${sig.fullName} signature`}
                      className="h-8 w-20 object-contain bg-white rounded border border-slate-200 px-1 shrink-0"
                    />
                  )}

                  {isAdmin && signatories.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteSignatory(sig.id)}
                      className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10 shrink-0"
                      title="Delete Authorized Officer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={handleSaveSignatory}
              className="space-y-3 pt-3 border-t border-slate-200 dark:border-white/[0.08]"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Officer Full Name *</span>
                  <input
                    type="text"
                    required
                    value={draftSignatory.fullName}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, fullName: e.target.value }))
                    }
                    placeholder="e.g. Nadia Karim"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Designation / Title *</span>
                  <input
                    type="text"
                    required
                    value={draftSignatory.designation}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, designation: e.target.value }))
                    }
                    placeholder="e.g. Director of People & Operations"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Department</span>
                  <input
                    type="text"
                    value={draftSignatory.department}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, department: e.target.value }))
                    }
                    placeholder="e.g. Human Resources & Legal"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Auth / Employee Code</span>
                  <input
                    type="text"
                    value={draftSignatory.employeeCode}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, employeeCode: e.target.value }))
                    }
                    placeholder="e.g. AUTH-002"
                    className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Corporate Email</span>
                  <input
                    type="email"
                    value={draftSignatory.email}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, email: e.target.value }))
                    }
                    placeholder="officer@qubrix.app"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-500">Direct Phone</span>
                  <input
                    type="text"
                    value={draftSignatory.phone}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, phone: e.target.value }))
                    }
                    placeholder="+1 (415) 890-4422"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <SignaturePadInput
                value={draftSignatory.signatureDataUrl}
                onChange={(url) =>
                  setDraftSignatory((p) => ({ ...p, signatureDataUrl: url }))
                }
                label="Officer Signature Specimen (Draw or Upload PNG/JPEG)"
                height={120}
              />

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSignatory.isDefault}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, isDefault: e.target.checked }))
                    }
                  />
                  <span>Default Organization Signatory</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSignatory.isActive}
                    onChange={(e) =>
                      setDraftSignatory((p) => ({ ...p, isActive: e.target.checked }))
                    }
                  />
                  <span>Active for Invoices &amp; Letters</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-40"
              >
                {draftSignatory.id > 0 ? 'Update Authorized Officer' : 'Add Authorized Officer'}
              </button>
            </form>
          </section>

          {/* Right: Live Official Round Seal & Signatory Specimen Card */}
          <section className="xl:col-span-6 space-y-4">
            <div className="p-5 rounded-xl qb-panel space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Verified Round Qubrix Logo Seal &amp; Signatory Specimen
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every Official Letterhead Document and Billing Invoice stamps the Qubrix round verified seal alongside the exact assigned officer&apos;s handwritten signature and credentials across UI previews, PDF exports, and Word (.docx) files.
              </p>

              <div className="p-6 rounded-lg bg-[#FDFBF7] text-stone-900 border border-stone-300 shadow-md flex flex-wrap items-center justify-between gap-6">
                <div className="space-y-1.5 min-w-[210px] flex-1">
                  <div className="text-[10px] font-sans font-semibold tracking-wider uppercase text-stone-500">
                    Authorized Signatory Specimen
                  </div>
                  <div className="h-14 flex items-end pb-1">
                    {sanitizeSignatureDataUrl(draftSignatory.signatureDataUrl) ? (
                      <img
                        src={sanitizeSignatureDataUrl(draftSignatory.signatureDataUrl)}
                        alt={`${draftSignatory.fullName || 'Signatory'} specimen`}
                        className="max-h-12 max-w-[190px] object-contain"
                      />
                    ) : (
                      <span className="text-xs italic text-stone-400 font-serif">
                        No handwritten signature captured yet
                      </span>
                    )}
                  </div>
                  <div className="border-t border-stone-400 pt-1.5">
                    <div className="text-sm font-serif font-bold text-stone-900">
                      {draftSignatory.fullName || 'Select or Enter Officer Name'}
                    </div>
                    <div className="text-xs font-sans text-stone-600">
                      {draftSignatory.designation || 'Officer Designation'}
                    </div>
                    <div className="text-[11px] font-sans text-stone-500">
                      {[
                        draftSignatory.department,
                        draftSignatory.employeeCode ? `ID: ${draftSignatory.employeeCode}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {(draftSignatory.email || draftSignatory.phone) && (
                      <div className="text-[11px] font-sans text-stone-500">
                        {[draftSignatory.email, draftSignatory.phone].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <RoundVerifiedLogoSeal
                    accentColor={activePad.accentColor}
                    subtitle={activePad.registrationNo || 'ZORTED LABS'}
                    sizePx={116}
                  />
                  <span className="text-[10px] font-mono text-stone-500">
                    QUBRIX VERIFIED STAMP
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
