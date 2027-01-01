export type LettersSubTab = 'composer' | 'pads' | 'signatories' | 'archive';

export type LetterheadLogoStyle = 'quantum_cube' | 'monogram' | 'crest' | 'minimal';
export type LetterheadLayout = 'executive_band' | 'classic_centered' | 'editorial_split';

export type OfficialLetterType =
  | 'appointment'
  | 'internship'
  | 'offer'
  | 'experience'
  | 'relieving'
  | 'notice'
  | 'custom';

export type OfficialLetterStatus = 'draft' | 'issued' | 'archived';

export interface LetterheadPadDto {
  id: number;
  name: string;
  organizationName: string;
  tagline: string;
  registrationNo: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  accentColor: string;
  logoStyle: LetterheadLogoStyle;
  headerLayout: LetterheadLayout;
  footerText: string;
  signatoryName: string;
  signatoryTitle: string;
  isDefault: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthorizedSignatoryDto {
  id: number;
  fullName: string;
  designation: string;
  department: string;
  email: string;
  phone: string;
  employeeCode: string;
  signatureDataUrl: string;
  isDefault: boolean;
  isActive: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfficialLetterDto {
  id: number;
  referenceNumber: string;
  letterheadId: number | null;
  letterType: OfficialLetterType;
  title: string;
  subject: string;
  recipientName: string;
  recipientEmail: string;
  recipientAddress: string;
  recipientRole: string;
  department: string;
  effectiveDate: string;
  compensationSummary: string;
  bodyContent: string;
  signatoryName: string;
  signatoryTitle: string;
  signatoryDepartment: string;
  signatoryEmail: string;
  signatoryEmployeeCode: string;
  signatorySignatureDataUrl: string;
  status: OfficialLetterStatus;
  issuedDate: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentsOverviewDto {
  letterheads: LetterheadPadDto[];
  letters: OfficialLetterDto[];
  signatories: AuthorizedSignatoryDto[];
}

export interface LetterPresetTemplate {
  type: OfficialLetterType;
  label: string;
  description: string;
  build: (ctx: {
    organizationName: string;
    recipientName: string;
    recipientRole: string;
    department: string;
    effectiveDate: string;
    compensationSummary: string;
    signatoryName: string;
  }) => {
    title: string;
    subject: string;
    bodyContent: string;
  };
}

export const LETTERHEAD_ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Obsidian Slate', hex: '#0F172A' },
  { label: 'Deep Lapis', hex: '#1E3A8A' },
  { label: 'Cerulean Executive', hex: '#0369A1' },
  { label: 'Forest Ink', hex: '#14532D' },
  { label: 'Archival Bronze', hex: '#78350F' },
  { label: 'Imperial Plum', hex: '#4C1D95' },
];

export const LETTER_TYPE_LABELS: Record<OfficialLetterType, string> = {
  appointment: 'Appointment Letter',
  internship: 'Internship Letter',
  offer: 'Offer of Employment',
  experience: 'Experience Certificate',
  relieving: 'Relieving Letter',
  notice: 'Official Notice / Memo',
  custom: 'Custom Letter',
};

export function normalizeHexColor(input: string | null | undefined, fallback = '#0F172A'): string {
  const trimmed = (input || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function generateLetterReferenceNumber(seqHint = Math.floor(1000 + Math.random() * 9000)): string {
  const year = new Date().getFullYear();
  return `LTR-${year}-${String(seqHint).padStart(4, '0')}`;
}

export const MAX_SIGNATURE_DATA_URL_LENGTH = 180_000;

/**
 * Strictly allows bounded raster PNG/JPEG base64 data URLs for handwritten signatures.
 * Rejects SVG, HTML, external links, or oversized payloads.
 */
export function sanitizeSignatureDataUrl(input: string | null | undefined): string {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw || raw.length > MAX_SIGNATURE_DATA_URL_LENGTH) return '';
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw)) return '';
  return raw;
}

export const LETTER_PRESET_TEMPLATES: LetterPresetTemplate[] = [
  {
    type: 'appointment',
    label: 'Appointment Letter',
    description: 'Formal full-time or part-time employment appointment with terms and acceptance.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate, compensationSummary }) => {
      const name = recipientName || '[Candidate Full Name]';
      const role = recipientRole || '[Position / Job Title]';
      const dept = department || 'Operations';
      const start = effectiveDate || '[Start Date]';
      const comp = compensationSummary || '$6,500 / month ($78,000 annualized)';
      return {
        title: `Appointment Letter - ${name}`,
        subject: `Letter of Appointment as ${role}`,
        bodyContent: [
          `Dear ${name},`,
          `Following our recent discussions and evaluation, **${organizationName}** is pleased to formally appoint you to the position of **${role}** within our **${dept}** division, effective **${start}**.`,
          `**Key Terms of Appointment:**`,
          `- **Designation & Department:** ${role}, ${dept} Division.`,
          `- **Commencement Date:** ${start}, subject to a standard three (3) month probationary review period.`,
          `- **Compensation & Benefits:** Total gross compensation of **${comp}**, disbursed monthly in accordance with company payroll policy, along with standard annual leave and performance bonus eligibility.`,
          `- **Confidentiality & Conduct:** During and following your tenure, you will maintain strict confidentiality regarding proprietary research, client records, and internal systems in alignment with our Employee Handbook and Non-Disclosure Agreement.`,
          `Please confirm your acceptance of this appointment by signing and returning a copy of this letter on or before your joining date. We look forward to building exceptional work together at ${organizationName}.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'internship',
    label: 'Internship Letter',
    description: 'Structured fixed-term internship offer detailing mentorship, stipend, and deliverables.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate, compensationSummary }) => {
      const name = recipientName || '[Intern Full Name]';
      const role = recipientRole || 'Quantitative & Product Intern';
      const dept = department || 'Platform & Quant Engineering';
      const start = effectiveDate || '[Internship Start Date]';
      const comp = compensationSummary || '$1,500 / month stipend';
      return {
        title: `Internship Appointment - ${name}`,
        subject: `Internship Offer & Appointment Letter - ${role}`,
        bodyContent: [
          `Dear ${name},`,
          `We are delighted to offer you an internship position with **${organizationName}** as a **${role}** in our **${dept}** team, commencing on **${start}** for an initial duration of **twelve (12) weeks**.`,
          `**Program Structure & Stipend:**`,
          `- **Mentorship & Reporting:** You will work directly alongside our ${dept} leads, participating in sprint planning, research reviews, and production workflows.`,
          `- **Schedule & Mode:** Standard engagement of 30–40 hours per week with flexible remote/hybrid coordination.`,
          `- **Internship Stipend:** A monthly educational stipend of **${comp}**, payable at the end of each completed calendar month.`,
          `- **Completion Credential:** Upon successful completion of assigned milestones and final review, ${organizationName} will issue an official Internship Completion Certificate and Letter of Recommendation.`,
          `Please acknowledge your acceptance of these terms below to finalize your onboarding schedule.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'offer',
    label: 'Offer of Employment',
    description: 'Pre-joining compensation and role offer letter for prospective hires.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate, compensationSummary }) => {
      const name = recipientName || '[Candidate Full Name]';
      const role = recipientRole || '[Job Title]';
      const dept = department || 'Engineering';
      const start = effectiveDate || '[Target Start Date]';
      const comp = compensationSummary || '$96,000 / year + performance incentive';
      return {
        title: `Employment Offer - ${name}`,
        subject: `Formal Offer of Employment: ${role}`,
        bodyContent: [
          `Dear ${name},`,
          `On behalf of **${organizationName}**, I am thrilled to extend a formal offer of employment for the role of **${role}** in the **${dept}** department, with a proposed start date of **${start}**.`,
          `**Summary of Offer Package:**`,
          `- **Base Compensation:** **${comp}**, subject to applicable statutory withholdings.`,
          `- **Work Arrangement:** Full-time salaried engagement with comprehensive digital workspace tooling and paid time off.`,
          `- **Offer Validity:** This offer remains open for acceptance for seven (7) calendar days from the date of issue.`,
          `Upon your signed acceptance, our Human Resources team will issue your formal onboarding packet and formal Appointment Agreement.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'experience',
    label: 'Experience Certificate',
    description: 'To Whom It May Concern certificate verifying tenure, role, and performance.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate }) => {
      const name = recipientName || '[Employee Full Name]';
      const role = recipientRole || '[Last Held Designation]';
      const dept = department || 'Operations';
      const end = effectiveDate || '[Completion / End Date]';
      return {
        title: `Experience Certificate - ${name}`,
        subject: `To Whom It May Concern - Certificate of Employment & Experience`,
        bodyContent: [
          `To Whom It May Concern,`,
          `This is to certify that **${name}** served with **${organizationName}** as **${role}** in the **${dept}** department through **${end}**.`,
          `During their tenure with ${organizationName}, **${name}** demonstrated strong analytical rigor, reliability, and collaborative leadership across all assigned initiatives and cross-functional deliverables.`,
          `- Consistently met project deadlines and upheld organizational quality and security standards.`,
          `- Maintained exemplary professional conduct and positive rapport with both colleagues and stakeholders.`,
          `We thank ${name} for their valuable contributions and wish them continued success in all future professional endeavors.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'relieving',
    label: 'Relieving Letter',
    description: 'Official confirmation of resignation acceptance, handover completion, and release.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate }) => {
      const name = recipientName || '[Employee Full Name]';
      const role = recipientRole || '[Designation]';
      const dept = department || 'Operations';
      const lastDay = effectiveDate || '[Last Working Date]';
      return {
        title: `Relieving Letter - ${name}`,
        subject: `Confirmation of Acceptance of Resignation & Relieving Letter`,
        bodyContent: [
          `Dear ${name},`,
          `Further to your resignation notice, this letter formally confirms that you have been relieved from your duties as **${role}** in the **${dept}** department at **${organizationName}** effective close of business on **${lastDay}**.`,
          `- All company equipment, access credentials, and project handovers have been verified as returned and settled in good order.`,
          `- Your final payroll settlement and statutory documents will be processed on our standard cycle.`,
          `We appreciate your dedication during your time at ${organizationName} and extend our best wishes for your next chapter.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'notice',
    label: 'Official Notice / Promotion',
    description: 'Compensation revision, promotion confirmation, or formal administrative notice.',
    build: ({ organizationName, recipientName, recipientRole, department, effectiveDate, compensationSummary }) => {
      const name = recipientName || '[Recipient Name]';
      const role = recipientRole || '[New Role / Subject Matter]';
      const dept = department || 'All Operations';
      const date = effectiveDate || '[Effective Date]';
      const comp = compensationSummary ? ` and updated compensation of **${compensationSummary}**` : '';
      return {
        title: `Official Notice - ${name}`,
        subject: `Official Notice: ${role} (${dept})`,
        bodyContent: [
          `Dear ${name},`,
          `This official memorandum from **${organizationName}** confirms the update regarding **${role}** within **${dept}**, taking effect on **${date}**${comp}.`,
          `- All other terms of your standing agreement with ${organizationName} remain unchanged and in full force.`,
          `Please retain this signed notice for your official personnel records and acknowledge receipt with Human Resources.`,
        ].join('\n\n'),
      };
    },
  },
  {
    type: 'custom',
    label: 'Blank Custom Letter',
    description: 'Write any bespoke correspondence, authorization, or announcement on letterhead.',
    build: ({ organizationName, recipientName }) => {
      const name = recipientName || '[Recipient Name]';
      return {
        title: `Official Correspondence - ${name}`,
        subject: `Official Communication from ${organizationName}`,
        bodyContent: [
          `Dear ${name},`,
          `Write your custom letter body here. You may use **bold emphasis** around key phrases and prefix lines with "- " to render clean bulleted points.`,
          `Thank you for your attention to this matter.`,
        ].join('\n\n'),
      };
    },
  },
];
