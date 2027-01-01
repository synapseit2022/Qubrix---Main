import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { authorizedSignatories, letterheadPads, officialLetters } from '../../src/db/schema.ts';
import {
  AuthorizedSignatoryDto,
  DocumentsOverviewDto,
  LetterheadLayout,
  LetterheadLogoStyle,
  LetterheadPadDto,
  OfficialLetterDto,
  OfficialLetterStatus,
  OfficialLetterType,
  generateLetterReferenceNumber,
  normalizeHexColor,
  sanitizeSignatureDataUrl,
} from '../../src/types/documents.ts';

function serializeLetterhead(r: typeof letterheadPads.$inferSelect): LetterheadPadDto {
  return {
    id: r.id,
    name: r.name,
    organizationName: r.organizationName,
    tagline: r.tagline,
    registrationNo: r.registrationNo,
    email: r.email,
    phone: r.phone,
    website: r.website,
    address: r.address,
    accentColor: r.accentColor,
    logoStyle: (r.logoStyle || 'quantum_cube') as LetterheadLogoStyle,
    headerLayout: (r.headerLayout || 'executive_band') as LetterheadLayout,
    footerText: r.footerText,
    signatoryName: r.signatoryName,
    signatoryTitle: r.signatoryTitle,
    isDefault: r.isDefault,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeSignatory(r: typeof authorizedSignatories.$inferSelect): AuthorizedSignatoryDto {
  return {
    id: r.id,
    fullName: r.fullName,
    designation: r.designation,
    department: r.department,
    email: r.email,
    phone: r.phone,
    employeeCode: r.employeeCode,
    signatureDataUrl: sanitizeSignatureDataUrl(r.signatureDataUrl),
    isDefault: r.isDefault,
    isActive: r.isActive,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeLetter(r: typeof officialLetters.$inferSelect): OfficialLetterDto {
  return {
    id: r.id,
    referenceNumber: r.referenceNumber,
    letterheadId: r.letterheadId ?? null,
    letterType: (r.letterType || 'appointment') as OfficialLetterType,
    title: r.title,
    subject: r.subject,
    recipientName: r.recipientName,
    recipientEmail: r.recipientEmail,
    recipientAddress: r.recipientAddress,
    recipientRole: r.recipientRole,
    department: r.department,
    effectiveDate: r.effectiveDate,
    compensationSummary: r.compensationSummary,
    bodyContent: r.bodyContent,
    signatoryName: r.signatoryName,
    signatoryTitle: r.signatoryTitle,
    signatoryDepartment: r.signatoryDepartment || '',
    signatoryEmail: r.signatoryEmail || '',
    signatoryEmployeeCode: r.signatoryEmployeeCode || '',
    signatorySignatureDataUrl: sanitizeSignatureDataUrl(r.signatorySignatureDataUrl),
    status: (r.status || 'draft') as OfficialLetterStatus,
    issuedDate: r.issuedDate,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function ensureDocumentsSeeded(adminEmail = 'sashadab06@gmail.com'): Promise<void> {
  const existingPads = await db.select().from(letterheadPads).limit(1);
  let defaultPadId: number | null = existingPads[0]?.id ?? null;

  if (existingPads.length === 0) {
    const inserted = await db
      .insert(letterheadPads)
      .values([
        {
          name: 'Zorted Labs — Executive Slate',
          organizationName: 'QUBRIX BY ZORTED LABS',
          tagline: 'Quantitative Market Intelligence & Enterprise Research Systems',
          registrationNo: 'REG-ZL-2026-0891',
          email: adminEmail,
          phone: '+1 (415) 890-4420',
          website: 'https://qubrix.app',
          address: '548 Market St, Suite 41200, San Francisco, CA 94104',
          accentColor: '#0F172A',
          logoStyle: 'quantum_cube',
          headerLayout: 'executive_band',
          footerText:
            'Qubrix by Zorted Labs · Official Corporate Correspondence · Strictly Confidential When Addressed to Personnel',
          signatoryName: 'Shafin Ahmed',
          signatoryTitle: 'Founder & Chief Executive Officer',
          isDefault: true,
          createdByEmail: adminEmail,
        },
        {
          name: 'People Operations — Archival Crest',
          organizationName: 'ZORTED LABS HUMAN RESOURCES',
          tagline: 'Talent Appointment, Onboarding & Academic Internship Office',
          registrationNo: 'HR-DOC-2026',
          email: adminEmail,
          phone: '+1 (415) 890-4425',
          website: 'https://qubrix.app',
          address: '548 Market St, Suite 41200, San Francisco, CA 94104',
          accentColor: '#1E3A8A',
          logoStyle: 'crest',
          headerLayout: 'editorial_split',
          footerText:
            'Issued by Zorted Labs People & Talent Office · Verify document reference number with Human Resources',
          signatoryName: 'Shafin Ahmed',
          signatoryTitle: 'Managing Director & People Lead',
          isDefault: false,
          createdByEmail: adminEmail,
        },
      ])
      .returning();
    defaultPadId = inserted[0]?.id ?? null;
  }

  const existingSignatories = await db.select().from(authorizedSignatories).limit(1);
  if (existingSignatories.length === 0) {
    await db.insert(authorizedSignatories).values([
      {
        fullName: 'Shafin Ahmed',
        designation: 'Founder & Chief Executive Officer',
        department: 'Executive Office',
        email: adminEmail,
        phone: '+1 (415) 890-4420',
        employeeCode: 'ZL-AUTH-001',
        signatureDataUrl: '',
        isDefault: true,
        isActive: true,
        createdByEmail: adminEmail,
      },
      {
        fullName: 'Nadia Karim',
        designation: 'VP of Finance & Billing Operations',
        department: 'Finance & Treasury Desk',
        email: 'billing@qubrix.app',
        phone: '+1 (415) 890-4422',
        employeeCode: 'ZL-FIN-004',
        signatureDataUrl: '',
        isDefault: false,
        isActive: true,
        createdByEmail: adminEmail,
      },
      {
        fullName: 'Rafiul Hasan',
        designation: 'Head of People & Talent Operations',
        department: 'Human Resources',
        email: 'hr@qubrix.app',
        phone: '+1 (415) 890-4425',
        employeeCode: 'ZL-HR-007',
        signatureDataUrl: '',
        isDefault: false,
        isActive: true,
        createdByEmail: adminEmail,
      },
    ]);
  }

  const existingLetters = await db.select().from(officialLetters).limit(1);
  if (existingLetters.length === 0) {
    const today = new Date().toISOString().slice(0, 10);
    await db
      .insert(officialLetters)
      .values([
        {
          referenceNumber: `LTR-${new Date().getFullYear()}-0001`,
          letterheadId: defaultPadId,
          letterType: 'internship',
          title: 'Quantitative Research Internship — Sample Template',
          subject: 'Internship Offer & Appointment Letter — Quantitative Research Analyst',
          recipientName: 'Ariana Rahman',
          recipientEmail: 'ariana.rahman@example.com',
          recipientAddress: '120 University Ave, Palo Alto, CA 94301',
          recipientRole: 'Quantitative Research Intern',
          department: 'Platform & Quant Engineering',
          effectiveDate: today,
          compensationSummary: '$1,800 / month educational stipend',
          bodyContent: [
            'Dear Ariana Rahman,',
            'We are pleased to appoint you to a twelve-week **Quantitative Research Internship** with **Qubrix by Zorted Labs** in our **Platform & Quant Engineering** division, commencing on the effective date stated above.',
            '**Key Terms & Program Deliverables:**',
            '- **Mentorship & Scope:** You will collaborate directly with our senior quantitative engineering leads on multi-horizon signal validation and execution analytics.',
            '- **Monthly Stipend:** You will receive **$1,800 / month educational stipend**, payable on the final business day of each completed month.',
            '- **Confidentiality & Completion Credential:** Upon successful program completion, the company will issue an official Internship Completion Certificate and Letter of Recommendation.',
            'Please sign and return a copy of this letter to confirm your acceptance.',
          ].join('\n\n'),
          signatoryName: 'Shafin Ahmed',
          signatoryTitle: 'Founder & Chief Executive Officer',
          signatoryDepartment: 'Executive Office',
          signatoryEmail: adminEmail,
          signatoryEmployeeCode: 'ZL-AUTH-001',
          signatorySignatureDataUrl: '',
          status: 'draft',
          issuedDate: today,
          createdByEmail: adminEmail,
        },
      ])
      .onConflictDoNothing();
  }
}

export async function getDocumentsOverview(adminEmail?: string): Promise<DocumentsOverviewDto> {
  await ensureDocumentsSeeded(adminEmail).catch(() => {});
  const [pads, letters, signatories] = await Promise.all([
    db.select().from(letterheadPads).orderBy(desc(letterheadPads.isDefault), letterheadPads.id),
    db.select().from(officialLetters).orderBy(desc(officialLetters.updatedAt), desc(officialLetters.id)),
    db
      .select()
      .from(authorizedSignatories)
      .orderBy(desc(authorizedSignatories.isDefault), authorizedSignatories.id),
  ]);
  return {
    letterheads: pads.map(serializeLetterhead),
    letters: letters.map(serializeLetter),
    signatories: signatories.map(serializeSignatory),
  };
}

export async function listLetterheadPads(adminEmail?: string): Promise<LetterheadPadDto[]> {
  await ensureDocumentsSeeded(adminEmail).catch(() => {});
  const rows = await db
    .select()
    .from(letterheadPads)
    .orderBy(desc(letterheadPads.isDefault), letterheadPads.id);
  return rows.map(serializeLetterhead);
}

export async function listAuthorizedSignatories(
  adminEmail?: string,
  activeOnly = false
): Promise<AuthorizedSignatoryDto[]> {
  await ensureDocumentsSeeded(adminEmail).catch(() => {});
  const rows = await db
    .select()
    .from(authorizedSignatories)
    .orderBy(desc(authorizedSignatories.isDefault), authorizedSignatories.id);
  const serialized = rows.map(serializeSignatory);
  return activeOnly ? serialized.filter((s) => s.isActive) : serialized;
}

export async function getDefaultSignatory(adminEmail?: string): Promise<AuthorizedSignatoryDto | null> {
  const all = await listAuthorizedSignatories(adminEmail, true);
  return all.find((s) => s.isDefault) || all[0] || null;
}

export async function upsertAuthorizedSignatory(input: {
  id?: number;
  fullName: string;
  designation: string;
  department?: string;
  email?: string;
  phone?: string;
  employeeCode?: string;
  signatureDataUrl?: string;
  isDefault?: boolean;
  isActive?: boolean;
  createdByEmail: string;
}): Promise<AuthorizedSignatoryDto> {
  const fullName = input.fullName.trim();
  const designation = input.designation.trim();
  if (!fullName || !designation) {
    throw new Error('Authorized officer full name and designation are required.');
  }

  const rawSig = (input.signatureDataUrl || '').trim();
  const cleanSig = sanitizeSignatureDataUrl(rawSig);
  if (rawSig && !cleanSig) {
    throw new Error('Signature image must be a valid PNG or JPEG under 180 KB.');
  }

  if (input.isDefault) {
    await db.update(authorizedSignatories).set({ isDefault: false });
  }

  const values = {
    fullName,
    designation,
    department: (input.department || '').trim(),
    email: (input.email || '').trim(),
    phone: (input.phone || '').trim(),
    employeeCode: (input.employeeCode || '').trim(),
    signatureDataUrl: cleanSig,
    isDefault: Boolean(input.isDefault),
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    updatedAt: new Date(),
  };

  if (input.id) {
    const [updated] = await db
      .update(authorizedSignatories)
      .set(values)
      .where(eq(authorizedSignatories.id, input.id))
      .returning();
    if (!updated) throw new Error('Authorized signatory not found.');
    return serializeSignatory(updated);
  }

  const [created] = await db
    .insert(authorizedSignatories)
    .values({
      ...values,
      createdByEmail: input.createdByEmail,
    })
    .returning();
  return serializeSignatory(created);
}

export async function deleteAuthorizedSignatory(id: number): Promise<void> {
  await db.delete(authorizedSignatories).where(eq(authorizedSignatories.id, id));
}

export async function upsertLetterheadPad(input: {
  id?: number;
  name: string;
  organizationName: string;
  tagline?: string;
  registrationNo?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  accentColor?: string;
  logoStyle?: LetterheadLogoStyle;
  headerLayout?: LetterheadLayout;
  footerText?: string;
  signatoryName?: string;
  signatoryTitle?: string;
  isDefault?: boolean;
  createdByEmail: string;
}): Promise<LetterheadPadDto> {
  const name = input.name.trim();
  const organizationName = input.organizationName.trim();
  if (!name || !organizationName) {
    throw new Error('Pad template name and organization name are required.');
  }

  if (input.isDefault) {
    await db.update(letterheadPads).set({ isDefault: false });
  }

  const values = {
    name,
    organizationName,
    tagline: (input.tagline || '').trim(),
    registrationNo: (input.registrationNo || '').trim(),
    email: (input.email || '').trim(),
    phone: (input.phone || '').trim(),
    website: (input.website || '').trim(),
    address: (input.address || '').trim(),
    accentColor: normalizeHexColor(input.accentColor, '#0F172A'),
    logoStyle: input.logoStyle || 'quantum_cube',
    headerLayout: input.headerLayout || 'executive_band',
    footerText: (input.footerText || '').trim(),
    signatoryName: (input.signatoryName || '').trim(),
    signatoryTitle: (input.signatoryTitle || '').trim(),
    isDefault: Boolean(input.isDefault),
    updatedAt: new Date(),
  };

  if (input.id) {
    const [updated] = await db
      .update(letterheadPads)
      .set(values)
      .where(eq(letterheadPads.id, input.id))
      .returning();
    if (!updated) throw new Error('Letterhead pad not found.');
    return serializeLetterhead(updated);
  }

  const [created] = await db
    .insert(letterheadPads)
    .values({
      ...values,
      createdByEmail: input.createdByEmail,
    })
    .returning();
  return serializeLetterhead(created);
}

export async function deleteLetterheadPad(id: number): Promise<void> {
  await db.delete(letterheadPads).where(eq(letterheadPads.id, id));
}

export async function saveOfficialLetter(input: {
  id?: number;
  referenceNumber?: string;
  letterheadId?: number | null;
  letterType: OfficialLetterType;
  title: string;
  subject: string;
  recipientName: string;
  recipientEmail?: string;
  recipientAddress?: string;
  recipientRole?: string;
  department?: string;
  effectiveDate?: string;
  compensationSummary?: string;
  bodyContent: string;
  signatoryName?: string;
  signatoryTitle?: string;
  signatoryDepartment?: string;
  signatoryEmail?: string;
  signatoryEmployeeCode?: string;
  signatorySignatureDataUrl?: string;
  status?: OfficialLetterStatus;
  issuedDate?: string;
  createdByEmail: string;
}): Promise<OfficialLetterDto> {
  if (!input.recipientName.trim()) {
    throw new Error('Recipient name is required.');
  }
  if (!input.subject.trim() || !input.bodyContent.trim()) {
    throw new Error('Subject line and letter body are required.');
  }

  const rawSig = (input.signatorySignatureDataUrl || '').trim();
  const cleanSig = sanitizeSignatureDataUrl(rawSig);
  if (rawSig && !cleanSig) {
    throw new Error('Signature image must be a valid PNG or JPEG under 180 KB.');
  }

  const title = (input.title || input.subject).trim();
  const issuedDate = (input.issuedDate || new Date().toISOString().slice(0, 10)).trim();
  const cleanRef = (input.referenceNumber || '').trim() || generateLetterReferenceNumber();

  if (input.id) {
    const [updated] = await db
      .update(officialLetters)
      .set({
        referenceNumber: cleanRef,
        letterheadId: input.letterheadId ?? null,
        letterType: input.letterType,
        title,
        subject: input.subject.trim(),
        recipientName: input.recipientName.trim(),
        recipientEmail: (input.recipientEmail || '').trim(),
        recipientAddress: (input.recipientAddress || '').trim(),
        recipientRole: (input.recipientRole || '').trim(),
        department: (input.department || '').trim(),
        effectiveDate: (input.effectiveDate || '').trim(),
        compensationSummary: (input.compensationSummary || '').trim(),
        bodyContent: input.bodyContent.trim(),
        signatoryName: (input.signatoryName || '').trim(),
        signatoryTitle: (input.signatoryTitle || '').trim(),
        signatoryDepartment: (input.signatoryDepartment || '').trim(),
        signatoryEmail: (input.signatoryEmail || '').trim(),
        signatoryEmployeeCode: (input.signatoryEmployeeCode || '').trim(),
        signatorySignatureDataUrl: cleanSig,
        status: input.status || 'draft',
        issuedDate,
        updatedAt: new Date(),
      })
      .where(eq(officialLetters.id, input.id))
      .returning();
    if (!updated) throw new Error('Letter record not found.');
    return serializeLetter(updated);
  }

  let finalRef = cleanRef;
  const dup = await db
    .select({ id: officialLetters.id })
    .from(officialLetters)
    .where(eq(officialLetters.referenceNumber, finalRef))
    .limit(1);
  if (dup.length > 0) {
    finalRef = `${cleanRef}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  }

  const [created] = await db
    .insert(officialLetters)
    .values({
      referenceNumber: finalRef,
      letterheadId: input.letterheadId ?? null,
      letterType: input.letterType || 'appointment',
      title,
      subject: input.subject.trim(),
      recipientName: input.recipientName.trim(),
      recipientEmail: (input.recipientEmail || '').trim(),
      recipientAddress: (input.recipientAddress || '').trim(),
      recipientRole: (input.recipientRole || '').trim(),
      department: (input.department || '').trim(),
      effectiveDate: (input.effectiveDate || '').trim(),
      compensationSummary: (input.compensationSummary || '').trim(),
      bodyContent: input.bodyContent.trim(),
      signatoryName: (input.signatoryName || '').trim(),
      signatoryTitle: (input.signatoryTitle || '').trim(),
      signatoryDepartment: (input.signatoryDepartment || '').trim(),
      signatoryEmail: (input.signatoryEmail || '').trim(),
      signatoryEmployeeCode: (input.signatoryEmployeeCode || '').trim(),
      signatorySignatureDataUrl: cleanSig,
      status: input.status || 'draft',
      issuedDate,
      createdByEmail: input.createdByEmail,
    })
    .returning();
  return serializeLetter(created);
}

export async function deleteOfficialLetter(id: number): Promise<void> {
  await db.delete(officialLetters).where(eq(officialLetters.id, id));
}
