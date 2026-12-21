import assert from 'node:assert/strict';
import { test } from 'node:test';
import User from '../src/models/User.js';
import { enrichInternshipsWithCompanyProfiles } from '../src/services/internshipService.js';

test('enrichInternshipsWithCompanyProfiles attaches live company logo, handle, and profile URL', async () => {
  const originalFind = User.find;
  User.find = () => ({
    select: () => ({
      lean: async () => [
        {
          _id: '64f1a2b3c4d5e6f7a8b9c999',
          role: 'company',
          username: 'xyphx',
          name: 'XyphX',
          location: 'Bengaluru, India',
          profileIcon: 'https://storage.example/xyphx.png',
          companyProfile: {
            companyName: 'XyphX',
            logo: 'https://storage.example/xyphx.png',
            tagline: 'Building products that move people forward.',
            aboutCompany: 'XyphX builds ShowMySkills.',
            website: 'https://xyphx.com',
            isVerified: true,
          },
        },
      ],
    }),
  });

  try {
    const [enriched] = await enrichInternshipsWithCompanyProfiles([
      {
        _id: '6b29770067dabc75e9b6737e',
        company: 'XyphX',
        companyLogo: '',
        about: '',
        postedBy: '64f1a2b3c4d5e6f7a8b9c999',
        isVerified: false,
      },
    ]);

    assert.equal(enriched.companyLogo, 'https://storage.example/xyphx.png');
    assert.equal(enriched.companyUsername, 'xyphx');
    assert.equal(enriched.companyHandle, '@xyphx');
    assert.equal(enriched.companyProfileUrl, '/company/@xyphx');
    assert.equal(enriched.about, 'XyphX builds ShowMySkills.');
    assert.equal(enriched.companyWebsite, 'https://xyphx.com');
    assert.equal(enriched.isVerified, true);
  } finally {
    User.find = originalFind;
  }
});

test('enrichInternshipsWithCompanyProfiles falls back to slugified handle when no company record exists', async () => {
  const originalFind = User.find;
  User.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  try {
    const [enriched] = await enrichInternshipsWithCompanyProfiles([
      {
        _id: '6b29770067dabc75e9b6737f',
        company: 'XyphX',
        companyLogo: '',
      },
    ]);

    assert.equal(enriched.companyUsername, 'xyphx');
    assert.equal(enriched.companyHandle, '@xyphx');
    assert.equal(enriched.companyProfileUrl, '/company/@xyphx');
  } finally {
    User.find = originalFind;
  }
});
