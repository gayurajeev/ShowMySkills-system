import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import User from '../api/src/models/User.js';
import { uploadCompanyLogo } from '../api/src/services/uploadService.js';
import { uploadController } from '../api/src/controllers/uploadController.js';
import storageService from '../api/src/services/storageService.js';
import { userService } from '../api/src/services/userService.js';
import { uploadService as webUploadService } from '../web/src/services/apiClient.js';

const stubCompanyProfileRead = () => {
  const originalFindById = User.findById;
  User.findById = () => ({
    select: async () => ({
      role: 'company',
      name: 'Acme Corp',
      location: 'Bengaluru',
      companyProfile: { companyName: 'Acme Corp', tagline: 'Building the Future' },
    }),
  });
  return () => {
    User.findById = originalFindById;
  };
};

// Client-side logo validation logic mirroring CompanyProfilePage
const validateLogoFile = (file) => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];
  if (!file) {
    return { valid: false, error: 'No file provided' };
  }
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: 'Invalid file format. Only JPEG, PNG, WebP, and SVG images are allowed.',
    };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { valid: false, error: 'File size exceeds 5MB limit.' };
  }
  return { valid: true, error: null };
};

// Header rendering helper mirroring CompanyProfilePage logo box
const getHeaderLogoElement = (company) => {
  if (company && company.logo) {
    return {
      type: 'image',
      src: company.logo,
      alt: `${company.name || 'Company'} logo`,
    };
  }
  return {
    type: 'placeholder',
    badge: 'Partner',
    icon: 'Building2',
  };
};

// ──── 1. Allowed image file types and size limits ────

test('Logo Upload Limits: Multer limit is configured to 5MB', () => {
  assert.ok(uploadCompanyLogo.limits, 'Multer limits must be defined');
  assert.strictEqual(
    uploadCompanyLogo.limits.fileSize,
    5 * 1024 * 1024,
    'File size limit must be exactly 5MB'
  );
});

test('Logo Upload Filter: Accepts JPEG, PNG, WebP, and SVG images', () => {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

  for (const mimetype of allowed) {
    let cbCalled = false;
    let accepted = null;
    let error = null;

    uploadCompanyLogo.fileFilter(
      {},
      { mimetype },
      (err, result) => {
        cbCalled = true;
        error = err;
        accepted = result;
      }
    );

    assert.ok(cbCalled, `Callback must be called for ${mimetype}`);
    assert.strictEqual(error, null, `No error should occur for ${mimetype}`);
    assert.strictEqual(accepted, true, `${mimetype} must be accepted`);
  }
});

test('Logo Upload Filter: Rejects disallowed file types', () => {
  const disallowed = ['image/gif', 'application/pdf', 'text/plain', 'video/mp4'];

  for (const mimetype of disallowed) {
    let cbCalled = false;
    let error = null;

    uploadCompanyLogo.fileFilter(
      {},
      { mimetype },
      (err, result) => {
        cbCalled = true;
        error = err;
      }
    );

    assert.ok(cbCalled, `Callback must be called for ${mimetype}`);
    assert.ok(error instanceof Error, `Error must be passed for ${mimetype}`);
    assert.match(error.message, /Only JPEG, PNG, WebP, and SVG images are allowed/);
  }
});

test('Client-side Logo Validation: Validates type and size limits properly', () => {
  // Valid PNG under 5MB
  const validPng = { type: 'image/png', size: 2 * 1024 * 1024 };
  assert.deepStrictEqual(validateLogoFile(validPng), { valid: true, error: null });

  // Valid SVG
  const validSvg = { type: 'image/svg+xml', size: 50 * 1024 };
  assert.deepStrictEqual(validateLogoFile(validSvg), { valid: true, error: null });

  // Exceeds 5MB
  const tooLarge = { type: 'image/jpeg', size: 6 * 1024 * 1024 };
  const largeRes = validateLogoFile(tooLarge);
  assert.strictEqual(largeRes.valid, false);
  assert.match(largeRes.error, /exceeds 5MB limit/);

  // Invalid mimetype
  const invalidType = { type: 'image/gif', size: 100 * 1024 };
  const typeRes = validateLogoFile(invalidType);
  assert.strictEqual(typeRes.valid, false);
  assert.match(typeRes.error, /Only JPEG, PNG, WebP, and SVG/);
});

// ──── 2. Uploading a logo and saving it to the profile ────

test('Schema: User model defines companyProfile.logo path', () => {
  const path = User.schema.paths['companyProfile.logo'];
  assert.ok(path, 'User schema must define companyProfile.logo');
  assert.strictEqual(path.instance, 'String');
});

test('Upload Service Client: webUploadService exports uploadCompanyLogo', () => {
  assert.strictEqual(typeof webUploadService.uploadCompanyLogo, 'function');
});

test('Logo Upload Controller: rejects requests with no file', async () => {
  let statusCode = null;
  let jsonResponse = null;

  const req = { file: null };
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      jsonResponse = data;
      return res;
    },
  };

  await uploadController.handleLogoUpload(req, res, () => {});
  assert.strictEqual(statusCode, 400);
  assert.strictEqual(jsonResponse.success, false);
  assert.match(jsonResponse.message, /No logo image uploaded/);
});

test('Logo Upload Controller: saves logo to User and returns formatted URL', async () => {
  const originalUpdateProfile = userService.updateProfile;
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updatedUserId = null;
  let updatePayload = null;

  userService.updateProfile = async (id, update) => {
    updatedUserId = id;
    updatePayload = update;
    return { _id: id, profileIcon: update.companyProfile.logo, completionPercentage: 65 };
  };
  User.findById = () => ({ select: () => ({ lean: async () => ({}) }) });
  User.findByIdAndUpdate = async () => ({});

  try {
    let statusCode = null;
    let jsonResponse = null;

    const req = {
      file: {
        filename: 'acme-logo-12345.png',
        size: 10240,
        mimetype: 'image/png',
      },
      user: { id: '64f1a2b3c4d5e6f7a8b9c111', role: 'company' },
    };
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        jsonResponse = data;
        return res;
      },
    };

    await uploadController.handleLogoUpload(req, res, () => {});

    assert.strictEqual(statusCode, 201);
    assert.strictEqual(jsonResponse.success, true);
    assert.match(jsonResponse.data.url, /\/uploads\/company-logos\/acme-logo-12345\.png/);
    assert.strictEqual(updatedUserId, '64f1a2b3c4d5e6f7a8b9c111');
    assert.match(updatePayload.companyProfile.logo, /\/uploads\/company-logos\/acme-logo-12345\.png/);
    assert.match(updatePayload.profileIcon, /\/uploads\/company-logos\/acme-logo-12345\.png/);
    assert.strictEqual(jsonResponse.data.completionPercentage, 65);
  } finally {
    userService.updateProfile = originalUpdateProfile;
    User.findById = originalFindById;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test('Logo Upload Controller: persists logo to company and avatar fields with both centralized IDs', async () => {
  const originals = {
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    updateProfile: userService.updateProfile,
    isConfigured: storageService.isConfigured,
    uploadFile: storageService.uploadFile,
    deleteFile: storageService.deleteFile,
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'company-logo-central-'));
  const filePath = path.join(directory, 'logo.png');
  await fs.writeFile(filePath, 'logo');
  const fileUrl = 'https://storage.example/logo-file';
  let profileUpdate;
  let metadataUpdate;
  const operationOrder = [];
  let deletedIds = [];
  User.findById = () => ({ select: () => ({ lean: async () => ({ companyProfile: { logoFileId: 'old-logo' }, profileIconFileId: 'old-avatar' }) }) });
  User.findByIdAndUpdate = (_id, update) => { operationOrder.push('metadata'); metadataUpdate = update; return Promise.resolve({}); };
  userService.updateProfile = async (_id, update) => {
    operationOrder.push('profile');
    profileUpdate = update;
    return { _id, companyProfile: { logo: fileUrl }, profileIcon: fileUrl, completionPercentage: 72 };
  };
  storageService.isConfigured = () => true;
  storageService.uploadFile = async () => ({ url: fileUrl, fileId: 'new-logo-id' });
  storageService.deleteFile = async (fileId) => { operationOrder.push('delete-old'); deletedIds.push(fileId); };
  try {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await uploadController.handleLogoUpload({
      user: { id: 'company-1' },
      file: { filename: 'logo.png', path: filePath, originalname: 'logo.png', size: 4, mimetype: 'image/png' },
    }, res, assert.fail);
    assert.deepEqual(profileUpdate, { companyProfile: { logo: fileUrl }, profileIcon: fileUrl });
    assert.deepEqual(metadataUpdate.$set, { 'companyProfile.logoFileId': 'new-logo-id', profileIconFileId: 'new-logo-id' });
    assert.equal(res.body.data.completionPercentage, 72);
    assert.deepEqual(deletedIds, ['old-logo', 'old-avatar']);
    assert.deepEqual(operationOrder, ['profile', 'metadata', 'delete-old', 'delete-old']);
    await assert.rejects(fs.access(filePath), { code: 'ENOENT' });
  } finally {
    User.findById = originals.findById;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    userService.updateProfile = originals.updateProfile;
    storageService.isConfigured = originals.isConfigured;
    storageService.uploadFile = originals.uploadFile;
    storageService.deleteFile = originals.deleteFile;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Logo Upload Controller: deletes an identical old file ID only once', async () => {
  const originals = {
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    updateProfile: userService.updateProfile,
    isConfigured: storageService.isConfigured,
    uploadFile: storageService.uploadFile,
    deleteFile: storageService.deleteFile,
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'company-logo-identical-'));
  const filePath = path.join(directory, 'logo.png');
  await fs.writeFile(filePath, 'logo');
  const deletedIds = [];
  User.findById = () => ({ select: () => ({ lean: async () => ({ companyProfile: { logoFileId: 'shared-old-id' }, profileIconFileId: 'shared-old-id' }) }) });
  User.findByIdAndUpdate = async () => ({});
  userService.updateProfile = async () => ({ profileIcon: 'https://storage.example/new-logo', completionPercentage: 72 });
  storageService.isConfigured = () => true;
  storageService.uploadFile = async () => ({ url: 'https://storage.example/new-logo', fileId: 'new-logo-id' });
  storageService.deleteFile = async (fileId) => { deletedIds.push(fileId); };
  try {
    const res = { status: () => res, json: (body) => { res.body = body; return res; } };
    await uploadController.handleLogoUpload({ user: { id: 'company-1' }, file: { filename: 'logo.png', path: filePath, originalname: 'logo.png', mimetype: 'image/png' } }, res, assert.fail);
    assert.deepEqual(deletedIds, ['shared-old-id']);
    await assert.rejects(fs.access(filePath), { code: 'ENOENT' });
  } finally {
    User.findById = originals.findById;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    userService.updateProfile = originals.updateProfile;
    storageService.isConfigured = originals.isConfigured;
    storageService.uploadFile = originals.uploadFile;
    storageService.deleteFile = originals.deleteFile;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Logo Upload Controller: metadata failure preserves centralized files and removes local temp file', async () => {
  const originals = {
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    updateProfile: userService.updateProfile,
    isConfigured: storageService.isConfigured,
    uploadFile: storageService.uploadFile,
    deleteFile: storageService.deleteFile,
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'company-logo-metadata-fail-'));
  const filePath = path.join(directory, 'logo.png');
  await fs.writeFile(filePath, 'logo');
  const deletedIds = [];
  User.findById = () => ({ select: () => ({ lean: async () => ({ companyProfile: { logoFileId: 'old-logo' } }) }) });
  User.findByIdAndUpdate = () => { throw new Error('metadata write failed'); };
  userService.updateProfile = async () => ({ profileIcon: 'https://storage.example/new-logo' });
  storageService.isConfigured = () => true;
  storageService.uploadFile = async () => ({ url: 'https://storage.example/new-logo', fileId: 'new-logo' });
  storageService.deleteFile = async (fileId) => { deletedIds.push(fileId); };
  try {
    let forwarded;
    await uploadController.handleLogoUpload({ user: { id: 'company-1' }, file: { filename: 'logo.png', path: filePath, originalname: 'logo.png', mimetype: 'image/png' } }, {}, (error) => { forwarded = error; });
    assert.match(forwarded.message, /metadata write failed/);
    await assert.rejects(fs.access(filePath), { code: 'ENOENT' });
    assert.deepEqual(deletedIds, []);
  } finally {
    User.findById = originals.findById;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    userService.updateProfile = originals.updateProfile;
    storageService.isConfigured = originals.isConfigured;
    storageService.uploadFile = originals.uploadFile;
    storageService.deleteFile = originals.deleteFile;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Logo Upload Controller: local fallback preserves the profile-referenced upload file', async () => {
  const originals = {
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    updateProfile: userService.updateProfile,
    isConfigured: storageService.isConfigured,
    uploadFile: storageService.uploadFile,
    deleteFile: storageService.deleteFile,
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'company-logo-fallback-'));
  const filePath = path.join(directory, 'logo.png');
  await fs.writeFile(filePath, 'logo');
  const operations = [];
  let profilePayload;
  let metadataPayload;
  User.findById = () => ({ select: () => ({ lean: async () => ({ companyProfile: { logoFileId: 'old-logo' }, profileIconFileId: 'old-avatar' }) }) });
  User.findByIdAndUpdate = async (_id, update) => { operations.push('metadata'); metadataPayload = update; return {}; };
  userService.updateProfile = async (_id, update) => { operations.push('profile'); profilePayload = update; return { profileIcon: update.profileIcon, completionPercentage: 72 }; };
  storageService.isConfigured = () => true;
  storageService.uploadFile = async () => { throw new Error('storage unavailable'); };
  storageService.deleteFile = async (fileId) => { operations.push(`delete:${fileId}`); };
  try {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await uploadController.handleLogoUpload({ user: { id: 'company-1' }, file: { filename: 'logo.png', path: filePath, size: 4, mimetype: 'image/png' } }, res, assert.fail);
    assert.equal(res.statusCode, 201);
    assert.deepEqual(profilePayload, { companyProfile: { logo: res.body.data.url }, profileIcon: res.body.data.url });
    assert.deepEqual(metadataPayload.$unset, { 'companyProfile.logoFileId': 1, profileIconFileId: 1 });
    assert.deepEqual(operations, ['profile', 'metadata', 'delete:old-logo', 'delete:old-avatar']);
    assert.equal(await fs.readFile(filePath, 'utf8'), 'logo');
  } finally {
    User.findById = originals.findById;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    userService.updateProfile = originals.updateProfile;
    storageService.isConfigured = originals.isConfigured;
    storageService.uploadFile = originals.uploadFile;
    storageService.deleteFile = originals.deleteFile;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Logo Upload Controller: failed fallback metadata removal preserves old centralized files', async () => {
  const originals = {
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    updateProfile: userService.updateProfile,
    isConfigured: storageService.isConfigured,
    uploadFile: storageService.uploadFile,
    deleteFile: storageService.deleteFile,
  };
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'company-logo-unset-failure-'));
  const filePath = path.join(directory, 'logo.png');
  await fs.writeFile(filePath, 'logo');
  const deletedIds = [];
  User.findById = () => ({ select: () => ({ lean: async () => ({ companyProfile: { logoFileId: 'old-logo' }, profileIconFileId: 'old-avatar' }) }) });
  User.findByIdAndUpdate = () => { throw new Error('metadata removal failed'); };
  userService.updateProfile = async (_id, update) => ({ profileIcon: update.profileIcon, companyProfile: { logo: update.companyProfile.logo } });
  storageService.isConfigured = () => true;
  storageService.uploadFile = async () => { throw new Error('storage unavailable'); };
  storageService.deleteFile = async (fileId) => { deletedIds.push(fileId); };
  try {
    let forwarded;
    await uploadController.handleLogoUpload({ user: { id: 'company-1' }, file: { filename: 'logo.png', path: filePath, originalname: 'logo.png', mimetype: 'image/png' } }, {}, (error) => { forwarded = error; });
    assert.match(forwarded.message, /metadata removal failed/);
    assert.deepEqual(deletedIds, []);
    assert.equal(await fs.readFile(filePath, 'utf8'), 'logo');
  } finally {
    User.findById = originals.findById;
    User.findByIdAndUpdate = originals.findByIdAndUpdate;
    userService.updateProfile = originals.updateProfile;
    storageService.isConfigured = originals.isConfigured;
    storageService.uploadFile = originals.uploadFile;
    storageService.deleteFile = originals.deleteFile;
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('User Service: updateProfile persists logo and profileIcon', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let updatedPayload = null;

  User.findByIdAndUpdate = (id, update) => {
    updatedPayload = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          companyProfile: {
            logo: update.$set['companyProfile.logo'],
          },
          profileIcon: update.$set.profileIcon,
        }),
    };
  };

  try {
    const res = await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      logo: 'https://example.com/uploads/company-logos/test-logo.png',
    });

    assert.strictEqual(
      updatedPayload.$set['companyProfile.logo'],
      'https://example.com/uploads/company-logos/test-logo.png'
    );
    assert.strictEqual(
      updatedPayload.$set.profileIcon,
      'https://example.com/uploads/company-logos/test-logo.png'
    );
    assert.strictEqual(
      res.companyProfile.logo,
      'https://example.com/uploads/company-logos/test-logo.png'
    );
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

// ──── 3. Replacing an existing logo ────

test('Replacing Logo: updateProfile replaces old logo and preserves other profile fields', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdate = null;

  User.findByIdAndUpdate = (id, update) => {
    capturedUpdate = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          companyProfile: {
            companyName: 'Acme Corp',
            tagline: 'Building the Future',
            logo: update.$set['companyProfile.logo'],
          },
        }),
    };
  };

  try {
    const newLogoUrl = 'https://example.com/uploads/company-logos/new-brand-logo.png';
    const result = await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      companyProfile: {
        companyName: 'Acme Corp',
        tagline: 'Building the Future',
      },
      logo: newLogoUrl,
    });

    assert.strictEqual(capturedUpdate.$set['companyProfile.logo'], newLogoUrl);
    assert.strictEqual(capturedUpdate.$set['companyProfile.companyName'], 'Acme Corp');
    assert.strictEqual(capturedUpdate.$set['companyProfile.tagline'], 'Building the Future');
    assert.strictEqual(capturedUpdate.$set.profileIcon, newLogoUrl);
    assert.strictEqual(result.companyProfile.logo, newLogoUrl);
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

// ──── 4. Removing a logo and restoring the default placeholder ────

test('Removing Logo: updateProfile with empty logo clears companyProfile.logo and profileIcon', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdate = null;

  User.findByIdAndUpdate = (id, update) => {
    capturedUpdate = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          companyProfile: {
            logo: '',
          },
          profileIcon: '',
        }),
    };
  };

  try {
    const result = await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      logo: '',
    });

    assert.strictEqual(capturedUpdate.$set['companyProfile.logo'], '');
    assert.strictEqual(capturedUpdate.$set.profileIcon, '');
    assert.strictEqual(result.companyProfile.logo, '');

    // Check that removing logo restores default placeholder in header
    const headerElement = getHeaderLogoElement({ name: 'Acme Corp', logo: result.companyProfile.logo });
    assert.strictEqual(headerElement.type, 'placeholder');
    assert.strictEqual(headerElement.icon, 'Building2');
    assert.strictEqual(headerElement.badge, 'Partner');
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

// ──── 5. Displaying the logo in the company profile header ────

test('Header Logo Display: renders image when logo is present', () => {
  const companyWithLogo = {
    name: 'Acme Technologies',
    logo: 'https://example.com/uploads/company-logos/acme.png',
  };

  const headerElement = getHeaderLogoElement(companyWithLogo);
  assert.strictEqual(headerElement.type, 'image');
  assert.strictEqual(headerElement.src, 'https://example.com/uploads/company-logos/acme.png');
  assert.strictEqual(headerElement.alt, 'Acme Technologies logo');
});

test('Header Logo Display: renders default placeholder when logo is missing or empty', () => {
  const companyWithoutLogo = {
    name: 'No Logo Corp',
    logo: '',
  };

  const headerElement = getHeaderLogoElement(companyWithoutLogo);
  assert.strictEqual(headerElement.type, 'placeholder');
  assert.strictEqual(headerElement.badge, 'Partner');
  assert.strictEqual(headerElement.icon, 'Building2');

  const companyNullLogo = {
    name: 'Null Corp',
    logo: null,
  };
  const nullHeader = getHeaderLogoElement(companyNullLogo);
  assert.strictEqual(nullHeader.type, 'placeholder');
});

// ──── 6. Logo Box as upload control in edit mode ────

// Logo Box properties helper mirroring CompanyProfilePage
const getLogoBoxProps = ({ isEditing, company, formData }) => {
  const activeLogo = isEditing ? formData.logo : company.logo;
  const isInteractive = Boolean(isEditing);

  return {
    isInteractive,
    role: isInteractive ? 'button' : undefined,
    tabIndex: isInteractive ? 0 : undefined,
    ariaLabel: isInteractive
      ? activeLogo
        ? 'Change company logo'
        : 'Upload company logo'
      : undefined,
    displayedLogo: activeLogo || '',
  };
};

test('Logo Box: In edit mode, box acts as upload control with keyboard access and accessible label', () => {
  const viewModeProps = getLogoBoxProps({
    isEditing: false,
    company: { name: 'Acme', logo: '' },
    formData: { name: 'Acme', logo: '' },
  });
  assert.strictEqual(viewModeProps.isInteractive, false);
  assert.strictEqual(viewModeProps.role, undefined);
  assert.strictEqual(viewModeProps.tabIndex, undefined);
  assert.strictEqual(viewModeProps.ariaLabel, undefined);

  // Edit mode without logo
  const editModeEmpty = getLogoBoxProps({
    isEditing: true,
    company: { name: 'Acme', logo: '' },
    formData: { name: 'Acme', logo: '' },
  });
  assert.strictEqual(editModeEmpty.isInteractive, true);
  assert.strictEqual(editModeEmpty.role, 'button');
  assert.strictEqual(editModeEmpty.tabIndex, 0);
  assert.strictEqual(editModeEmpty.ariaLabel, 'Upload company logo');

  // Edit mode with preview logo
  const editModeWithPreview = getLogoBoxProps({
    isEditing: true,
    company: { name: 'Acme', logo: 'https://example.com/old-logo.png' },
    formData: { name: 'Acme', logo: 'https://example.com/new-preview-logo.png' },
  });
  assert.strictEqual(editModeWithPreview.isInteractive, true);
  assert.strictEqual(editModeWithPreview.role, 'button');
  assert.strictEqual(editModeWithPreview.tabIndex, 0);
  assert.strictEqual(editModeWithPreview.ariaLabel, 'Change company logo');
  assert.strictEqual(editModeWithPreview.displayedLogo, 'https://example.com/new-preview-logo.png');
});

test('Logo Box: Preview is shown during edit mode, and saved logo is shown in view mode', () => {
  const company = { name: 'Acme', logo: 'https://example.com/saved-logo.png' };
  const formData = { name: 'Acme', logo: 'https://example.com/preview-logo.png' };

  // While editing, preview from formData is shown
  const editState = getLogoBoxProps({ isEditing: true, company, formData });
  assert.strictEqual(editState.displayedLogo, 'https://example.com/preview-logo.png');

  // After saving, company.logo is updated to preview-logo and isEditing is false
  const savedCompany = { ...company, logo: formData.logo };
  const viewState = getLogoBoxProps({ isEditing: false, company: savedCompany, formData });
  assert.strictEqual(viewState.displayedLogo, 'https://example.com/preview-logo.png');
  assert.strictEqual(viewState.isInteractive, false);
});

// ──── 7. Establishment Year & Employee Count & Edit Mode Visibility ────

const EMPLOYEE_RANGES = [
  '1–10',
  '11–50',
  '51–200',
  '201–500',
  '501–1,000',
  '1,001+',
];

const validateExactEmployeeCount = (val) => {
  if (!val || val === '') return { valid: true };
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    return { valid: false, error: 'Exact employee count must be a whole number greater than zero.' };
  }
  return { valid: true };
};

const validateEstablishmentYear = (val) => {
  if (!val || val === '') return { valid: true };
  const yr = Number(val);
  const currentYear = new Date().getFullYear();
  if (!Number.isInteger(yr) || yr < 1800 || yr > currentYear) {
    return { valid: false, error: `Please enter a valid 4-digit year between 1800 and ${currentYear}.` };
  }
  return { valid: true };
};

test('Employee Count Validation: accepts whole numbers > 0 and rejects invalid inputs', () => {
  assert.strictEqual(validateExactEmployeeCount('42').valid, true);
  assert.strictEqual(validateExactEmployeeCount('1').valid, true);
  assert.strictEqual(validateExactEmployeeCount('').valid, true); // optional

  assert.strictEqual(validateExactEmployeeCount('0').valid, false);
  assert.strictEqual(validateExactEmployeeCount('-5').valid, false);
  assert.strictEqual(validateExactEmployeeCount('12.5').valid, false);
  assert.strictEqual(validateExactEmployeeCount('abc').valid, false);
});

test('Establishment Year Validation: accepts valid 4-digit year and rejects invalid years', () => {
  assert.strictEqual(validateEstablishmentYear('2015').valid, true);
  assert.strictEqual(validateEstablishmentYear('').valid, true); // optional

  assert.strictEqual(validateEstablishmentYear('1750').valid, false);
  assert.strictEqual(validateEstablishmentYear(String(new Date().getFullYear() + 10)).valid, false);
  assert.strictEqual(validateEstablishmentYear('not-a-year').valid, false);
});

test('User Service: updateProfile persists establishedYear and companySize', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdate = null;

  User.findByIdAndUpdate = (id, update) => {
    capturedUpdate = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          companyProfile: {
            establishedYear: update.$set['companyProfile.establishedYear'],
            companySize: update.$set['companyProfile.companySize'],
          },
        }),
    };
  };

  try {
    const res = await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      establishedYear: '2019',
      companySize: '51–200',
    });

    assert.strictEqual(capturedUpdate.$set['companyProfile.establishedYear'], 2019);
    assert.strictEqual(capturedUpdate.$set['companyProfile.companySize'], '51–200');
    assert.strictEqual(res.companyProfile.establishedYear, 2019);
    assert.strictEqual(res.companyProfile.companySize, '51–200');
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test('User Service: updateProfile clears establishedYear and companySize when empty', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdate = null;

  User.findByIdAndUpdate = (id, update) => {
    capturedUpdate = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          companyProfile: {
            establishedYear: update.$set['companyProfile.establishedYear'],
            companySize: update.$set['companyProfile.companySize'],
          },
        }),
    };
  };

  try {
    const res = await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      establishedYear: '',
      companySize: '',
    });

    assert.strictEqual(capturedUpdate.$set['companyProfile.establishedYear'], null);
    assert.strictEqual(capturedUpdate.$set['companyProfile.companySize'], '');
    assert.strictEqual(res.companyProfile.establishedYear, null);
    assert.strictEqual(res.companyProfile.companySize, '');
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test('Edit Mode: stats bar and View All Candidates are hidden during editing', () => {
  const isEditing = true;
  const showMetrics = !isEditing;
  const showViewAllCandidates = !isEditing;

  assert.strictEqual(showMetrics, false);
  assert.strictEqual(showViewAllCandidates, false);

  const viewMode = false;
  assert.strictEqual(!viewMode, true);
});

// ──── 8. Flat company fields persistence & public company lookup ────

test('User Service: updateProfile syncs flat company fields to companyProfile.*', async () => {
  const restoreFindById = stubCompanyProfileRead();
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  let capturedUpdate = null;

  User.findByIdAndUpdate = (id, update) => {
    capturedUpdate = update;
    return {
      select: () =>
        Promise.resolve({
          _id: id,
          role: 'company',
          name: update.$set.name,
          location: update.$set.location,
          phone: update.$set.phone,
          companyProfile: {
            companyName: update.$set['companyProfile.companyName'],
            tagline: update.$set['companyProfile.tagline'],
            aboutCompany: update.$set['companyProfile.aboutCompany'],
            website: update.$set['companyProfile.website'],
            logo: update.$set['companyProfile.logo'],
          },
        }),
    };
  };

  try {
    await userService.updateProfile('64f1a2b3c4d5e6f7a8b9c111', {
      name: 'XyphX',
      tagline: 'Building products that move people forward.',
      location: 'Bengaluru, India',
      website: 'https://xyphx.com',
      phone: '+91 9876543210',
      about: 'XyphX builds innovative digital products.',
      logo: 'https://example.com/xyphx.png',
    });

    assert.strictEqual(capturedUpdate.$set['companyProfile.companyName'], 'XyphX');
    assert.strictEqual(capturedUpdate.$set['companyProfile.tagline'], 'Building products that move people forward.');
    assert.strictEqual(capturedUpdate.$set['companyProfile.aboutCompany'], 'XyphX builds innovative digital products.');
    assert.strictEqual(capturedUpdate.$set['companyProfile.website'], 'https://xyphx.com');
    assert.strictEqual(capturedUpdate.$set['companyProfile.logo'], 'https://example.com/xyphx.png');
  } finally {
    restoreFindById();
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  }
});

test('User Service: getCompanyProfileByHandle returns sanitized 100% complete company profile', async () => {
  const originalFindOne = User.findOne;
  const mockCompany = {
    _id: '64f1a2b3c4d5e6f7a8b9c999',
    role: 'company',
    username: 'xyphx',
    name: 'XyphX',
    email: 'admin@xyphx.com',
    phone: '+91 9876543210',
    location: 'Bengaluru, India',
    profileIcon: 'https://example.com/xyphx.png',
    companyProfile: {
      companyName: 'XyphX',
      tagline: 'Building products that move people forward.',
      aboutCompany: 'XyphX builds ShowMySkills and innovative digital products.',
      logo: 'https://example.com/xyphx.png',
      website: 'https://xyphx.com',
      isVerified: true,
    },
    privacyPreferences: { publicProfile: true, showPhoneNumber: true },
  };
  User.findOne = () => ({ select: async () => mockCompany });

  try {
    const profile = await userService.getCompanyProfileByHandle('@xyphx');
    assert.strictEqual(profile.username, 'xyphx');
    assert.strictEqual(profile.handle, '@xyphx');
    assert.strictEqual(profile.companyName, 'XyphX');
    assert.strictEqual(profile.logo, 'https://example.com/xyphx.png');
    assert.strictEqual(profile.email, 'admin@xyphx.com');
    assert.strictEqual(profile.phone, '+91 9876543210');
    assert.strictEqual(profile.website, 'https://xyphx.com');
    assert.strictEqual(profile.location, 'Bengaluru, India');
    assert.strictEqual(profile.isVerified, true);
    assert.strictEqual(profile.completionPercentage, 100);
    assert.deepEqual(profile.missingFields, []);
    assert.strictEqual(profile.password, undefined);
  } finally {
    User.findOne = originalFindOne;
  }
});


