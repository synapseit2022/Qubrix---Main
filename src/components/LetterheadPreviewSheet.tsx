import React, { useEffect, useId, useState } from 'react';
import { Check, Download, FileText, PenTool, Printer, X } from 'lucide-react';
import type { BillingLedgerRecordDto } from '../types/management.ts';
import {
  type AuthorizedSignatoryDto,
  LETTER_TYPE_LABELS,
  type LetterheadLogoStyle,
  type LetterheadPadDto,
  type OfficialLetterDto,
  normalizeHexColor,
  sanitizeSignatureDataUrl,
} from '../types/documents.ts';
import {
  DEFAULT_INVOICE_LETTERHEAD,
  exportBillingInvoiceDocx,
  parseInlineBoldSegments,
} from '../utils/docxBuilder.ts';
import { downloadBillingInvoicePdf } from '../utils/invoicePdf.ts';
import { SignaturePadInput } from './SignaturePadInput.tsx';
import {
  buildQubrixEmblemDefs,
  buildQubrixEmblemMarkup,
} from '../utils/qubrixBrandVector.ts';

function EmblemGraphic({
  style,
  accentColor,
  inverted,
}: {
  style: LetterheadLogoStyle;
  accentColor: string;
  inverted?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const stroke = inverted ? '#38BDF8' : accentColor;
  const isBadge = style === 'monogram' || style === 'crest';
  const roundedClass = isBadge ? 'rounded-full' : style === 'minimal' ? 'rounded-md' : 'rounded-xl';

  return (
    <div
      className={`w-11 h-11 ${roundedClass} flex items-center justify-center shrink-0 overflow-hidden bg-[#06091B]`}
      style={{
        border: style === 'crest' ? `2px solid ${stroke}` : `1px solid ${inverted ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.14)'}`,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 120"
        className="w-9 h-9"
        dangerouslySetInnerHTML={{
          __html: `<defs>${buildQubrixEmblemDefs(`lhem-${uid}`)}</defs>${buildQubrixEmblemMarkup(`lhem-${uid}`)}`,
        }}
      />
    </div>
  );
}

/**
 * Round Verified Badge Seal centering the official coded Qubrix hexagonal 3D Q emblem
 * inside a circular double-ring verified corporate stamp.
 */
export const RoundVerifiedLogoSeal: React.FC<{
  accentColor?: string;
  subtitle?: string;
  sizePx?: number;
}> = ({ accentColor = '#0F172A', subtitle = 'ZORTED LABS', sizePx = 96 }) => {
  const uid = useId().replace(/:/g, '');
  const topArcId = `seal-top-${uid}`;
  const botArcId = `seal-bot-${uid}`;
  const accent = normalizeHexColor(accentColor, '#0F172A');
  const subLabel = (subtitle || 'ZORTED LABS').toUpperCase().slice(0, 20);

  return (
    <svg
      viewBox="0 0 200 200"
      width={sizePx}
      height={sizePx}
      className="shrink-0 select-none"
      role="img"
      aria-label={`Verified Official Seal — Qubrix by Zorted Labs (${subLabel})`}
    >
      <defs>
        <path id={topArcId} d="M 30,100 A 70,70 0 1,1 170,100" />
        <path id={botArcId} d="M 174,104 A 74,74 0 1,1 26,104" />
      </defs>

      <circle cx="100" cy="100" r="94" fill="#FFFFFF" fillOpacity="0.94" stroke={accent} strokeWidth="4.5" />
      <circle
        cx="100"
        cy="100"
        r="85"
        fill="none"
        stroke={accent}
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <circle cx="100" cy="100" r="54" fill="#06091B" stroke={accent} strokeWidth="1.6" />

      <text
        fontFamily="Helvetica, Arial, sans-serif"
        fontSize="11.2"
        fontWeight="700"
        letterSpacing="2.3"
        fill={accent}
      >
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          VERIFIED OFFICIAL SEAL · QUBRIX
        </textPath>
      </text>

      <text
        fontFamily="Helvetica, Arial, sans-serif"
        fontSize="9.2"
        fontWeight="700"
        letterSpacing="1.8"
        fill={accent}
      >
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          {subLabel}
        </textPath>
      </text>

      <circle cx="24" cy="100" r="2.6" fill={accent} />
      <circle cx="176" cy="100" r="2.6" fill={accent} />

      {/* Center Qubrix hexagonal 3D Q emblem matching official site branding */}
      <g
        transform="translate(59 59) scale(0.683)"
        dangerouslySetInnerHTML={{
          __html: `<defs>${buildQubrixEmblemDefs(`sl-${uid}`)}</defs>${buildQubrixEmblemMarkup(`sl-${uid}`)}`,
        }}
      />
    </svg>
  );
};

export const LetterheadHeaderPreview: React.FC<{ pad: LetterheadPadDto }> = ({ pad }) => {
  const accent = normalizeHexColor(pad.accentColor, '#0F172A');
  const org = pad.organizationName || 'QUBRIX BY ZORTED LABS';
  const contacts = [pad.email, pad.phone, pad.website].filter(Boolean);
  const addressBits = [pad.address, pad.registrationNo ? `Reg: ${pad.registrationNo}` : ''].filter(Boolean);

  if (pad.headerLayout === 'classic_centered') {
    return (
      <header className="pt-2 pb-4 text-center space-y-2.5">
        <div className="space-y-1">
          <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />
          <div className="h-px w-full opacity-35" style={{ backgroundColor: accent }} />
        </div>
        <div className="flex items-center justify-center gap-4 pt-2">
          <span className="h-px flex-1 max-w-[96px] opacity-30" style={{ backgroundColor: accent }} />
          <EmblemGraphic style={pad.logoStyle} accentColor={accent} />
          <span className="h-px flex-1 max-w-[96px] opacity-30" style={{ backgroundColor: accent }} />
        </div>
        <div className="space-y-1">
          <h2
            className="text-lg sm:text-[21px] font-serif font-bold tracking-[0.12em] uppercase"
            style={{ color: accent }}
          >
            {org}
          </h2>
          {pad.tagline && (
            <p className="text-[11.5px] italic text-stone-600 max-w-lg mx-auto">{pad.tagline}</p>
          )}
        </div>
        {(contacts.length > 0 || addressBits.length > 0) && (
          <p className="text-[10.5px] font-sans tracking-wide text-stone-500 pt-0.5">
            {[...contacts, ...addressBits].join('  ·  ')}
          </p>
        )}
        <div className="pt-1 space-y-1">
          <div className="h-[1.5px] w-full" style={{ backgroundColor: accent }} />
          <div className="h-px w-full opacity-35" style={{ backgroundColor: accent }} />
        </div>
      </header>
    );
  }

  if (pad.headerLayout === 'editorial_split') {
    return (
      <header className="pb-4 space-y-3">
        <div className="space-y-1">
          <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />
          <div className="h-px w-full opacity-30" style={{ backgroundColor: accent }} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
          <div className="flex items-start gap-3.5 min-w-0">
            <EmblemGraphic style={pad.logoStyle} accentColor={accent} />
            <div className="min-w-0">
              <div
                className="text-[9.5px] font-sans font-semibold uppercase tracking-[0.18em] opacity-75"
                style={{ color: accent }}
              >
                Official Corporate Stationery
              </div>
              <h2
                className="text-base sm:text-xl font-serif font-bold tracking-[0.06em] mt-0.5"
                style={{ color: accent }}
              >
                {org}
              </h2>
              {pad.tagline && <p className="text-[11.5px] text-stone-600 mt-0.5">{pad.tagline}</p>}
            </div>
          </div>
          <div className="text-right text-[10.5px] font-sans text-stone-600 space-y-0.5 border-l border-stone-300/80 pl-4">
            {contacts.map((c, idx) => (
              <div key={idx} className="font-mono text-[10px]">
                {c}
              </div>
            ))}
            {addressBits.length > 0 && (
              <div className="text-stone-500 pt-0.5 max-w-[230px]">{addressBits.join(' · ')}</div>
            )}
          </div>
        </div>
        <div className="space-y-1">
          <div className="h-[1.5px] w-full" style={{ backgroundColor: accent }} />
          <div className="h-px w-full opacity-30" style={{ backgroundColor: accent }} />
        </div>
      </header>
    );
  }

  return (
    <header>
      <div
        className="px-7 sm:px-9 py-5 text-white flex flex-wrap items-center justify-between gap-4"
        style={{ backgroundColor: accent }}
      >
        <div className="flex items-center gap-4 min-w-0">
          <EmblemGraphic style={pad.logoStyle} accentColor={accent} inverted />
          <div className="min-w-0">
            <div className="text-[9.5px] font-sans uppercase tracking-[0.2em] text-sky-300/90">
              Official Correspondence{pad.registrationNo ? ` · ${pad.registrationNo}` : ''}
            </div>
            <h2 className="text-base sm:text-[19px] font-serif font-bold tracking-[0.06em] text-slate-50 truncate mt-0.5">
              {org}
            </h2>
            {pad.tagline && <p className="text-[11px] text-slate-300 mt-0.5">{pad.tagline}</p>}
            {pad.address && (
              <p className="text-[10px] font-sans text-slate-400 mt-0.5">{pad.address}</p>
            )}
          </div>
        </div>
        <div className="text-right text-[10.5px] font-mono text-slate-200 space-y-0.5 shrink-0">
          {contacts.map((c, idx) => (
            <div key={idx}>{c}</div>
          ))}
        </div>
      </div>
      <div className="h-1 w-full bg-sky-500" />
      <div className="h-px w-full opacity-25" style={{ backgroundColor: accent }} />
    </header>
  );
};

function RenderInlineBoldText({ text }: { text: string }) {
  const segments = parseInlineBoldSegments(text);
  return (
    <>
      {segments.map((seg, i) =>
        seg.bold ? (
          <strong key={i} className="font-semibold text-stone-900">
            {seg.text}
          </strong>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}

export const OfficialLetterPaperPreview: React.FC<{
  letter: OfficialLetterDto;
  pad: LetterheadPadDto;
  fallbackSignatory?: AuthorizedSignatoryDto | null;
  paperTone?: 'archival' | 'gallery';
}> = ({ letter, pad, fallbackSignatory, paperTone = 'archival' }) => {
  const accent = normalizeHexColor(pad.accentColor, '#0F172A');
  const lines = letter.bodyContent.split(/\r?\n/);
  const sigName =
    letter.signatoryName || fallbackSignatory?.fullName || pad.signatoryName || 'Authorized Signatory';
  const sigTitle =
    letter.signatoryTitle || fallbackSignatory?.designation || pad.signatoryTitle || pad.organizationName;
  const sigDept = letter.signatoryDepartment || fallbackSignatory?.department || '';
  const sigEmail = letter.signatoryEmail || fallbackSignatory?.email || '';
  const sigCode = letter.signatoryEmployeeCode || fallbackSignatory?.employeeCode || '';
  const sigImgUrl =
    sanitizeSignatureDataUrl(letter.signatorySignatureDataUrl) ||
    sanitizeSignatureDataUrl(fallbackSignatory?.signatureDataUrl);

  const paperBg = paperTone === 'gallery' ? 'bg-white' : 'bg-[#FCFBF8]';
  const cardBg = paperTone === 'gallery' ? 'bg-slate-50/90' : 'bg-[#F5F2EA]/80';
  const footerBg = paperTone === 'gallery' ? 'bg-slate-50' : 'bg-[#F6F3EC]';

  return (
    <article
      className={`relative ${paperBg} text-stone-900 border border-stone-300 shadow-[0_18px_48px_-18px_rgba(15,23,42,0.28)] rounded-[2px] overflow-hidden max-w-[794px] mx-auto font-serif print:shadow-none print:border-0`}
    >
      {/* Subtle archival inner margin rule */}
      <div
        className="pointer-events-none absolute inset-2.5 border border-stone-300/45 print:hidden"
        aria-hidden="true"
      />

      <div className={pad.headerLayout === 'executive_band' ? 'relative z-10' : 'relative z-10 px-8 sm:px-10 pt-7'}>
        <LetterheadHeaderPreview pad={pad} />
      </div>

      <div className="relative z-10 px-8 sm:px-12 py-8 space-y-6">
        {/* Subtle institutional background crest watermark */}
        <div
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.03] overflow-hidden"
          aria-hidden="true"
        >
          <span
            className="font-serif font-bold text-[88px] tracking-[0.22em] -rotate-12"
            style={{ color: accent }}
          >
            QUBRIX
          </span>
        </div>

        {/* Reference & Issuance Dossier Strip */}
        <div className="relative flex flex-wrap items-end justify-between gap-3 border-b border-stone-300/80 pb-3.5">
          <div className="space-y-0.5">
            <div className="text-[9.5px] font-sans font-semibold uppercase tracking-[0.16em] text-stone-500">
              Document Reference
            </div>
            <div className="font-mono text-xs font-bold tracking-wide" style={{ color: accent }}>
              {letter.referenceNumber}
            </div>
          </div>

          <div className="text-right space-y-0.5 font-sans">
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-stone-500">
              {LETTER_TYPE_LABELS[letter.letterType] || letter.letterType}
            </div>
            <div className="text-xs text-stone-700 font-mono tabular-nums">
              Issued {letter.issuedDate} · {letter.status.toUpperCase()}
            </div>
          </div>
        </div>

        {/* Addressee + Schedule/Terms Ledger Grid */}
        <div className="relative grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
          <div className={`${letter.effectiveDate || letter.compensationSummary ? 'sm:col-span-7' : 'sm:col-span-12'} space-y-1`}>
            <div className="text-[9.5px] font-sans font-semibold uppercase tracking-[0.16em] text-stone-500">
              Addressed To
            </div>
            <div className="font-semibold text-[15.5px] text-stone-900 tracking-tight">
              {letter.recipientName || '[Recipient Name]'}
            </div>
            {(letter.recipientRole || letter.department) && (
              <div className="text-xs font-sans text-stone-700">
                {[letter.recipientRole, letter.department].filter(Boolean).join(' · ')}
              </div>
            )}
            {letter.recipientEmail && (
              <div className="text-[11.5px] font-mono text-stone-600">{letter.recipientEmail}</div>
            )}
            {letter.recipientAddress && (
              <div className="text-[11.5px] font-sans text-stone-500 whitespace-pre-line pt-0.5">
                {letter.recipientAddress}
              </div>
            )}
          </div>

          {(letter.effectiveDate || letter.compensationSummary) && (
            <div className={`sm:col-span-5 p-3.5 ${cardBg} border border-stone-300/80 space-y-2 font-sans`}>
              <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-stone-500">
                Key Schedule &amp; Terms
              </div>
              {letter.effectiveDate && (
                <div className="text-xs">
                  <div className="text-[10px] text-stone-500">Effective Date</div>
                  <div className="font-mono font-semibold text-stone-900 tabular-nums">
                    {letter.effectiveDate}
                  </div>
                </div>
              )}
              {letter.compensationSummary && (
                <div className="text-xs">
                  <div className="text-[10px] text-stone-500">Compensation / Summary</div>
                  <div className="font-semibold text-stone-900 leading-snug">
                    {letter.compensationSummary}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Architectural Subject Banner */}
        <div
          className={`relative px-4 py-3 ${cardBg} border-t-2 border-b border-stone-300`}
          style={{ borderTopColor: accent }}
        >
          <div
            className="font-sans text-[9.5px] font-bold uppercase tracking-[0.18em] mb-0.5"
            style={{ color: accent }}
          >
            Subject
          </div>
          <div className="text-[15px] font-serif font-semibold text-stone-950 leading-snug">
            {letter.subject || '[Subject Line]'}
          </div>
        </div>

        {/* Editorial Body Measure */}
        <div className="relative space-y-3.5 text-[13.5px] leading-[1.74] text-stone-800 max-w-[66ch]">
          {lines.map((raw, idx) => {
            const t = raw.trim();
            if (!t) return <div key={idx} className="h-1.5" />;
            const isBullet = t.startsWith('- ') || t.startsWith('• ');
            if (isBullet) {
              return (
                <div key={idx} className="flex items-start gap-3 pl-3">
                  <span
                    className="w-1.5 h-1.5 rotate-45 mt-[9px] shrink-0"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />
                  <p>
                    <RenderInlineBoldText text={t.slice(2).trim()} />
                  </p>
                </div>
              );
            }
            return (
              <p key={idx}>
                <RenderInlineBoldText text={t} />
              </p>
            );
          })}
        </div>

        {/* Stately 3-Column Signatory + Round Seal + Counter-Signature Footer */}
        <div className="relative pt-8 mt-4 border-t border-stone-300/70 grid grid-cols-1 sm:grid-cols-3 gap-6 items-end">
          <div className="space-y-2">
            <div className="text-[11px] font-sans uppercase tracking-[0.12em] text-stone-500">
              Authorized Issuer
            </div>
            <div className="h-12 flex items-end">
              {sigImgUrl ? (
                <img
                  src={sigImgUrl}
                  alt={`Signature of ${sigName}`}
                  className="max-h-12 max-w-[175px] object-contain"
                />
              ) : (
                <div className="h-10" />
              )}
            </div>
            <div className="border-t border-stone-400 pt-1.5 space-y-0.5">
              <div className="text-sm font-semibold text-stone-900">{sigName}</div>
              <div className="text-[11px] font-sans text-stone-600">{sigTitle}</div>
              {(sigDept || sigCode) && (
                <div className="text-[10px] font-mono text-stone-500">
                  {[sigDept, sigCode ? `ID: ${sigCode}` : ''].filter(Boolean).join(' · ')}
                </div>
              )}
              {sigEmail && <div className="text-[10px] font-mono text-stone-500">{sigEmail}</div>}
            </div>
          </div>

          <div className="flex flex-col items-center gap-1">
            <RoundVerifiedLogoSeal
              accentColor={accent}
              subtitle={pad.registrationNo || 'ZORTED LABS'}
              sizePx={96}
            />
            <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-stone-500">
              Official Verified Seal
            </span>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-sans uppercase tracking-[0.12em] text-stone-500">
              Accepted &amp; Acknowledged
            </div>
            <div className="h-12" />
            <div className="border-t border-stone-400 pt-1.5 space-y-0.5">
              <div className="text-sm font-semibold text-stone-900">
                {letter.recipientName || 'Recipient Name'}
              </div>
              <div className="text-[11px] font-sans text-stone-500">Signature &amp; Date</div>
            </div>
          </div>
        </div>
      </div>

      <footer
        className={`relative z-10 px-8 sm:px-12 py-3.5 border-t border-stone-300 ${footerBg} flex flex-wrap items-center justify-between gap-2 text-[10px] font-sans text-stone-600`}
      >
        <span>
          {pad.footerText || `${pad.organizationName} · Official Corporate Correspondence`}
        </span>
        <span className="font-mono text-stone-500">{letter.referenceNumber} · Page 1 of 1</span>
      </footer>
    </article>
  );
};

export const LetterheadPadStationerySpecimen: React.FC<{
  pad: LetterheadPadDto;
  paperTone?: 'archival' | 'gallery';
}> = ({ pad, paperTone = 'archival' }) => {
  const accent = normalizeHexColor(pad.accentColor, '#0F172A');
  const paperBg = paperTone === 'gallery' ? 'bg-white' : 'bg-[#FCFBF8]';
  const cardBg = paperTone === 'gallery' ? 'bg-slate-50/90' : 'bg-[#F5F2EA]/80';
  const footerBg = paperTone === 'gallery' ? 'bg-slate-50' : 'bg-[#F6F3EC]';
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <article
      className={`relative ${paperBg} text-stone-900 border border-stone-300 shadow-[0_18px_48px_-18px_rgba(15,23,42,0.25)] rounded-[2px] overflow-hidden font-serif`}
    >
      <div
        className="pointer-events-none absolute inset-2.5 border border-stone-300/45"
        aria-hidden="true"
      />
      <div className={pad.headerLayout === 'executive_band' ? 'relative z-10' : 'relative z-10 px-8 pt-6'}>
        <LetterheadHeaderPreview pad={pad} />
      </div>

      <div className="relative z-10 px-8 sm:px-10 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-300/80 pb-3 text-[11px] font-sans text-stone-500">
          <span className="font-mono font-semibold" style={{ color: accent }}>
            SPECIMEN · REF: LTR-2026-0001
          </span>
          <span className="font-mono tabular-nums">Issued {todayStr}</span>
        </div>

        <div
          className={`px-4 py-2.5 ${cardBg} border-t-2 border-b border-stone-300 text-xs`}
          style={{ borderTopColor: accent }}
        >
          <div className="font-sans text-[9px] uppercase tracking-[0.16em] text-stone-500">
            Subject Typography Specimen
          </div>
          <div className="font-semibold text-sm text-stone-900 mt-0.5">
            Official Letterhead Pad Layout &amp; Seal Alignment
          </div>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-stone-600 max-w-[60ch]">
          <p>
            This letterhead stationary specimen previews exact header geometry, typographic hierarchy, accent rules, and corporate seal placement applied automatically across browser previews, PDF documents, and Word (.docx) exports.
          </p>
          <div className="space-y-2 pt-1 opacity-75">
            <div className="h-2.5 w-11/12 bg-stone-200/80 rounded-[1px]" />
            <div className="h-2.5 w-full bg-stone-200/70 rounded-[1px]" />
            <div className="h-2.5 w-4/5 bg-stone-200/70 rounded-[1px]" />
          </div>
        </div>

        <div className="pt-6 border-t border-stone-300/70 flex flex-wrap items-end justify-between gap-4 font-sans">
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-[0.14em] text-stone-500">
              Default Signatory Block
            </div>
            <div className="pt-5 border-t border-stone-400 min-w-[200px]">
              <div className="text-sm font-serif font-bold text-stone-900">
                {pad.signatoryName || 'Authorized Officer'}
              </div>
              <div className="text-[11px] text-stone-600">
                {pad.signatoryTitle || pad.organizationName}
              </div>
            </div>
          </div>
          <RoundVerifiedLogoSeal
            accentColor={accent}
            subtitle={pad.registrationNo || 'ZORTED LABS'}
            sizePx={84}
          />
        </div>
      </div>

      <footer
        className={`relative z-10 px-8 py-3 border-t border-stone-300 ${footerBg} text-[10px] font-sans text-stone-600 flex flex-wrap items-center justify-between gap-2`}
      >
        <span>{pad.footerText || `${pad.organizationName} · Official Stationery`}</span>
        <span className="font-mono text-stone-500">Page 1 of 1</span>
      </footer>
    </article>
  );
};

export interface InvoiceSignatoryPayload {
  signatoryId?: number;
  authorizedByName: string;
  authorizedByTitle: string;
  authorizedByDepartment: string;
  authorizedByEmail: string;
  authorizedByEmployeeCode: string;
  authorizedSignatureDataUrl: string;
}

export const InvoicePreviewModal: React.FC<{
  record: BillingLedgerRecordDto | null;
  letterhead?: LetterheadPadDto | null;
  signatories?: AuthorizedSignatoryDto[];
  fallbackSignatory?: AuthorizedSignatoryDto | null;
  canEditSignatory?: boolean;
  onSaveSignatory?: (invoiceId: number, payload: InvoiceSignatoryPayload) => Promise<BillingLedgerRecordDto | void>;
  onClose: () => void;
}> = ({
  record,
  letterhead,
  signatories = [],
  fallbackSignatory,
  canEditSignatory = false,
  onSaveSignatory,
  onClose,
}) => {
  const [editing, setEditing] = useState(false);
  const [selectedSigId, setSelectedSigId] = useState<string>('');
  const [authName, setAuthName] = useState('');
  const [authTitle, setAuthTitle] = useState('');
  const [authDept, setAuthDept] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authCode, setAuthCode] = useState('');
  const [authSigUrl, setAuthSigUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const pad = letterhead || DEFAULT_INVOICE_LETTERHEAD;

  useEffect(() => {
    if (!record) return;
    setEditing(false);
    setSaveMsg(null);
    setSelectedSigId('');
    setAuthName(record.authorizedByName || fallbackSignatory?.fullName || pad.signatoryName || '');
    setAuthTitle(record.authorizedByTitle || fallbackSignatory?.designation || pad.signatoryTitle || '');
    setAuthDept(record.authorizedByDepartment || fallbackSignatory?.department || '');
    setAuthEmail(record.authorizedByEmail || fallbackSignatory?.email || pad.email || '');
    setAuthCode(record.authorizedByEmployeeCode || fallbackSignatory?.employeeCode || '');
    setAuthSigUrl(
      sanitizeSignatureDataUrl(record.authorizedSignatureDataUrl) ||
        sanitizeSignatureDataUrl(fallbackSignatory?.signatureDataUrl)
    );
  }, [record, fallbackSignatory, pad.signatoryName, pad.signatoryTitle, pad.email]);

  if (!record) return null;

  const accent = normalizeHexColor(pad.accentColor, '#0F172A');
  const issuedStr = new Date(record.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
  const validStr = record.grantedUntil
    ? new Date(record.grantedUntil).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      })
    : 'Standard Term';

  const statusUpper = record.status.toUpperCase();
  const statusColor =
    statusUpper === 'COMPLETED'
      ? '#16A34A'
      : statusUpper === 'REFUNDED'
      ? '#DC2626'
      : statusUpper === 'PENDING'
      ? '#D97706'
      : '#64748B';

  const displayAuthName =
    (editing ? authName : record.authorizedByName) ||
    fallbackSignatory?.fullName ||
    pad.signatoryName ||
    'Authorized Billing Officer';
  const displayAuthTitle =
    (editing ? authTitle : record.authorizedByTitle) ||
    fallbackSignatory?.designation ||
    pad.signatoryTitle ||
    pad.organizationName;
  const displayAuthDept =
    (editing ? authDept : record.authorizedByDepartment) || fallbackSignatory?.department || '';
  const displayAuthEmail =
    (editing ? authEmail : record.authorizedByEmail) || fallbackSignatory?.email || pad.email || '';
  const displayAuthCode =
    (editing ? authCode : record.authorizedByEmployeeCode) || fallbackSignatory?.employeeCode || '';
  const displaySigUrl = sanitizeSignatureDataUrl(
    (editing ? authSigUrl : record.authorizedSignatureDataUrl) ||
      fallbackSignatory?.signatureDataUrl
  );
  const displayAuthDate = record.authorizedAt
    ? new Date(record.authorizedAt).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      })
    : issuedStr;

  const handleSelectProfile = (sigIdStr: string) => {
    setSelectedSigId(sigIdStr);
    const found = signatories.find((s) => s.id === Number(sigIdStr));
    if (!found) return;
    setAuthName(found.fullName);
    setAuthTitle(found.designation);
    setAuthDept(found.department);
    setAuthEmail(found.email);
    setAuthCode(found.employeeCode);
    setAuthSigUrl(sanitizeSignatureDataUrl(found.signatureDataUrl));
  };

  const handleCommitSignatory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSignatory) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      await onSaveSignatory(record.id, {
        signatoryId: selectedSigId ? Number(selectedSigId) : undefined,
        authorizedByName: authName,
        authorizedByTitle: authTitle,
        authorizedByDepartment: authDept,
        authorizedByEmail: authEmail,
        authorizedByEmployeeCode: authCode,
        authorizedSignatureDataUrl: authSigUrl,
      });
      setSaveMsg(`Saved authorization by ${authName} onto ${record.invoiceNumber}.`);
      setEditing(false);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save authorizer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice Preview ${record.invoiceNumber}`}
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#0D131F] rounded-xl border border-slate-200 dark:border-white/[0.12] shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-[#080C14]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <FileText className="w-4 h-4 text-sky-500" />
            <span>Executive Invoice Preview · {record.invoiceNumber}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEditSignatory && onSaveSignatory && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-500/20 whitespace-nowrap"
              >
                <PenTool className="w-3.5 h-3.5" />
                {editing ? 'Close Signer Editor' : 'Assign / Sign Authorizer'}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadBillingInvoicePdf(record, pad, fallbackSignatory)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => exportBillingInvoiceDocx(record, pad, fallbackSignatory)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.15] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Word (.docx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.15] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              title="Print"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Admin/Staff Authorizer Assignment & Signature Pad */}
        {canEditSignatory && editing && (
          <form
            onSubmit={handleCommitSignatory}
            className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B111C] space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Assign Authorized Person &amp; Handwritten Signature for {record.invoiceNumber}
              </div>
              {signatories.length > 0 && (
                <select
                  value={selectedSigId}
                  onChange={(e) => handleSelectProfile(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                >
                  <option value="">Choose Saved Authorized Officer...</option>
                  {signatories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} — {s.designation} {s.employeeCode ? `(${s.employeeCode})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Authorized Person Full Name *"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                required
                value={authTitle}
                onChange={(e) => setAuthTitle(e.target.value)}
                placeholder="Designation / Title *"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={authDept}
                onChange={(e) => setAuthDept(e.target.value)}
                placeholder="Department (e.g. Finance)"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Officer Email"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                placeholder="Staff / Auth Code (e.g. ZL-FIN-004)"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Signatory to Invoice'}
                </button>
              </div>
            </div>

            <SignaturePadInput value={authSigUrl} onChange={setAuthSigUrl} height={96} />
          </form>
        )}

        {saveMsg && (
          <div className="px-5 py-2 bg-sky-500/10 border-b border-sky-500/20 text-xs text-sky-700 dark:text-sky-200">
            {saveMsg}
          </div>
        )}

        <div className="p-4 sm:p-6 max-h-[82vh] overflow-y-auto bg-slate-100 dark:bg-[#06090F]">
          <article className="bg-white text-slate-900 border border-slate-300 shadow-md rounded-sm overflow-hidden max-w-[740px] mx-auto">
            <LetterheadHeaderPreview pad={pad} />

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-serif font-bold tracking-tight" style={{ color: accent }}>
                    INVOICE
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Official Subscription Tax Receipt &amp; Ledger Verification
                  </p>
                </div>
                <div className="text-right space-y-1.5">
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {record.invoiceNumber}
                  </div>
                  <div
                    className="inline-block px-3 py-0.5 text-[11px] font-bold tracking-wide rounded border"
                    style={{ borderColor: statusColor, color: statusColor }}
                  >
                    {statusUpper === 'COMPLETED' ? 'PAID IN FULL' : statusUpper}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-500">
                    BILLED TO ACCOUNT
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {record.userDisplayName || record.userEmail}
                  </div>
                  <div className="text-xs text-slate-600">{record.userEmail}</div>
                  <div className="text-xs text-slate-500 pt-1">
                    {record.agencyName
                      ? `Partner Agency: ${record.agencyName}`
                      : `Plan Tier: ${record.packageSlug.toUpperCase()}`}
                  </div>
                </div>
                <div className="p-4 rounded bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-500">
                    SETTLEMENT &amp; TIMELINE
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Issued Date</span>
                    <span className="font-medium tabular-nums">{issuedStr}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Valid Through</span>
                    <span className="font-medium tabular-nums">{validStr}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Payment Rail</span>
                    <span className="font-mono font-semibold">
                      {record.paymentMethod.toUpperCase()} ({record.billingCycle.toUpperCase()})
                    </span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-white" style={{ backgroundColor: accent }}>
                      <th className="py-2.5 px-3">Service &amp; Plan Description</th>
                      <th className="py-2.5 px-3">Cycle</th>
                      <th className="py-2.5 px-3">Rail / Reference</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          Qubrix {record.packageSlug.toUpperCase()} Terminal Subscription
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Multi-market quantitative desk &amp; intelligence platform access
                        </div>
                      </td>
                      <td className="py-3 px-3 uppercase font-mono">{record.billingCycle}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                        {record.paymentMethod.toUpperCase()} ·{' '}
                        {record.txOrSessionRef ? record.txOrSessionRef.slice(0, 22) : 'Direct Grant'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                        ${record.amountUsd.toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-6">
                <div className="max-w-xs text-xs text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-900">Verification Notes</div>
                  <p>
                    {record.refundReason
                      ? `Adjustment Note: ${record.refundReason}`
                      : 'Electronic settlement confirmed via Qubrix Billing Ledger.'}
                  </p>
                </div>
                <div className="w-60 p-4 rounded bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">${record.amountUsd.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax (0% Digital)</span>
                    <span className="font-mono tabular-nums">$0.00</span>
                  </div>
                  <div className="pt-2 border-t border-slate-300 flex justify-between font-bold text-sm" style={{ color: accent }}>
                    <span>Total Settled</span>
                    <span className="font-mono tabular-nums">${record.amountUsd.toFixed(2)} USD</span>
                  </div>
                </div>
              </div>

              {/* Authorized Signatory + Handwritten Signature + Round Qubrix Verified Seal */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-end justify-between gap-6">
                <div className="space-y-1.5 min-w-[230px]">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-500">
                    AUTHORIZED SIGNATURE &amp; VERIFICATION
                  </div>
                  <div className="h-12 flex items-end">
                    {displaySigUrl ? (
                      <img
                        src={displaySigUrl}
                        alt={`Authorized signature of ${displayAuthName}`}
                        className="max-h-12 max-w-[180px] object-contain"
                      />
                    ) : (
                      <span className="text-[11px] italic text-slate-400">
                        {canEditSignatory ? 'No handwritten signature attached yet — click Assign / Sign above' : 'Digitally verified ledger authorization'}
                      </span>
                    )}
                  </div>
                  <div className="border-t border-slate-400 pt-1.5 space-y-0.5">
                    <div className="text-sm font-serif font-bold text-slate-900">
                      {displayAuthName}
                    </div>
                    <div className="text-xs text-slate-600">{displayAuthTitle}</div>
                    <div className="text-[11px] text-slate-500">
                      {[displayAuthDept, displayAuthCode ? `Auth ID: ${displayAuthCode}` : '', `Signed: ${displayAuthDate}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {displayAuthEmail && (
                      <div className="text-[11px] text-slate-500">{displayAuthEmail}</div>
                    )}
                  </div>
                </div>

                <RoundVerifiedLogoSeal
                  accentColor={accent}
                  subtitle={pad.registrationNo || 'ZORTED LABS'}
                  sizePx={96}
                />
              </div>
            </div>

            <footer className="px-6 sm:px-8 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>{pad.footerText || `${pad.organizationName} · Official Digital Receipt`}</span>
              <span className="font-mono">{record.invoiceNumber}</span>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
};

