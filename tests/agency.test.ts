import assert from 'node:assert/strict';
import test from 'node:test';
import {
  issueAgencyAuthToken,
  normalizeAllowedModes,
  normalizePartnershipMode,
  validateAgencySafeUrl,
  validateHexColor,
  validateMandatoryAgencyCommissionProposal,
  verifyAgencyAuthToken,
} from '../server/services/agencyService.ts';
import {
  hashPersonalPasswordScrypt,
  verifyPersonalPasswordScrypt,
} from '../server/services/personalPasswordService.ts';

test('validateMandatoryAgencyCommissionProposal blocks negotiable, TBD, flexible, and invalid rates', () => {
  const negPct = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 'negotiable',
    requestedTermsNote: '30% rev share across Telegram & YouTube',
  });
  assert.equal(negPct.ok, false);

  const negNote = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 30,
    requestedTermsNote: 'Commission rate is negotiable depending on volume',
  });
  assert.equal(negNote.ok, false);

  const tbdNote = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 25,
    requestedTermsNote: 'TBD after launch call with team',
  });
  assert.equal(tbdNote.ok, false);

  const flexibleRetainer = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 25,
    requestedRetainerUsd: 'flexible',
    requestedTermsNote: 'Commit 40 Pro seats monthly via Discord',
  });
  assert.equal(flexibleRetainer.ok, false);

  const zeroPct = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 0,
    requestedTermsNote: 'Commit 50 Pro seats per month',
  });
  assert.equal(zeroPct.ok, false);

  const overPct = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 90,
    requestedTermsNote: 'Commit 50 Pro seats per month',
  });
  assert.equal(overPct.ok, false);

  const shortNote = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 30,
    requestedTermsNote: '30%',
  });
  assert.equal(shortNote.ok, false);
});

test('validateMandatoryAgencyCommissionProposal accepts concrete numeric commission proposals', () => {
  const valid = validateMandatoryAgencyCommissionProposal({
    requestedCommissionPct: 32.5,
    requestedRetainerUsd: 500,
    requestedLicensePriceUsd: 49,
    requestedTermsNote: '32.5% commission on Pro/VIP + 30 license seats per month via YouTube & Telegram.',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.requestedCommissionPct, 32.5);
  assert.equal(valid.requestedRetainerUsd, 500);
  assert.equal(valid.requestedLicensePriceUsd, 49);
});

test('validateAgencySafeUrl blocks javascript:, data:, and invalid URLs while permitting https://', () => {
  assert.equal(validateAgencySafeUrl('javascript:alert(1)', true).ok, false);
  assert.equal(validateAgencySafeUrl('data:text/html,<script>alert(1)</script>', true).ok, false);
  assert.equal(validateAgencySafeUrl('not a url', true).ok, false);

  const emptyAllowed = validateAgencySafeUrl('', true);
  assert.equal(emptyAllowed.ok, true);
  assert.equal(emptyAllowed.value, '');

  const httpsValid = validateAgencySafeUrl('https://partner.example.com/logo.png', false);
  assert.equal(httpsValid.ok, true);
  assert.equal(httpsValid.value, 'https://partner.example.com/logo.png');

  assert.equal(validateHexColor('#10b981'), '#10B981');
  assert.equal(validateHexColor('red'), '#0EA5E9');
});

test('Agency scrypt hashing and HMAC bearer tokens verify cleanly and reject tampering', () => {
  const hash = hashPersonalPasswordScrypt('PartnerSecure#2026');
  assert.equal(verifyPersonalPasswordScrypt('PartnerSecure#2026', hash), true);
  assert.equal(verifyPersonalPasswordScrypt('WrongPassword!', hash), false);

  const token = issueAgencyAuthToken({
    agencyId: 42,
    email: 'ops@apexagency.io',
    passwordHash: hash,
  });

  const verified = verifyAgencyAuthToken(token);
  assert.equal(verified.valid, true);
  assert.equal(verified.agencyId, 42);
  assert.equal(verified.email, 'ops@apexagency.io');

  // Tampered signature must fail
  const tampered = `${token.slice(0, -4)}XXXX`;
  assert.equal(verifyAgencyAuthToken(tampered).valid, false);
  assert.equal(verifyAgencyAuthToken('not.a.valid.token').valid, false);
});

test('normalizePartnershipMode and normalizeAllowedModes map hybrid and specific modes safely', () => {
  assert.equal(normalizePartnershipMode('license_key'), 'license_key');
  assert.equal(normalizePartnershipMode('white_label'), 'white_label');
  assert.equal(normalizePartnershipMode('hybrid'), 'hybrid');
  assert.equal(normalizePartnershipMode('unknown'), 'affiliate');

  assert.deepEqual(normalizeAllowedModes(undefined, 'hybrid'), [
    'affiliate',
    'license_key',
    'white_label',
  ]);
  assert.deepEqual(normalizeAllowedModes(['license_key', 'invalid', 'license_key'], 'affiliate'), [
    'license_key',
  ]);
});
